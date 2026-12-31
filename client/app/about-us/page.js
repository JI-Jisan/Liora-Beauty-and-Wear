import PublicAboutHost from "@/components/PublicAboutHost";
import { connectToDatabase } from "@/lib/db";
import { SiteSettings } from "@/lib/models";
import { DEFAULT_ABOUT_US, normalizeAboutUs } from "@/lib/aboutDefaults";

export const revalidate = 300;

const siteUrl = "https://www.liorabeautyandwear.com";

export const metadata = {
  title: "About Liora Beauty & Wear | Founder Jahidul Islam Jisan & Our Story",
  description:
    "Authentic Beauty, Skincare & Fashion in Bangladesh. Founded by Jahidul Islam Jisan and a 4-member leadership team committed to 100% genuine cosmetics and nationwide Cash on Delivery.",
  keywords: [
    "LIORA Beauty and Wear owner",
    "Jahidul Islam Jisan LIORA",
    "About LIORA Beauty and Wear",
    "authentic skincare bangladesh",
    "authentic cosmetics bangladesh",
  ],
  alternates: {
    canonical: "/about-us",
  },
  openGraph: {
    title: "About Liora Beauty & Wear | Authentic Beauty, Skincare & Fashion",
    description:
      "Meet Jahidul Islam Jisan and the 4-member team behind LIORA Beauty & Wear — 100% authentic beauty, skincare & wear in Bangladesh.",
    url: `${siteUrl}/about-us`,
    siteName: "LIORA Beauty & Wear",
    type: "website",
    images: [
      {
        url: `${siteUrl}/images/about-hero-story.jpg`,
        width: 1200,
        height: 900,
        alt: "LIORA Beauty & Wear Brand Story",
      },
    ],
  },
};

async function getAboutSettings() {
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
}

export default async function AboutUsPage() {
  const { brandName, brandSubtitle, aboutUs } = await getAboutSettings();
  const members = aboutUs.teamMembers || [];
  const founder = members.find((m) => m.isFounder) || members[0] || {
    name: "Jahidul Islam Jisan",
    role: "CEO & Managing Director",
    facebookUrl: "https://www.facebook.com/share/19YizuGAnM/",
  };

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
        name: founder.name || "Jahidul Islam Jisan",
        jobTitle: founder.role || "CEO & Managing Director",
        worksFor: {
          "@type": "Organization",
          name: brandName,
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
