/** Central brand config — rename the product here only. */
export const BRAND = {
  name: "ShadiDate",
  suffix: "Sindh",
  tagline: "Pick your wedding date. See only vendors free that day.",
  cities: ["Hyderabad", "Sukkur", "Larkana", "Nawabshah", "Mirpurkhas"],
  tokenRate: 0.2,
} as const;
export const siteUrl = () =>
  (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
