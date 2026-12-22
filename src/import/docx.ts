// Abre um .docx existente: o mammoth converte para HTML, e aqui o HTML é
// adaptado ao esquema do Norma (títulos sem a numeração manual, figuras e
// tabelas com legenda e fonte, notas de rodapé, resumos e referências).
import { generateJSON } from "@tiptap/core";
import { emptyReference } from "../abnt/references";
import { newDocument } from "../abnt/templates";
import { documentExtensions } from "../editor/schema";
import type { NormaDoc, Reference } from "../types";

export interface ImportResult {
  doc: NormaDoc;
  notes: string[];
}

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const norm = (s: string) =>
  clean(s)
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// O número pode faltar: em legendas com campo SEQ não atualizado, o Word ainda não o calculou.
const CAPTION = /^(figura|grafico|fotografia|mapa|esquema|fluxograma|ilustracao|imagem|tabela|quadro)\s*\d*\s*[-–—:.]\s*/i;
const KIND_OF: Record<string, string> = {
  figura: "figura",
  ilustracao: "figura",
  imagem: "figura",
  grafico: "grafico",
  fotografia: "fotografia",
  mapa: "mapa",
  esquema: "esquema",
  fluxograma: "fluxograma",
  tabela: "tabela",
  quadro: "quadro",
};

function captionOf(el: Element | null): { kind: string; text: string } | null {
  if (!el || el.tagName !== "P") return null;
  const t = clean(el.textContent);
  const m = CAPTION.exec(norm(t));
  if (!m) return null;
  return { kind: KIND_OF[m[1].toLowerCase()] ?? "figura", text: t.slice(m[0].length).trim() };
}

function sourceOf(el: Element | null): string | null {
  if (!el || el.tagName !== "P") return null;
  const m = /^fonte\s*:\s*/i.exec(clean(el.textContent));
  return m ? clean(el.textContent).slice(m[0].length) : null;
}

function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 0, h: 0 });
    img.src = src;
  });
}

/** Remove os primeiros `n` caracteres (espaços seguidos contam como um). */
function dropPrefix(el: Element, n: number) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = n;
  let start = true;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    let s = (node.textContent ?? "").replace(/\s+/g, " ");
    if (start) s = s.trimStart();
    const cut = Math.min(left, s.length);
    left -= cut;
    s = s.slice(cut);
    node.textContent = s;
    if (s) start = false;
    if (!left && s) return;
  }
}

const IMAGE_TYPES = /^data:image\/(png|jpeg|gif|svg\+xml|webp);base64,/;

/** Elementos que vêm em volta do resumo, muitas vezes com o título em parágrafo comum, sem estilo de título. */
const FRONT_TITLES = ["resumo", "abstract", "resumen", "resume", "agradecimentos", "dedicatoria", "epigrafe"];

/** Texto até o próximo título (h1–h6, ou parágrafo com um dos nomes em `stops`), removendo os elementos do caminho. */
function takeUntilHeading(start: Element, stops: string[] = []): Element[] {
  const taken: Element[] = [];
  let el = start.nextElementSibling;
  while (el && !/^H[1-6]$/.test(el.tagName) && !(el.tagName === "P" && stops.includes(norm(el.textContent ?? "")))) {
    const next = el.nextElementSibling;
    taken.push(el);
    el.remove();
    el = next;
  }
  return taken;
}

/** Acha um título de elemento (RESUMO, SUMÁRIO…) em h1–h6 ou em parágrafo isolado. */
function findTitle(root: HTMLElement, names: string[]): Element | null {
  for (const el of Array.from(root.children)) {
    if (!/^(H[1-6]|P)$/.test(el.tagName)) continue;
    const t = norm(el.textContent ?? "");
    if (names.includes(t)) return el;
  }
  return null;
}

export async function importDocx(file: ArrayBuffer, fileName: string): Promise<ImportResult> {
  const mammoth = (await import("mammoth")).default;
  const { value: html, messages } = await mammoth
    .convertToHtml(
    { arrayBuffer: file },
    {
      styleMap: [
        "p[style-name='Título 1'] => h1:fresh",
        "p[style-name='Título 2'] => h2:fresh",
        "p[style-name='Título 3'] => h3:fresh",
        "p[style-name='Título 4'] => h4:fresh",
        "p[style-name='Título 5'] => h5:fresh",
        ...[2, 3, 4, 5].map((l) => `p[style-name='Subtítulo de apêndice ${l}'] => h${l}:fresh`),
        "p[style-name='Citação'] => blockquote > p:fresh",
        "p[style-name='Quote'] => blockquote > p:fresh",
        "p[style-name='Citação Intensa'] => blockquote > p:fresh",
      ],
    },
  )
    .catch(() => {
      throw new Error("não é um documento do Word (.docx) válido.");
    });
  const notes: string[] = [];
  const root = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  const doc = newDocument("tcc", { type: "doc", content: [] });
  doc.meta.title = fileName.replace(/\.docx$/i, "");

  // Notas de rodapé: o mammoth põe as chamadas como links e o texto numa lista ao fim.
  const noteText = new Map<string, string>();
  for (const li of Array.from(root.querySelectorAll('li[id^="footnote-"], li[id^="endnote-"]'))) {
    li.querySelectorAll('a[href^="#footnote-ref"], a[href^="#endnote-ref"]').forEach((a) => a.remove());
    noteText.set(li.id, clean(li.textContent));
    const list = li.parentElement;
    li.remove();
    if (list && !list.children.length) list.remove();
  }
  for (const a of Array.from(root.querySelectorAll('a[href^="#footnote-"], a[href^="#endnote-"]'))) {
    const id = a.getAttribute("href")!.slice(1);
    const span = document.createElement("span");
    span.setAttribute("data-footnote", "");
    span.setAttribute("data-text", noteText.get(id) ?? "");
    (a.closest("sup") ?? a).replaceWith(span);
  }

  // Sumário e listas do Word: o Norma gera os seus.
  for (const el of Array.from(root.children)) {
    const t = clean(el.textContent);
    if (el.tagName === "P" && (/\.{4,}\s*\d+$/.test(t) || /\t\d+$/.test(el.textContent ?? ""))) el.remove();
  }
  for (const name of [["sumario"], ["lista de figuras", "lista de ilustracoes", "lista de tabelas", "lista de quadros", "lista de graficos", "lista de siglas", "lista de abreviaturas", "lista de abreviaturas e siglas"]]) {
    let title: Element | null;
    while ((title = findTitle(root, name))) {
      takeUntilHeading(title);
      title.remove();
    }
  }

  // Resumo e abstract vão para os dados do trabalho.
  const abstractFrom = (names: string[], label: RegExp): { text: string; keywords: string } | null => {
    const title = findTitle(root, names);
    if (!title) return null;
    const parts = takeUntilHeading(title, FRONT_TITLES).map((e) => clean(e.textContent)).filter(Boolean);
    title.remove();
    let keywords = "";
    const text = parts
      .filter((p) => {
        const m = label.exec(p);
        if (m) keywords = p.slice(m[0].length).trim();
        return !m;
      })
      .join("\n");
    return { text, keywords };
  };
  const pt = abstractFrom(["resumo"], /^palavras[- ]chave\s*:\s*/i);
  if (pt) [doc.meta.abstractPt, doc.meta.keywordsPt] = [pt.text, pt.keywords];
  const en = abstractFrom(["abstract"], /^key[- ]?words\s*:\s*/i);
  if (en) [doc.meta.abstractEn, doc.meta.keywordsEn] = [en.text, en.keywords];

  // Referências escritas à mão viram referências em texto livre.
  const refsTitle = findTitle(root, ["referencias", "referencias bibliograficas", "bibliografia"]);
  const references: Reference[] = [];
  if (refsTitle) {
    for (const el of takeUntilHeading(refsTitle)) {
      const raw = clean(el.innerHTML.replace(/<\/?(strong|b)>/g, "**").replace(/<[^>]+>/g, ""));
      const text = new DOMParser().parseFromString(raw, "text/html").body.textContent ?? "";
      if (clean(text)) references.push({ ...emptyReference("livre"), raw: clean(text) });
    }
    refsTitle.remove();
  }
  doc.references = references;

  // Elementos pré-textuais (capa, folha de rosto…): o texto começa no primeiro título de seção.
  const headings = Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6"));
  const intro = headings.find((h) => /introdu/.test(norm(h.textContent ?? ""))) ?? headings[0];
  if (intro && intro.parentElement === root) {
    let el = intro.previousElementSibling;
    let dropped = 0;
    while (el) {
      const prev = el.previousElementSibling;
      el.remove();
      dropped++;
      el = prev;
    }
    if (dropped) notes.push("Capa, folha de rosto e demais elementos pré-textuais foram deixados de fora: preencha-os em Dados do trabalho.");
  }

  // Títulos: sem a numeração manual (o Norma numera) e no máximo cinco níveis.
  let post: string | null = null;
  for (const h of Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6"))) {
    const level = Math.min(5, Number(h.tagName[1]));
    const full = clean(h.textContent);
    let t = full.replace(/^\d+(\.\d+)*\.?\s+/, "");
    const m = /^(ap[eê]ndice|anexo)\s+[a-z]{1,2}\s*[-–—:]\s*/i.exec(t);
    if (m) {
      post = /anexo/i.test(m[1]) ? "anexo" : "apendice";
      t = t.slice(m[0].length);
    }
    const nh = document.createElement(`h${level}`);
    // Tira só o prefixo, para notas de rodapé e itálicos do título continuarem.
    nh.append(...Array.from(h.childNodes));
    dropPrefix(nh, full.length - t.length);
    // O negrito dos títulos vem do estilo, não do texto.
    nh.querySelectorAll("strong, b").forEach((b) => b.replaceWith(...Array.from(b.childNodes)));
    if (m && level === 1 && post) nh.setAttribute("data-post", post);
    h.replaceWith(nh);
  }

  // Ilustrações: imagem com a legenda acima ("Figura 1 – …") e a fonte abaixo.
  let skipped = 0;
  for (const img of Array.from(root.querySelectorAll("img"))) {
    const src = img.getAttribute("src") ?? "";
    // EMF, WMF, TIFF e BMP não abrem no editor nem no PDF.
    if (!IMAGE_TYPES.test(src)) {
      skipped++;
      img.remove();
      continue;
    }
    const holder = img.closest("p") ?? img;
    const fig = document.createElement("figure");
    fig.setAttribute("data-norma-figure", "");
    fig.setAttribute("data-src", src);
    const { w, h } = await imageSize(src);
    fig.setAttribute("data-natw", String(w));
    fig.setAttribute("data-nath", String(h));
    fig.setAttribute("data-width", String(w && w < 605 ? Math.max(25, Math.round((w / 605) * 20) * 5) : 75));
    const cap = captionOf(holder.previousElementSibling);
    if (cap) {
      fig.setAttribute("data-kind", ["tabela", "quadro"].includes(cap.kind) ? "figura" : cap.kind);
      fig.setAttribute("data-caption", cap.text);
      holder.previousElementSibling!.remove();
    }
    const source = sourceOf(holder.nextElementSibling);
    if (source !== null) {
      fig.setAttribute("data-source", source);
      holder.nextElementSibling!.remove();
    }
    // O texto que dividia o parágrafo com a imagem continua como parágrafo.
    const rest = holder !== img && clean(holder.textContent) ? holder : null;
    img.remove();
    if (rest) rest.after(fig);
    else holder.replaceWith(fig);
  }

  // Tabelas: legenda acima, fonte abaixo; a primeira linha vira cabeçalho.
  for (const table of Array.from(root.querySelectorAll("table"))) {
    const wrap = document.createElement("div");
    wrap.setAttribute("data-norma-table", "");
    const cap = captionOf(table.previousElementSibling);
    wrap.setAttribute("data-kind", cap?.kind === "quadro" ? "quadro" : "tabela");
    if (cap) {
      wrap.setAttribute("data-caption", cap.text);
      table.previousElementSibling!.remove();
    }
    const source = sourceOf(table.nextElementSibling);
    if (source !== null) {
      wrap.setAttribute("data-source", source);
      table.nextElementSibling!.remove();
    }
    const first = table.querySelector("tr");
    first?.querySelectorAll("td").forEach((td) => {
      const th = document.createElement("th");
      for (const a of ["colspan", "rowspan"]) if (td.hasAttribute(a)) th.setAttribute(a, td.getAttribute(a)!);
      th.innerHTML = td.innerHTML;
      td.replaceWith(th);
    });
    table.replaceWith(wrap);
    wrap.appendChild(table);
  }

  doc.body = generateJSON(root.innerHTML, documentExtensions());
  if (!doc.body.content?.length) doc.body.content = [{ type: "paragraph" }];

  const warnings = messages.filter((m) => m.type === "warning").length;
  if (references.length)
    notes.push(references.length === 1 ? "1 referência importada como texto livre." : `${references.length} referências importadas como texto livre.`);
  if (skipped)
    notes.push(skipped === 1 ? "1 imagem em formato não suportado (EMF, WMF…) ficou de fora." : `${skipped} imagens em formato não suportado (EMF, WMF…) ficaram de fora.`);
  if (warnings) notes.push(warnings === 1 ? "1 elemento de formatação do Word foi ignorado." : `${warnings} elementos de formatação do Word foram ignorados.`);
  return { doc, notes };
}
