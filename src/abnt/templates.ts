import type { JSONContent } from "@tiptap/core";
import type { Meta, NormaDoc, Sections, TemplateId } from "../types";

interface Template {
  id: TemplateId;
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
  approval: true,
  dedication: false,
  acknowledgments: true,
  epigraph: false,
  abstractPt: true,
  abstractEn: true,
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
    name: "Trabalho acadêmico",
    description: "Trabalho de disciplina: capa, folha de rosto e sumário, sem resumo.",
    nature: "Trabalho apresentado à disciplina de … do {curso} da {instituicao}.",
    degreeHint: "",
    sections: {
      cover: true,
      approval: false,
      dedication: false,
      acknowledgments: false,
      epigraph: false,
      abstractPt: false,
      abstractEn: false,
      toc: true,
    },
    chapters: [
      ["Introdução", "Apresente o tema e o objetivo do trabalho."],
      ["Desenvolvimento", "Desenvolva o conteúdo do trabalho."],
      ["Conclusão", "Apresente as conclusões."],
    ],
  },
];

export const templateById = (id: TemplateId) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

const fill = (v: string, hole: string) => v.trim() || hole;

/** Monta a natureza do trabalho a partir do modelo e dos dados preenchidos. */
export function buildNature(template: TemplateId, meta: Meta): string {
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

export function newDocument(template: TemplateId): NormaDoc {
  const tpl = templateById(template);
  const now = Date.now();
  const content: JSONContent[] = [];
  for (const [title, hint, subs] of tpl.chapters) {
    content.push(heading(1, title), paragraph(hint));
    for (const [st, sh] of subs ?? []) content.push(heading(2, st), paragraph(sh));
  }
  const meta: Meta = {
    institution: "",
    course: "",
    author: "",
    title: "",
    subtitle: "",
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
  };
  meta.nature = buildNature(template, meta);
  return {
    id: crypto.randomUUID(),
    version: 1,
    template,
    createdAt: now,
    updatedAt: now,
    settings: { font: "times", size: 12, small: 10, indent: 1.25, citationStyle: "2023" },
    meta,
    sections: { ...tpl.sections },
    body: { type: "doc", content },
    references: [],
  };
}
