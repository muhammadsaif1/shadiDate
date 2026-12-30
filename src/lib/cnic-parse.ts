/**
 * Pure CNIC parsing/validation helpers (no imports — unit-testable with node:test).
 * Handles English + Urdu/Arabic-Indic digits and common CNIC date formats.
 * NEVER log values returned from here (they contain CNIC numbers).
 */
export interface ParsedNicFields {
  fullName: string;
  nameUrdu: string;
  cnicNumber: string; // 13 digits, no dashes
  dateOfBirth: string; // yyyy-mm-dd or ""
  expiryDate: string; // yyyy-mm-dd or ""
  confidence: number; // 0..1
  warnings: string[];
}

/** Convert Urdu/Arabic-Indic digits (۰۱۲۳۴۵۶۷۸۹ / ٠١٢٣٤٥٦٧٨٩) to ASCII. */
export function toAsciiDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (ch) => {
    const code = ch.charCodeAt(0);
    const base = code >= 0x06f0 && code <= 0x06f9 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

export const normalizeCnic = (v: string) => toAsciiDigits(v).replace(/\D/g, "");
export const isValidCnicFormat = (v: string) => /^\d{13}$/.test(normalizeCnic(v));
export function formatCnic(v: string): string {
  const d = normalizeCnic(v);
  return d.length === 13 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : v;
}

/** Find a 13-digit CNIC in OCR text, with or without dashes/spaces. */
export function parseCnicFromText(text: string): string {
  const ascii = toAsciiDigits(text);
  const dashed = ascii.match(/\b(\d{5})[-\s](\d{7})[-\s](\d)\b/);
  if (dashed) return `${dashed[1]}${dashed[2]}${dashed[3]}`;
  const plain = ascii.match(/\b(\d{13})\b/);
  return plain ? plain[1] : "";
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");
function toIso(y: number, m: number, d: number): string {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return "";
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return "";
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Parse DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD, DD.MM.YYYY, "12 Jan 1990", "Jan 12, 1990". */
export function parseDateFlexible(value: string): string {
  if (!value) return "";
  const s = toAsciiDigits(value).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return toIso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); // CNIC prints DD/MM/YYYY
  if (m) return toIso(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})$/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) return toIso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()]) return toIso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  return "";
}

/** Find all dates in OCR text (ISO, de-duplicated, in order seen). */
export function findDatesInText(text: string): string[] {
  const ascii = toAsciiDigits(text);
  const found: string[] = [];
  const re = /\b\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\b|\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b|\b\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}\b/g;
  for (const match of ascii.matchAll(re)) {
    const iso = parseDateFlexible(match[0]);
    if (iso && !found.includes(iso)) found.push(iso);
  }
  return found;
}

export function ageOn(dobIso: string, now = new Date()): number {
  const dob = new Date(`${dobIso}T00:00:00Z`);
  if (Number.isNaN(dob.getTime())) return -1;
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < dob.getUTCMonth() ||
    (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

export function validateCnicFields(
  input: { cnicNumber: string; dateOfBirth: string; expiryDate: string },
  now = new Date(),
): string[] {
  const errors: string[] = [];
  if (!isValidCnicFormat(input.cnicNumber)) errors.push("CNIC must be 13 digits");
  if (!input.dateOfBirth || ageOn(input.dateOfBirth, now) < 0) errors.push("Invalid date of birth");
  else if (ageOn(input.dateOfBirth, now) < 18) errors.push("User must be 18 or older");
  else if (ageOn(input.dateOfBirth, now) > 120) errors.push("Invalid date of birth");
  const expiry = new Date(`${input.expiryDate}T00:00:00Z`);
  if (!input.expiryDate || Number.isNaN(expiry.getTime())) errors.push("Invalid expiry date");
  else if (expiry.getTime() < now.getTime()) errors.push("CNIC is expired");
  return errors;
}

const URDU_RE = /[\u0600-\u06FF]/;
function cleanName(raw: string): string {
  return raw.replace(/[^A-Za-z\u0600-\u06FF\s.'-]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Heuristic field extraction from raw OCR text (Google Vision DOCUMENT_TEXT_DETECTION).
 * CNIC front prints: Name (English + Urdu), Father/Husband name, Gender, Country,
 * Identity Number, Date of Birth, Date of Issue, Date of Expiry.
 * DOB = earliest plausible birth date; expiry = latest future date. Anything
 * ambiguous lowers confidence so a human reviews instead of auto-verifying.
 */
export function extractNicFromOcrText(text: string, now = new Date()): ParsedNicFields {
  const warnings: string[] = [];
  const ascii = toAsciiDigits(text);
  const lines = ascii.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const cnicNumber = parseCnicFromText(ascii);
  if (!cnicNumber) warnings.push("cnic_not_found");

  // Name: line after a "Name" label, else first plausible English name line.
  let fullName = "";
  let nameUrdu = "";
  for (let i = 0; i < lines.length; i++) {
    if (/^name\b/i.test(lines[i]) && !/father|husband/i.test(lines[i])) {
      const inline = lines[i].replace(/^name[:\s]*/i, "");
      const candidate = cleanName(inline.length >= 3 ? inline : lines[i + 1] ?? "");
      if (candidate.length >= 3 && !URDU_RE.test(candidate)) fullName = candidate;
      const urduCandidate = [lines[i + 1], lines[i + 2]].find((l) => l && URDU_RE.test(l));
      if (urduCandidate) nameUrdu = cleanName(urduCandidate);
      break;
    }
  }
  if (!fullName) {
    const candidate = lines.find(
      (l) => /^[A-Z][A-Za-z.'-]+(\s+[A-Z][A-Za-z.'-]+){1,4}$/.test(l) &&
        !/pakistan|identity|card|national|islamic|republic/i.test(l),
    );
    if (candidate) { fullName = cleanName(candidate); warnings.push("name_heuristic"); }
  }
  if (!nameUrdu) {
    const urduLine = lines.find((l) => URDU_RE.test(l) && cleanName(l).length >= 3);
    if (urduLine) nameUrdu = cleanName(urduLine);
  }
  if (!fullName) warnings.push("name_not_found");

  // Dates: prefer labelled lines, fall back to ordering heuristics.
  const labelled = (re: RegExp) => {
    for (let i = 0; i < lines.length; i++) {
      if (re.test(lines[i])) {
        const inLine = findDatesInText(lines[i])[0];
        if (inLine) return inLine;
        const next = lines[i + 1] ? findDatesInText(lines[i + 1])[0] : "";
        if (next) return next;
      }
    }
    return "";
  };
  let dateOfBirth = labelled(/date of birth|dob/i);
  let expiryDate = labelled(/date of expiry|expiry/i);
  const allDates = findDatesInText(ascii);
  if (!dateOfBirth) {
    const births = allDates.filter((d) => ageOn(d, now) >= 18 && ageOn(d, now) <= 100).sort();
    dateOfBirth = births[0] ?? "";
    if (dateOfBirth) warnings.push("dob_heuristic");
  }
  if (!expiryDate) {
    const future = allDates.filter((d) => new Date(`${d}T00:00:00Z`).getTime() > now.getTime()).sort();
    expiryDate = future[future.length - 1] ?? "";
    if (expiryDate) warnings.push("expiry_heuristic");
  }
  if (!dateOfBirth) warnings.push("dob_not_found");
  if (!expiryDate) warnings.push("expiry_not_found");

  // Confidence: weighted field presence, penalised by heuristic guesses.
  let confidence = 0;
  if (cnicNumber) confidence += 0.4;
  if (fullName) confidence += warnings.includes("name_heuristic") ? 0.1 : 0.2;
  if (dateOfBirth) confidence += warnings.includes("dob_heuristic") ? 0.1 : 0.2;
  if (expiryDate) confidence += warnings.includes("expiry_heuristic") ? 0.1 : 0.2;
  confidence = Math.min(1, Math.round(confidence * 100) / 100);

  return { fullName, nameUrdu, cnicNumber, dateOfBirth, expiryDate, confidence, warnings };
}

/**
 * Validate/normalise structured JSON returned by an AI vision provider.
 * Accepts unknown input; returns empty fields + warnings instead of throwing.
 */
export function normalizeVisionJson(raw: unknown, now = new Date()): ParsedNicFields {
  const warnings: string[] = [];
  const obj = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const str = (...keys: string[]) => {
    for (const k of keys) if (typeof obj[k] === "string" && (obj[k] as string).trim()) return (obj[k] as string).trim();
    return "";
  };
  const fullName = cleanName(str("fullName", "full_name", "name"));
  const nameUrdu = cleanName(str("nameUrdu", "name_urdu", "urduName"));
  const cnicNumber = normalizeCnic(str("cnicNumber", "cnic_number", "identityNumber", "cnic"));
  const dateOfBirth = parseDateFlexible(str("dateOfBirth", "date_of_birth", "dob"));
  const expiryDate = parseDateFlexible(str("expiryDate", "expiry_date", "dateOfExpiry"));
  let confidence = typeof obj.confidence === "number" ? obj.confidence : 0;
  if (confidence > 1 && confidence <= 100) confidence = confidence / 100;
  confidence = Math.max(0, Math.min(1, confidence));

  if (!isValidCnicFormat(cnicNumber)) { warnings.push("cnic_not_found"); confidence = Math.min(confidence, 0.4); }
  if (!fullName) { warnings.push("name_not_found"); confidence = Math.min(confidence, 0.6); }
  if (!dateOfBirth) { warnings.push("dob_not_found"); confidence = Math.min(confidence, 0.6); }
  if (!expiryDate) { warnings.push("expiry_not_found"); confidence = Math.min(confidence, 0.6); }
  const ruleErrors = validateCnicFields({ cnicNumber, dateOfBirth, expiryDate }, now);
  if (ruleErrors.length) { warnings.push("rule_check_failed"); confidence = Math.min(confidence, 0.5); }

  return {
    fullName, nameUrdu,
    cnicNumber: isValidCnicFormat(cnicNumber) ? cnicNumber : "",
    dateOfBirth, expiryDate,
    confidence: Math.round(confidence * 100) / 100,
    warnings,
  };
}
