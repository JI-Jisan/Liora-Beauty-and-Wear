import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order } from "@/lib/models";
import { getAdminFromRequest } from "@/lib/adminGuard";
import { getPathaoOrderInfo } from "@/lib/pathao";

export const runtime = "nodejs";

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
        if (!order.courierDetails) order.courierDetails = { courierName: "Pathao" };
        order.courierDetails.courierStatus = info.orderStatus || order.courierDetails.courierStatus;
        order.courierDetails.lastSyncedAt = new Date();
        const slug = String(info.orderStatusSlug || info.orderStatus || "").toLowerCase();
        if (slug.includes("delivered") && !slug.includes("fail") && !slug.includes("return")) {
          order.status = "Delivered";
        } else if (slug.includes("return") || slug.includes("cancel")) {
          order.status = "Cancelled";
        }
        await order.save();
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
