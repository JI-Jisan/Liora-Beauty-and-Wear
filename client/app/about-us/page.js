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

const getAboutSettings = cache(async () => {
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

export async function generateMetadata() {
  const { brandName, aboutUs } = await getAboutSettings();
  const members = aboutUs.teamMembers || [];
  const founder = members.find((m) => m.isFounder) || members[0] || {};
  const founderImg = toAbsUrl(founder.avatar);
  const ogImages = [
    ...(founderImg
      ? [
          {
            url: founderImg,
            alt: `${founder.name || "Jahidul Islam Jisan"} — Founder & CEO of ${brandName}`,
          },
        ]
      : []),
    {
      url: `${siteUrl}/images/about-hero-story.jpg`,
      width: 1200,
      height: 900,
      alt: `${brandName} Brand Story`,
    },
  ];

  return {
    title: "About Liora Beauty & Wear | Founder Jahidul Islam Jisan & Our Story",
    description:
      "Authentic Beauty, Skincare & Fashion in Bangladesh. Founded by Jahidul Islam Jisan and a 4-member leadership team committed to 100% genuine cosmetics and nationwide Cash on Delivery.",
    keywords: [
      "LIORA Beauty and Wear owner",
      "LIORA Beauty and Wear founder",
      "Jahidul Islam Jisan",
      "Jahidul Islam Jisan LIORA",
      "About LIORA Beauty and Wear",
      "authentic skincare bangladesh",
      "authentic cosmetics bangladesh",
    ],
    alternates: {
      canonical: "/about-us",
    },
    openGraph: {
      title: "About Liora Beauty & Wear | Founder Jahidul Islam Jisan",
      description:
        "Meet Jahidul Islam Jisan (CEO & Managing Director) and the 4-member leadership team behind LIORA Beauty & Wear.",
      url: `${siteUrl}/about-us`,
      siteName: "LIORA Beauty & Wear",
      type: "website",
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: "About Liora Beauty & Wear | Founder Jahidul Islam Jisan",
      images: ogImages.map((i) => i.url),
    },
  };
}

export default async function AboutUsPage() {
  const { brandName, brandSubtitle, aboutUs } = await getAboutSettings();
  const members = aboutUs.teamMembers || [];
  const founder = members.find((m) => m.isFounder) || members[0] || {
    name: "Jahidul Islam Jisan",
    role: "CEO & Managing Director",
    facebookUrl: "https://www.facebook.com/share/19YizuGAnM/",
  };

  const founderSlug = founder.slug || createFounderSlug(founder.name, 0);
  const founderUrl = `${siteUrl}/about-us/${founderSlug}`;
  const founderImages = [
    founder.avatar,
    founder.workingPhoto,
    founder.editorialPhoto,
    founder.graduationPhoto,
  ]
    .map(toAbsUrl)
    .filter(Boolean);

  const founderSameAs = [
    founder.linkedinUrl,
    founder.facebookUrl,
    founder.instagramUrl,
  ].filter(Boolean);

  const aboutSchema = {
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: "About LIORA Beauty & Wear",
    url: `${siteUrl}/about-us`,
    description: aboutUs.story,
    mainEntity: {
      "@type": "Organization",
      name: brandName,
      url: siteUrl,
      logo: `${siteUrl}/icon.svg`,
      ...(aboutUs.establishedYear ? { foundingDate: aboutUs.establishedYear } : {}),
      location: {
        "@type": "Place",
        name: aboutUs.location || "Dhaka, Bangladesh",
      },
      founder: {
        "@type": "Person",
        "@id": `${founderUrl}#person`,
        name: founder.name || "Jahidul Islam Jisan",
        jobTitle: founder.role || "CEO & Managing Director",
        url: founderUrl,
        ...(founderImages.length > 0 ? { image: founderImages.length === 1 ? founderImages[0] : founderImages } : {}),
        worksFor: {
          "@type": "Organization",
          name: brandName,
          url: siteUrl,
        },
        ...(founderSameAs.length > 0 ? { sameAs: founderSameAs } : {}),
      },
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(aboutSchema) }}
      />
      <PublicAboutHost
        aboutUs={aboutUs}
        brandName={brandName}
        brandSubtitle={brandSubtitle}
        viewType="main"
      />
    </>
  );
}
