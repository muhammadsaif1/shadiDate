import type { Config } from "tailwindcss";
export default {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: {
    fontFamily: {
      // --font-urdu is Noto Nastaliq Urdu via next/font (layout.tsx);
      // applied to body by globals.css when html[lang="ur"].
      urdu: ["var(--font-urdu)", '"Noto Nastaliq Urdu"', "serif"],
    },
    colors: {
      brand: {50:"#fdf4f5",100:"#fce7ea",200:"#f8cdd6",500:"#c2255c",600:"#a61e4d",700:"#862e4c",800:"#5c1a32",900:"#3d1121"},
      gold: {400:"#f3c969",500:"#e8a13a",600:"#c47f1d"},
      // Sindhi identity accents (Ajrak madder red + indigo); decorative
      // use behind overlays, or with white text at these depths.
      ajrak: { red: "#8f1d2c", indigo: "#1d2a6b" },
      ink: "#1f2430",
      surface: "rgb(var(--surface) / <alpha-value>)",
      raised: "rgb(var(--raised) / <alpha-value>)",
      line: "rgb(var(--line) / <alpha-value>)",
      muted: "rgb(var(--muted) / <alpha-value>)",
      body: "rgb(var(--body) / <alpha-value>)",
      // Semantic status colours (AA fg-on-bg in light + dark; see globals.css).
      // Usage: bg-success-bg text-success-fg, bg-error-bg text-error-fg, …
      success: { bg: "rgb(var(--success-bg) / <alpha-value>)", fg: "rgb(var(--success-fg) / <alpha-value>)" },
      warning: { bg: "rgb(var(--warning-bg) / <alpha-value>)", fg: "rgb(var(--warning-fg) / <alpha-value>)" },
      error: { bg: "rgb(var(--error-bg) / <alpha-value>)", fg: "rgb(var(--error-fg) / <alpha-value>)" },
      info: { bg: "rgb(var(--info-bg) / <alpha-value>)", fg: "rgb(var(--info-fg) / <alpha-value>)" },
    },
    boxShadow: { soft: "0 8px 30px rgb(92 26 50 / 0.10)" },
  }},
  plugins: [],
} satisfies Config;
