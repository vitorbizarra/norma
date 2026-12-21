//! Diagramação ABNT com Typst: o documento chega como JSON, o modelo
//! `abnt.typ` o lê como dados e o Typst gera as páginas (PDF ou SVG).

use std::sync::OnceLock;

use typst::diag::{FileError, FileResult, SourceDiagnostic};
use typst::foundations::{Bytes, Datetime, Duration};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_kit::fonts::FontStore;
use typst_layout::PagedDocument;

const TEMPLATE: &str = include_str!("abnt.typ");

/// Fontes do sistema (Times New Roman, Arial…) mais as embutidas no Typst,
/// carregadas uma única vez: a varredura leva um instante.
fn fonts() -> &'static FontStore {
    static FONTS: OnceLock<FontStore> = OnceLock::new();
    FONTS.get_or_init(|| {
        let mut store = FontStore::new();
        store.extend(typst_kit::fonts::system());
        store.extend(typst_kit::fonts::embedded());
        store
    })
}

fn library() -> &'static LazyHash<Library> {
    static LIBRARY: OnceLock<LazyHash<Library>> = OnceLock::new();
    LIBRARY.get_or_init(|| LazyHash::new(Library::default()))
}

/// Começa a varrer as fontes em segundo plano, para a primeira prévia não esperar.
pub fn warm_up() {
    std::thread::spawn(|| {
        fonts();
        library();
    });
}

fn file_id(path: &str) -> FileId {
    RootedPath::new(VirtualRoot::Project, VirtualPath::new(path).expect("caminho virtual válido")).intern()
}

struct NormaWorld {
    main: Source,
    data_id: FileId,
    data: Bytes,
}

impl NormaWorld {
    fn new(doc_json: String) -> Self {
        let main_id = file_id("/main.typ");
        Self {
            main: Source::new(main_id, TEMPLATE.to_string()),
            data_id: file_id("/doc.json"),
            data: Bytes::from_string(doc_json),
        }
    }
}

impl World for NormaWorld {
    fn library(&self) -> &LazyHash<Library> {
        library()
    }

    fn book(&self) -> &LazyHash<FontBook> {
        fonts().book()
    }

    fn main(&self) -> FileId {
        self.main.id()
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main.id() {
            Ok(self.main.clone())
        } else {
            Err(FileError::AccessDenied)
        }
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        if id == self.data_id {
            Ok(self.data.clone())
        } else if id == self.main.id() {
            Ok(Bytes::from_string(self.main.text().to_string()))
        } else {
            Err(FileError::AccessDenied)
        }
    }

    fn font(&self, index: usize) -> Option<Font> {
        fonts().font(index)
    }

    fn today(&self, _offset: Option<Duration>) -> Option<Datetime> {
        None
    }
}

fn describe(errors: &[SourceDiagnostic]) -> String {
    errors
        .iter()
        .map(|e| e.message.to_string())
        .collect::<Vec<_>>()
        .join("; ")
}

fn compile(doc_json: String) -> Result<PagedDocument, String> {
    let world = NormaWorld::new(doc_json);
    typst::compile::<PagedDocument>(&world)
        .output
        .map_err(|errors| format!("Falha ao diagramar o documento: {}", describe(&errors)))
}

/// Gera o PDF do documento.
pub fn pdf(doc_json: String) -> Result<Vec<u8>, String> {
    let document = compile(doc_json)?;
    typst_pdf::pdf(&document, &typst_pdf::PdfOptions::default())
        .map_err(|errors| format!("Falha ao gerar o PDF: {}", describe(&errors)))
}

/// Gera uma imagem SVG por página, para a prévia.
pub fn svg_pages(doc_json: String) -> Result<Vec<String>, String> {
    let document = compile(doc_json)?;
    let options = typst_svg::SvgOptions::default();
    Ok(document.pages().iter().map(|page| typst_svg::svg(page, &options)).collect())
}

#[cfg(test)]
pub(crate) fn compile_for_test(doc_json: String) -> Result<PagedDocument, String> {
    compile(doc_json)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Diagrama os exemplos; com NORMA_PREVIEW_DIR definido, grava cada página em PNG.
    #[test]
    fn fixtures_compile() {
        for name in ["sample", "template-tcc"] {
            let path = format!("{}/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
            let json = std::fs::read_to_string(path).unwrap();
            let doc = compile_for_test(json.clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert!(doc.pages().len() >= 9, "{name}: {} páginas", doc.pages().len());
            assert!(pdf(json).unwrap().starts_with(b"%PDF"));
            if let Ok(dir) = std::env::var("NORMA_PREVIEW_DIR") {
                let opts = typst_render::RenderOptions {
                    pixel_per_pt: typst::utils::Scalar::new(1.2),
                    ..Default::default()
                };
                for (i, page) in doc.pages().iter().enumerate() {
                    typst_render::render(page, &opts)
                        .save_png(format!("{dir}/{name}-{:02}.png", i + 1))
                        .unwrap();
                }
            }
        }
    }
}
