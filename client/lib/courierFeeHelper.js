import { Customer, ResellerLedger } from "@/lib/models";

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Computes Pathao courier charge breakdown (Delivery Fee + 1% COD Fee)
 * and deducts any excess above the invoiced base delivery fee (70 Dhaka / 130 Outside)
 * from Reseller profit. If actual Pathao total <= base fee, keeps base 70/130 intact.
 */
export async function applyCourierFeeToOrder(
  order,
  {
    pathaoDeliveryFee,
    pathaoCodFee,
    pathaoTotalCharge,
    chargedWeightKg,
    codPct = 1,
    syncWalletIfSettled = true,
  } = {}
) {
  if (!order) return order;

  if (!order.courierDetails) {
    order.courierDetails = { courierName: "Pathao" };
  }

  const isReseller = order.orderType === "reseller";
  const rd = order.resellerDetails || {};

  const codCollected = isReseller
    ? Math.max(0, Number(rd.customerCodAmount || order.total || 0))
    : Math.max(0, Number(order.total || 0));

  const baseDeliveryFee = isReseller
    ? Math.max(0, Number(rd.deliveryFee ?? order.deliveryCharge ?? 0))
    : Math.max(0, Number(order.deliveryCharge ?? 0));

  const delFee = Math.max(
    0,
    round2(pathaoDeliveryFee ?? order.courierDetails.pathaoDeliveryFee ?? 0)
  );

  let codFee = 0;
  if (pathaoCodFee !== undefined && pathaoCodFee !== null && pathaoCodFee !== "") {
    codFee = Math.max(0, round2(pathaoCodFee));
  } else if (
    pathaoTotalCharge !== undefined &&
    pathaoTotalCharge !== null &&
    Number(pathaoTotalCharge) > 0 &&
    delFee > 0 &&
    Number(pathaoTotalCharge) >= delFee
  ) {
    codFee = round2(Number(pathaoTotalCharge) - delFee);
  } else if (delFee > 0 && codCollected > 0) {
    codFee = Math.round(codCollected * (codPct / 100));
  } else {
    codFee = Math.max(0, round2(order.courierDetails.pathaoCodFee ?? 0));
  }

  const totalCharge =
    pathaoTotalCharge !== undefined && pathaoTotalCharge !== null && Number(pathaoTotalCharge) > 0
      ? round2(pathaoTotalCharge)
      : round2(delFee + codFee);

  const extraCourierDeduction =
    baseDeliveryFee > 0 && totalCharge > baseDeliveryFee
      ? Math.round(totalCharge - baseDeliveryFee)
      : 0;

  if (chargedWeightKg !== undefined && chargedWeightKg !== null && Number(chargedWeightKg) > 0) {
    order.courierDetails.chargedWeightKg = Number(chargedWeightKg);
  }
  order.courierDetails.pathaoDeliveryFee = delFee;
  order.courierDetails.pathaoCodFee = codFee;
  order.courierDetails.pathaoTotalCharge = totalCharge;
  order.courierDetails.extraCourierDeduction = extraCourierDeduction;
  order.markModified("courierDetails");

  if (isReseller) {
    if (!order.resellerDetails) order.resellerDetails = {};
    const baseCost = Number(order.resellerDetails.baseCost ?? order.subtotal ?? 0);
    const computedGross = Math.max(0, round2(codCollected - baseCost - baseDeliveryFee));
    const existingGross =
      order.resellerDetails.grossProfit !== null &&
      order.resellerDetails.grossProfit !== undefined
        ? Number(order.resellerDetails.grossProfit)
        : Number(order.resellerDetails.resellerProfit ?? computedGross) +
          Number(order.resellerDetails.extraCourierFee ?? 0);

    const grossProfit = Math.max(0, round2(existingGross));
    const oldProfit = Number(order.resellerDetails.resellerProfit ?? grossProfit);
    const newProfit = Math.max(0, round2(grossProfit - extraCourierDeduction));

    order.resellerDetails.grossProfit = grossProfit;
    order.resellerDetails.extraCourierFee = extraCourierDeduction;
    order.resellerDetails.pathaoDeliveryFee = delFee;
    order.resellerDetails.pathaoCodFee = codFee;
    order.resellerDetails.resellerProfit = newProfit;
    order.markModified("resellerDetails");

    // If profit was already credited to wallet & not yet paid out in a completed invoice, adjust wallet difference cleanly
    const diff = round2(newProfit - oldProfit);
    if (
      syncWalletIfSettled &&
      order.resellerDetails.settledToWallet &&
      !order.resellerDetails.payoutInvoiceId &&
      Math.abs(diff) >= 0.01
    ) {
      const resEmail = (order.resellerDetails.resellerEmail || "").toLowerCase().trim();
      const resUid = order.resellerDetails.resellerUid || "";
      let resCustomer = null;
      if (resUid) resCustomer = await Customer.findOne({ firebaseUid: resUid });
      if (!resCustomer && resEmail) resCustomer = await Customer.findOne({ email: resEmail });

      if (resCustomer) {
        resCustomer.walletBalance = Math.max(0, round2((resCustomer.walletBalance || 0) + diff));
        await resCustomer.save();

        await ResellerLedger.create({
          resellerUid: resCustomer.firebaseUid || resUid,
          resellerEmail: resCustomer.email,
          orderId: order._id,
          orderNumber: order.orderNumber || "",
          type: diff < 0 ? "delivery_fee_charge" : "profit_credit",
          amount: diff,
          balanceAfter: resCustomer.walletBalance,
          status: "completed",
          note: `Pathao কুরিয়ার ও COD চার্জ সমন্বয় (#${order.orderNumber}): Delivery ৳${delFee} + COD ৳${codFee} = ৳${totalCharge} (বাড়তি -৳${extraCourierDeduction})`,
        });
      }
    }
  }

  return {
    delFee,
    codFee,
    totalCharge,
    baseDeliveryFee,
    extraCourierDeduction,
  };
}

/**
 * Automatically ensures a Reseller order has at least its base Pathao delivery + 1% COD fee
 * computed and excess deducted from Reseller profit & wallet (if already settled).
 * Leaves orders that already have recorded Pathao fees or completed payout invoices untouched.
 */
export async function autoEnsureResellerCourierFee(order, { save = true } = {}) {
  if (!order || order.orderType !== "reseller" || order.status === "Cancelled") return null;
  if (order.resellerDetails?.payoutInvoiceId || order.resellerDetails?.payoutStatus === "invoiced") {
    return null;
  }

  const cd = order.courierDetails || {};
  const rd = order.resellerDetails || {};
  const hasRecordedFee =
    Number(cd.pathaoDeliveryFee || 0) > 0 ||
    Number(cd.pathaoCodFee || 0) > 0 ||
    Number(cd.pathaoTotalCharge || 0) > 0;

  if (hasRecordedFee) return null;

  const codAmt = Number(rd.customerCodAmount || order.total || 0);
  if (codAmt <= 0) return null;

  const baseDel = Math.max(0, Number(rd.deliveryFee ?? order.deliveryCharge ?? 0));
  const summary = await applyCourierFeeToOrder(order, {
    pathaoDeliveryFee: baseDel,
    codPct: 1,
    syncWalletIfSettled: Boolean(rd.settledToWallet),
  });

  if (save && typeof order.save === "function") {
    await order.save();
  }
  return summary;
}
