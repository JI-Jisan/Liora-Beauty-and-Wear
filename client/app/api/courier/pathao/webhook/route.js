import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order } from "@/lib/models";
import { getPathaoOrderInfo } from "@/lib/pathao";
import { applyPathaoOrderStatusUpdate } from "@/lib/pathaoSync";

export const runtime = "nodejs";

const DEFAULT_WEBHOOK_SECRET = "f3992ecc-59da-4cbe-a049-a13da2018d69";

export async function POST(req) {
  try {
    const incomingSig = (req.headers.get("x-pathao-signature") || "").trim();
    const configuredSecret = (process.env.PATHAO_WEBHOOK_SECRET || "").trim();

    // If strict env secret is configured and Pathao sent a mismatched signature, reject
    if (configuredSecret && incomingSig && incomingSig !== configuredSecret) {
      return NextResponse.json({ message: "Invalid Pathao signature" }, { status: 401 });
    }

    const replySecret = configuredSecret || incomingSig || DEFAULT_WEBHOOK_SECRET;
    const responseHeaders = {
      "X-Pathao-Merchant-Webhook-Integration-Secret": replySecret,
    };

    const body = await req.json().catch(() => ({}));
    const consignmentId = body.consignment_id ? String(body.consignment_id).trim() : "";
    const merchantOrderId = body.merchant_order_id ? String(body.merchant_order_id).trim() : "";
    const rawEvent = String(body.event || "").toLowerCase().trim();
    let rawStatus = String(
      body.order_status_slug || body.order_status || rawEvent || ""
    )
      .toLowerCase()
      .trim();

    // Respond immediately to Pathao webhook integration test ping
    if (rawEvent === "webhook_integration" || (!consignmentId && !merchantOrderId)) {
      return NextResponse.json(
        { success: true, message: "Pathao webhook verified & active" },
        { status: 202, headers: responseHeaders }
      );
    }

    await connectToDatabase();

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
        { success: true, message: "Order not found in store" },
        { status: 202, headers: responseHeaders }
      );
    }

    let feeDetails = {
      deliveryFee: body.delivery_fee !== undefined ? Number(body.delivery_fee) : null,
      codFee: body.cod_fee !== undefined ? Number(body.cod_fee) : null,
      totalFee: body.total_fee !== undefined ? Number(body.total_fee) : null,
      itemWeight: body.item_weight !== undefined ? Number(body.item_weight) : null,
    };

    // Authoritatively verify live status & fee info with Pathao API when consignmentId is available
    if (consignmentId) {
      try {
        const liveInfo = await getPathaoOrderInfo(consignmentId);
        if (liveInfo?.success) {
          if (liveInfo.orderStatusSlug || liveInfo.orderStatus) {
            rawStatus = String(liveInfo.orderStatusSlug || liveInfo.orderStatus).toLowerCase().trim();
          }
          if (liveInfo.deliveryFee > 0) feeDetails.deliveryFee = liveInfo.deliveryFee;
          if (liveInfo.codFee > 0) feeDetails.codFee = liveInfo.codFee;
          if (liveInfo.totalFee > 0) feeDetails.totalFee = liveInfo.totalFee;
          if (liveInfo.itemWeight) feeDetails.itemWeight = liveInfo.itemWeight;
        }
      } catch {
        // Proceed with webhook status if live lookup momentarily times out
      }
    }

    await applyPathaoOrderStatusUpdate(order, {
      consignmentId,
      rawStatus,
      rawEvent,
      ...feeDetails,
    });

    return NextResponse.json(
      {
        success: true,
        message: `Pathao order synced: ${rawStatus || rawEvent}`,
        orderId: order._id,
        status: order.status,
      },
      { status: 202, headers: responseHeaders }
    );
  } catch (err) {
    console.error("Pathao webhook error:", err);
    return NextResponse.json({ message: err.message }, { status: 500 });
  }
}
