import { connectToDatabase } from "@/lib/db";
import { Product, Brand, SiteSettings } from "@/lib/models";
import { DEFAULT_ABOUT_US, normalizeAboutUs, createFounderSlug } from "@/lib/aboutDefaults";

export const revalidate = 3600;

function toAbsUrl(siteUrl, raw) {
  const u =
    typeof raw === "string"
      ? raw.trim()
      : raw && typeof raw.url === "string"
        ? raw.url.trim()
        : raw && typeof raw.src === "string"
          ? raw.src.trim()
          : "";
  if (!u) return "";
  if (u.startsWith("http://") || u.startsWith("https://")) return u;
  return `${siteUrl}${u.startsWith("/") ? "" : "/"}${u}`;
}

export default async function sitemap() {
  const siteUrl = "https://www.liorabeautyandwear.com";

  const staticRoutes = [
    "",
    "/about-us",
    "/products",
    "/brands",
    "/blog",
    "/contact",
    "/flash-sales",
    "/clearance",
    "/combo",
    "/privacy-policy",
    "/terms-and-conditions",
    "/shipping-and-delivery-policy",
    "/return-and-refund-policy",
  ].map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified: new Date().toISOString(),
    changeFrequency: route === "" || route === "/products" ? "daily" : "weekly",
    priority: route === "" ? 1.0 : 0.8,
  }));

  try {
    await connectToDatabase();

    const [products, brands, settings] = await Promise.all([
      Product.find({ inStock: true })
        .select("_id updatedAt")
        .sort({ updatedAt: -1 })
        .limit(5000)
        .lean(),
      Brand.find({ isActive: true }).select("slug updatedAt").lean(),
      SiteSettings.findOne().select("aboutUs updatedAt").lean(),
    ]);

    const aboutUs = normalizeAboutUs(settings?.aboutUs || DEFAULT_ABOUT_US);
    const founderRoutes = (aboutUs.teamMembers || []).map((m, idx) => {
      const slug = m.slug || createFounderSlug(m.name, idx);
      const imgs = [m.avatar, m.workingPhoto, m.editorialPhoto, m.journeyPhoto, m.graduationPhoto]
        .map((u) => toAbsUrl(siteUrl, u))
        .filter(Boolean);
      return {
        url: `${siteUrl}/about-us/${slug}`,
        lastModified: settings?.updatedAt
          ? new Date(settings.updatedAt).toISOString()
          : new Date().toISOString(),
        changeFrequency: "weekly",
        priority: m.isFounder ? 0.9 : 0.75,
        ...(imgs.length > 0 ? { images: imgs } : {}),
      };
    });

    const productRoutes = (products || []).map((p) => ({
      url: `${siteUrl}/products/${p._id}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt).toISOString() : new Date().toISOString(),
      changeFrequency: "daily",
      priority: 0.9,
    }));

    const brandRoutes = (brands || []).map((b) => ({
      url: `${siteUrl}/brands/${b.slug}`,
      lastModified: b.updatedAt ? new Date(b.updatedAt).toISOString() : new Date().toISOString(),
      changeFrequency: "weekly",
      priority: 0.7,
    }));

    return [...staticRoutes, ...founderRoutes, ...productRoutes, ...brandRoutes];
  } catch (error) {
    console.error("Error generating sitemap:", error);
    return staticRoutes;
  }
}
