import { useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "system";
/** Conjunto de cores; cada um tem a versão clara e a escura em styles.css. */
export type Palette = "default" | "contrast" | "soft" | "protan" | "tritan";

export interface Theme {
  choice: ThemeChoice;
  setChoice: (v: ThemeChoice) => void;
  palette: Palette;
  setPalette: (v: Palette) => void;
  /** O modo em uso: com "system", o do computador. */
  mode: "light" | "dark";
}

// O public/theme.js lê as mesmas chaves, antes da primeira pintura.
const KEY = "norma.theme";
const PALETTE_KEY = "norma.palette";
const PALETTES: Palette[] = ["default", "contrast", "soft", "protan", "tritan"];
const systemDark = () => matchMedia("(prefers-color-scheme: dark)");

/** Tema escolhido; "system" acompanha o do Windows, inclusive se ele mudar com o app aberto. */
export function useTheme(): Theme {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  });
  const [palette, setPalette] = useState<Palette>(() => PALETTES.find((p) => p === localStorage.getItem(PALETTE_KEY)) ?? "default");
  const [dark, setDark] = useState(() => systemDark().matches);
  const mode = choice === "system" ? (dark ? "dark" : "light") : choice;

  useEffect(() => {
    const media = systemDark();
    const update = () => setDark(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => localStorage.setItem(KEY, choice), [choice]);
  useEffect(() => localStorage.setItem(PALETTE_KEY, palette), [palette]);
  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    document.documentElement.dataset.palette = palette;
  }, [mode, palette]);
  return { choice, setChoice, palette, setPalette, mode };
}
