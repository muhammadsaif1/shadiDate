"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
const Ctx = createContext<{ slugs: string[]; toggle: (s: string) => void; has: (s: string) => boolean }>(
  { slugs: [], toggle: () => {}, has: () => false });
export const useShortlist = () => useContext(Ctx);
export default function ShortlistProvider({ children }: { children: React.ReactNode }) {
  const [slugs, setSlugs] = useState<string[]>([]);
  useEffect(() => { try { setSlugs(JSON.parse(localStorage.getItem("sd-shortlist") ?? "[]")); } catch {} }, []);
  const toggle = useCallback((slug: string) => setSlugs((prev) => {
    const next = prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev.slice(-5), slug];
    localStorage.setItem("sd-shortlist", JSON.stringify(next)); return next;
  }), []);
  return <Ctx.Provider value={{ slugs, toggle, has: (s) => slugs.includes(s) }}>{children}</Ctx.Provider>;
}
