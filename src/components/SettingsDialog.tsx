import { Bot, HardDrive, Palette, RefreshCw, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { inTauri } from "../api";
import type { Assistants } from "../mcp/useAssistants";
import type { Theme } from "../theme";
import type { DocSummary } from "../types";
import type { Updates } from "../updates";
import { AssistantsSettings } from "./AssistantsSettings";
import { Dialog } from "./Dialog";
import { StorageSettings } from "./StorageSettings";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { UpdatesSettings } from "./UpdatesSettings";

interface Props {
  /** Seção que abre primeiro. */
  initial?: SettingsTab;
  theme: Theme;
  updates: Updates;
  /** Ausente fora do aplicativo, onde assistentes não se conectam. */
  assistants?: Assistants;
  docs: DocSummary[];
  /** Id do documento aberto. */
  current?: string;
  onClose: () => void;
}

const TABS = [
  { id: "appearance", label: "Aparência", Icon: Palette },
  { id: "assistants", label: "Assistentes de IA", Icon: Bot },
  { id: "storage", label: "Armazenamento", Icon: HardDrive },
  { id: "updates", label: "Atualizações", Icon: RefreshCw },
] as const;
export type SettingsTab = (typeof TABS)[number]["id"];

/** Configurações do app. Cada mudança vale na hora. */
export function SettingsDialog({ initial = "appearance", theme, updates, assistants, docs, current, onClose }: Props) {
  const [tab, setTab] = useState<SettingsTab>(initial);
  const tabs = TABS.filter((t) => (t.id !== "assistants" || assistants) && (inTauri || (t.id !== "storage" && t.id !== "updates")));

  // As setas trocam de seção, e o Tab segue para o conteúdo dela.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = tabs.findIndex((t) => t.id === tab);
    const last = tabs.length - 1;
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = to < 0 ? last : to > last ? 0 : to;
    setTab(tabs[next].id);
    e.currentTarget.querySelectorAll("button")[next].focus();
  };

  return (
    <Dialog label="Configurações" size="settings" onClose={onClose}>
      <div className="modal-head">
        <h2>Configurações</h2>
        <button type="button" className="icon-btn" aria-label="Fechar" onClick={onClose}>
          <X size={16} />
        </button>
      </div>
      <div className="settings-body">
        <div className="settings-tabs" role="tablist" aria-label="Seções" aria-orientation="vertical" onKeyDown={onKeyDown}>
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`settings-${id}`}
              aria-selected={tab === id}
              aria-controls="settings-panel"
              tabIndex={tab === id ? 0 : -1}
              className="side-link"
              onClick={() => setTab(id)}
            >
              <Icon size={16} strokeWidth={1.6} /> {label}
            </button>
          ))}
        </div>
        <div key={tab} className="settings-panel" id="settings-panel" role="tabpanel" aria-labelledby={`settings-${tab}`}>
          {tab === "assistants" && assistants ? (
            <AssistantsSettings assistants={assistants} docs={docs} current={current} />
          ) : tab === "storage" ? (
            <StorageSettings />
          ) : tab === "updates" ? (
            <UpdatesSettings updates={updates} />
          ) : (
            <ThemeSwitcher theme={theme} />
          )}
        </div>
      </div>
    </Dialog>
  );
}
