import { cache } from "react";
import PublicAboutHost from "@/components/PublicAboutHost";
import { connectToDatabase } from "@/lib/db";
import { SiteSettings } from "@/lib/models";
import { DEFAULT_ABOUT_US, normalizeAboutUs, createFounderSlug } from "@/lib/aboutDefaults";

export const revalidate = 300;

const siteUrl = "https://www.liorabeautyandwear.com";

function toAbsUrl(raw) {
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

const getAboutData = cache(async () => {
  try {
    await connectToDatabase();
    const settings = await SiteSettings.findOne()
      .select("brandName brandSubtitle aboutUs")
      .lean();
    return {
      brandName: settings?.brandName || "LIORA Beauty & Wear",
      brandSubtitle: settings?.brandSubtitle || "Beauty. Style. You.",
      aboutUs: normalizeAboutUs(settings?.aboutUs || DEFAULT_ABOUT_US),
    };
  } catch {
    return {
      brandName: "LIORA Beauty & Wear",
      brandSubtitle: "Beauty. Style. You.",
      aboutUs: DEFAULT_ABOUT_US,
    };
  }
});

function collectFounderImages(founder) {
  return Array.from(
    new Set(
      [
        founder.avatar,
        founder.workingPhoto,
        founder.editorialPhoto,
        founder.journeyPhoto,
        founder.graduationPhoto,
        ...(Array.isArray(founder.gallery) ? founder.gallery : []),
      ]
        .map(toAbsUrl)
        .filter(Boolean)
    )
  );
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { brandName, aboutUs } = await getAboutData();
  const members = aboutUs.teamMembers || [];
  const founder =
    members.find(
      (m, i) => (m.slug || createFounderSlug(m.name, i)) === slug || m.id === slug
    ) || members[0];

  const title = `${founder.name} — ${founder.role} & Owner | ${brandName}`;
  const description = founder.tagline || `${founder.name}, ${founder.role} at ${brandName}.`;
  const canonical = `/about-us/${founder.slug || createFounderSlug(founder.name)}`;
  const images = collectFounderImages(founder);

  return {
    title,
    description,
    keywords: [
      founder.name,
      `${founder.name} ${brandName}`,
      `${brandName} owner`,
      `${brandName} founder`,
      founder.role,
    ].filter(Boolean),
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: `${siteUrl}${canonical}`,
      siteName: brandName,
      type: "profile",
      ...(images.length > 0
        ? {
            images: images.map((url) => ({
              url,
              alt: `${founder.name} — ${founder.role} at ${brandName}`,
            })),
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      ...(images.length > 0 ? { images } : {}),
    },
  };
}

export default async function FounderProfilePage({ params }) {
  const { slug } = await params;
  const { brandName, brandSubtitle, aboutUs } = await getAboutData();
  const members = aboutUs.teamMembers || [];
  const founder =
    members.find(
      (m, i) => (m.slug || createFounderSlug(m.name, i)) === slug || m.id === slug
    ) || members[0];

  const canonical = `/about-us/${founder.slug || createFounderSlug(founder.name)}`;
  const profileUrl = `${siteUrl}${canonical}`;
  const sameAs = [founder.linkedinUrl, founder.facebookUrl, founder.instagramUrl].filter(Boolean);
  const images = collectFounderImages(founder);

  const personSchema = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${profileUrl}#person`,
    name: founder.name,
    jobTitle: founder.role,
    description: founder.tagline,
    url: profileUrl,
    mainEntityOfPage: profileUrl,
    ...(images.length > 0
      ? {
          image: images.map((url) => ({
            "@type": "ImageObject",
            url,
            caption: `${founder.name} — ${founder.role} of ${brandName}`,
          })),
        }
      : {}),
    ...(founder.educationDetails?.institution
      ? {
          alumniOf: {
            "@type": "CollegeOrUniversity",
            name: founder.educationDetails.institution,
          },
        }
      : {}),
    ...(Array.isArray(founder.expertise) && founder.expertise.length > 0
      ? { knowsAbout: founder.expertise }
      : {}),
    worksFor: {
      "@type": "Organization",
      name: brandName,
      url: siteUrl,
      logo: `${siteUrl}/icon.svg`,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(personSchema) }}
      />
      <PublicAboutHost
        aboutUs={aboutUs}
        founderSlug={slug}
        brandName={brandName}
        brandSubtitle={brandSubtitle}
        viewType="founder"
      />
    </>
  );
}
