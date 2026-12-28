import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db";
import { Customer, Order, ResellerLedger } from "@/lib/models";
import { getAdminFromRequest } from "@/lib/adminGuard";
import { autoEnsureResellerCourierFee } from "@/lib/courierFeeHelper";

export const runtime = "nodejs";

function generateInvoiceNumber() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(-2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `INV-${ymd}-${rand}`;
}

function getEffectiveOrderPayoutStatus(ord) {
  const rd = ord.resellerDetails || {};
  if (ord.status === "Cancelled") return "cancelled";
  if (rd.payoutStatus === "invoiced" || rd.payoutInvoiceId) return "invoiced";
  if (rd.settledToWallet || ord.status === "Delivered") {
    if (rd.payoutStatus === "preparing") return "preparing";
    if (rd.payoutStatus === "in_review") return "in_review";
    return "due";
  }
  return "pending_delivery";
}

function formatOrderSummary(ord) {
  const rd = ord.resellerDetails || {};
  const cd = ord.courierDetails || {};
  const cod = Number(rd.customerCodAmount || ord.total || 0);
  const baseCost = Number(rd.baseCost ?? ord.subtotal ?? 0);
  const deliveryFee = Number(rd.deliveryFee ?? ord.deliveryCharge ?? 0);
  const pathaoDeliveryFee = Number(rd.pathaoDeliveryFee || cd.pathaoDeliveryFee || 0);
  const pathaoCodFee = Number(rd.pathaoCodFee || cd.pathaoCodFee || 0);
  const pathaoTotalCharge = Number(cd.pathaoTotalCharge || (pathaoDeliveryFee + pathaoCodFee) || 0);
  const extraCourierFee = Number(rd.extraCourierFee || cd.extraCourierDeduction || 0);
  const profit = Number(rd.resellerProfit || 0);
  const grossProfit = rd.grossProfit !== null && rd.grossProfit !== undefined
    ? Number(rd.grossProfit)
    : profit + extraCourierFee;
  const effectiveStatus = getEffectiveOrderPayoutStatus(ord);

  return {
    _id: ord._id,
    orderNumber: ord.orderNumber || String(ord._id).slice(-6),
    createdAt: ord.createdAt,
    settledAt: rd.settledAt || ord.updatedAt || ord.createdAt,
    paidAt: rd.paidAt || null,
    status: ord.status,
    customerName: ord.customerName || "",
    phone: ord.phone || "",
    district: ord.district || "",
    consignmentId: cd.consignmentId || cd.trackingCode || "",
    courierStatus: cd.courierStatus || "",
    chargedWeightKg: Number(cd.chargedWeightKg || 0.5),
    items: (ord.items || []).map((it) => ({
      productName: it.productName,
      quantity: it.quantity,
      price: it.price,
    })),
    resellerEmail: (rd.resellerEmail || ord.customerEmail || "").toLowerCase().trim(),
    resellerName: rd.resellerName || "",
    storeName: rd.storeName || "",
    customerCodAmount: cod,
    baseCost,
    deliveryFee,
    pathaoDeliveryFee,
    pathaoCodFee,
    pathaoTotalCharge,
    extraCourierFee,
    grossProfit,
    resellerProfit: profit,
    settledToWallet: Boolean(rd.settledToWallet),
    payoutStatus: effectiveStatus,
    payoutInvoiceId: rd.payoutInvoiceId || null,
    payoutReceiptNumber: rd.payoutReceiptNumber || "",
  };
}

export async function GET(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ message: "অননুমোদিত: অ্যাডমিন টোকেন প্রয়োজন" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const { searchParams } = new URL(req.url);
    const detailEmail = (searchParams.get("detailEmail") || "").toLowerCase().trim();
    const invoiceId = (searchParams.get("invoiceId") || "").trim();

    // MODE 1: Single Payout Invoice Breakdown (like Pathao Invoice > Order list)
    if (invoiceId) {
      const invoice = await ResellerLedger.findById(invoiceId).lean();
      if (!invoice || invoice.isDeleted) {
        return NextResponse.json({ message: "পেমেন্ট ইনভয়েস পাওয়া যায়নি" }, { status: 404 });
      }
      const resEmail = (invoice.resellerEmail || "").toLowerCase().trim();
      const customer = await Customer.findOne({ email: resEmail })
        .select("email name phone resellerStoreName resellerStorePhone walletBalance")
        .lean();

      const paidIds = Array.isArray(invoice.paidOrderIds) ? invoice.paidOrderIds : [];
      const orderQuery = paidIds.length > 0
        ? { $or: [{ _id: { $in: paidIds } }, { "resellerDetails.payoutInvoiceId": invoice._id }] }
        : { "resellerDetails.payoutInvoiceId": invoice._id };

      const linkedOrders = await Order.find(orderQuery).sort({ createdAt: -1 }).lean();

      return NextResponse.json({
        success: true,
        invoice,
        customer: customer || null,
        orders: linkedOrders.map(formatOrderSummary),
      });
    }

    // MODE 2: Single Reseller Full Details (how they earned money, order-by-order, and past invoices)
    if (detailEmail) {
      const customer = await Customer.findOne({ email: detailEmail })
        .select("email name phone resellerStoreName resellerStorePhone walletBalance firebaseUid isWeeklyStar createdAt")
        .lean();

      const rawOrderDocs = await Order.find({
        orderType: "reseller",
        isDeleted: { $ne: true },
        $or: [
          { "resellerDetails.resellerEmail": detailEmail },
          { customerEmail: detailEmail },
          ...(customer?.firebaseUid ? [{ "resellerDetails.resellerUid": customer.firebaseUid }] : []),
        ],
      })
        .sort({ createdAt: -1 });

      for (const doc of rawOrderDocs) {
        await autoEnsureResellerCourierFee(doc, { save: true });
      }
      const rawOrders = rawOrderDocs.map((d) => d.toObject());
      const freshCustomer = customer
        ? await Customer.findById(customer._id)
            .select("email name phone resellerStoreName resellerStorePhone walletBalance firebaseUid isWeeklyStar createdAt")
            .lean()
        : null;

      const orders = rawOrders.map(formatOrderSummary);

      const invoices = await ResellerLedger.find({
        resellerEmail: detailEmail,
        type: "payout_withdrawal",
        isDeleted: { $ne: true },
      })
        .sort({ createdAt: -1 })
        .lean();

      let totalEarned = 0;
      let unpaidPayable = 0;
      let upcomingProfit = 0;
      let totalPaid = 0;
      let pendingWithdrawals = 0;
      let invoicedProfitTotal = 0;

      orders.forEach((o) => {
        if (o.status === "Cancelled") return;
        if (o.payoutStatus === "invoiced") {
          totalEarned += o.resellerProfit;
          invoicedProfitTotal += o.resellerProfit;
        } else if (o.payoutStatus === "pending_delivery") {
          upcomingProfit += o.resellerProfit;
        } else {
          totalEarned += o.resellerProfit;
          unpaidPayable += o.resellerProfit;
        }
      });

      invoices.forEach((inv) => {
        if (inv.status === "completed") {
          totalPaid += Math.abs(inv.amount || 0);
        } else if (inv.status === "pending") {
          pendingWithdrawals += Math.abs(inv.amount || 0);
        }
      });

      const unlinkedPaid = Math.max(0, totalPaid - invoicedProfitTotal);
      const authoritativeBalance = Math.max(0, Math.round(unpaidPayable - pendingWithdrawals - unlinkedPaid));
      if (customer && Math.abs((customer.walletBalance || 0) - authoritativeBalance) >= 1) {
        await Customer.updateOne({ _id: customer._id }, { $set: { walletBalance: authoritativeBalance } });
      }
      const currentWallet = customer ? authoritativeBalance : unpaidPayable;

      return NextResponse.json({
        success: true,
        customer: (freshCustomer || customer) || { email: detailEmail, name: orders[0]?.resellerName || detailEmail, walletBalance: currentWallet },
        summary: {
          walletBalance: currentWallet,
          unpaidOrdersProfit: unpaidPayable,
          upcomingProfit,
          totalEarned,
          totalPaid,
          ordersCount: orders.length,
          invoicesCount: invoices.filter((i) => i.status === "completed").length,
        },
        orders,
        invoices,
      });
    }

    // MODE 3: Main Pathao-Style Payout Dashboard
    const filterStatus = searchParams.get("status") || "all";
    const filterPeriod = searchParams.get("period") || "all";
    const searchQuery = (searchParams.get("search") || "").trim();

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    const dayOfWeek = now.getDay();
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayOfWeek, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);

    const payoutQuery = {
      type: "payout_withdrawal",
      isDeleted: { $ne: true },
    };

    if (filterStatus !== "all") {
      payoutQuery.status = filterStatus;
    }
    if (filterPeriod === "today") {
      payoutQuery.createdAt = { $gte: startOfToday };
    } else if (filterPeriod === "this_week") {
      payoutQuery.createdAt = { $gte: startOfWeek };
    } else if (filterPeriod === "this_month") {
      payoutQuery.createdAt = { $gte: startOfMonth };
    }
    if (searchQuery) {
      payoutQuery.$or = [
        { resellerEmail: { $regex: searchQuery, $options: "i" } },
        { payoutAccount: { $regex: searchQuery, $options: "i" } },
        { transactionId: { $regex: searchQuery, $options: "i" } },
        { receiptNumber: { $regex: searchQuery, $options: "i" } },
        { adminSenderAccount: { $regex: searchQuery, $options: "i" } },
      ];
    }

    // Reconcile any unpaid reseller orders missing Pathao 1% COD fee calculation before aggregating dashboard
    const unreconciledDocs = await Order.find({
      orderType: "reseller",
      isDeleted: { $ne: true },
      status: { $ne: "Cancelled" },
      "resellerDetails.payoutInvoiceId": null,
      "courierDetails.pathaoTotalCharge": { $in: [null, 0] },
    }).limit(100);
    for (const doc of unreconciledDocs) {
      await autoEnsureResellerCourierFee(doc, { save: true });
    }

    const [rawPayouts, allCompleted, pendingItems, cancelledCount, allResellers, allResellerOrders] =
      await Promise.all([
        ResellerLedger.find(payoutQuery).sort({ createdAt: -1 }).limit(300).lean(),
        ResellerLedger.find({
          type: "payout_withdrawal",
          status: "completed",
          isDeleted: { $ne: true },
        })
          .select("resellerEmail amount createdAt paidAt")
          .lean(),
        ResellerLedger.find({
          type: "payout_withdrawal",
          status: "pending",
          isDeleted: { $ne: true },
        })
          .select("resellerEmail amount")
          .lean(),
        ResellerLedger.countDocuments({
          type: "payout_withdrawal",
          status: "cancelled",
          isDeleted: { $ne: true },
        }),
        Customer.find({
          $or: [{ role: { $in: ["reseller", "team_leader"] } }, { walletBalance: { $gt: 0 } }],
          status: { $ne: "suspended" },
        })
          .select("email name phone resellerStoreName resellerStorePhone walletBalance firebaseUid isWeeklyStar")
          .lean(),
        Order.find({
          orderType: "reseller",
          isDeleted: { $ne: true },
        })
          .sort({ createdAt: -1 })
          .lean(),
      ]);

    const customerByEmail = new Map();
    const customerByUid = new Map();
    for (const c of allResellers) {
      const em = (c.email || "").toLowerCase().trim();
      if (em) customerByEmail.set(em, c);
      if (c.firebaseUid) customerByUid.set(c.firebaseUid, c);
    }

    const paidByEmail = new Map();
    let todayAmount = 0;
    let todayCount = 0;
    let weekAmount = 0;
    let weekCount = 0;
    let monthAmount = 0;
    let monthCount = 0;
    let totalCompletedAmount = 0;

    for (const item of allCompleted) {
      const amt = Math.abs(item.amount || 0);
      const d = new Date(item.paidAt || item.createdAt);
      const em = (item.resellerEmail || "").toLowerCase().trim();
      if (em) {
        const cur = paidByEmail.get(em) || { amount: 0, count: 0 };
        cur.amount += amt;
        cur.count += 1;
        paidByEmail.set(em, cur);
      }
      totalCompletedAmount += amt;
      if (d >= startOfToday) {
        todayAmount += amt;
        todayCount++;
      }
      if (d >= startOfWeek) {
        weekAmount += amt;
        weekCount++;
      }
      if (d >= startOfMonth) {
        monthAmount += amt;
        monthCount++;
      }
    }

    const payouts = rawPayouts.map((p) => {
      const email = (p.resellerEmail || "").toLowerCase().trim();
      const cust = customerByEmail.get(email) || {};
      return {
        ...p,
        resellerName: cust.name || "",
        resellerPhone: cust.phone || "",
        resellerStoreName: cust.resellerStoreName || "",
        resellerStorePhone: cust.resellerStorePhone || "",
        currentWalletBalance: cust.walletBalance ?? 0,
      };
    });

    // Aggregate per-reseller accounts & collect In Review / Preparing orders
    const accountMap = new Map();
    const ensureAccount = (email, fallbackCust = {}) => {
      const clean = (email || "").toLowerCase().trim();
      if (!clean) return null;
      if (!accountMap.has(clean)) {
        const cust = customerByEmail.get(clean) || fallbackCust;
        const paidInfo = paidByEmail.get(clean) || { amount: 0, count: 0 };
        accountMap.set(clean, {
          email: clean,
          name: cust.name || "",
          phone: cust.phone || "",
          resellerStoreName: cust.resellerStoreName || "",
          resellerStorePhone: cust.resellerStorePhone || "",
          isWeeklyStar: Boolean(cust.isWeeklyStar),
          walletBalance: Number(cust.walletBalance || 0),
          dueOrdersCount: 0,
          dueAmount: 0,
          inReviewCount: 0,
          inReviewAmount: 0,
          preparingCount: 0,
          preparingAmount: 0,
          upcomingCount: 0,
          upcomingAmount: 0,
          paidOrdersCount: 0,
          invoicedProfitTotal: 0,
          totalEarned: 0,
          totalPaidAmount: paidInfo.amount,
          paidInvoicesCount: paidInfo.count,
          lastActivityAt: null,
        });
      }
      return accountMap.get(clean);
    };

    for (const c of allResellers) {
      if ((c.walletBalance || 0) > 0 || paidByEmail.has((c.email || "").toLowerCase().trim())) {
        ensureAccount(c.email, c);
      }
    }

    const reviewOrders = [];
    const preparingOrders = [];
    const dueOrders = [];

    for (const rawOrd of allResellerOrders) {
      const formatted = formatOrderSummary(rawOrd);
      const custByUid = rawOrd.resellerDetails?.resellerUid
        ? customerByUid.get(rawOrd.resellerDetails.resellerUid)
        : null;
      const email = formatted.resellerEmail || (custByUid?.email || "").toLowerCase().trim();
      if (custByUid) {
        formatted.resellerEmail = email;
        if (!formatted.storeName) formatted.storeName = custByUid.resellerStoreName || "";
        if (!formatted.resellerName) formatted.resellerName = custByUid.name || "";
      }

      const acc = ensureAccount(email, {
        name: formatted.resellerName,
        resellerStoreName: formatted.storeName,
      });

      if (formatted.status !== "Cancelled") {
        if (acc) {
          if (!acc.lastActivityAt || new Date(formatted.createdAt) > new Date(acc.lastActivityAt)) {
            acc.lastActivityAt = formatted.createdAt;
          }
          if (formatted.payoutStatus === "pending_delivery") {
            acc.upcomingCount += 1;
            acc.upcomingAmount += formatted.resellerProfit;
          } else if (formatted.payoutStatus === "invoiced") {
            acc.paidOrdersCount += 1;
            acc.invoicedProfitTotal += formatted.resellerProfit;
            acc.totalEarned += formatted.resellerProfit;
          } else {
            acc.totalEarned += formatted.resellerProfit;
            acc.dueOrdersCount += 1;
            acc.dueAmount += formatted.resellerProfit;
            if (formatted.payoutStatus === "in_review") {
              acc.inReviewCount += 1;
              acc.inReviewAmount += formatted.resellerProfit;
            } else if (formatted.payoutStatus === "preparing") {
              acc.preparingCount += 1;
              acc.preparingAmount += formatted.resellerProfit;
            }
          }
        }

        if (formatted.payoutStatus === "in_review") {
          reviewOrders.push(formatted);
        } else if (formatted.payoutStatus === "preparing") {
          preparingOrders.push(formatted);
        } else if (formatted.payoutStatus === "due") {
          dueOrders.push(formatted);
        }
      }
    }

    const pendingByEmail = new Map();
    for (const pi of pendingItems) {
      const em = (pi.resellerEmail || "").toLowerCase().trim();
      if (em) pendingByEmail.set(em, (pendingByEmail.get(em) || 0) + Math.abs(pi.amount || 0));
    }

    const resellerAccounts = Array.from(accountMap.values())
      .map((acc) => {
        const pendingAmt = pendingByEmail.get(acc.email) || 0;
        const unlinkedPaid = Math.max(0, (acc.totalPaidAmount || 0) - (acc.invoicedProfitTotal || 0));
        const payableAmount = Math.max(0, Math.round(acc.dueAmount - pendingAmt - unlinkedPaid));
        return {
          ...acc,
          walletBalance: payableAmount,
          payableAmount,
        };
      })
      .filter((acc) => acc.payableAmount > 0 || acc.upcomingCount > 0 || acc.totalPaidAmount > 0 || acc.dueOrdersCount > 0)
      .sort((a, b) => b.payableAmount - a.payableAmount || b.upcomingAmount - a.upcomingAmount);

    const payableResellers = resellerAccounts.filter((r) => r.payableAmount > 0);
    const totalPayableDue = payableResellers.reduce((s, r) => s + r.payableAmount, 0);
    const inReviewAmount = reviewOrders.reduce((s, o) => s + o.resellerProfit, 0);
    const preparingAmount = preparingOrders.reduce((s, o) => s + o.resellerProfit, 0);

    const pendingCount = pendingItems.length;
    const pendingAmount = pendingItems.reduce((acc, curr) => acc + Math.abs(curr.amount || 0), 0);

    return NextResponse.json({
      success: true,
      payouts,
      resellerAccounts,
      payableResellers,
      reviewOrders,
      preparingOrders,
      dueOrders,
      stats: {
        todayAmount: Number(todayAmount || 0),
        todayCount: Number(todayCount || 0),
        weekAmount: Number(weekAmount || 0),
        weekCount: Number(weekCount || 0),
        monthAmount: Number(monthAmount || 0),
        monthCount: Number(monthCount || 0),
        totalCompletedAmount: Number(totalCompletedAmount || 0),
        totalCompletedCount: Number(allCompleted.length || 0),
        pendingCount: Number(pendingCount || 0),
        pendingAmount: Number(pendingAmount || 0),
        cancelledCount: Number(cancelledCount || 0),
        totalPayableDue: Number(totalPayableDue || 0),
        payableResellersCount: payableResellers.length,
        inReviewOrdersCount: reviewOrders.length,
        inReviewAmount: Number(inReviewAmount || 0),
        preparingOrdersCount: preparingOrders.length,
        preparingAmount: Number(preparingAmount || 0),
      },
    });
  } catch (err) {
    console.error("GET /api/admin/payouts error:", err);
    return NextResponse.json({ message: "পে-আউট ডাটা লোড ব্যর্থ: " + err.message }, { status: 500 });
  }
}

/** Match and link unpaid delivered orders to a payout invoice */
async function linkOrdersToPayoutInvoice(resellerEmail, orderIds, ledgerId, receiptNumber, targetAmount) {
  const cleanEmail = (resellerEmail || "").toLowerCase().trim();
  const now = new Date();
  let matchedOrders = [];

  if (Array.isArray(orderIds) && orderIds.length > 0) {
    matchedOrders = await Order.find({
      _id: { $in: orderIds },
      orderType: "reseller",
      isDeleted: { $ne: true },
    }).lean();
  } else if (cleanEmail) {
    // Auto-select oldest unpaid settled orders up to targetAmount
    const candidates = await Order.find({
      orderType: "reseller",
      isDeleted: { $ne: true },
      "resellerDetails.resellerEmail": cleanEmail,
      $or: [{ "resellerDetails.settledToWallet": true }, { status: "Delivered" }],
      "resellerDetails.payoutStatus": { $ne: "invoiced" },
      "resellerDetails.payoutInvoiceId": null,
    })
      .sort({ createdAt: 1 })
      .lean();

    let running = 0;
    for (const ord of candidates) {
      const p = Number(ord.resellerDetails?.resellerProfit || 0);
      if (p <= 0) continue;
      if (running + p <= targetAmount + 1 || matchedOrders.length === 0) {
        matchedOrders.push(ord);
        running += p;
      }
      if (running >= targetAmount) break;
    }
  }

  if (matchedOrders.length > 0) {
    const ids = matchedOrders.map((o) => o._id);
    const numbers = matchedOrders.map((o) => o.orderNumber || String(o._id).slice(-6));

    await Order.updateMany(
      { _id: { $in: ids } },
      {
        $set: {
          "resellerDetails.payoutStatus": "invoiced",
          "resellerDetails.payoutInvoiceId": ledgerId,
          "resellerDetails.payoutReceiptNumber": receiptNumber,
          "resellerDetails.paidAt": now,
        },
      }
    );

    await ResellerLedger.findByIdAndUpdate(ledgerId, {
      $set: {
        paidOrderIds: ids,
        paidOrderNumbers: numbers,
        ordersCount: ids.length,
      },
    });

    return { ids, numbers };
  }

  return { ids: [], numbers: [] };
}

export async function PUT(req) {
  const admin = getAdminFromRequest(req);
  if (!admin) {
    return NextResponse.json({ message: "অননুমোদিত: অ্যাডমিন টোকেন প্রয়োজন" }, { status: 401 });
  }

  try {
    await connectToDatabase();
    const body = await req.json();
    const {
      action,
      ledgerId,
      resellerEmail,
      orderIds,
      targetStatus,
      amount,
      payoutMethod,
      payoutAccount,
      adminSenderAccount,
      transactionId,
      adminNote,
      reason,
    } = body;

    // ACTION 1: Stage orders between 'in_review', 'due', and 'preparing' (Pathao workflow)
    if (action === "stage_orders") {
      if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return NextResponse.json({ message: "কমপক্ষে একটি অর্ডার নির্বাচন করুন" }, { status: 400 });
      }
      if (!["in_review", "due", "preparing"].includes(targetStatus)) {
        return NextResponse.json({ message: "অবৈধ টার্গেট স্ট্যাটাস" }, { status: 400 });
      }

      const res = await Order.updateMany(
        {
          _id: { $in: orderIds },
          orderType: "reseller",
          "resellerDetails.payoutStatus": { $ne: "invoiced" },
        },
        {
          $set: { "resellerDetails.payoutStatus": targetStatus },
        }
      );

      const labelMap = {
        in_review: "Payment in Review",
        due: "Payment Due",
        preparing: "Preparing for Invoice",
      };

      return NextResponse.json({
        success: true,
        modifiedCount: res.modifiedCount,
        message: `${res.modifiedCount}টি অর্ডার "${labelMap[targetStatus]}"-এ পাঠানো হয়েছে!`,
      });
    }

    // ACTION 2: Direct Instant Payout / Invoice Payout (supports explicit orderIds!)
    if (action === "direct_pay" || action === "create_invoice_payout") {
      const cleanEmail = (resellerEmail || "").toLowerCase().trim();
      const numAmount = Number(amount);

      if (!cleanEmail) {
        return NextResponse.json({ message: "রিসেলার নির্বাচন করুন" }, { status: 400 });
      }
      if (!numAmount || isNaN(numAmount) || numAmount <= 0) {
        return NextResponse.json({ message: "সঠিক টাকার পরিমাণ দিন" }, { status: 400 });
      }
      if (!payoutAccount || payoutAccount.trim().length < 11) {
        return NextResponse.json({ message: "সঠিক বিকাশ/নগদ প্রাপক নম্বর দিন" }, { status: 400 });
      }
      if (!transactionId || !transactionId.trim()) {
        return NextResponse.json({ message: "বিকাশ/নগদ Transaction ID (TrxID) দেওয়া আবশ্যক" }, { status: 400 });
      }

      const customer = await Customer.findOne({ email: cleanEmail });
      if (!customer) {
        return NextResponse.json({ message: "রিসেলার অ্যাকাউন্ট পাওয়া যায়নি" }, { status: 404 });
      }

      const prevBalance = customer.walletBalance || 0;
      customer.walletBalance = Math.max(0, prevBalance - numAmount);
      await customer.save();

      const receiptNumber = generateInvoiceNumber();

      const ledger = await ResellerLedger.create({
        resellerUid: customer.firebaseUid || "",
        resellerEmail: customer.email,
        type: "payout_withdrawal",
        amount: -numAmount,
        balanceAfter: customer.walletBalance,
        status: "completed",
        payoutMethod: payoutMethod || "bKash",
        payoutAccount: payoutAccount.trim(),
        adminSenderAccount: (adminSenderAccount || "").trim(),
        transactionId: transactionId.trim().toUpperCase(),
        paidAt: new Date(),
        processedBy: admin.email || "admin",
        adminNote: adminNote || "অ্যাডমিন কর্তৃক পে-আউট ইনভয়েস সম্পন্ন",
        receiptNumber,
      });

      const linked = await linkOrdersToPayoutInvoice(
        customer.email,
        orderIds,
        ledger._id,
        receiptNumber,
        numAmount
      );

      const updatedLedger = await ResellerLedger.findById(ledger._id).lean();

      return NextResponse.json({
        success: true,
        message: `৳${numAmount.toLocaleString()} পরিশোধিত & ইনভয়েস ${receiptNumber} তৈরি হয়েছে (${linked.ids.length}টি অর্ডার লিংকড)!`,
        payout: updatedLedger,
        customer,
      });
    }

    if (!ledgerId) {
      return NextResponse.json({ message: "রেকর্ড আইডি আবশ্যক" }, { status: 400 });
    }

    const ledger = await ResellerLedger.findById(ledgerId);
    if (!ledger || ledger.isDeleted) {
      return NextResponse.json({ message: "পে-আউট রেকর্ড পাওয়া যায়নি" }, { status: 404 });
    }

    // ACTION 3: Mark as Paid for requested payouts
    if (action === "mark_paid") {
      if (!transactionId || !transactionId.trim()) {
        return NextResponse.json({ message: "বিকাশ/নগদ Transaction ID (TrxID) দেওয়া আবশ্যক" }, { status: 400 });
      }

      const receiptNumber = ledger.receiptNumber || generateInvoiceNumber();

      ledger.status = "completed";
      ledger.adminSenderAccount = (adminSenderAccount || "").trim();
      ledger.transactionId = transactionId.trim().toUpperCase();
      ledger.paidAt = new Date();
      ledger.processedBy = admin.email || "admin";
      ledger.adminNote = (adminNote || "").trim();
      ledger.receiptNumber = receiptNumber;

      await ledger.save();

      await linkOrdersToPayoutInvoice(
        ledger.resellerEmail,
        Array.isArray(orderIds) && orderIds.length > 0 ? orderIds : ledger.paidOrderIds,
        ledger._id,
        receiptNumber,
        Math.abs(ledger.amount || 0)
      );

      const updatedLedger = await ResellerLedger.findById(ledger._id).lean();

      return NextResponse.json({
        success: true,
        message: `টাকা সফলভাবে পরিশোধ হিসেবে মার্ক করা হয়েছে! ইনভয়েস নং: ${receiptNumber}`,
        payout: updatedLedger,
      });
    }

    // ACTION 4: Reject & Refund
    if (action === "reject") {
      if (ledger.status !== "pending") {
        return NextResponse.json({ message: "শুধুমাত্র পেন্ডিং রিকোয়েস্ট রিজেক্ট ও রিফান্ড করা সম্ভব" }, { status: 400 });
      }

      ledger.status = "cancelled";
      ledger.adminNote = (reason || adminNote || "অ্যাডমিন কর্তৃক বাতিল").trim();
      ledger.processedBy = admin.email || "admin";
      await ledger.save();

      if (Array.isArray(ledger.paidOrderIds) && ledger.paidOrderIds.length > 0) {
        await Order.updateMany(
          {
            _id: { $in: ledger.paidOrderIds },
            "resellerDetails.payoutStatus": { $ne: "invoiced" },
          },
          { $set: { "resellerDetails.payoutStatus": "due" } }
        );
      }

      const refundAmount = Math.abs(ledger.amount);
      const customer = await Customer.findOne({
        email: (ledger.resellerEmail || "").toLowerCase().trim(),
      });

      if (customer) {
        customer.walletBalance = (customer.walletBalance || 0) + refundAmount;
        await customer.save();

        await ResellerLedger.create({
          resellerUid: customer.firebaseUid || ledger.resellerUid,
          resellerEmail: customer.email,
          type: "manual_adjustment",
          amount: refundAmount,
          balanceAfter: customer.walletBalance,
          status: "completed",
          note: `পে-আউট রিকোয়েস্ট বাতিলপূর্বক রিফান্ড (কারণ: ${ledger.adminNote})`,
        });
      }

      return NextResponse.json({
        success: true,
        message: `রিকোয়েস্ট বাতিল করা হয়েছে এবং ৳${refundAmount} টাকা রিসেলারের ওয়ালেটে ফেরত দেওয়া হয়েছে।`,
        payout: ledger,
      });
    }

    // ACTION 5: Delete Record (also unlink any linked orders back to 'due' if needed)
    if (action === "delete") {
      if (Array.isArray(ledger.paidOrderIds) && ledger.paidOrderIds.length > 0) {
        await Order.updateMany(
          { _id: { $in: ledger.paidOrderIds } },
          {
            $set: {
              "resellerDetails.payoutStatus": "due",
              "resellerDetails.payoutInvoiceId": null,
              "resellerDetails.payoutReceiptNumber": "",
              "resellerDetails.paidAt": null,
            },
          }
        );
      }
      ledger.isDeleted = true;
      await ledger.save();
      return NextResponse.json({
        success: true,
        message: "রেকর্ডটি সফলভাবে ডিলিট করা হয়েছে",
      });
    }

    return NextResponse.json({ message: "অজানা অ্যাকশন" }, { status: 400 });
  } catch (err) {
    console.error("PUT /api/admin/payouts error:", err);
    return NextResponse.json({ message: "অপারেশন ব্যর্থ: " + err.message }, { status: 500 });
  }
}
