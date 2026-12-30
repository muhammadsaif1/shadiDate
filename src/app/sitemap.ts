import type { MetadataRoute } from "next";
import { CITIES, CATEGORIES, categorySlug, citySlug } from "@/lib/reference";
import { siteUrl } from "@/lib/brand";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const routes = ["", "/vendors", "/plan", "/compare", "/login", "/register", "/guides", "/faq", "/for-vendors", "/privacy", "/terms", "/help"];
  for (const c of CITIES) {
    routes.push(`/cities/${citySlug(c)}`, `/guides/${citySlug(c)}`);
    for (const cat of CATEGORIES) routes.push(`/cities/${citySlug(c)}/${categorySlug(cat)}`);
  }
  return routes.map((r) => ({ url: `${base}${r}`, changeFrequency: "weekly" as const, priority: r === "" ? 1 : 0.7 }));
}
