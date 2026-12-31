/** Visual QA fallback when no headless browser is available:
 *  fetches key pages, checks viewport/landmarks/labels, and computes
 *  WCAG contrast for the light/dark theme tokens in globals.css.
 *  Usage: node scripts/visual-audit.mjs [baseUrl] */
const base = process.argv[2] || "http://localhost:3000";
const pages = ["/", "/vendors", "/planner", "/notifications", "/plan",
  "/register", "/privacy", "/admin/analytics", "/dashboard", "/login", "/help",
  "/disputes", "/admin/disputes"];
let failed = 0;
for (const p of pages) {
  const res = await fetch(base + p);
  const html = await res.text();
  const checks = {
    status: res.ok,
    viewport: /name="viewport"/.test(html),
    main: /<main/.test(html),
    header: /<header/.test(html),
    footer: /<footer/.test(html),
    skipLink: /Skip to content/.test(html),
    noFixedWide: !/style="[^"]*width:\s*(?:[5-9]\d\d|\d{4,})px/.test(html),
  };
  const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  console.log(`${bad.length ? "FAIL" : "OK  "} ${p}${bad.length ? " missing: " + bad.join(",") : ""}`);
  if (bad.length) failed++;
}
// WCAG contrast for theme tokens (mirrors globals.css :root / .dark)
const lum = ([r, g, b]) => [r, g, b].map((v) => {
  const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};
const themes = {
  light: { surface: [253, 244, 245], raised: [255, 255, 255], body: [31, 36, 48], muted: [100, 106, 122] },
  dark: { surface: [24, 16, 24], raised: [38, 26, 38], body: [246, 238, 242], muted: [190, 178, 192] },
};
for (const [name, t] of Object.entries(themes)) {
  for (const [fg, bg, min] of [["body", "surface", 4.5], ["body", "raised", 4.5],
    ["muted", "surface", 4.5], ["muted", "raised", 4.5]]) {
    const r = ratio(t[fg], t[bg]);
    const ok = r >= min;
    console.log(`${ok ? "OK  " : "FAIL"} contrast ${name} ${fg} on ${bg}: ${r.toFixed(2)}:1 (min ${min})`);
    if (!ok) failed++;
  }
}
console.log(failed ? `VISUAL AUDIT FAILED: ${failed}` : "VISUAL AUDIT PASSED (HTML/contrast; screenshot QA still pending browser)");
process.exit(failed ? 1 : 0);
