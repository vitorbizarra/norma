//! Histórico de versões: uma pasta por documento, com um arquivo por versão. A
//! primeira linha traz os dados da versão, e a segunda, o documento. As imagens
//! ficam à parte, uma vez cada, para o histórico não multiplicar o espaço.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tauri::{AppHandle, Manager};

use crate::{check_id, write_and_swap};

/// Marca que fica no lugar de uma imagem. O documento nunca tem um objeto assim.
const IMAGE: &str = "norma:image";
/// Imagens menores que isto ficam no próprio arquivo.
const MIN_IMAGE: usize = 1024;

const DAY: i64 = 24 * 60 * 60 * 1000;

/// Uma gravação por vez: a limpeza não pode apagar a imagem de uma versão que está sendo salva.
static LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Version {
    /// Momento em que foi guardada, em ms; é também o nome do arquivo.
    id: i64,
    /// Nome dado pelo usuário; vazio nas automáticas.
    name: String,
    /// `updatedAt` do documento nesta versão.
    updated_at: f64,
}

fn version_path(dir: &Path, id: i64) -> PathBuf {
    dir.join(format!("{id}.json"))
}

fn image_path(dir: &Path, name: &str) -> PathBuf {
    dir.join("images").join(name)
}

/// Troca cada imagem pelo nome do arquivo dela, gravando as que ainda não existem.
fn take_images(dir: &Path, value: &mut Value) -> std::io::Result<()> {
    match value {
        Value::String(s) if s.len() >= MIN_IMAGE && s.starts_with("data:") => {
            let hash = format!("{:032x}", typst::utils::hash128(s.as_str()));
            let mut name = hash.clone();
            let mut n = 1;
            loop {
                match fs::read(image_path(dir, &name)) {
                    Ok(bytes) if bytes == s.as_bytes() => break,
                    // Mesmo nome com outro conteúdo: guarda ao lado, sem trocar a imagem de outra versão.
                    Ok(_) => {
                        name = format!("{hash}-{n}");
                        n += 1;
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                        fs::create_dir_all(dir.join("images"))?;
                        write_and_swap(&image_path(dir, &name), s)?;
                        break;
                    }
                    Err(e) => return Err(e),
                }
            }
            *value = json!({ IMAGE: name });
            Ok(())
        }
        Value::Array(items) => items.iter_mut().try_for_each(|v| take_images(dir, v)),
        Value::Object(map) => map.values_mut().try_for_each(|v| take_images(dir, v)),
        _ => Ok(()),
    }
}

/// Nome da imagem que a marca indica, se `value` for uma marca.
fn image_name(value: &Value) -> Option<&str> {
    let map = value.as_object().filter(|m| m.len() == 1)?;
    let name = map.get(IMAGE)?.as_str()?;
    let valid = !name.is_empty() && name.chars().all(|c| c.is_ascii_hexdigit() || c == '-');
    valid.then_some(name)
}

fn put_images(dir: &Path, value: &mut Value) -> std::io::Result<()> {
    if let Some(name) = image_name(value) {
        *value = Value::String(fs::read_to_string(image_path(dir, name))?);
        return Ok(());
    }
    match value {
        Value::Array(items) => items.iter_mut().try_for_each(|v| put_images(dir, v)),
        Value::Object(map) => map.values_mut().try_for_each(|v| put_images(dir, v)),
        _ => Ok(()),
    }
}

fn used_images(value: &Value, out: &mut HashSet<String>) {
    if let Some(name) = image_name(value) {
        out.insert(name.to_string());
        return;
    }
    match value {
        Value::Array(items) => items.iter().for_each(|v| used_images(v, out)),
        Value::Object(map) => map.values().for_each(|v| used_images(v, out)),
        _ => {}
    }
}

/// Versões da mais nova à mais antiga; arquivos que não dá para ler ficam de fora.
fn list(dir: &Path) -> std::io::Result<Vec<Version>> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e),
    };
    let mut out = Vec::new();
    for path in entries.flatten().map(|e| e.path()) {
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let mut first = String::new();
        let read = fs::File::open(&path).and_then(|f| BufReader::new(f).read_line(&mut first));
        if let (Ok(_), Ok(version)) = (read, serde_json::from_str::<Version>(&first))
            && version_path(dir, version.id) == path
        {
            out.push(version);
        }
    }
    out.sort_by_key(|v| std::cmp::Reverse(v.id));
    Ok(out)
}

/// O documento como está no arquivo, com as marcas no lugar das imagens.
fn read_stored(dir: &Path, id: i64) -> std::io::Result<Value> {
    let text = fs::read_to_string(version_path(dir, id))?;
    let doc = text.split_once('\n').map(|(_, doc)| doc).unwrap_or("");
    Ok(serde_json::from_str(doc)?)
}

fn load(dir: &Path, id: i64) -> std::io::Result<Value> {
    let mut doc = read_stored(dir, id)?;
    put_images(dir, &mut doc)?;
    Ok(doc)
}

fn write(dir: &Path, version: &Version, doc: &Value) -> std::io::Result<()> {
    let text = format!("{}\n{doc}", serde_json::to_string(version)?);
    write_and_swap(&version_path(dir, version.id), &text)
}

fn same_content(a: &Value, b: &Value) -> bool {
    let strip = |v: &Value| {
        let mut v = v.clone();
        if let Some(map) = v.as_object_mut() {
            map.remove("updatedAt");
        }
        v
    };
    strip(a) == strip(b)
}

/// Guarda o documento como versão nova. Se nada mudou desde a última, não repete:
/// o nome, se houver, vai para ela.
fn save(dir: &Path, mut doc: Value, name: &str, now: i64) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    take_images(dir, &mut doc)?;
    let last = list(dir)?.into_iter().next();
    if let Some(last) = &last
        && let Ok(stored) = read_stored(dir, last.id)
        && same_content(&stored, &doc)
        && (name.is_empty() || last.name.is_empty())
    {
        if name.is_empty() {
            return Ok(());
        }
        let named = Version {
            name: name.into(),
            ..last.clone()
        };
        return write(dir, &named, &stored);
    }
    let version = Version {
        // Sempre depois da última, mesmo que o relógio volte.
        id: last.map_or(now, |v| now.max(v.id + 1)),
        name: name.into(),
        updated_at: doc["updatedAt"].as_f64().unwrap_or_default(),
    };
    write(dir, &version, &doc)
}

/// Versões a apagar. Ficam as com nome, todas das últimas 24 horas, a última de
/// cada dia por 30 dias e, antes disso, a última de cada semana. `offset` é a
/// diferença do fuso para o UTC, em ms, para o dia virar à meia-noite daqui.
fn expired(versions: &[Version], now: i64, offset: i64) -> Vec<i64> {
    let mut latest: HashMap<(bool, i64), i64> = HashMap::new();
    let bucket = |v: &Version| {
        let day = (v.id + offset).div_euclid(DAY);
        // 1º de janeiro de 1970 foi uma quinta; com o ajuste, a semana começa na segunda.
        let weekly = now - v.id > 30 * DAY;
        (weekly, if weekly { (day + 3).div_euclid(7) } else { day })
    };
    let old = |v: &&Version| v.name.is_empty() && now - v.id > DAY;
    for v in versions.iter().filter(old) {
        let at = latest.entry(bucket(v)).or_insert(v.id);
        *at = v.id.max(*at);
    }
    versions
        .iter()
        .filter(old)
        .filter(|v| latest[&bucket(v)] != v.id)
        .map(|v| v.id)
        .collect()
}

fn remove(dir: &Path, ids: &[i64]) -> std::io::Result<()> {
    if ids.is_empty() {
        return Ok(());
    }
    for id in ids {
        fs::remove_file(version_path(dir, *id))?;
    }
    // Imagens que nenhuma versão usa mais. Se alguma versão não puder ser lida, todas ficam.
    let mut used = HashSet::new();
    for path in fs::read_dir(dir)?.flatten().map(|e| e.path()) {
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let text = fs::read_to_string(&path)?;
        let doc = text.split_once('\n').map(|(_, doc)| doc).unwrap_or("");
        used_images(&serde_json::from_str(doc)?, &mut used);
    }
    let Ok(images) = fs::read_dir(dir.join("images")) else {
        return Ok(());
    };
    for entry in images.flatten() {
        if !used.contains(entry.file_name().to_string_lossy().as_ref()) {
            fs::remove_file(entry.path())?;
        }
    }
    Ok(())
}

fn history_dir(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    check_id(id)?;
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(data.join("history").join(id))
}

/// Roda fora da linha principal, uma operação por vez.
async fn run<T: Send + 'static>(
    app: &AppHandle,
    id: &str,
    work: impl FnOnce(&Path) -> std::io::Result<T> + Send + 'static,
) -> Result<T, String> {
    let dir = history_dir(app, id)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
        work(&dir)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())
}

fn now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_millis() as i64)
}

#[tauri::command]
pub async fn history_list(app: AppHandle, id: String) -> Result<Vec<Version>, String> {
    run(&app, &id, list).await
}

#[tauri::command]
pub async fn history_load(app: AppHandle, id: String, version: i64) -> Result<Value, String> {
    run(&app, &id, move |dir| load(dir, version)).await
}

/// `offset`: diferença do fuso para o UTC, em minutos.
#[tauri::command]
pub async fn history_save(
    app: AppHandle,
    id: String,
    doc: Value,
    name: String,
    offset: i64,
) -> Result<(), String> {
    run(&app, &id, move |dir| {
        let now = now();
        save(dir, doc, name.trim(), now)?;
        // A versão já está guardada; se a limpeza falhar, a próxima tenta de novo.
        let _ = list(dir).and_then(|v| remove(dir, &expired(&v, now, offset * 60_000)));
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn history_delete(app: AppHandle, id: String, version: i64) -> Result<(), String> {
    run(&app, &id, move |dir| remove(dir, &[version])).await
}

/// Apaga o histórico inteiro, junto com o documento.
pub fn forget(app: &AppHandle, id: &str) -> Result<(), String> {
    let dir = history_dir(app, id)?;
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    match fs::remove_dir_all(dir) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Pasta temporária própria de cada teste, apagada no fim.
    struct Temp(PathBuf);
    impl Temp {
        fn new(name: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("norma-{name}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&dir);
            Self(dir)
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn image(c: &str) -> String {
        format!("data:image/png;base64,{}", c.repeat(2000))
    }

    fn doc(text: &str, img: &str) -> Value {
        json!({ "id": "x", "updatedAt": 5, "body": [{ "text": text, "src": img }], "card": { "src": img } })
    }

    fn images(dir: &Path) -> usize {
        fs::read_dir(dir.join("images")).map_or(0, |d| d.count())
    }

    #[test]
    fn versions_come_back_whole_and_share_images() {
        let t = Temp::new("whole");
        let (a, b) = (doc("um", &image("A")), doc("dois \n 😀", &image("A")));
        save(&t.0, a.clone(), "", 1000).unwrap();
        save(&t.0, b.clone(), "Entrega", 1000).unwrap();
        let v = list(&t.0).unwrap();
        assert_eq!(v.iter().map(|v| v.id).collect::<Vec<_>>(), [1001, 1000]);
        assert_eq!(v[0].name, "Entrega");
        assert_eq!(load(&t.0, 1000).unwrap(), a);
        assert_eq!(load(&t.0, 1001).unwrap(), b);
        assert_eq!(images(&t.0), 1);
    }

    #[test]
    fn unchanged_document_is_not_repeated() {
        let t = Temp::new("same");
        let a = doc("um", &image("A"));
        let mut later = a.clone();
        later["updatedAt"] = 9.into();
        save(&t.0, a.clone(), "", 1).unwrap();
        save(&t.0, later.clone(), "", 2).unwrap();
        save(&t.0, later, "Banca", 3).unwrap();
        let v = list(&t.0).unwrap();
        assert_eq!((v.len(), v[0].name.as_str()), (1, "Banca"));
        assert_eq!(load(&t.0, 1).unwrap(), a);
        // Um segundo nome não apaga o primeiro.
        save(&t.0, a, "Final", 4).unwrap();
        assert_eq!(list(&t.0).unwrap().len(), 2);
    }

    #[test]
    fn removing_a_version_keeps_the_images_others_use() {
        let t = Temp::new("images");
        save(&t.0, doc("um", &image("A")), "", 1).unwrap();
        save(&t.0, doc("dois", &image("A")), "", 2).unwrap();
        save(&t.0, doc("três", &image("B")), "", 3).unwrap();
        remove(&t.0, &[1, 3]).unwrap();
        assert_eq!(images(&t.0), 1);
        assert_eq!(load(&t.0, 2).unwrap(), doc("dois", &image("A")));
        // Com uma versão ilegível, nenhuma imagem sai.
        save(&t.0, doc("quatro", &image("B")), "", 4).unwrap();
        fs::write(t.0.join("9.json"), "{").unwrap();
        assert!(remove(&t.0, &[4]).is_err());
        assert_eq!(images(&t.0), 2);
        assert_eq!(list(&t.0).unwrap().len(), 1);
    }

    #[test]
    fn old_versions_thin_out() {
        let hour = DAY / 24;
        let offset = -3 * hour;
        let now = 20_000 * DAY + 15 * hour;
        let v = |ago: i64, name: &str| Version {
            id: now - ago,
            name: name.into(),
            updated_at: 0.0,
        };
        // Uma versão a cada hora por 100 dias, e uma com nome no meio delas.
        let mut all: Vec<_> = (0..2400).map(|h| v(h * hour, "")).collect();
        all.push(v(50 * DAY + 1, "Banca"));
        let gone: HashSet<_> = expired(&all, now, offset).into_iter().collect();
        let kept: Vec<_> = all.iter().filter(|v| !gone.contains(&v.id)).collect();
        let within = |from: i64, to: i64| {
            let age = |v: &&&Version| now - v.id > from && now - v.id <= to;
            kept.iter().filter(age).count()
        };
        assert_eq!(within(-1, DAY), 25);
        assert!((29..=31).contains(&within(DAY, 30 * DAY)));
        assert!((11..=12).contains(&within(30 * DAY, 100 * DAY)));
        assert!(kept.iter().any(|v| v.name == "Banca"));
        // Limpar de novo, sem versões novas, não apaga mais nada.
        let kept: Vec<_> = kept.into_iter().cloned().collect();
        assert!(expired(&kept, now, offset).is_empty());
    }
}
