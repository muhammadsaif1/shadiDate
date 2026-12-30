import { createHash, createCipheriv, randomBytes } from "crypto";
import { serverEnv } from "./env";
export const normalizeCnic = (v: string) => v.replace(/\D/g, "");
/** Duplicate detection without storing/searching plaintext. */
export const cnicHash = (v: string) => createHash("sha256").update(normalizeCnic(v)).digest("hex");
export const maskCnic = (v: string) => { const d = normalizeCnic(v); return d.length===13 ? `${d.slice(0,5)}-*******-${d.slice(-1)}` : "*****-*******-*"; };
/** AES-256-GCM. Key: CNIC_ENCRYPTION_KEY = base64 32 bytes, from secret manager only. */
export function encryptCnic(v: string): string {
  const keyB64 = serverEnv("CNIC_ENCRYPTION_KEY");
  if (!keyB64) throw new Error("CNIC_ENCRYPTION_KEY not configured");
  const key = Buffer.from(keyB64, "base64");
  if (key.length !== 32) throw new Error("CNIC_ENCRYPTION_KEY must decode to 32 bytes");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(normalizeCnic(v), "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}
export function validateCnicRules(dob: string, expiry: string): string[] {
  const errors: string[] = []; const now = new Date();
  const birth = new Date(dob); const exp = new Date(expiry);
  if (isNaN(birth.getTime()) || isNaN(exp.getTime())) return ["Invalid date"];
  const age = (now.getTime() - birth.getTime()) / (365.25*24*3600*1000);
  if (age < 18) errors.push("User must be 18 or older");
  if (exp < now) errors.push("CNIC is expired");
  return errors;
}
