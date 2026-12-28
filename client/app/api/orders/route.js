import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order, Product, Category, SiteSettings, Customer, Brand, PurchaseBatch, nextOrderIdentity } from "@/lib/models";
import { getAdminFromRequest } from "@/lib/adminGuard";
import { getUserFromRequest } from "@/lib/firebaseAdmin";
import crypto from "crypto";

export const runtime = "nodejs";

const MAX_QTY_PER_ITEM = 20;

export async function GET(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }
  try {
    await connectToDatabase();

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, parseInt(searchParams.get("page")) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit")) || 50));
    const status = searchParams.get("status");

    const query = { isDeleted: { $ne: true } };
    if (status) query.status = status;

    const [orders, totalCount] = await Promise.all([
      Order.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Order.countDocuments(query),
    ]);

    return NextResponse.json({
      orders,
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    });
  } catch (error) {
    console.error("Orders GET error:", error);
    return NextResponse.json({ message: "অর্ডার লোড করা যায়নি" }, { status: 500 });
  }
}

import { normalizeBdPhone, isValidBdPhone } from "@/lib/validate";
import { getCharge } from "@/lib/delivery";
import { isLocationInsideDhaka } from "@/lib/bdLocations";
import { allocateFIFO, releaseAllocations, syncProductStock } from "@/lib/inventory";
import { getCampusCoupon } from "@/lib/campusCoupons";

export async function POST(req) {
  const reserved = [];
  const doneAllocations = []; // rollback এর জন্য
  const rollback = async () => {
    for (const r of reserved) {
      await Product.updateOne({ _id: r.id }, { $inc: { stockQuantity: r.qty } }).catch(
        () => { }
      );
    }
    if (doneAllocations.length > 0) {
      await releaseAllocations(doneAllocations).catch(() => { });
    }
  };

  try {
    await connectToDatabase();
    const admin = getAdminFromRequest(req);
    const body = await req.json();

    const customerName = String(body.customerName || "").trim();
    const phone = normalizeBdPhone(body.phone);
    const address = String(body.address || "").trim();
    const note = String(body.note || "").trim().slice(0, 300);
    const deliveryZone = body.zone || body.deliveryZone || "inside_dhaka";

    if (customerName.length < 2)
      return NextResponse.json({ message: "সঠিক নাম লিখুন" }, { status: 400 });

    if (!isValidBdPhone(phone)) {
      return NextResponse.json(
        { message: "সঠিক ১১ ডিজিটের মোবাইল নম্বর দিন (যেমন 01712345678)" },
        { status: 400 }
      );
    }

    // অতিরিক্ত abuse guard: একই নম্বর থেকে ২৪ ঘণ্টায় পেন্ডিং/প্রসেসিং অর্ডার চেক
    const recentOrdersCount = await Order.countDocuments({
      phone,
      status: { $in: ["Pending", "Processing", "pending", "processing"] },
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });

    // চরম স্প্যাম বা রোবট প্রতিরোধ: যদি একই নম্বর থেকে ২৪ ঘণ্টায় ৮টির বেশি অর্ডার জমে থাকে, কেবল তখনই ব্লক হবে
    if (recentOrdersCount >= 8) {
      return NextResponse.json(
        { message: "অতিরিক্ত পেন্ডিং অর্ডারের কারণে সাময়িক স্থগিত। আপনার আগের অর্ডারগুলো কনফার্ম করতে দয়া করে আমাদের হেল্পলাইনে সরাসরি কল করুন।" },
        { status: 429 }
      );
    }

    // গ্রাহকের আগের অর্ডার পেন্ডিং থাকলে অর্ডারটি গ্রহণ হবে এবং সতর্কতামূলক ফ্ল্যাগ যুক্ত হবে যাতে অ্যাডমিন প্যানেলে অ্যালার্ট দেখতে পান
    const isFlagged = recentOrdersCount >= 1;
    const flagReason = isFlagged
      ? `গ্রাহকের পূর্বের ${recentOrdersCount}টি অর্ডার পেন্ডিং/প্রসেসিং অবস্থায় আছে`
      : "";

    if (address.length < 8)
      return NextResponse.json({ message: "সম্পূর্ণ ঠিকানা লিখুন" }, { status: 400 });
    if (!Array.isArray(body.items) || body.items.length === 0)
      return NextResponse.json({ message: "কার্ট খালি" }, { status: 400 });

    const maxItemsAllowed =
      String(body.orderType || "").toLowerCase() === "wholesale" || body.isWholesale === true ? 200 : 60;
    if (body.items.length > maxItemsAllowed)
      return NextResponse.json({ message: "অনেক বেশি আইটেম" }, { status: 400 });

    const prelimWholesale =
      String(body.orderType || "").toLowerCase() === "wholesale" || body.isWholesale === true;
    const prelimMaxQty = prelimWholesale ? 1000 : MAX_QTY_PER_ITEM;

    // Pre-validate item quantities & productIds before querying DB
    const uniqueProductIdsSet = new Set();
    for (const raw of body.items) {
      const productId = raw.productId || raw._id;
      if (!productId || !/^[0-9a-fA-F]{24}$/.test(String(productId))) {
        return NextResponse.json({ message: "ভুল প্রোডাক্ট" }, { status: 400 });
      }
      uniqueProductIdsSet.add(String(productId));
    }
    const uniqueProductIds = Array.from(uniqueProductIdsSet);

    // Parallel preload: authUser, products, categories, brands, batches, settings
    const [
      authUserResult,
      preloadedProducts,
      allCategories,
      allBrands,
      preloadedBatches,
      settingsDoc,
    ] = await Promise.all([
      getUserFromRequest(req).catch(() => null),
      Product.find({ _id: { $in: uniqueProductIds } }).lean(),
      Category.find({}).select("_id name").lean(),
      Brand.find({}).select("_id name wholesaleMarginPct").lean(),
      PurchaseBatch.find({ product: { $in: uniqueProductIds }, remaining: { $gt: 0 } })
        .sort({ purchaseDate: 1, _id: 1 })
        .lean(),
      SiteSettings.findOne().lean(),
    ]);

    const authUser = authUserResult || null;
    let customerDoc = null;
    if (authUser?.uid) {
      customerDoc = await Customer.findOne({ firebaseUid: authUser.uid }).lean();
      if (!customerDoc && authUser.email) {
        customerDoc = await Customer.findOne({ email: authUser.email.toLowerCase().trim() }).lean();
      }
    }

    const requestedType = String(body.orderType || "").toLowerCase();
    const isSuspended = customerDoc?.status === "suspended";

    if (isSuspended && (requestedType === "reseller" || requestedType === "wholesale")) {
      return NextResponse.json({
        message: "আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত (Suspended) রয়েছে। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।"
      }, { status: 403 });
    }

    const isWholesaleReq =
      !isSuspended &&
      (requestedType === "wholesale" ||
        body.isWholesale === true ||
        (customerDoc?.role === "wholesale" && requestedType !== "retail"));
    const isResellerReq =
      !isSuspended &&
      (requestedType === "reseller" ||
        body.isReseller === true ||
        ((customerDoc?.role === "reseller" || customerDoc?.role === "team_leader") && requestedType !== "retail"));

    const orderType = isWholesaleReq ? "wholesale" : isResellerReq ? "reseller" : "retail";
    const itemMaxLimit = orderType === "wholesale" ? 1000 : Math.max(prelimMaxQty, MAX_QTY_PER_ITEM);

    // Build fast O(1) lookup maps
    const productMap = new Map(preloadedProducts.map((p) => [String(p._id), p]));
    const catMap = new Map(allCategories.map((c) => [String(c._id), c]));
    const brandMap = new Map(allBrands.map((b) => [String(b._id), b]));
    const batchesByProduct = new Map();
    for (const b of preloadedBatches) {
      const pid = String(b.product);
      if (!batchesByProduct.has(pid)) batchesByProduct.set(pid, []);
      batchesByProduct.get(pid).push(b);
    }

    // Validate quantities and product existence before touching any stock
    for (const raw of body.items) {
      const qty = Number(raw.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > itemMaxLimit) {
        return NextResponse.json({ message: `পরিমাণ সঠিক নয় (সর্বোচ্চ ${itemMaxLimit} পিস)` }, { status: 400 });
      }
      const productId = String(raw.productId || raw._id);
      if (!productMap.has(productId)) {
        return NextResponse.json({ message: "প্রোডাক্ট পাওয়া যায়নি" }, { status: 404 });
      }
    }

    let isResellerStar = false;
    if (orderType === "reseller") {
      const rEmail = (body.resellerDetails?.resellerEmail || body.resellerEmail || authUser?.email || body.customerEmail || "").toLowerCase().trim();
      if (rEmail) {
        if (customerDoc && customerDoc.email?.toLowerCase().trim() === rEmail) {
          isResellerStar = Boolean(customerDoc.isWeeklyStar);
        } else {
          const rc = await Customer.findOne({ email: rEmail }).select("isWeeklyStar").lean();
          isResellerStar = Boolean(rc?.isWeeklyStar);
        }
      }
    }

    // ---- দাম ও স্টক: সার্ভার থেকে দ্রুত Concurrent FIFO ব্যাচ এলগোরিদম দ্বারা ----
    const items = [];
    const stockBulkOps = [];
    let subtotal = 0;
    let totalCost = 0;
    let totalSavings = 0;

    // Run allocations in fast parallel chunks (if duplicate productIds exist, process sequentially to avoid race)
    const hasDuplicates = uniqueProductIds.length !== body.items.length;
    const allocResults = new Array(body.items.length);

    if (hasDuplicates) {
      for (let idx = 0; idx < body.items.length; idx++) {
        const raw = body.items[idx];
        const productId = String(raw.productId || raw._id);
        const p = productMap.get(productId);
        const qty = Number(raw.quantity);
        const res = await allocateFIFO(p._id, qty, null, { preloadedProduct: p });
        if (!res.ok) {
          await releaseAllocations(doneAllocations);
          return NextResponse.json(
            { message: `"${p.name}" — পর্যাপ্ত স্টকে নেই (আছে ${res.available || 0} পিস)` },
            { status: 409 }
          );
        }
        doneAllocations.push(...res.allocations);
        allocResults[idx] = res;
      }
    } else {
      const CHUNK_SIZE = 12;
      for (let start = 0; start < body.items.length; start += CHUNK_SIZE) {
        const slice = body.items.slice(start, start + CHUNK_SIZE);
        const chunkRes = await Promise.all(
          slice.map((raw) => {
            const productId = String(raw.productId || raw._id);
            const p = productMap.get(productId);
            const qty = Number(raw.quantity);
            return allocateFIFO(p._id, qty, null, {
              preloadedProduct: p,
              preloadedBatches: batchesByProduct.get(productId) || [],
            }).then((res) => ({ res, p, qty }));
          })
        );
        for (let offset = 0; offset < chunkRes.length; offset++) {
          const { res, p } = chunkRes[offset];
          if (res.ok) {
            doneAllocations.push(...res.allocations);
            allocResults[start + offset] = res;
          } else {
            // Collect any successful allocations in this chunk before failing
            for (let k = offset + 1; k < chunkRes.length; k++) {
              if (chunkRes[k].res.ok) doneAllocations.push(...chunkRes[k].res.allocations);
            }
            await releaseAllocations(doneAllocations);
            return NextResponse.json(
              { message: `"${p.name}" — পর্যাপ্ত স্টকে নেই (আছে ${res.available || 0} পিস)` },
              { status: 409 }
            );
          }
        }
      }
    }

    for (let idx = 0; idx < body.items.length; idx++) {
      const raw = body.items[idx];
      const qty = Number(raw.quantity);
      const productId = String(raw.productId || raw._id);
      const p = productMap.get(productId);
      const res = allocResults[idx];

      // দাম নির্ধারণ: হোলসেল বা রিসেলার অনুযায়ী
      const defaultRetailPrice = Number(p.offerPrice ?? p.originalPrice ?? 0);
      let calculatedPrice = defaultRetailPrice;

      if (orderType === "wholesale") {
        let marginPct = 7;
        const b = p.brand ? brandMap.get(String(p.brand)) : null;
        if (b && typeof b.wholesaleMarginPct === "number" && b.wholesaleMarginPct > 0) {
          marginPct = b.wholesaleMarginPct;
        }
        const explicitWs = Number(p.wholesalePrice || 0);
        if (explicitWs > 0 && defaultRetailPrice > 0 && explicitWs < defaultRetailPrice) {
          calculatedPrice = explicitWs;
        } else {
          const baseCost = Number(p.purchasePrice > 0 ? p.purchasePrice : defaultRetailPrice * 0.70);
          const dynamicRate = Math.round(baseCost * (1 + marginPct / 100));
          const safeCappedRate = defaultRetailPrice > 0 ? Math.min(dynamicRate, Math.round(defaultRetailPrice * 0.88)) : dynamicRate;
          calculatedPrice = Math.max(1, safeCappedRate);
        }
        totalSavings += Math.max(0, defaultRetailPrice - calculatedPrice) * qty;
      } else if (orderType === "reseller") {
        if (p.resellerPrice > 0) {
          calculatedPrice = Number(p.resellerPrice);
        } else {
          const discountPct = isResellerStar ? 10 : 8;
          calculatedPrice = Math.round(defaultRetailPrice * (1 - discountPct / 100));
        }
      } else if (orderType === "retail" && body.couponCode) {
        const campusCoupon = getCampusCoupon(body.couponCode);
        if (campusCoupon) {
          const discountPct = Number(p.campusDiscountPct || 0) > 0 ? Number(p.campusDiscountPct) : 7;
          calculatedPrice = Math.round(defaultRetailPrice * (1 - discountPct / 100));
          const ogerioP = Number(p.ogerioPrice || 0);
          if (ogerioP > 0 && calculatedPrice < ogerioP) {
            calculatedPrice = Math.min(defaultRetailPrice, ogerioP);
          }
          const baseCost = Number(p.purchasePrice || p.costAtSale || 0);
          if (baseCost > 0 && calculatedPrice < baseCost) {
            calculatedPrice = Math.min(defaultRetailPrice, baseCost);
          }
          totalSavings += Math.max(0, defaultRetailPrice - calculatedPrice) * qty;
        }
      }

      const price = (admin && raw.price !== undefined && raw.price !== null && !isNaN(Number(raw.price)))
        ? Math.max(0, Number(raw.price))
        : calculatedPrice;

      const rawCustomerPrice = raw.customerPrice !== undefined && raw.customerPrice !== null && !isNaN(Number(raw.customerPrice))
        ? Math.max(0, Number(raw.customerPrice))
        : 0;

      const customerPrice = rawCustomerPrice > 0
        ? rawCustomerPrice
        : (orderType === "reseller" ? Number(p.offerPrice ?? p.originalPrice ?? p.price ?? price) : 0);

      subtotal += price * qty;
      totalCost += (res.totalCost || res.avgCost * qty);

      const cat = p.category ? catMap.get(String(p.category)) : null;
      const categoryName = cat?.name || "";
      const br = p.brand ? brandMap.get(String(p.brand)) : null;
      const brandName = br?.name || "";

      items.push({
        productId: p._id,
        productName: p.name,
        quantity: qty,
        price,
        customerPrice,
        purchasePrice: res.avgCost,
        costAtSale: res.avgCost,
        allocations: res.allocations,
        originalPrice: Number(p.originalPrice ?? 0),
        categoryName,
        brandName,
        image: p.image || "",
      });

      if (typeof res.remainingAfter === "number") {
        const newTotal = res.remainingAfter;
        const status = newTotal <= 0 ? "Out of Stock" : newTotal <= 5 ? "Limited Stock" : "In Stock";
        stockBulkOps.push({
          updateOne: {
            filter: { _id: p._id },
            update: {
              $set: {
                stockQuantity: newTotal,
                stockStatus: status,
                inStock: newTotal > 0 && status !== "Out of Stock",
              },
            },
          },
        });
      } else {
        await syncProductStock(p._id, Product);
      }
    }

    if (stockBulkOps.length > 0) {
      await Product.bulkWrite(stockBulkOps);
    }

    const district = String(body.district || "").trim() || "Dhaka";
    const thana = String(body.thana || "").trim();
    const isDhaka = isLocationInsideDhaka(district, thana);
    const finalDeliveryZone = isDhaka ? "inside_dhaka" : "outside_dhaka";
    const deliveryType = String(body.deliveryType || "standard").trim().toLowerCase();
    const isUrgent = isDhaka && deliveryType === "urgent";

    // ---- ডেলিভারি চার্জ নির্ধারণ (ফ্রি ডেলিভারি শুধুমাত্র রিটেইল কাস্টমারদের জন্য; রিসেলার/হোলসেলে প্রযোজ্য নয়) ----
    const settings = settingsDoc || {};
    const baseCharge = isUrgent ? 250 : (isDhaka ? (Number(settings.deliveryInside) || 70) : (Number(settings.deliveryOutside) || 130));
    const thresholdDhaka = Number(settings.freeDeliveryThresholdDhaka ?? 1999);
    const thresholdOutside = Number(settings.freeDeliveryThresholdOutside ?? 2999);
    const threshold = isDhaka ? thresholdDhaka : thresholdOutside;
    const isRetailCustomerOrder = orderType === "retail";
    const defaultDeliveryCharge =
      isRetailCustomerOrder && !isUrgent && subtotal >= threshold ? 0 : baseCharge;

    // For reseller/wholesale portals (which may pass 80/130/150), ensure at least baseCharge so free delivery (0) cannot apply unless Admin explicitly overrides
    const b2bSubmittedDelivery =
      !isRetailCustomerOrder &&
        body.deliveryCharge !== undefined &&
        body.deliveryCharge !== null &&
        !isNaN(Number(body.deliveryCharge))
        ? Math.max(baseCharge, Number(body.deliveryCharge))
        : null;

    const deliveryCharge = (admin && body.deliveryCharge !== undefined && body.deliveryCharge !== null && !isNaN(Number(body.deliveryCharge)))
      ? Math.max(0, Number(body.deliveryCharge))
      : (b2bSubmittedDelivery ?? defaultDeliveryCharge);

    const discount = (admin && body.discount !== undefined && !isNaN(Number(body.discount)))
      ? Math.max(0, Number(body.discount))
      : 0;

    const commission = (admin && body.commission !== undefined && !isNaN(Number(body.commission)))
      ? Math.max(0, Number(body.commission))
      : 0;

    const commissionNote = admin && body.commissionNote
      ? String(body.commissionNote).trim().slice(0, 200)
      : "";

    const total = Math.max(0, subtotal + deliveryCharge - discount);

    const user = authUser;

    const firebaseUid = user?.uid || body.firebaseUid || null;
    const customerEmail = (orderType === "reseller" ? (body.customerEmail || "") : (user?.email || body.customerEmail || "")).toLowerCase().trim();

    // Reseller details lookup and profit setup
    const resellerUid = body.resellerUid || user?.uid || (orderType === "reseller" ? firebaseUid : "") || "";
    const resellerEmail = (body.resellerEmail || (orderType === "reseller" ? user?.email : "") || "").toLowerCase().trim();

    let resellerCustomerDoc = null;
    if (orderType === "reseller") {
      if (resellerUid) {
        resellerCustomerDoc = await Customer.findOne({ firebaseUid: resellerUid }).lean();
      }
      if (!resellerCustomerDoc && resellerEmail) {
        resellerCustomerDoc = await Customer.findOne({ email: resellerEmail }).lean();
      }
    }

    const customerCodAmount = orderType === "reseller"
      ? Math.max(subtotal + deliveryCharge, Number(body.customerCodAmount || body.codAmount || total))
      : total;
    const grossResellerProfit = orderType === "reseller"
      ? Math.max(0, customerCodAmount - subtotal - deliveryCharge)
      : 0;
    const estPathaoCodFee = orderType === "reseller" && customerCodAmount > 0
      ? Math.round(customerCodAmount * 0.01)
      : 0;
    const estPathaoTotal = orderType === "reseller" ? deliveryCharge + estPathaoCodFee : 0;
    const estExtraCourierFee = orderType === "reseller" && estPathaoTotal > deliveryCharge
      ? Math.round(estPathaoTotal - deliveryCharge)
      : 0;
    const resellerProfit = orderType === "reseller"
      ? Math.max(0, grossResellerProfit - estExtraCourierFee)
      : 0;

    // ---- orderNumber, collision হলে ৩ বার retry ----
    let order = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { orderNumber, serial } = await nextOrderIdentity();
        const finalOrderNote = (note || "").trim();

        order = await Order.create({
          customerName,
          customerEmail,
          phone,
          district,
          thana,
          address,
          note: finalOrderNote,
          items,
          deliveryZone: finalDeliveryZone,
          deliveryType: isUrgent ? "urgent" : "standard",
          deliveryCharge,
          discount,
          couponCode: (body.couponCode || "").trim(),
          commission,
          commissionNote,
          subtotal,
          totalCost,
          total,
          shippedBy: "Jisan",
          stockDeducted: true,
          orderNumber,
          serial,
          accessToken: crypto.randomBytes(12).toString("hex"),
          firebaseUid,
          status: "Pending",
          isFlagged,
          flagReason,
          pendingOrdersCount: recentOrdersCount,
          orderType,
          courierDetails: orderType === "reseller" ? {
            courierName: "Pathao",
            chargedWeightKg: 0.5,
            pathaoDeliveryFee: deliveryCharge,
            pathaoCodFee: estPathaoCodFee,
            pathaoTotalCharge: estPathaoTotal,
            extraCourierDeduction: estExtraCourierFee,
          } : undefined,
          resellerDetails: orderType === "reseller" ? {
            resellerUid: resellerUid || resellerCustomerDoc?.firebaseUid || "",
            resellerEmail: resellerEmail || resellerCustomerDoc?.email || "",
            resellerName: body.resellerName || resellerCustomerDoc?.name || user?.displayName || user?.name || "Reseller",
            storeName: body.storeName || resellerCustomerDoc?.resellerStoreName || "",
            storePhone: body.storePhone || resellerCustomerDoc?.resellerStorePhone || "",
            customerCodAmount,
            baseCost: subtotal,
            deliveryFee: deliveryCharge,
            grossProfit: grossResellerProfit,
            extraCourierFee: estExtraCourierFee,
            pathaoDeliveryFee: deliveryCharge,
            pathaoCodFee: estPathaoCodFee,
            resellerProfit,
            settledToWallet: false,
          } : undefined,
          wholesaleDetails: orderType === "wholesale" ? {
            businessName: body.businessName || "",
            tradeLicense: body.tradeLicense || "",
            totalItemsQty: items.reduce((s, it) => s + it.quantity, 0),
            wholesaleSavings: totalSavings,
          } : undefined,
        });

        if (firebaseUid && orderType !== "reseller") {
          Customer.findOneAndUpdate(
            { firebaseUid },
            {
              $set: {
                phone,
                district,
                thana,
                address,
                name: customerName,
                ...(customerEmail ? { email: customerEmail } : {}),
              },
            },
            { upsert: true }
          ).catch((e) => console.error("Customer sync error:", e?.message));
        } else if (firebaseUid && orderType === "reseller") {
          const storeUpdates = {};
          if (body.storeName) storeUpdates.resellerStoreName = String(body.storeName).trim();
          if (body.storePhone) storeUpdates.resellerStorePhone = String(body.storePhone).trim();
          if (Object.keys(storeUpdates).length > 0) {
            Customer.findOneAndUpdate(
              { firebaseUid },
              { $set: storeUpdates }
            ).catch((e) => console.error("Reseller store sync error:", e?.message));
          }
        }

        // Asynchronously send order confirmation email if customer email exists
        if (customerEmail) {
          import("@/lib/mailer")
            .then(({ sendOrderConfirmationEmail }) => {
              sendOrderConfirmationEmail(order).catch((err) =>
                console.error("Async email dispatch error:", err?.message)
              );
            })
            .catch(() => { });
        }

        break;
      } catch (e) {
        if (e?.code === 11000 && attempt < 2) continue;
        throw e;
      }
    }

    if (!order) {
      await releaseAllocations(doneAllocations);
      throw new Error("অর্ডার তৈরি করা যায়নি");
    }

    return NextResponse.json(
      {
        _id: order._id,
        orderNumber: order.orderNumber,
        total: order.total,
        subtotal: order.subtotal,
        deliveryCharge: order.deliveryCharge,
        isFlagged: order.isFlagged,
        pendingOrdersCount: order.pendingOrdersCount,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("ORDER ERROR:", error);
    await rollback();
    return NextResponse.json(
      { message: error?.message || "অর্ডার সম্পন্ন হয়নি, আবার চেষ্টা করুন" },
      { status: 500 }
    );
  }
}
