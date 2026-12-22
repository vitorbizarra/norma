//! Atualização do app pelos releases do GitHub. O pacote só é instalado se a
//! assinatura conferir com a chave pública do tauri.conf.json, e sempre a
//! pedido de quem usa.

use std::sync::Mutex;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

/// Atualização encontrada e, depois de baixada, o pacote.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<(Update, Option<Vec<u8>>)>>);

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: String,
}

/// Motivo em português para as falhas esperadas; as outras seguem como vieram.
fn describe(error: Error) -> String {
    match error {
        Error::Reqwest(_) | Error::Network(_) => "falha na conexão com a internet".into(),
        Error::ReleaseNotFound => "a página de atualizações não respondeu como esperado".into(),
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => {
            "não há pacote desta versão para o seu sistema".into()
        }
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::SignedVersionMismatch { .. }
        | Error::MissingSignedVersion => {
            "a assinatura do pacote não confere, e ele foi descartado".into()
        }
        Error::AuthenticationFailed => "a permissão de administrador foi negada".into(),
        other => other.to_string(),
    }
}

/// Sem chave pública (compilação própria) ou em desenvolvimento, não há o que atualizar.
#[tauri::command]
pub fn updates_available(app: AppHandle) -> bool {
    let config = app.config().plugins.0.get("updater");
    let key = config.and_then(|c| c["pubkey"].as_str()).unwrap_or("");
    !tauri::is_dev() && !key.is_empty()
}

/// Consulta a última versão publicada; None quando a instalada já é a mais nova.
#[tauri::command]
pub async fn check_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<Option<UpdateInfo>, String> {
    let updater = app.updater().map_err(describe)?;
    let update = updater.check().await.map_err(describe)?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        notes: u.body.clone().unwrap_or_default(),
    });
    *pending.0.lock().unwrap() = update.map(|u| (u, None));
    Ok(info)
}

/// Baixa o pacote e confere a assinatura, sem instalar. Informa o progresso de 0 a 1.
#[tauri::command]
pub async fn download_update(
    pending: State<'_, PendingUpdate>,
    progress: Channel<f64>,
) -> Result<(), String> {
    let update = match &*pending.0.lock().unwrap() {
        Some((update, _)) => update.clone(),
        None => return Err("Nenhuma atualização encontrada".into()),
    };
    let mut received = 0;
    let bytes = update
        .download(
            |chunk, total| {
                received += chunk;
                if let Some(total) = total.filter(|t| *t > 0) {
                    let _ = progress.send(received as f64 / total as f64);
                }
            },
            || {},
        )
        .await
        .map_err(describe)?;
    *pending.0.lock().unwrap() = Some((update, Some(bytes)));
    Ok(())
}

/// Instala o pacote baixado e reabre o app. No Windows, o processo termina
/// aqui mesmo: os documentos precisam estar salvos antes desta chamada.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<(), String> {
    // O pacote continua guardado, para tentar de novo se a instalação falhar.
    let (update, bytes) = match &*pending.0.lock().unwrap() {
        Some((update, Some(bytes))) => (update.clone(), bytes.clone()),
        _ => return Err("A atualização ainda não foi baixada".into()),
    };
    tauri::async_runtime::spawn_blocking(move || update.install(bytes))
        .await
        .map_err(|e| e.to_string())?
        .map_err(describe)?;
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Uma versão anunciada diferente da assinada é tratada como pacote inválido.
    #[test]
    fn signature_errors_are_explained() {
        let error = Error::SignedVersionMismatch {
            signed: "0.1.0".into(),
            announced: "9.0.0".into(),
        };
        assert!(describe(error).contains("assinatura"));
    }

    /// Sem esta exigência, um latest.json falso faria o app voltar a uma versão antiga.
    #[test]
    fn config_rejects_downgrades_and_plain_http() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let updater = &conf["plugins"]["updater"];
        assert_eq!(updater["requireSignedVersion"], true);
        assert!(updater["allowDowngrades"].is_null());
        for url in updater["endpoints"].as_array().unwrap() {
            assert!(url.as_str().unwrap().starts_with("https://"));
        }
    }
}
