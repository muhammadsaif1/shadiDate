import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  STRINGS, t, mapApiError, cityName, categoryName, statusLabel, dirFor, isLang,
} from "../src/lib/i18n.ts";

test("EN/UR key parity is exact", () => {
  const en = Object.keys(STRINGS.en).sort();
  const ur = Object.keys(STRINGS.ur).sort();
  assert.deepEqual(ur, en);
  assert.ok(en.length > 400, `expected a full dictionary, got ${en.length} keys`);
});

test("no duplicate keys in dictionary source", () => {
  const src = readFileSync(new URL("../src/lib/i18n.ts", import.meta.url), "utf8");
  const [enSrc, urSrc] = src.split("const ur:");
  for (const body of [enSrc, urSrc]) {
    const keys = [...body.matchAll(/^\s{2}(\w+):/gm)].map((m) => m[1]);
    assert.ok(keys.length > 100);
    assert.equal(new Set(keys).size, keys.length,
      `duplicate keys: ${keys.filter((k, i) => keys.indexOf(k) !== i)}`);
  }
});

test("every value is a non-empty string in both languages", () => {
  for (const lang of ["en", "ur"]) {
    for (const [k, v] of Object.entries(STRINGS[lang])) {
      assert.equal(typeof v, "string", `${lang}.${k}`);
      assert.ok(v.trim().length > 0, `${lang}.${k} is empty`);
    }
  }
});

test("placeholder parity: {vars} match between EN and UR", () => {
  const vars = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const k of Object.keys(STRINGS.en)) {
    assert.deepEqual(vars(STRINGS.ur[k]), vars(STRINGS.en[k]), `placeholders differ for ${k}`);
  }
});

test("t() fills placeholders and keeps existing keys working", () => {
  assert.equal(t("en", "vendors"), "Vendors");
  assert.equal(t("ur", "vendors"), "وینڈرز");
  assert.equal(t("en", "pageOf", { page: 2, pages: 5 }), "Page 2 of 5");
  assert.match(t("ur", "vendorsFoundIn", { count: 3, city: "حیدرآباد" }), /3/);
  assert.equal(dirFor("ur"), "rtl");
  assert.equal(dirFor("en"), "ltr");
  assert.equal(isLang("ur"), true);
  assert.equal(isLang("fr"), false);
});

test("city/category/status display names localise, values untouched", () => {
  assert.equal(cityName("ur", "Hyderabad"), "حیدرآباد");
  assert.equal(cityName("en", "Hyderabad"), "Hyderabad");
  assert.equal(cityName("ur", "Karachi"), "Karachi"); // unknown passes through
  assert.equal(categoryName("ur", "Photographers"), "فوٹوگرافر");
  assert.equal(statusLabel("ur", "token_paid"), "ٹوکن ادا شدہ");
  assert.equal(statusLabel("en", "token_paid"), "Token paid");
  assert.equal(statusLabel("en", "some_new_status"), "some new status");
});

test("mapApiError: codes, statuses, known messages, no English leak in Urdu", () => {
  assert.equal(mapApiError("en", "unauthorized"), "Please login to continue.");
  assert.match(mapApiError("ur", 429), /کوششیں/);
  assert.equal(mapApiError("ur", "Enter a valid email address"),
    "درست ای میل پتہ درج کریں");
  assert.equal(mapApiError("en", "A specific server message"),
    "A specific server message");
  const urFallback = mapApiError("ur", "A specific server message");
  assert.ok(!/[A-Za-z]{4,}/.test(urFallback), `English leaked: ${urFallback}`);
  assert.equal(mapApiError("ur", null), t("ur", "errGeneric"));
  assert.equal(mapApiError("en", new Error("Forbidden")), "You do not have permission to do that.");
});

test("RTL mobile regression guard: no off-screen skip-link, overflow clipped", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!css.includes("-9999px"), "off-screen positioning caused the RTL blank-page bug");
  assert.match(css, /html,body\{overflow-x:hidden;overflow-x:clip/);
  assert.match(css, /\.ltr\{direction:ltr;unicode-bidi:isolate\}/);
  assert.match(css, /html\[lang="ur"\] body\{font-family:var\(--font-urdu\)/);
  const sidebar = readFileSync(new URL("../src/components/Sidebar.tsx", import.meta.url), "utf8");
  assert.ok(!sidebar.includes("left-0"), "sidebar drawer must use logical start-0");
  assert.match(sidebar, /start-0/);
});
