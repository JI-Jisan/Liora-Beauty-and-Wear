import { connectToDatabase } from "@/lib/db";
import { SiteSettings } from "@/lib/models";
import { normalizeBdPhone } from "@/lib/validate";

export const PATHAO_BASE_URL = (
  process.env.PATHAO_BASE_URL || "https://api-hermes.pathao.com"
).replace(/\/$/, "");

// Pathao Production Credentials (Env -> SiteSettings -> Store Defaults)
const DEFAULT_PATHAO = {
  clientId: "openAN4d7A",
  clientSecret: "W1d96Z0yZAGndNi781RaLl2mh3sO46qn702o4Fxr",
  username: "jahidulislam01910889@gmail.com",
  password: "Jisan889886@",
  storeId: 516414,
};

// Official Pathao 64 District City IDs (verified live from /aladdin/api/v1/city-list)
const PATHAO_CITY_BY_KEY = {
  dhaka: 1, "ঢাকা": 1,
  chittagong: 2, chattogram: 2, "চট্টগ্রাম": 2,
  sylhet: 3, "সিলেট": 3,
  rajshahi: 4, "রাজশাহী": 4,
  cumilla: 5, comilla: 5, "কুমিল্লা": 5,
  feni: 6, "ফেনী": 6,
  noakhali: 7, "নোয়াখালী": 7, "নোয়াখালী": 7,
  chandpur: 8, "চাঁদপুর": 8,
  bogra: 9, bogura: 9, "বগুড়া": 9, "বগুড়া": 9,
  sirajganj: 10, sirajgonj: 10, "সিরাজগঞ্জ": 10,
  "cox's bazar": 11, coxsbazar: 11, "coxs bazar": 11, "কক্সবাজার": 11,
  moulvibazar: 12, maulvibazar: 12, "মৌলভীবাজার": 12,
  tangail: 13, "টাঙ্গাইল": 13,
  natore: 14, "নাটোর": 14,
  chapainawabganj: 15, "chapai nawabganj": 15, nawabganj: 15, "চাঁপাইনবাবগঞ্জ": 15,
  manikganj: 16, "মানিকগঞ্জ": 16,
  barisal: 17, barishal: 17, "বরিশাল": 17,
  faridpur: 18, "ফরিদপুর": 18,
  jashore: 19, jessore: 19, "যশোর": 19,
  khulna: 20, "খুলনা": 20,
  narayanganj: 21, narayangonj: 21, "নারায়ণগঞ্জ": 21, "নারায়ণগঞ্জ": 21,
  gazipur: 22, "গাজীপুর": 22,
  munsiganj: 23, munshiganj: 23, "মুন্সিগঞ্জ": 23, "মুন্সীগঞ্জ": 23,
  pabna: 24, "পাবনা": 24,
  rangpur: 25, "রংপুর": 25,
  mymensingh: 26, "ময়মনসিংহ": 26, "ময়মনসিংহ": 26,
  jhalokathi: 27, jhalakathi: 27, "ঝালকাঠি": 27,
  kushtia: 28, "কুষ্টিয়া": 28, "কুষ্টিয়া": 28,
  patuakhali: 29, "পটুয়াখালী": 29, "পটুয়াখালী": 29,
  habiganj: 30, "হবিগঞ্জ": 30,
  pirojpur: 31, "পিরোজপুর": 31,
  "b. baria": 32, brahmanbaria: 32, "b baria": 32, "ব্রাহ্মণবাড়িয়া": 32, "ব্রাহ্মণবাড়িয়া": 32,
  sherpur: 33, "শেরপুর": 33,
  barguna: 34, "বরগুনা": 34,
  dinajpur: 35, "দিনাজপুর": 35,
  thakurgaon: 36, "ঠাকুরগাঁও": 36,
  panchagarh: 37, "পঞ্চগড়": 37, "পঞ্চগড়": 37,
  gaibandha: 38, "গাইবান্ধা": 38,
  nilphamari: 39, "নীলফামারী": 39,
  lakshmipur: 40, laxmipur: 40, "লক্ষ্মীপুর": 40,
  jamalpur: 41, "জামালপুর": 41,
  kishoreganj: 42, kishoregonj: 42, "কিশোরগঞ্জ": 42,
  madaripur: 43, "মাদারীপুর": 43,
  netrakona: 44, netrokona: 44, "নেত্রকোনা": 44,
  sunamganj: 45, "সুনামগঞ্জ": 45,
  naogaon: 46, "নওগাঁ": 46,
  narshingdi: 47, narsingdi: 47, "নরসিংদী": 47,
  joypurhat: 48, "জয়পুরহাট": 48, "জয়পুরহাট": 48,
  jhenidah: 49, jhenaidah: 49, "ঝিনাইদহ": 49,
  meherpur: 50, "মেহেরপুর": 50,
  satkhira: 51, "সাতক্ষীরা": 51,
  bagerhat: 52, "বাগেরহাট": 52,
  bhola: 53, "ভোলা": 53,
  narail: 54, "নড়াইল": 54, "নড়াইল": 54,
  kurigram: 55, "কুড়িগ্রাম": 55, "কুড়িগ্রাম": 55,
  gopalgonj: 56, gopalganj: 56, "গোপালগঞ্জ": 56,
  lalmonirhat: 57, "লালমনিরহাট": 57,
  rajbari: 58, "রাজবাড়ী": 58, "রাজবাড়ী": 58,
  rangamati: 59, "রাঙ্গামাটি": 59,
  magura: 60, "মাগুরা": 60,
  chuadanga: 61, "চুয়াডাঙ্গা": 61, "চুয়াডাঙ্গা": 61,
  bandarban: 62, "বান্দরবান": 62,
  khagrachari: 63, khagrachhari: 63, "খাগড়াছড়ি": 63, "খাগড়াছড়ি": 63,
  shariatpur: 64, "শরীয়তপুর": 64, "শরীয়তপুর": 64,
};

// In-memory serverless caches (persist across warm invocations on Vercel)
let tokenCache = {
  accessToken: null,
  refreshToken: null,
  expiresAt: 0,
};
let citiesCache = { list: null, fetchedAt: 0 };
const zonesCache = new Map(); // cityId -> { list, fetchedAt }

export async function getPathaoCredentials() {
  if (
    process.env.PATHAO_CLIENT_ID &&
    process.env.PATHAO_CLIENT_SECRET &&
    process.env.PATHAO_USERNAME &&
    process.env.PATHAO_PASSWORD
  ) {
    return {
      clientId: process.env.PATHAO_CLIENT_ID.trim(),
      clientSecret: process.env.PATHAO_CLIENT_SECRET.trim(),
      username: process.env.PATHAO_USERNAME.trim(),
      password: process.env.PATHAO_PASSWORD.trim(),
      storeId: Number(process.env.PATHAO_STORE_ID || DEFAULT_PATHAO.storeId),
    };
  }

  try {
    await connectToDatabase();
    const settings = await SiteSettings.findOne().lean();
    return {
      clientId: (settings?.pathaoClientId || DEFAULT_PATHAO.clientId).trim(),
      clientSecret: (settings?.pathaoClientSecret || DEFAULT_PATHAO.clientSecret).trim(),
      username: (settings?.pathaoUsername || DEFAULT_PATHAO.username).trim(),
      password: (settings?.pathaoPassword || DEFAULT_PATHAO.password).trim(),
      storeId: Number(settings?.pathaoStoreId || DEFAULT_PATHAO.storeId),
    };
  } catch {
    return { ...DEFAULT_PATHAO };
  }
}

export async function getPathaoAccessToken(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && tokenCache.accessToken && now < tokenCache.expiresAt - 60000) {
    return tokenCache.accessToken;
  }

  const creds = await getPathaoCredentials();

  // Try refresh_token first if available
  if (!forceRefresh && tokenCache.refreshToken) {
    try {
      const rRes = await fetch(`${PATHAO_BASE_URL}/aladdin/api/v1/issue-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          client_id: creds.clientId,
          client_secret: creds.clientSecret,
          grant_type: "refresh_token",
          refresh_token: tokenCache.refreshToken,
        }),
      });
      const rData = await rRes.json().catch(() => ({}));
      if (rRes.ok && rData.access_token) {
        tokenCache = {
          accessToken: rData.access_token,
          refreshToken: rData.refresh_token || tokenCache.refreshToken,
          expiresAt: Date.now() + (Number(rData.expires_in) || 3600) * 1000,
        };
        return tokenCache.accessToken;
      }
    } catch {
      // Fallback to password grant below
    }
  }

  const res = await fetch(`${PATHAO_BASE_URL}/aladdin/api/v1/issue-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      grant_type: "password",
      username: creds.username,
      password: creds.password,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`Pathao টোকেন পাওয়া যায়নি: ${data.message || res.statusText}`);
  }

  tokenCache = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || null,
    expiresAt: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  };

  return tokenCache.accessToken;
}

async function pathaoFetch(endpoint, options = {}, retried = false) {
  const token = await getPathaoAccessToken(retried);
  const res = await fetch(`${PATHAO_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });

  // Re-issue token once if Pathao returns 401
  if (res.status === 401 && !retried) {
    return pathaoFetch(endpoint, options, true);
  }

  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

export async function getPathaoStores() {
  const { ok, data } = await pathaoFetch("/aladdin/api/v1/stores");
  if (!ok) return [];
  return data?.data?.data || [];
}

export async function getPathaoCities() {
  if (citiesCache.list && Date.now() - citiesCache.fetchedAt < 24 * 60 * 60 * 1000) {
    return citiesCache.list;
  }
  const { ok, data } = await pathaoFetch("/aladdin/api/v1/city-list");
  if (ok && Array.isArray(data?.data?.data)) {
    citiesCache = { list: data.data.data, fetchedAt: Date.now() };
    return citiesCache.list;
  }
  return [];
}

export async function getPathaoZones(cityId) {
  if (!cityId) return [];
  const cached = zonesCache.get(Number(cityId));
  if (cached && Date.now() - cached.fetchedAt < 24 * 60 * 60 * 1000) {
    return cached.list;
  }
  const { ok, data } = await pathaoFetch(`/aladdin/api/v1/cities/${cityId}/zone-list`);
  if (ok && Array.isArray(data?.data?.data)) {
    zonesCache.set(Number(cityId), { list: data.data.data, fetchedAt: Date.now() });
    return data.data.data;
  }
  return [];
}

export function matchCityIdFromDistrict(district = "", address = "") {
  const d = String(district || "").trim().toLowerCase();
  if (d && PATHAO_CITY_BY_KEY[d]) {
    return PATHAO_CITY_BY_KEY[d];
  }

  const combined = `${d} ${String(address || "").toLowerCase()}`;
  for (const [key, id] of Object.entries(PATHAO_CITY_BY_KEY)) {
    if (key.length >= 3 && combined.includes(key)) {
      return id;
    }
  }
  return 1; // Safe default: Dhaka
}

export async function resolvePathaoLocation(district = "", thana = "", address = "", explicitCityId = null, explicitZoneId = null) {
  let cityId = Number(explicitCityId) || matchCityIdFromDistrict(district, address);
  let zoneId = Number(explicitZoneId) || null;

  if (!zoneId) {
    const zones = await getPathaoZones(cityId);
    if (zones.length > 0) {
      const searchStr = `${thana || ""} ${address || ""}`.toLowerCase();
      const tLower = String(thana || "").trim().toLowerCase();

      // Exact/partial thana match first
      let matched = null;
      if (tLower) {
        matched =
          zones.find((z) => z.zone_name.toLowerCase() === tLower) ||
          zones.find((z) => z.zone_name.toLowerCase().includes(tLower)) ||
          zones.find((z) => tLower.includes(z.zone_name.toLowerCase()));
      }
      // Address word match fallback
      if (!matched && searchStr) {
        matched = zones.find((z) => {
          const zn = z.zone_name.trim().toLowerCase();
          return zn.length >= 4 && searchStr.includes(zn);
        });
      }
      zoneId = (matched || zones[0]).zone_id;
    }
  }

  return { cityId, zoneId };
}

function buildPathaoOrderPayload(orderInput, creds, cityId = null, zoneId = null) {
  const cleanPhone = normalizeBdPhone(orderInput.recipient_phone || orderInput.phone);
  if (!cleanPhone || cleanPhone.length !== 11) {
    throw new Error(
      `গ্রাহকের ১১ ডিজিটের সঠিক মোবাইল নম্বর দিন (বর্তমান: "${orderInput.recipient_phone || orderInput.phone}")`
    );
  }

  const rawName = String(orderInput.recipient_name || orderInput.customerName || "Customer").trim();
  const recipientName = rawName.length >= 3 ? rawName.slice(0, 95) : `${rawName} Customer`.slice(0, 95);

  let fullAddr = String(orderInput.recipient_address || "").trim();
  if (!fullAddr) {
    fullAddr = [orderInput.address, orderInput.thana, orderInput.district]
      .map((s) => String(s || "").trim())
      .filter(Boolean)
      .join(", ");
  }
  if (fullAddr.length < 10) {
    fullAddr = `${fullAddr}, ${orderInput.district || "Dhaka"}, Bangladesh`;
  }

  const qty = Math.max(
    1,
    Number(orderInput.item_quantity) ||
      (Array.isArray(orderInput.items)
        ? orderInput.items.reduce((s, it) => s + (Number(it.quantity) || 1), 0)
        : 1)
  );

  const cod = Math.max(0, Math.round(Number(orderInput.amount_to_collect ?? orderInput.codAmount ?? 0)));

  const itemDesc =
    orderInput.item_description ||
    (Array.isArray(orderInput.items)
      ? orderInput.items.map((i) => `${i.productName || i.name} x${i.quantity || 1}`).join(", ")
      : "Cosmetics & Skincare");

  const payload = {
    store_id: Number(orderInput.store_id || creds.storeId),
    merchant_order_id: String(orderInput.merchant_order_id || orderInput.invoice || "").slice(0, 50),
    recipient_name: recipientName,
    recipient_phone: cleanPhone,
    recipient_address: fullAddr.slice(0, 220),
    delivery_type: Number(orderInput.delivery_type || 48), // 48 = Normal Delivery
    item_type: Number(orderInput.item_type || 2), // 2 = Parcel
    special_instruction: String(
      orderInput.special_instruction || orderInput.note || "LIORA Beauty & Wear - Call before delivery"
    ).slice(0, 200),
    item_quantity: qty,
    item_weight: Number(orderInput.item_weight || 0.5),
    amount_to_collect: cod,
    item_description: String(itemDesc).slice(0, 200),
  };

  if (cityId) payload.recipient_city = Number(cityId);
  if (zoneId) payload.recipient_zone = Number(zoneId);

  return payload;
}

/**
 * 1) SINGLE ORDER DISPATCH -> POST /aladdin/api/v1/orders
 */
export async function createPathaoSingleOrder(orderInput) {
  const creds = await getPathaoCredentials();
  const explicitCity = orderInput.cityId ? Number(orderInput.cityId) : null;
  const explicitZone = orderInput.zoneId ? Number(orderInput.zoneId) : null;

  let payload = buildPathaoOrderPayload(orderInput, creds, explicitCity, explicitZone);
  let { ok, status, data } = await pathaoFetch("/aladdin/api/v1/orders", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  // Fallback: if Pathao asks for explicit recipient_city/zone, auto-resolve & retry once
  if (!ok && status === 422 && (data?.errors?.recipient_city || data?.errors?.recipient_zone)) {
    const { cityId, zoneId } = await resolvePathaoLocation(
      orderInput.district,
      orderInput.thana,
      orderInput.recipient_address || orderInput.address,
      explicitCity,
      explicitZone
    );
    payload = buildPathaoOrderPayload(orderInput, creds, cityId, zoneId);
    ({ ok, status, data } = await pathaoFetch("/aladdin/api/v1/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }));
  }

  if (ok && (data?.code === 200 || data?.data?.consignment_id)) {
    const cid = String(data?.data?.consignment_id || "");
    return {
      success: true,
      mode: "single",
      consignmentId: cid,
      trackingCode: cid,
      merchantOrderId: data?.data?.merchant_order_id || payload.merchant_order_id,
      status: data?.data?.order_status || "Pending",
      deliveryFee: Number(data?.data?.delivery_fee || 0),
      message: data?.message || "Pathao-তে সিঙ্গেল অর্ডার সফলভাবে বুক হয়েছে!",
      raw: data,
    };
  }

  const errList = data?.errors
    ? Object.values(data.errors).flat().join(" | ")
    : "";
  throw new Error(
    `Pathao সিঙ্গেল বুকিং ব্যর্থ (${status}): ${errList || data?.message || "Unknown error"}`
  );
}

/**
 * 2) BULK ORDER DISPATCH -> POST /aladdin/api/v1/orders/bulk
 */
export async function createPathaoBulkOrders(ordersList = []) {
  if (!Array.isArray(ordersList) || ordersList.length === 0) {
    throw new Error("বাল্ক পাঠানোর জন্য কমপক্ষে ২টি অর্ডার নির্বাচন করুন।");
  }

  const creds = await getPathaoCredentials();

  let preparedPayloads = ordersList.map((ord) =>
    buildPathaoOrderPayload(
      ord,
      creds,
      ord.cityId ? Number(ord.cityId) : null,
      ord.zoneId ? Number(ord.zoneId) : null
    )
  );

  let { ok, status, data } = await pathaoFetch("/aladdin/api/v1/orders/bulk", {
    method: "POST",
    body: JSON.stringify({ orders: preparedPayloads }),
  });

  // Fallback if Pathao asks for recipient_city/zone inside bulk batch
  const errStr = JSON.stringify(data?.errors || "");
  if (!ok && status === 422 && (errStr.includes("recipient_city") || errStr.includes("recipient_zone"))) {
    preparedPayloads = await Promise.all(
      ordersList.map(async (ord) => {
        const { cityId, zoneId } = await resolvePathaoLocation(
          ord.district,
          ord.thana,
          ord.recipient_address || ord.address,
          ord.cityId,
          ord.zoneId
        );
        return buildPathaoOrderPayload(ord, creds, cityId, zoneId);
      })
    );
    ({ ok, status, data } = await pathaoFetch("/aladdin/api/v1/orders/bulk", {
      method: "POST",
      body: JSON.stringify({ orders: preparedPayloads }),
    }));
  }

  if (ok || status === 202 || data?.code === 202 || data?.code === 200) {
    return {
      success: true,
      mode: "bulk",
      queuedCount: preparedPayloads.length,
      message:
        data?.message ||
        `${preparedPayloads.length}টি অর্ডার একসাথে Pathao Bulk Order-এ পাঠানো হয়েছে!`,
      raw: data,
    };
  }

  const errList = data?.errors
    ? Object.values(data.errors).flat().join(" | ")
    : "";
  throw new Error(
    `Pathao বাল্ক বুকিং ব্যর্থ (${status}): ${errList || data?.message || "Bulk request rejected"}`
  );
}

/**
 * 3) LIVE TRACKING / SHORT INFO -> GET /aladdin/api/v1/orders/{consignment_id}/info
 */
export async function getPathaoOrderInfo(consignmentId) {
  if (!consignmentId) return null;
  const { ok, data } = await pathaoFetch(
    `/aladdin/api/v1/orders/${encodeURIComponent(String(consignmentId).trim())}/info`
  );
  if (ok && data?.data) {
    const d = data.data;
    const deliveryFee = Number(d.delivery_fee ?? d.price ?? d.shipping_fee ?? 0) || 0;
    const codFee = Number(d.cod_fee ?? d.cash_on_delivery_fee ?? 0) || 0;
    const totalFee = Number(d.total_fee ?? 0) || (deliveryFee > 0 ? Number((deliveryFee + codFee).toFixed(2)) : 0);
    return {
      success: true,
      consignmentId: d.consignment_id || consignmentId,
      orderStatus: d.order_status || d.order_status_slug || "",
      orderStatusSlug: d.order_status_slug || "",
      deliveryFee,
      codFee,
      totalFee,
      itemWeight: Number(d.item_weight || 0) || null,
      collectedAmount: Number(d.collected_amount || 0) || 0,
      updatedAt: d.updated_at || null,
      raw: d,
    };
  }
  return {
    success: false,
    message: data?.message || "Pathao অর্ডার তথ্য পাওয়া যায়নি",
  };
}

/**
 * 4) PRICE PLAN CALCULATOR -> POST /aladdin/api/v1/merchant/price-plan
 */
export async function getPathaoPricePlan({
  district,
  thana,
  address,
  cityId = null,
  zoneId = null,
  itemWeight = 0.5,
  deliveryType = 48,
} = {}) {
  try {
    const creds = await getPathaoCredentials();
    const loc = await resolvePathaoLocation(district, thana, address, cityId, zoneId);
    if (!loc.cityId || !loc.zoneId) return null;

    const { ok, data } = await pathaoFetch("/aladdin/api/v1/merchant/price-plan", {
      method: "POST",
      body: JSON.stringify({
        store_id: Number(creds.storeId),
        item_type: 2,
        delivery_type: Number(deliveryType || 48),
        item_weight: Number(itemWeight || 0.5),
        recipient_city: Number(loc.cityId),
        recipient_zone: Number(loc.zoneId),
      }),
    });

    if (ok && data?.data) {
      return {
        price: Number(data.data.price ?? data.data.final_price ?? 0) || 0,
        codEnabled: Boolean(data.data.cod_enabled ?? true),
        codPercentage: Number(data.data.cod_percentage ?? 0.01) * (Number(data.data.cod_percentage) > 1 ? 1 : 100) || 1,
        cityId: loc.cityId,
        zoneId: loc.zoneId,
      };
    }
  } catch {
    // Price plan estimate is best-effort
  }
  return null;
}
