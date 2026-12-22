import { useEffect, useState } from "react";

export type ThemeChoice = "light" | "dark" | "system";

const KEY = "norma.theme";
const systemDark = () => matchMedia("(prefers-color-scheme: dark)");

/** Tema escolhido; "system" acompanha o do Windows, inclusive se ele mudar com o app aberto. */
export function useTheme(): [ThemeChoice, (v: ThemeChoice) => void] {
  const [choice, setChoice] = useState<ThemeChoice>(() => {
    const saved = localStorage.getItem(KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  });
  useEffect(() => {
    localStorage.setItem(KEY, choice);
    const media = systemDark();
    const apply = () => {
      document.documentElement.dataset.theme = choice === "system" ? (media.matches ? "dark" : "light") : choice;
    };
    apply();
    if (choice !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [choice]);
  return [choice, setChoice];
}
