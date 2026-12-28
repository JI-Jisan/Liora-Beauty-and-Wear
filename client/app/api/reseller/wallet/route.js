import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Customer, Order, ResellerLedger } from "@/lib/models";
import { getUserFromRequest } from "@/lib/firebaseAdmin";
import { autoEnsureResellerCourierFee } from "@/lib/courierFeeHelper";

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

    const [rawOrderDocs, ledger] = await Promise.all([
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
        .limit(250),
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

    // Auto-reconcile Pathao 1% COD fee on any unpaid orders missing courier fee breakdown
    for (const doc of rawOrderDocs) {
      await autoEnsureResellerCourierFee(doc, { save: true });
    }
    const rawOrders = rawOrderDocs.map((d) => d.toObject());
    // Re-read customer walletBalance in case reconciliation adjusted wallet
    customer = await Customer.findById(customer._id);

    const lockedOrderIdSet = new Set();
    for (const lg of ledger) {
      if (lg.type === "payout_withdrawal" && lg.status === "pending" && Array.isArray(lg.paidOrderIds)) {
        for (const oid of lg.paidOrderIds) {
          lockedOrderIdSet.add(String(oid));
        }
      }
    }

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
        courierDetails: {
          ...cd,
          consignmentId: cd.consignmentId || cd.trackingCode || "",
          courierStatus: cd.courierStatus || "",
          chargedWeightKg: Number(cd.chargedWeightKg || 0.5),
          pathaoDeliveryFee,
          pathaoCodFee,
          pathaoTotalCharge,
          extraCourierDeduction: extraCourierFee,
        },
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
          isPendingWithdrawal: lockedOrderIdSet.has(String(ord._id)),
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

    // Self-heal walletBalance so it stays strictly aligned with unpaid delivered orders minus pending withdrawals (and legacy unlinked payouts)
    const invoicedProfitTotal = orders
      .filter((o) => o.status !== "Cancelled" && o.resellerDetails?.payoutStatus === "invoiced")
      .reduce((s, o) => s + Number(o.resellerDetails?.resellerProfit || 0), 0);
    const unlinkedCompletedPaid = Math.max(0, totalPaid - invoicedProfitTotal);
    const authoritativeBalance = Math.max(0, Math.round(unpaidDeliveredProfit - pendingWithdrawalAmount - unlinkedCompletedPaid));
    if (Math.abs((customer.walletBalance || 0) - authoritativeBalance) >= 1) {
      customer.walletBalance = authoritativeBalance;
      await customer.save();
    }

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
      lockedOrderIds: Array.from(lockedOrderIdSet),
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
    const orderIds = Array.isArray(body.orderIds) ? body.orderIds.map(String).filter(Boolean) : [];
    const payoutMethod = String(body.payoutMethod || "bKash").trim();
    const payoutAccount = String(body.payoutAccount || "").trim();
    const note = String(body.note || "").trim();

    if (orderIds.length === 0) {
      return NextResponse.json(
        { message: "ক্যাশআউট করার জন্য কমপক্ষে ১টি ডেলিভারি হওয়া অর্ডার সিলেক্ট করুন" },
        { status: 400 }
      );
    }

    if (!payoutAccount || payoutAccount.length < 11) {
      return NextResponse.json({ message: "সঠিক বিকাশ/নগদ/রকেট মোবাইল নম্বর দিন" }, { status: 400 });
    }

    const cleanEmail = (customer.email || user.email || "").toLowerCase().trim();

    // Verify selected orders belong to this reseller, are Delivered/settled, not already invoiced, and not locked in another pending payout
    const existingPendingLedgers = await ResellerLedger.find({
      type: "payout_withdrawal",
      status: "pending",
      isDeleted: { $ne: true },
      $or: [{ resellerUid: user.uid }, { resellerEmail: cleanEmail }],
    })
      .select("paidOrderIds")
      .lean();

    const lockedIds = new Set();
    for (const lg of existingPendingLedgers) {
      for (const oid of lg.paidOrderIds || []) {
        lockedIds.add(String(oid));
      }
    }

    const selectedOrderDocs = await Order.find({
      _id: { $in: orderIds },
      orderType: "reseller",
      isDeleted: { $ne: true },
      $or: [
        { "resellerDetails.resellerUid": user.uid },
        { "resellerDetails.resellerEmail": cleanEmail },
        { customerEmail: cleanEmail },
      ],
    });

    if (selectedOrderDocs.length === 0) {
      return NextResponse.json({ message: "নির্বাচিত অর্ডারগুলো পাওয়া যায়নি" }, { status: 400 });
    }

    let computedAmount = 0;
    const verifiedIds = [];
    const verifiedNumbers = [];

    for (const ord of selectedOrderDocs) {
      if (ord.status === "Cancelled") {
        return NextResponse.json({ message: `বাতিল অর্ডার #${ord.orderNumber} সিলেক্ট করা যাবে না` }, { status: 400 });
      }
      if (ord.resellerDetails?.payoutStatus === "invoiced" || ord.resellerDetails?.payoutInvoiceId) {
        return NextResponse.json({ message: `অর্ডার #${ord.orderNumber} ইতিমধ্যে পরিশোধ করা হয়েছে` }, { status: 400 });
      }
      if (lockedIds.has(String(ord._id))) {
        return NextResponse.json({ message: `অর্ডার #${ord.orderNumber} এর পেমেন্ট আবেদন ইতিমধ্যে প্রসেসিংয়ে আছে` }, { status: 400 });
      }
      const isSettled = Boolean(ord.resellerDetails?.settledToWallet) || ord.status === "Delivered";
      if (!isSettled) {
        return NextResponse.json({ message: `অর্ডার #${ord.orderNumber} এখনো ডেলিভারি হয়নি` }, { status: 400 });
      }

      await autoEnsureResellerCourierFee(ord, { save: true });
      const netProfit = Math.max(0, Number(ord.resellerDetails?.resellerProfit || 0));
      if (netProfit > 0) {
        computedAmount += netProfit;
        verifiedIds.push(ord._id);
        verifiedNumbers.push(ord.orderNumber || String(ord._id).slice(-6));
      }
    }

    customer = await Customer.findById(customer._id);
    const amount = Math.round(computedAmount);

    if (!amount || amount < 300) {
      return NextResponse.json(
        { message: `নির্বাচিত অর্ডারগুলোর নিট প্রাপ্য ৳${amount} — নূন্যতম ৩০০ টাকা হলে ক্যাশআউট আবেদন করা যাবে` },
        { status: 400 }
      );
    }

    if ((customer.walletBalance || 0) < amount) {
      return NextResponse.json(
        { message: `আপনার ওয়ালেটে পর্যাপ্ত ব্যালেন্স নেই। বর্তমান ব্যালেন্স: ৳${customer.walletBalance || 0}` },
        { status: 400 }
      );
    }

    // Deduct from balance and move selected orders to 'preparing' (locked in pending request)
    customer.walletBalance = Math.max(0, (customer.walletBalance || 0) - amount);
    await customer.save();

    await Order.updateMany(
      { _id: { $in: verifiedIds }, "resellerDetails.payoutStatus": { $ne: "invoiced" } },
      { $set: { "resellerDetails.payoutStatus": "preparing" } }
    );

    const ledgerEntry = await ResellerLedger.create({
      resellerUid: user.uid,
      resellerEmail: cleanEmail,
      type: "payout_withdrawal",
      amount: -amount,
      balanceAfter: customer.walletBalance,
      status: "pending",
      payoutMethod,
      payoutAccount,
      paidOrderIds: verifiedIds,
      paidOrderNumbers: verifiedNumbers,
      ordersCount: verifiedIds.length,
      note: note || `${verifiedIds.length}টি অর্ডারের (${verifiedNumbers.join(", ")}) জন্য ${payoutMethod}: ${payoutAccount}-এ ক্যাশআউট আবেদন`,
    });

    return NextResponse.json({
      success: true,
      message: `৳${amount} (${verifiedIds.length}টি অর্ডার: ${verifiedNumbers.join(", ")}) এর ক্যাশআউট রিকোয়েস্ট সফলভাবে গৃহীত হয়েছে!`,
      walletBalance: customer.walletBalance,
      ledgerEntry,
    });
  } catch (err) {
    console.error("POST /api/reseller/wallet error:", err);
    return NextResponse.json({ message: "রিকোয়েস্ট ব্যর্থ হয়েছে: " + err.message }, { status: 500 });
  }
}
