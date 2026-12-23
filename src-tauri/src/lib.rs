mod history;
mod lookup;
mod mcp;
mod storage;
mod typeset;
mod updater;

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager};

/// Documentos salvos como JSON, um arquivo por documento, na pasta de dados do app.
fn documents_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("documents");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Só aceita ids no formato UUID, para o nome do arquivo não sair da pasta.
fn check_id(id: &str) -> Result<(), String> {
    let valid = !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-');
    if !valid {
        return Err("Identificador de documento inválido".into());
    }
    Ok(())
}

fn document_path(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    check_id(id)?;
    Ok(documents_dir(app)?.join(format!("{id}.json")))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DocSummary {
    id: String,
    title: String,
    template: String,
    updated_at: f64,
}

#[tauri::command]
fn list_documents(app: AppHandle) -> Result<Vec<DocSummary>, String> {
    let mut out = Vec::new();
    for entry in fs::read_dir(documents_dir(&app)?)
        .map_err(|e| e.to_string())?
        .flatten()
    {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(doc) = serde_json::from_str::<Value>(&text) else {
            continue;
        };
        out.push(DocSummary {
            id: doc["id"].as_str().unwrap_or_default().to_string(),
            title: doc["meta"]["title"]
                .as_str()
                .unwrap_or_default()
                .to_string(),
            template: doc["template"].as_str().unwrap_or_default().to_string(),
            updated_at: doc["updatedAt"].as_f64().unwrap_or_default(),
        });
    }
    Ok(out)
}

#[tauri::command]
fn load_document(app: AppHandle, id: String) -> Result<Value, String> {
    let text = fs::read_to_string(document_path(&app, &id)?).map_err(|e| e.to_string())?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_document(app: AppHandle, id: String, doc: Value) -> Result<(), String> {
    let path = document_path(&app, &id)?;
    let text = serde_json::to_string(&doc).map_err(|e| e.to_string())?;
    write_and_swap(&path, &text).map_err(|e| e.to_string())
}

/// Grava ao lado e troca, para uma queda no meio não corromper o arquivo.
fn write_and_swap(path: &Path, text: &str) -> std::io::Result<()> {
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = PathBuf::from(tmp);
    fs::write(&tmp, text)
        .and_then(|_| fs::rename(&tmp, path))
        .inspect_err(|_| {
            let _ = fs::remove_file(&tmp);
        })
}

/// Apaga o documento e o histórico dele. O histórico vai antes: se falhar, o
/// documento continua na lista, e dá para tentar de novo.
#[tauri::command]
fn delete_document(app: AppHandle, id: String) -> Result<(), String> {
    let path = document_path(&app, &id)?;
    history::forget(&app, &id)?;
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
async fn render_pages(model: String) -> Result<Vec<String>, String> {
    tauri::async_runtime::spawn_blocking(move || typeset::svg_pages(model))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn export_pdf(model: String, path: String) -> Result<(), String> {
    let bytes = tauri::async_runtime::spawn_blocking(move || typeset::pdf(model))
        .await
        .map_err(|e| e.to_string())??;
    fs::write(path, bytes).map_err(|e| format!("Não foi possível salvar o arquivo: {e}"))
}

/// Grava um arquivo exportado (DOCX) no caminho que o usuário escolheu.
#[tauri::command]
fn write_file(path: String, bytes: Vec<u8>) -> Result<(), String> {
    fs::write(path, bytes).map_err(|e| format!("Não foi possível salvar o arquivo: {e}"))
}

/// Grava o backup (.norma) no caminho que o usuário escolheu.
#[tauri::command]
fn write_text(path: PathBuf, text: String) -> Result<(), String> {
    write_and_swap(&path, &text).map_err(|e| format!("Não foi possível salvar o arquivo: {e}"))
}

fn context() -> tauri::Context {
    tauri::generate_context!()
}

/// Servidor MCP pela entrada e saída padrão, sem janela.
pub fn mcp_bridge(client: &str) {
    mcp::bridge(&context().config().identifier, client)
}

pub fn run() {
    typeset::warm_up();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::PendingUpdate::default())
        .manage(mcp::Mcp::default())
        .invoke_handler(tauri::generate_handler![
            list_documents,
            load_document,
            save_document,
            delete_document,
            render_pages,
            export_pdf,
            write_file,
            write_text,
            history::history_list,
            history::history_load,
            history::history_save,
            history::history_delete,
            lookup::lookup_doi,
            lookup::lookup_isbn,
            mcp::mcp_start,
            mcp::mcp_stop,
            mcp::mcp_reply,
            mcp::mcp_render,
            mcp::mcp_command,
            mcp::mcp_connect,
            storage::temp_size,
            storage::temp_clear,
            updater::updates_available,
            updater::check_update,
            updater::download_update,
            updater::install_update
        ])
        .run(context())
        .expect("erro ao iniciar o Norma");
}
