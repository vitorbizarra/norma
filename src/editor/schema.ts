import type { Extensions } from "@tiptap/core";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import StarterKit from "@tiptap/starter-kit";
import { Anchors, Citation, Crossref, PageBreak } from "./extensions";
import { Figure, Footnote, HeadingPost, TableBlock } from "./nodes";

/** O esquema do documento: o mesmo no editor e na importação de DOCX. */
export function documentExtensions(): Extensions {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5] },
      code: false,
      codeBlock: false,
      strike: false,
      link: false,
      horizontalRule: false,
    }),
    Superscript,
    Subscript,
    Citation,
    Crossref,
    Anchors,
    PageBreak,
    Footnote,
    Figure,
    TableBlock,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    HeadingPost,
  ];
}
