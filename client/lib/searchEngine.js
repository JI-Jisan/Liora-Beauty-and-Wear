// Google-like Smart Fuzzy Search & Typo Tolerance Engine for Liora
// Handles bracket/punctuation normalization, cosmetic/brand phonetic aliases,
// shade numbers, 1-edit distance fuzzy patterns, and relevance scoring.

export function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Normalizes any string for search comparison:
 * lowercase, replaces punctuation and dashes with spaces, collapses whitespace.
 */
export function normalize(str) {
  if (!str) return "";
  return String(str)
    .toLowerCase()
    .replace(/[-–—_.,:;!?'"()#&/\\+*~^$[\]{}<>«»]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Common cosmetics, skincare, fashion & phonetic typo dictionary
const BEAUTY_TYPO_ALIASES = {
  // Brand aliases & typos
  handayan: ["handaiyan"],
  handiyan: ["handaiyan"],
  handian: ["handaiyan"],
  swissbeauty: ["swiss beauty"],
  beautyglazed: ["beauty glazed"],
  beautyglaze: ["beauty glazed"],
  wetnwild: ["wet n wild", "wet & wild"],
  wetandwild: ["wet n wild"],
  sheglem: ["sheglam"],
  sheglm: ["sheglam"],
  dotandkey: ["dot & key"],
  dotnkey: ["dot & key"],
  theordinary: ["ordinary"],
  ordinery: ["ordinary"],
  ordnary: ["ordinary"],
  nivia: ["nivea"],
  nevia: ["nivea"],
  nevea: ["nivea"],
  setaphil: ["cetaphil"],
  sitaphil: ["cetaphil"],
  cetapil: ["cetaphil"],
  serav: ["cerave"],
  serave: ["cerave"],
  ceravee: ["cerave"],
  loreal: ["l'oreal", "loreal"],
  lorealparis: ["l'oreal", "loreal"],
  loreall: ["l'oreal", "loreal"],
  maybeline: ["maybelline"],
  maybelin: ["maybelline"],
  mebelline: ["maybelline"],
  focalure: ["focallure"],
  focallur: ["focallure"],
  lakme: ["lakme"],
  lakmey: ["lakme"],
  innisfree: ["innisfree"],
  inisfree: ["innisfree"],
  cosrx: ["cosrx", "cos-rx"],
  tresemme: ["tresemme"],
  tresemey: ["tresemme"],
  garnier: ["garnier"],
  garniyar: ["garnier"],
  neutrogena: ["neutrogena"],
  nutrogena: ["neutrogena"],
  vaslin: ["vaseline"],
  vasline: ["vaseline"],
  veseline: ["vaseline"],

  // Product types & skincare terms
  moisturiser: ["moisturizer", "moistur"],
  moisturizer: ["moisturiser", "moistur"],
  moisturising: ["moistur"],
  moisturizing: ["moistur"],
  moistur: ["moisturizing", "moisturising"],
  sunblock: ["sunscreen", "sun block"],
  suncreen: ["sunscreen"],
  suncreem: ["sunscreen"],
  sanscreen: ["sunscreen"],
  suncren: ["sunscreen"],
  lipstik: ["lipstick"],
  lipstck: ["lipstick"],
  lipistik: ["lipstick"],
  lipgloss: ["lip gloss", "lipgloss"],
  lipglos: ["lip gloss", "lipgloss"],
  liptint: ["lip tint", "liptint"],
  lipbalm: ["lip balm", "lipbalm"],
  lipliner: ["lip liner", "lipliner"],
  shampo: ["shampoo"],
  sampoo: ["shampoo"],
  champo: ["shampoo"],
  konditioner: ["conditioner"],
  condishoner: ["conditioner"],
  eyeliner: ["eye liner", "eyeliner"],
  eyelinar: ["eyeliner"],
  kajol: ["kajal"],
  kazal: ["kajal"],
  foundasion: ["foundation"],
  foundasen: ["foundation"],
  fondation: ["foundation"],
  perfum: ["perfume"],
  perfeum: ["perfume"],
  parfume: ["perfume"],
  parfum: ["perfume"],
  attar: ["atar", "itr"],
  facewash: ["face wash", "facewash"],
  facewosh: ["face wash", "facewash"],
  cleanser: ["cleanse", "cleanser"],
  clenzer: ["cleanser"],
  cleenser: ["cleanser"],
  toner: ["tonar", "toner"],
  tonar: ["toner"],
  seram: ["serum"],
  searum: ["serum"],
  loson: ["lotion"],
  loshan: ["lotion"],
  creem: ["cream"],
  krim: ["cream"],
  gluta: ["glutathione"],
  glutathion: ["glutathione"],
  niacinamide: ["niacinamide", "niacin"],
  niacinamid: ["niacinamide"],
  niacina: ["niacinamide"],
  retinol: ["retinol"],
  retinole: ["retinol"],
  hyaluronic: ["hyaluronic", "hialuronic"],
  hialuronic: ["hyaluronic"],
  salicylic: ["salicylic", "salisilic"],
  salisilic: ["salicylic"],
  dove: ["dove"],
  dov: ["dove"],
  biore: ["biore"],
  bior: ["biore"],
  simple: ["simple"],
  simpl: ["simple"],
  bodyspray: ["body spray", "bodyspray"],
  bodimists: ["body mist"],
  bodymist: ["body mist", "bodymist"],
};

// Related cosmetic/skincare product groups: when searching a category/type,
// exact matches rank highest and related products follow right behind.
const RELATED_BEAUTY_GROUPS = [
  ["lipstick", "lipsticks", "lip matte", "liquid lipstick", "lip crayon", "lip tint", "lip gloss", "lip glaze", "lip stain", "lip lacquer", "lip cream"],
  ["lip balm", "lipbalm", "lip oil", "lip butter", "lip sleeping mask"],
  ["lip liner", "lipliner", "lip pencil"],
  ["face wash", "facewash", "facial cleanser", "cleanser", "foam wash", "gel wash", "cleansing gel", "micellar"],
  ["sunscreen", "sunblock", "sun cream", "sun gel", "sun lotion", "sun stick", "spf"],
  ["moisturizer", "moisturiser", "day cream", "night cream", "gel cream", "hydrating cream", "water cream"],
  ["serum", "ampoule", "essence"],
  ["toner", "mist", "facial mist", "rose water"],
  ["foundation", "bb cream", "cc cream", "skin tint", "cushion"],
  ["concealer", "color corrector", "corrector"],
  ["primer", "pore eraser", "blurring primer"],
  ["blush", "blusher", "cheek tint", "lip cheek"],
  ["highlighter", "illuminator", "strobe cream"],
  ["eyeshadow", "eye shadow", "eyeshadow palette", "eye palette"],
  ["eyeliner", "eye liner", "kajal", "kajol", "kohl"],
  ["mascara", "lash serum"],
  ["eyebrow", "brow pencil", "brow gel", "brow pomade"],
  ["perfume", "parfum", "eau de parfum", "edp", "body mist", "body spray", "fragrance", "attar", "roll on"],
  ["shampoo", "hair wash", "anti dandruff"],
  ["conditioner", "hair mask", "hair spa"],
  ["hair oil", "hair serum", "scalp oil"],
  ["body lotion", "body butter", "body cream", "body yogurt"],
  ["shower gel", "body wash", "bath gel"],
  ["sheet mask", "face mask", "clay mask", "sleeping mask", "peel off mask"],
  ["scrub", "exfoliator", "peeling gel"],
  ["makeup sponge", "beauty blender", "sponge", "puff"],
  ["makeup brush", "brush set", "brushes", "eye brush", "powder brush"],
  ["setting spray", "makeup fixer", "fixer"],
  ["compact", "compact powder", "loose powder", "setting powder", "banana powder"],
];

/**
 * Generates singular/plural morphological variants (e.g. lipsticks <-> lipstick, brushes <-> brush, berries <-> berry).
 */
export function getTokenStemVariants(token) {
  const lower = String(token || "").toLowerCase().trim();
  const out = new Set([lower]);
  if (lower.length < 3) return Array.from(out);

  if (lower.endsWith("ies") && lower.length > 4) {
    out.add(lower.slice(0, -3) + "y");
  } else if (/(ches|shes|xes|sses|zes|oes)$/.test(lower) && lower.length > 4) {
    out.add(lower.slice(0, -2));
  } else if (lower.endsWith("s") && !lower.endsWith("ss") && !lower.endsWith("us") && !lower.endsWith("is") && lower.length > 3) {
    out.add(lower.slice(0, -1));
  }

  // Reverse singular -> plural so singular searches also match plural category names (e.g. "Lipsticks")
  if (!lower.endsWith("s")) {
    if (/(ch|sh|x|z|o)$/.test(lower)) {
      out.add(lower + "es");
    } else if (lower.endsWith("y") && !/[aeiou]y$/.test(lower)) {
      out.add(lower.slice(0, -1) + "ies");
    } else {
      out.add(lower + "s");
    }
  } else if (lower.endsWith("ss")) {
    out.add(lower + "es");
  }

  return Array.from(out);
}

/**
 * Returns related phrases/synonyms from BEAUTY_TYPO_ALIASES & RELATED_BEAUTY_GROUPS.
 */
export function getRelatedTermsForPhrase(phrase, tokens = []) {
  const lowerPhrase = normalize(phrase);
  const stemSet = new Set();
  if (lowerPhrase) {
    stemSet.add(lowerPhrase);
    for (const st of getTokenStemVariants(lowerPhrase)) stemSet.add(st);
  }
  for (const t of tokens) {
    for (const st of getTokenStemVariants(t)) stemSet.add(st);
  }

  const related = new Set();
  for (const group of RELATED_BEAUTY_GROUPS) {
    const groupHits = group.some((term) => {
      if (stemSet.has(term)) return true;
      for (const st of stemSet) {
        if (st.length >= 4 && term === st) return true;
      }
      return false;
    });
    if (groupHits) {
      for (const term of group) {
        if (!stemSet.has(term)) {
          related.add(term);
        }
      }
    }
  }
  return Array.from(related);
}

export const SEARCH_STOP_WORDS = new Set([
  "to", "for", "in", "on", "at", "of", "a", "an", "the", "and", "or", "with", "by", "from", "is", "it", "as", "into"
]);

// Generic cosmetics words that should carry low IDF weight
export const COMMON_GENERIC_WORDS = new Set([
  "lip", "lips", "lipstick", "cream", "lotion", "serum", "wash", "face", "body", "oil", "gel", "soap",
  "hair", "skin", "care", "beauty", "matte", "gloss", "tint", "shampoo", "mask", "powder", "spray", "balm"
]);

/**
 * Normalizes and strips brackets, dashes, and punctuation from search string.
 * Keeps letters, numbers, and Bengali Unicode characters intact.
 */
export function cleanSearchTerm(raw) {
  if (!raw || typeof raw !== "string") {
    return { raw: "", cleanPhrase: "", tokens: [], meaningfulTokens: [] };
  }

  // Treat all brackets, hyphens, en-dashes, em-dashes and punctuation as spaces
  let s = raw.replace(/[()[\]{}<>«»]/g, " ");
  s = s.replace(/[-–—_.,:;!?'"()#&/\\+*~^$[\]{}<>«»]/g, " ");

  // Collapse multiple spaces and trim
  const cleanPhrase = s.replace(/\s+/g, " ").trim().toLowerCase();

  // Extract tokens
  const tokens = cleanPhrase
    .split(" ")
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length > 0);

  // Extract meaningful tokens: preserve digits/numbers (e.g. 3, 03, 101, 50ml), exclude stop words
  const meaningfulTokens = tokens.filter((t) => {
    if (SEARCH_STOP_WORDS.has(t)) return false;
    if (/\d/.test(t)) return true; // Keep any token containing a number!
    return t.length >= 2;
  });

  return {
    raw,
    cleanPhrase,
    tokens,
    meaningfulTokens,
  };
}

/**
 * Generates fuzzy regex patterns, singular/plural stems, and alias expansions for a given token.
 */
export function getFuzzyVariantsForToken(token) {
  const lower = token.toLowerCase();
  const variants = new Set(getTokenStemVariants(lower));

  // 1. Check dictionary aliases for each stem variant
  for (const stem of Array.from(variants)) {
    if (BEAUTY_TYPO_ALIASES[stem]) {
      for (const a of BEAUTY_TYPO_ALIASES[stem]) {
        variants.add(a.toLowerCase());
      }
    }
    for (const [key, list] of Object.entries(BEAUTY_TYPO_ALIASES)) {
      if (list.includes(stem)) {
        variants.add(key.toLowerCase());
      }
    }
  }

  // 2. Generate 1-edit wildcard regex for words of length >= 4
  const regexPatterns = [];
  if (lower.length >= 4) {
    for (let i = 1; i < lower.length - 1; i++) {
      const pattern = lower.slice(0, i) + "." + lower.slice(i + 1);
      regexPatterns.push(pattern);
    }
    for (let i = 1; i < lower.length; i++) {
      const pattern = lower.slice(0, i) + ".?" + lower.slice(i);
      regexPatterns.push(pattern);
    }
  }

  return {
    words: Array.from(variants),
    patterns: regexPatterns.slice(0, 5),
  };
}

/**
 * Standard Levenshtein distance for ranking
 */
export function levenshteinDistance(a, b) {
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const matrix = [];
  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }
  return matrix[b.length][a.length];
}

/**
 * Scores a product against the search query for intelligent Google-like relevance ranking.
 */
export function scoreProductRelevance(product, cleanPhrase, tokens, meaningfulTokens = null) {
  const normTitle = normalize(product.name);
  const titleTokens = new Set(normTitle.split(" ").filter(Boolean));
  const desc = normalize(product.description || "");
  const catName = normalize(product.category?.name || product.category || "");
  const brandName = normalize(product.brand?.name || product.brand || "");
  const lowerPhrase = cleanPhrase.toLowerCase();

  const queryTokens = meaningfulTokens && meaningfulTokens.length > 0
    ? meaningfulTokens
    : tokens.filter((t) => !SEARCH_STOP_WORDS.has(t) && (/\d/.test(t) || t.length >= 2));

  let score = 0;

  // 1. Exact phrase or stem phrase match in Name
  const phraseForms = Array.from(new Set([lowerPhrase, ...getTokenStemVariants(lowerPhrase)]));
  if (normTitle === lowerPhrase || phraseForms.includes(normTitle)) {
    score += 1500; // Perfect exact product match!
  } else if (phraseForms.some((pf) => normTitle.startsWith(pf + " ") || normTitle.startsWith(pf))) {
    score += 900;  // Title begins with the full search phrase or its singular/plural form
  } else if (phraseForms.some((pf) => normTitle.includes(pf))) {
    score += 650;  // Title contains the exact search phrase or singular/plural form
  } else if (lowerPhrase.includes(normTitle) && normTitle.length >= 5) {
    score += 400;  // Query includes full title
  }

  // 2. Brand match
  const hasBrandInQuery = brandName && brandName.length >= 2 && (lowerPhrase.includes(brandName) || phraseForms.some((pf) => brandName.includes(pf)));
  if (hasBrandInQuery) {
    score += 350; // Massively boost products from the explicitly searched brand!
  } else if (brandName && brandName.includes(lowerPhrase)) {
    score += 150;
  }

  // 3. Category match (handles singular/plural category names like "Lipsticks" when searching "lipstick" or "lipsticks")
  const catTokens = catName ? catName.split(" ").filter(Boolean) : [];
  const hasCategoryMatch = Boolean(
    catName &&
      (phraseForms.some((pf) => pf.length >= 3 && (catName === pf || catName.includes(pf) || pf.includes(catName))) ||
        queryTokens.some((qt) =>
          getTokenStemVariants(qt).some((st) => st.length >= 3 && catTokens.some((ct) => ct === st || ct.includes(st)))
        ))
  );
  if (hasCategoryMatch) {
    score += 220;
  }

  // 4. Token-level matching & IDF weighting
  let matchedCount = 0;
  let allNumericMatched = true;

  for (const token of queryTokens) {
    const isNum = /^\d+$/.test(token);
    const isGeneric = COMMON_GENERIC_WORDS.has(token);
    const { words: stemAndAliases } = getFuzzyVariantsForToken(token);

    if (titleTokens.has(token) || stemAndAliases.some((w) => titleTokens.has(w))) {
      matchedCount++;
      if (isNum) {
        score += 250; // Exact shade/number match!
      } else if (isGeneric) {
        score += 110; // Title match for product type (must beat category-only / related fallback!)
      } else {
        score += 150; // High weight for distinct words (handaiyan, cerave, mocha)
      }
    } else if (normTitle.includes(token) || stemAndAliases.some((w) => w.length >= 3 && normTitle.includes(w))) {
      matchedCount++;
      score += isNum ? 150 : (isGeneric ? 90 : 110);
    } else {
      // Check 0-padded for numbers (e.g. 3 vs 03)
      if (isNum) {
        const padded = token.length === 1 ? `0${token}` : (token.startsWith("0") ? token.slice(1) : null);
        if (padded && (titleTokens.has(padded) || normTitle.includes(padded))) {
          matchedCount++;
          score += 200;
          continue;
        } else {
          allNumericMatched = false;
        }
      }

      // Check Levenshtein on words in title
      let foundVariant = false;
      if (token.length >= 4) {
        for (const tw of titleTokens) {
          if (tw.length >= 3 && Math.abs(tw.length - token.length) <= 2) {
            const dist = levenshteinDistance(token, tw);
            if (dist <= 2) {
              score += Math.max(15, 50 - dist * 15);
              matchedCount++;
              foundVariant = true;
              break;
            }
          }
        }
      }

      // Check brand / category match for token
      if (!foundVariant && brandName && stemAndAliases.some((w) => w.length >= 2 && brandName.includes(w))) {
        score += 80;
        matchedCount++;
        foundVariant = true;
      }
      if (!foundVariant && catName && stemAndAliases.some((w) => w.length >= 3 && catName.includes(w))) {
        score += 65;
        matchedCount++;
      }
    }

    // Match in description
    if (desc.includes(token)) {
      score += 10;
    }
  }

  // 4b. Related beauty synonym group match (only boosts items that did not already match all tokens directly)
  const relatedTerms = getRelatedTermsForPhrase(lowerPhrase, queryTokens);
  let hasRelatedMatch = false;
  if (relatedTerms.length > 0 && matchedCount < queryTokens.length) {
    for (const rt of relatedTerms) {
      if (normTitle.includes(rt) || catName.includes(rt)) {
        hasRelatedMatch = true;
        score += 40;
        break;
      }
    }
  }

  // 5. Query Coverage Ratio
  if (queryTokens.length > 0) {
    const ratio = matchedCount / queryTokens.length;
    if (ratio === 1) {
      score += 400; // ALL tokens matched!
    } else if (ratio >= 0.75) {
      score += 150;
    } else if (ratio >= 0.5) {
      score += 50;
    }
  }

  // 6. Shade number penalty
  // If the query explicitly asked for a number (e.g. 3), but product has a DIFFERENT number
  const qNumbers = queryTokens.filter((t) => /^\d+$/.test(t));
  if (qNumbers.length > 0 && !allNumericMatched) {
    score -= 100;
  }

  const hasIntentMatch =
    matchedCount > 0 ||
    hasBrandInQuery ||
    hasCategoryMatch ||
    hasRelatedMatch ||
    normTitle === lowerPhrase ||
    phraseForms.some((pf) => normTitle.includes(pf)) ||
    (normTitle.length >= 5 && lowerPhrase.includes(normTitle));

  if (!hasIntentMatch) {
    return 0; // Pure 0 score if none of the query tokens, phrases, brands, or categories matched
  }

  // 7. Stock status bonus (in-stock items strongly rank above out-of-stock among relevant items)
  if (product.inStock) {
    score += 120;
  }
  if (product.isFeatured) {
    score += 5;
  }

  return score;
}

// ---------------------------------------------------------------------------
// LIGHTNING IN-MEMORY SEARCH CATALOG & QUERY RESULT CACHE
// Delivers sub-10ms search responses across the entire product catalog
// ---------------------------------------------------------------------------
let searchCatalogCache = null;
let searchCatalogTimestamp = 0;
const CATALOG_TTL_MS = 4 * 60 * 1000; // 4 minutes TTL
let isRefreshingCatalog = false;
let inFlightWarmPromise = null;

// Query memoization cache: Map<cacheKey, rankedProducts>
const queryResultCache = new Map();
const MAX_QUERY_CACHE = 500;

/**
 * Invalidate in-memory caches when products are created, updated, or deleted
 */
export function invalidateSearchCatalog() {
  searchCatalogCache = null;
  searchCatalogTimestamp = 0;
  queryResultCache.clear();
}

/**
 * Loads or returns cached product catalog in memory with stale-while-revalidate background refresh
 */
export async function warmOrGetSearchCatalog(Product) {
  const now = Date.now();
  if (searchCatalogCache && now - searchCatalogTimestamp < CATALOG_TTL_MS) {
    return searchCatalogCache;
  }

  // Resolve Product model if not explicitly passed
  let ActiveProduct = Product;
  if (!ActiveProduct) {
    try {
      const models = await import("./models.js");
      ActiveProduct = models.Product;
    } catch (e) {
      console.error("Failed to load Product model in searchEngine:", e);
    }
  }

  if (!ActiveProduct) {
    return searchCatalogCache || [];
  }

  // Stale-while-revalidate: if stale cache exists, return it immediately and refresh in background!
  if (searchCatalogCache && !isRefreshingCatalog) {
    isRefreshingCatalog = true;
    ActiveProduct.find({})
      .select('name offerPrice originalPrice image images brand category inStock stockQuantity stockStatus isFeatured isTrending isNewArrival campusDiscountPct rating reviewCount wholesalePrice resellerPrice isSlider')
      .populate('category', 'name ancestors slug')
      .populate('brand', 'name slug')
      .lean()
      .then((fresh) => {
        searchCatalogCache = fresh;
        searchCatalogTimestamp = Date.now();
        queryResultCache.clear();
      })
      .catch((err) => console.error('Background search catalog refresh error:', err))
      .finally(() => {
        isRefreshingCatalog = false;
      });
    return searchCatalogCache;
  }

  // Cold start: deduplicate concurrent initial loads so simultaneous requests share 1 DB query
  if (!inFlightWarmPromise) {
    inFlightWarmPromise = ActiveProduct.find({})
      .select('name offerPrice originalPrice image images brand category inStock stockQuantity stockStatus isFeatured isTrending isNewArrival campusDiscountPct rating reviewCount wholesalePrice resellerPrice isSlider')
      .populate('category', 'name ancestors slug')
      .populate('brand', 'name slug')
      .lean()
      .then((docs) => {
        searchCatalogCache = docs;
        searchCatalogTimestamp = Date.now();
        return searchCatalogCache;
      })
      .finally(() => {
        inFlightWarmPromise = null;
      });
  }

  return inFlightWarmPromise;
}

/**
 * Ultra-fast in-memory product search with typo tolerance and relevance ranking
 */
export async function searchProductsFast(
  productOrSearch,
  rawSearchOrOptions,
  maybeOptions = {}
) {
  let ActiveProduct = null;
  let rawSearch = "";
  let options = {};

  if (typeof productOrSearch === "string") {
    rawSearch = productOrSearch;
    options = (typeof rawSearchOrOptions === "object" && rawSearchOrOptions !== null) ? rawSearchOrOptions : {};
  } else {
    ActiveProduct = productOrSearch;
    rawSearch = typeof rawSearchOrOptions === "string" ? rawSearchOrOptions : "";
    options = (typeof maybeOptions === "object" && maybeOptions !== null) ? maybeOptions : {};
  }

  const {
    isAdmin = false,
    page = 1,
    limit = 24,
    isPaginated = false,
    brand = null,
    category = null,
    type = null,
    collection = null,
    excludeId = null,
    minPrice = null,
    maxPrice = null,
    sortBy = null,
  } = options;

  const parsed = cleanSearchTerm(rawSearch);
  const cleanPhrase = parsed.cleanPhrase;
  const searchTokens = parsed.tokens;
  const meaningfulTokens = parsed.meaningfulTokens;

  if (!cleanPhrase && meaningfulTokens.length === 0) {
    return { products: [], total: 0, totalPages: 1, currentPage: page, limit };
  }

  const normalizedQuery = cleanPhrase;
  const filterKey = `${normalizedQuery}__${isAdmin ? "adm" : "usr"}__${brand || ""}__${category || ""}__${type || ""}__${collection || ""}__${minPrice ?? ""}__${maxPrice ?? ""}__${sortBy || ""}`;

  let rankedCandidates = queryResultCache.get(filterKey);

  if (!rankedCandidates) {
    let matches = [];

    // Always use the full deterministic in-memory catalog (warms once per instance, zero partial-cache mismatch across serverless invocations!)
    const catalog = await warmOrGetSearchCatalog(ActiveProduct);

    if (catalog && catalog.length > 0) {
      const tokenVariantGroups = meaningfulTokens.map((t) => {
        const { words } = getFuzzyVariantsForToken(t);
        return Array.from(new Set(words.map((w) => w.toLowerCase()).filter(Boolean)));
      });

      const phraseVariants = Array.from(
        new Set([normalizedQuery, ...getTokenStemVariants(normalizedQuery)].filter(Boolean))
      );

      const relatedTerms = getRelatedTermsForPhrase(normalizedQuery, meaningfulTokens);
      const flatVariants = new Set([...phraseVariants, ...relatedTerms]);
      for (const grp of tokenVariantGroups) {
        for (const w of grp) flatVariants.add(w);
      }
      const variantList = Array.from(flatVariants);

      const brandLower = brand ? String(brand).toLowerCase().trim() : null;
      const catLower = category ? String(category).toLowerCase().trim() : null;
      const colLower = collection ? String(collection).toLowerCase().trim() : null;

      for (let i = 0; i < catalog.length; i++) {
        const p = catalog[i];

        if (excludeId && String(p._id) === String(excludeId)) continue;

        if (brandLower) {
          const pBrandName = (p.brand?.name || "").toLowerCase();
          const pBrandSlug = (p.brand?.slug || "").toLowerCase();
          const pBrandId = String(p.brand?._id || p.brand || "").toLowerCase();
          if (pBrandId !== brandLower && pBrandSlug !== brandLower && !pBrandName.includes(brandLower)) {
            continue;
          }
        }

        if (catLower) {
          const pCatName = (p.category?.name || "").toLowerCase();
          const pCatSlug = (p.category?.slug || "").toLowerCase();
          const pCatId = String(p.category?._id || p.category || "").toLowerCase();
          if (pCatId !== catLower && pCatSlug !== catLower && !pCatName.includes(catLower)) {
            continue;
          }
        }

        if (colLower) {
          const pNameLower = (p.name || "").toLowerCase();
          if (colLower.includes("combo") && !pNameLower.includes("combo")) continue;
          if (colLower.includes("clearance") && !pNameLower.includes("clearance") && !p.isFeatured) continue;
          if (colLower.includes("flash") && !pNameLower.includes("flash") && !p.isFeatured) continue;
        }

        if (type) {
          if (type === "campus15" || type === "max-discount") {
            if ((p.campusDiscountPct || 0) < 15) continue;
          } else if (type === "featured" && !p.isFeatured) {
            continue;
          } else if (type === "trending" && !p.isTrending) {
            continue;
          } else if (type === "new" && !p.isNewArrival) {
            continue;
          } else if (type === "slider" && !p.isSlider) {
            continue;
          }
        }

        if (minPrice !== null && !isNaN(minPrice)) {
          const pPrice = Number(p.offerPrice || p.price || 0);
          if (pPrice < minPrice) continue;
        }
        if (maxPrice !== null && !isNaN(maxPrice)) {
          const pPrice = Number(p.offerPrice || p.price || 0);
          if (pPrice > maxPrice) continue;
        }

        const normPName = normalize(p.name);
        const bName = normalize(p.brand?.name || (typeof p.brand === "string" ? p.brand : ""));
        const cName = normalize(p.category?.name || (typeof p.category === "string" ? p.category : ""));
        const combinedHaystack = `${normPName} ${bName} ${cName}`;

        let matched = false;

        // 1. Exact phrase or stem phrase match
        if (cleanPhrase && phraseVariants.some((pv) => combinedHaystack.includes(pv))) {
          matched = true;
        } else if (
          tokenVariantGroups.length > 0 &&
          tokenVariantGroups.every((grp) => grp.some((w) => combinedHaystack.includes(w)))
        ) {
          // 2. All query tokens matched (via singular/plural/alias)
          matched = true;
        } else if (
          tokenVariantGroups.length === 1 &&
          variantList.some((v) => v.length >= 3 && combinedHaystack.includes(v))
        ) {
          // 3. Single-keyword / category search also includes related beauty terms (e.g. lipsticks -> lip tint/gloss/crayon)
          matched = true;
        } else if (
          tokenVariantGroups.length >= 2 &&
          tokenVariantGroups.some((grp) => grp.some((w) => w.length >= 3 && combinedHaystack.includes(w)))
        ) {
          // 4. Multi-word partial fallback (scored lower than full matches in scoreProductRelevance)
          matched = true;
        } else if (cleanPhrase && cleanPhrase.length >= 4) {
          // 5. Fuzzy 1-2 typo fallback across title words when exact substring didn't hit
          const titleWords = normPName.split(" ");
          for (const tw of titleWords) {
            if (tw.length >= 4 && Math.abs(tw.length - normalizedQuery.length) <= 2) {
              if (levenshteinDistance(normalizedQuery, tw) <= (normalizedQuery.length >= 6 ? 2 : 1)) {
                matched = true;
                break;
              }
            }
          }
        }

        if (matched) {
          matches.push(p);
        }
      }
    }

    // Rank candidates by Google-like relevance score
    for (let i = 0; i < matches.length; i++) {
      matches[i]._score = scoreProductRelevance(matches[i], cleanPhrase, searchTokens, meaningfulTokens);
    }
    // Filter out completely irrelevant items (score <= 0)
    matches = matches.filter((p) => (p._score || 0) > 0);

    if (sortBy === "price_asc") {
      matches.sort((a, b) => {
        const stockA = a.inStock !== false && (a.stockQuantity === undefined || a.stockQuantity > 0) ? 1 : 0;
        const stockB = b.inStock !== false && (b.stockQuantity === undefined || b.stockQuantity > 0) ? 1 : 0;
        if (stockB !== stockA) return stockB - stockA;
        return (Number(a.offerPrice) || 0) - (Number(b.offerPrice) || 0);
      });
    } else if (sortBy === "price_desc") {
      matches.sort((a, b) => {
        const stockA = a.inStock !== false && (a.stockQuantity === undefined || a.stockQuantity > 0) ? 1 : 0;
        const stockB = b.inStock !== false && (b.stockQuantity === undefined || b.stockQuantity > 0) ? 1 : 0;
        if (stockB !== stockA) return stockB - stockA;
        return (Number(b.offerPrice) || 0) - (Number(a.offerPrice) || 0);
      });
    } else {
      matches.sort((a, b) => (b._score || 0) - (a._score || 0));
    }

    rankedCandidates = matches;

    // Save to query cache with LRU eviction
    if (queryResultCache.size >= MAX_QUERY_CACHE) {
      const oldestKey = queryResultCache.keys().next().value;
      queryResultCache.delete(oldestKey);
    }
    queryResultCache.set(filterKey, rankedCandidates);
  }

  // Sanitize fields if not admin
  const sanitized = isAdmin
    ? rankedCandidates
    : rankedCandidates.map((p) => {
        if (!p.purchasePrice) return p;
        const { purchasePrice, ...rest } = p;
        return rest;
      });

  const total = sanitized.length;
  const skip = (page - 1) * limit;
  const products = isPaginated ? sanitized.slice(skip, skip + limit) : sanitized.slice(0, limit);

  return {
    products,
    total,
    totalPages: Math.ceil(total / limit) || 1,
    currentPage: page,
    limit,
  };
}
