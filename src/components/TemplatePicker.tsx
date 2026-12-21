import { TEMPLATES } from "../abnt/templates";
import type { TemplateId } from "../types";

export function TemplatePicker({ onPick }: { onPick: (id: TemplateId) => void }) {
  return (
    <div className="templates">
      {TEMPLATES.map((t) => (
        <button key={t.id} type="button" className="template-card" onClick={() => onPick(t.id)}>
          <span className="template-sheet" aria-hidden>
            <span />
            <span />
            <span />
          </span>
          <span className="template-name">{t.name}</span>
          <span className="template-desc">{t.description}</span>
        </button>
      ))}
    </div>
  );
}
