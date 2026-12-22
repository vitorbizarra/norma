// Referências e configurações do documento aberto, lidas pelas citações
// dentro do editor (que vivem fora da árvore de props do React).
import { useSyncExternalStore } from "react";
import type { Reference, Settings } from "./types";

interface State {
  references: Reference[];
  settings: Settings | null;
}

let state: State = { references: [], settings: null };
const listeners = new Set<() => void>();

export const docStore = {
  set(next: State) {
    if (next.references === state.references && next.settings === state.settings) return;
    state = next;
    listeners.forEach((l) => l());
  },
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export const useDocStore = () => useSyncExternalStore(docStore.subscribe, docStore.get);
