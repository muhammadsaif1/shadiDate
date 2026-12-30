import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";
const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });
export default [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  { rules: {
    // Rest-sibling destructuring is our field-stripping pattern (contact fields).
    "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
    // Phase 4: Supabase rows are typed in src/lib/db-types.ts — any is banned.
    "@typescript-eslint/no-explicit-any": "error",
  }},
];
