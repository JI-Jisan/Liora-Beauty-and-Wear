import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Product } from "@/lib/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 25;

const DEFAULT_GREETING =
  "হ্যালো! আমি লিওরা বিউটি অ্যান্ড ওয়্যার থেকে অর্পিতা বলছি। আপনার ত্বক বা চুলের কী সমস্যা হচ্ছে, অথবা কোন প্রোডাক্ট খুঁজছেন আমাকে বলুন?";

function bnToEnDigits(str = "") {
  const map = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };
  return String(str).replace(/[০-৯]/g, (d) => map[d] || d);
}

function enToBnDigits(str = "") {
  const map = { "0": "০", "1": "১", "2": "২", "3": "৩", "4": "৪", "5": "৫", "6": "৬", "7": "৭", "8": "৮", "9": "৯" };
  return String(str).replace(/[0-9]/g, (d) => map[d] || d);
}

function cleanTextForBanglaTts(raw = "") {
  let t = String(raw || "")
    .replace(/[*#_`~>\[\]]+/g, " ")
    .replace(/\bLIORA\b/gi, "লিওরা")
    .replace(/\bCOD\b/gi, "ক্যাশ অন ডেলিভারি")
    .replace(/\bSPF\s*(\d+)/gi, (_, n) => `এস পি এফ ${enToBnDigits(n)}`)
    .replace(/\bBHA\b/gi, "বি এইচ এ")
    .replace(/৳\s*([0-9০-৯,]+)/g, (_, num) => `${enToBnDigits(num.replace(/,/g, ""))} টাকা`)
    .replace(/([0-9০-৯,]+)\s*(Tk|TK|tk|BDT)/g, (_, num) => `${enToBnDigits(num.replace(/,/g, ""))} টাকা`)
    .replace(/(\d+)\s*%/g, (_, num) => `${enToBnDigits(num)} শতাংশ`)
    .replace(/\s+/g, " ")
    .trim();

  return enToBnDigits(t);
}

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
  return chunks.slice(0, 6);
}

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
          cache: "no-store",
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

// ── Expert Skincare, Haircare & Makeup Concern Solutions (Bangla + Banglish + English) ──
const CONCERN_DOMAINS = [
  {
    id: "acne",
    pattern:
      /ব্রণ|একনে|পিম্পল|ফুসকুড়ি|বিচি|পুঁজ|\bbron\b|acne|pimple|breakout|\bbichi\b/i,
    terms: ["Salicylic", "COSRX", "Centella", "Tea Tree", "Acne"],
    solutionTip:
      "ব্রণ ও পিম্পল কমাতে দিনে দুবার স্যালিসিলিক এসিড বা জেন্টল ক্লিনজার দিয়ে মুখ ধুয়ে সেন্টেলা বা টি-ট্রি সিরাম ব্যবহার করা সবচেয়ে কার্যকর।",
  },
  {
    id: "spots",
    pattern:
      /দাগ|মেস্তা|কালচে|ছোপ|\bdag\b|kalo dag|\bmesta\b|dark spot|pigmentation|marks|spot/i,
    terms: ["Niacinamide", "Vitamin C", "Alpha Arbutin", "Rice", "Dark Spot"],
    solutionTip:
      "মুখের কালো দাগ ও মেস্তা হালকা করতে নিয়মিত নিয়াসিনামাইড বা আলফা আরবুটিন সিরাম এবং দিনের বেলা অবশ্যই সানস্ক্রিন ব্যবহার করতে হবে।",
  },
  {
    id: "dry_winter",
    pattern:
      /শীত|ড্রাই|শুষ্ক|খসখসে|টান ধরে|চামড়া ওঠে|\bshushko\b|\bshit\b|\bshiter\b|khoshkhoshe|dry skin|winter|dehydrated|flaky/i,
    terms: ["Moisturizing", "CeraVe", "Hyaluronic", "Snail", "Ceramide", "Cream"],
    solutionTip:
      "শুষ্ক ও খসখসে ত্বকের ব্যারিয়ার ঠিক রাখতে ভেজা মুখে হায়ালুরনিক বা স্নেইল এসেন্স লাগিয়ে সেরামাইড সমৃদ্ধ ডিপ ময়েশ্চারাইজার ব্যবহার করুন।",
  },
  {
    id: "oily_pores",
    pattern:
      /অয়েলি|অয়েলি|তৈলাক্ত|তেলতেলে|পোরস|ব্ল্যাকহেড|ছিদ্র|\btoilakto\b|teltele|oily|open pore|pores|blackhead/i,
    terms: ["Salicylic", "Niacinamide", "Oil Control", "Gel", "Cleanser"],
    solutionTip:
      "তৈলাক্ত ত্বক ও ওপেন পোরস নিয়ন্ত্রণে ভারী ক্রিম বাদ দিয়ে স্যালিসিলিক ফেসওয়াশ, নিয়াসিনামাইড সিরাম ও ওয়াটার-জেল ময়েশ্চারাইজার ব্যবহার করুন।",
  },
  {
    id: "suntan",
    pattern:
      /সানট্যান|রোদে পোড়া|রোদ|মুখ কালো|suntan|sun tan|sunburn|\brode\b|\brood\b/i,
    terms: ["Sunscreen", "Centella", "Rice", "Aloe", "Sun Cream"],
    solutionTip:
      "রোদে পোড়া সানট্যান দূর করতে বাইরে যাওয়ার ১৫ মিনিট আগে এস পি এফ ৫০ সানস্ক্রিন লাগান এবং রাতে সুদিং জেল বা রাইস সিরাম ব্যবহার করুন।",
  },
  {
    id: "glow",
    pattern:
      /গ্লো|উজ্জ্বল|ফর্সা|গ্লাস স্কিন|চকচকে|\bujjol\b|\bforsa\b|\bforsha\b|glow|brighten|glass skin/i,
    terms: ["Rice", "Vitamin C", "Niacinamide", "Glow", "Snail"],
    solutionTip:
      "ত্বকে ন্যাচারাল গ্লাস-স্কিন গ্লো ও উজ্জ্বলতা আনতে ভিটামিন সি বা রাইস সিরামের সাথে পর্যাপ্ত হাইড্রেশন ও সানস্ক্রিন দারুণ কাজ করে।",
  },
  {
    id: "dandruff",
    pattern:
      /খুশকি|মাথায় চুলকানি|স্ক্যাল্পে চুলকানি|\bkhushki\b|\bkhuski\b|chulkani|dandruff|itchy scalp/i,
    terms: ["Anti Dandruff", "Clear", "Tea Tree", "Scalp", "Shampoo"],
    solutionTip:
      "মাথার খুশকি ও চুলকানি দূর করতে সপ্তাহে তিন দিন অ্যান্টি-ড্যানড্রাফ শ্যাম্পু স্ক্যাল্পে তিন মিনিট রেখে ধুয়ে ফেলুন এবং খুশকি থাকলে মাথায় ভারী তেল দেবেন না।",
  },
  {
    id: "hairfall",
    pattern:
      /চুল পড়া|চুল পড়া|চুল ঝরে|চুল পাতলা|টাক|chul pora|chul pore|chul jhore|hair fall|hair loss|thinning/i,
    terms: ["Hair Fall", "Rosemary", "Biotin", "Onion", "Hair Oil", "Shampoo"],
    solutionTip:
      "চুল পড়া বন্ধ ও গোড়া মজবুত করতে মাইল্ড অ্যান্টি-হেয়ারফল শ্যাম্পু এবং রোজমেরি বা বায়োটিন সমৃদ্ধ হেয়ার অয়েল ও সিরাম নিয়মিত ব্যবহার করুন।",
  },
  {
    id: "hair_damage",
    pattern:
      /রুক্ষ চুল|কালার করা চুল|ড্যামেজ চুল|হেয়ার মাস্ক|হেয়ার মাস্ক|rukho chul|hair mask|damaged hair|split ends|rebonding/i,
    terms: ["Hair Mask", "Keratin", "Conditioner", "Argan", "Hair Serum"],
    solutionTip:
      "রুক্ষ ও ড্যামেজ চুল নরম ও সিল্কি করতে শ্যাম্পুর পর সপ্তাহে দুদিন ডিপ কন্ডিশনিং কেরাটিন হেয়ার মাস্ক ও হেয়ার সিরাম ব্যবহার করুন।",
  },
  {
    id: "lips",
    pattern:
      /ঠোঁট ফাটা|ঠোঁট কালো|ঠোঁট|\bthot\b|fata thot|chapped lip|dark lip|lip balm|lip mask|লিপ বাম|লিপবাম/i,
    terms: ["Lip Balm", "Lip Sleeping", "Laneige", "Vaseline", "Lip Oil"],
    solutionTip:
      "ঠোঁট ফাটা ও কালচে ভাব দূর করতে দিনে ময়েশ্চারাইজিং লিপ বাম এবং রাতে ঘুমানোর আগে লিপ স্লিপিং মাস্ক লাগিয়ে রাখুন।",
  },
  {
    id: "eyes",
    pattern:
      /ডার্ক সার্কেল|চোখের নিচে কালো|চোখ ফোলা|chokher niche|dark circle|eye cream|puffy eye/i,
    terms: ["Eye Cream", "Eye Serum", "Retinol", "Eye"],
    solutionTip:
      "চোখের নিচের ডার্ক সার্কেল ও ক্লান্তি কমাতে রাতে ঘুমানোর আগে অনামিকা আঙুল দিয়ে আলতো করে আই ক্রিম বা ক্যাফেইন আই সিরাম লাগান।",
  },
];

// ── Brand & Product Category Phonetic Dictionary (Bangla + Banglish + English) ──
const PHONETIC_KEYWORD_RULES = [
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

  // Categories
  { pattern: /সানস্ক্রিন|সানব্লক|সান ক্রিম|sunscreen|sunblock|spf/i, terms: ["Sunscreen", "Sun Cream"] },
  { pattern: /ফেসওয়াশ|ফেসওয়াশ|ফেস ওয়াশ|ক্লিনজার|face\s*wash|facewash|cleanser/i, terms: ["Face Wash", "Facial Wash", "Cleanser"] },
  { pattern: /ময়েশ্চারাইজার|ময়েশ্চারাইজার|ময়শ্চারাইজার|ক্রিম|moisturiz|cream/i, terms: ["Moisturizing", "Moisturizer", "Cream"] },
  { pattern: /সিরাম|serum/i, terms: ["Serum"] },
  { pattern: /টোনার|toner/i, terms: ["Toner"] },
  { pattern: /লিপস্টিক|lipstick/i, terms: ["Lipstick"] },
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
  { pattern: /বডি লোশন|লোশন|body lotion|lotion/i, terms: ["Body Lotion", "Lotion"] },
  { pattern: /বডি ওয়াশ|বডি ওয়াশ|শাওয়ার জেল|body wash|shower gel/i, terms: ["Body Wash", "Shower Gel"] },
  { pattern: /পারফিউম|বডি মিস্ট|সুগন্ধি|perfume|body mist|fragrance/i, terms: ["Perfume", "Body Mist"] },
];

function analyzeCustomerQuery(userMessage = "", history = []) {
  const norm = bnToEnDigits(userMessage);
  const recentContext = [
    ...history.slice(-2).map((h) => h.text || ""),
    userMessage,
  ].join(" ");

  const terms = new Set();
  let matchedConcern = null;

  // 1. Check current message first for specific skin/hair concern
  for (const domain of CONCERN_DOMAINS) {
    if (domain.pattern.test(userMessage) || domain.pattern.test(norm)) {
      matchedConcern = domain;
      for (const t of domain.terms) terms.add(t);
      break;
    }
  }

  // 2. Check direct brand / category keywords in current message
  for (const rule of PHONETIC_KEYWORD_RULES) {
    if (rule.pattern.test(userMessage) || rule.pattern.test(norm)) {
      for (const t of rule.terms) terms.add(t);
    }
  }

  // 3. If current message is a follow-up ("এর জন্য কোন প্রোডাক্ট ভালো?", "সমাধান কী?"), check recent context
  if (!matchedConcern && terms.size === 0) {
    for (const domain of CONCERN_DOMAINS) {
      if (domain.pattern.test(recentContext)) {
        matchedConcern = domain;
        for (const t of domain.terms) terms.add(t);
        break;
      }
    }
  }

  // 4. Extract direct English brand/product tokens (excluding common Banglish conversational words)
  const stopWords = new Set([
    "the", "and", "for", "with", "price", "koto", "dekhan", "dekhao", "dekhi",
    "order", "korbo", "korব", "chai", "amar", "amay", "amake", "skin", "bhalo",
    "valo", "best", "product", "products", "show", "open", "buy", "cart", "ache",
    "ase", "naki", "bolun", "bolen", "solution", "dao", "den", "kivabe", "ki",
    "mukhe", "hocche", "hoyeche", "jacche", "jonno", "kono", "ekta", "kisu",
    "kichu", "suggest", "suggestion", "korun", "koren", "please", "hlw", "hello",
  ]);
  const englishWords = norm.match(/[a-zA-Z]{4,}/g) || [];
  for (const w of englishWords) {
    if (!stopWords.has(w.toLowerCase())) {
      terms.add(w);
    }
  }

  // 5. Budget cap detection
  let maxPrice = null;
  const priceMatch = norm.match(
    /(\d{3,4})\s*(টাকা|টাকার|tk|taka|এর নিচে|এর মধ্যে|বাজেট|under)/i
  );
  if (priceMatch) {
    maxPrice = Number(priceMatch[1]);
  } else if (/কম দামে|বাজেট|সস্তা|৪৯৯|499|kom dame|budget/i.test(norm)) {
    maxPrice = 550;
  }

  return {
    terms: Array.from(terms).slice(0, 7),
    maxPrice,
    matchedConcern,
  };
}

async function searchInStockProducts(terms, maxPrice = null, isHairQuery = false) {
  if ((!terms || terms.length === 0) && !maxPrice) {
    return [];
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

  const query = { ...baseStockFilter };
  if (terms && terms.length > 0) {
    const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    query.$or = escaped.map((kw) => ({ name: { $regex: kw, $options: "i" } }));
  }

  let docs = await Product.find(query)
    .select(
      "_id name image images offerPrice originalPrice wholesalePrice wholesaleMinQty resellerPrice stockQuantity stockStatus brand campusDiscountPct isFeatured isTrending"
    )
    .populate("brand", "name slug")
    .sort({ isTrending: -1, isFeatured: -1, stockQuantity: -1 })
    .limit(14)
    .lean();

  if (isHairQuery) {
    docs = docs.filter((d) => !/shower gel|body wash|face wash|lip/i.test(d.name || ""));
  }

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
    /^(হ্যাঁ|হ্যা|জি|জী|হুম|ওকে|আচ্ছা|অবশ্যই|ঠিক আছে|হা|হ্যাঁ দেখান|জি দেখান|হ্যাঁ নিয়ে যান|জি অর্ডার করব|yes|yeah|ok|okay|sure|ha|ji|hmm)$/i.test(
      msg.replace(/[।!?.,]/g, "").trim()
    );

  const isCheckoutIntent =
    /অর্ডার করব|অর্ডার দিব|অর্ডার দিতে|অর্ডার করতে|কীভাবে অর্ডার|কিভাবে অর্ডার|অর্ডার নেব|কিনব|কিনতে চাই|নিতে চাই|এটা নেব|এটা নিব|কার্টে যোগ|কার্টে দাও|চেকআউট|order korbo|kivabe order|kinbo|nite chai|how to order|buy now|add to cart|checkout/i.test(
      msg
    ) ||
    (isAffirmativeOnly && /অর্ডার পেজে|চেকআউট পেজে|কার্টে যোগ/i.test(lastBotText));

  const isOpenProductIntent =
    /দেখান|দেখাও|দেখি|দেখতে চাই|প্রোডাক্টটা দেখান|প্রোডাক্টটি দেখান|পেজে নিয়ে|লিঙ্ক|ওপেন কর|একটু দেখি|dekhan|dekhao|dekhi|dekhte chai|show me|open product/i.test(
      msg
    ) ||
    (isAffirmativeOnly && /ওপেন করে দেখাব|স্ক্রিনে দেখাব|দেখতে চান/i.test(lastBotText));

  const isSecondChoice = /দ্বিতীয়|দ্বিতীয়|পরেরটা|অন্যটা|আরেকটা|second|next|porerta|arekta/i.test(msg);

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

async function generateOrpitaReplyWithGemini({
  userMessage,
  history,
  matchedProducts,
  matchedConcern,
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
                p.originalPrice > p.offerPrice ? ` (রেগুলার দাম ${p.originalPrice} টাকা)` : ""
              } [স্টকে আছে]`
          )
          .join("\n")
      : activeProduct
      ? `বর্তমানে আলোচিত প্রোডাক্ট: "${activeProduct.name}" — দাম ${activeProduct.offerPrice} টাকা।`
      : "সরাসরি কোনো নির্দিষ্ট প্রোডাক্ট নাম ম্যাচ করেনি।";

  const recentChat = (history || [])
    .slice(-5)
    .map((h) => `${h.role === "user" ? "কাস্টমার" : "অর্পিতা"}: ${h.text}`)
    .join("\n");

  const actionNote =
    detectedAction.action === "checkout_product" && detectedAction.targetProduct
      ? `সিস্টেম এখনই "${detectedAction.targetProduct.name}" কার্টে যোগ করে কাস্টমারকে চেকআউট পেজে নিয়ে যাচ্ছে! তাই বলো যে প্রোডাক্টটি কার্টে যোগ করে চেকআউট পেজে নিয়ে এসেছ, এখন শুধু নাম, মোবাইল ও ঠিকানা লিখে অর্ডার কনফার্ম করলেই ক্যাশ অন ডেলিভারিতে বাসায় চলে যাবে।`
      : detectedAction.action === "open_product" && detectedAction.targetProduct
      ? `সিস্টেম এখনই কাস্টমারের স্ক্রিনে "${detectedAction.targetProduct.name}" ওপেন করে দেখাচ্ছে! সংক্ষেপে এর উপকারিতা ও দাম (${detectedAction.targetProduct.offerPrice} টাকা) বলে জিজ্ঞেস করো অর্ডার পেজে নিয়ে যাবে কি না।`
      : `কাস্টমার যদি ত্বক বা চুলের কোনো সমস্যার কথা বলেন (বাংলা বা বাংলিশে), আগে ১ বাক্যে সরাসরি সেই সমস্যার কার্যকর স্কিনকেয়ার সমাধান বলবে এবং পরের বাক্যে স্টকের তালিকা থেকে সবচেয়ে মানানসই আসল প্রোডাক্টটির নাম ও অফার দাম বলে জিজ্ঞেস করবে "প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?"। কখনোই শুধু "হ্যালো আমি অর্পিতা" বলে থেমে থাকবে না!`;

  const prompt = `তুমি "অর্পিতা" (Orpita), বাংলাদেশের প্রিমিয়াম স্কিনকেয়ার ও কসমেটিকস স্টোর "LIORA Beauty & Wear"-এর এক্সপার্ট স্কিনকেয়ার কনসালট্যান্ট ও লাইভ ভয়েস সেলসগার্ল।

লিওরা স্টোরের তথ্য:
- ১০০% অথেনটিক কোরিয়ান ও ইন্টারন্যাশনাল স্কিনকেয়ার ও মেকআপ।
- সারা বাংলাদেশে ক্যাশ অন ডেলিভারি (পণ্য হাতে পেয়ে টাকা পরিশোধ)।
- ডেলিভারি চার্জ: ঢাকায় ৭০ টাকা, ঢাকার বাইরে ১৩০ টাকা। ঢাকায় ১৯৯৯ টাকা+ এবং ঢাকার বাইরে ২৯৯৯ টাকা+ অর্ডারে ডেলিভারি ফ্রি!

কাস্টমারের বর্তমান পেজ: ${currentPath || "/"}
আগের কথোপকথন:
${recentChat || "কল চালু আছে।"}

${matchedConcern ? `শনাক্তকৃত সমস্যা ও সমাধান গাইড: ${matchedConcern.solutionTip}` : ""}

স্টকে থাকা আসল প্রোডাক্ট:
${catalogLines}

কাস্টমার এখন বলেছেন (বাংলা/বাংলিশ/ইংরেজি): "${userMessage}"

${actionNote}

কঠোর নিয়ম:
১. উত্তর অবশ্যই খুব স্পষ্ট, আন্তরিক কথ্য বাংলায় সর্বোচ্চ ২ থেকে ৩টি ছোট বাক্যে (২৫ থেকে ৪৫ শব্দের মধ্যে) দেবে, কারণ এটি সরাসরি ভয়েস অডিও হয়ে বাজবে।
২. কখনোই নিজের পরিচয় ("আমি অর্পিতা বলছি") বারবার রিপিট করবে না! সরাসরি কাস্টমারের সমস্যার সমাধান ও প্রোডাক্ট সাজেশন দেবে।
৩. কোনো স্টার (*), হ্যাশ (#), বুলেট বা ইমোজি লিখবে না।`;

  const modelsToTry = [
    { name: "gemini-3.5-flash", useThinkingZero: true },
    { name: "gemini-3.8-flash", useThinkingZero: true },
    { name: "gemini-flash-lite-latest", useThinkingZero: false },
  ];

  for (const mod of modelsToTry) {
    try {
      const generationConfig = {
        temperature: 0.5,
        maxOutputTokens: 190,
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
          signal: AbortSignal.timeout(4500),
        }
      );

      if (!res.ok) continue;
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text && text.length > 6) {
        return text.replace(/[*#_`~]+/g, "").replace(/\s+/g, " ").trim();
      }
    } catch {
      // Fallback to next model
    }
  }

  return null;
}

function buildDeterministicSalesReply({
  userMessage,
  matchedProducts,
  matchedConcern,
  activeProduct,
  detectedAction,
}) {
  const msg = userMessage.toLowerCase();

  if (detectedAction.action === "checkout_product" && detectedAction.targetProduct) {
    const p = detectedAction.targetProduct;
    return `দারুণ পছন্দ! আমি ${p.name} আপনার কার্টে যোগ করে চেকআউট পেজে নিয়ে এসেছি। এখন ডানপাশের বক্সে আপনার নাম, মোবাইল নম্বর আর ঠিকানা লিখে অর্ডার কনফার্ম করলেই ক্যাশ অন ডেলিভারিতে বাসায় পৌঁছে যাবে!`;
  }

  if (detectedAction.action === "open_product" && detectedAction.targetProduct) {
    const p = detectedAction.targetProduct;
    return `এই নিন, ${p.name} আপনার স্ক্রিনে ওপেন করে দিয়েছি! আমাদের অফার প্রাইস মাত্র ${p.offerPrice} টাকা। পছন্দ হলে বলুন, আমি এক ক্লিকে অর্ডার পেজে নিয়ে যাব।`;
  }

  if (detectedAction.action === "open_url") {
    return `এই নিন, আপনার জন্য কালেকশন পেজটি স্ক্রিনে ওপেন করে দিয়েছি! এখান থেকে যেকোনো প্রোডাক্ট পছন্দ হলে আমাকে বলুন।`;
  }

  if (/ডেলিভারি|চার্জ|কুরিয়ার|ক্যাশ অন|পেমেন্ট|delivery|charge|cod|koto din/i.test(msg)) {
    return `সারা বাংলাদেশে আমাদের ক্যাশ অন ডেলিভারি সুবিধা আছে, পণ্য হাতে পেয়ে টাকা দেবেন। ডেলিভারি চার্জ ঢাকায় ৭০ টাকা এবং ঢাকার বাইরে ১৩০ টাকা, তবে ঢাকায় ১৯৯৯ টাকার অর্ডারে ডেলিভারি একদম ফ্রি!`;
  }

  if (/আসল|অরিজিনাল|অথেনটিক|নকল|authentic|original|real/i.test(msg)) {
    return `লিওরা বিউটি অ্যান্ড ওয়্যারের প্রতিটি স্কিনকেয়ার ও মেকআপ ১০০ শতাংশ অথেনটিক ও ইমপোর্টেড। আপনি ডেলিভারি ম্যানের সামনে চেক করে রিসিভ করতে পারবেন!`;
  }

  if (matchedConcern && matchedProducts.length > 0) {
    const top = matchedProducts[0];
    return `${matchedConcern.solutionTip} এর জন্য আমাদের স্টকে ১০০ শতাংশ আসল ${top.name} আছে, অফার প্রাইস মাত্র ${top.offerPrice} টাকা। প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
  }

  if (matchedConcern) {
    return `${matchedConcern.solutionTip} আপনি কি ফেসওয়াশ, সিরাম নাকি ময়েশ্চারাইজার দেখতে চান বলুন, আমি স্টকের সেরা প্রোডাক্টটি স্ক্রিনে ওপেন করে দেখাচ্ছি!`;
  }

  if (/দাম কত|প্রাইস কত|কত টাকা|price|dam koto/i.test(msg) && (matchedProducts[0] || activeProduct)) {
    const p = matchedProducts[0] || activeProduct;
    return `${p.name} এখন আমাদের অফার প্রাইসে মাত্র ${p.offerPrice} টাকায় পাচ্ছেন এবং স্টকে আছে। প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
  }

  if (matchedProducts.length > 0) {
    const top = matchedProducts[0];
    const second = matchedProducts[1];
    if (second) {
      return `আপনার জন্য আমাদের স্টকে আসল ${top.name} আছে মাত্র ${top.offerPrice} টাকায়, এবং ${second.name} আছে ${second.offerPrice} টাকায়। প্রথম প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
    }
    return `আপনার জন্য আমাদের স্টকে ১০০ শতাংশ অরিজিনাল ${top.name} আছে, অফার প্রাইস মাত্র ${top.offerPrice} টাকা। প্রোডাক্টটা কি স্ক্রিনে ওপেন করে দেখাব?`;
  }

  return `আপনার ত্বক কি শুষ্ক, তৈলাক্ত নাকি মুখে ব্রণ বা দাগের সমস্যা হচ্ছে বলুন? অথবা সানস্ক্রিন, সিরাম, ফেসওয়াশ বা লিপস্টিকের নাম বললেই আমি সমাধানসহ আসল প্রোডাক্টটি বের করে দেখাচ্ছি!`;
}

// ── GET /api/orpita?tts=... -> Never cache across distinct queries on Netlify/Cloudflare! ──
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const ttsText = (searchParams.get("tts") || DEFAULT_GREETING).slice(0, 340);

  const mp3Buffer = await synthesizeBanglaMp3Buffer(ttsText);
  if (!mp3Buffer) {
    return NextResponse.json({ error: "TTS unavailable" }, { status: 502 });
  }

  return new NextResponse(mp3Buffer, {
    status: 200,
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Netlify-Vary": "query",
    },
  });
}

// ── POST /api/orpita -> Main Live Voice + Skincare Solution + Co-Browsing Brain ──
export async function POST(req) {
  try {
    const body = await req.json();

    // Instant un-cached POST greeting audio (bypasses any CDN GET cache!)
    if (body.isGreeting) {
      const mp3Buffer = await synthesizeBanglaMp3Buffer(DEFAULT_GREETING);
      return NextResponse.json(
        {
          success: true,
          speech: DEFAULT_GREETING,
          action: "none",
          audioBase64: mp3Buffer
            ? `data:audio/mpeg;base64,${mp3Buffer.toString("base64")}`
            : null,
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const userMessage = String(body.message || "").trim();
    const history = Array.isArray(body.history) ? body.history : [];
    const activeProduct = body.activeProduct || null;
    const lastProducts = Array.isArray(body.lastProducts) ? body.lastProducts : [];
    const currentPath = String(body.currentPath || "/");

    if (!userMessage) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    // 1. Analyze concern (acne, dry skin, hairfall, etc.), brands & budget
    const { terms, maxPrice, matchedConcern } = analyzeCustomerQuery(userMessage, history);
    const isHairQuery = Boolean(
      matchedConcern?.id && ["dandruff", "hairfall", "hair_damage"].includes(matchedConcern.id)
    );

    // 2. Query ONLY genuinely in-stock products from MongoDB
    let matchedProducts = [];
    try {
      matchedProducts = await searchInStockProducts(terms, maxPrice, isHairQuery);
    } catch (dbErr) {
      console.warn("Orpita DB query warning:", dbErr.message);
    }

    // 3. Detect co-browsing website actions ("দেখান", "হ্যাঁ", "অর্ডার করব কীভাবে")
    const detectedAction = detectDirectAction(
      userMessage,
      matchedProducts,
      activeProduct,
      lastProducts,
      history
    );

    // 4. Generate Orpita's skincare solution + product pitch
    let speech = await generateOrpitaReplyWithGemini({
      userMessage,
      history,
      matchedProducts,
      matchedConcern,
      activeProduct,
      detectedAction,
      currentPath,
    });

    if (!speech) {
      speech = buildDeterministicSalesReply({
        userMessage,
        matchedProducts,
        matchedConcern,
        activeProduct,
        detectedAction,
      });
    }

    // 5. Synthesize Bangla female MP3 inline as base64 data URI
    const mp3Buffer = await synthesizeBanglaMp3Buffer(speech);
    const audioBase64 = mp3Buffer
      ? `data:audio/mpeg;base64,${mp3Buffer.toString("base64")}`
      : null;

    const nextActiveProduct =
      detectedAction.targetProduct || matchedProducts[0] || activeProduct || null;

    return NextResponse.json(
      {
        success: true,
        speech,
        action: detectedAction.action,
        targetProduct: detectedAction.targetProduct || null,
        targetUrl: detectedAction.targetUrl || null,
        activeProduct: nextActiveProduct,
        products: matchedProducts.length > 0 ? matchedProducts : lastProducts,
        audioBase64,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("Orpita API error:", err);
    return NextResponse.json(
      {
        success: false,
        speech: "একটু নেটওয়ার্ক সমস্যা হয়েছে, অনুগ্রহ করে আরেকবার বলুন আমি শুনছি।",
        action: "none",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
