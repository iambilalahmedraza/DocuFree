import type { MetadataRoute } from "next";
import { tools } from "@/lib/catalog";
import { siteOrigin } from "@/lib/site";
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteOrigin();
  if (!base) return [];
  return [
    "/",
    "/about/",
    "/privacy/",
    ...tools.map((t) => "/" + t.id + "/"),
  ].map((path) => ({ url: base + path }));
}
