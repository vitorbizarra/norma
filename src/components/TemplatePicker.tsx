import { BookOpen, GraduationCap, Library, Newspaper, NotebookPen, ScrollText, type LucideIcon } from "lucide-react";
import { TEMPLATES } from "../abnt/templates";
import type { TemplateId } from "../types";

const ICONS: Record<TemplateId, LucideIcon> = {
  tcc: GraduationCap,
  monografia: BookOpen,
  dissertacao: ScrollText,
  tese: Library,
  trabalho: NotebookPen,
  artigo: Newspaper,
};

export function TemplatePicker({ onPick }: { onPick: (id: TemplateId) => void }) {
  return (
    <ul className="templates">
      {TEMPLATES.map((t) => {
        const Icon = ICONS[t.id];
        return (
          <li key={t.id}>
            <button type="button" className="template-row" onClick={() => onPick(t.id)}>
              <Icon size={18} strokeWidth={1.5} />
              <span className="template-text">
                <span className="template-name">{t.name}</span>
                <span className="template-desc">{t.description}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
