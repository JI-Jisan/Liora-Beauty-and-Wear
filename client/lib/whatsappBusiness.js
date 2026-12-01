"use client";

export const RESELLER_WA_TEMPLATE_STORAGE_KEY = "liora_reseller_wa_default_template_v1";

export const DEFAULT_RESELLER_WA_TEMPLATE =
  "আসসালামু আলাইকুম {name}! 🌸\n" +
  "LIORA Beauty & Wear Reseller Support থেকে যোগাযোগ করছি।\n" +
  "আপনার স্টোর: {store}\n" +
  "কমিশন রেট: {rate} | বর্তমান ওয়ালেট ব্যালেন্স: ৳{wallet}\n" +
  "অর্ডার, প্রোডাক্ট বা পেমেন্ট সংক্রান্ত যেকোনো প্রয়োজনে আমাদের সাথে সরাসরি কথা বলতে পারেন। ধন্যবাদ! ✨";

export const DEFAULT_PENDING_RESELLER_WA_TEMPLATE =
  "আসসালামু আলাইকুম {name}! 🌸\n" +
  "LIORA Beauty & Wear-এ আপনার রিসেলার ({store}) আবেদনটি আমরা পেয়েছি।\n" +
  "আপনার অ্যাকাউন্টটি দ্রুত ভেরিফাই ও অনুমোদন করার জন্য অনুগ্রহ করে এই মেসেজে আপনার পেজ/বিস্তারিত তথ্য কনফার্ম করবেন। ধন্যবাদ! ✨";

export function formatBdWhatsAppNumber(phone) {
  const raw = String(phone || "").replace(/\D/g, "");
  if (!raw || raw.length < 10) return "";
  if (raw.startsWith("880")) return raw;
  if (raw.startsWith("0")) return "88" + raw;
  if (raw.startsWith("1") && raw.length === 10) return "880" + raw;
  return raw.startsWith("88") ? raw : "880" + raw;
}

export function getSavedResellerWaTemplate() {
  if (typeof window === "undefined") return DEFAULT_RESELLER_WA_TEMPLATE;
  try {
    const saved = localStorage.getItem(RESELLER_WA_TEMPLATE_STORAGE_KEY);
    return saved && saved.trim() ? saved : DEFAULT_RESELLER_WA_TEMPLATE;
  } catch {
    return DEFAULT_RESELLER_WA_TEMPLATE;
  }
}

export function saveResellerWaTemplate(template) {
  if (typeof window === "undefined") return;
  try {
    if (!template || !template.trim()) {
      localStorage.removeItem(RESELLER_WA_TEMPLATE_STORAGE_KEY);
    } else {
      localStorage.setItem(RESELLER_WA_TEMPLATE_STORAGE_KEY, template);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function buildResellerDefaultMessage(user = {}, customTemplate = null) {
  const isPending = user?.status === "pending";
  const hasSavedCustom =
    typeof window !== "undefined" &&
    Boolean(localStorage.getItem(RESELLER_WA_TEMPLATE_STORAGE_KEY)?.trim());

  let template = customTemplate;
  if (!template) {
    if (isPending && !hasSavedCustom) {
      template = DEFAULT_PENDING_RESELLER_WA_TEMPLATE;
    } else {
      template = getSavedResellerWaTemplate();
    }
  }

  const name = (user?.name || "").trim() || "রিসেলার বন্ধু";
  const store =
    (user?.resellerStoreName || user?.businessName || "").trim() ||
    "LIORA Reseller Partner";
  const wallet = Number(user?.walletBalance || 0).toLocaleString();
  const rate = user?.isWeeklyStar ? "10% Star Club" : "8% Standard";
  const phone = (user?.phone || user?.resellerStorePhone || "").trim();

  return template
    .replace(/\{name\}/gi, name)
    .replace(/\{store\}/gi, store)
    .replace(/\{wallet\}/gi, wallet)
    .replace(/\{rate\}/gi, rate)
    .replace(/\{phone\}/gi, phone);
}

export function buildWhatsAppBusinessHref(phone, message) {
  const clean = formatBdWhatsAppNumber(phone);
  if (!clean) return "#";

  const encoded = encodeURIComponent(message || "");
  const apiUrl = `https://api.whatsapp.com/send?phone=${clean}&text=${encoded}`;

  if (typeof navigator !== "undefined") {
    const ua = navigator.userAgent || "";
    if (/Android/i.test(ua)) {
      // Strictly target WhatsApp Business package (com.whatsapp.w4b) on Android
      return `intent://send?phone=${clean}&text=${encoded}#Intent;scheme=whatsapp;package=com.whatsapp.w4b;S.browser_fallback_url=${encodeURIComponent(
        apiUrl
      )};end`;
    }
    if (/iPhone|iPad|iPod/i.test(ua)) {
      return apiUrl;
    }
  }

  // On Desktop, open WhatsApp Web directly so it doesn't hijack into Personal WhatsApp Desktop app
  return `https://web.whatsapp.com/send?phone=${clean}&text=${encoded}`;
}

export function openWhatsAppBusiness(phone, message) {
  const clean = formatBdWhatsAppNumber(phone);
  if (!clean || typeof window === "undefined") return false;

  const targetUrl = buildWhatsAppBusinessHref(clean, message);
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";

  if (/Android/i.test(ua)) {
    // Navigate directly in current tab so Android Chrome launches WhatsApp Business cleanly without a blank popup tab
    window.location.href = targetUrl;
    return true;
  }

  window.open(targetUrl, "_blank", "noopener,noreferrer");
  return true;
}
