import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Product } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const DEFAULT_GREETING =
  "হ্যালো! আমি লিওরা বিউটি অ্যান্ড ওয়্যার থেকে অর্পিতা বলছি। আপনার স্কিনকেয়ার বা মেকআপের জন্য কী খুঁজছেন বলুন?";

// ── Convert Bangla digits to English digits for numeric parsing ──
function bnToEnDigits(str = "") {
  const map = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };
  return String(str).replace(/[০-৯]/g, (d) => map[d] || d);
}

// ── Convert English digits to Bangla digits for natural Bangla TTS pronunciation ──
function enToBnDigits(str = "") {
  const map = { "0": "০", "1": "১", "2": "২", "3": "৩", "4": "৪", "5": "৫", "6": "৬", "7": "৭", "8": "৮", "9": "৯" };
  return String(str).replace(/[0-9]/g, (d) => map[d] || d);
}

// ── Clean text so Bangla Female TTS reads prices, brands & punctuation like a real girl ──
function cleanTextForBanglaTts(raw = "") {
  let t = String(raw || "")
    .replace(/[*#_`~>\[\]]+/g, " ")
    .replace(/\bLIORA\b/gi, "লিওরা")
    .replace(/\bCOD\b/gi, "ক্যাশ অন ডেলিভারি")
    .replace(/\bSPF\s*(\d+)/gi, (_, n) => `এস পি এফ ${enToBnDigits(n)}`)
    .replace(/৳\s*([0-9০-৯,]+)/g, (_, num) => `${enToBnDigits(num.replace(/,/g, ""))} টাকা`)
    .replace(/([0-9০-৯,]+)\s*(Tk|TK|tk|BDT)/g, (_, num) => `${enToBnDigits(num.replace(/,/g, ""))} টাকা`)
    .replace(/(\d+)\s*%/g, (_, num) => `${enToBnDigits(num)} শতাংশ`)
    .replace(/\s+/g, " ")
    .trim();

  // Replace remaining plain ASCII numbers with Bangla digits so TTS speaks Bangla numbers
  t = enToBnDigits(t);
  return t;
}

// ── Split spoken Bangla text into <=165-char chunks along natural pauses ──
function splitTtsChunks(text, maxLen = 165) {
  const cleaned = cleanTextForBanglaTts(text);
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const sentences = cleaned.split(/(?<=[।!?.;,])\s+/);
  const chunks = [];
  let current = "";

  for (const s of sentences) {
    if (!s) continue;
    if ((current + " " + s).trim().length <= maxLen) {
      current = (current + " " + s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        const words = s.split(/\s+/);
        let wordBuf = "";
        for (const w of words) {
          if ((wordBuf + " " + w).trim().length <= maxLen) {
            wordBuf = (wordBuf + " " + w).trim();
          } else {
            if (wordBuf) chunks.push(wordBuf);
            wordBuf = w.slice(0, maxLen);
          }
        }
        current = wordBuf;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks.slice(0, 5);
}

// ── Fast Bangla Female MP3 synthesis (parallel chunk fetch ~200ms) ──
async function synthesizeBanglaMp3Buffer(text) {
  const chunks = splitTtsChunks(text, 165);
  if (chunks.length === 0) return null;

  try {
    const buffers = await Promise.all(
      chunks.map(async (chunk) => {
        const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob&tl=bn&q=${encodeURIComponent(
          chunk
        )}`;
        const res = await fetch(url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          },
          signal: AbortSignal.timeout(3800),
        });
        if (!res.ok) throw new Error(`TTS HTTP ${res.status}`);
        const arr = await res.arrayBuffer();
        return Buffer.from(arr);
      })
    );
    return Buffer.concat(buffers);
  } catch (err) {
    console.warn("Orpita TTS synthesis warning:", err.message);
    return null;
  }
}

// ── Bangla Phonetic & Beauty Concern Dictionary -> Catalog Search Terms ──
const PHONETIC_KEYWORD_RULES = [
  // Popular Brands spoken in Bangla or English
  { pattern: /সেরাভি|সেরা ভি|cerave/i, terms: ["CeraVe"] },
  { pattern: /কসরক্স|কসরেক্স|কস আর এক্স|cosrx/i, terms: ["COSRX"] },
  { pattern: /স্নেইল|মিউসিন|snail|mucin/i, terms: ["Snail", "COSRX"] },
  { pattern: /জোসন|জোসেওন|joseon/i, terms: ["Joseon"] },
  { pattern: /আনুয়া|আনুয়া|anua/i, terms: ["Anua"] },
  { pattern: /সেন্টেলা|স্কিন\s*১০০৪|skin\s*1004|centella/i, terms: ["Centella", "SKIN1004"] },
  { pattern: /সিম্পল|simple/i, terms: ["Simple"] },
  { pattern: /ভ্যাসলিন|ভ্যাসেলিন|গ্লুটা|vaseline|gluta/i, terms: ["Vaseline"] },
  { pattern: /ল্যানিজ|লেনিজ|laneige/i, terms: ["Laneige"] },
  { pattern: /ডট অ্যান্ড কি|ডট এন্ড কি|dot\s*&\s*key|dot and key/i, terms: ["Dot & Key", "Dot"] },
  { pattern: /সুইস বিউটি|swiss beauty/i, terms: ["Swiss Beauty"] },
  { pattern: /শেগ্লাম|শিগ্লাম|sheglam/i, terms: ["Sheglam"] },
  { pattern: /বিউটি গ্লেজড|বিউটি গ্লেজ|beauty glazed/i, terms: ["Beauty Glazed"] },
  { pattern: /মার্স|\bmars\b/i, terms: ["MARS"] },
  { pattern: /ট্রেসেমি|tresemme/i, terms: ["Tresemme"] },
  { pattern: /ডাভ|\bdove\b/i, terms: ["Dove"] },
  { pattern: /লরিয়াল|লরিয়েল|loreal|l'oreal/i, terms: ["Loreal", "L'Oreal"] },
  { pattern: /মেবিলিন|মেবেলিন|maybelline/i, terms: ["Maybelline"] },
  { pattern: /গার্নিয়ার|গার্নিয়ার|মাইসেলার|garnier|micellar/i, terms: ["Garnier", "Micellar"] },
  { pattern: /নিউট্রোজেনা|neutrogena/i, terms: ["Neutrogena"] },
  { pattern: /সেটাফিল|cetaphil/i, terms: ["Cetaphil"] },
  { pattern: /পন্ডস|ponds|pond's/i, terms: ["Pond"] },
  { pattern: /নিভিয়া|নিভিয়া|nivea/i, terms: ["Nivea"] },
  { pattern: /বায়োঅ্যাকোয়া|বায়োএকুয়া|bioaqua/i, terms: ["Bioaqua"] },
  { pattern: /মেডিকিউব|medicube/i, terms: ["Medicube"] },
  { pattern: /অ্যাক্সিস|axis[\s-]*y/i, terms: ["Axis"] },
  { pattern: /সাম বাই মি|some by mi/i, terms: ["Some By Mi"] },
  { pattern: /নিরভানা|nirvana/i, terms: ["Nirvana"] },
  { pattern: /অর্ডিনারি|ordinary/i, terms: ["Ordinary", "Niacinamide"] },

  // Product Categories
  { pattern: /সানস্ক্রিন|সানব্লক|সান ক্রিম|sunscreen|sunblock|spf/i, terms: ["Sunscreen", "Sun"] },
  { pattern: /ফেসওয়াশ|ফেসওয়াশ|ফেস ওয়াশ|ক্লিনজার|face\s*wash|cleanser/i, terms: ["Face Wash", "Facial Wash", "Cleanser"] },
  { pattern: /ময়েশ্চারাইজার|ময়েশ্চারাইজার|ময়শ্চারাইজার|ক্রিম|moisturiz|cream/i, terms: ["Moisturizing", "Moisturizer", "Cream"] },
  { pattern: /সিরাম|serum/i, terms: ["Serum"] },
  { pattern: /টোনার|toner/i, terms: ["Toner"] },
  { pattern: /লিপস্টিক|lipstick/i, terms: ["Lipstick"] },
  { pattern: /লিপ বাম|লিপবাম|লিপ স্লিপিং|ঠোঁট ফাটা|lip\s*balm|lip\s*mask/i, terms: ["Lip Balm", "Lip Sleeping", "Lip Therapy"] },
  { pattern: /লিপ অয়েল|লিপ অয়েল|লিপ গ্লস|লিপ টিন্ট|lip\s*oil|lip\s*gloss|lip\s*tint/i, terms: ["Lip Oil", "Lip Gloss", "Lip Tint"] },
  { pattern: /ফাউন্ডেশন|foundation/i, terms: ["Foundation"] },
  { pattern: /কনসিলার|concealer/i, terms: ["Concealer"] },
  { pattern: /ব্লাশ|ব্লাশন|blush/i, terms: ["Blush"] },
  { pattern: /মাসকারা|mascara/i, terms: ["Mascara"] },
  { pattern: /আইলাইনার|কাজল|eyeliner|kajal/i, terms: ["Eyeliner", "Kajal"] },
  { pattern: /পাউডার|কমপ্যাক্ট|powder|compact/i, terms: ["Powder", "Compact"] },
  { pattern: /সেটিং স্প্রে|setting spray/i, terms: ["Setting Spray"] },
  { pattern: /শ্যাম্পু|shampoo/i, terms: ["Shampoo"] },
  { pattern: /কন্ডিশনার|conditioner/i, terms: ["Conditioner"] },
  { pattern: /হেয়ার মাস্ক|হেয়ার মাস্ক|hair mask/i, terms: ["Hair Mask"] },
  { pattern: /হেয়ার অয়েল|হেয়ার অয়েল|চুলের তেল|hair oil/i, terms: ["Hair Oil", "Rosemary"] },
  { pattern: /বডি লোশন|লোশন|body lotion|lotion/i, terms: ["Body Lotion", "Lotion"] },
  { pattern: /বডি ওয়াশ|বডি ওয়াশ|শাওয়ার জেল|body wash|shower gel/i, terms: ["Body Wash", "Shower Gel"] },
  { pattern: /পারফিউম|বডি মিস্ট|সুগন্ধি|perfume|body mist|fragrance/i, terms: ["Perfume", "Body Mist"] },

  // Skin & Hair Concerns
  { pattern: /শীত|ড্রাই স্কিন|শুষ্ক|খসখসে|টান টান|dry skin|winter/i, terms: ["Moisturizing", "CeraVe", "Hyaluronic", "Cream"] },
  { pattern: /অয়েলি|অয়েলি|তৈলাক্ত|তেলতেলে|oily skin/i, terms: ["Salicylic", "Oil Control", "Niacinamide", "Gel"] },
  { pattern: /ব্রণ|একনে|পিম্পল|ফুসকুড়ি|acne|pimple/i, terms: ["Salicylic", "Centella", "Tea Tree", "Acne"] },
  { pattern: /দাগ|মেস্তা|কালচে|উজ্জ্বল|ফর্সা|গ্লো|dark spot|glow|brighten/i, terms: ["Niacinamide", "Vitamin C", "Alpha Arbutin", "Rice"] },
  { pattern: /খুশকি|চুলকানি|dandruff/i, terms: ["Anti Dandruff", "Clear", "Scalp", "Shampoo"] },
  { pattern: /চুল পড়া|চুল পড়া|চুল ঝরে|hair fall|hair loss/i, terms: ["Hair Fall", "Biotin", "Rosemary", "Onion"] },
];

// ── Extract search terms & optional max price budget from customer speech ──
function extractProductQuery(userMessage = "") {
  const norm = bnToEnDigits(userMessage);
  const terms = new Set();

  for (const rule of PHONETIC_KEYWORD_RULES) {
    if (rule.pattern.test(userMessage) || rule.pattern.test(norm)) {
      for (const t of rule.terms) terms.add(t);
    }
  }

  // Also capture any 3+ char English words spoken/typed directly (excluding stop words)
  const stopWords = new Set([
    "the", "and", "for", "with", "price", "koto", "dekhan", "dekhao", "order",
    "korbo", "chai", "amar", "skin", "valobashi", "bhalo", "best", "product",
    "products", "show", "open", "buy", "cart", "ache", "ase", "naki", "bolun",
  ]);
  const englishWords = norm.match(/[a-zA-Z]{3,}/g) || [];
  for (const w of englishWords) {
    if (!stopWords.has(w.toLowerCase())) {
      terms.add(w);
    }
  }

  // Detect budget cap (e.g. "৫০০ টাকার মধ্যে", "499", "কম দামে")
  let maxPrice = null;
  const priceMatch = norm.match(/(\d{3,4})\s*(টাকা|টাকার|tk|taka|এর নিচে|এর মধ্যে|বাজেট)/i);
  if (priceMatch) {
    maxPrice = Number(priceMatch[1]);
  } else if (/কম দামে|বাজেট|সস্তা|৪৯৯|499/i.test(norm)) {
    maxPrice = 550;
  }

  return {
    terms: Array.from(terms).slice(0, 7),
    maxPrice,
  };
}

// ── Query ONLY Genuinely In-Stock Products from MongoDB ──
async function searchInStockProducts(terms, maxPrice = null) {
  if (!terms || terms.length === 0) {
    if (!maxPrice) return [];
  }

  await connectToDatabase();

  const baseStockFilter = {
    inStock: { $ne: false },
    stockQuantity: { $gt: 0 },
    stockStatus: { $ne: "Out of Stock" },
  };

  if (maxPrice && maxPrice > 50) {
    baseStockFilter.offerPrice = { $lte: maxPrice };
  }

  let query = { ...baseStockFilter };
  if (terms.length > 0) {
    const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    query.$or = escaped.map((kw) => ({ name: { $regex: kw, $options: "i" } }));
  }

  let docs = await Product.find(query)
    .select(
      "_id name image images offerPrice originalPrice wholesalePrice wholesaleMinQty resellerPrice stockQuantity stockStatus brand campusDiscountPct isFeatured isTrending"
    )
    .populate("brand", "name slug")
    .sort({ isTrending: -1, isFeatured: -1, stockQuantity: -1 })
    .limit(12)
    .lean();

  // Score docs by how many distinct search terms match the product name
  if (terms.length > 1 && docs.length > 1) {
    docs = docs
      .map((d) => {
        const lower = (d.name || "").toLowerCase();
        const score = terms.reduce(
          (acc, t) => acc + (lower.includes(t.toLowerCase()) ? 2 : 0),
          (d.isTrending ? 1 : 0) + (d.isFeatured ? 1 : 0)
        );
        return { doc: d, score };
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.doc);
  }

  return docs.slice(0, 4).map((p) => ({
    _id: p._id.toString(),
    name: p.name,
    image: p.image || p.images?.[0] || "",
    offerPrice: Number(p.offerPrice || 0),
    originalPrice: Number(p.originalPrice || p.offerPrice || 0),
    wholesalePrice: Number(p.wholesalePrice || 0),
    wholesaleMinQty: Number(p.wholesaleMinQty || 3),
    resellerPrice: Number(p.resellerPrice || 0),
    stockQuantity: Number(p.stockQuantity || 0),
    stockStatus: p.stockStatus || "In Stock",
    brandName: typeof p.brand === "object" ? p.brand?.name || "" : "",
  }));
}

// ── Detect Deterministic Co-Browsing Commands ("দেখান", "হ্যাঁ", "অর্ডার করব কীভাবে") ──
function detectDirectAction(
  userMessage,
  matchedProducts,
  activeProduct,
  lastProducts = [],
  history = []
) {
  const msg = userMessage.trim();
  const lastBotText =
    [...(history || [])].reverse().find((h) => h.role === "assistant")?.text || "";

  const isAffirmativeOnly =
    /^(হ্যাঁ|হ্যা|জি|জী|হুম|ওকে|আচ্ছা|অবশ্যই|ঠিক আছে|হা|হ্যাঁ দেখান|জি দেখান|হ্যাঁ নিয়ে যান|জি অর্ডার করব|yes|yeah|ok|okay|sure)$/i.test(
      msg.replace(/[।!?.,]/g, "").trim()
    );

  const isCheckoutIntent =
    /অর্ডার করব|অর্ডার দিব|অর্ডার দিতে|অর্ডার করতে|কীভাবে অর্ডার|কিভাবে অর্ডার|অর্ডার নেব|কিনব|কিনতে চাই|নিতে চাই|এটা নেব|এটা নিব|কার্টে যোগ|কার্টে দাও|চেকআউট|order korbo|kivabe order|how to order|buy now|add to cart|checkout/i.test(
      msg
    ) ||
    (isAffirmativeOnly && /অর্ডার পেজে|চেকআউট পেজে|কার্টে যোগ/i.test(lastBotText));

  const isOpenProductIntent =
    /দেখান|দেখাও|দেখি|দেখতে চাই|প্রোডাক্টটা দেখান|প্রোডাক্টটি দেখান|পেজে নিয়ে|লিঙ্ক|ওপেন কর|একটু দেখি|dekhan|dekhao|dekhi|show me|open product/i.test(
      msg
    ) ||
    (isAffirmativeOnly && /ওপেন করে দেখাব|স্ক্রিনে দেখাব|দেখতে চান/i.test(lastBotText));

  const isSecondChoice = /দ্বিতীয়|দ্বিতীয়|পরেরটা|অন্যটা|আরেকটা|second|next/i.test(msg);

  if (isCheckoutIntent) {
    const chosen =
      (matchedProducts && matchedProducts[0]) ||
      activeProduct ||
      (lastProducts && lastProducts[0]) ||
      null;
    if (chosen) {
      return { action: "checkout_product", targetProduct: chosen };
    }
  }

  if (isOpenProductIntent) {
    if (/কম্বো|combo/i.test(msg)) {
      return { action: "open_url", targetUrl: "/combo", targetProduct: null };
    }
    if (/৪৯৯|499/i.test(bnToEnDigits(msg)) && matchedProducts.length === 0) {
      return { action: "open_url", targetUrl: "/products?maxPrice=499", targetProduct: null };
    }

    let chosen = null;
    if (isSecondChoice && lastProducts.length > 1) {
      chosen = lastProducts[1];
    } else if (matchedProducts.length > 0) {
      chosen = matchedProducts[0];
    } else if (activeProduct) {
      chosen = activeProduct;
    } else if (lastProducts.length > 0) {
      chosen = lastProducts[0];
    }

    if (chosen) {
      return { action: "open_product", targetProduct: chosen };
    }
  }

  return { action: "none", targetProduct: matchedProducts[0] || activeProduct || null };
}

// ── Call Gemini 3.5 Flash (Zero-Thinking Fast Voice Dialogue) ──
async function generateOrpitaReplyWithGemini({
  userMessage,
  history,
  matchedProducts,
  activeProduct,
  detectedAction,
  currentPath,
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const catalogLines =
    matchedProducts.length > 0
      ? matchedProducts
          .map(
            (p, idx) =>
              `${idx + 1}. "${p.name}" — অফার দাম ${p.offerPrice} টাকা${
                p.originalPrice > p.offerPrice ? ` (আগের দাম ${p.originalPrice} টাকা)` : ""
              } [স্টকে আছে: ${p.stockQuantity}টি]`
          )
          .join("\n")
      : activeProduct
      ? `বর্তমানে আলোচিত প্রোডাক্ট: "${activeProduct.name}" — দাম ${activeProduct.offerPrice} টাকা।`
      : "এই মুহূর্তে এই নামে সরাসরি কোনো প্রোডাক্ট ম্যাচ করেনি (কাস্টমারকে তার স্কিন টাইপ বা প্রোডাক্টের ধরন জিজ্ঞেস করুন)।";

  const recentChat = (history || [])
    .slice(-5)
    .map((h) => `${h.role === "user" ? "কাস্টমার" : "অর্পিতা"}: ${h.text}`)
    .join("\n");

  const actionNote =
    detectedAction.action === "checkout_product" && detectedAction.targetProduct
      ? `গুরুত্বপূর্ণ: সিস্টেম এখনই "${detectedAction.targetProduct.name}" কার্টে যোগ করে কাস্টমারকে সরাসরি চেকআউট পেজে নিয়ে যাচ্ছে! তাই বলুন যে আপনি প্রোডাক্টটি কার্টে যোগ করে চেকআউট পেজে নিয়ে এসেছেন, এখন শুধু নাম, মোবাইল নম্বর ও ঠিকানা লিখে অর্ডার কনফার্ম করলেই ক্যাশ অন ডেলিভারিতে বাসায় চলে যাবে।`
      : detectedAction.action === "open_product" && detectedAction.targetProduct
      ? `গুরুত্বপূর্ণ: সিস্টেম এখনই কাস্টমারের স্ক্রিনে "${detectedAction.targetProduct.name}" প্রোডাক্ট পেজটি ওপেন করে দেখাচ্ছে! তাই মিষ্টি করে বলুন যে এই নিন প্রোডাক্টটি আপনার স্ক্রিনে ওপেন করে দিয়েছি, এর দাম ${detectedAction.targetProduct.offerPrice} টাকা, পছন্দ হলে বললেই আমি অর্ডার পেজে নিয়ে যাব।`
      : detectedAction.action === "open_url"
      ? `গুরুত্বপূর্ণ: সিস্টেম কাস্টমারের স্ক্রিনে কালেকশন পেজটি (${detectedAction.targetUrl}) ওপেন করে দেখাচ্ছে।`
      : `যদি কাস্টমার কোনো প্রোডাক্ট খোঁজেন, তবে স্টকের তালিকা থেকে সেরা ১টি প্রোডাক্টের নাম ও অফার দাম বলুন এবং শেষে জিজ্ঞেস করুন "প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?"`;

  const prompt = `তুমি "অর্পিতা" (Orpita), বাংলাদেশের প্রিমিয়াম কসমেটিকস ও স্কিনকেয়ার স্টোর "LIORA Beauty & Wear" (লিওরা বিউটি অ্যান্ড ওয়্যার)-এর লাইভ ভয়েস সেলসগার্ল। তুমি কাস্টমারের সাথে সরাসরি ফোনে কথা বলছ।

লিওরা স্টোরের নিয়ম ও তথ্য:
- ১০০% অথেনটিক কোরিয়ান ও ইন্টারন্যাশনাল স্কিনকেয়ার ও মেকআপ।
- সারা বাংলাদেশে ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে টাকা পরিশোধ)।
- ডেলিভারি চার্জ: ঢাকার ভেতরে ৭০ টাকা, ঢাকার বাইরে ১৩০ টাকা।
- ফ্রি ডেলিভারি: ঢাকায় ১৯৯৯ টাকা+ এবং ঢাকার বাইরে ২৯৯৯ টাকা+ অর্ডারে সম্পূর্ণ ফ্রি ডেলিভারি!
- বর্তমানে ইয়ার-এন্ড উইন্টার ও আসল বিউটি সেল চলছে (সিলেক্টিভ পণ্যে ৬০% পর্যন্ত ছাড় এবং ৪৯৯ টাকার নিচে ১০০০+ বাজেট পণ্য)।

কাস্টমারের বর্তমান পেজ: ${currentPath || "/"}
আগের কথোপকথন:
${recentChat || "সবেমাত্র কল শুরু হয়েছে।"}

স্টকে থাকা ম্যাচিং প্রোডাক্ট:
${catalogLines}

কাস্টমার এখন বলেছেন: "${userMessage}"

${actionNote}

কঠোর নির্দেশনা:
১. উত্তর অবশ্যই খুব সংক্ষিপ্ত, মিষ্টি ও মানুষের মতো কথ্য বাংলায় দেবে — সর্বোচ্চ ১ থেকে ২টি ছোট বাক্য (২০ থেকে ৩৮ শব্দের মধ্যে), কারণ তোমার কথা সরাসরি ভয়েস অডিও হয়ে বাজবে!
২. কোনো স্টার (*), হ্যাশ (#), বুলেট পয়েন্ট বা ইমোজি ব্যবহার করবে না।
৩. স্টকের তালিকার বাইরে নিজের মনগড়া কোনো প্রোডাক্ট বা ভুল দাম বলবে না।`;

  const modelsToTry = [
    { name: "gemini-3.5-flash", useThinkingZero: true },
    { name: "gemini-3.8-flash", useThinkingZero: true },
    { name: "gemini-flash-lite-latest", useThinkingZero: false },
  ];

  for (const mod of modelsToTry) {
    try {
      const generationConfig = {
        temperature: 0.55,
        maxOutputTokens: 170,
      };
      if (mod.useThinkingZero) {
        generationConfig.thinkingConfig = { thinkingBudget: 0 };
      }

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${mod.name}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig,
          }),
          signal: AbortSignal.timeout(4200),
        }
      );

      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text && text.length > 4) {
        return text.replace(/[*#_`~]+/g, "").replace(/\s+/g, " ").trim();
      }
    } catch {
      // Try next fast fallback model
    }
  }

  return null;
}

// ── Deterministic Smart Bangla Salesgirl Fallback (Zero-Downtime Guarantee!) ──
function buildDeterministicSalesReply({ userMessage, matchedProducts, activeProduct, detectedAction }) {
  const msg = userMessage.toLowerCase();

  if (detectedAction.action === "checkout_product" && detectedAction.targetProduct) {
    const p = detectedAction.targetProduct;
    return `দারুণ পছন্দ! আমি ${p.name} আপনার কার্টে যোগ করে চেকআউট পেজে নিয়ে এসেছি। এখন শুধু আপনার নাম, মোবাইল নম্বর আর ঠিকানা লিখে অর্ডার কনফার্ম করলেই ক্যাশ অন ডেলিভারিতে বাসায় পৌঁছে যাবে!`;
  }

  if (detectedAction.action === "open_product" && detectedAction.targetProduct) {
    const p = detectedAction.targetProduct;
    return `এই নিন, ${p.name} আপনার স্ক্রিনে ওপেন করে দিয়েছি! আমাদের অফার প্রাইস মাত্র ${p.offerPrice} টাকা। পছন্দ হলে বলুন, আমি এক ক্লিকে অর্ডার পেজে নিয়ে যাব।`;
  }

  if (detectedAction.action === "open_url") {
    return `এই নিন, আপনার জন্য কালেকশন পেজটি স্ক্রিনে ওপেন করে দিয়েছি! এখান থেকে যেকোনো প্রোডাক্ট পছন্দ হলে আমাকে বলুন।`;
  }

  if (/ডেলিভারি|চার্জ|কুরিয়ার|ক্যাশ অন|পেমেন্ট|delivery|charge|cod/i.test(msg)) {
    return `সারা বাংলাদেশে আমাদের ক্যাশ অন ডেলিভারি সুবিধা আছে, পণ্য হাতে পেয়ে টাকা দেবেন। ডেলিভারি চার্জ ঢাকায় ৭০ টাকা এবং ঢাকার বাইরে ১৩০ টাকা, তবে ঢাকায় ১৯৯৯ টাকার অর্ডারে ডেলিভারি একদম ফ্রি!`;
  }

  if (/আসল|অরিজিনাল|অথেনটিক|নকল|authentic|original/i.test(msg)) {
    return `লিওরা বিউটি অ্যান্ড ওয়্যারের প্রতিটি স্কিনকেয়ার ও মেকআপ ১০০ শতাংশ অথেনটিক ও ইমপোর্টেড। আপনি ডেলিভারি ম্যানের সামনে চেক করে রিসিভ করতে পারবেন!`;
  }

  if (/দাম কত|প্রাইস কত|কত টাকা|price/i.test(msg) && (matchedProducts[0] || activeProduct)) {
    const p = matchedProducts[0] || activeProduct;
    return `${p.name} এখন আমাদের অফার প্রাইসে মাত্র ${p.offerPrice} টাকায় পাচ্ছেন এবং স্টকে আছে। প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
  }

  if (matchedProducts.length > 0) {
    const top = matchedProducts[0];
    const second = matchedProducts[1];
    if (second) {
      return `আপনার জন্য আমাদের স্টকে ${top.name} আছে মাত্র ${top.offerPrice} টাকায়, এছাড়া ${second.name} আছে ${second.offerPrice} টাকায়। প্রথম প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
    }
    return `আপনার জন্য আমাদের স্টকে ১০০ শতাংশ অরিজিনাল ${top.name} আছে, অফার প্রাইস মাত্র ${top.offerPrice} টাকা। বলুন, প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
  }

  return `আপনি স্কিনকেয়ার, মেকআপ নাকি হেয়ার কেয়ারের কোন প্রোডাক্ট খুঁজছেন বলুন? যেমন সানস্ক্রিন, ফেসওয়াশ, ময়েশ্চারাইজার বা লিপস্টিক বললেই আমি সেরা অফারের আসল প্রোডাক্টটি বের করে দেখাচ্ছি!`;
}

// ── GET /api/orpita?tts=... -> Cached Bangla Female MP3 Stream (for instant greeting!) ──
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const ttsText = (searchParams.get("tts") || DEFAULT_GREETING).slice(0, 320);

  const mp3Buffer = await synthesizeBanglaMp3Buffer(ttsText);
  if (!mp3Buffer) {
    return NextResponse.json({ error: "TTS unavailable" }, { status: 502 });
  }

  return new NextResponse(mp3Buffer, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

// ── POST /api/orpita -> Main Live Voice + Co-Browsing Salesgirl Brain ──
export async function POST(req) {
  try {
    const body = await req.json();
    const userMessage = String(body.message || "").trim();
    const history = Array.isArray(body.history) ? body.history : [];
    const activeProduct = body.activeProduct || null;
    const lastProducts = Array.isArray(body.lastProducts) ? body.lastProducts : [];
    const currentPath = String(body.currentPath || "/");

    if (!userMessage) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    // 1. Extract beauty keywords & budget from customer's spoken Bangla/English
    const { terms, maxPrice } = extractProductQuery(userMessage);

    // 2. Search ONLY genuinely in-stock products from MongoDB
    let matchedProducts = [];
    try {
      matchedProducts = await searchInStockProducts(terms, maxPrice);
    } catch (dbErr) {
      console.warn("Orpita DB query warning:", dbErr.message);
    }

    // 3. Detect co-browsing action (open product page, add to cart + checkout, or open collection)
    const detectedAction = detectDirectAction(
      userMessage,
      matchedProducts,
      activeProduct,
      lastProducts,
      history
    );

    // 4. Generate Orpita's short, warm, spoken-Bangla response (Gemini 3.5 Flash + deterministic fallback)
    let speech = await generateOrpitaReplyWithGemini({
      userMessage,
      history,
      matchedProducts,
      activeProduct,
      detectedAction,
      currentPath,
    });

    if (!speech) {
      speech = buildDeterministicSalesReply({
        userMessage,
        matchedProducts,
        activeProduct,
        detectedAction,
      });
    }

    // 5. Synthesize Bangla female MP3 inline (single serverless call!)
    const mp3Buffer = await synthesizeBanglaMp3Buffer(speech);
    const audioBase64 = mp3Buffer
      ? `data:audio/mpeg;base64,${mp3Buffer.toString("base64")}`
      : null;

    const nextActiveProduct =
      detectedAction.targetProduct || matchedProducts[0] || activeProduct || null;

    return NextResponse.json({
      success: true,
      speech,
      action: detectedAction.action,
      targetProduct: detectedAction.targetProduct || null,
      targetUrl: detectedAction.targetUrl || null,
      activeProduct: nextActiveProduct,
      products: matchedProducts.length > 0 ? matchedProducts : lastProducts,
      audioBase64,
    });
  } catch (err) {
    console.error("Orpita API error:", err);
    return NextResponse.json(
      {
        success: false,
        speech: "একটু নেটওয়ার্ক সমস্যা হয়েছে, অনুগ্রহ করে আরেকবার বলুন আমি শুনছি।",
        action: "none",
      },
      { status: 500 }
    );
  }
}
