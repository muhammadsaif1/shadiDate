/** Pure theme resolver (unit-tested): stored choice wins, else system. */
export type Theme = "light" | "dark";
export function resolveTheme(stored: string | null, systemDark: boolean): Theme {
  if (stored === "dark" || stored === "light") return stored;
  return systemDark ? "dark" : "light";
}
