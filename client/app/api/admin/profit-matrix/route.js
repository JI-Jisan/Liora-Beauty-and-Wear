import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db";
import { Product, Category, Brand } from "@/lib/models";
import { requireAdmin } from "@/lib/adminGuard";
import { calculateSafeCampusPrice } from "@/lib/campusPricingHelper";
import { syncProductBatchCost, syncActiveOrdersCost, syncActiveResellerOrdersPrice } from "@/lib/inventory";
import { invalidateSearchCatalog } from "@/lib/searchEngine";

export const runtime = "nodejs";

// 60-second lightweight in-memory cache so Profit Matrix search/filter responds in <5ms
let matrixCatalogCache = null;
let matrixCategoriesCache = null;
let matrixBrandsCache = null;
let matrixCacheTime = 0;
const MATRIX_CACHE_TTL_MS = 60 * 1000;

function normalizeSearchStr(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[-–—_.,:;!?'"()/\\|+]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function getCachedMatrixData() {
  const now = Date.now();
  if (matrixCatalogCache && matrixCategoriesCache && matrixBrandsCache && now - matrixCacheTime < MATRIX_CACHE_TTL_MS) {
    return {
      products: matrixCatalogCache,
      categories: matrixCategoriesCache,
      brands: matrixBrandsCache,
    };
  }

  const [rawProducts, allCategories, allBrands] = await Promise.all([
    Product.find({})
      .select("name slug image images category brand purchasePrice originalPrice offerPrice pre1111OfferPrice is1111Applied ogerioPrice wholesalePrice wholesaleMinQty resellerPrice campusDiscountPct stockQuantity stockStatus inStock")
      .populate("category", "name slug")
      .populate("brand", "name slug wholesaleMarginPct")
      .lean(),
    Category.find({ isActive: { $ne: false } }).select("name slug").sort({ name: 1 }).lean(),
    Brand.find({ isActive: { $ne: false } }).select("name slug wholesaleMarginPct").sort({ name: 1 }).lean(),
  ]);

  matrixCatalogCache = rawProducts.map((p) => ({
    ...p,
    _searchNorm: normalizeSearchStr(`${p.name || ""} ${p.brand?.name || ""} ${p.category?.name || ""}`),
    _nameNorm: normalizeSearchStr(p.name || ""),
  }));
  matrixCategoriesCache = allCategories;
  matrixBrandsCache = allBrands;
  matrixCacheTime = Date.now();

  return {
    products: matrixCatalogCache,
    categories: matrixCategoriesCache,
    brands: matrixBrandsCache,
  };
}

export async function GET(req) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search")?.trim() || "";
    const category = searchParams.get("category") || "all";
    const brand = searchParams.get("brand") || "all";
    const stockStatus = searchParams.get("stockStatus") || "all";
    const marginStatus = searchParams.get("marginStatus") || "all";
    const maxMargin = searchParams.get("maxMargin");
    const mode = searchParams.get("mode") || "retail"; // 'retail' | 'diu15' | 'student15' | 'wholesale' | 'reseller' | 'ogerio'
    const sortBy = searchParams.get("sortBy") || "profit_desc";
    const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
    const limit = Math.min(200, Math.max(10, parseInt(searchParams.get("limit") || "60", 10)));

    // 1. Load slim cached catalog (<5ms on subsequent searches/filters)
    const { products: cachedProducts, categories: allCategories, brands: allBrands } = await getCachedMatrixData();

    let catIdFilter = null;
    if (category && category !== "all") {
      if (mongoose.Types.ObjectId.isValid(category)) {
        catIdFilter = category;
      } else {
        const catDoc = allCategories.find((c) => c.name.toLowerCase() === category.toLowerCase());
        if (catDoc) catIdFilter = String(catDoc._id);
      }
    }

    let brandIdFilter = null;
    if (brand && brand !== "all") {
      if (mongoose.Types.ObjectId.isValid(brand)) {
        brandIdFilter = brand;
      } else {
        const brandDoc = allBrands.find(
          (b) => b.name.toLowerCase() === brand.toLowerCase() || (b.slug && b.slug.toLowerCase() === brand.toLowerCase())
        );
        if (brandDoc) brandIdFilter = String(brandDoc._id);
      }
    }

    const searchNorm = normalizeSearchStr(search);
    const searchTokens = searchNorm ? searchNorm.split(" ").filter(Boolean) : [];

    // 2. Fast in-memory filter across name/brand/category, category, brand, stock
    const rawProducts = cachedProducts.filter((p) => {
      if (catIdFilter && String(p.category?._id || p.category || "") !== catIdFilter) return false;
      if (brandIdFilter && String(p.brand?._id || p.brand || "") !== brandIdFilter) return false;

      const qty = Number(p.stockQuantity) || 0;
      if (stockStatus === "in_stock" && qty <= 5) return false;
      if (stockStatus === "low_stock" && (qty <= 0 || qty > 5)) return false;
      if (stockStatus === "out_of_stock" && qty > 0) return false;

      if (searchTokens.length > 0) {
        const hay = p._searchNorm || "";
        for (let i = 0; i < searchTokens.length; i++) {
          if (!hay.includes(searchTokens[i])) return false;
        }
      }
      return true;
    });

    // 3. Enrich products with Live Profit & Margin Calculations based on active mode
    let enriched = rawProducts.map((p) => {
      const purchasePrice = Number(p.purchasePrice) || 0;
      const originalPrice = Number(p.originalPrice) || Number(p.price) || 0;
      const offerPrice = Number(p.offerPrice) || Number(p.salePrice) || originalPrice;
      const ogerioPrice = Number(p.ogerioPrice) || 0;
      const stockQty = Number(p.stockQuantity) || 0;

      // Smart wholesale price fallback: if not set, cost + brand wholesale margin % (default 7%)
      const brandMargin = p.brand?.wholesaleMarginPct || 7;
      const wholesalePrice =
        Number(p.wholesalePrice) > 0
          ? Number(p.wholesalePrice)
          : Math.round(purchasePrice > 0 ? purchasePrice * (1 + brandMargin / 100) : offerPrice * 0.85);

      // Smart reseller price fallback: cost + 12% margin or offerPrice - 10%
      const resellerPrice =
        Number(p.resellerPrice) > 0
          ? Number(p.resellerPrice)
          : Math.round(purchasePrice > 0 ? purchasePrice * 1.12 : offerPrice * 0.9);

      const wholesaleMinQty = Number(p.wholesaleMinQty) || 3;
      const campusDiscountPct = Number(p.campusDiscountPct) || 15;

      // Determine effective selling price & channel details based on Mode
      let effectiveSellingPrice = offerPrice;
      let modeNote = "Regular Web Offer";

      if (mode === "diu15") {
        const safeRes = calculateSafeCampusPrice(offerPrice, purchasePrice, campusDiscountPct, 12);
        effectiveSellingPrice = safeRes.price;
        modeNote = `DIU15 (-${safeRes.discountPct}%)`;
      } else if (mode === "student15") {
        const safeRes = calculateSafeCampusPrice(offerPrice, purchasePrice, 15, 12);
        effectiveSellingPrice = safeRes.price;
        modeNote = `Student15 (-${safeRes.discountPct}%)`;
      } else if (mode === "wholesale") {
        effectiveSellingPrice = wholesalePrice;
        modeNote = `Wholesale (Min ${wholesaleMinQty} pcs)`;
      } else if (mode === "reseller") {
        effectiveSellingPrice = resellerPrice;
        modeNote = "Reseller Dropship";
      } else if (mode === "ogerio") {
        effectiveSellingPrice = offerPrice;
        modeNote = "Ogerio Comparison";
      }

      const unitProfit = effectiveSellingPrice - purchasePrice;
      const profitMarginPct =
        effectiveSellingPrice > 0 ? parseFloat(((unitProfit / effectiveSellingPrice) * 100).toFixed(1)) : 0;
      const markupPct = purchasePrice > 0 ? parseFloat(((unitProfit / purchasePrice) * 100).toFixed(1)) : 0;

      // Bundle wholesale profit
      const wholesaleBundleProfit = (wholesalePrice - purchasePrice) * wholesaleMinQty;

      // Competitor comparison (Ogerio)
      const ogerioDiff = ogerioPrice > 0 ? ogerioPrice - offerPrice : null;
      let competitorStatus = "none";
      if (ogerioPrice > 0) {
        if (offerPrice < ogerioPrice) competitorStatus = "cheaper"; // LIORA is cheaper!
        else if (offerPrice > ogerioPrice) competitorStatus = "expensive";
        else competitorStatus = "equal";
      }

      // Margin health status classification
      let marginHealth = "healthy"; // healthy (15% - 35%)
      if (purchasePrice === 0) {
        marginHealth = "no_cost"; // buying price not entered
      } else if (unitProfit <= 0) {
        marginHealth = "loss"; // zero or negative profit!
      } else if (profitMarginPct < 15) {
        marginHealth = "low"; // low profit (1-15%)
      } else if (profitMarginPct >= 35) {
        marginHealth = "high"; // high profit (35%+)
      }

      return {
        _id: p._id,
        name: p.name,
        slug: p.slug,
        image: p.image || (p.images && p.images[0]) || "",
        category: p.category ? { _id: p.category._id, name: p.category.name } : null,
        brand: p.brand ? { _id: p.brand._id, name: p.brand.name } : null,
        purchasePrice,
        originalPrice,
        offerPrice,
        pre1111OfferPrice: p.pre1111OfferPrice || null,
        is1111Applied: Boolean(p.is1111Applied),
        ogerioPrice,
        wholesalePrice,
        wholesaleMinQty,
        resellerPrice,
        campusDiscountPct,
        stockQuantity: stockQty,
        stockStatus: p.stockStatus || (stockQty > 5 ? "In Stock" : stockQty > 0 ? "Limited Stock" : "Out of Stock"),
        inStock: p.inStock,
        // Computed metrics for current active mode
        mode,
        modeNote,
        effectiveSellingPrice,
        unitProfit,
        profitMarginPct,
        markupPct,
        wholesaleBundleProfit,
        ogerioDiff,
        competitorStatus,
        marginHealth,
      };
    });

    // 4. Apply Margin Health & Custom Max Margin Filters
    if (marginStatus && marginStatus !== "all") {
      if (marginStatus === "under_10") {
        enriched = enriched.filter((p) => p.purchasePrice > 0 && p.profitMarginPct < 10);
      } else if (marginStatus === "under_5") {
        enriched = enriched.filter((p) => p.purchasePrice > 0 && p.profitMarginPct <= 5);
      } else {
        enriched = enriched.filter((p) => p.marginHealth === marginStatus);
      }
    }

    if (maxMargin !== null && maxMargin !== "" && !isNaN(Number(maxMargin))) {
      const maxVal = parseFloat(maxMargin);
      enriched = enriched.filter((p) => p.purchasePrice > 0 && p.profitMarginPct <= maxVal);
    }

    // 5. Storewide Summary KPIs (calculated over all matching products)
    let totalInventoryCost = 0;
    let totalProjectedRevenue = 0;
    let totalProjectedProfit = 0;
    let lossCount = 0;
    let under10Count = 0;
    let lowMarginCount = 0;
    let healthyMarginCount = 0;
    let highMarginCount = 0;
    let missingCostCount = 0;

    enriched.forEach((p) => {
      const qty = Math.max(0, p.stockQuantity);
      totalInventoryCost += p.purchasePrice * qty;
      totalProjectedRevenue += p.effectiveSellingPrice * qty;
      totalProjectedProfit += p.unitProfit * qty;

      if (p.purchasePrice > 0 && p.profitMarginPct < 10) under10Count++;

      if (p.marginHealth === "loss") lossCount++;
      else if (p.marginHealth === "low") lowMarginCount++;
      else if (p.marginHealth === "healthy") healthyMarginCount++;
      else if (p.marginHealth === "high") highMarginCount++;
      else if (p.marginHealth === "no_cost") missingCostCount++;
    });

    const avgProfitMargin =
      totalProjectedRevenue > 0
        ? parseFloat(((totalProjectedProfit / totalProjectedRevenue) * 100).toFixed(1))
        : 0;

    // 6. Sorting (prioritize exact/prefix search relevance first when searching with default sort)
    enriched.sort((a, b) => {
      if (searchNorm && sortBy === "profit_desc") {
        const aName = normalizeSearchStr(a.name);
        const bName = normalizeSearchStr(b.name);
        const aExact = aName.startsWith(searchNorm) ? 2 : aName.includes(searchNorm) ? 1 : 0;
        const bExact = bName.startsWith(searchNorm) ? 2 : bName.includes(searchNorm) ? 1 : 0;
        if (bExact !== aExact) return bExact - aExact;
      }
      if (sortBy === "profit_desc") return b.unitProfit - a.unitProfit;
      if (sortBy === "profit_asc") return a.unitProfit - b.unitProfit;
      if (sortBy === "margin_desc") return b.profitMarginPct - a.profitMarginPct;
      if (sortBy === "margin_asc") return a.profitMarginPct - b.profitMarginPct;
      if (sortBy === "price_desc") return b.effectiveSellingPrice - a.effectiveSellingPrice;
      if (sortBy === "price_asc") return a.effectiveSellingPrice - b.effectiveSellingPrice;
      if (sortBy === "stock_desc") return b.stockQuantity - a.stockQuantity;
      if (sortBy === "stock_asc") return a.stockQuantity - b.stockQuantity;
      if (sortBy === "name_asc") return a.name.localeCompare(b.name);
      return 0;
    });

    // 7. Pagination
    const totalCount = enriched.length;
    const totalPages = Math.ceil(totalCount / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedProducts = enriched.slice(startIndex, startIndex + limit);

    return NextResponse.json({
      success: true,
      mode,
      summary: {
        totalProducts: totalCount,
        totalInventoryCost: Math.round(totalInventoryCost),
        totalProjectedRevenue: Math.round(totalProjectedRevenue),
        totalProjectedProfit: Math.round(totalProjectedProfit),
        avgProfitMargin,
        lossCount,
        under10Count,
        lowMarginCount,
        healthyMarginCount,
        highMarginCount,
        missingCostCount,
      },
      pagination: {
        page,
        limit,
        totalCount,
        totalPages,
      },
      products: paginatedProducts,
      categories: allCategories,
      brands: allBrands,
    });
  } catch (err) {
    console.error("Error in profit-matrix GET:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

function buildProductUpdates(item) {
  const updates = {};
  if (item.purchasePrice !== undefined) updates.purchasePrice = Math.max(0, Number(item.purchasePrice));
  if (item.originalPrice !== undefined) updates.originalPrice = Math.max(0, Number(item.originalPrice));
  if (item.offerPrice !== undefined) updates.offerPrice = Math.max(0, Number(item.offerPrice));
  if (item.ogerioPrice !== undefined) updates.ogerioPrice = Math.max(0, Number(item.ogerioPrice));
  if (item.wholesalePrice !== undefined) updates.wholesalePrice = Math.max(0, Number(item.wholesalePrice));
  if (item.wholesaleMinQty !== undefined) updates.wholesaleMinQty = Math.max(1, Number(item.wholesaleMinQty));
  if (item.resellerPrice !== undefined) updates.resellerPrice = Math.max(0, Number(item.resellerPrice));
  if (item.campusDiscountPct !== undefined) {
    updates.campusDiscountPct = Math.min(25, Math.max(0, Number(item.campusDiscountPct)));
  }
  if (item.stockQuantity !== undefined) {
    const qty = Math.max(0, Number(item.stockQuantity));
    updates.stockQuantity = qty;
    updates.stockStatus = qty <= 0 ? "Out of Stock" : qty <= 5 ? "Limited Stock" : "In Stock";
    updates.inStock = qty > 0;
  }
  return updates;
}

function formatUpdatedMatrixProduct(updated) {
  const purchasePrice = updated.purchasePrice || 0;
  const offerPrice = updated.offerPrice || updated.originalPrice || 0;
  const unitProfit = offerPrice - purchasePrice;
  const profitMarginPct = offerPrice > 0 ? parseFloat(((unitProfit / offerPrice) * 100).toFixed(1)) : 0;
  return {
    _id: updated._id,
    purchasePrice: updated.purchasePrice,
    originalPrice: updated.originalPrice,
    offerPrice: updated.offerPrice,
    ogerioPrice: updated.ogerioPrice,
    wholesalePrice: updated.wholesalePrice,
    wholesaleMinQty: updated.wholesaleMinQty,
    resellerPrice: updated.resellerPrice,
    campusDiscountPct: updated.campusDiscountPct,
    stockQuantity: updated.stockQuantity,
    stockStatus: updated.stockStatus,
    unitProfit,
    profitMarginPct,
  };
}

export async function PATCH(req) {
  try {
    const admin = await requireAdmin(req);
    if (!admin) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    await connectToDatabase();
    const body = await req.json();

    // Batch Save All Changed Rows
    if (Array.isArray(body.items) && body.items.length > 0) {
      const validItems = body.items.filter((it) => it && it.productId);
      if (validItems.length === 0) {
        return NextResponse.json({ success: false, error: "No valid items provided." }, { status: 400 });
      }

      const bulkOps = [];
      const updatesByProductId = new Map();
      for (const item of validItems) {
        const pid = String(item.productId);
        const updates = buildProductUpdates(item);
        if (Object.keys(updates).length === 0) continue;
        updatesByProductId.set(pid, updates);
        bulkOps.push({
          updateOne: {
            filter: { _id: pid },
            update: { $set: updates },
          },
        });
      }

      if (bulkOps.length === 0) {
        return NextResponse.json({ success: false, error: "No price/stock fields to update." }, { status: 400 });
      }

      await Product.bulkWrite(bulkOps, { ordered: false });

      const updatedIds = Array.from(updatesByProductId.keys());
      const updatedDocs = await Product.find({ _id: { $in: updatedIds } }).lean();

      let updatedOrdersCount = 0;
      for (const doc of updatedDocs) {
        const pid = String(doc._id);
        const updates = updatesByProductId.get(pid) || {};
        if (updates.purchasePrice !== undefined) {
          await syncProductBatchCost(pid, doc.purchasePrice);
          updatedOrdersCount += await syncActiveOrdersCost(pid, doc.purchasePrice);
        }
        if (updates.resellerPrice !== undefined && doc.resellerPrice > 0) {
          updatedOrdersCount += await syncActiveResellerOrdersPrice(pid, doc.resellerPrice);
        }
        if (matrixCatalogCache) {
          const idx = matrixCatalogCache.findIndex((p) => String(p._id) === pid);
          if (idx !== -1) {
            matrixCatalogCache[idx] = { ...matrixCatalogCache[idx], ...updates };
          }
        }
      }

      invalidateSearchCatalog();

      return NextResponse.json({
        success: true,
        updatedCount: updatedDocs.length,
        updatedOrdersCount,
        message:
          updatedOrdersCount > 0
            ? `✅ একসাথে ${updatedDocs.length}টি প্রোডাক্ট সেভ হয়েছে (+ ${updatedOrdersCount}টি অ্যাক্টিভ অর্ডার সিঙ্ক)!`
            : `✅ একসাথে ${updatedDocs.length}টি প্রোডাক্ট সফলভাবে সেভ হয়েছে!`,
        products: updatedDocs.map(formatUpdatedMatrixProduct),
      });
    }

    const { productId } = body;
    if (!productId) {
      return NextResponse.json({ success: false, error: "Product ID is required." }, { status: 400 });
    }

    const updates = buildProductUpdates(body);
    const updated = await Product.findByIdAndUpdate(productId, { $set: updates }, { new: true })
      .populate("category", "name")
      .populate("brand", "name")
      .lean();

    if (!updated) {
      return NextResponse.json({ success: false, error: "Product not found." }, { status: 404 });
    }

    let updatedOrdersCount = 0;
    if (updates.purchasePrice !== undefined) {
      await syncProductBatchCost(productId, updated.purchasePrice);
      updatedOrdersCount += await syncActiveOrdersCost(productId, updated.purchasePrice);
    }
    if (updates.resellerPrice !== undefined && updated.resellerPrice > 0) {
      updatedOrdersCount += await syncActiveResellerOrdersPrice(productId, updated.resellerPrice);
    }

    // Update or invalidate in-memory caches immediately
    if (matrixCatalogCache) {
      const idx = matrixCatalogCache.findIndex((p) => String(p._id) === String(productId));
      if (idx !== -1) {
        matrixCatalogCache[idx] = { ...matrixCatalogCache[idx], ...updates };
      } else {
        matrixCatalogCache = null;
      }
    }
    invalidateSearchCatalog();

    return NextResponse.json({
      success: true,
      updatedOrdersCount,
      message: updatedOrdersCount > 0
        ? `Pricing updated for "${updated.name}" (+ ${updatedOrdersCount} active order cost synced)!`
        : `Pricing updated for "${updated.name}"!`,
      product: formatUpdatedMatrixProduct(updated),
    });
  } catch (err) {
    console.error("Error in profit-matrix PATCH:", err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
