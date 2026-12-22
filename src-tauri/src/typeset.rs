//! Diagramação ABNT com Typst: o documento chega como JSON, o modelo
//! `abnt.typ` o lê como dados e o Typst gera as páginas (PDF ou SVG).

use std::collections::HashMap;
use std::sync::OnceLock;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use serde_json::Value;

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
    RootedPath::new(
        VirtualRoot::Project,
        VirtualPath::new(path).expect("caminho virtual válido"),
    )
    .intern()
}

struct NormaWorld {
    main: Source,
    /// O documento (/doc.json) e as imagens (/img/<nome>), por arquivo virtual.
    files: HashMap<FileId, Bytes>,
}

impl NormaWorld {
    /// As imagens chegam em base64 no campo `images` do modelo; viram arquivos
    /// virtuais, e o JSON segue sem elas.
    fn new(doc_json: String) -> Result<Self, String> {
        let mut model: Value =
            serde_json::from_str(&doc_json).map_err(|e| format!("Modelo inválido: {e}"))?;
        let mut files = HashMap::new();
        if let Some(Value::Object(images)) = model.as_object_mut().and_then(|m| m.remove("images"))
        {
            for (name, data) in images {
                let valid = !name.is_empty()
                    && name
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-');
                let Some(b64) = data.as_str().filter(|_| valid) else {
                    continue;
                };
                let bytes = STANDARD
                    .decode(b64)
                    .map_err(|e| format!("Imagem {name} inválida: {e}"))?;
                files.insert(file_id(&format!("/img/{name}")), Bytes::new(bytes));
            }
        }
        files.insert(file_id("/doc.json"), Bytes::from_string(model.to_string()));
        Ok(Self {
            main: Source::new(file_id("/main.typ"), TEMPLATE.to_string()),
            files,
        })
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
        if let Some(bytes) = self.files.get(&id) {
            Ok(bytes.clone())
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
    let world = NormaWorld::new(doc_json)?;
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
    Ok(document
        .pages()
        .iter()
        .map(|page| typst_svg::svg(page, &options))
        .collect())
}

/// Páginas pedidas em PNG, contadas a partir de 1, e o total de páginas do documento.
pub fn png_pages(doc_json: String, first: usize, count: usize) -> Result<Rendered, String> {
    let document = compile(doc_json)?;
    let options = typst_render::RenderOptions {
        pixel_per_pt: typst::utils::Scalar::new(1.5),
        ..Default::default()
    };
    let pages = document
        .pages()
        .iter()
        .skip(first.saturating_sub(1))
        .take(count)
        .map(|page| {
            typst_render::render(page, &options)
                .encode_png()
                .map(|png| STANDARD.encode(png))
                .map_err(|e| e.to_string())
        })
        .collect::<Result<_, _>>()?;
    Ok(Rendered {
        total: document.pages().len(),
        pages,
    })
}

#[derive(serde::Serialize)]
pub struct Rendered {
    total: usize,
    /// PNG em base64.
    pages: Vec<String>,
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
        for name in [
            "sample",
            "template-tcc",
            "article",
            "full-tcc",
            "full-artigo",
            "edge",
        ] {
            let path = format!("{}/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
            let json = std::fs::read_to_string(path).unwrap();
            let doc = compile_for_test(json.clone()).unwrap_or_else(|e| panic!("{name}: {e}"));
            assert!(
                doc.pages().len()
                    >= if name == "article" || name == "full-artigo" {
                        2
                    } else {
                        9
                    },
                "{name}: {} páginas",
                doc.pages().len()
            );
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

    fn fixture(name: &str) -> serde_json::Value {
        let path = format!("{}/fixtures/{name}.json", env!("CARGO_MANIFEST_DIR"));
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap()
    }

    /// Texto de cada página, na ordem em que foi diagramado.
    fn page_texts(doc: &serde_json::Value) -> Vec<String> {
        fn collect(frame: &typst::layout::Frame, out: &mut String) {
            for (_, item) in frame.items() {
                match item {
                    typst::layout::FrameItem::Group(group) => collect(&group.frame, out),
                    typst::layout::FrameItem::Text(text) => out.push_str(&text.text),
                    _ => {}
                }
            }
        }
        let doc = compile_for_test(doc.to_string()).unwrap();
        doc.pages()
            .iter()
            .map(|page| {
                let mut out = String::new();
                collect(&page.frame, &mut out);
                out
            })
            .collect()
    }

    fn page_with(pages: &[String], text: &str) -> usize {
        pages
            .iter()
            .position(|p| p.starts_with(text))
            .unwrap_or_else(|| panic!("nenhuma página começa com {text}"))
    }

    /// NBR 14724: a lista de siglas vem depois da lista de tabelas e antes do sumário.
    #[test]
    fn abbreviations_come_before_the_toc() {
        let mut doc = fixture("sample");
        let pages = page_texts(&doc);
        let list = page_with(&pages, "LISTA DE SIGLAS");
        assert_eq!(list, page_with(&pages, "LISTA DE TABELAS") + 1);
        assert_eq!(list + 1, page_with(&pages, "SUMÁRIO"));

        doc["pre"]["abbreviations"] = serde_json::Value::Null;
        assert_eq!(page_texts(&doc).len(), pages.len() - 1);
    }

    /// NBR 14724, 5.3: a ficha é o verso da folha de rosto e não entra na contagem.
    #[test]
    fn catalog_card_does_not_count_as_a_page() {
        for name in ["sample", "edge"] {
            let mut doc = fixture(name);
            let with = page_texts(&doc);
            assert_eq!(
                with[2], "",
                "{name}: a ficha vem logo após a folha de rosto"
            );
            doc["pre"]["catalogCard"] = serde_json::Value::Null;
            let mut without = page_texts(&doc);
            // Fora a página da ficha, nada muda: nem os números, nem o sumário.
            without.insert(2, String::new());
            assert_eq!(with, without, "{name}");
        }
    }

    /// Cada referência cruzada leva à página do item citado, também com o alvo mais adiante.
    #[test]
    fn cross_references_link_to_their_targets() {
        use typst::introspection::Introspector;
        use typst::layout::{Frame, FrameItem};
        use typst::model::Destination;

        fn links(frame: &Frame, out: &mut Vec<Destination>) {
            for (_, item) in frame.items() {
                match item {
                    FrameItem::Group(group) => links(&group.frame, out),
                    FrameItem::Link(to, _) => out.push(to.clone()),
                    _ => {}
                }
            }
        }

        for name in ["sample", "article"] {
            let json = fixture(name);
            let pages = page_texts(&json);
            let find = |text: &str| pages.iter().rposition(|p| p.contains(text)).unwrap();
            let doc = compile_for_test(json.to_string()).unwrap();

            let mut found = Vec::new();
            links(&doc.pages()[find("Como se vê na")].frame, &mut found);
            let to: Vec<usize> = found
                .iter()
                .filter_map(|d| match d {
                    Destination::Location(at) => {
                        Some(doc.introspector().page(*at).unwrap().get() - 1)
                    }
                    _ => None,
                })
                .collect();
            let targets = [
                "Gradiente de exemplo",
                "Resultados por grupo",
                "Texto dos objetivos",
                "Perguntas aplicadas",
            ];
            assert_eq!(to, targets.map(find), "{name}");
        }
    }

    /// Entrelinha 1,5 em 12 pt: 20,7 pt de uma linha à outra. Nos 24,7 cm úteis cabem 34
    /// (a última não precisa do espaço abaixo); com entrelinha menor caberiam mais.
    #[test]
    fn one_and_a_half_line_spacing() {
        let base = fixture("template-tcc");
        let pages = |font: &str, lines: usize| {
            let mut doc = base.clone();
            doc["settings"]["font"] = font.into();
            doc["body"] =
                vec![serde_json::json!({ "t": "p", "runs": [{ "s": "Linha" }] }); lines].into();
            compile_for_test(doc.to_string()).unwrap().pages().len()
        };
        for font in ["times", "arial"] {
            let one = pages(font, 1);
            assert_eq!(pages(font, 34), one, "{font}: 34 linhas cabem numa página");
            assert_eq!(
                pages(font, 35),
                one + 1,
                "{font}: a 35ª linha vai para a próxima"
            );
        }
    }
}
