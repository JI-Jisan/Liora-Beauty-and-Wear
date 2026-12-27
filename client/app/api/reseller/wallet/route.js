import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Customer, Order, ResellerLedger } from "@/lib/models";
import { getUserFromRequest } from "@/lib/firebaseAdmin";

export const runtime = "nodejs";

export async function GET(req) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ message: "লগইন করুন" }, { status: 401 });
    }

    await connectToDatabase();
    let customer = await Customer.findOne({ firebaseUid: user.uid });
    if (!customer && user.email) {
      customer = await Customer.findOne({ email: user.email.toLowerCase().trim() });
    }

    if (!customer) {
      return NextResponse.json({ message: "অ্যাকাউন্ট পাওয়া যায়নি" }, { status: 404 });
    }

    if (customer.status === "suspended") {
      return NextResponse.json({ message: "আপনার রিসেলার অ্যাকাউন্টটি স্থগিত (Suspended) রয়েছে", isSuspended: true }, { status: 403 });
    }

    if (customer.role !== "reseller" && customer.role !== "team_leader" && customer.role !== "admin") {
      return NextResponse.json({ message: "আপনি রিসেলার অ্যাকাউন্টে অনুমোদিত নন" }, { status: 403 });
    }

    const cleanEmail = (customer.email || user.email || "").toLowerCase().trim();

    const [rawOrders, ledger] = await Promise.all([
      Order.find({
        $or: [
          { "resellerDetails.resellerUid": user.uid },
          { "resellerDetails.resellerEmail": cleanEmail },
          { customerEmail: cleanEmail },
        ],
        orderType: "reseller",
        isDeleted: { $ne: true },
      })
        .sort({ createdAt: -1 })
        .limit(250)
        .lean(),
      ResellerLedger.find({
        isDeleted: { $ne: true },
        $or: [
          { resellerUid: user.uid },
          { resellerEmail: cleanEmail },
        ],
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean(),
    ]);

    let pendingProfit = 0;
    let totalEarned = 0;
    let unpaidDeliveredProfit = 0;

    const ordersById = new Map();
    const orders = rawOrders.map((ord) => {
      const rd = ord.resellerDetails || {};
      const p = Number(rd.resellerProfit) || 0;
      const isCancelled = ord.status === "Cancelled";
      const isInvoiced = !isCancelled && (rd.payoutStatus === "invoiced" || Boolean(rd.payoutInvoiceId));
      const isSettled = !isCancelled && (Boolean(rd.settledToWallet) || ord.status === "Delivered");

      let payoutStatus = "pending_delivery";
      if (isCancelled) payoutStatus = "cancelled";
      else if (isInvoiced) payoutStatus = "invoiced";
      else if (isSettled) payoutStatus = rd.payoutStatus === "preparing" ? "preparing" : rd.payoutStatus === "in_review" ? "in_review" : "due";

      if (!isCancelled) {
        if (isSettled) {
          totalEarned += p;
          if (!isInvoiced) unpaidDeliveredProfit += p;
        } else {
          pendingProfit += p;
        }
      }

      const cd = ord.courierDetails || {};
      const pathaoDeliveryFee = Number(rd.pathaoDeliveryFee || cd.pathaoDeliveryFee || 0);
      const pathaoCodFee = Number(rd.pathaoCodFee || cd.pathaoCodFee || 0);
      const pathaoTotalCharge = Number(cd.pathaoTotalCharge || (pathaoDeliveryFee + pathaoCodFee) || 0);
      const extraCourierFee = Number(rd.extraCourierFee || cd.extraCourierDeduction || 0);
      const grossProfit = rd.grossProfit !== null && rd.grossProfit !== undefined
        ? Number(rd.grossProfit)
        : p + extraCourierFee;

      const formatted = {
        ...ord,
        resellerDetails: {
          ...rd,
          customerCodAmount: Number(rd.customerCodAmount || ord.total || 0),
          baseCost: Number(rd.baseCost ?? ord.subtotal ?? 0),
          deliveryFee: Number(rd.deliveryFee ?? ord.deliveryCharge ?? 0),
          pathaoDeliveryFee,
          pathaoCodFee,
          pathaoTotalCharge,
          extraCourierFee,
          grossProfit,
          resellerProfit: p,
          payoutStatus,
          payoutReceiptNumber: rd.payoutReceiptNumber || "",
          paidAt: rd.paidAt || null,
        },
      };
      ordersById.set(String(ord._id), formatted);
      return formatted;
    });

    let totalPaid = 0;
    let paidCount = 0;
    let pendingWithdrawalAmount = 0;

    const payoutInvoices = ledger
      .filter((l) => l.type === "payout_withdrawal")
      .map((inv) => {
        const amt = Math.abs(inv.amount || 0);
        if (inv.status === "completed") {
          totalPaid += amt;
          paidCount++;
        } else if (inv.status === "pending") {
          pendingWithdrawalAmount += amt;
        }
        const paidIds = Array.isArray(inv.paidOrderIds) ? inv.paidOrderIds.map((x) => String(x)) : [];
        const linkedOrders = [];
        for (const oid of paidIds) {
          const found = ordersById.get(oid);
          if (found) linkedOrders.push(found);
        }
        // Fallback match by payoutInvoiceId if paidOrderIds wasn't populated
        if (linkedOrders.length === 0) {
          orders.forEach((o) => {
            if (String(o.resellerDetails?.payoutInvoiceId || "") === String(inv._id)) {
              linkedOrders.push(o);
            }
          });
        }
        return {
          ...inv,
          amountAbs: amt,
          linkedOrders,
        };
      });

    return NextResponse.json({
      success: true,
      walletBalance: customer.walletBalance || 0,
      resellerStoreName: customer.resellerStoreName || "",
      resellerStorePhone: customer.resellerStorePhone || "",
      isWeeklyStar: Boolean(customer.isWeeklyStar),
      starDiscountPct: customer.isWeeklyStar ? 10 : 8,
      teamLeaderEmail: customer.teamLeaderEmail || "",
      teamLeaderName: customer.teamLeaderName || "",
      ordersCount: orders.length,
      pendingProfit,
      unpaidDeliveredProfit,
      totalEarned,
      totalPaid,
      paidCount,
      pendingWithdrawalAmount,
      orders,
      payoutInvoices,
      ledger,
    });
  } catch (err) {
    console.error("GET /api/reseller/wallet error:", err);
    return NextResponse.json({ message: "ডাটা লোড করতে সমস্যা: " + err.message }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ message: "লগইন করুন" }, { status: 401 });
    }

    await connectToDatabase();
    let customer = await Customer.findOne({ firebaseUid: user.uid });
    if (!customer && user.email) {
      customer = await Customer.findOne({ email: user.email.toLowerCase().trim() });
    }

    if (!customer || (customer.role !== "reseller" && customer.role !== "team_leader" && customer.role !== "admin")) {
      return NextResponse.json({ message: "অননুমোদিত অ্যাকশন" }, { status: 403 });
    }

    const body = await req.json();
    const amount = Number(body.amount);
    const payoutMethod = String(body.payoutMethod || "bKash").trim();
    const payoutAccount = String(body.payoutAccount || "").trim();
    const note = String(body.note || "").trim();

    if (!amount || isNaN(amount) || amount < 300) {
      return NextResponse.json({ message: "নূন্যতম ৩০০ টাকা ক্যাশআউট রিকোয়েস্ট করতে হবে" }, { status: 400 });
    }

    if ((customer.walletBalance || 0) < amount) {
      return NextResponse.json(
        { message: `আপনার ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই। বর্তমান ব্যালেন্স: ৳${customer.walletBalance || 0}` },
        { status: 400 }
      );
    }

    if (!payoutAccount || payoutAccount.length < 11) {
      return NextResponse.json({ message: "সঠিক বিকাশ/নগদ/রকেট মোবাইল নম্বর দিন" }, { status: 400 });
    }

    // Deduct from balance
    customer.walletBalance = Math.max(0, (customer.walletBalance || 0) - amount);
    await customer.save();

    // Create pending ledger entry
    const ledgerEntry = await ResellerLedger.create({
      resellerUid: user.uid,
      resellerEmail: (customer.email || user.email || "").toLowerCase().trim(),
      type: "payout_withdrawal",
      amount: -amount,
      balanceAfter: customer.walletBalance,
      status: "pending",
      payoutMethod,
      payoutAccount,
      note: note || `Payout request via ${payoutMethod} to ${payoutAccount}`,
    });

    return NextResponse.json({
      success: true,
      message: `৳${amount} এর ক্যাশআউট রিকোয়েস্ট সফলভাবে গৃহীত হয়েছে! অ্যাডমিন অনুমোদনের পর টাকা পাঠানো হবে।`,
      walletBalance: customer.walletBalance,
      ledgerEntry,
    });
  } catch (err) {
    console.error("POST /api/reseller/wallet error:", err);
    return NextResponse.json({ message: "রিকোয়েস্ট ব্যর্থ হয়েছে: " + err.message }, { status: 500 });
  }
}
