import { Product, Customer, ResellerLedger } from "@/lib/models";
import { applyCourierFeeToOrder, autoEnsureResellerCourierFee } from "@/lib/courierFeeHelper";

/**
 * Shared handler that updates an Order based on Pathao status/event,
 * syncs actual Pathao delivery + COD fees, adjusts reseller profit if > base 70/130,
 * settles reseller wallet profit on delivery, and restores stock on return/cancel.
 */
export async function applyPathaoOrderStatusUpdate(
  order,
  {
    consignmentId = "",
    rawStatus = "",
    rawEvent = "",
    deliveryFee = null,
    codFee = null,
    totalFee = null,
    itemWeight = null,
  } = {}
) {
  if (!order) return order;

  const statusNorm = String(rawStatus || "").toLowerCase().trim();
  const eventNorm = String(rawEvent || "").toLowerCase().trim();

  if (!order.courierDetails) {
    order.courierDetails = { courierName: "Pathao" };
  }
  order.courierDetails.courierName = "Pathao";

  if (consignmentId) {
    order.courierDetails.consignmentId = consignmentId;
    order.courierDetails.trackingCode = consignmentId;
  }
  if (statusNorm || eventNorm) {
    order.courierDetails.courierStatus = statusNorm || eventNorm;
  }
  order.courierDetails.lastSyncedAt = new Date();

  if (
    (deliveryFee !== null && Number(deliveryFee) > 0) ||
    (codFee !== null && Number(codFee) > 0) ||
    (totalFee !== null && Number(totalFee) > 0)
  ) {
    await applyCourierFeeToOrder(order, {
      pathaoDeliveryFee: deliveryFee !== null ? Number(deliveryFee) : undefined,
      pathaoCodFee: codFee !== null ? Number(codFee) : undefined,
      pathaoTotalCharge: totalFee !== null ? Number(totalFee) : undefined,
      chargedWeightKg: itemWeight !== null ? Number(itemWeight) : undefined,
      syncWalletIfSettled: Boolean(order.resellerDetails?.settledToWallet),
    });
  } else if (order.orderType === "reseller") {
    await autoEnsureResellerCourierFee(order, { save: false });
  }

  const isDelivered =
    ((statusNorm.includes("delivered") &&
      !statusNorm.includes("fail") &&
      !statusNorm.includes("return") &&
      !statusNorm.includes("cancel")) ||
      eventNorm === "order.delivered");

  const isReturnedOrCancelled =
    statusNorm.includes("return") ||
    statusNorm.includes("cancel") ||
    eventNorm === "order.returned" ||
    eventNorm === "order.pickup-cancelled";

  // 1. Delivered -> Mark Delivered & settle reseller wallet profit if applicable
  if (isDelivered) {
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
            orderId: order._id,
            orderNumber: order.orderNumber || "",
            type: "profit_credit",
            amount: profit,
            balanceAfter: resCustomer.walletBalance,
            status: "completed",
            note: `Pathao ডেলিভারি সম্পন্ন: অর্ডার #${order.orderNumber || order._id} কমিশন জমা`,
          });

          order.resellerDetails.settledToWallet = true;
          order.resellerDetails.settledAt = new Date();
          order.resellerDetails.payoutStatus = "in_review";
          order.markModified("resellerDetails");
        }
      }
    }
  }

  // 2. Returned / Cancelled -> Mark Cancelled & restore stock once
  if (isReturnedOrCancelled && order.status !== "Cancelled") {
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

  await order.save();
  return order;
}
