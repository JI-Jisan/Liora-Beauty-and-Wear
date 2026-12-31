import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order } from "@/lib/models";
import { requireAdmin } from "@/lib/adminGuard";
import { BANGLADESH_DISTRICTS } from "@/lib/delivery";
import { THANAS_BY_DISTRICT } from "@/lib/bdLocations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

// Common English, historical, and Bengali aliases mapped to canonical BANGLADESH_DISTRICTS.id
const DISTRICT_ALIASES = {
  dhaka: "Dhaka",
  "ঢাকা": "Dhaka",
  gazipur: "Gazipur",
  "গাজীপুর": "Gazipur",
  narayanganj: "Narayanganj",
  narayangonj: "Narayanganj",
  "নারায়ণগঞ্জ": "Narayanganj",
  "নারায়ণগঞ্জ": "Narayanganj",
  tangail: "Tangail",
  "টাঙ্গাইল": "Tangail",
  kishoreganj: "Kishoreganj",
  kishorganj: "Kishoreganj",
  "কিশোরগঞ্জ": "Kishoreganj",
  manikganj: "Manikganj",
  manikgonj: "Manikganj",
  "মানিকগঞ্জ": "Manikganj",
  munshiganj: "Munshiganj",
  munshigonj: "Munshiganj",
  "মুন্সীগঞ্জ": "Munshiganj",
  "মুন্সিগঞ্জ": "Munshiganj",
  narsingdi: "Narsingdi",
  narshingdi: "Narsingdi",
  "নরসিংদী": "Narsingdi",
  faridpur: "Faridpur",
  "ফরিদপুর": "Faridpur",
  gopalganj: "Gopalganj",
  gopalgonj: "Gopalganj",
  "গোপালগঞ্জ": "Gopalganj",
  madaripur: "Madaripur",
  "মাদারীপুর": "Madaripur",
  rajbari: "Rajbari",
  "রাজবাড়ী": "Rajbari",
  "রাজবাড়ী": "Rajbari",
  shariatpur: "Shariatpur",
  "শরীয়তপুর": "Shariatpur",
  "শরীয়তপুর": "Shariatpur",
  chattogram: "Chattogram",
  chittagong: "Chattogram",
  ctg: "Chattogram",
  "চট্টগ্রাম": "Chattogram",
  coxsbazar: "CoxsBazar",
  "cox's bazar": "CoxsBazar",
  "coxs bazar": "CoxsBazar",
  "cox bazar": "CoxsBazar",
  "কক্সবাজার": "CoxsBazar",
  cumilla: "Cumilla",
  comilla: "Cumilla",
  "কুমিল্লা": "Cumilla",
  feni: "Feni",
  "ফেনী": "Feni",
  brahmanbaria: "Brahmanbaria",
  brahamanbaria: "Brahmanbaria",
  "b.baria": "Brahmanbaria",
  "ব্রাহ্মণবাড়িয়া": "Brahmanbaria",
  "ব্রাহ্মণবাড়িয়া": "Brahmanbaria",
  noakhali: "Noakhali",
  "নোয়াখালী": "Noakhali",
  "নোয়াখালী": "Noakhali",
  chandpur: "Chandpur",
  "চাঁদপুর": "Chandpur",
  lakshmipur: "Lakshmipur",
  laxmipur: "Lakshmipur",
  "লক্ষ্মীপুর": "Lakshmipur",
  rangamati: "Rangamati",
  "রাঙ্গামাটি": "Rangamati",
  "রাঙামাটি": "Rangamati",
  khagrachhari: "Khagrachhari",
  khagrachari: "Khagrachhari",
  "খাগড়াছড়ি": "Khagrachhari",
  "খাগড়াছড়ি": "Khagrachhari",
  bandarban: "Bandarban",
  "বান্দরবান": "Bandarban",
  rajshahi: "Rajshahi",
  "রাজশাহী": "Rajshahi",
  bogura: "Bogura",
  bogra: "Bogura",
  "বগুড়া": "Bogura",
  "বগুড়া": "Bogura",
  pabna: "Pabna",
  "পাবনা": "Pabna",
  sirajganj: "Sirajganj",
  sirajgonj: "Sirajganj",
  "সিরাজগঞ্জ": "Sirajganj",
  naogaon: "Naogaon",
  "নওগাঁ": "Naogaon",
  natore: "Natore",
  "নাটোর": "Natore",
  chapainawabganj: "Chapainawabganj",
  "chapai nawabganj": "Chapainawabganj",
  chapai: "Chapainawabganj",
  "চাঁপাইনবাবগঞ্জ": "Chapainawabganj",
  joypurhat: "Joypurhat",
  "জয়পুরহাট": "Joypurhat",
  "জয়পুরহাট": "Joypurhat",
  khulna: "Khulna",
  "খুলনা": "Khulna",
  jashore: "Jashore",
  jessore: "Jashore",
  "যশোর": "Jashore",
  kushtia: "Kushtia",
  kustia: "Kushtia",
  "কুষ্টিয়া": "Kushtia",
  "কুষ্টিয়া": "Kushtia",
  jhenaidah: "Jhenaidah",
  jhenidah: "Jhenaidah",
  "ঝিনাইদহ": "Jhenaidah",
  satkhira: "Satkhira",
  "সাতক্ষীরা": "Satkhira",
  bagerhat: "Bagerhat",
  "বাগেরহাট": "Bagerhat",
  chuadanga: "Chuadanga",
  "চুয়াডাঙ্গা": "Chuadanga",
  "চুয়াডাঙ্গা": "Chuadanga",
  meherpur: "Meherpur",
  "মেহেরপুর": "Meherpur",
  magura: "Magura",
  "মাগুরা": "Magura",
  narail: "Narail",
  "নড়াইল": "Narail",
  "নড়াইল": "Narail",
  barishal: "Barishal",
  barisal: "Barishal",
  "বরিশাল": "Barishal",
  patuakhali: "Patuakhali",
  "পটুয়াখালী": "Patuakhali",
  "পটুয়াখালী": "Patuakhali",
  bhola: "Bhola",
  "ভোলা": "Bhola",
  pirojpur: "Pirojpur",
  "পিরোজপুর": "Pirojpur",
  barguna: "Barguna",
  "বরগুনা": "Barguna",
  jhalokathi: "Jhalokathi",
  jhalokati: "Jhalokathi",
  jhalakathi: "Jhalokathi",
  "ঝালকাঠি": "Jhalokathi",
  "ঝালকাঠী": "Jhalokathi",
  sylhet: "Sylhet",
  "সিলেট": "Sylhet",
  moulvibazar: "Moulvibazar",
  maulvibazar: "Moulvibazar",
  "মৌলভীবাজার": "Moulvibazar",
  habiganj: "Habiganj",
  hobiganj: "Habiganj",
  habigonj: "Habiganj",
  "হবিগঞ্জ": "Habiganj",
  sunamganj: "Sunamganj",
  sunamgonj: "Sunamganj",
  "সুনামগঞ্জ": "Sunamganj",
  rangpur: "Rangpur",
  "রংপুর": "Rangpur",
  dinajpur: "Dinajpur",
  "দিনাজপুর": "Dinajpur",
  gaibandha: "Gaibandha",
  "গাইবান্ধা": "Gaibandha",
  kurigram: "Kurigram",
  "কুড়িগ্রাম": "Kurigram",
  "কুড়িগ্রাম": "Kurigram",
  lalmonirhat: "Lalmonirhat",
  "লালমনিরহাট": "Lalmonirhat",
  nilphamari: "Nilphamari",
  "নীলফামারী": "Nilphamari",
  panchagarh: "Panchagarh",
  panchagar: "Panchagarh",
  "পঞ্চগড়": "Panchagarh",
  "পঞ্চগড়": "Panchagarh",
  thakurgaon: "Thakurgaon",
  "ঠাকুরগাঁও": "Thakurgaon",
  mymensingh: "Mymensingh",
  "ময়মনসিংহ": "Mymensingh",
  "ময়মনসিংহ": "Mymensingh",
  jamalpur: "Jamalpur",
  "জামালপুর": "Jamalpur",
  netrokona: "Netrokona",
  netrakona: "Netrokona",
  "নেত্রকোণা": "Netrokona",
  "নেত্রকোনা": "Netrokona",
  sherpur: "Sherpur",
  "শেরপুর": "Sherpur",
};

// Build reverse index for unique thana -> canonical district ID (outside Dhaka)
const THANA_TO_DISTRICT = (() => {
  const counts = {};
  const map = {};
  const fixDistrictKey = (k) => DISTRICT_ALIASES[k.toLowerCase()] || k;
  for (const [rawDist, thanas] of Object.entries(THANAS_BY_DISTRICT || {})) {
    const canon = fixDistrictKey(rawDist);
    for (const t of thanas || []) {
      const key = String(t).toLowerCase().replace(/\s+sadar$/, "").trim();
      if (!key || key.length < 4) continue;
      if (!counts[key]) counts[key] = new Set();
      counts[key].add(canon);
      map[key] = canon;
    }
  }
  const unique = {};
  for (const [k, set] of Object.entries(counts)) {
    if (set.size === 1) unique[k] = map[k];
  }
  return unique;
})();

const SORTED_ALIAS_KEYS = Object.keys(DISTRICT_ALIASES).sort((a, b) => b.length - a.length);

function matchDistrictInText(text, includeDhaka = true) {
  if (!text) return null;
  const normalized = String(text).toLowerCase();
  for (const alias of SORTED_ALIAS_KEYS) {
    const target = DISTRICT_ALIASES[alias];
    if (!includeDhaka && target === "Dhaka") continue;
    // Word boundary check for ASCII aliases, substring for Bangla
    const isAscii = /^[a-z0-9\s.'-]+$/.test(alias);
    if (isAscii) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, "i").test(normalized)) {
        return target;
      }
    } else if (normalized.includes(alias)) {
      return target;
    }
  }
  return null;
}

function resolveOrderDistrict(order) {
  const rawDistrict = String(order.district || "").trim();
  const explicitMatch = matchDistrictInText(rawDistrict, true);

  // If explicitly set to any non-Dhaka district, trust it immediately
  if (explicitMatch && explicitMatch !== "Dhaka") {
    return explicitMatch;
  }

  const thanaText = String(order.thana || "").trim();
  const addressText = String(order.address || "").trim();

  // Check if address or thana clearly specifies an outside-Dhaka district
  // (Crucial for 1-line Reseller / quick orders where default district remained "Dhaka")
  const combinedOutsideHint = `${thanaText} ${addressText}`;
  const outsideFromAlias = matchDistrictInText(combinedOutsideHint, false);
  if (outsideFromAlias) {
    // Guard against inside-Dhaka locations like "Cumilla/Sylhet" ONLY if address explicitly states Dhaka at the end
    const isExplicitlyInsideDhaka =
      String(order.deliveryZone || "").toLowerCase() === "inside_dhaka" &&
      /\b(dhaka|savar|uttara|mirpur|dhanmondi|gulshan|banani|mohammadpur|bashundhara|motijheel|jatrabari|keraniganj|ঢাকা)\b/i.test(addressText);
    if (!isExplicitlyInsideDhaka) {
      return outsideFromAlias;
    }
  }

  if (
    String(order.deliveryZone || "").toLowerCase() === "outside_dhaka" ||
    Number(order.deliveryCharge || 0) >= 120
  ) {
    // Try matching unique outside-Dhaka thana names inside the address
    const cleanedTokens = combinedOutsideHint
      .toLowerCase()
      .split(/[,/|\-\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const part of cleanedTokens) {
      if (THANA_TO_DISTRICT[part] && THANA_TO_DISTRICT[part] !== "Dhaka") {
        return THANA_TO_DISTRICT[part];
      }
    }
  }

  return explicitMatch || "Dhaka";
}

export async function GET(req) {
  try {
    const admin = requireAdmin(req);
    if (!admin) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const range = searchParams.get("range") || "all";

    const query = {
      isDeleted: { $ne: true },
      status: { $nin: ["Cancelled", "cancelled"] },
    };

    if (range === "30d" || range === "90d" || range === "month") {
      const now = new Date();
      let since;
      if (range === "30d") {
        since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      } else if (range === "90d") {
        since = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      } else {
        since = new Date(now.getFullYear(), now.getMonth(), 1);
      }
      query.createdAt = { $gte: since };
    }

    const orders = await Order.find(query)
      .select("orderNumber district thana address deliveryZone deliveryCharge status total subtotal orderType createdAt")
      .sort({ createdAt: -1 })
      .lean();

    const statsMap = {};
    for (const d of BANGLADESH_DISTRICTS) {
      statsMap[d.id] = {
        id: d.id,
        nameEn: d.nameEn,
        nameBn: d.nameBn,
        isInsideDhaka: Boolean(d.isInsideDhaka),
        deliveredCount: 0,
        deliveredSales: 0,
        totalOrders: 0,
        totalSales: 0,
        resellerOrders: 0,
        retailOrders: 0,
        wholesaleOrders: 0,
        lastOrderAt: null,
      };
    }

    let totalDeliveredOrders = 0;
    let totalDeliveredSales = 0;
    let totalActiveOrders = 0;
    let totalActiveSales = 0;

    for (const ord of orders) {
      const distId = resolveOrderDistrict(ord);
      const bucket = statsMap[distId] || statsMap.Dhaka;
      const amount = Number(ord.total ?? ord.subtotal ?? 0);
      const statusLower = String(ord.status || "").toLowerCase();
      const isDelivered = statusLower === "delivered" || statusLower === "completed";

      bucket.totalOrders += 1;
      bucket.totalSales += amount;
      totalActiveOrders += 1;
      totalActiveSales += amount;

      if (ord.orderType === "reseller") bucket.resellerOrders += 1;
      else if (ord.orderType === "wholesale") bucket.wholesaleOrders += 1;
      else bucket.retailOrders += 1;

      if (!bucket.lastOrderAt && ord.createdAt) {
        bucket.lastOrderAt = ord.createdAt;
      }

      if (isDelivered) {
        bucket.deliveredCount += 1;
        bucket.deliveredSales += amount;
        totalDeliveredOrders += 1;
        totalDeliveredSales += amount;
      }
    }

    const districts = Object.values(statsMap);
    const maxDeliveredCount = districts.reduce((m, d) => Math.max(m, d.deliveredCount), 0);
    const maxAllCount = districts.reduce((m, d) => Math.max(m, d.totalOrders), 0);
    const coveredDeliveredDistricts = districts.filter((d) => d.deliveredCount > 0).length;
    const coveredAllDistricts = districts.filter((d) => d.totalOrders > 0).length;

    return NextResponse.json(
      {
        range,
        districts,
        summary: {
          totalDistricts: BANGLADESH_DISTRICTS.length,
          totalDeliveredOrders,
          totalDeliveredSales,
          totalActiveOrders,
          totalActiveSales,
          coveredDeliveredDistricts,
          coveredAllDistricts,
          maxDeliveredCount,
          maxAllCount,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (error) {
    return NextResponse.json({ message: error.message || "Failed to load delivery map" }, { status: 500 });
  }
}
