/**
 * Reference data only: the cities and categories ShadiDate serves, plus
 * their URL slugs. There are no sample vendors anywhere in the app —
 * every listing comes from the database (see vendors-repo.ts), and pages
 * show an honest empty state until real vendors are onboarded.
 * (Filename kept so existing imports of CITIES/CATEGORIES/slugs stay put.)
 */
export const CITIES = ["Hyderabad", "Sukkur", "Larkana", "Nawabshah", "Mirpurkhas"];
export const CATEGORIES = [
  "Halls & Marquees", "Photographers", "Makeup Artists",
  "Decorators", "Caterers", "Mehndi Artists",
];
export const citySlug = (c: string) => c.toLowerCase().replace(/[^a-z]+/g, "-");
export const categorySlug = (c: string) =>
  c.toLowerCase().replace(/&/g, "").replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
