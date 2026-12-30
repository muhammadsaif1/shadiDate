import { z } from "zod";
import type { ExtractedNic } from "./types";
import { serverEnv } from "./env";
import { extractNicFromOcrText, normalizeVisionJson, type ParsedNicFields } from "./cnic-parse";

/**
 * Pluggable server-side CNIC extraction (Phase 1.5).
 * Providers (NIC_OCR_PROVIDER env):
 *  - "google-vision"  Google Cloud Vision DOCUMENT_TEXT_DETECTION (en+ur hints),
 *                     raw text parsed by src/lib/cnic-parse.ts. Cheap per image,
 *                     strong Urdu/English OCR; needs Google Cloud billing.
 *  - "ai-vision"      OpenAI-compatible vision chat API (NIC_OCR_BASE_URL,
 *                     NIC_OCR_MODEL), structured JSON output. Better at layout/
 *                     Urdu names; image goes to an LLM provider — check its
 *                     data-retention policy before production use.
 *  - "stub" / unset   Manual-review fallback (confidence 0). Always safe.
 * Input is short-lived signed URLs to the PRIVATE bucket — never public URLs.
 * Keys are server-only. CNIC values and signed URLs are NEVER logged.
 * If a configured provider fails, callers fall back to manual review.
 */
export interface NicOcrProvider {
  readonly name: string;
  extract(input: { frontSignedUrl: string; backSignedUrl: string }): Promise<ExtractedNic>;
}

export const NIC_AUTO_VERIFY_CONFIDENCE = 0.92;

const TIMEOUT_MS = 20_000;
const MAX_RETRIES = 2;

async function fetchWithRetry(url: string, init: RequestInit): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) return res;
      if (res.status !== 429 && res.status < 500) throw new Error(`OCR provider HTTP ${res.status}`);
      lastError = new Error(`OCR provider HTTP ${res.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (err instanceof Error && /^OCR provider HTTP 4/.test(err.message)) throw err;
    }
    if (attempt < MAX_RETRIES) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  throw lastError instanceof Error ? lastError : new Error("OCR provider failed");
}

function toExtracted(parsed: ParsedNicFields, provider: string): ExtractedNic {
  return {
    fullName: parsed.fullName, nameUrdu: parsed.nameUrdu, cnicNumber: parsed.cnicNumber,
    dateOfBirth: parsed.dateOfBirth, expiryDate: parsed.expiryDate,
    confidence: parsed.confidence, provider, warnings: parsed.warnings,
  };
}

class StubProvider implements NicOcrProvider {
  readonly name = "stub";
  async extract(): Promise<ExtractedNic> {
    return { fullName: "", nameUrdu: "", cnicNumber: "", dateOfBirth: "", expiryDate: "",
      confidence: 0, provider: this.name, warnings: ["manual_review"] };
  }
}

class GoogleVisionProvider implements NicOcrProvider {
  readonly name = "google-vision";
  constructor(private apiKey: string) {}
  private async ocrText(imageUri: string): Promise<string> {
    const res = await fetchWithRetry(
      `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(this.apiKey)}`,
      { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requests: [{ image: { source: { imageUri } },
          features: [{ type: "DOCUMENT_TEXT_DETECTION" }],
          imageContext: { languageHints: ["en", "ur"] } }] }) },
    );
    const data = (await res.json()) as {
      responses?: Array<{ fullTextAnnotation?: { text?: string }; error?: { message?: string } }>;
    };
    const first = data.responses?.[0];
    if (first?.error) throw new Error("Google Vision rejected the image");
    return first?.fullTextAnnotation?.text ?? "";
  }
  async extract(input: { frontSignedUrl: string; backSignedUrl: string }): Promise<ExtractedNic> {
    const [frontText, backText] = await Promise.all([
      this.ocrText(input.frontSignedUrl),
      this.ocrText(input.backSignedUrl).catch(() => ""),
    ]);
    return toExtracted(extractNicFromOcrText(`${frontText}\n${backText}`), this.name);
  }
}

const visionJsonSchema = z.object({
  fullName: z.string().max(160).optional(),
  nameUrdu: z.string().max(160).optional(),
  cnicNumber: z.string().max(30).optional(),
  dateOfBirth: z.string().max(30).optional(),
  expiryDate: z.string().max(30).optional(),
  confidence: z.number().min(0).max(100).optional(),
}).passthrough();

class AiVisionProvider implements NicOcrProvider {
  readonly name = "ai-vision";
  constructor(private apiKey: string, private baseUrl: string, private model: string) {}
  async extract(input: { frontSignedUrl: string; backSignedUrl: string }): Promise<ExtractedNic> {
    const res = await fetchWithRetry(`${this.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` },
      body: JSON.stringify({
        model: this.model, temperature: 0, response_format: { type: "json_object" },
        messages: [{ role: "user", content: [
          { type: "text", text: [
            "These are the front and back of a Pakistani CNIC (national identity card).",
            "Extract ONLY these fields and reply with JSON only:",
            '{"fullName":"English name of card holder (not father/husband)","nameUrdu":"Urdu name or empty",',
            '"cnicNumber":"13 digits, no dashes","dateOfBirth":"YYYY-MM-DD","expiryDate":"YYYY-MM-DD","confidence":0.0}',
            "confidence = your 0..1 certainty across all fields. Use empty strings for anything unreadable.",
            "Do not guess digits. Dates on the card are DD/MM/YYYY — convert carefully.",
          ].join(" ") },
          { type: "image_url", image_url: { url: input.frontSignedUrl } },
          { type: "image_url", image_url: { url: input.backSignedUrl } },
        ] }],
      }),
    });
    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = data.choices?.[0]?.message?.content ?? "";
    let raw: unknown;
    try { raw = JSON.parse(content); } catch { throw new Error("AI vision returned non-JSON output"); }
    const validated = visionJsonSchema.safeParse(raw);
    if (!validated.success) throw new Error("AI vision JSON failed validation");
    return toExtracted(normalizeVisionJson(validated.data), this.name);
  }
}

export function getNicOcrProvider(): NicOcrProvider {
  const provider = (serverEnv("NIC_OCR_PROVIDER") || "stub").toLowerCase();
  const apiKey = serverEnv("NIC_OCR_API_KEY");
  if (provider === "google-vision" && apiKey) return new GoogleVisionProvider(apiKey);
  if (provider === "ai-vision" && apiKey) {
    return new AiVisionProvider(apiKey,
      serverEnv("NIC_OCR_BASE_URL") || "https://api.openai.com/v1",
      serverEnv("NIC_OCR_MODEL") || "gpt-4o-mini");
  }
  if (provider !== "stub") {
    console.warn(`NIC OCR provider "${provider}" not usable (missing key?), using manual-review fallback`);
  }
  return new StubProvider();
}
