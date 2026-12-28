import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order } from "@/lib/models";
import { getAdminFromRequest } from "@/lib/adminGuard";
import { getPathaoOrderInfo } from "@/lib/pathao";
import { applyPathaoOrderStatusUpdate } from "@/lib/pathaoSync";

export const runtime = "nodejs";

// Single parcel live status check & sync
export async function GET(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get("code") || searchParams.get("consignmentId");
    const orderId = searchParams.get("orderId");

    if (!code) {
      return NextResponse.json({ message: "Consignment ID দিন" }, { status: 400 });
    }

    const info = await getPathaoOrderInfo(code);
    if (info?.success && orderId) {
      await connectToDatabase();
      const order = await Order.findById(orderId);
      if (order) {
        await applyPathaoOrderStatusUpdate(order, {
          consignmentId: code,
          rawStatus: info.orderStatusSlug || info.orderStatus,
          deliveryFee: info.deliveryFee || null,
          codFee: info.codFee || null,
          totalFee: info.totalFee || null,
          itemWeight: info.itemWeight || null,
        });
      }
    }

    return NextResponse.json(info);
  } catch (err) {
    console.error("Pathao track error:", err);
    return NextResponse.json(
      { success: false, message: err.message },
      { status: 500 }
    );
  }
}

// Batch auto-sync ALL active Shipped Pathao orders (auto-updates Delivered / Returned)
export async function POST(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const activeShipped = await Order.find({
      isDeleted: { $ne: true },
      $or: [
        {
          status: "Shipped",
          "courierDetails.courierName": "Pathao",
          $or: [
            { "courierDetails.consignmentId": { $exists: true, $ne: "" } },
            { "courierDetails.trackingCode": { $exists: true, $ne: "" } },
          ],
        },
        {
          status: "Delivered",
          orderType: "reseller",
          "resellerDetails.payoutInvoiceId": null,
          "courierDetails.pathaoTotalCharge": { $in: [null, 0] },
          $or: [
            { "courierDetails.consignmentId": { $exists: true, $ne: "" } },
            { "courierDetails.trackingCode": { $exists: true, $ne: "" } },
          ],
        },
      ],
    })
      .sort({ createdAt: -1 })
      .limit(50);

    let syncedCount = 0;
    let deliveredCount = 0;
    let returnedCount = 0;

    // Query Pathao in clean batches of 5
    const concurrency = 5;
    for (let i = 0; i < activeShipped.length; i += concurrency) {
      const batch = activeShipped.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (order) => {
          const cid = order.courierDetails?.consignmentId || order.courierDetails?.trackingCode;
          if (!cid) return;
          const info = await getPathaoOrderInfo(cid).catch(() => null);
          if (!info?.success) return;

          const prevStatus = order.status;
          await applyPathaoOrderStatusUpdate(order, {
            consignmentId: cid,
            rawStatus: info.orderStatusSlug || info.orderStatus,
            deliveryFee: info.deliveryFee || null,
            codFee: info.codFee || null,
            totalFee: info.totalFee || null,
            itemWeight: info.itemWeight || null,
          });
          syncedCount++;
          if (prevStatus !== "Delivered" && order.status === "Delivered") {
            deliveredCount++;
          } else if (prevStatus !== "Cancelled" && order.status === "Cancelled") {
            returnedCount++;
          }
        })
      );
    }

    return NextResponse.json({
      success: true,
      checked: activeShipped.length,
      syncedCount,
      deliveredCount,
      returnedCount,
      message:
        syncedCount === 0
          ? "কোনো অ্যাক্টিভ Pathao কনসাইনমেন্ট পাওয়া যায়নি।"
          : `✅ ${syncedCount}টি Pathao পার্সেল চেক সম্পন্ন (Delivered: ${deliveredCount}, Return/Cancel: ${returnedCount})`,
    });
  } catch (err) {
    console.error("Pathao batch sync error:", err);
    return NextResponse.json(
      { success: false, message: err.message },
      { status: 500 }
    );
  }
}
