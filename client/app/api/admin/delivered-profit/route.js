import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order, Product, SiteSettings } from "@/lib/models";
import { requireAdmin } from "@/lib/adminGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

function computeFreeDeliveryDefault(order, deliveryInside = 70, deliveryOutside = 130) {
  const zone = String(order.deliveryZone || "").toLowerCase();
  const dtype = String(order.deliveryType || "").toLowerCase();
  if (dtype === "urgent") return 250;
  if (zone === "outside_dhaka" || (order.district && !String(order.district).toLowerCase().includes("dhaka"))) {
    return deliveryOutside;
  }
  return deliveryInside;
}

function computeDeliveryDeduction(order, deliveryInside = 70, deliveryOutside = 130) {
  if (
    order.deliveryCostDeduction !== null &&
    order.deliveryCostDeduction !== undefined &&
    !Number.isNaN(Number(order.deliveryCostDeduction))
  ) {
    return Math.max(0, Number(order.deliveryCostDeduction));
  }
  const customerPaidDelivery = Math.max(0, Number(order.deliveryCharge || 0));
  const cd = order.courierDetails || {};
  const rd = order.resellerDetails || {};
  const recordedPathaoTotal = Math.max(
    0,
    Number(
      cd.pathaoTotalCharge ||
        ((cd.pathaoDeliveryFee || rd.pathaoDeliveryFee || 0) + (cd.pathaoCodFee || rd.pathaoCodFee || 0))
    )
  );

  // Reseller COD includes customer delivery fee when > 0, so Pathao deducts it from COD.
  // If Pathao actual total > base delivery (70/130), Pathao deducts the full pathaoTotalCharge (and excess came from resellerProfit).
  if (order.orderType === "reseller") {
    const baseDel = customerPaidDelivery > 0
      ? customerPaidDelivery
      : computeFreeDeliveryDefault(order, deliveryInside, deliveryOutside);
    return recordedPathaoTotal > baseDel ? recordedPathaoTotal : baseDel;
  }

  // Normal retail/wholesale: customer deliveryCharge is already excluded from itemsSellTotal.
  // If deliveryCharge === 0 (Free Delivery), full courier cost comes out of our profit.
  if (customerPaidDelivery === 0) {
    const freeBase = computeFreeDeliveryDefault(order, deliveryInside, deliveryOutside);
    return recordedPathaoTotal > freeBase ? recordedPathaoTotal : freeBase;
  }

  // Paid delivery on retail/wholesale: only excess above customer-paid delivery reduces LIORA profit.
  if (recordedPathaoTotal > customerPaidDelivery) {
    return recordedPathaoTotal - customerPaidDelivery;
  }
  return 0;
}

export async function GET(req) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    await connectToDatabase();

    const [orders, settingsDoc] = await Promise.all([
      Order.find({
        status: { $in: ["Delivered", "delivered", "Completed", "completed"] },
        isDeleted: { $ne: true },
      })
        .sort({ serial: -1, createdAt: -1 })
        .lean(),
      SiteSettings.findOne().select("deliveryInside deliveryOutside").lean(),
    ]);

    const deliveryInside = Number(settingsDoc?.deliveryInside || 70);
    const deliveryOutside = Number(settingsDoc?.deliveryOutside || 130);

    const zeroCostProductIds = new Set();
    for (const o of orders) {
      for (const it of o.items || []) {
        const buy = Number(it.purchasePrice || it.costAtSale || 0);
        if (buy <= 0 && it.productId) {
          zeroCostProductIds.add(String(it.productId));
        }
      }
    }

    const catalogCostMap = {};
    if (zeroCostProductIds.size > 0) {
      const prods = await Product.find({
        _id: { $in: Array.from(zeroCostProductIds) },
      })
        .select("_id purchasePrice")
        .lean();
      for (const p of prods) {
        if (Number(p.purchasePrice) > 0) {
          catalogCostMap[String(p._id)] = Number(p.purchasePrice);
        }
      }
    }

    const formattedOrders = orders.map((order) => {
      const items = (order.items || []).map((it) => {
        const qty = Math.max(1, Number(it.quantity) || 1);
        const sellPrice = Math.max(
          0,
          Number(it.price !== undefined && it.price !== null ? it.price : it.offerPrice || 0)
        );
        const buyPrice = Math.max(0, Number(it.purchasePrice || it.costAtSale || 0));
        const catalogSuggestedCost = it.productId ? catalogCostMap[String(it.productId)] || 0 : 0;
        return {
          productId: it.productId ? String(it.productId) : "",
          productName: it.productName || it.name || "Product",
          quantity: qty,
          buyPrice,
          sellPrice,
          lineCost: buyPrice * qty,
          lineSell: sellPrice * qty,
          lineProfit: (sellPrice - buyPrice) * qty,
          suggestedCost: catalogSuggestedCost,
          categoryName: it.categoryName || "",
          brandName: it.brandName || "",
          image: it.image || "",
        };
      });

      const itemsCostTotal = items.reduce((s, it) => s + it.lineCost, 0);
      const itemsSellTotal = items.reduce((s, it) => s + it.lineSell, 0);
      const discount = Math.max(0, Number(order.discount || 0));
      const deliveryCharge = Math.max(0, Number(order.deliveryCharge || 0));
      const isFreeDelivery = deliveryCharge === 0;
      const deliveryCostDeduction = computeDeliveryDeduction(order, deliveryInside, deliveryOutside);

      const isReseller = order.orderType === "reseller";
      const rd = order.resellerDetails || {};
      const cd = order.courierDetails || {};
      const pathaoDeliveryFee = Math.max(0, Number(cd.pathaoDeliveryFee ?? rd.pathaoDeliveryFee ?? 0));
      const pathaoCodFee = Math.max(0, Number(cd.pathaoCodFee ?? rd.pathaoCodFee ?? 0));
      const pathaoTotalCharge = Math.max(0, Number(cd.pathaoTotalCharge || (pathaoDeliveryFee + pathaoCodFee)));
      const chargedWeightKg = Number(cd.chargedWeightKg || 0.5);
      const extraCourierFee = Math.max(0, Number(rd.extraCourierFee ?? cd.extraCourierDeduction ?? 0));
      const grossResellerProfit = isReseller ? Math.max(0, Number(rd.grossProfit || (Number(rd.resellerProfit || 0) + extraCourierFee))) : 0;
      const customerCodAmount = isReseller
        ? Math.max(0, Number(rd.customerCodAmount || order.total || itemsSellTotal + deliveryCharge))
        : 0;
      const resellerProfit = isReseller ? Math.max(0, Number(rd.resellerProfit || 0)) : 0;

      // For Reseller: Pathao collects customerCodAmount -> deduct courier delivery fee, reseller's share, and discount -> remainder is LIORA's net revenue.
      // For Retail/Wholesale: itemsSellTotal - discount is LIORA's product revenue; subtract free-delivery courier cost if free delivery.
      const grossCollection = isReseller ? customerCodAmount : itemsSellTotal;
      const netRevenue = isReseller
        ? Math.max(0, customerCodAmount - deliveryCostDeduction - resellerProfit - discount)
        : Math.max(0, itemsSellTotal - discount - deliveryCostDeduction);
      const netProfit = netRevenue - itemsCostTotal;

      return {
        _id: String(order._id),
        orderNumber: order.orderNumber || String(order._id).slice(-8),
        serial: order.serial || null,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        customerName: order.customerName || "",
        phone: order.phone || "",
        district: order.district || "",
        thana: order.thana || "",
        orderType: order.orderType || "retail",
        isReseller,
        resellerName: rd.resellerName || rd.storeName || "",
        resellerStore: rd.storeName || "",
        customerCodAmount,
        resellerProfit,
        grossResellerProfit,
        extraCourierFee,
        pathaoDeliveryFee,
        pathaoCodFee,
        pathaoTotalCharge,
        chargedWeightKg,
        grossCollection,
        shippedBy: order.shippedBy || "Jisan",
        courierStatus: order.courierDetails?.courierStatus || "",
        consignmentId: order.courierDetails?.consignmentId || "",
        items,
        itemsCount: items.length,
        totalQty: items.reduce((s, it) => s + it.quantity, 0),
        itemsCostTotal,
        itemsSellTotal,
        discount,
        deliveryCharge,
        isFreeDelivery,
        deliveryCostDeduction,
        hasExplicitDeduction:
          order.deliveryCostDeduction !== null && order.deliveryCostDeduction !== undefined,
        netRevenue,
        total: Number(order.total || 0),
        netProfit,
        profitNote: order.profitNote || "",
        paymentReceived: Boolean(order.paymentReceived),
        paymentReceivedAt: order.paymentReceivedAt || null,
        paymentReceivedMethod: order.paymentReceivedMethod || "",
        paymentReceivedNote: order.paymentReceivedNote || "",
        rawOrder: order,
      };
    });

    return NextResponse.json(
      {
        orders: formattedOrders,
        settings: { deliveryInside, deliveryOutside },
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}

export async function PATCH(req) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const body = await req.json();
    const { action } = body;

    if (action === "toggle_payment" || action === "bulk_payment") {
      const orderIds = Array.isArray(body.orderIds)
        ? body.orderIds.filter(Boolean)
        : body.orderId
        ? [body.orderId]
        : [];

      if (orderIds.length === 0) {
        return NextResponse.json({ message: "কোনো অর্ডার সিলেক্ট করা হয়নি" }, { status: 400 });
      }

      const paymentReceived = Boolean(body.paymentReceived);
      const updatePayload = {
        paymentReceived,
        paymentReceivedAt: paymentReceived ? new Date() : null,
        paymentReceivedMethod: paymentReceived
          ? String(body.paymentReceivedMethod || "Pathao / Cash").trim().slice(0, 80)
          : "",
        paymentReceivedNote: paymentReceived
          ? String(body.paymentReceivedNote || "").trim().slice(0, 200)
          : "",
      };

      const result = await Order.updateMany(
        { _id: { $in: orderIds } },
        { $set: updatePayload }
      );

      return NextResponse.json({
        ok: true,
        modifiedCount: result.modifiedCount ?? result.nModified ?? orderIds.length,
        paymentReceived,
        ...updatePayload,
      });
    }

    if (action === "update_pricing") {
      const { orderId } = body;
      if (!orderId) {
        return NextResponse.json({ message: "Order ID required" }, { status: 400 });
      }

      const order = await Order.findById(orderId);
      if (!order) {
        return NextResponse.json({ message: "Order not found" }, { status: 404 });
      }

      if (Array.isArray(body.items) && body.items.length > 0) {
        let newSubtotal = 0;
        let newTotalCost = 0;

        order.items = body.items.map((it, idx) => {
          const existing = order.items?.[idx] || {};
          const qty = Math.max(1, Number(it.quantity ?? existing.quantity) || 1);
          const sellPrice = Math.max(0, Number(it.sellPrice ?? it.price ?? existing.price) || 0);
          const buyPrice = Math.max(
            0,
            Number(it.buyPrice ?? it.purchasePrice ?? existing.purchasePrice ?? existing.costAtSale) || 0
          );

          newSubtotal += sellPrice * qty;
          newTotalCost += buyPrice * qty;

          return {
            productId: existing.productId || it.productId,
            productName: it.productName || existing.productName || "Product",
            quantity: qty,
            price: sellPrice,
            customerPrice: existing.customerPrice || 0,
            purchasePrice: buyPrice,
            costAtSale: buyPrice,
            allocations: existing.allocations || [],
            originalPrice: existing.originalPrice || sellPrice,
            categoryName: existing.categoryName || it.categoryName || "",
            brandName: existing.brandName || it.brandName || "",
            image: existing.image || it.image || "",
          };
        });

        order.subtotal = newSubtotal;
        order.totalCost = newTotalCost;
      }

      if (body.discount !== undefined) {
        order.discount = Math.max(0, Number(body.discount) || 0);
      }
      if (body.deliveryCharge !== undefined) {
        order.deliveryCharge = Math.max(0, Number(body.deliveryCharge) || 0);
      }
      if (
        body.deliveryCostDeduction !== undefined &&
        body.deliveryCostDeduction !== null &&
        body.deliveryCostDeduction !== ""
      ) {
        order.deliveryCostDeduction = Math.max(0, Number(body.deliveryCostDeduction) || 0);
      } else if (body.deliveryCostDeduction === null || body.deliveryCostDeduction === "") {
        order.deliveryCostDeduction = null;
      }
      if (typeof body.profitNote === "string") {
        order.profitNote = body.profitNote.trim().slice(0, 300);
      }

      // Support editing Reseller COD collection & Reseller Payout deduction
      if (order.orderType === "reseller") {
        if (!order.resellerDetails) order.resellerDetails = {};
        if (body.customerCodAmount !== undefined && body.customerCodAmount !== "") {
          order.resellerDetails.customerCodAmount = Math.max(0, Number(body.customerCodAmount) || 0);
        }
        if (body.resellerProfit !== undefined && body.resellerProfit !== "") {
          order.resellerDetails.resellerProfit = Math.max(0, Number(body.resellerProfit) || 0);
        }
        order.resellerDetails.baseCost = order.subtotal;
        order.resellerDetails.deliveryFee = order.deliveryCharge;
        order.markModified("resellerDetails");
      }

      if (typeof body.paymentReceived === "boolean") {
        order.paymentReceived = body.paymentReceived;
        order.paymentReceivedAt = body.paymentReceived ? (order.paymentReceivedAt || new Date()) : null;
      }
      if (typeof body.paymentReceivedMethod === "string") {
        order.paymentReceivedMethod = body.paymentReceivedMethod.trim().slice(0, 80);
      }
      if (typeof body.paymentReceivedNote === "string") {
        order.paymentReceivedNote = body.paymentReceivedNote.trim().slice(0, 200);
      }

      order.total = Math.max(
        0,
        (order.subtotal || 0) + (order.deliveryCharge || 0) - (order.discount || 0)
      );

      await order.save();

      return NextResponse.json({
        ok: true,
        message: "অর্ডারের কেনা/বিক্রি ও লাভ হিসাব আপডেট হয়েছে",
        orderId: String(order._id),
      });
    }

    return NextResponse.json({ message: "Unknown action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ message: error.message }, { status: 500 });
  }
}
