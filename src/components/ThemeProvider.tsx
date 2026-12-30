"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { resolveTheme, type Theme } from "@/lib/theme";
export { resolveTheme };
const Ctx = createContext<{ theme: Theme; toggle: () => void }>({ theme: "light", toggle: () => {} });
export const useTheme = () => useContext(Ctx);
export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => {
    const t = resolveTheme(localStorage.getItem("sd-theme"), matchMedia("(prefers-color-scheme: dark)").matches);
    setTheme(t); document.documentElement.classList.toggle("dark", t === "dark");
  }, []);
  const toggle = useCallback(() => setTheme((prev) => {
    const next = prev === "dark" ? "light" : "dark";
    localStorage.setItem("sd-theme", next);
    document.documentElement.classList.toggle("dark", next === "dark");
    return next;
  }), []);
  return <Ctx.Provider value={{ theme, toggle }}>{children}</Ctx.Provider>;
}
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return <button type="button" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
    className="btn-ghost min-h-[44px] px-3 py-1.5 text-sm">{theme === "dark" ? "☀ Light" : "☾ Dark"}</button>;
}
