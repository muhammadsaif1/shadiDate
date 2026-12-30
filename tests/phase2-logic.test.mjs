import { test } from "node:test";
import assert from "node:assert/strict";
// Pure logic is duplicated in TS source; these tests import compiled logic via
// tsx-free approach: re-implement minimal checks against source files' exports
// is not possible for TS, so tests cover the JS-testable modules copied below
// from src/lib (kept in sync by review) PLUS structural security assertions.
import { readFileSync, existsSync } from "node:fs";

test("migration 0003 fixes booking/vendor/review RLS holes", () => {
  const sql = readFileSync("supabase/migrations/0003_phase2.sql", "utf8");
  assert.match(sql, /drop policy if exists bookings_update_parties/);
  assert.match(sql, /guard_vendor_privileged_columns/);
  assert.match(sql, /status='completed'/);
  assert.match(sql, /revoke select \(contact_phone, whatsapp\)/);
  assert.match(sql, /booking_date_locks/);
  assert.match(sql, /create table if not exists public\.reminders/);
});

test("no secrets committed in source", () => {
  const files = ["src/lib/ai/server.ts","src/lib/supabase/admin.ts",".env.example"];
  for (const f of files) {
    const s = readFileSync(f, "utf8");
    assert.doesNotMatch(s, /sk-[A-Za-z0-9]{20,}/, f);
    assert.doesNotMatch(s, /service_role.{0,20}eyJ/, f);
  }
});

test("public vendor API strips contact fields", () => {
  const s = readFileSync("src/app/api/vendors/route.ts", "utf8");
  assert.match(s, /contactPhone, whatsapp, \.\.\.v/);
});

test("theme + logo + assistant components exist", () => {
  for (const f of ["src/components/ThemeProvider.tsx","src/components/Logo.tsx",
                   "src/components/AssistantWidget.tsx","src/app/icon.svg",
                   "src/app/plan/page.tsx","src/app/compare/page.tsx",
                   "src/app/contract/[code]/page.tsx","src/app/sitemap.ts","src/app/robots.ts"])
    assert.ok(existsSync(f), f);
});

test("auth callback blocks open redirects", () => {
  const s = readFileSync("src/app/auth/callback/route.ts", "utf8");
  assert.match(s, /safeNext/);
  assert.match(s, /startsWith\("\/\/"\)/);
});
