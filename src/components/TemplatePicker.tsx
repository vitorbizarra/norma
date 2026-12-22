import { TEMPLATES } from "../abnt/templates";
import type { TemplateId } from "../types";

export function TemplatePicker({ onPick }: { onPick: (id: TemplateId) => void }) {
  return (
    <ul className="templates">
      {TEMPLATES.map((t) => (
        <li key={t.id}>
          <button type="button" className="template-row" onClick={() => onPick(t.id)}>
            <span className="template-name">{t.name}</span>
            <span className="template-desc">{t.description}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
