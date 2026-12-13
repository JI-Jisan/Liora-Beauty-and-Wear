import { PurchaseBatch, Product, Order } from "@/lib/models";

const AUTO_BATCH_SUPPLIERS = [
  "",
  null,
  "Initial Stock",
  "Stock Adjustment",
  "Ogerio Import",
  "Ogerio Wholesale",
  "Ogerio Live Sync",
  "Ogerio Stock Sync",
];

function isAutoBatch(b) {
  if (!b) return false;
  return b.ownerName === "Opening Stock" || AUTO_BATCH_SUPPLIERS.includes(b.supplier ?? "");
}

/**
 * যখন অ্যাডমিন Profit Matrix বা Product Edit থেকে কেনা দাম (purchasePrice) পরিবর্তন করেন,
 * তখন সব খোলা (remaining > 0) অটো/ওপেনিং ব্যাচের unitCost-ও সাথে সাথে আপডেট করে রাখে।
 */
export async function syncProductBatchCost(productId, purchasePrice) {
  const cost = Number(purchasePrice);
  if (!productId || Number.isNaN(cost) || cost < 0) return;
  await PurchaseBatch.updateMany(
    {
      product: productId,
      remaining: { $gt: 0 },
      $or: [
        { ownerName: "Opening Stock" },
        { supplier: { $in: AUTO_BATCH_SUPPLIERS } },
        { supplier: { $exists: false } },
      ],
    },
    { $set: { unitCost: cost } }
  );
}

/**
 * যখন অ্যাডমিন কেনা দাম আপডেট করেন, তখন অ্যাক্টিভ/রিসেন্ট অর্ডারের (Pending/Confirmed/Shipped)
 * আইটেমের কেনা দাম ও মোট খরচ-ও (totalCost) সাথে সাথে আপডেট করে দেয়।
 */
export async function syncActiveOrdersCost(productId, purchasePrice) {
  const cost = Number(purchasePrice);
  if (!productId || Number.isNaN(cost) || cost < 0) return 0;

  const pidStr = String(productId);
  const openOrders = await Order.find({
    isDeleted: { $ne: true },
    status: {
      $in: [
        "Pending",
        "Confirmed",
        "Shipped",
        "Processing",
        "pending",
        "confirmed",
        "shipped",
        "processing",
      ],
    },
    "items.productId": productId,
  });

  let updatedCount = 0;
  for (const ord of openOrders) {
    let changed = false;
    let newTotalCost = 0;

    for (const item of ord.items || []) {
      const qty = Number(item.quantity) || 1;
      if (String(item.productId) === pidStr) {
        if (Number(item.purchasePrice) !== cost || Number(item.costAtSale) !== cost) {
          item.purchasePrice = cost;
          item.costAtSale = cost;
          if (Array.isArray(item.allocations)) {
            for (const alloc of item.allocations) {
              alloc.unitCost = cost;
            }
          }
          changed = true;
        }
        newTotalCost += cost * qty;
      } else {
        newTotalCost += Number(item.purchasePrice || item.costAtSale || 0) * qty;
      }
    }

    if (changed || Number(ord.totalCost) !== newTotalCost) {
      ord.totalCost = newTotalCost;
      await ord.save();
      updatedCount++;
    }
  }
  return updatedCount;
}

/**
 * যখন অ্যাডমিন Profit Matrix বা Product Edit থেকে রিসেলারের কেনা রেট (resellerPrice) আপডেট করেন,
 * তখন অ্যাক্টিভ/অনিষ্পন্ন রিসেলার অর্ডারের (Pending/Confirmed/Shipped, unsettled) রেট ও রিসেলার লাভ অটো আপডেট করে।
 */
export async function syncActiveResellerOrdersPrice(productId, resellerPrice) {
  const rPrice = Number(resellerPrice);
  if (!productId || Number.isNaN(rPrice) || rPrice <= 0) return 0;

  const pidStr = String(productId);
  const openResellerOrders = await Order.find({
    isDeleted: { $ne: true },
    orderType: "reseller",
    "resellerDetails.settledToWallet": { $ne: true },
    status: {
      $in: [
        "Pending",
        "Confirmed",
        "Shipped",
        "Processing",
        "pending",
        "confirmed",
        "shipped",
        "processing",
      ],
    },
    "items.productId": productId,
  });

  let updatedCount = 0;
  for (const ord of openResellerOrders) {
    let changed = false;
    let newSubtotal = 0;

    for (const item of ord.items || []) {
      const qty = Number(item.quantity) || 1;
      if (String(item.productId) === pidStr) {
        if (Number(item.price) !== rPrice) {
          item.price = rPrice;
          changed = true;
        }
        newSubtotal += rPrice * qty;
      } else {
        newSubtotal += (Number(item.price) || 0) * qty;
      }
    }

    if (changed) {
      const delivery = Number(ord.deliveryCharge) || 0;
      const discount = Number(ord.discount) || 0;
      ord.subtotal = newSubtotal;
      ord.total = Math.max(0, newSubtotal + delivery - discount);

      if (ord.resellerDetails) {
        const cod = Number(ord.resellerDetails.customerCodAmount) || 0;
        ord.resellerDetails.baseCost = newSubtotal;
        ord.resellerDetails.deliveryFee = delivery;
        ord.resellerDetails.resellerProfit = cod > 0 ? Math.max(0, cod - newSubtotal - delivery) : 0;
      }

      await ord.save();
      updatedCount++;
    }
  }
  return updatedCount;
}

/** একটা প্রোডাক্টের মোট available (সব batch এর remaining, fallback to product.stockQuantity) */
export async function getAvailable(productId) {
  const match = { product: productId, remaining: { $gt: 0 } };
  const rows = await PurchaseBatch.aggregate([
    { $match: match },
    { $group: { _id: null, total: { $sum: "$remaining" } } },
  ]);
  const batchTotal = rows[0]?.total || 0;
  if (batchTotal > 0) return batchTotal;

  // Fallback: যদি ব্যাচে কোনো এন্ট্রি না থাকে তবে সরাসরি Product.stockQuantity দেখো
  const prod = await Product.findById(productId).select("stockQuantity").lean();
  return prod?.stockQuantity || 0;
}

/** Product.stockQuantity কে batch এর যোগফল দিয়ে sync করা (cache) */
export async function syncProductStock(productId, ProductModel = Product) {
  const total = await getAvailable(productId);
  const status = total <= 0 ? "Out of Stock" : total <= 5 ? "Limited Stock" : "In Stock";
  await ProductModel.findByIdAndUpdate(productId, {
    stockQuantity: total,
    stockStatus: status,
    inStock: total > 0 && status !== "Out of Stock",
  });
  return total;
}

/**
 * Admin যখন প্রোডাক্টের দাম ও স্টক এডিট করে স্টক পরিবর্তন করে,
 * তখন PurchaseBatch এর সাথে সেই স্টক সিঙ্ক রাখা
 */
export async function ensureProductBatchStock(productId, targetStock, unitCost = 0, productName = "") {
  const target = Math.max(0, parseInt(targetStock) || 0);
  const batches = await PurchaseBatch.find({ product: productId }).sort({ purchaseDate: -1, _id: -1 });
  const currentTotal = batches.reduce((sum, b) => sum + Math.max(0, b.remaining || 0), 0);
  const diff = target - currentTotal;

  if (diff > 0) {
    // স্টক বেড়েছে — ব্যাচ আপডেট বা তৈরি করো
    const openBatch = batches.find(
      (b) => b.ownerName === "Opening Stock" || b.supplier === "Initial Stock" || b.supplier === "Stock Adjustment"
    );
    if (openBatch) {
      await PurchaseBatch.findByIdAndUpdate(openBatch._id, {
        $inc: { remaining: diff, qty: diff },
        ...(unitCost > 0 ? { unitCost } : {}),
      });
    } else {
      await PurchaseBatch.create({
        product: productId,
        productName: productName || "Product",
        qty: diff,
        remaining: diff,
        unitCost: unitCost || 0,
        purchaseDate: new Date(),
        ownerName: "Owner",
        locationName: "Owner",
        supplier: "Stock Adjustment",
        note: "Admin Stock Update",
      });
    }
  } else if (diff < 0) {
    // স্টক কমেছে — ব্যাচ থেকে কমাও
    let toDeduct = Math.abs(diff);
    for (const b of batches) {
      if (toDeduct <= 0) break;
      const take = Math.min(toDeduct, b.remaining || 0);
      if (take > 0) {
        await PurchaseBatch.findByIdAndUpdate(b._id, {
          $inc: { remaining: -take },
        });
        toDeduct -= take;
      }
    }
  }

  if (unitCost > 0) {
    await syncProductBatchCost(productId, unitCost);
  }

  const finalStatus = target <= 0 ? "Out of Stock" : target <= 5 ? "Limited Stock" : "In Stock";
  await Product.findByIdAndUpdate(productId, {
    stockQuantity: target,
    stockStatus: finalStatus,
    inStock: target > 0,
  });
}

/**
 * FIFO allocate — পুরোনো batch আগে।
 * ownerName দিলে শুধু ওই ব্যক্তির stock থেকে নেবে।
 * ফেরত দেয়: { ok, allocations, avgCost, totalCost } অথবা { ok:false, available }
 */
export async function allocateFIFO(productId, needQty, ownerName = null, options = {}) {
  const filter = { product: productId, remaining: { $gt: 0 } };

  let batches = Array.isArray(options.preloadedBatches)
    ? [...options.preloadedBatches]
    : await PurchaseBatch.find(filter).sort({ purchaseDate: 1, _id: 1 });
  let totalInBatches = batches.reduce((s, b) => s + (b.remaining || 0), 0);

  let prod = options.preloadedProduct || null;
  if (!prod) {
    prod = await Product.findById(productId).select("name stockQuantity purchasePrice").lean();
  }
  const currentProductCost = Number(prod?.purchasePrice || 0);

  // ⭐ SAFETY AUTO-RECONCILIATION:
  // যদি ব্যাচে পর্যাপ্ত স্টক না থাকে কিন্তু Product ডকুমেন্টে স্টক থাকে:
  if (totalInBatches < needQty) {
    if (prod && (prod.stockQuantity || 0) >= needQty) {
      const neededExtra = Math.max(needQty - totalInBatches, (prod.stockQuantity || 0) - totalInBatches);
      if (neededExtra > 0) {
        const createdBatch = await PurchaseBatch.create({
          product: prod._id,
          productName: prod.name || "Product",
          qty: neededExtra,
          remaining: neededExtra,
          unitCost: currentProductCost,
          purchaseDate: new Date(),
          ownerName: "Owner",
          locationName: "Owner",
          supplier: "Stock Adjustment",
          note: "Auto-reconciled on checkout",
        });
        batches.push(createdBatch);
        totalInBatches += neededExtra;
      }
    }
  }

  const allocations = [];
  let left = needQty;

  for (const b of batches) {
    if (left <= 0) break;
    const take = Math.min(left, b.remaining);
    const effectiveCost =
      isAutoBatch(b) && currentProductCost > 0 ? currentProductCost : Number(b.unitCost || 0);

    // atomic: remaining >= take হলেই কমবে, নাহলে skip (এবং auto batch-এর unitCost সিঙ্ক রাখো)
    const batchUpdate = { $inc: { remaining: -take } };
    if (isAutoBatch(b) && currentProductCost > 0 && Number(b.unitCost) !== currentProductCost) {
      batchUpdate.$set = { unitCost: currentProductCost };
    }
    const updated = await PurchaseBatch.findOneAndUpdate(
      { _id: b._id, remaining: { $gte: take } },
      batchUpdate,
      { new: true }
    );
    if (!updated) continue; // অন্য কেউ নিয়ে ফেলেছে, পরের batch দেখো

    allocations.push({
      batch: b._id,
      qty: take,
      unitCost: effectiveCost,
      ownerName: b.ownerName,
    });
    left -= take;
  }

  if (left > 0) {
    // যা কেটেছি ফিরিয়ে দাও (partial allocation রাখা যাবে না)
    await releaseAllocations(allocations);
    return { ok: false, available: needQty - left, allocations: [] };
  }

  const totalCost = allocations.reduce((s, a) => s + a.qty * a.unitCost, 0);
  const remainingAfter = Math.max(0, totalInBatches - needQty);
  return { ok: true, allocations, avgCost: totalCost / needQty, totalCost, remainingAfter };
}

/** allocation ফিরিয়ে দেওয়া (order cancel / reassign / rollback) */
export async function releaseAllocations(allocations = []) {
  const valid = allocations.filter((a) => a?.batch && a?.qty > 0);
  if (valid.length === 0) return;
  await Promise.all(
    valid.map((a) =>
      PurchaseBatch.findByIdAndUpdate(a.batch, { $inc: { remaining: a.qty } }).catch(() => {})
    )
  );
}

/** পুরো অর্ডারের stock ফেরত (cancel/return এর সময়) */
export async function releaseOrder(order, ProductModel = Product) {
  if (!order.stockDeducted) return;
  for (const item of order.items) {
    await releaseAllocations(item.allocations || []);
    const pId = item.productId || item.product || item._id;
    if (pId) {
      await syncProductStock(pId, ProductModel);
    }
  }
  order.stockDeducted = false;
  await order.save();
}

/**
 * অর্ডারের "কে পাঠাচ্ছে" ফিল্ড আপডেট করা (হিসাব রাখার জন্য)।
 * আলাদা owner/partner স্টক বিভাজন ছাড়াই মেইন স্টক থেকে কাজ সম্পন্ন হয়।
 */
export async function reassignOrderOwner(order, newOwner, ProductModel = Product) {
  order.shippedBy = String(newOwner || "Owner").trim();
  await order.save();
  return order;
}
