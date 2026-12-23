//! Limpeza dos arquivos temporários: o cache da janela e os instaladores de
//! atualizações antigas. Documentos, histórico e preferências ficam fora daqui.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewWindow};

#[derive(Serialize)]
pub struct Cleaned {
    /// Bytes liberados.
    freed: u64,
    /// Bytes que continuam em uso.
    left: u64,
}

/// Tamanho da pasta, sem seguir atalhos; o que não dá para ler conta como zero.
fn size(dir: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(dir) else {
        return 0;
    };
    entries
        .flatten()
        .filter_map(|e| Some((e.path(), e.metadata().ok()?)))
        .map(|(path, meta)| {
            if meta.is_dir() {
                size(&path)
            } else {
                meta.len()
            }
        })
        .sum()
}

/// Pastas de cache da janela. No Windows, a pasta do WebView2 também guarda as
/// preferências (localStorage): só estas duas podem ser esvaziadas.
fn cache_dirs(app: &AppHandle) -> Result<Vec<PathBuf>, String> {
    if cfg!(windows) {
        let data = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
        let profile = data.join("EBWebView").join("Default");
        Ok(vec![profile.join("Cache"), profile.join("Code Cache")])
    } else {
        Ok(vec![app.path().app_cache_dir().map_err(|e| e.to_string())?])
    }
}

/// O atualizador extrai cada instalador em "Norma-<versão>-updater-<sorteio>".
fn is_installer_dir(name: &str, app_name: &str) -> bool {
    name.strip_prefix(app_name)
        .and_then(|rest| rest.strip_prefix('-'))
        .and_then(|rest| rest.split_once("-updater-"))
        .is_some_and(|(version, _)| version.starts_with(|c: char| c.is_ascii_digit()))
}

/// Instaladores que sobraram: no Windows, o app fecha antes de poder apagá-los.
fn installer_dirs(temp: &Path, app_name: &str) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(temp) else {
        return Vec::new();
    };
    entries
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| is_installer_dir(&e.file_name().to_string_lossy(), app_name))
        .map(|e| e.path())
        .collect()
}

fn installers(app: &AppHandle) -> Vec<PathBuf> {
    if !cfg!(windows) {
        return Vec::new();
    }
    installer_dirs(&std::env::temp_dir(), &app.package_info().name)
}

fn measure(app: &AppHandle) -> Result<u64, String> {
    let dirs = cache_dirs(app)?.into_iter().chain(installers(app));
    Ok(dirs.map(|d| size(&d)).sum())
}

/// Os arquivos do cache estão abertos; quem os esvazia é o próprio WebView2.
#[cfg(windows)]
async fn clear_cache(window: &WebviewWindow) -> Result<(), String> {
    use webview2_com::ClearBrowsingDataCompletedHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE, ICoreWebView2_13, ICoreWebView2Profile2,
    };
    use windows_core::Interface;

    let (done, wait) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |webview| {
            let done = std::sync::Arc::new(std::sync::Mutex::new(Some(done)));
            let finish = {
                let done = done.clone();
                move |result: windows_core::Result<()>| {
                    if let Some(done) = done.lock().unwrap_or_else(|e| e.into_inner()).take() {
                        let _ = done.send(result.map_err(|e| e.to_string()));
                    }
                }
            };
            let on_done = finish.clone();
            let started = unsafe {
                webview
                    .controller()
                    .CoreWebView2()
                    .and_then(|w| w.cast::<ICoreWebView2_13>())
                    .and_then(|w| w.Profile())
                    .and_then(|p| p.cast::<ICoreWebView2Profile2>())
                    .and_then(|p| {
                        p.ClearBrowsingData(
                            COREWEBVIEW2_BROWSING_DATA_KINDS_DISK_CACHE,
                            &ClearBrowsingDataCompletedHandler::create(Box::new(move |result| {
                                on_done(result);
                                Ok(())
                            })),
                        )
                    })
            };
            if started.is_err() {
                finish(started);
            }
        })
        .map_err(|e| e.to_string())?;
    tokio::time::timeout(std::time::Duration::from_secs(60), wait)
        .await
        .map_err(|_| "a limpeza demorou demais".to_string())?
        .map_err(|e| e.to_string())?
}

#[cfg(not(windows))]
async fn clear_cache(window: &WebviewWindow) -> Result<(), String> {
    for dir in cache_dirs(window.app_handle())? {
        for entry in fs::read_dir(dir).into_iter().flatten().flatten() {
            let _ = match entry.file_type() {
                Ok(t) if t.is_dir() => fs::remove_dir_all(entry.path()),
                _ => fs::remove_file(entry.path()),
            };
        }
    }
    Ok(())
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> T + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())
}

/// Bytes que a limpeza pode liberar.
#[tauri::command]
pub async fn temp_size(app: AppHandle) -> Result<u64, String> {
    blocking(move || measure(&app)).await?
}

#[tauri::command]
pub async fn temp_clear(app: AppHandle, window: WebviewWindow) -> Result<Cleaned, String> {
    let handle = app.clone();
    let before = blocking(move || measure(&handle)).await??;
    clear_cache(&window).await?;
    blocking(move || {
        for dir in installers(&app) {
            // Um instalador ainda aberto fica para a próxima limpeza.
            let _ = fs::remove_dir_all(dir);
        }
        let left = measure(&app)?;
        Ok(Cleaned {
            freed: before.saturating_sub(left),
            left,
        })
    })
    .await?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_our_installers_are_found() {
        let temp = std::env::temp_dir().join(format!("norma-storage-{}", std::process::id()));
        let _ = fs::remove_dir_all(&temp);
        for name in [
            "Norma-0.5.0-updater-0t23yL",
            "Norma Teste-0.1.1-updater-wxR7v0",
            "Norma-notas-updater-x",
            "Norma-0.5.0",
            "norma-v05",
        ] {
            fs::create_dir_all(temp.join(name)).unwrap();
        }
        // Um arquivo com o mesmo nome não é do atualizador.
        fs::write(temp.join("Norma-0.4.0-updater-abc"), "x").unwrap();
        let found = installer_dirs(&temp, "Norma");
        assert_eq!(found, [temp.join("Norma-0.5.0-updater-0t23yL")]);

        fs::create_dir_all(found[0].join("sub")).unwrap();
        fs::write(found[0].join("a.exe"), [0; 10]).unwrap();
        fs::write(found[0].join("sub").join("b"), [0; 5]).unwrap();
        assert_eq!(size(&found[0]), 15);
        assert_eq!(size(&temp.join("nada")), 0);
        fs::remove_dir_all(&temp).unwrap();
    }
}
