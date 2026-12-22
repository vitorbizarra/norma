import type { JSONContent } from "@tiptap/core";
import type { Meta, NormaDoc, Sections, Settings, TemplateId } from "../types";

interface Template {
  id: TemplateId;
  /** Trabalho acadêmico (NBR 14724) ou artigo científico (NBR 6022). */
  layout: "academic" | "article";
  name: string;
  description: string;
  /** Natureza do trabalho, com {curso}, {instituicao} e {titulo}. */
  nature: string;
  degreeHint: string;
  sections: Sections;
  chapters: [title: string, hint: string, subsections?: [string, string][]][];
}

const ALL: Sections = {
  cover: true,
  catalogCard: false,
  approval: true,
  dedication: false,
  acknowledgments: true,
  epigraph: false,
  abstractPt: true,
  abstractEn: true,
  lists: true,
  abbreviations: false,
  toc: true,
};

const RESEARCH_CHAPTERS: Template["chapters"] = [
  [
    "Introdução",
    "Apresente o tema, o problema de pesquisa, a justificativa e a estrutura do trabalho.",
    [["Objetivos", "Descreva o objetivo geral e os objetivos específicos."]],
  ],
  ["Fundamentação teórica", "Discuta os conceitos e os trabalhos que sustentam a pesquisa."],
  ["Metodologia", "Descreva o tipo de pesquisa, os procedimentos, os instrumentos e a análise dos dados."],
  ["Resultados e discussão", "Apresente e interprete os resultados à luz da fundamentação teórica."],
  ["Considerações finais", "Retome os objetivos, sintetize as conclusões e indique trabalhos futuros."],
];

export const TEMPLATES: Template[] = [
  {
    id: "tcc",
    layout: "academic",
    name: "TCC de graduação",
    description: "Trabalho de conclusão de curso, com capa, folha de rosto, resumo e sumário.",
    nature:
      "Trabalho de Conclusão de Curso apresentado ao {curso} da {instituicao}, como requisito parcial para a obtenção do título de {titulo}.",
    degreeHint: "Bacharel em …",
    sections: ALL,
    chapters: RESEARCH_CHAPTERS,
  },
  {
    id: "monografia",
    layout: "academic",
    name: "Monografia de especialização",
    description: "Pós-graduação lato sensu.",
    nature:
      "Monografia apresentada ao {curso} da {instituicao}, como requisito parcial para a obtenção do título de {titulo}.",
    degreeHint: "Especialista em …",
    sections: ALL,
    chapters: RESEARCH_CHAPTERS,
  },
  {
    id: "dissertacao",
    layout: "academic",
    name: "Dissertação de mestrado",
    description: "Pós-graduação stricto sensu, com folha de aprovação.",
    nature:
      "Dissertação apresentada ao {curso} da {instituicao}, como requisito parcial para a obtenção do título de {titulo}.",
    degreeHint: "Mestre em …",
    sections: { ...ALL, epigraph: true },
    chapters: [
      RESEARCH_CHAPTERS[0],
      ["Revisão de literatura", "Apresente o estado da arte sobre o tema."],
      RESEARCH_CHAPTERS[2],
      ["Resultados", "Apresente os resultados obtidos."],
      ["Discussão", "Interprete os resultados e compare com a literatura."],
      ["Conclusão", "Responda ao problema de pesquisa e indique trabalhos futuros."],
    ],
  },
  {
    id: "tese",
    layout: "academic",
    name: "Tese de doutorado",
    description: "Pós-graduação stricto sensu, com folha de aprovação.",
    nature:
      "Tese apresentada ao {curso} da {instituicao}, como requisito parcial para a obtenção do título de {titulo}.",
    degreeHint: "Doutor em …",
    sections: { ...ALL, epigraph: true },
    chapters: [
      RESEARCH_CHAPTERS[0],
      ["Revisão de literatura", "Apresente o estado da arte sobre o tema."],
      RESEARCH_CHAPTERS[2],
      ["Resultados", "Apresente os resultados obtidos."],
      ["Discussão", "Interprete os resultados e compare com a literatura."],
      ["Conclusão", "Apresente a tese defendida e as contribuições originais."],
    ],
  },
  {
    id: "trabalho",
    layout: "academic",
    name: "Trabalho acadêmico",
    description: "Trabalho de disciplina: capa, folha de rosto e sumário, sem resumo.",
    nature: "Trabalho apresentado à disciplina de … do {curso} da {instituicao}.",
    degreeHint: "",
    sections: {
      cover: true,
      catalogCard: false,
      approval: false,
      dedication: false,
      acknowledgments: false,
      epigraph: false,
      abstractPt: false,
      abstractEn: false,
      lists: true,
      abbreviations: false,
      toc: true,
    },
    chapters: [
      ["Introdução", "Apresente o tema e o objetivo do trabalho."],
      ["Desenvolvimento", "Desenvolva o conteúdo do trabalho."],
      ["Conclusão", "Apresente as conclusões."],
    ],
  },
  {
    id: "artigo",
    layout: "article",
    name: "Artigo científico",
    description: "NBR 6022: título, autoria, resumos e texto na mesma sequência, sem capa.",
    nature: "",
    degreeHint: "",
    sections: {
      cover: false,
      catalogCard: false,
      approval: false,
      dedication: false,
      acknowledgments: false,
      epigraph: false,
      abstractPt: true,
      abstractEn: true,
      lists: false,
      abbreviations: false,
      toc: false,
    },
    chapters: [
      ["Introdução", "Apresente o tema, o objetivo e a justificativa do artigo."],
      ["Referencial teórico", "Discuta os conceitos e os trabalhos que sustentam o estudo."],
      ["Metodologia", "Descreva como o estudo foi feito."],
      ["Resultados e discussão", "Apresente e discuta os resultados."],
      ["Considerações finais", "Sintetize as conclusões e indique trabalhos futuros."],
    ],
  },
];

export const templateById = (id: TemplateId) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

const fill = (v: string, hole: string) => v.trim() || hole;

/** Monta a natureza do trabalho a partir do modelo e dos dados preenchidos. */
export function buildNature(template: TemplateId, meta: Meta): string {
  if (!templateById(template).nature) return "";
  return templateById(template)
    .nature.replace("{curso}", fill(meta.course, "Curso de …"))
    .replace("{instituicao}", fill(meta.institution, "Instituição"))
    .replace("{titulo}", fill(meta.degree, templateById(template).degreeHint || "…"));
}

const heading = (level: number, text: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }],
});
const paragraph = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

export const isArticle = (doc: { template: TemplateId }) => templateById(doc.template).layout === "article";

export function emptyMeta(): Meta {
  return {
    institution: "",
    course: "",
    author: "",
    title: "",
    subtitle: "",
    titleEn: "",
    authorNote: "",
    city: "",
    year: String(new Date().getFullYear()),
    advisor: "",
    coadvisor: "",
    degree: "",
    nature: "",
    natureEdited: false,
    dedication: "",
    acknowledgments: "",
    epigraph: "",
    epigraphAuthor: "",
    abstractPt: "",
    keywordsPt: "",
    abstractEn: "",
    keywordsEn: "",
    approvalDate: "",
    examiners: [
      { name: "", institution: "" },
      { name: "", institution: "" },
      { name: "", institution: "" },
    ],
    abbreviations: [],
    catalogCard: null,
  };
}

const DEFAULT_SETTINGS: Settings = { font: "times", size: 12, small: 10, indent: 1.25, citationStyle: "2023" };

/** Completa documentos salvos por versões anteriores com os campos novos. */
export function normalizeDoc(doc: NormaDoc): NormaDoc {
  const tpl = templateById(doc.template);
  return {
    ...doc,
    settings: { ...DEFAULT_SETTINGS, ...doc.settings },
    meta: { ...emptyMeta(), ...doc.meta },
    sections: { ...tpl.sections, ...doc.sections },
    references: doc.references.map((r) => ({ ...r, raw: r.raw ?? "" })),
  };
}

export function newDocument(template: TemplateId, body?: JSONContent): NormaDoc {
  const tpl = templateById(template);
  const now = Date.now();
  const content: JSONContent[] = [];
  for (const [title, hint, subs] of tpl.chapters) {
    content.push(heading(1, title), paragraph(hint));
    for (const [st, sh] of subs ?? []) content.push(heading(2, st), paragraph(sh));
  }
  const meta = emptyMeta();
  meta.nature = buildNature(template, meta);
  return {
    id: crypto.randomUUID(),
    version: 1,
    template,
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS },
    meta,
    sections: { ...tpl.sections },
    body: body ?? { type: "doc", content },
    references: [],
  };
}
