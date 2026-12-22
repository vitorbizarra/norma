import type { JSONContent } from "@tiptap/core";
import type { PickedImage } from "./images";

export type FontFamily = "times" | "arial";
export type TemplateId = "tcc" | "monografia" | "dissertacao" | "tese" | "trabalho" | "artigo";
export type CitationStyle = "2023" | "2002";

export interface Settings {
  font: FontFamily;
  /** Tamanho do texto, em pt (ABNT recomenda 12). */
  size: number;
  /** Tamanho menor: citações longas, notas, paginação (ABNT recomenda 10). */
  small: number;
  /** Recuo da primeira linha do parágrafo, em cm. */
  indent: number;
  /** NBR 10520:2023 escreve o sobrenome só com a inicial maiúscula; a de 2002, em maiúsculas dentro dos parênteses. */
  citationStyle: CitationStyle;
}

export interface Examiner {
  name: string;
  institution: string;
}

/** Sigla e o que ela significa, por extenso. */
export interface Abbreviation {
  term: string;
  meaning: string;
}

export interface Meta {
  institution: string;
  course: string;
  author: string;
  title: string;
  subtitle: string;
  /** Título em língua estrangeira (artigo). */
  titleEn: string;
  /** Breve currículo e contato do autor, em nota de rodapé (artigo). */
  authorNote: string;
  city: string;
  year: string;
  advisor: string;
  coadvisor: string;
  /** Título pretendido, ex.: "Bacharel em Ciência da Computação". */
  degree: string;
  /** Natureza do trabalho (folha de rosto); gerada pelo modelo, editável. */
  nature: string;
  natureEdited: boolean;
  dedication: string;
  acknowledgments: string;
  epigraph: string;
  epigraphAuthor: string;
  abstractPt: string;
  keywordsPt: string;
  abstractEn: string;
  keywordsEn: string;
  approvalDate: string;
  examiners: Examiner[];
  /** Lista de siglas, na ordem em que foram digitadas. */
  abbreviations: Abbreviation[];
  /** Ficha catalográfica feita pela biblioteca, como imagem. */
  catalogCard: PickedImage | null;
}

export interface Sections {
  cover: boolean;
  /** Ficha catalográfica, logo após a folha de rosto. */
  catalogCard: boolean;
  approval: boolean;
  dedication: boolean;
  acknowledgments: boolean;
  epigraph: boolean;
  abstractPt: boolean;
  abstractEn: boolean;
  /** Listas de ilustrações e de tabelas, uma por tipo presente no texto. */
  lists: boolean;
  /** Lista de siglas, em ordem alfabética. */
  abbreviations: boolean;
  toc: boolean;
}

export type RefType = "livro" | "capitulo" | "artigo" | "site" | "academico" | "livre";

export interface Person {
  last: string;
  first: string;
}

export interface Reference {
  id: string;
  type: RefType;
  authors: Person[];
  /** Autor entidade (instituição, órgão), usado quando não há pessoas. */
  corporate: string;
  title: string;
  subtitle: string;
  edition: string;
  city: string;
  publisher: string;
  year: string;
  pages: string;
  /** Periódico (artigo) ou título do livro (capítulo). */
  container: string;
  /** Organizadores do livro (capítulo). */
  editors: Person[];
  volume: string;
  number: string;
  month: string;
  /** Tipo do trabalho acadêmico, ex.: "Trabalho de Conclusão de Curso (Graduação em Direito)". */
  thesisType: string;
  institution: string;
  url: string;
  /** Data de acesso, AAAA-MM-DD. */
  accessed: string;
  doi: string;
  /** Referência já escrita, usada como está (tipo "livre", e as importadas). */
  raw: string;
}

export interface NormaDoc {
  id: string;
  version: 1;
  template: TemplateId;
  createdAt: number;
  updatedAt: number;
  settings: Settings;
  meta: Meta;
  sections: Sections;
  body: JSONContent;
  references: Reference[];
}

export interface DocSummary {
  id: string;
  title: string;
  template: TemplateId;
  updatedAt: number;
}
