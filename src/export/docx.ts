// Exportação para Word (.docx) com estilos ABNT: margens, espaçamentos,
// títulos numerados com estilo de título (o sumário do Word os reconhece),
// legendas com campo SEQ (as listas de ilustrações também), notas de rodapé,
// paginação contada a partir da folha de rosto e exibida a partir da introdução.
import {
  AlignmentType,
  Bookmark,
  BorderStyle,
  Document,
  Footer,
  FootnoteReferenceRun,
  Header,
  ImportedXmlComponent,
  HeadingLevel,
  ImageRun,
  LineRuleType,
  Packer,
  PageNumber,
  Paragraph,
  SequentialIdentifier,
  Tab,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  VerticalAlignSection,
  WidthType,
  type ISectionOptions,
  type ParagraphChild,
} from "docx";
import JSZip from "jszip";
import type { Run } from "../abnt/references";
import type { Block, ExportModel } from "./model";

const cm = (v: number) => Math.round(v * 566.93);
const LINE_15 = 360;
const LINE_1 = 240;
/** Largura útil da folha (16 cm) em pixels a 96 dpi, a unidade das imagens no docx. */
const TEXT_WIDTH_PX = 605;

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
];

const b64ToBytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Word lê PNG, JPEG e GIF; SVG e WebP viram PNG antes de entrar. */
async function wordImage(name: string, b64: string): Promise<{ type: "png" | "jpg" | "gif"; data: Uint8Array }> {
  const ext = name.split(".").pop();
  if (ext === "png" || ext === "jpg" || ext === "gif") return { type: ext, data: b64ToBytes(b64) };
  const mime = ext === "svg" ? "image/svg+xml" : "image/webp";
  const img = new Image();
  img.src = `data:${mime};base64,${b64}`;
  await img.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((ok) => canvas.toBlob((b) => ok(b!), "image/png"));
  return { type: "png", data: new Uint8Array(await blob.arrayBuffer()) };
}

/**
 * Acertos que a biblioteca não oferece, feitos no arquivo pronto: o filete das
 * notas sem o recuo de parágrafo e, no artigo, a nota sobre a autoria chamada
 * por "*", fora da numeração (como no PDF).
 */
async function finishNotes(bytes: Uint8Array, authorNote: boolean): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const notesFile = zip.file("word/footnotes.xml");
  if (!notesFile) return bytes;
  let notes = await notesFile.async("string");
  notes = notes.replace(/(<w:footnote [^>]*w:type="(?:separator|continuationSeparator)"[^>]*>.*?)<\/w:pPr>/gs, '$1<w:ind w:firstLine="0"/></w:pPr>');
  notes = notes.replace(/<w:r>(?:(?!<\/w:r>).)*<w:footnoteRef\s*\/><\/w:r>(?=<w:r><w:(?:separator|continuationSeparator)\s*\/>)/gs, "");
  // Sem esta declaração, o Word ignora o separador do arquivo e usa o dele.
  const settings = await zip.file("word/settings.xml")!.async("string");
  zip.file("word/settings.xml", settings.replace("<w:compat>", '<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat>'));
  if (authorNote) {
    const body = await zip.file("word/document.xml")!.async("string");
    // A nota de autoria é a primeira do documento.
    const ref = /<w:footnoteReference w:id="(\d+)"\s*\/>/.exec(body);
    if (ref) {
      zip.file("word/document.xml", body.replace(ref[0], `<w:footnoteReference w:customMarkFollows="1" w:id="${ref[1]}"/><w:t>*</w:t>`));
      notes = notes.replace(new RegExp(`(<w:footnote [^>]*w:id="${ref[1]}"[^>]*>.*?)<w:footnoteRef\\s*/>`, "s"), "$1<w:t>*</w:t>");
    }
  }
  zip.file("word/footnotes.xml", notes);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

export async function buildDocx(m: ExportModel): Promise<Uint8Array> {
  const article = m.layout === "article";
  const font = m.settings.font === "arial" ? "Arial" : "Times New Roman";
  const size = m.settings.size * 2;
  const small = m.settings.small * 2;
  const indent = cm(m.settings.indent);
  /** Uma linha em branco de 1,5 (NBR 14724) em volta de títulos, citações e ilustrações: 1,725 vez o corpo, em vigésimos de ponto. */
  const blank = Math.round((m.settings.size * 1.725) * 20);

  const images = new Map<string, Awaited<ReturnType<typeof wordImage>>>();
  for (const [name, b64] of Object.entries(m.images)) images.set(name, await wordImage(name, b64));

  const noteParagraph = (text: string) =>
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      indent: { firstLine: 0 },
      spacing: { line: LINE_1 },
      children: [new TextRun({ text, size: small })],
    });

  /**
   * Campo do Word que repete o número do item marcado e o acompanha quando os campos são
   * atualizados. Vai na forma completa: a simples (fldSimple) sumiria ao reabrir o arquivo no Norma.
   */
  const crossRef = (r: Run, extra: { size?: number; bold?: boolean }): ParagraphChild[] => {
    const mark = (type: string) => new TextRun({ children: [new ImportedXmlComponent("w:fldChar", { "w:fldCharType": type })], ...extra });
    const code = new ImportedXmlComponent("w:instrText", { "xml:space": "preserve" });
    // MERGEFORMAT mantém a aparência do texto em volta, e não a do título citado.
    // Em título com letras maiúsculas, a referência também fica assim.
    const upper = /\p{Lu}{2}/u.test(r.s) ? "\\* Upper " : "";
    code.push(` REF ${r.ref} \\h ${upper}\\* MERGEFORMAT `);
    return [mark("begin"), new TextRun({ children: [code], ...extra }), mark("separate"), new TextRun({ text: r.s, ...extra }), mark("end")];
  };
  /** "APÊNDICE A" → "Apêndice A". */
  const postLabel = (s: string) => s.replace(/^(\S)(\S*)/, (_, a: string, z: string) => a + z.toLocaleLowerCase("pt-BR"));
  /** Marca o trecho que as referências cruzadas repetem. */
  const marked = (anchor: string | undefined, children: ParagraphChild[]): ParagraphChild[] => (anchor ? [new Bookmark({ id: anchor, children })] : children);

  const runs = (rs: Run[], extra: { size?: number; bold?: boolean } = {}): ParagraphChild[] =>
    rs.flatMap((r) =>
      r.fn !== undefined
        ? new FootnoteReferenceRun({ children: [noteParagraph(r.fn)] })
        : r.ref
          ? crossRef(r, extra)
        : r.br
          ? new TextRun({ text: "", break: 1 })
          : new TextRun({
              text: r.s,
              bold: r.b || extra.bold,
              italics: r.i,
              underline: r.u ? {} : undefined,
              superScript: r.sup,
              subScript: r.sub,
              size: extra.size,
            }),
    );
  const text = (s: string, extra: { size?: number; bold?: boolean; italics?: boolean } = {}) => new TextRun({ text: s, ...extra });
  const center = (children: ParagraphChild[], opts: { before?: number; pageBreak?: boolean } = {}) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      indent: { firstLine: 0 },
      spacing: { before: opts.before ?? 0, after: 0 },
      pageBreakBefore: opts.pageBreak,
      children,
    });
  const preTitle = (s: string, pageBreak = true) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      indent: { firstLine: 0 },
      spacing: { after: blank },
      pageBreakBefore: pageBreak,
      children: [text(s.toLocaleUpperCase("pt-BR"), { bold: true })],
    });
  const upper = (s: string) => s.toLocaleUpperCase("pt-BR");
  const titleRuns = () => [
    text(upper(m.meta.title), { bold: true }),
    ...(m.meta.subtitle ? [text(`: ${m.meta.subtitle}`)] : []),
  ];
  const natureParas = (withAdvisor: boolean) => {
    const opts = { indent: { left: cm(8), firstLine: 0 }, spacing: { line: LINE_1, after: 0 }, alignment: AlignmentType.JUSTIFIED };
    const out = [new Paragraph({ ...opts, spacing: { ...opts.spacing, before: cm(2.5) }, children: [text(m.meta.nature)] })];
    if (withAdvisor && m.meta.advisor)
      out.push(new Paragraph({ ...opts, spacing: { ...opts.spacing, before: LINE_1 }, children: [text(`Orientador(a): ${m.meta.advisor}`)] }));
    if (withAdvisor && m.meta.coadvisor)
      out.push(new Paragraph({ ...opts, spacing: { ...opts.spacing, before: m.meta.advisor ? 0 : LINE_1 }, children: [text(`Coorientador(a): ${m.meta.coadvisor}`)] }));
    return out;
  };
  // Cidade e ano vão no rodapé da seção: ficam no pé da folha com título de qualquer tamanho.
  const cityYear = () => ({ default: new Footer({ children: [center([text(upper(m.meta.city))]), center([text(m.meta.year)])] }) });
  const abstractParas = (pageBreak: boolean) =>
    m.pre.abstracts.flatMap((a) => [
      article
        ? new Paragraph({
            alignment: AlignmentType.CENTER,
            indent: { firstLine: 0 },
            spacing: { before: blank, after: 0 },
            children: [text(upper(a.title), { bold: true })],
          })
        : preTitle(a.title, pageBreak),
      ...a.paras.map((p) => new Paragraph({ indent: { firstLine: 0 }, spacing: article ? { line: LINE_1 } : undefined, children: runs(p) })),
      new Paragraph({
        indent: { firstLine: 0 },
        spacing: { before: blank },
        children: [text(`${a.keywordsLabel}: `, { bold: true }), text(a.keywords)],
      }),
    ]);

  // --- Ilustrações e tabelas: identificação acima, fonte abaixo, em fonte menor.
  const captionPara = (label: string, caption: Run[], anchor?: string) =>
    new Paragraph({
      // O estilo dá o tamanho também ao número, que é um campo do Word.
      style: "Caption",
      alignment: AlignmentType.CENTER,
      indent: { firstLine: 0 },
      spacing: { before: blank, line: LINE_1, after: 60 },
      keepNext: true,
      children: [
        // Sem tamanho próprio, que iria junto para o meio do texto na referência cruzada.
        ...marked(anchor, [text(`${label} `), new SequentialIdentifier(label)]),
        text(caption.length ? " – " : "", { size: small }),
        ...runs(caption, { size: small }),
      ],
    });
  const sourcePara = (source: Run[], align: "left" | "center") =>
    new Paragraph({
      alignment: align === "left" ? AlignmentType.LEFT : AlignmentType.CENTER,
      indent: { firstLine: 0 },
      spacing: { before: 60, line: LINE_1, after: blank },
      children: source.length ? [text("Fonte: ", { size: small }), ...runs(source, { size: small })] : [],
    });
  const line = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const tableOf = (b: Extract<Block, { t: "table" }>) => {
    const quadro = b.kind === "quadro";
    return new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: line,
        bottom: line,
        left: quadro ? line : none,
        right: quadro ? line : none,
        insideHorizontal: quadro ? line : none,
        insideVertical: quadro ? line : none,
      },
      rows: b.rows.map(
        (row, ri) =>
          new TableRow({
            tableHeader: ri === 0 && b.header,
            cantSplit: true,
            children: row.map((cell) => {
              return new TableCell({
                columnSpan: cell.cols > 1 ? cell.cols : undefined,
                rowSpan: cell.rows > 1 ? cell.rows : undefined,
                borders: !quadro && b.header && ri === 0 ? { bottom: line } : undefined,
                margins: { left: 80, right: 80, top: 40, bottom: 40 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    indent: { firstLine: 0 },
                    spacing: { line: LINE_1 },
                    children: runs(cell.runs, { size: small }),
                  }),
                ],
              });
            }),
          }),
      ),
    });
  };

  // --- Blocos do texto.
  const blocks = (list: Block[]): (Paragraph | Table)[] => {
    const out: (Paragraph | Table)[] = [];
    // A quebra de página vai no parágrafo seguinte, para não sobrar uma linha em branco no topo.
    let breakNext = false;
    for (const b of list) {
      if (breakNext && b.t !== "p") {
        out.push(new Paragraph({ pageBreakBefore: true, children: [] }));
        breakNext = false;
      }
      switch (b.t) {
        case "h": {
          if (b.post) {
            out.push(
              new Paragraph({
                // Só o título do apêndice entra no sumário; as subdivisões têm a mesma aparência, sem nível.
                ...(b.level === 1 ? { heading: HeadingLevel.HEADING_1 } : { style: `PostHeading${b.level}` }),
                alignment: b.level === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
                pageBreakBefore: b.level === 1 && !article,
                children: b.anchor
                  ? // "Apêndice A" só aparece em maiúsculas aqui; quem o cita recebe a grafia normal.
                    [...marked(b.anchor, [new TextRun({ text: postLabel(b.runs[0].s), allCaps: true })]), ...runs(b.runs.slice(1))]
                  : runs(b.runs),
              }),
            );
            break;
          }
          const hang = cm(0.3 + b.number.length * 0.2);
          out.push(
            new Paragraph({
              heading: HEADINGS[b.level - 1],
              indent: { left: hang, hanging: hang },
              pageBreakBefore: b.level === 1 && !article,
              children: [...marked(b.anchor, [text(b.number)]), new TextRun({ children: [new Tab()] }), ...runs(b.runs)],
            }),
          );
          break;
        }
        case "p":
          out.push(new Paragraph({ pageBreakBefore: breakNext || undefined, children: runs(b.runs) }));
          breakNext = false;
          break;
        case "quote":
          b.paras.forEach((p, i) =>
            out.push(
              new Paragraph({
                indent: { left: cm(4), firstLine: 0 },
                spacing: { line: LINE_1, before: i === 0 ? blank : 0, after: i === b.paras.length - 1 ? blank : 0 },
                children: runs(p, { size: small }),
              }),
            ),
          );
          break;
        case "list":
          b.items.forEach((item) =>
            out.push(
              new Paragraph({
                indent: { left: indent + cm(0.75 * (item.level + 1)), hanging: cm(0.75) },
                children: [text(item.marker), new TextRun({ children: [new Tab()] }), ...runs(item.runs)],
              }),
            ),
          );
          break;
        case "figure": {
          const img = images.get(b.img);
          if (!img) break;
          const width = Math.round((TEXT_WIDTH_PX * b.width) / 100);
          const height = b.natW && b.natH ? Math.round((width * b.natH) / b.natW) : Math.round(width * 0.66);
          out.push(captionPara(b.label, b.caption, b.anchor));
          out.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              indent: { firstLine: 0 },
              keepNext: true,
              spacing: { line: LINE_1 },
              children: [new ImageRun({ ...img, transformation: { width, height } })],
            }),
          );
          out.push(sourcePara(b.source, "center"));
          break;
        }
        case "table":
          out.push(captionPara(b.label, b.caption, b.anchor), tableOf(b), sourcePara(b.source, "left"));
          break;
        case "break":
          breakNext = true;
          break;
      }
    }
    return out;
  };

  const references: Paragraph[] = [];
  if (m.references.length) {
    references.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        pageBreakBefore: !article,
        spacing: article ? { before: blank } : undefined,
        children: [text("REFERÊNCIAS")],
      }),
    );
    for (const r of m.references)
      references.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          indent: { firstLine: 0 },
          spacing: { line: LINE_1, after: LINE_1 },
          children: runs(r),
        }),
      );
  }
  const textual = [...blocks(m.body), ...references, ...blocks(m.post)];

  const page = {
    size: { width: 11906, height: 16838 },
    margin: { top: cm(3), left: cm(3), right: cm(2), bottom: cm(2), header: cm(2), footer: cm(1) },
  };
  const pageNumberHeader = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        indent: { firstLine: 0 },
        spacing: { line: LINE_1 },
        children: [new TextRun({ children: [PageNumber.CURRENT], size: small })],
      }),
    ],
  });

  const sections: ISectionOptions[] = [];
  if (article) {
    // NBR 6022: título, autoria e resumos abrem o texto, na mesma página.
    const front: (Paragraph | Table)[] = [
      center(titleRuns()),
      ...(m.meta.titleEn ? [center([text(m.meta.titleEn, { italics: true })], { before: blank })] : []),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        indent: { firstLine: 0 },
        spacing: { before: blank },
        children: [
          // Vários autores, separados por ponto e vírgula: um por linha.
          ...m.meta.author
            .split(";")
            .map((a) => a.trim())
            .filter(Boolean)
            .map((a, i) => new TextRun({ text: a, break: i > 0 ? 1 : undefined })),
          ...(m.meta.authorNote ? [new FootnoteReferenceRun({ children: [noteParagraph(m.meta.authorNote)] })] : []),
        ],
      }),
      ...abstractParas(false),
    ];
    sections.push({ properties: { page }, headers: { default: pageNumberHeader }, children: [...front, ...textual] });
  } else {
    // --- Capa (sem contagem).
    const coverChildren = [
      center([text(upper(m.meta.institution), { bold: true })]),
      ...(m.meta.course ? [center([text(upper(m.meta.course), { bold: true })])] : []),
      center([text(upper(m.meta.author))], { before: cm(4) }),
      center(titleRuns(), { before: cm(5) }),
    ];

    // --- Pré-textuais a partir da folha de rosto (contados, sem número visível).
    const titlePage = [
      center([text(upper(m.meta.author))]),
      center(titleRuns(), { before: cm(6) }),
      ...natureParas(true),
    ];

    const pre: (Paragraph | TableOfContents)[] = [];
    if (m.pre.approval) {
      pre.push(center([text(upper(m.meta.author))], { pageBreak: true }));
      pre.push(center(titleRuns(), { before: blank }));
      pre.push(...natureParas(false));
      pre.push(
        new Paragraph({
          spacing: { before: blank },
          indent: { firstLine: 0 },
          children: [text(`Aprovado em: ${m.pre.approval.date || "_____ de ______________ de _____."}`)],
        }),
      );
      pre.push(center([text("BANCA EXAMINADORA", { bold: true })], { before: blank }));
      for (const e of m.pre.approval.examiners) {
        pre.push(center([text("_______________________________________")], { before: cm(1.5) }));
        pre.push(center([text(e.name)]));
        if (e.institution) pre.push(center([text(e.institution)]));
      }
    }

    const bottomRight = (lines: string[]) => [
      // Altura exata: o espaço "antes" de um parágrafo some no topo da página do Word.
      new Paragraph({
        pageBreakBefore: true,
        indent: { firstLine: 0 },
        spacing: { line: cm(18), lineRule: LineRuleType.EXACT },
        children: [],
      }),
      ...lines.map((l) => new Paragraph({ indent: { left: cm(8), firstLine: 0 }, alignment: AlignmentType.JUSTIFIED, children: [text(l)] })),
    ];
    if (m.pre.dedication !== null) pre.push(...bottomRight(m.pre.dedication.split("\n")));
    if (m.pre.acknowledgments) {
      pre.push(preTitle("Agradecimentos"));
      for (const p of m.pre.acknowledgments) pre.push(new Paragraph({ children: runs(p) }));
    }
    if (m.pre.epigraph) {
      pre.push(...bottomRight(m.pre.epigraph.text.split("\n")));
      if (m.pre.epigraph.author)
        pre.push(new Paragraph({ alignment: AlignmentType.RIGHT, indent: { firstLine: 0 }, children: [text(`(${m.pre.epigraph.author})`)] }));
    }
    pre.push(...abstractParas(true));

    // Listas de ilustrações e de tabelas: índices de legendas do Word, pelo campo SEQ.
    for (const l of m.pre.lists) {
      pre.push(preTitle(l.title));
      const label = [...m.body, ...m.post].find((b) => (b.t === "figure" || b.t === "table") && b.kind === l.kind);
      pre.push(
        new TableOfContents(l.title, {
          hyperlink: true,
          captionLabelIncludingNumbers: label && "label" in label ? label.label : l.kind,
        }),
      );
    }

    if (m.pre.abbreviations) {
      const { title, items } = m.pre.abbreviations;
      pre.push(preTitle(title));
      // A coluna acompanha a maior sigla: cerca de 0,75 em por letra, mais o vão entre as colunas.
      const widest = Math.max(...items.map((a) => a.term.length)) * m.settings.size * 0.75 * 20;
      const hang = Math.round(Math.min(cm(5), widest)) + cm(0.75);
      for (const a of items)
        pre.push(
          new Paragraph({
            alignment: AlignmentType.LEFT,
            indent: { left: hang, hanging: hang },
            children: [text(a.term), new TextRun({ children: [new Tab()] }), text(a.meaning)],
          }),
        );
    }

    if (m.pre.toc) {
      pre.push(preTitle("Sumário"));
      pre.push(new TableOfContents("Sumário", { hyperlink: true, headingStyleRange: "1-5" }));
    }

    const titled = { ...page, margin: { ...page.margin, footer: cm(2) } };
    const noHeader = () => ({ default: new Header({ children: [new Paragraph({ children: [] })] }) });
    // Sem rodapé próprio, o Word repetiria nas outras seções a cidade e o ano.
    const noFooter = () => ({ default: new Footer({ children: [new Paragraph({ spacing: { line: LINE_1 }, children: [] })] }) });
    if (m.pre.cover) sections.push({ properties: { page: titled }, footers: cityYear(), children: coverChildren });
    sections.push({
      properties: { page: { ...titled, pageNumbers: { start: 1 } } },
      headers: noHeader(),
      footers: cityYear(),
      children: titlePage,
    });
    // A ficha é o verso da folha de rosto: não entra na contagem, e a seção seguinte recomeça em 2.
    const card = m.pre.catalogCard;
    const cardImage = card && images.get(card.img);
    if (card && cardImage) {
      const px = (v: number) => Math.round((v / 2.54) * 96);
      sections.push({
        properties: { page, verticalAlign: VerticalAlignSection.BOTTOM },
        headers: noHeader(),
        footers: noFooter(),
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            indent: { firstLine: 0 },
            spacing: { line: LINE_1 },
            children: [new ImageRun({ ...cardImage, transformation: { width: px(card.width), height: px(card.height) } })],
          }),
        ],
      });
    }
    const afterCard = card && cardImage ? { ...page, pageNumbers: { start: 2 } } : page;
    if (pre.length) sections.push({ properties: { page: afterCard }, headers: noHeader(), footers: noFooter(), children: pre });
    sections.push({ properties: { page: pre.length ? page : afterCard }, headers: { default: pageNumberHeader }, footers: noFooter(), children: textual });
  }

  const headingStyle = (level: number) => ({
    id: `Heading${level}`,
    name: `Heading ${level}`,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: {
      font,
      size,
      color: "000000",
      bold: level === 1 || level === 3,
      italics: level === 5,
    },
    paragraph: {
      alignment: AlignmentType.LEFT,
      spacing: { before: level === 1 && !article ? 0 : blank, after: blank, line: LINE_15 },
      indent: { firstLine: 0 },
      keepNext: true,
    },
  });
  const tocStyle = (level: number) => ({
    id: `TOC${level}`,
    name: `toc ${level}`,
    basedOn: "Normal",
    next: "Normal",
    run: { bold: level === 1 || level === 3, italics: level === 5 },
    paragraph: { indent: { firstLine: 0, left: 0 }, alignment: AlignmentType.LEFT },
  });

  const doc = new Document({
    creator: m.meta.author,
    title: m.meta.title,
    features: { updateFields: true },
    styles: {
      default: {
        document: {
          run: { font, size },
          paragraph: {
            alignment: AlignmentType.JUSTIFIED,
            spacing: { line: LINE_15, before: 0, after: 0 },
            indent: { firstLine: indent },
          },
        },
      },
      paragraphStyles: [
        ...[1, 2, 3, 4, 5].flatMap((l) => [headingStyle(l), tocStyle(l)]),
        ...[2, 3, 4, 5].map((l) => ({ ...headingStyle(l), id: `PostHeading${l}`, name: `Subtítulo de apêndice ${l}` })),
        {
          id: "Caption",
          name: "caption",
          basedOn: "Normal",
          next: "Normal",
          run: { size: small },
        },
        {
          id: "TableofFigures",
          name: "table of figures",
          basedOn: "Normal",
          next: "Normal",
          paragraph: { indent: { firstLine: 0, left: 0 }, alignment: AlignmentType.LEFT },
        },
        {
          id: "FootnoteText",
          name: "footnote text",
          basedOn: "Normal",
          run: { size: small },
          paragraph: { spacing: { line: LINE_1 }, indent: { firstLine: 0 } },
        },
      ],
    },
    sections,
  });
  const bytes = new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
  return finishNotes(bytes, article && m.meta.authorNote !== "");
}
