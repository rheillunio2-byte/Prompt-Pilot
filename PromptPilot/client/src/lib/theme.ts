import { useSyncExternalStore } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "pp-theme";
const listeners = new Set<() => void>();

function read(): ThemePref {
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; }
}
let pref: ThemePref = read();

/** The theme actually shown for a preference. "system" follows the operating system. */
export const resolveTheme = (p: ThemePref, systemDark: boolean): "light" | "dark" => p === "system" ? (systemDark ? "dark" : "light") : p;
const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
const apply = () => { document.documentElement.dataset.theme = resolveTheme(pref, systemDark()); };

export const getThemePref = () => pref;
export function setThemePref(next: ThemePref) {
  pref = next;
  try { if (next === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); } catch { /* the choice still applies for this visit */ }
  apply(); listeners.forEach(l => l());
}
/** Applies the saved preference and follows operating-system changes while set to "system". index.html also sets it before first paint to avoid a flash. */
export function initTheme() {
  apply();
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (pref === "system") apply(); });
}
export const useThemePref = () => useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, getThemePref);
export const THEME_LABEL: Record<ThemePref, string> = { system: "Match system", light: "Light", dark: "Dark" };
