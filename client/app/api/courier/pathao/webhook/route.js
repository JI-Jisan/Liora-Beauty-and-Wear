import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order, Product, Customer, ResellerLedger } from "@/lib/models";

export const runtime = "nodejs";

const WEBHOOK_SECRET =
  process.env.PATHAO_WEBHOOK_SECRET || "f3992ecc-59da-4cbe-a049-a13da2018d69";

export async function POST(req) {
  try {
    await connectToDatabase();
    const body = await req.json().catch(() => ({}));

    const consignmentId = body.consignment_id ? String(body.consignment_id).trim() : "";
    const merchantOrderId = body.merchant_order_id ? String(body.merchant_order_id).trim() : "";
    const rawEvent = String(body.event || "").toLowerCase().trim();
    const rawStatus = String(
      body.order_status_slug || body.order_status || rawEvent || ""
    )
      .toLowerCase()
      .trim();

    // Handle Pathao integration test ping smoothly
    if (rawEvent === "webhook_integration" || (!consignmentId && !merchantOrderId)) {
      return NextResponse.json(
        { success: true, message: "Pathao webhook endpoint active" },
        {
          status: 202,
          headers: { "X-Pathao-Merchant-Webhook-Integration-Secret": WEBHOOK_SECRET },
        }
      );
    }

    const query = {
      $or: [
        consignmentId ? { "courierDetails.consignmentId": consignmentId } : null,
        consignmentId ? { "courierDetails.trackingCode": consignmentId } : null,
        merchantOrderId ? { orderNumber: merchantOrderId } : null,
      ].filter(Boolean),
    };

    const order = await Order.findOne(query);
    if (!order) {
      return NextResponse.json(
        { message: "Order not found" },
        {
          status: 202,
          headers: { "X-Pathao-Merchant-Webhook-Integration-Secret": WEBHOOK_SECRET },
        }
      );
    }

    if (!order.courierDetails) {
      order.courierDetails = { courierName: "Pathao" };
    }
    order.courierDetails.courierName = "Pathao";
    if (consignmentId) {
      order.courierDetails.consignmentId = consignmentId;
      order.courierDetails.trackingCode = consignmentId;
    }
    if (rawStatus) {
      order.courierDetails.courierStatus = rawStatus;
    }
    order.courierDetails.lastSyncedAt = new Date();

    // 1. Delivered -> update status & credit reseller wallet if applicable
    if (
      (rawStatus.includes("delivered") || rawEvent === "order.delivered") &&
      !rawStatus.includes("fail") &&
      !rawStatus.includes("return")
    ) {
      order.status = "Delivered";

      if (order.orderType === "reseller") {
        const profit = Number(order.resellerDetails?.resellerProfit) || 0;
        if (profit > 0 && !order.resellerDetails?.settledToWallet) {
          const resEmail = (order.resellerDetails?.resellerEmail || "").toLowerCase().trim();
          const resUid = order.resellerDetails?.resellerUid || "";

          let resCustomer = null;
          if (resUid) resCustomer = await Customer.findOne({ firebaseUid: resUid });
          if (!resCustomer && resEmail) resCustomer = await Customer.findOne({ email: resEmail });

          if (resCustomer) {
            resCustomer.walletBalance = (resCustomer.walletBalance || 0) + profit;
            await resCustomer.save();

            await ResellerLedger.create({
              resellerUid: resCustomer.firebaseUid || resUid,
              resellerEmail: resCustomer.email,
              type: "profit_credit",
              amount: profit,
              balanceAfter: resCustomer.walletBalance,
              status: "completed",
              note: `Pathao ডেলিভারি সম্পন্ন: অর্ডার #${order.orderNumber || order._id} কমিশন জমা`,
            });

            order.resellerDetails.settledToWallet = true;
          }
        }
      }
    }

    // 2. Returned / Cancelled -> mark Cancelled & restore stock safely
    if (
      rawStatus.includes("return") ||
      rawStatus.includes("cancel") ||
      rawEvent === "order.returned" ||
      rawEvent === "order.pickup-cancelled"
    ) {
      if (order.status !== "Cancelled") {
        order.status = "Cancelled";

        if (!order.stockRestored && Array.isArray(order.items)) {
          for (const item of order.items) {
            if (item.productId) {
              const prod = await Product.findByIdAndUpdate(
                item.productId,
                { $inc: { stockQuantity: item.quantity } },
                { new: true }
              );
              if (prod && prod.stockQuantity > 0 && prod.stockStatus === "Out of Stock") {
                await Product.findByIdAndUpdate(item.productId, {
                  stockStatus: "In Stock",
                  inStock: true,
                });
              }
            }
          }
          order.stockRestored = true;
        }
      }
    }

    await order.save();

    return NextResponse.json(
      {
        success: true,
        message: `Pathao order synced: ${rawStatus || rawEvent}`,
        orderId: order._id,
        status: order.status,
      },
      {
        status: 202,
        headers: { "X-Pathao-Merchant-Webhook-Integration-Secret": WEBHOOK_SECRET },
      }
    );
  } catch (err) {
    console.error("Pathao webhook error:", err);
    return NextResponse.json({ message: err.message }, { status: 500 });
  }
}
