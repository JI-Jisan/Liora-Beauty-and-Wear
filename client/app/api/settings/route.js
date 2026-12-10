import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { SiteSettings } from "@/lib/models";

const DEFAULT_SETTINGS = {
  brandName: "LIORA Beauty & Wear",
  brandSubtitle: "Beauty. Style. You.",
  heroTitle: "Beauty That Inspires Confidence & Style That Speaks Elegance",
  heroText:
    "Shop 100% authentic cosmetics, luxury perfumes, skincare, and fashion wear in one place.",
  heroImage: "",
  offerText:
    "💖 LIORA আসল উৎসব লাইভ   🚚 ফ্রি ডেলিভারি: ঢাকায় ৳১৯৯৯ | সারাদেশে ৳২৯৯৯   ✨ ১০০% অথেনটিক স্কিনকেয়ার   🛡️ ক্যাশ অন ডেলিভারি",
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
};

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectToDatabase();
    let settings = await SiteSettings.findOne();
    if (!settings) {
      settings = await SiteSettings.create(DEFAULT_SETTINGS);
    }
    return NextResponse.json(settings, {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=900",
      },
    });
  } catch {
    return NextResponse.json(DEFAULT_SETTINGS, {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=900",
      },
    });
  }
}

export async function PUT(req) {
  try {
    await connectToDatabase();
    const body = await req.json();
    let settings = await SiteSettings.findOne();

    if (settings) {
      settings = await SiteSettings.findByIdAndUpdate(settings._id, body, { new: true });
    } else {
      settings = await SiteSettings.create({ ...DEFAULT_SETTINGS, ...body });
    }

    return NextResponse.json(settings);
  } catch (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
