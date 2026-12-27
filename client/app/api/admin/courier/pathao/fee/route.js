import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Order } from "@/lib/models";
import { requireAdmin } from "@/lib/adminGuard";
import { applyCourierFeeToOrder } from "@/lib/courierFeeHelper";

export const runtime = "nodejs";

/**
 * Allows Admin to manually set/adjust Pathao Weight, Delivery Fee & COD Fee (1%)
 * for any order (Reseller or Wholesale). If total Pathao fee exceeds invoiced base fee (70/130),
 * deducts only the excess from Reseller profit & syncs wallet cleanly; if <= base fee, keeps 70/130.
 */
export async function PATCH(req) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const body = await req.json();
    const {
      orderId,
      chargedWeightKg,
      pathaoDeliveryFee,
      pathaoCodFee,
      pathaoTotalCharge,
    } = body;

    if (!orderId) {
      return NextResponse.json({ message: "Order ID প্রয়োজন" }, { status: 400 });
    }

    const order = await Order.findById(orderId);
    if (!order) {
      return NextResponse.json({ message: "অর্ডার পাওয়া যায়নি" }, { status: 404 });
    }

    const summary = await applyCourierFeeToOrder(order, {
      chargedWeightKg,
      pathaoDeliveryFee,
      pathaoCodFee,
      pathaoTotalCharge,
      codPct: 1,
      syncWalletIfSettled: true,
    });

    await order.save();

    return NextResponse.json({
      success: true,
      message:
        summary.extraCourierDeduction > 0
          ? `✅ Pathao চার্জ আপডেট হয়েছে: Delivery ৳${summary.delFee} + COD ৳${summary.codFee} = ৳${summary.totalCharge} (বাড়তি ৳${summary.extraCourierDeduction} রিসেলার লাভ থেকে সমন্বয় হয়েছে)`
          : `✅ Pathao চার্জ আপডেট হয়েছে: Delivery ৳${summary.delFee} + COD ৳${summary.codFee} = ৳${summary.totalCharge} (নির্ধারিত ৳${summary.baseDeliveryFee} এর ভেতরেই থাকায় কোনো বাড়তি টাকা কাটা হয়নি)`,
      summary,
      order,
    });
  } catch (err) {
    console.error("PATCH /api/admin/courier/pathao/fee error:", err);
    return NextResponse.json({ message: err.message }, { status: 500 });
  }
}
