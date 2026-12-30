/** Pure AI-feature logic with rule-based fallbacks (unit-tested).
 *  No PII/NIC data is ever accepted by these functions. */
import type { Vendor } from "../types";

export interface BudgetInput { totalPkr: number; guests: number; city: string; events: string[] }
export interface BudgetLine { category: string; share: number; amountPkr: number; tip: string }
const SPLIT: [string, number, string][] = [
  ["Halls & Marquees", 0.38, "Book the hall first — peak dates go 3-6 months early in Sindh cities."],
  ["Caterers", 0.27, "Per-head menu is your biggest lever; confirm guest count 7 days before."],
  ["Photographers", 0.12, "Check full albums, not only Instagram highlights."],
  ["Decorators", 0.10, "Reuse Mehndi decor colours for Baraat to save."],
  ["Makeup Artists", 0.08, "Trial makeup before the wedding week."],
  ["Mehndi Artists", 0.05, "Book bridal mehndi for the morning, guests in the evening."],
];
export function planBudget(input: BudgetInput): { lines: BudgetLine[]; tokenPkr: number; perGuestPkr: number; note: string } {
  const total = Math.max(0, Math.round(input.totalPkr));
  const lines = SPLIT.map(([category, share, tip]) => ({
    category, share, amountPkr: Math.round(total * share), tip }));
  return { lines, tokenPkr: Math.round(total * 0.2),
    perGuestPkr: input.guests > 0 ? Math.round(total / input.guests) : 0,
    note: `Estimate for ${input.city} (${input.events.join(", ") || "Baraat"}). Real packages vary by date and season — compare vendor packages before paying any token.` };
}

export interface RecommendInput { city?: string; date?: string; budgetPkr?: number; guests?: number; categories?: string[] }
export function recommendVendors(vendors: Vendor[], input: RecommendInput, limit = 6) {
  return vendors
    .filter((v) => (!input.city || v.city === input.city)
      && (!input.categories?.length || input.categories.includes(v.category))
      && (!input.date || (!v.blockedDates.includes(input.date) && !v.bookedDates.includes(input.date))))
    .map((v) => {
      let score = v.rating * 10 + Math.min(v.reviews, 100) / 10;
      const reasons: string[] = [`Rated ${v.rating} from ${v.reviews} reviews`];
      if (input.date) { score += 15; reasons.push("Free on your date"); }
      if (input.budgetPkr) {
        if (v.startingPricePkr <= input.budgetPkr) { score += 20; reasons.push("Within your budget"); }
        else score -= Math.min(25, (v.startingPricePkr - input.budgetPkr) / input.budgetPkr * 25);
      }
      if (input.guests && v.capacity) {
        if (v.capacity >= input.guests) { score += 10; reasons.push(`Fits ${input.guests} guests`); }
        else score -= 20;
      }
      return { vendor: v, score: Math.round(score), reasons };
    })
    .sort((a, b) => b.score - a.score).slice(0, limit);
}

export function generateDescription(input: { businessName: string; category: string; city: string; area?: string; highlights?: string }): string {
  const h = (input.highlights ?? "").trim();
  return `${input.businessName} provides ${input.category.toLowerCase()} services in ${input.area ? input.area + ", " : ""}${input.city} for Mehndi, Baraat and Walima events. `
    + (h ? `Highlights: ${h}. ` : "Packages are listed upfront with clear pricing — no hidden charges. ")
    + `Check real date availability on the calendar and lock your date with a 20% token. You receive a digital contract/receipt and reminders before your event.`;
}

export function summariseReviews(reviews: { rating: number; body: string }[]): string {
  if (!reviews.length) return "No reviews yet — reviews appear only after completed bookings.";
  const avg = reviews.reduce((s, r) => s + r.rating, 0) / reviews.length;
  const positive = reviews.filter((r) => r.rating >= 4).length;
  return `Average ${avg.toFixed(1)}/5 across ${reviews.length} verified-booking reviews; ${positive} of ${reviews.length} rated 4 stars or above. `
    + (avg >= 4.5 ? "Families consistently rate this vendor excellent." : avg >= 4 ? "Families rate this vendor good overall." : "Mixed feedback — read individual reviews before booking.");
}

export type AssistantLang = "en" | "ur" | "roman";
export function detectLang(text: string): AssistantLang {
  if (/[\u0600-\u06FF]/.test(text)) return "ur";
  if (/\b(kya|hai|kaise|kitna|chahiye|shadi|bhai|assalam|mein|kaise|hoti|karein)\b/i.test(text)) return "roman";
  return "en";
}
const ANSWERS: Record<string, Record<AssistantLang, string>> = {
  cities: { en: "We serve Hyderabad, Sukkur, Larkana, Nawabshah and Mirpurkhas. Pick your city and wedding date first — you only see vendors free that day.",
    ur: "ہم حیدرآباد، سکھر، لاڑکانہ، نوابشاہ اور میرپورخاص میں خدمات دیتے ہیں۔ پہلے شہر اور شادی کی تاریخ چنیں۔",
    roman: "Hum Hyderabad, Sukkur, Larkana, Nawabshah aur Mirpurkhas mein hain. Pehle city aur wedding date choose karein, sirf free vendors dikhenge." },
  booking: { en: "Booking: choose date → compare packages → pay 20% token (Easypaisa/JazzCash/bank) → digital contract + reminders. Vendor contact unlocks after token payment.",
    ur: "بکنگ: تاریخ چنیں، پیکجز دیکھیں، 20% ٹوکن ادا کریں، ڈیجیٹل معاہدہ اور یاددہانی ملے گی۔",
    roman: "Booking: date choose karein, packages compare karein, 20% token dein (Easypaisa/JazzCash/bank), digital contract aur reminders milenge. Vendor ka number token ke baad khulta hai." },
  nic: { en: "NIC verification is required before booking or listing as a vendor. Your NIC image stays in private storage and is deleted after verification + retention window.",
    ur: "بکنگ سے پہلے NIC تصدیق ضروری ہے۔ آپ کی NIC تصویر نجی اسٹوریج میں رہتی ہے۔",
    roman: "Booking se pehle NIC verification lazmi hai. NIC image private storage mein rehti hai aur verification ke baad delete ho jati hai." },
  price: { en: "Prices are upfront on every vendor package. Use the AI Planner page for a full wedding budget estimate by category.",
    ur: "ہر وینڈر کے پیکج کی قیمت واضح درج ہے۔ بجٹ کے لیے AI پلانر صفحہ دیکھیں۔",
    roman: "Har vendor ke package ki price pehle se likhi hoti hai. Poora budget estimate AI Planner page par milega." },
  default: { en: "I can help with cities, categories, prices, token booking and NIC verification. Try: 'Hall in Hyderabad for 500 guests' or open Vendors / AI Planner.",
    ur: "میں شہر، قیمت، ٹوکن بکنگ اور NIC تصدیق میں مدد کر سکتا ہوں۔",
    roman: "Main cities, prices, token booking aur NIC verification mein madad kar sakta hoon. Misal: 'Hyderabad mein 500 guests ke liye hall'." },
};
export function assistantAnswer(message: string): { lang: AssistantLang; answer: string } {
  const lang = detectLang(message);
  const m = message.toLowerCase();
  const key = /city|cities|hyderabad|sukkur|larkana|nawabshah|mirpurkhas|شہر/.test(m) ? "cities"
    : /nic|cnic|verify|تصدیق/.test(m) ? "nic"
    : /price|cost|budget|kitna|قیمت|بجٹ/.test(m) ? "price"
    : /book|token|contract|بکنگ|ٹوکن/.test(m) ? "booking" : "default";
  return { lang, answer: ANSWERS[key][lang] };
}
