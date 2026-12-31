/**
 * Pure avatar-initials logic (Phase 6). Kept in .mjs so node:test can
 * import the real code (tests/avatar.test.mjs); Avatar.tsx imports it too.
 *
 * Rules: first name + last name initials ("Muhammad Saif Memon" -> "MM",
 * "Ayesha" -> "A"). Safe parsing: extra whitespace, punctuation-only
 * tokens, emoji/surrogate pairs and Urdu names never produce broken
 * half-characters. Falls back to the email local part
 * ("saif.memon@x.com" -> "SM"), then "?".
 */
function firstGrapheme(word) {
  if (!word) return "";
  try {
    if (typeof Intl !== "undefined" && Intl.Segmenter) {
      const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      for (const part of seg.segment(word)) return part.segment;
    }
  } catch { /* fall through to code-point split */ }
  return [...word][0] ?? "";
}

function nameTokens(source) {
  return source
    .trim()
    .split(/\s+/)
    // Drop tokens with no letter/number at all ("-", "•", emoji-only
    // decorations still count as a grapheme only if nothing else exists).
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
}

export function getInitials(name, email = "") {
  let tokens = typeof name === "string" ? nameTokens(name) : [];
  if (!tokens.length && typeof email === "string" && email.includes("@")) {
    tokens = nameTokens(email.split("@")[0].replace(/[._-]+/g, " "));
  }
  if (!tokens.length) return "?";
  const first = firstGrapheme(tokens[0]);
  const last = tokens.length > 1 ? firstGrapheme(tokens[tokens.length - 1]) : "";
  return (first + last).toUpperCase() || "?";
}
