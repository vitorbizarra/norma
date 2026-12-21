// Tipos de ilustração e de tabela (NBR 14724, 5.8 e 5.9), cada um com
// numeração própria e, se houver, a sua lista pré-textual.

export interface IllustrationKind {
  id: string;
  label: string;
  list: string;
}

export const FIGURE_KINDS: IllustrationKind[] = [
  { id: "figura", label: "Figura", list: "Lista de figuras" },
  { id: "grafico", label: "Gráfico", list: "Lista de gráficos" },
  { id: "fotografia", label: "Fotografia", list: "Lista de fotografias" },
  { id: "mapa", label: "Mapa", list: "Lista de mapas" },
  { id: "esquema", label: "Esquema", list: "Lista de esquemas" },
  { id: "fluxograma", label: "Fluxograma", list: "Lista de fluxogramas" },
];

export const TABLE_KINDS: IllustrationKind[] = [
  { id: "tabela", label: "Tabela", list: "Lista de tabelas" },
  { id: "quadro", label: "Quadro", list: "Lista de quadros" },
];

export const ALL_KINDS = [...FIGURE_KINDS, ...TABLE_KINDS];

/** Ordem das listas: ilustrações primeiro, tabelas por último. */
export const LIST_ORDER = [...FIGURE_KINDS.map((k) => k.id), "quadro", "tabela"];

export const kindById = (id: string) => ALL_KINDS.find((k) => k.id === id) ?? FIGURE_KINDS[0];
