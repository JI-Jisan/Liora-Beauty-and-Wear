import puppeteer from 'puppeteer-core';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIR = path.resolve(__dirname, '..');

// Load client/.env.local if present and not already set in environment (for local scheduled runs)
const envPath = path.join(CLIENT_DIR, '.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx > 0) {
      const k = trimmed.slice(0, eqIdx).trim();
      const v = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

function getChromeExecutable() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const possiblePaths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium'
  ];
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p;
  }
  return process.platform === 'win32'
    ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
    : '/usr/bin/google-chrome';
}

const CHROME_PATH = getChromeExecutable();
const CONCURRENCY = Number(process.env.CONCURRENCY) || 3;
const MAX_PAGES_PER_TAB = 25;
const BLOCKED_TRACKER_DOMAINS = [
  'googletagmanager.com',
  'google-analytics.com',
  'connect.facebook.net',
  'doubleclick.net',
  'clarity.ms',
  'hotjar.com',
  'tawk.to',
  'crisp.chat',
  'analytics.tiktok.com',
  'snap.licdn.com',
];
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

const URI =
  process.env.MONGO_URI ||
  process.env.MONGODB_URI ||
  'mongodb://jisan_trends:liora889@ac-2e905xv-shard-00-00.6nzddbx.mongodb.net:27017,ac-2e905xv-shard-00-01.6nzddbx.mongodb.net:27017,ac-2e905xv-shard-00-02.6nzddbx.mongodb.net:27017/jisantrends?ssl=true&replicaSet=atlas-12gikm-shard-0&authSource=admin&retryWrites=true&w=majority';

/** Strip expiry dates, country origin tags, and decorative punctuation so variants match reliably */
function stripMetadata(str) {
  return (str || '')
    .toLowerCase()
    .replace(/skin\s+o\b/g, 'skino')
    .replace(/\[\s*\d{1,2}\s*[/.-]\s*\d{1,4}(?:\s*[/.-]\s*\d{2,4})?\s*\]/g, ' ')
    .replace(/\(\s*exp[^)]*\)/gi, ' ')
    .replace(/\|\s*\(\s*exp[^)]*\)/gi, ' ')
    .replace(/\bexp\s*[:.\-]?\s*\d{1,2}[./\-]\d{1,2}(?:[./\-]\d{2,4})?/gi, ' ')
    .replace(/\(\s*(?:bd|uk|usa|us|india|in|korea|south\s+korea|france|japan|thailand|china|uae)\s*\)/gi, ' ')
    .replace(/\{\s*(?:bd|uk|usa|us|india|in|korea)\s*\}/gi, ' ')
    .replace(/·\s*(?:bangladesh|south\s+korea|india|uk|usa)/gi, ' ')
    .trim();
}

function cleanStr(str) {
  return stripMetadata(str)
    .replace(/[^a-z0-9]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

function cleanTokens(str) {
  return stripMetadata(str)
    .replace(/[^a-z0-9]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeTitle(str) {
  return stripMetadata(str)
    .replace(/[\s\-_–—|:·]+/g, ' ')
    .trim();
}

const COMBO_WORDS = new Set(['combo', 'set', 'kit', 'pack', 'bundle', 'duo', 'trio', 'free', 'with', 'plus', 'pcs', 'piece', 'pieces']);

function extractMeasures(tokens) {
  return tokens.filter((t) => /^\d+(?:ml|gm|g|mg|kg|oz|l|pcs|pc)$/.test(t));
}

function hasComboMismatch(tokensA, tokensB) {
  const hasA = tokensA.some((t) => COMBO_WORDS.has(t));
  const hasB = tokensB.some((t) => COMBO_WORDS.has(t));
  if (hasA !== hasB) return true;

  // Guard against a single product matching a multi-item title containing a different product type added on
  const extraB = tokensB.filter((t) => !tokensA.includes(t));
  const extraA = tokensA.filter((t) => !tokensB.includes(t));
  const forbiddenExtras = new Set(['cream', 'serum', 'cleanser', 'toner', 'lotion', 'wash', 'gel', 'mask', 'sunscreen', 'balm', 'oil', 'shampoo', 'conditioner']);
  if (extraB.some((t) => forbiddenExtras.has(t)) || extraA.some((t) => forbiddenExtras.has(t))) {
    return true;
  }

  // Guard against conflicting volume/weight tokens (e.g. 17ml vs 17ml+25gm or 50ml vs 100ml)
  const mA = extractMeasures(tokensA);
  const mB = extractMeasures(tokensB);
  if (mA.length > 0 && mB.length > 0) {
    const sA = new Set(mA);
    const sB = new Set(mB);
    if (mA.some((m) => !sB.has(m)) || mB.some((m) => !sA.has(m))) {
      return true;
    }
  }
  return false;
}

async function setupBrowserPage(browser) {
  const p = await browser.newPage();
  p.setDefaultNavigationTimeout(35000);
  p.setDefaultTimeout(35000);
  await p.setUserAgent(USER_AGENT);
  await p.setViewport({ width: 1366, height: 768 });
  await p.setRequestInterception(true);
  p.on('request', (req) => {
    try {
      const rType = req.resourceType();
      const url = req.url().toLowerCase();
      if (['image', 'font', 'media', 'stylesheet'].includes(rType)) {
        req.abort().catch(() => {});
        return;
      }
      if (BLOCKED_TRACKER_DOMAINS.some((d) => url.includes(d))) {
        req.abort().catch(() => {});
        return;
      }
      req.continue().catch(() => {});
    } catch {
      // Request may already be handled if frame detached mid-flight
    }
  });
  return p;
}

async function launchCrawlerBrowser() {
  return puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-blink-features=AutomationControlled',
      '--js-flags=--max-old-space-size=512'
    ]
  });
}

async function inspectShopPage(page, pageNum) {
  const pageUrl = `https://www.ogerio.com/shopbd/page/${pageNum}/`;
  const res = await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const status = res ? res.status() : 0;
  if (status === 404) {
    return { status: 404, items: [], isBlocked: false };
  }
  const data = await page.evaluate(() => {
    const title = (document.title || '').toLowerCase();
    const bodyText = (document.body?.innerText || '').toLowerCase();
    const isBlocked =
      title.includes('just a moment') ||
      title.includes('attention required') ||
      bodyText.includes('verify you are human') ||
      bodyText.includes('enable javascript and cookies to continue');

    const cards = document.querySelectorAll('.product-card');
    const items = Array.from(cards).map((c) => {
      const a = c.querySelector('.product-name');
      const itemTitle = a ? a.innerText.trim() : '';
      const url = a ? a.href : '';
      const stockEl = c.querySelector('.product-stock');
      const cardText = (c.innerText || '').toLowerCase();
      const cardClass = (c.className || '').toLowerCase();
      const stockClass = (stockEl?.className || '').toLowerCase();
      const stockText = (stockEl?.innerText || '').toLowerCase();

      const isOutOfStock =
        stockClass.includes('outofstock') ||
        stockClass.includes('out-of-stock') ||
        stockClass.includes('stock-out') ||
        cardClass.includes('outofstock') ||
        cardClass.includes('out-of-stock') ||
        stockText.includes('out of stock') ||
        stockText.includes('sold out') ||
        /\bout\s+of\s+stock\b/.test(cardText);

      const priceEl = c.querySelector('.product-price');
      const priceText = priceEl ? priceEl.innerText.replace(/[^\d]/g, '') : '';
      return {
        title: itemTitle,
        url,
        price: priceText ? parseInt(priceText, 10) : null,
        isOutOfStock
      };
    });
    return { items, isBlocked };
  });
  return { status, items: data.items, isBlocked: data.isBlocked };
}

/** Dynamically find the exact last valid page of /shopbd/ via binary search */
async function discoverTotalPages(page) {
  if (process.env.TOTAL_PAGES) {
    return Number(process.env.TOTAL_PAGES);
  }
  // Check page 1 first to ensure Ogerio is reachable & not blocked
  const first = await inspectShopPage(page, 1);
  if (first.isBlocked || first.items.length === 0) {
    throw new Error(`Ogerio /shopbd/page/1 returned blocked=${first.isBlocked}, status=${first.status}, items=${first.items.length}`);
  }

  let lo = 1;
  let hi = 360;
  // Expand upper bound if Ogerio grew past 360 pages
  while (true) {
    const probe = await inspectShopPage(page, hi);
    if (probe.status === 200 && probe.items.length > 0) {
      lo = hi;
      hi += 80;
      if (hi > 1000) break;
    } else {
      break;
    }
  }

  let lastValid = lo;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const probe = await inspectShopPage(page, mid);
    if (probe.status === 200 && probe.items.length > 0) {
      lastValid = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return lastValid;
}

/** Fetch product-sitemap*.xml URLs for fallback lookup of items omitted from /shopbd/ */
async function fetchSitemapUrls(page) {
  const urls = [];
  for (let i = 1; i <= 30; i++) {
    try {
      const res = await page.goto(`https://www.ogerio.com/product-sitemap${i}.xml`, {
        waitUntil: 'domcontentloaded',
        timeout: 20000
      });
      if (!res || res.status() !== 200) break;
      const html = await page.evaluate(() => document.documentElement.innerHTML);
      const found = Array.from(html.matchAll(/<loc>(https:\/\/www\.ogerio\.com\/[^<]+)<\/loc>/g)).map((m) => m[1]);
      if (found.length === 0) break;
      urls.push(...found);
    } catch {
      break;
    }
  }
  return Array.from(new Set(urls));
}

async function inspectSingleProductPage(page, url) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const status = res ? res.status() : 0;
  if (status === 404) return { status: 404, title: '', isOutOfStock: true };
  if (status >= 400 || status === 0) return { status, title: '', isOutOfStock: null };

  const info = await page.evaluate(() => {
    const h1 = document.querySelector('h1.product_title, h1')?.innerText?.trim() || '';
    const stockEl = document.querySelector('.summary .product-stock, .summary .stock, form.cart .stock, .product-stock');
    const stockClass = (stockEl?.className || '').toLowerCase();
    const stockText = (stockEl?.innerText || '').toLowerCase();
    const outBadge = document.querySelector('.summary .out-of-stock, div.product.outofstock');
    const isBlocked = (document.title || '').toLowerCase().includes('just a moment');
    const isOutOfStock =
      !!outBadge ||
      stockClass.includes('outofstock') ||
      stockClass.includes('out-of-stock') ||
      stockText.includes('out of stock');
    return { h1, isOutOfStock, isBlocked };
  });
  if (info.isBlocked || !info.h1) return { status, title: '', isOutOfStock: null };
  return { status, title: info.h1, isOutOfStock: info.isOutOfStock };
}

function buildLookupIndex(liveEntries) {
  const exactMap = new Map();
  const normMap = new Map();
  const cleanMap = new Map();
  const tokenList = [];

  for (const [title, item] of liveEntries) {
    exactMap.set(title, item);
    const norm = normalizeTitle(title);
    if (!normMap.has(norm)) normMap.set(norm, item);
    const clean = cleanStr(title);
    if (!cleanMap.has(clean)) cleanMap.set(clean, item);
    const tokens = cleanTokens(title);
    tokenList.push({ title, item, tokenSet: new Set(tokens), tokenArr: tokens });
  }
  return { exactMap, normMap, cleanMap, tokenList };
}

function findProductMatch(name, index) {
  const { exactMap, normMap, cleanMap, tokenList } = index;
  let match = exactMap.get(name) || normMap.get(normalizeTitle(name)) || cleanMap.get(cleanStr(name));
  if (match) return match;

  const pTokens = cleanTokens(name);
  if (pTokens.length >= 3) {
    const candidates = tokenList
      .filter((t) => pTokens.every((tok) => t.tokenSet.has(tok)) && !hasComboMismatch(pTokens, t.tokenArr))
      .sort((a, b) => a.tokenArr.length - b.tokenArr.length);
    if (candidates.length > 0) return candidates[0].item;
  }

  const pSet = new Set(pTokens);
  const reverseCandidates = tokenList
    .filter((t) => t.tokenArr.length >= 3 && t.tokenArr.every((tok) => pSet.has(tok)) && !hasComboMismatch(pTokens, t.tokenArr))
    .sort((a, b) => b.tokenArr.length - a.tokenArr.length);
  if (reverseCandidates.length > 0) return reverseCandidates[0].item;

  return null;
}

async function main() {
  const startTime = Date.now();
  console.log('================================================================');
  console.log('⚡ 100% LIVE OGERIO CRAWL & DATABASE STOCK SYNCHRONIZATION');
  console.log('================================================================\n');

  let browser = await launchCrawlerBrowser();
  let relaunchPromise = null;

  async function ensureBrowser() {
    if (browser && browser.connected) return browser;
    if (!relaunchPromise) {
      relaunchPromise = (async () => {
        try {
          if (browser) await browser.close().catch(() => {});
        } catch {}
        browser = await launchCrawlerBrowser();
        return browser;
      })().finally(() => {
        relaunchPromise = null;
      });
    }
    return relaunchPromise;
  }

  async function createFreshPage(oldPage = null) {
    if (oldPage) {
      try {
        if (!oldPage.isClosed()) await oldPage.close().catch(() => {});
      } catch {}
    }
    const activeBrowser = await ensureBrowser();
    return setupBrowserPage(activeBrowser);
  }

  const pages = await Promise.all(Array.from({ length: CONCURRENCY }, () => setupBrowserPage(browser)));

  console.log('🔍 Discovering live /shopbd/ pagination range...');
  const totalPages = await discoverTotalPages(pages[0]);
  console.log(`📡 Scanning pages 1 to ${totalPages} with ${CONCURRENCY} parallel Chrome workers...\n`);

  const queue = [];
  for (let i = 1; i <= totalPages; i++) queue.push(i);

  const liveOgerioMap = new Map(); // title -> { title, url, price, isOutOfStock }
  const failedPages = [];
  let completedPages = 0;

  async function worker(tabIndex) {
    let p = pages[tabIndex];
    let pagesOnCurrentTab = 0;

    while (queue.length > 0) {
      const pageNum = queue.shift();
      if (!pageNum) break;

      // Periodically recycle each tab to avoid renderer memory leaks & frame detachments
      if (pagesOnCurrentTab >= MAX_PAGES_PER_TAB || !p || p.isClosed()) {
        p = await createFreshPage(p);
        pages[tabIndex] = p;
        pagesOnCurrentTab = 0;
      }

      let retries = 3;
      let ok = false;

      while (retries >= 0 && !ok) {
        try {
          const result = await inspectShopPage(p, pageNum);
          pagesOnCurrentTab++;

          if (result.status === 404) {
            ok = true;
            break;
          }

          if (result.isBlocked || result.status >= 400 || result.status === 0 || (result.items.length === 0 && pageNum < totalPages)) {
            throw new Error(`Incomplete/blocked response (status=${result.status}, blocked=${result.isBlocked}, cards=${result.items.length})`);
          }

          for (const item of result.items) {
            if (item.title) {
              liveOgerioMap.set(item.title, item);
            }
          }

          completedPages++;
          if (completedPages % 30 === 0 || completedPages === totalPages) {
            console.log(`[Crawl Progress] Completed ${completedPages}/${totalPages} pages | Found ${liveOgerioMap.size} live items`);
          }
          ok = true;
        } catch (e) {
          retries--;
          const msg = e?.message || '';
          const shouldRecreateTab =
            !p ||
            p.isClosed() ||
            /detached|target closed|session closed|protocol error|execution context|crashed|disconnected/i.test(msg);

          if (shouldRecreateTab) {
            try {
              p = await createFreshPage(p);
              pages[tabIndex] = p;
              pagesOnCurrentTab = 0;
            } catch {
              // Ignore recovery failure and let retry loop handle it
            }
          }

          if (retries < 0) {
            failedPages.push(pageNum);
            console.error(`[Worker ${tabIndex + 1}] Failed page ${pageNum}: ${msg}`);
          } else {
            await new Promise((r) => setTimeout(r, 1200 * (3 - retries)));
          }
        }
      }
    }
  }

  await Promise.all(pages.map((_, i) => worker(i)));

  // Sequential rescue pass for any transiently failed pages (using a fresh recovered tab)
  if (failedPages.length > 0) {
    console.log(`\n🔁 Retrying ${failedPages.length} failed pages sequentially...`);
    const stillFailed = [];
    let rescuePage = await createFreshPage(null);
    for (const pageNum of failedPages) {
      let rescued = false;
      for (let attempt = 0; attempt < 2 && !rescued; attempt++) {
        try {
          await new Promise((r) => setTimeout(r, 1000));
          const result = await inspectShopPage(rescuePage, pageNum);
          if (!result.isBlocked && result.status === 200 && result.items.length > 0) {
            for (const item of result.items) {
              if (item.title) liveOgerioMap.set(item.title, item);
            }
            completedPages++;
            rescued = true;
          } else if (result.status === 404) {
            rescued = true;
          }
        } catch {
          rescuePage = await createFreshPage(rescuePage).catch(() => rescuePage);
        }
      }
      if (!rescued) stillFailed.push(pageNum);
    }
    if (rescuePage && !rescuePage.isClosed()) await rescuePage.close().catch(() => {});
    failedPages.length = 0;
    failedPages.push(...stillFailed);
  }

  if (failedPages.length > Math.max(10, totalPages * 0.05) || liveOgerioMap.size < 2000) {
    await (await ensureBrowser()).close().catch(() => {});
    throw new Error(
      `Aborting sync to protect DB: too few items scraped (${liveOgerioMap.size}) or too many failed pages (${failedPages.length}/${totalPages}).`
    );
  }

  // Connect to MongoDB and build initial index
  console.log('\nConnecting to LIORA MongoDB...');
  await mongoose.connect(URI);
  console.log(`✅ Connected to MongoDB (${mongoose.connection.name}).`);

  const db = mongoose.connection;
  const ProductCol = db.collection('products');
  const BatchCol = db.collection('purchasebatches');
  const products = await ProductCol.find({}).toArray();
  console.log(`Loaded ${products.length} products from database.`);

  let index = buildLookupIndex(liveOgerioMap.entries());

  // Sitemap fallback for unmatched DB products (catches items omitted from /shopbd/ or slightly renamed)
  const unmatchedInitial = products.filter((p) => !findProductMatch(p.name || '', index));
  let sitemapChecked = 0;
  if (unmatchedInitial.length > 0) {
    console.log(`\n🔎 Checking Ogerio product sitemaps for ${unmatchedInitial.length} unmatched DB products...`);
    const sitemapTab = await createFreshPage(null);
    const sitemapUrls = await fetchSitemapUrls(sitemapTab);
    await sitemapTab.close().catch(() => {});
    if (sitemapUrls.length > 0) {
      const sitemapIndex = sitemapUrls.map((url) => {
        const slugPart = url.replace(/^https?:\/\/[^/]+\//, '').replace(/\/+$/, '');
        const tokens = cleanTokens(slugPart.replace(/-/g, ' '));
        return { url, tokenSet: new Set(tokens), tokens };
      });

      const directChecks = [];
      for (const p of unmatchedInitial) {
        const pTokens = cleanTokens(p.name || '').filter((t) => t.length >= 2);
        if (pTokens.length < 3) continue;
        // Match against URL slug when all meaningful DB tokens appear in slug
        const hit = sitemapIndex.find(
          (s) => s.tokens.length >= 3 && pTokens.every((t) => s.tokenSet.has(t)) && !hasComboMismatch(pTokens, s.tokens)
        );
        if (hit && !Array.from(liveOgerioMap.values()).some((v) => v.url === hit.url)) {
          directChecks.push({ product: p, url: hit.url });
        }
      }

      if (directChecks.length > 0) {
        console.log(`🌐 Verifying ${directChecks.length} direct Ogerio product URLs from sitemap...`);
        const checkQueue = [...directChecks];
        await Promise.all(
          Array.from({ length: Math.min(3, CONCURRENCY) }, async () => {
            let pTab = await createFreshPage(null);
            while (checkQueue.length > 0) {
              const job = checkQueue.shift();
              if (!job) break;
              try {
                const info = await inspectSingleProductPage(pTab, job.url);
                sitemapChecked++;
                if (info.isOutOfStock !== null) {
                  const keyTitle = info.title || job.product.name;
                  liveOgerioMap.set(keyTitle, {
                    title: keyTitle,
                    url: job.url,
                    price: null,
                    isOutOfStock: info.isOutOfStock
                  });
                }
              } catch {
                pTab = await createFreshPage(pTab).catch(() => pTab);
              }
            }
            if (pTab && !pTab.isClosed()) await pTab.close().catch(() => {});
          })
        );
        index = buildLookupIndex(liveOgerioMap.entries());
      }
    }
  }

  if (browser && browser.connected) {
    await browser.close().catch(() => {});
  }

  const crawlTime = ((Date.now() - startTime) / 1000).toFixed(1);
  console.log(`\n✅ Finished crawling Ogerio in ${crawlTime}s! Live catalog entries: ${liveOgerioMap.size} (sitemap verified: ${sitemapChecked})`);

  // Persist fresh snapshot locally in client/scripts/
  const backupPath = path.join(__dirname, 'scraped_live_ogerio.json');
  fs.writeFileSync(backupPath, JSON.stringify(Object.fromEntries(liveOgerioMap), null, 2), 'utf8');
  console.log(`💾 Saved fresh live crawl to ${backupPath}`);

  const allBatches = await BatchCol.find({}).toArray();
  const batchesByProduct = new Map();
  for (const b of allBatches) {
    const pid = b.product?.toString();
    if (!pid) continue;
    if (!batchesByProduct.has(pid)) batchesByProduct.set(pid, []);
    batchesByProduct.get(pid).push(b);
  }

  const now = new Date();
  const productBulkOps = [];
  const batchBulkOps = [];
  const newBatchesToInsert = [];

  let matchedInStockCount = 0;
  let matchedOutOfStockCount = 0;
  let unmatchedCount = 0;
  let changedToInStockCount = 0;
  let changedToOutOfStockCount = 0;
  const switchedToOutSamples = [];
  const switchedToInSamples = [];

  for (const p of products) {
    const name = p.name || '';
    const match = findProductMatch(name, index);

    if (!match) {
      unmatchedCount++;
      continue;
    }

    const ogerioInStock = !match.isOutOfStock;
    const currentInStock = p.inStock === true;
    const currentQty = p.stockQuantity ?? 0;
    const currentStatus = p.stockStatus || '';
    const pidStr = p._id.toString();
    const prodBatches = batchesByProduct.get(pidStr) || [];

    if (ogerioInStock) {
      matchedInStockCount++;
      const isAlready100 = currentInStock && currentQty === 100 && currentStatus === 'In Stock';

      if (!isAlready100) {
        changedToInStockCount++;
        if (switchedToInSamples.length < 15) switchedToInSamples.push(p.name);
        productBulkOps.push({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: {
                inStock: true,
                stockQuantity: 100,
                stockStatus: 'In Stock',
                updatedAt: now
              }
            }
          }
        });
      }

      if (prodBatches.length > 0) {
        const first = prodBatches[0];
        const pCost = Number(p.purchasePrice || p.buyingPrice || 0);
        const shouldSyncCost = pCost > 0 && Number(first.unitCost) !== pCost && (first.ownerName === 'Opening Stock' || ['Initial Stock', 'Stock Adjustment', 'Ogerio Import', 'Ogerio Wholesale', 'Ogerio Live Sync', 'Ogerio Stock Sync', '', null].includes(first.supplier ?? ''));
        if (first.remaining !== 100 || (first.qty || 0) < 100 || shouldSyncCost) {
          batchBulkOps.push({
            updateOne: {
              filter: { _id: first._id },
              update: {
                $set: {
                  remaining: 100,
                  qty: Math.max(first.qty || 0, 100),
                  ...(shouldSyncCost ? { unitCost: pCost } : {}),
                  updatedAt: now
                }
              }
            }
          });
        }
        for (let i = 1; i < prodBatches.length; i++) {
          if ((prodBatches[i].remaining || 0) !== 0) {
            batchBulkOps.push({
              updateOne: {
                filter: { _id: prodBatches[i]._id },
                update: { $set: { remaining: 0, updatedAt: now } }
              }
            });
          }
        }
      } else {
        newBatchesToInsert.push({
          product: p._id,
          productName: p.name || 'Product',
          qty: 100,
          remaining: 100,
          unitCost: Number(p.purchasePrice || p.buyingPrice || 0),
          purchaseDate: now,
          ownerName: 'Owner',
          locationName: 'Owner',
          supplier: 'Ogerio Live Sync',
          note: 'Set to 100 (Ogerio Live In Stock)',
          createdAt: now,
          updatedAt: now
        });
      }
    } else {
      matchedOutOfStockCount++;
      const isAlready0 = !currentInStock && currentQty === 0 && currentStatus === 'Out of Stock';

      if (!isAlready0) {
        changedToOutOfStockCount++;
        if (switchedToOutSamples.length < 15) switchedToOutSamples.push(p.name);
        productBulkOps.push({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: {
                inStock: false,
                stockQuantity: 0,
                stockStatus: 'Out of Stock',
                updatedAt: now
              }
            }
          }
        });
      }

      for (const b of prodBatches) {
        if ((b.remaining || 0) > 0) {
          batchBulkOps.push({
            updateOne: {
              filter: { _id: b._id },
              update: { $set: { remaining: 0, updatedAt: now } }
            }
          });
        }
      }
    }
  }

  console.log(`\nWriting ${productBulkOps.length} product updates to database...`);
  if (productBulkOps.length > 0) {
    const pResult = await ProductCol.bulkWrite(productBulkOps);
    console.log(`✅ Products updated: ${pResult.modifiedCount}`);
  }

  console.log(`Writing ${batchBulkOps.length} batch updates to database...`);
  if (batchBulkOps.length > 0) {
    const bResult = await BatchCol.bulkWrite(batchBulkOps);
    console.log(`✅ Batches updated: ${bResult.modifiedCount}`);
  }

  if (newBatchesToInsert.length > 0) {
    console.log(`Inserting ${newBatchesToInsert.length} new purchase batches...`);
    const insertResult = await BatchCol.insertMany(newBatchesToInsert);
    console.log(`✅ Inserted ${insertResult.insertedCount} new batches.`);
  }

  if (switchedToOutSamples.length > 0) {
    console.log('\n🔴 Sample products newly marked OUT OF STOCK:', switchedToOutSamples);
  }
  if (switchedToInSamples.length > 0) {
    console.log('\n🟢 Sample products newly marked IN STOCK:', switchedToInSamples);
  }

  const totalInStockDb = await ProductCol.countDocuments({ inStock: true });
  const totalOutOfStockDb = await ProductCol.countDocuments({ inStock: false });

  console.log('\n==========================================================');
  console.log('🎉 100% LIVE OGERIO SYNC COMPLETE');
  console.log('==========================================================');
  console.log(`📄 Ogerio Pages Crawled:            1..${totalPages} (failed: ${failedPages.length})`);
  console.log(`📦 Total Live Crawled from Ogerio:   ${liveOgerioMap.size}`);
  console.log(`🎯 Total DB Products Matched:        ${matchedInStockCount + matchedOutOfStockCount}`);
  console.log(`   🟢 Live Ogerio IN STOCK:          ${matchedInStockCount}`);
  console.log(`   🔴 Live Ogerio OUT OF STOCK:      ${matchedOutOfStockCount}`);
  console.log(`⚪ Unmatched Products (Untouched):    ${unmatchedCount}`);
  console.log('----------------------------------------------------------');
  console.log(`🔄 Newly Switched to IN STOCK (100): ${changedToInStockCount}`);
  console.log(`🔄 Newly Switched to OUT OF STOCK (0): ${changedToOutOfStockCount}`);
  console.log(`✅ Total Products Changed:           ${changedToInStockCount + changedToOutOfStockCount}`);
  console.log('----------------------------------------------------------');
  console.log(`📊 DB Stats Now:`);
  console.log(`   - In Stock:                       ${totalInStockDb}`);
  console.log(`   - Out of Stock:                   ${totalOutOfStockDb}`);
  console.log('==========================================================\n');

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('FATAL ERROR:', err);
  process.exit(1);
});
