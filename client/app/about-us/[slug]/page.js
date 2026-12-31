import FounderProfileView from "@/components/FounderProfileView";
import { connectToDatabase } from "@/lib/db";
import { SiteSettings } from "@/lib/models";
import { DEFAULT_ABOUT_US, normalizeAboutUs, createFounderSlug } from "@/lib/aboutDefaults";

export const revalidate = 60;

const siteUrl = "https://www.liorabeautyandwear.com";

async function getAboutData() {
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

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const { brandName, aboutUs } = await getAboutData();
  const members = aboutUs.teamMembers || [];
  const founder =
    members.find(
      (m, i) => (m.slug || createFounderSlug(m.name, i)) === slug || m.id === slug
    ) || members[0];

  const title = `${founder.name} — ${founder.role} | ${brandName}`;
  const description = founder.tagline || `${founder.name}, ${founder.role} at ${brandName}.`;
  const canonical = `/about-us/${founder.slug || createFounderSlug(founder.name)}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: `${siteUrl}${canonical}`,
      siteName: brandName,
      type: "profile",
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

  const sameAs = [founder.linkedinUrl, founder.facebookUrl, founder.instagramUrl].filter(Boolean);
  const personSchema = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: founder.name,
    jobTitle: founder.role,
    description: founder.tagline,
    worksFor: {
      "@type": "Organization",
      name: brandName,
      url: siteUrl,
    },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(personSchema) }}
      />
      <FounderProfileView
        aboutUs={aboutUs}
        founderSlug={slug}
        brandName={brandName}
        brandSubtitle={brandSubtitle}
        showChrome={true}
        editable={false}
      />
    </>
  );
}
