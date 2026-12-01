import mongoose from "mongoose";

const MONGO_URI =
  process.env.MONGO_URI ||
  process.env.MONGODB_URI ||
  "mongodb://jisan_trends:liora889@ac-2e905xv-shard-00-00.6nzddbx.mongodb.net:27017,ac-2e905xv-shard-00-01.6nzddbx.mongodb.net:27017,ac-2e905xv-shard-00-02.6nzddbx.mongodb.net:27017/jisantrends?ssl=true&replicaSet=atlas-12gikm-shard-0&authSource=admin&retryWrites=true&w=majority";

function roundNice(val, cost) {
  if (val > 250) {
    const rounded = Math.round(val / 5) * 5;
    return rounded > cost ? rounded : Math.round(val);
  }
  return Math.round(val);
}

export function calculateFinanceSplitPrices({ cost, ogerioPrice, offerPrice, originalPrice }) {
  cost = Number(cost) || 0;
  const og = Number(ogerioPrice) || 0;
  const offer = Number(offerPrice || originalPrice || 0);

  if (cost <= 0) return null;

  const hasOgerioHeadroom = og > cost;
  // Upper ceiling for reseller: must stay below BOTH Ogerio retail (when og > cost) AND LIORA retail offer
  const retailCeiling = hasOgerioHeadroom
    ? offer > cost
      ? Math.min(og, offer)
      : og
    : offer;

  const effectiveGap = retailCeiling - cost;

  if (effectiveGap <= 1) {
    // Ultra-zero headroom edge case (e.g. offer == cost)
    return {
      wholesalePrice: cost,
      resellerPrice: cost,
      tier: "zero_headroom",
    };
  }

  let wsRatio = 0.30;
  let resRatio = 0.42;
  let tier = "zero_or_offer_based";

  if (hasOgerioHeadroom && retailCeiling === og || (hasOgerioHeadroom && effectiveGap > 0)) {
    if (effectiveGap <= 50) {
      tier = "tier1_tight";
      wsRatio = effectiveGap >= 20 ? 0.32 : 0.35;
      resRatio = effectiveGap >= 20 ? 0.46 : 0.52;
    } else if (effectiveGap <= 150) {
      tier = "tier2_moderate";
      wsRatio = 0.32;
      resRatio = 0.44;
    } else if (effectiveGap <= 350) {
      tier = "tier3_healthy";
      wsRatio = 0.28;
      resRatio = 0.40;
    } else {
      tier = "tier4_high";
      wsRatio = 0.26;
      resRatio = 0.37;
    }
  }

  let ws = roundNice(cost + effectiveGap * wsRatio, cost);
  let res = roundNice(cost + effectiveGap * resRatio, cost);

  // Enforce strict hierarchy: cost < ws <= res < retailCeiling
  if (effectiveGap >= 4) {
    ws = Math.max(cost + 1, Math.min(ws, retailCeiling - 2));
    res = Math.max(ws + 1, Math.min(res, retailCeiling - 1));
  } else {
    ws = cost + 1;
    res = Math.min(retailCeiling - 1, Math.max(ws, cost + 1));
  }

  // Ensure meaningful reseller buffer below Ogerio/Offer when gap permits
  if (effectiveGap >= 15 && res >= retailCeiling - 3) {
    res = retailCeiling - Math.max(4, Math.round(effectiveGap * 0.2));
    if (ws >= res) ws = Math.max(cost + 1, res - 2);
  }

  // Final safety check
  if (ws < cost) ws = cost;
  if (res < ws) res = ws;
  if (hasOgerioHeadroom && res >= og && og > cost + 1) {
    res = og - 1;
    if (ws > res) ws = Math.max(cost, res);
  }
  if (offer > cost + 1 && res >= offer) {
    res = offer - 1;
    if (ws > res) ws = Math.max(cost, res);
  }

  return {
    wholesalePrice: ws,
    resellerPrice: res,
    tier,
    lioraWsProfit: ws - cost,
    lioraResProfit: res - cost,
    resellerMarginVsOgerio: hasOgerioHeadroom ? og - res : null,
    resellerMarginVsOffer: offer > 0 ? offer - res : 0,
  };
}

async function main() {
  const isApply = process.argv.includes("--apply");
  console.log("==================================================================");
  console.log("💼 LIORA FINANCE DEPARTMENT — MUTUAL PROFIT PRICING ENGINE");
  console.log(`Mode: ${isApply ? "🚀 APPLY TO MONGODB ATLAS" : "🔍 DRY RUN (Preview Only)"}`);
  console.log("==================================================================\n");

  await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 25000 });
  const db = mongoose.connection.db;
  const products = await db.collection("products").find({}).toArray();
  console.log(`Loaded ${products.length} products from MongoDB.\n`);

  const stats = {
    updated: 0,
    skippedNoCost: 0,
    resBelowOg: 0,
    resAboveOrEqOgAmongPositiveGap: 0,
    resAboveOrEqOffer: 0,
    tiers: {},
  };

  const bulkOps = [];
  const screenshotSamples = [];
  const sampleNames = [
    "COSRX Snail Mucin Skincare Combo",
    "Cosrx Hyaluronic Acid Intensive Cream",
    "Cosrx The Retinol 0.1 Cream",
    "Medicube PDRN Pink Peptide Serum",
    "AXIS-Y Dark Spot Correcting Glow Serum",
    "Dot & Key Barrier Repair",
    "Bob Long Lasting Waterproof Kajal",
    "Arencia TXA Booster",
    "The Ordinary Niacinamide Serum 10%+Zinc1% – 30ml",
  ];

  for (const p of products) {
    const cost = Number(p.purchasePrice || p.ogerioWholesalePrice || 0);
    const og = Number(p.ogerioPrice || 0);
    const offer = Number(p.offerPrice || p.originalPrice || 0);

    if (cost <= 0) {
      stats.skippedNoCost++;
      continue;
    }

    const calc = calculateFinanceSplitPrices({
      cost,
      ogerioPrice: og,
      offerPrice: p.offerPrice,
      originalPrice: p.originalPrice,
    });

    if (!calc) continue;

    stats.tiers[calc.tier] = (stats.tiers[calc.tier] || 0) + 1;
    if (og > cost) {
      if (calc.resellerPrice < og) stats.resBelowOg++;
      else stats.resAboveOrEqOgAmongPositiveGap++;
    }
    if (offer > cost + 1 && calc.resellerPrice >= offer) {
      stats.resAboveOrEqOffer++;
    }

    if (sampleNames.some((s) => (p.name || "").toLowerCase().includes(s.toLowerCase()))) {
      screenshotSamples.push({
        name: (p.name || "").slice(0, 38),
        cost,
        og,
        offer,
        oldWs: p.wholesalePrice,
        newWs: calc.wholesalePrice,
        oldRes: p.resellerPrice,
        newRes: calc.resellerPrice,
        lioraResGain: calc.resellerPrice - cost,
        resVsOg: og > 0 ? og - calc.resellerPrice : "N/A",
        resVsOffer: offer - calc.resellerPrice,
      });
    }

    if (p.wholesalePrice !== calc.wholesalePrice || p.resellerPrice !== calc.resellerPrice) {
      bulkOps.push({
        updateOne: {
          filter: { _id: p._id },
          update: {
            $set: {
              wholesalePrice: calc.wholesalePrice,
              resellerPrice: calc.resellerPrice,
              updatedAt: new Date(),
            },
          },
        },
      });
      stats.updated++;
    }
  }

  console.log("Summary Stats:", stats);
  console.log("\nSample Before/After Comparison:");
  console.table(screenshotSamples);

  if (isApply && bulkOps.length > 0) {
    console.log(`\nWriting ${bulkOps.length} updates to MongoDB Atlas in batches of 500...`);
    let modified = 0;
    for (let i = 0; i < bulkOps.length; i += 500) {
      const chunk = bulkOps.slice(i, i + 500);
      const res = await db.collection("products").bulkWrite(chunk);
      modified += res.modifiedCount;
    }
    console.log(`✅ Successfully updated ${modified} products in MongoDB Atlas!`);
  } else if (!isApply) {
    console.log(`\n[DRY RUN] Would update ${bulkOps.length} products. Run with --apply to write to MongoDB.`);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
