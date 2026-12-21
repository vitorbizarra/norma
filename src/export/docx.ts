// Exportação para Word (.docx) com estilos ABNT: margens, espaçamentos,
// títulos numerados com estilo de título (o sumário do Word os reconhece),
// paginação contada a partir da folha de rosto e exibida a partir da introdução.
import {
  AlignmentType,
  Document,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  Tab,
  TableOfContents,
  TextRun,
  type ISectionOptions,
} from "docx";
import type { Run } from "../abnt/references";
import type { ExportModel } from "./model";

const cm = (v: number) => Math.round(v * 566.93);
const LINE_15 = 360;
const LINE_1 = 240;

const HEADINGS = [
  HeadingLevel.HEADING_1,
  HeadingLevel.HEADING_2,
  HeadingLevel.HEADING_3,
  HeadingLevel.HEADING_4,
  HeadingLevel.HEADING_5,
];

export async function buildDocx(m: ExportModel): Promise<Uint8Array> {
  const font = m.settings.font === "arial" ? "Arial" : "Times New Roman";
  const size = m.settings.size * 2;
  const small = m.settings.small * 2;
  const indent = cm(m.settings.indent);

  const runs = (rs: Run[], extra: { size?: number; bold?: boolean } = {}) =>
    rs.map((r) =>
      r.br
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
  const text = (s: string, extra: { size?: number; bold?: boolean; allCaps?: boolean } = {}) =>
    new TextRun({ text: s, ...extra });
  const center = (children: TextRun[], opts: { before?: number; pageBreak?: boolean } = {}) =>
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
      spacing: { after: LINE_15 },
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
      out.push(new Paragraph({ ...opts, children: [text(`Coorientador(a): ${m.meta.coadvisor}`)] }));
    return out;
  };
  const cityYear = (before: number) => [center([text(upper(m.meta.city))], { before }), center([text(m.meta.year)])];

  // --- Capa (sem contagem).
  const coverChildren = [
    center([text(upper(m.meta.institution), { bold: true })]),
    ...(m.meta.course ? [center([text(upper(m.meta.course), { bold: true })])] : []),
    center([text(upper(m.meta.author))], { before: cm(4) }),
    center(titleRuns(), { before: cm(5) }),
    ...cityYear(cm(9)),
  ];

  // --- Pré-textuais a partir da folha de rosto (contados, sem número visível).
  const pre: Paragraph[] = [
    center([text(upper(m.meta.author))]),
    center(titleRuns(), { before: cm(6) }),
    ...natureParas(true),
    ...cityYear(cm(6)),
  ];

  if (m.pre.approval) {
    pre.push(center([text(upper(m.meta.author))], { pageBreak: true }));
    pre.push(center(titleRuns(), { before: LINE_15 * 2 }));
    pre.push(...natureParas(false));
    pre.push(
      new Paragraph({
        spacing: { before: LINE_15 * 2 },
        indent: { firstLine: 0 },
        children: [text(`Aprovado em: ${m.pre.approval.date || "_____ de ______________ de _____."}`)],
      }),
    );
    pre.push(center([text("BANCA EXAMINADORA", { bold: true })], { before: LINE_15 * 2 }));
    for (const e of m.pre.approval.examiners) {
      pre.push(center([text("_______________________________________")], { before: cm(1.5) }));
      pre.push(center([text(e.name)]));
      if (e.institution) pre.push(center([text(e.institution)]));
    }
  }

  if (m.pre.dedication !== null) {
    m.pre.dedication.split("\n").forEach((line, i) =>
      pre.push(
        new Paragraph({
          pageBreakBefore: i === 0,
          indent: { left: cm(8), firstLine: 0 },
          spacing: { before: i === 0 ? cm(17) : 0 },
          alignment: AlignmentType.JUSTIFIED,
          children: [text(line)],
        }),
      ),
    );
  }

  if (m.pre.acknowledgments) {
    pre.push(preTitle("Agradecimentos"));
    for (const p of m.pre.acknowledgments) pre.push(new Paragraph({ children: runs(p) }));
  }

  if (m.pre.epigraph) {
    m.pre.epigraph.text.split("\n").forEach((line, i) =>
      pre.push(
        new Paragraph({
          pageBreakBefore: i === 0,
          indent: { left: cm(8), firstLine: 0 },
          spacing: { before: i === 0 ? cm(17) : 0 },
          alignment: AlignmentType.JUSTIFIED,
          children: [text(line)],
        }),
      ),
    );
    if (m.pre.epigraph.author)
      pre.push(new Paragraph({ alignment: AlignmentType.RIGHT, indent: { firstLine: 0 }, children: [text(`(${m.pre.epigraph.author})`)] }));
  }

  for (const a of m.pre.abstracts) {
    pre.push(preTitle(a.title));
    for (const p of a.paras) pre.push(new Paragraph({ indent: { firstLine: 0 }, children: runs(p) }));
    pre.push(
      new Paragraph({
        indent: { firstLine: 0 },
        spacing: { before: LINE_15 },
        children: [text(`${a.keywordsLabel}: `, { bold: true }), text(a.keywords)],
      }),
    );
  }

  const tocChildren: (Paragraph | TableOfContents)[] = [];
  if (m.pre.toc) {
    tocChildren.push(preTitle("Sumário"));
    tocChildren.push(new TableOfContents("Sumário", { hyperlink: true, headingStyleRange: "1-5" }));
  }

  // --- Parte textual e pós-textual.
  const body: Paragraph[] = [];
  for (const b of m.body) {
    switch (b.t) {
      case "h": {
        const hang = cm(0.3 + b.number.length * 0.2);
        body.push(
          new Paragraph({
            heading: HEADINGS[b.level - 1],
            indent: { left: hang, hanging: hang },
            children: [text(b.number), new TextRun({ children: [new Tab()] }), ...runs(b.runs)],
          }),
        );
        break;
      }
      case "p":
        body.push(new Paragraph({ children: runs(b.runs) }));
        break;
      case "quote":
        b.paras.forEach((p, i) =>
          body.push(
            new Paragraph({
              indent: { left: cm(4), firstLine: 0 },
              spacing: { line: LINE_1, before: i === 0 ? LINE_15 : 0, after: i === b.paras.length - 1 ? LINE_15 : 0 },
              children: runs(p, { size: small }),
            }),
          ),
        );
        break;
      case "list":
        b.items.forEach((item, i) =>
          body.push(
            new Paragraph({
              indent: { left: indent + cm(0.6), hanging: cm(0.6) },
              children: [text(b.ordered ? `${i + 1}.` : "•"), new TextRun({ children: [new Tab()] }), ...runs(item)],
            }),
          ),
        );
        break;
      case "break":
        body.push(new Paragraph({ pageBreakBefore: true, children: [] }));
        break;
    }
  }
  if (m.references.length) {
    body.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        alignment: AlignmentType.CENTER,
        children: [text("REFERÊNCIAS")],
      }),
    );
    for (const r of m.references)
      body.push(
        new Paragraph({
          alignment: AlignmentType.LEFT,
          indent: { firstLine: 0 },
          spacing: { line: LINE_1, after: LINE_1 },
          children: runs(r),
        }),
      );
  }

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
  if (m.pre.cover) sections.push({ properties: { page }, children: coverChildren });
  sections.push({
    properties: { page: { ...page, pageNumbers: { start: 1 } } },
    headers: { default: new Header({ children: [new Paragraph({ children: [] })] }) },
    children: [...pre, ...tocChildren],
  });
  sections.push({ properties: { page }, headers: { default: pageNumberHeader }, children: body });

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
      spacing: { before: level === 1 ? 0 : LINE_15 * 2, after: LINE_15 * 2 - LINE_15, line: LINE_15 },
      keepNext: true,
      pageBreakBefore: level === 1,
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
      paragraphStyles: [1, 2, 3, 4, 5].flatMap((l) => [headingStyle(l), tocStyle(l)]),
    },
    sections,
  });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}
