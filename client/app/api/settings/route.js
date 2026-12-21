import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { SiteSettings } from "@/lib/models";
import { DEFAULT_ABOUT_US, normalizeAboutUs } from "@/lib/aboutDefaults";

const DEFAULT_SETTINGS = {
  brandName: "LIORA Beauty & Wear",
  brandSubtitle: "Beauty. Style. You.",
  heroTitle: "Beauty That Inspires Confidence & Style That Speaks Elegance",
  heroText:
    "Shop 100% authentic cosmetics, luxury perfumes, skincare, and fashion wear in one place.",
  heroImage: "",
  offerText:
    "💖 LIORA আসল উৎসব লাইভ   🚚 ফ্রি ডেলিভারি (শুধু রিটেইল): ঢাকায় ৳১৯৯৯ | সারাদেশে ৳২৯৯৯   ✨ ১০০% অথেনটিক স্কিনকেয়ার   🛡️ ক্যাশ অন ডেলিভারি",
  deliveryInside: 70,
  deliveryOutside: 130,
  freeDeliveryThreshold: 1999,
  freeDeliveryThresholdDhaka: 1999,
  freeDeliveryThresholdOutside: 2999,
  promoSlides: [],
  flashTitle: "Limited Time Special Offer",
  flashSubtitle: "Grab selected trending beauty & wear items before the timer runs out.",
  flashButtonText: "Shop Flash Sale",
  flashButtonLink: "/products",
  flashDurationHours: 6,
  aboutUs: DEFAULT_ABOUT_US,
};

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const isFresh = searchParams.get("fresh") === "1";
  const cacheHeader = isFresh
    ? "no-store, no-cache, must-revalidate, max-age=0"
    : "public, s-maxage=90, stale-while-revalidate=600";

  try {
    await connectToDatabase();
    let settings = await SiteSettings.findOne().lean();
    if (!settings) {
      const created = await SiteSettings.create(DEFAULT_SETTINGS);
      settings = created.toObject();
    }
    return NextResponse.json(
      {
        ...settings,
        aboutUs: normalizeAboutUs(settings.aboutUs),
      },
      { headers: { "Cache-Control": cacheHeader } }
    );
  } catch {
    return NextResponse.json(DEFAULT_SETTINGS, {
      headers: { "Cache-Control": cacheHeader },
    });
  }
}

export async function PUT(req) {
  try {
    await connectToDatabase();
    const body = await req.json();
    let settings = await SiteSettings.findOne();

    if (settings) {
      settings = await SiteSettings.findByIdAndUpdate(settings._id, body, { new: true }).lean();
    } else {
      const created = await SiteSettings.create({ ...DEFAULT_SETTINGS, ...body });
      settings = created.toObject();
    }

    return NextResponse.json({
      ...settings,
      aboutUs: normalizeAboutUs(settings.aboutUs),
    });
  } catch (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
