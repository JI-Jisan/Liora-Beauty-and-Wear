import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order } from "@/lib/models";
import { getAdminFromRequest } from "@/lib/adminGuard";
import { createPathaoSingleOrder, createPathaoBulkOrders, getPathaoPricePlan } from "@/lib/pathao";
import { applyCourierFeeToOrder } from "@/lib/courierFeeHelper";

export const runtime = "nodejs";

function computeCod(order, overrideCod) {
  let cod = Number(order.total || 0);
  if (order.orderType === "reseller" && order.resellerDetails?.customerCodAmount > 0) {
    cod = Number(order.resellerDetails.customerCodAmount);
  }
  if (typeof overrideCod !== "undefined" && !isNaN(Number(overrideCod))) {
    cod = Math.max(0, Number(overrideCod));
  }
  return Math.max(0, Math.round(cod));
}

function buildOrderAddress(order, overrideAddress = "") {
  const custom = String(overrideAddress || "").trim();
  if (custom) return custom;
  return [order.address, order.thana, order.district]
    .map((s) => String(s || "").trim())
    .filter(Boolean)
    .join(", ");
}

function isAlreadyDispatched(order) {
  return Boolean(
    order?.courierDetails?.consignmentId ||
      order?.courierDetails?.trackingCode ||
      order?.courierDetails?.courierStatus === "bulk_queued"
  );
}

export async function POST(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json(
      { message: "Unauthorized. Admin token required." },
      { status: 401 }
    );
  }

  try {
    await connectToDatabase();
    const body = await req.json();
    const {
      orderId,
      orderIds,
      note,
      overrideCod,
      overrideAddress,
      itemWeight = 0.5,
      deliveryType = 48,
      cityId = null,
      zoneId = null,
    } = body;

    // Collect normalized target IDs (supports single orderId or array orderIds)
    const requestedIds = Array.from(
      new Set(
        [
          ...(Array.isArray(orderIds) ? orderIds : []),
          ...(orderId ? [orderId] : []),
        ]
          .filter(Boolean)
          .map(String)
      )
    );

    if (requestedIds.length === 0) {
      return NextResponse.json(
        { message: "অর্ডার সিলেক্ট করুন (orderId বা orderIds দিন)।" },
        { status: 400 }
      );
    }

    const dbOrders = await Order.find({ _id: { $in: requestedIds } });
    if (!dbOrders || dbOrders.length === 0) {
      return NextResponse.json({ message: "কোনো অর্ডার খুঁজে পাওয়া যায়নি।" }, { status: 404 });
    }

    // Filter out already dispatched or cancelled orders
    const dispatchableOrders = dbOrders.filter(
      (o) => !isAlreadyDispatched(o) && o.status !== "Cancelled"
    );

    if (dispatchableOrders.length === 0) {
      const first = dbOrders[0];
      return NextResponse.json(
        {
          message: first?.courierDetails?.trackingCode
            ? `ইতিমধ্যে Pathao-তে পাঠানো আছে (Consignment ID: ${first.courierDetails.trackingCode})`
            : "সিলেক্ট করা অর্ডারগুলো ইতিমধ্যে কুরিয়ারে পাঠানো হয়েছে অথবা Cancelled।",
          alreadyDispatched: true,
        },
        { status: 400 }
      );
    }

    // ── CASE A: SINGLE ORDER (1 order -> Pathao Single API /aladdin/api/v1/orders) ──
    if (dispatchableOrders.length === 1) {
      const order = dispatchableOrders[0];
      const codAmount = computeCod(order, overrideCod);
      const merchantOrderId =
        order.orderNumber || `LIORA-${String(order._id).slice(-6).toUpperCase()}`;

      const result = await createPathaoSingleOrder({
        merchant_order_id: merchantOrderId,
        customerName: order.customerName,
        phone: order.phone,
        address: order.address,
        thana: order.thana,
        district: order.district,
        recipient_address: buildOrderAddress(order, overrideAddress),
        items: order.items,
        codAmount,
        item_weight: Number(itemWeight) || 0.5,
        delivery_type: Number(deliveryType) || 48,
        note: note || order.note || "LIORA Authentic Beauty & Wear - Cash on Delivery",
        cityId,
        zoneId,
      });

      order.courierDetails = {
        courierName: "Pathao",
        consignmentId: result.consignmentId,
        trackingCode: result.consignmentId,
        courierStatus: result.status,
        codAmount,
        chargedWeightKg: Number(itemWeight) || 0.5,
        dispatchedAt: new Date(),
        lastSyncedAt: new Date(),
      };

      let actualDeliveryFee = Number(result.deliveryFee || 0);
      if (actualDeliveryFee <= 0) {
        const plan = await getPathaoPricePlan({
          district: order.district,
          thana: order.thana,
          address: buildOrderAddress(order, overrideAddress),
          cityId,
          zoneId,
          itemWeight: Number(itemWeight) || 0.5,
          deliveryType: Number(deliveryType) || 48,
        });
        if (plan?.price > 0) actualDeliveryFee = plan.price;
      }

      if (actualDeliveryFee > 0) {
        await applyCourierFeeToOrder(order, {
          pathaoDeliveryFee: actualDeliveryFee,
          chargedWeightKg: Number(itemWeight) || 0.5,
          codPct: 1,
          syncWalletIfSettled: false,
        });
      }

      if (order.status === "Pending" || order.status === "Confirmed") {
        order.status = "Shipped";
        order.isFlagged = false;
      }

      await order.save();

      return NextResponse.json({
        success: true,
        mode: "single",
        message: `🐆 সিঙ্গেল অর্ডার Pathao-তে বুক সম্পন্ন! Consignment ID: ${result.consignmentId}`,
        consignmentId: result.consignmentId,
        trackingCode: result.consignmentId,
        status: result.status,
        deliveryFee: result.deliveryFee,
        orders: [order],
        order,
      });
    }

    // ── CASE B: BULK ORDER (2+ orders -> Pathao Bulk API /aladdin/api/v1/orders/bulk) ──
    const bulkInputs = dispatchableOrders.map((order) => {
      const codAmount = computeCod(order, undefined);
      const merchantOrderId =
        order.orderNumber || `LIORA-${String(order._id).slice(-6).toUpperCase()}`;

      return {
        _dbOrder: order,
        codAmount,
        payload: {
          merchant_order_id: merchantOrderId,
          customerName: order.customerName,
          phone: order.phone,
          address: order.address,
          thana: order.thana,
          district: order.district,
          recipient_address: buildOrderAddress(order, overrideAddress),
          items: order.items,
          codAmount,
          item_weight: Number(itemWeight) || 0.5,
          delivery_type: Number(deliveryType) || 48,
          note: order.note || "LIORA Authentic Beauty & Wear - Cash on Delivery",
        },
      };
    });

    // Send via official /aladdin/api/v1/orders/bulk (chunked cleanly in batches of 50)
    const batchSize = 50;
    for (let i = 0; i < bulkInputs.length; i += batchSize) {
      const chunk = bulkInputs.slice(i, i + batchSize).map((x) => x.payload);
      await createPathaoBulkOrders(chunk);
    }

    // Persist queued courier details & Shipped status on every batched order
    const updatedOrders = [];
    const now = new Date();
    await Promise.all(
      bulkInputs.map(async ({ _dbOrder, codAmount }) => {
        _dbOrder.courierDetails = {
          courierName: "Pathao",
          consignmentId: "",
          trackingCode: "",
          courierStatus: "bulk_queued",
          codAmount,
          chargedWeightKg: Number(itemWeight) || 0.5,
          dispatchedAt: now,
          lastSyncedAt: now,
        };
        if (_dbOrder.status === "Pending" || _dbOrder.status === "Confirmed") {
          _dbOrder.status = "Shipped";
          _dbOrder.isFlagged = false;
        }
        await _dbOrder.save();
        updatedOrders.push(_dbOrder);
      })
    );

    return NextResponse.json({
      success: true,
      mode: "bulk",
      queuedCount: updatedOrders.length,
      message: `📦 ${updatedOrders.length}টি অর্ডার একসাথে Pathao Bulk Order-এ পাঠানো হয়েছে!`,
      orders: updatedOrders,
    });
  } catch (err) {
    console.error("Pathao send error:", err);
    return NextResponse.json(
      { message: err.message || "Pathao পার্সেল বুকিং ব্যর্থ হয়েছে" },
      { status: 500 }
    );
  }
}
