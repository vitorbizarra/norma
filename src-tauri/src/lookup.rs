//! Busca de referências por DOI e ISBN. Só o código pesquisado sai do
//! computador, e só para os serviços listados aqui, que a tela informa.

use std::time::Duration;

use reqwest::header::ACCEPT;
use reqwest::redirect::Policy;
use reqwest::{Client, StatusCode, Url};
use serde::Serialize;
use serde_json::Value;

/// O doi.org encaminha à agência que registrou a obra: Crossref ou DataCite.
const DOI_HOSTS: [&str; 4] = ["doi.org", "crossref.org", "crosscite.org", "datacite.org"];
const MAX_BYTES: usize = 5 * 1024 * 1024;

const NOT_FOUND: &str = "Nenhuma obra encontrada com esse código. Confira os números.";
const OFFLINE: &str = "Não foi possível consultar. Confira a conexão com a internet.";
const UNEXPECTED: &str =
    "O serviço consultado não respondeu como esperado. Tente de novo mais tarde.";

/// Resposta de um serviço, ainda no formato dele.
#[derive(Serialize)]
pub struct Found {
    service: &'static str,
    data: Value,
}

enum Failure {
    NotFound,
    Offline,
    Unexpected,
}

impl From<Failure> for String {
    fn from(failure: Failure) -> Self {
        match failure {
            Failure::NotFound => NOT_FOUND,
            Failure::Offline => OFFLINE,
            Failure::Unexpected => UNEXPECTED,
        }
        .into()
    }
}

fn allowed(url: &Url) -> bool {
    let host = url.host_str().unwrap_or_default();
    url.scheme() == "https"
        && DOI_HOSTS
            .iter()
            .any(|h| host == *h || host.ends_with(&format!(".{h}")))
}

/// Endereço da consulta; None se o texto não for um DOI.
fn doi_url(doi: &str) -> Option<Url> {
    let valid = doi.starts_with("10.")
        && doi
            .split_once('/')
            .is_some_and(|(_, name)| !name.is_empty())
        && doi.len() <= 300
        && !doi.chars().any(|c| c.is_whitespace() || c.is_control());
    if !valid {
        return None;
    }
    let mut url = Url::parse("https://doi.org/").ok()?;
    url.path_segments_mut()
        .ok()?
        .pop_if_empty()
        .extend(doi.split('/'));
    Some(url)
}

/// ISBN de 10 ou 13 dígitos, já sem hífens.
fn valid_isbn(isbn: &str) -> bool {
    let digits = isbn.strip_suffix('X').unwrap_or(isbn);
    (isbn.len() == 13 || isbn.len() == 10)
        && digits.chars().all(|c| c.is_ascii_digit())
        && (digits.len() == isbn.len() || isbn.len() == 10)
}

fn client() -> Result<Client, String> {
    // O mesmo provedor do atualizador; quem chegar primeiro escolhe. O aviso é
    // por ele não ter algoritmos pós-quânticos, que uma consulta pública dispensa.
    #[allow(deprecated)]
    if rustls::crypto::CryptoProvider::get_default().is_none() {
        let _ = rustls::crypto::ring::default_provider().install_default();
    }
    Client::builder()
        .user_agent("Norma")
        .timeout(Duration::from_secs(20))
        .https_only(true)
        .redirect(Policy::custom(|attempt| {
            // Fora destes serviços, o endereço seria o site da editora, que ninguém informou na tela.
            if attempt.previous().len() < 5 && allowed(attempt.url()) {
                attempt.follow()
            } else {
                attempt.stop()
            }
        }))
        .build()
        .map_err(|e| e.to_string())
}

async fn get_json(client: &Client, url: Url, accept: &str) -> Result<Value, Failure> {
    let mut response = client
        .get(url)
        .header(ACCEPT, accept)
        .send()
        .await
        .map_err(|_| Failure::Offline)?;
    match response.status() {
        s if s.is_success() => {}
        // A BrasilAPI responde 400 aos ISBN que não reconhece, inclusive estrangeiros válidos.
        StatusCode::NOT_FOUND | StatusCode::BAD_REQUEST => return Err(Failure::NotFound),
        _ => return Err(Failure::Unexpected),
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| Failure::Offline)? {
        body.extend_from_slice(&chunk);
        if body.len() > MAX_BYTES {
            return Err(Failure::Unexpected);
        }
    }
    serde_json::from_slice(&body).map_err(|_| Failure::Unexpected)
}

#[tauri::command]
pub async fn lookup_doi(doi: String) -> Result<Found, String> {
    let url = doi_url(&doi).ok_or("Este DOI não é válido.")?;
    let accept = "application/vnd.citationstyles.csl+json";
    let data = get_json(&client()?, url, accept).await?;
    Ok(Found {
        service: "doi",
        data,
    })
}

#[tauri::command]
pub async fn lookup_isbn(isbn: String) -> Result<Found, String> {
    if !valid_isbn(&isbn) {
        return Err("Este ISBN não é válido.".into());
    }
    let client = client()?;
    let json = "application/json";
    let url = |s: String| Url::parse(&s).map_err(|e| e.to_string());

    let first = url(format!("https://brasilapi.com.br/api/isbn/v1/{isbn}"))?;
    let failure = match get_json(&client, first, json).await {
        Ok(data) => {
            return Ok(Found {
                service: "brasilapi",
                data,
            });
        }
        Err(failure) => failure,
    };

    let key = format!("ISBN:{isbn}");
    let second = url(format!(
        "https://openlibrary.org/api/books?bibkeys={key}&format=json&jscmd=data"
    ))?;
    match get_json(&client, second, json).await {
        Ok(mut data) if data[&key].is_object() => Ok(Found {
            service: "openlibrary",
            data: data[&key].take(),
        }),
        // Se o primeiro serviço falhou, a obra ainda pode existir nele.
        Ok(_) => Err(failure.into()),
        Err(second) => Err(match failure {
            Failure::NotFound => second.into(),
            other => other.into(),
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn doi_stays_in_the_path() {
        let url = |d| doi_url(d).map(|u| u.to_string());
        assert_eq!(
            url("10.1590/S0100-1").unwrap(),
            "https://doi.org/10.1590/S0100-1"
        );
        assert_eq!(
            url("10.1002/(SICI)1<1::AID>3.0.CO;2-#?a=b").unwrap(),
            "https://doi.org/10.1002/(SICI)1%3C1::AID%3E3.0.CO;2-%23%3Fa=b"
        );
        for bad in [
            "",
            "10.1590",
            "10.1590/",
            "11.1/x",
            "10.1/a b",
            "https://x.com/10.1/a",
        ] {
            assert!(url(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn isbn_has_only_digits() {
        for ok in ["9788535914849", "8535914846", "043942089X"] {
            assert!(valid_isbn(ok), "{ok}");
        }
        for bad in ["", "978853591484X", "97885359&a=b", "123", "85359X4846"] {
            assert!(!valid_isbn(bad), "{bad}");
        }
    }

    /// O código não pode seguir para um site que a tela não informa.
    #[test]
    fn redirects_stay_in_the_listed_services() {
        let check = |u: &str| allowed(&Url::parse(u).unwrap());
        assert!(check("https://api.crossref.org/v1/works/x"));
        assert!(check("https://data.crosscite.org/x"));
        assert!(!check("http://api.crossref.org/x"));
        assert!(!check("https://editora.example/x"));
        assert!(!check("https://fakecrossref.org/x"));
        assert!(!check("https://crossref.org.example/x"));
    }
}
