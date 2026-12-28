"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import { openWhatsAppBusiness } from "@/lib/whatsappBusiness";
import { downloadPayoutReceiptPdf } from "@/lib/payoutReceiptPdf";

const PAYOUT_STATUS_BADGE = {
  invoiced: { label: "✅ Paid (Invoiced)", bg: "#dcfce7", color: "#15803d", border: "#86efac" },
  preparing: { label: "🧾 Preparing", bg: "#e0e7ff", color: "#3730a3", border: "#c7d2fe" },
  in_review: { label: "🔍 In Review", bg: "#fef3c7", color: "#b45309", border: "#fde68a" },
  due: { label: "💰 Due (Payable)", bg: "#fee2e2", color: "#be123c", border: "#fecdd3" },
  pending_delivery: { label: "⏳ কুরিয়ারে (আসন্ন)", bg: "#f1f5f9", color: "#475569", border: "#cbd5e1" },
  cancelled: { label: "✕ বাতিল", bg: "#fef2f2", color: "#991b1b", border: "#fecaca" },
};

export default function ResellerPayoutManager({ onDirectPayTrigger, initialUserToPay = null }) {
  // Active Pathao-style Top Tab
  const [activeTab, setActiveTab] = useState("due"); // 'due' | 'review' | 'preparing' | 'invoiced'

  // Dashboard Data
  const [payouts, setPayouts] = useState([]);
  const [resellerAccounts, setResellerAccounts] = useState([]);
  const [payableResellers, setPayableResellers] = useState([]);
  const [reviewOrders, setReviewOrders] = useState([]);
  const [preparingOrders, setPreparingOrders] = useState([]);
  const [stats, setStats] = useState({
    todayAmount: 0,
    todayCount: 0,
    weekAmount: 0,
    weekCount: 0,
    monthAmount: 0,
    monthCount: 0,
    totalCompletedAmount: 0,
    totalCompletedCount: 0,
    pendingCount: 0,
    pendingAmount: 0,
    cancelledCount: 0,
    totalPayableDue: 0,
    payableResellersCount: 0,
    inReviewOrdersCount: 0,
    inReviewAmount: 0,
    preparingOrdersCount: 0,
    preparingAmount: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Filters
  const [dueFilterOnlyPositive, setDueFilterOnlyPositive] = useState(true);
  const [dueSearch, setDueSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'pending' | 'completed' | 'cancelled'
  const [periodFilter, setPeriodFilter] = useState("all"); // 'all' | 'today' | 'this_week' | 'this_month'
  const [search, setSearch] = useState("");

  // Reseller Details View (Clickable Serial Row)
  const [detailEmail, setDetailEmail] = useState("");
  const [detailLoading, setDetailLoading] = useState(false);
  const [resellerDetail, setResellerDetail] = useState(null);
  const [detailSubTab, setDetailSubTab] = useState("orders"); // 'orders' | 'invoices'
  const [detailOrderFilter, setDetailOrderFilter] = useState("all"); // 'all' | 'unpaid' | 'paid' | 'upcoming'
  const [selectedDetailOrderIds, setSelectedDetailOrderIds] = useState([]);

  // Review / Preparing selection
  const [selectedStageOrderIds, setSelectedStageOrderIds] = useState([]);

  // Invoice Breakdown Modal
  const [invoiceModalData, setInvoiceModalData] = useState(null);
  const [loadingInvoiceModal, setLoadingInvoiceModal] = useState(false);

  // Direct Pay / Invoice Pay Modal
  const [isDirectPayModalOpen, setIsDirectPayModalOpen] = useState(false);
  const [directPayForm, setDirectPayForm] = useState({
    resellerEmail: "",
    amount: "",
    payoutMethod: "bKash",
    payoutAccount: "",
    adminSenderAccount: "",
    transactionId: "",
    adminNote: "",
    orderIds: [],
  });

  // Mark Paid Modal for Pending Cashout Request
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [selectedPayout, setSelectedPayout] = useState(null);
  const [payForm, setPayForm] = useState({
    adminSenderAccount: "",
    transactionId: "",
    adminNote: "",
  });

  // Reject Modal
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  // Receipt Voucher Modal
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [receiptData, setReceiptData] = useState(null);

  const [processing, setProcessing] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const receiptRef = useRef(null);

  // Pathao Weight/Fee Manual Adjustment Modal & Order Fee Breakdown Modal
  const [orderFeeViewModal, setOrderFeeViewModal] = useState(null);
  const [feeEditOrder, setFeeEditOrder] = useState(null);
  const [feeEditForm, setFeeEditForm] = useState({
    chargedWeightKg: "0.5",
    pathaoDeliveryFee: "",
    pathaoCodFee: "",
  });
  const [savingFeeEdit, setSavingFeeEdit] = useState(false);

  const openFeeEditModal = (ord) => {
    const codAmt = Number(ord.customerCodAmount || 0);
    const defaultCodFee = Math.round(codAmt * 0.01);
    const defaultDel = Number(ord.pathaoDeliveryFee || ord.deliveryFee || 0);
    setFeeEditOrder(ord);
    setFeeEditForm({
      chargedWeightKg: String(ord.chargedWeightKg ?? 0.5),
      pathaoDeliveryFee: String(defaultDel),
      pathaoCodFee: String(ord.pathaoCodFee !== undefined && ord.pathaoCodFee !== null && ord.pathaoCodFee > 0 ? ord.pathaoCodFee : defaultCodFee),
    });
  };

  const handleSaveFeeEdit = async (e) => {
    e.preventDefault();
    if (!feeEditOrder) return;
    try {
      setSavingFeeEdit(true);
      setError("");
      const delFee = Math.max(0, Number(feeEditForm.pathaoDeliveryFee || 0));
      const codFee = Math.max(0, Number(feeEditForm.pathaoCodFee || 0));
      const res = await fetch("/api/admin/courier/pathao/fee", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({
          orderId: feeEditOrder._id,
          chargedWeightKg: Math.max(0.1, Number(feeEditForm.chargedWeightKg || 0.5)),
          pathaoDeliveryFee: delFee,
          pathaoCodFee: codFee,
          pathaoTotalCharge: Math.round(delFee + codFee),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "চার্জ আপডেট করা যায়নি");
      setSuccess(`✅ #${feeEditOrder.orderNumber} এর Pathao চার্জ ও প্রফিট আপডেট হয়েছে!`);
      setFeeEditOrder(null);
      await loadPayouts();
      if (detailEmail) {
        await loadResellerDetail(detailEmail);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingFeeEdit(false);
    }
  };

  const getAdminToken = () =>
    typeof window !== "undefined" ? localStorage.getItem("jt_admin_token") || "" : "";

  const loadPayouts = async () => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch(
        `/api/admin/payouts?status=${statusFilter}&period=${periodFilter}&search=${encodeURIComponent(search)}`,
        { headers: { Authorization: `Bearer ${getAdminToken()}` } }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "পে-আউট ডাটা লোড ব্যর্থ");

      setPayouts(data.payouts || []);
      setResellerAccounts(data.resellerAccounts || []);
      setPayableResellers(data.payableResellers || []);
      setReviewOrders(data.reviewOrders || []);
      setPreparingOrders(data.preparingOrders || []);
      if (data.stats) {
        setStats((prev) => ({ ...prev, ...data.stats }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loadResellerDetail = async (email) => {
    if (!email) return;
    try {
      setDetailEmail(email);
      setDetailLoading(true);
      setSelectedDetailOrderIds([]);
      setError("");
      const res = await fetch(`/api/admin/payouts?detailEmail=${encodeURIComponent(email)}`, {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "রিসেলার ডিটেইলস লোড ব্যর্থ");
      setResellerDetail(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDownloadPayoutPdf = async (payout, preloadedOrders = null, preloadedCustomer = null) => {
    if (!payout) return;
    const pid = String(payout._id || payout.receiptNumber || "pdf");
    try {
      setDownloadingPdfId(pid);
      let ordersToUse = Array.isArray(preloadedOrders) ? preloadedOrders : null;
      let customerToUse = preloadedCustomer || null;

      if (!ordersToUse && payout._id) {
        const res = await fetch(`/api/admin/payouts?invoiceId=${encodeURIComponent(payout._id)}`, {
          headers: { Authorization: `Bearer ${getAdminToken()}` },
        });
        if (res.ok) {
          const data = await res.json();
          ordersToUse = data.orders || [];
          if (!customerToUse && data.customer) customerToUse = data.customer;
        }
      }
      await downloadPayoutReceiptPdf(payout, ordersToUse || [], customerToUse);
    } catch (err) {
      setError("PDF তৈরি করতে সমস্যা হয়েছে: " + err.message);
    } finally {
      setDownloadingPdfId("");
    }
  };

  const openInvoiceDetails = async (invoiceId) => {
    if (!invoiceId) return;
    try {
      setLoadingInvoiceModal(true);
      const res = await fetch(`/api/admin/payouts?invoiceId=${encodeURIComponent(invoiceId)}`, {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "ইনভয়েস লোড ব্যর্থ");
      setInvoiceModalData(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingInvoiceModal(false);
    }
  };

  useEffect(() => {
    loadPayouts();
  }, [statusFilter, periodFilter]);

  useEffect(() => {
    if (initialUserToPay) {
      handleOpenDirectPay(initialUserToPay);
    }
  }, [initialUserToPay]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadPayouts();
  };

  const copyToClipboard = (text, id) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(""), 2000);
  };

  // Filtered Reseller Accounts for Payment Due serial table
  const filteredResellerAccounts = useMemo(() => {
    const q = dueSearch.trim().toLowerCase();
    return resellerAccounts.filter((acc) => {
      if (dueFilterOnlyPositive && (acc.payableAmount || 0) <= 0) return false;
      if (q) {
        const hay = `${acc.resellerStoreName} ${acc.name} ${acc.email} ${acc.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resellerAccounts, dueFilterOnlyPositive, dueSearch]);

  // Filtered orders inside Reseller Detail View
  const detailFilteredOrders = useMemo(() => {
    if (!resellerDetail?.orders) return [];
    return resellerDetail.orders.filter((o) => {
      if (detailOrderFilter === "unpaid") {
        return ["in_review", "due", "preparing"].includes(o.payoutStatus);
      }
      if (detailOrderFilter === "paid") {
        return o.payoutStatus === "invoiced";
      }
      if (detailOrderFilter === "upcoming") {
        return o.payoutStatus === "pending_delivery";
      }
      return true;
    });
  }, [resellerDetail, detailOrderFilter]);

  const unpaidDetailOrders = useMemo(() => {
    if (!resellerDetail?.orders) return [];
    return resellerDetail.orders.filter((o) => ["in_review", "due", "preparing"].includes(o.payoutStatus));
  }, [resellerDetail]);

  const selectedDetailTotal = useMemo(() => {
    return unpaidDetailOrders
      .filter((o) => selectedDetailOrderIds.includes(o._id))
      .reduce((sum, o) => sum + Number(o.resellerProfit || 0), 0);
  }, [unpaidDetailOrders, selectedDetailOrderIds]);

  // Open Direct / Invoice Pay Modal
  const handleOpenDirectPay = (user = null, presetOrderIds = [], presetAmount = null) => {
    const savedSender = typeof window !== "undefined" ? localStorage.getItem("jt_admin_bkash") || "" : "";
    if (user) {
      const amt = presetAmount !== null ? presetAmount : (user.payableAmount ?? user.walletBalance ?? "");
      setDirectPayForm({
        resellerEmail: user.email || "",
        amount: String(amt),
        payoutMethod: "bKash",
        payoutAccount: user.phone || user.resellerStorePhone || "",
        adminSenderAccount: savedSender,
        transactionId: "",
        adminNote:
          presetOrderIds.length > 0
            ? `${presetOrderIds.length}টি অর্ডারের পে-আউট (${user.resellerStoreName || user.name || user.email})`
            : `Direct payout for ${user.resellerStoreName || user.name || user.email}`,
        orderIds: presetOrderIds,
      });
    } else {
      setDirectPayForm({
        resellerEmail: "",
        amount: "",
        payoutMethod: "bKash",
        payoutAccount: "",
        adminSenderAccount: savedSender,
        transactionId: "",
        adminNote: "",
        orderIds: [],
      });
    }
    setIsDirectPayModalOpen(true);
  };

  const handleSelectResellerInModal = (email) => {
    const found = resellerAccounts.find((r) => r.email === email) || payableResellers.find((r) => r.email === email);
    if (found) {
      setDirectPayForm((prev) => ({
        ...prev,
        resellerEmail: found.email,
        amount: String(found.payableAmount ?? found.walletBalance ?? ""),
        payoutAccount: found.phone || found.resellerStorePhone || prev.payoutAccount,
        adminNote: `Direct payout for ${found.resellerStoreName || found.name || found.email}`,
        orderIds: [],
      }));
    } else {
      setDirectPayForm((prev) => ({ ...prev, resellerEmail: email, orderIds: [] }));
    }
  };

  const handleSubmitDirectPay = async (e) => {
    e.preventDefault();
    if (!directPayForm.resellerEmail) {
      alert("অনুগ্রহ করে রিসেলার নির্বাচন করুন");
      return;
    }
    if (!directPayForm.amount || Number(directPayForm.amount) <= 0) {
      alert("সঠিক টাকার পরিমাণ দিন");
      return;
    }
    if (!directPayForm.transactionId.trim()) {
      alert("বিকাশ/নগদ Transaction ID (TrxID) দেওয়া আবশ্যক!");
      return;
    }

    try {
      setProcessing(true);
      setError("");
      setSuccess("");

      if (directPayForm.adminSenderAccount) {
        localStorage.setItem("jt_admin_bkash", directPayForm.adminSenderAccount);
      }

      const res = await fetch("/api/admin/payouts", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({
          action: "create_invoice_payout",
          ...directPayForm,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "পেমেন্ট ব্যর্থ");

      setSuccess(data.message || "পেমেন্ট সফলভাবে সম্পন্ন & ইনভয়েস তৈরি হয়েছে!");
      setIsDirectPayModalOpen(false);
      setSelectedDetailOrderIds([]);
      setSelectedStageOrderIds([]);

      if (data.payout) {
        setReceiptData({
          ...data.payout,
          resellerName: data.customer?.name || "",
          resellerPhone: data.customer?.phone || "",
          resellerStoreName: data.customer?.resellerStoreName || "",
        });
        setIsReceiptModalOpen(true);
      }

      await loadPayouts();
      if (detailEmail) {
        await loadResellerDetail(detailEmail);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Stage orders between 'in_review', 'due', and 'preparing'
  const handleStageOrders = async (orderIds, targetStatus) => {
    if (!orderIds || orderIds.length === 0) return;
    try {
      setProcessing(true);
      setError("");
      setSuccess("");
      const res = await fetch("/api/admin/payouts", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({ action: "stage_orders", orderIds, targetStatus }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "আপডেট ব্যর্থ");
      setSuccess(data.message);
      setSelectedStageOrderIds([]);
      await loadPayouts();
      if (detailEmail) await loadResellerDetail(detailEmail);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Mark Paid for Pending Request
  const handleOpenPay = (payout) => {
    setSelectedPayout(payout);
    setPayForm({
      adminSenderAccount: localStorage.getItem("jt_admin_bkash") || "",
      transactionId: "",
      adminNote: "",
    });
    setIsPayModalOpen(true);
  };

  const handleSubmitPay = async (e) => {
    e.preventDefault();
    if (!payForm.transactionId.trim()) {
      alert("বিকাশ/নগদ Transaction ID (TrxID) দেওয়া আবশ্যক!");
      return;
    }

    try {
      setProcessing(true);
      setError("");
      setSuccess("");

      if (payForm.adminSenderAccount) {
        localStorage.setItem("jt_admin_bkash", payForm.adminSenderAccount);
      }

      const res = await fetch("/api/admin/payouts", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({
          action: "mark_paid",
          ledgerId: selectedPayout._id,
          adminSenderAccount: payForm.adminSenderAccount,
          transactionId: payForm.transactionId,
          adminNote: payForm.adminNote,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "পেমেন্ট আপডেট ব্যর্থ");

      setSuccess(data.message || "পেমেন্ট সফলভাবে সম্পন্ন হিসেবে চিহ্নিত করা হয়েছে!");
      setIsPayModalOpen(false);

      if (data.payout) {
        setReceiptData({ ...selectedPayout, ...data.payout });
        setIsReceiptModalOpen(true);
      }

      loadPayouts();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  const handleOpenReject = (payout) => {
    setSelectedPayout(payout);
    setRejectReason("");
    setIsRejectModalOpen(true);
  };

  const handleSubmitReject = async (e) => {
    e.preventDefault();
    if (!confirm(`আপনি কি নিশ্চিত যে এই রিকোয়েস্টটি বাতিল করে ৳${Math.abs(selectedPayout.amount)} টাকা রিসেলারের ওয়ালেটে ফেরত দেবেন?`)) {
      return;
    }

    try {
      setProcessing(true);
      setError("");
      setSuccess("");

      const res = await fetch("/api/admin/payouts", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({
          action: "reject",
          ledgerId: selectedPayout._id,
          reason: rejectReason,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "বাতিল ব্যর্থ");

      setSuccess(data.message || "রিকোয়েস্ট বাতিল ও রিফান্ড সফল হয়েছে");
      setIsRejectModalOpen(false);
      loadPayouts();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  const handleDelete = async (payout) => {
    if (!confirm(`আপনি কি এই পে-আউট রেকর্ডটি (${payout.payoutAccount} - ৳${Math.abs(payout.amount)}) ডিলিট করতে চান?`)) {
      return;
    }

    try {
      setProcessing(true);
      setError("");
      setSuccess("");

      const res = await fetch("/api/admin/payouts", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({ action: "delete", ledgerId: payout._id }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "ডিলিট ব্যর্থ");

      setSuccess(data.message || "রেকর্ড ডিলিট সম্পন্ন");
      loadPayouts();
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  };

  // Render Pathao-style Order Table (reused cleanly for Review & Preparing tabs)
  const renderStagingOrdersTab = (ordersList, modeLabel) => {
    const selectedOrders = ordersList.filter((o) => selectedStageOrderIds.includes(o._id));
    const totalPayable = ordersList.reduce((s, o) => s + Number(o.resellerProfit || 0), 0);
    const selectedSum = selectedOrders.reduce((s, o) => s + Number(o.resellerProfit || 0), 0);
    const uniqueEmails = [...new Set(selectedOrders.map((o) => o.resellerEmail).filter(Boolean))];
    const allSelected = ordersList.length > 0 && ordersList.every((o) => selectedStageOrderIds.includes(o._id));

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Pathao-style 2 Big Summary Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "16px 20px" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b" }}>Order Count ({modeLabel})</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>{ordersList.length}</div>
          </div>
          <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: "16px 20px" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b" }}>Payable Total</div>
            <div style={{ fontSize: 26, fontWeight: 900, color: "#be123c", marginTop: 4 }}>
              ৳{totalPayable.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Action Toolbar when rows selected */}
        {selectedOrders.length > 0 && (
          <div style={{ background: "#0f172a", color: "#fff", padding: "10px 16px", borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div style={{ fontSize: 12.5, fontWeight: 800 }}>
              ✓ {selectedOrders.length}টি অর্ডার সিলেক্ট করা হয়েছে (মোট লাভ: ৳{selectedSum.toLocaleString()})
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {activeTab === "review" && (
                <>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleStageOrders(selectedStageOrderIds, "preparing")}
                    style={{ background: "#4f46e5", color: "#fff", border: "none", padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    🧾 Move to Preparing
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => handleStageOrders(selectedStageOrderIds, "due")}
                    style={{ background: "#0284c7", color: "#fff", border: "none", padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    ✓ Approve to Due
                  </button>
                </>
              )}
              {activeTab === "preparing" && (
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => handleStageOrders(selectedStageOrderIds, "due")}
                  style={{ background: "#475569", color: "#fff", border: "none", padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                >
                  ↩ Due-তে ফেরান
                </button>
              )}
              {uniqueEmails.length === 1 && (
                <button
                  type="button"
                  disabled={processing}
                  onClick={() => {
                    const targetAcc = resellerAccounts.find((a) => a.email === uniqueEmails[0]) || {
                      email: uniqueEmails[0],
                      name: selectedOrders[0]?.resellerName,
                      resellerStoreName: selectedOrders[0]?.storeName,
                    };
                    handleOpenDirectPay(targetAcc, selectedStageOrderIds, selectedSum);
                  }}
                  style={{ background: "#16a34a", color: "#fff", border: "none", padding: "6px 16px", borderRadius: 8, fontSize: 12, fontWeight: 900, cursor: "pointer" }}
                >
                  💸 Generate Invoice & Pay (৳{selectedSum.toLocaleString()})
                </button>
              )}
              {uniqueEmails.length > 1 && (
                <span style={{ fontSize: 11, color: "#fde68a", alignSelf: "center" }}>
                  (একসাথে Pay করতে একই রিসেলারের অর্ডার সিলেক্ট করুন)
                </span>
              )}
            </div>
          </div>
        )}

        <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #cbd5e1", overflow: "hidden" }}>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
              <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                <tr>
                  <th style={{ padding: "10px 12px" }}>
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) =>
                        setSelectedStageOrderIds(e.target.checked ? ordersList.map((o) => o._id) : [])
                      }
                    />
                  </th>
                  <th style={{ padding: "10px 12px", fontWeight: 800 }}>তারিখ</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800 }}>Consignment ID</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800 }}>Order ID</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800 }}>রিসেলার</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800 }}>কাস্টমার</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800 }}>স্ট্যাটাস</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>COD Collected</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>রিসেলার রেট</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>ডেলিভারি / Pathao (Del+COD)</th>
                  <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>Payable (Net)</th>
                </tr>
              </thead>
              <tbody>
                {ordersList.length === 0 ? (
                  <tr>
                    <td colSpan={11} style={{ padding: 36, textAlign: "center", color: "#64748b" }}>
                      এই ধাপে কোনো অর্ডার নেই।
                    </td>
                  </tr>
                ) : (
                  ordersList.map((ord) => {
                    const checked = selectedStageOrderIds.includes(ord._id);
                    const hasPathaoInfo = (ord.pathaoTotalCharge || 0) > 0;
                    const hasExtraCut = (ord.extraCourierFee || 0) > 0;
                    return (
                      <tr key={ord._id} style={{ borderBottom: "1px solid #f1f5f9", background: checked ? "#fff1f2" : "#fff" }}>
                        <td style={{ padding: "10px 12px" }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedStageOrderIds((prev) =>
                                e.target.checked ? [...prev, ord._id] : prev.filter((id) => id !== ord._id)
                              )
                            }
                          />
                        </td>
                        <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: "#475569" }}>
                          {new Date(ord.settledAt || ord.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })}
                        </td>
                        <td style={{ padding: "10px 12px", fontFamily: "monospace", color: "#475569" }}>
                          {ord.consignmentId || "—"}
                        </td>
                        <td style={{ padding: "10px 12px", fontWeight: 800, color: "#0284c7" }}>
                          <button
                            type="button"
                            onClick={() => setOrderFeeViewModal(ord)}
                            style={{ background: "none", border: "none", padding: 0, cursor: "pointer", color: "#0284c7", fontWeight: 800, textDecoration: "underline", textAlign: "left" }}
                            title="Pathao কুরিয়ার ও প্রফিট ব্রেকডাউন দেখুন"
                          >
                            {ord.orderNumber}
                          </button>
                        </td>
                        <td style={{ padding: "10px 12px" }}>
                          <button
                            type="button"
                            onClick={() => loadResellerDetail(ord.resellerEmail)}
                            style={{ background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer", color: "#be123c", fontWeight: 800, textDecoration: "underline" }}
                          >
                            {ord.storeName || ord.resellerName || ord.resellerEmail}
                          </button>
                        </td>
                        <td style={{ padding: "10px 12px", fontWeight: 600 }}>{ord.customerName}</td>
                        <td style={{ padding: "10px 12px" }}>
                          <span style={{ background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 10, fontSize: 10.5, fontWeight: 800 }}>
                            {ord.status}
                          </span>
                        </td>
                        <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 700 }}>৳{ord.customerCodAmount}</td>
                        <td style={{ padding: "10px 12px", textAlign: "right", color: "#475569" }}>৳{ord.baseCost}</td>
                        <td style={{ padding: "10px 12px", textAlign: "right", color: "#475569" }}>
                          <div>বেস: ৳{ord.deliveryFee}</div>
                          {hasPathaoInfo && (
                            <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                              Pathao: ৳{ord.pathaoDeliveryFee}+৳{ord.pathaoCodFee} COD
                              {ord.chargedWeightKg && Number(ord.chargedWeightKg) !== 0.5 ? ` (${ord.chargedWeightKg}kg)` : ""}
                            </div>
                          )}
                          {hasExtraCut && (
                            <div style={{ fontSize: 10, fontWeight: 800, color: "#dc2626", background: "#fef2f2", padding: "1px 5px", borderRadius: 4, display: "inline-block", marginTop: 2 }}>
                              বাড়তি কাটা: -৳{ord.extraCourierFee}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>
                          <div>৳{ord.resellerProfit}</div>
                          {hasExtraCut && (
                            <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>
                              মূল লাভ: ৳{ord.grossProfit || (ord.resellerProfit + ord.extraCourierFee)}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Alerts */}
      {error && (
        <div style={{ padding: "10px 16px", background: "#fef2f2", color: "#b91c1c", borderRadius: 8, fontSize: 13, fontWeight: 700, border: "1px solid #fecaca" }}>
          ⚠️ {error}
        </div>
      )}
      {success && (
        <div style={{ padding: "10px 16px", background: "#f0fdf4", color: "#15803d", borderRadius: 8, fontSize: 13, fontWeight: 700, border: "1px solid #bbf7d0" }}>
          ✓ {success}
        </div>
      )}

      {/* Top Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", background: "linear-gradient(135deg, #fff1f2 0%, #ffffff 100%)", padding: "14px 20px", borderRadius: 14, border: "1.5px solid #fecdd3" }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#be123c" }}>
            💳 রিসেলার পে-আউট ও পেমেন্ট লেজার (Pathao-Style Invoice System)
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "#475569" }}>
            কে কত টাকা পাবে, কোন অর্ডার থেকে টাকা এসেছে এবং কাকে কবে কোন ইনভয়েসে পেমেন্ট করা হয়েছে তা দেখুন
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={() => {
              loadPayouts();
              if (detailEmail) loadResellerDetail(detailEmail);
            }}
            style={{ background: "#fff", color: "#334155", border: "1px solid #cbd5e1", padding: "9px 14px", borderRadius: 10, fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}
          >
            🔄 রিফ্রেশ
          </button>
          <button
            type="button"
            onClick={() => handleOpenDirectPay()}
            style={{
              background: "linear-gradient(135deg, #e11d48, #be123c)",
              color: "#fff",
              border: "none",
              padding: "10px 20px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 900,
              cursor: "pointer",
              boxShadow: "0 4px 14px rgba(190, 18, 60, 0.25)",
            }}
          >
            ➕ সরাসরি পেমেন্ট করুন
          </button>
        </div>
      </div>

      {/* Pathao-style 4 Navigation Tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", borderBottom: "2px solid #e2e8f0", paddingBottom: 10 }}>
        {[
          {
            id: "due",
            label: "💰 Payment Due (রিসেলার সিরিয়াল)",
            badge: `${stats.payableResellersCount} জন • ৳${Number(stats.totalPayableDue || 0).toLocaleString()}`,
            color: "#be123c",
          },
          {
            id: "review",
            label: "🔍 Payment in Review",
            badge: `${stats.inReviewOrdersCount || 0}`,
            color: "#d97706",
          },
          {
            id: "preparing",
            label: "🧾 Preparing for Invoice",
            badge: `${stats.preparingOrdersCount || 0}`,
            color: "#4f46e5",
          },
          {
            id: "invoiced",
            label: "✅ Payment Invoiced (পরিশোধিত ও রিকোয়েস্ট)",
            badge: `${(stats.totalCompletedCount || 0) + (stats.pendingCount || 0)}`,
            color: "#15803d",
          },
        ].map((t) => {
          const active = activeTab === t.id && !detailEmail;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setDetailEmail("");
                setResellerDetail(null);
                setActiveTab(t.id);
                setSelectedStageOrderIds([]);
              }}
              style={{
                padding: "9px 16px",
                borderRadius: 10,
                border: active ? `2px solid ${t.color}` : "1px solid #cbd5e1",
                background: active ? t.color : "#fff",
                color: active ? "#fff" : "#334155",
                fontSize: 12.5,
                fontWeight: 800,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>{t.label}</span>
              <span
                style={{
                  background: active ? "rgba(255,255,255,0.22)" : "#f1f5f9",
                  color: active ? "#fff" : t.color,
                  padding: "2px 8px",
                  borderRadius: 12,
                  fontSize: 11,
                  fontWeight: 900,
                }}
              >
                {t.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* RESELLER CLICKABLE DETAILS VIEW (When clicking any reseller in serial list) */}
      {detailEmail && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "#0f172a", color: "#fff", padding: "14px 20px", borderRadius: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  setDetailEmail("");
                  setResellerDetail(null);
                }}
                style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "none", padding: "7px 14px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}
              >
                ← সিরিয়াল লিস্টে ফিরুন
              </button>
              <div>
                <div style={{ fontSize: 16, fontWeight: 900 }}>
                  🏪 {resellerDetail?.customer?.resellerStoreName || resellerDetail?.customer?.name || detailEmail}
                </div>
                <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                  {resellerDetail?.customer?.name} • {detailEmail} {resellerDetail?.customer?.phone ? `• 📞 ${resellerDetail.customer.phone}` : ""}
                </div>
              </div>
            </div>

            {resellerDetail?.summary?.walletBalance > 0 && (
              <button
                type="button"
                onClick={() =>
                  handleOpenDirectPay({
                    email: detailEmail,
                    name: resellerDetail.customer?.name,
                    phone: resellerDetail.customer?.phone,
                    resellerStoreName: resellerDetail.customer?.resellerStoreName,
                    walletBalance: resellerDetail.summary.walletBalance,
                    payableAmount: resellerDetail.summary.walletBalance,
                  })
                }
                style={{ background: "#16a34a", color: "#fff", border: "none", padding: "9px 18px", borderRadius: 10, fontSize: 12.5, fontWeight: 900, cursor: "pointer" }}
              >
                💸 পুরো বকেয়া পরিশোধ করুন (৳{Number(resellerDetail.summary.walletBalance).toLocaleString()})
              </button>
            )}
          </div>

          {detailLoading || !resellerDetail ? (
            <div style={{ padding: 40, textAlign: "center", background: "#fff", borderRadius: 12, border: "1px solid #e2e8f0" }}>
              🔄 রিসেলারের বিস্তারিত হিসাব লোড হচ্ছে...
            </div>
          ) : (
            <>
              {/* 4 KPI Summary Cards */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 12 }}>
                <div style={{ background: "#fff1f2", border: "1.5px solid #fecdd3", borderRadius: 12, padding: "14px 18px" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#9f1239" }}>💰 এখন পাবে (Payable)</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#be123c", marginTop: 4 }}>
                    ৳{Number(resellerDetail.summary.walletBalance || 0).toLocaleString()}
                  </div>
                  <div style={{ fontSize: 11, color: "#881337" }}>বর্তমান ওয়ালেট বকেয়া</div>
                </div>

                <div style={{ background: "#f0fdf4", border: "1.5px solid #bbf7d0", borderRadius: 12, padding: "14px 18px" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#15803d" }}>✅ মোট পেয়েছে (Total Paid)</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#16a34a", marginTop: 4 }}>
                    ৳{Number(resellerDetail.summary.totalPaid || 0).toLocaleString()}
                  </div>
                  <div style={{ fontSize: 11, color: "#14532d" }}>{resellerDetail.summary.invoicesCount || 0} টি ইনভয়েসে পরিশোধিত</div>
                </div>

                <div style={{ background: "#fffbeb", border: "1.5px solid #fde68a", borderRadius: 12, padding: "14px 18px" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#b45309" }}>⏳ আসন্ন (কুরিয়ারে)</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#d97706", marginTop: 4 }}>
                    ৳{Number(resellerDetail.summary.upcomingProfit || 0).toLocaleString()}
                  </div>
                  <div style={{ fontSize: 11, color: "#78350f" }}>ডেলিভারি হলেই ওয়ালেটে যুক্ত হবে</div>
                </div>

                <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 12, padding: "14px 18px" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#334155" }}>📈 সর্বমোট অর্জিত আয়</div>
                  <div style={{ fontSize: 24, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>
                    ৳{Number(resellerDetail.summary.totalEarned || 0).toLocaleString()}
                  </div>
                  <div style={{ fontSize: 11, color: "#475569" }}>মোট {resellerDetail.summary.ordersCount || 0} টি অর্ডার</div>
                </div>
              </div>

              {/* Detail Sub Tabs */}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => setDetailSubTab("orders")}
                  style={{
                    padding: "7px 16px",
                    borderRadius: 20,
                    border: "1px solid #cbd5e1",
                    background: detailSubTab === "orders" ? "#0f172a" : "#fff",
                    color: detailSubTab === "orders" ? "#fff" : "#334155",
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  📦 অর্ডার অনুযায়ী কীভাবে টাকা পেল ({resellerDetail.orders?.length || 0})
                </button>
                <button
                  type="button"
                  onClick={() => setDetailSubTab("invoices")}
                  style={{
                    padding: "7px 16px",
                    borderRadius: 20,
                    border: "1px solid #cbd5e1",
                    background: detailSubTab === "invoices" ? "#0f172a" : "#fff",
                    color: detailSubTab === "invoices" ? "#fff" : "#334155",
                    fontSize: 12,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  🧾 পেমেন্ট ইনভয়েস হিস্ট্রি ({resellerDetail.invoices?.length || 0})
                </button>
              </div>

              {detailSubTab === "orders" ? (
                <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #cbd5e1", overflow: "hidden" }}>
                  {/* Filter Pills + Selected Pay Bar */}
                  <div style={{ padding: "12px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {[
                        { id: "all", label: "সব অর্ডার" },
                        { id: "unpaid", label: "💰 পাবে (Unpaid)" },
                        { id: "paid", label: "✅ পরিশোধিত (Paid)" },
                        { id: "upcoming", label: "⏳ আসন্ন (কুরিয়ারে)" },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setDetailOrderFilter(f.id)}
                          style={{
                            padding: "4px 12px",
                            borderRadius: 16,
                            fontSize: 11.5,
                            fontWeight: 800,
                            border: "1px solid #cbd5e1",
                            background: detailOrderFilter === f.id ? "#be123c" : "#fff",
                            color: detailOrderFilter === f.id ? "#fff" : "#475569",
                            cursor: "pointer",
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {unpaidDetailOrders.length > 0 && (
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedDetailOrderIds(
                              selectedDetailOrderIds.length === unpaidDetailOrders.length
                                ? []
                                : unpaidDetailOrders.map((o) => o._id)
                            )
                          }
                          style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "5px 10px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}
                        >
                          {selectedDetailOrderIds.length === unpaidDetailOrders.length ? "সব আনসিলেক্ট" : `Unpaid সব সিলেক্ট (${unpaidDetailOrders.length})`}
                        </button>
                        {selectedDetailOrderIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenDirectPay(
                                {
                                  email: detailEmail,
                                  name: resellerDetail.customer?.name,
                                  phone: resellerDetail.customer?.phone,
                                  resellerStoreName: resellerDetail.customer?.resellerStoreName,
                                },
                                selectedDetailOrderIds,
                                selectedDetailTotal
                              )
                            }
                            style={{ background: "#16a34a", color: "#fff", border: "none", padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 900, cursor: "pointer" }}
                          >
                            💸 সিলেক্টেড {selectedDetailOrderIds.length}টি অর্ডার পে করুন (৳{selectedDetailTotal.toLocaleString()})
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                      <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                        <tr>
                          <th style={{ padding: "10px 12px" }}>সিলেক্ট</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800 }}>তারিখ</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800 }}>Order ID & Consignment</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800 }}>কাস্টমার ও প্রোডাক্ট</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800 }}>ডেলিভারি</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>COD</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>কেনা রেট</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>ডেলিভারি / Pathao (Del+COD)</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800, textAlign: "right" }}>রিসেলার লাভ (নিট)</th>
                          <th style={{ padding: "10px 12px", fontWeight: 800 }}>পেমেন্ট অবস্থা</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detailFilteredOrders.length === 0 ? (
                          <tr>
                            <td colSpan={10} style={{ padding: 30, textAlign: "center", color: "#64748b" }}>
                              কোনো অর্ডার পাওয়া যায়নি।
                            </td>
                          </tr>
                        ) : (
                          detailFilteredOrders.map((ord) => {
                            const canSelect = ["in_review", "due", "preparing"].includes(ord.payoutStatus);
                            const isSel = selectedDetailOrderIds.includes(ord._id);
                            const badge = PAYOUT_STATUS_BADGE[ord.payoutStatus] || PAYOUT_STATUS_BADGE.pending_delivery;
                            return (
                              <tr key={ord._id} style={{ borderBottom: "1px solid #f1f5f9", background: isSel ? "#fff1f2" : "#fff" }}>
                                <td style={{ padding: "10px 12px" }}>
                                  {canSelect ? (
                                    <input
                                      type="checkbox"
                                      checked={isSel}
                                      onChange={(e) =>
                                        setSelectedDetailOrderIds((prev) =>
                                          e.target.checked ? [...prev, ord._id] : prev.filter((id) => id !== ord._id)
                                        )
                                      }
                                    />
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td style={{ padding: "10px 12px", whiteSpace: "nowrap", color: "#64748b" }}>
                                  {new Date(ord.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  <button
                                    type="button"
                                    onClick={() => setOrderFeeViewModal(ord)}
                                    style={{ background: "none", border: "none", padding: 0, cursor: "pointer", fontWeight: 800, color: "#0284c7", textDecoration: "underline", textAlign: "left" }}
                                    title="ক্লিক করে COD, ডেলিভারি ও 1% COD ফি বিস্তারিত দেখুন"
                                  >
                                    {ord.orderNumber} 🔍
                                  </button>
                                  {ord.consignmentId && (
                                    <div style={{ fontSize: 10.5, color: "#64748b", fontFamily: "monospace" }}>
                                      {ord.consignmentId}
                                    </div>
                                  )}
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  <div style={{ fontWeight: 700, color: "#0f172a" }}>{ord.customerName}</div>
                                  <div style={{ fontSize: 11, color: "#64748b" }}>
                                    {ord.items?.[0]?.productName || "Product"} (x{ord.items?.[0]?.quantity || 1})
                                  </div>
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  <span style={{ fontWeight: 700, color: ord.status === "Delivered" ? "#15803d" : ord.status === "Cancelled" ? "#b91c1c" : "#d97706" }}>
                                    {ord.status}
                                  </span>
                                </td>
                                <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 700 }}>৳{ord.customerCodAmount}</td>
                                <td style={{ padding: "10px 12px", textAlign: "right", color: "#475569" }}>৳{ord.baseCost}</td>
                                <td style={{ padding: "10px 12px", textAlign: "right", color: "#475569" }}>
                                  <div>বেস: ৳{ord.deliveryFee}</div>
                                  {(ord.pathaoTotalCharge || 0) > 0 && (
                                    <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                                      Pathao: ৳{ord.pathaoDeliveryFee}+৳{ord.pathaoCodFee} COD
                                      {ord.chargedWeightKg && Number(ord.chargedWeightKg) !== 0.5 ? ` (${ord.chargedWeightKg}kg)` : ""}
                                    </div>
                                  )}
                                  {(ord.extraCourierFee || 0) > 0 && (
                                    <div style={{ fontSize: 10, fontWeight: 800, color: "#dc2626", background: "#fef2f2", padding: "1px 5px", borderRadius: 4, display: "inline-block", marginTop: 2 }}>
                                      বাড়তি কাটা: -৳{ord.extraCourierFee}
                                    </div>
                                  )}
                                  <div style={{ marginTop: 3 }}>
                                    <button
                                      type="button"
                                      onClick={() => openFeeEditModal(ord)}
                                      style={{ background: "#f1f5f9", color: "#334155", border: "1px solid #cbd5e1", borderRadius: 5, padding: "1px 6px", fontSize: 10, fontWeight: 700, cursor: "pointer" }}
                                    >
                                      ✏️ চার্জ এডিট
                                    </button>
                                  </div>
                                </td>
                                <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>
                                  <div>৳{ord.resellerProfit}</div>
                                  {(ord.extraCourierFee || 0) > 0 && (
                                    <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>
                                      মূল লাভ: ৳{ord.grossProfit || (ord.resellerProfit + ord.extraCourierFee)}
                                    </div>
                                  )}
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  <span style={{ background: badge.bg, color: badge.color, border: `1px solid ${badge.border}`, padding: "2px 8px", borderRadius: 10, fontSize: 10.5, fontWeight: 800, whiteSpace: "nowrap" }}>
                                    {badge.label}
                                  </span>
                                  {ord.payoutReceiptNumber && (
                                    <div style={{ fontSize: 10.5, marginTop: 3 }}>
                                      <button
                                        type="button"
                                        onClick={() => openInvoiceDetails(ord.payoutInvoiceId)}
                                        style={{ background: "none", border: "none", padding: 0, color: "#7c3aed", fontWeight: 800, cursor: "pointer", textDecoration: "underline" }}
                                      >
                                        {ord.payoutReceiptNumber}
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #cbd5e1", overflow: "hidden" }}>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                      <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                        <tr>
                          <th style={{ padding: "10px 14px", fontWeight: 800 }}>পেমেন্ট তারিখ</th>
                          <th style={{ padding: "10px 14px", fontWeight: 800 }}>Invoice / Receipt</th>
                          <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>পরিশোধিত টাকা</th>
                          <th style={{ padding: "10px 14px", fontWeight: 800 }}>মেথড ও নম্বর</th>
                          <th style={{ padding: "10px 14px", fontWeight: 800 }}>TrxID</th>
                          <th style={{ padding: "10px 14px", fontWeight: 800 }}>কোন কোন অর্ডার</th>
                          <th style={{ padding: "10px 14px", fontWeight: 800 }}>স্ট্যাটাস</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(!resellerDetail.invoices || resellerDetail.invoices.length === 0) ? (
                          <tr>
                            <td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#64748b" }}>
                              এখনো কোনো পেমেন্ট করা হয়নি।
                            </td>
                          </tr>
                        ) : (
                          resellerDetail.invoices.map((inv) => (
                            <tr key={inv._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "10px 14px", whiteSpace: "nowrap" }}>
                                {new Date(inv.paidAt || inv.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                              </td>
                              <td style={{ padding: "10px 14px", fontWeight: 800, color: "#7c3aed" }}>
                                {inv.receiptNumber || "Pending Request"}
                              </td>
                              <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>
                                ৳{Math.abs(inv.amount || 0).toLocaleString()}
                              </td>
                              <td style={{ padding: "10px 14px", fontFamily: "monospace" }}>
                                {inv.payoutMethod}: {inv.payoutAccount}
                              </td>
                              <td style={{ padding: "10px 14px", fontFamily: "monospace", fontWeight: 800 }}>
                                {inv.transactionId || "—"}
                              </td>
                              <td style={{ padding: "10px 14px" }}>
                                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                                  <button
                                    type="button"
                                    onClick={() => openInvoiceDetails(inv._id)}
                                    style={{ background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", padding: "4px 10px", borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                                  >
                                    📦 {inv.ordersCount || inv.paidOrderNumbers?.length || 0}টি অর্ডার দেখুন
                                  </button>
                                  {inv.status === "completed" && (
                                    <button
                                      type="button"
                                      disabled={downloadingPdfId === String(inv._id)}
                                      onClick={() => handleDownloadPayoutPdf(inv, null, resellerDetail.customer)}
                                      style={{ background: "#be123c", color: "#fff", border: "none", padding: "4px 10px", borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                                    >
                                      {downloadingPdfId === String(inv._id) ? "⏳..." : "📥 PDF"}
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: "10px 14px" }}>
                                <span style={{ fontWeight: 800, color: inv.status === "completed" ? "#15803d" : inv.status === "pending" ? "#d97706" : "#b91c1c" }}>
                                  {inv.status === "completed" ? "✓ Paid" : inv.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 1: PAYMENT DUE — RESELLER SERIAL LIST */}
      {!detailEmail && activeTab === "due" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Summary Cards */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
            <div style={{ background: "#fff1f2", border: "1.5px solid #fecdd3", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#9f1239" }}>💰 মোট পাওনা (Total Payable)</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: "#be123c", marginTop: 4 }}>
                ৳{Number(stats.totalPayableDue || 0).toLocaleString()}
              </div>
              <div style={{ fontSize: 11, color: "#881337" }}>{stats.payableResellersCount} জন রিসেলার টাকা পাবে</div>
            </div>
            <div style={{ background: "#fffbeb", border: "1.5px solid #fde68a", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#b45309" }}>⏳ অপেক্ষমাণ উইথড্র রিকোয়েস্ট</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: "#d97706", marginTop: 4 }}>
                ৳{Number(stats.pendingAmount || 0).toLocaleString()}
              </div>
              <div style={{ fontSize: 11, color: "#78350f" }}>{stats.pendingCount} টি রিকোয়েস্ট</div>
            </div>
            <div style={{ background: "#f0fdf4", border: "1.5px solid #bbf7d0", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#15803d" }}>✅ সর্বমোট পরিশোধিত</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: "#16a34a", marginTop: 4 }}>
                ৳{Number(stats.totalCompletedAmount || 0).toLocaleString()}
              </div>
              <div style={{ fontSize: 11, color: "#14532d" }}>{stats.totalCompletedCount} টি ইনভয়েস</div>
            </div>
            <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: "#334155" }}>🔍 রিভিউতে থাকা অর্ডার</div>
              <div style={{ fontSize: 24, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>
                {stats.inReviewOrdersCount || 0} টি
              </div>
              <div style={{ fontSize: 11, color: "#475569" }}>মোট ৳{Number(stats.inReviewAmount || 0).toLocaleString()}</div>
            </div>
          </div>

          {/* Search & Toggle Bar */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", background: "#fff", padding: "12px 16px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setDueFilterOnlyPositive(true)}
                style={{
                  padding: "6px 14px",
                  borderRadius: 20,
                  border: "1px solid #cbd5e1",
                  background: dueFilterOnlyPositive ? "#be123c" : "#f8fafc",
                  color: dueFilterOnlyPositive ? "#fff" : "#475569",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                💰 শুধু যাদের টাকা বাকি ({stats.payableResellersCount})
              </button>
              <button
                type="button"
                onClick={() => setDueFilterOnlyPositive(false)}
                style={{
                  padding: "6px 14px",
                  borderRadius: 20,
                  border: "1px solid #cbd5e1",
                  background: !dueFilterOnlyPositive ? "#0f172a" : "#f8fafc",
                  color: !dueFilterOnlyPositive ? "#fff" : "#475569",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                👥 সব সক্রিয় রিসেলার ({resellerAccounts.length})
              </button>
            </div>
            <input
              type="text"
              placeholder="রিসেলার নাম, শপ, ইমেইল বা ফোন খুঁজুন..."
              value={dueSearch}
              onChange={(e) => setDueSearch(e.target.value)}
              style={{ padding: "7px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12.5, minWidth: 260 }}
            />
          </div>

          {/* Serial Table */}
          <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #cbd5e1", overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: "#0f172a" }}>
                📋 সিরিয়াল অনুযায়ী রিসেলার পাওনা তালিকা (ক্লিক করে বিস্তারিত দেখুন)
              </h3>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
                <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                  <tr>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>সিরিয়াল</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>রিসেলার ও শপ</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "center" }}>Unpaid ডেলিভার্ড</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>আসন্ন (কুরিয়ারে)</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>আগে পেয়েছে</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>এখন পাবে (Payable)</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "center" }}>অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#64748b" }}>
                        🔄 লোড হচ্ছে...
                      </td>
                    </tr>
                  ) : filteredResellerAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: 36, textAlign: "center", color: "#64748b" }}>
                        কোনো বকেয়া রিসেলার নেই।
                      </td>
                    </tr>
                  ) : (
                    filteredResellerAccounts.map((acc, idx) => (
                      <tr
                        key={acc.email}
                        onClick={() => loadResellerDetail(acc.email)}
                        style={{ borderBottom: "1px solid #f1f5f9", cursor: "pointer", transition: "background 0.15s" }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "#fff1f2")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}
                      >
                        <td style={{ padding: "12px 14px", fontWeight: 900, color: "#64748b" }}>#{idx + 1}</td>
                        <td style={{ padding: "12px 14px" }}>
                          <div style={{ fontWeight: 900, color: "#0f172a" }}>
                            {acc.resellerStoreName || acc.name || "রিসেলার"}
                          </div>
                          <div style={{ fontSize: 11, color: "#475569" }}>
                            {acc.name ? `${acc.name} • ` : ""}{acc.email}
                          </div>
                          {acc.phone && <div style={{ fontSize: 10.5, color: "#64748b" }}>📞 {acc.phone}</div>}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center", fontWeight: 800 }}>
                          {acc.dueOrdersCount} টি অর্ডার
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: "#d97706", fontWeight: 700 }}>
                          {acc.upcomingAmount > 0 ? `৳${acc.upcomingAmount.toLocaleString()} (${acc.upcomingCount})` : "—"}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", color: "#15803d", fontWeight: 700 }}>
                          ৳{Number(acc.totalPaidAmount || 0).toLocaleString()}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right" }}>
                          <span style={{ fontSize: 16, fontWeight: 900, color: acc.payableAmount > 0 ? "#be123c" : "#64748b" }}>
                            ৳{Number(acc.payableAmount || 0).toLocaleString()}
                          </span>
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: "flex", gap: 6, justifyContent: "center" }}>
                            <button
                              type="button"
                              onClick={() => loadResellerDetail(acc.email)}
                              style={{ background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", padding: "5px 10px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}
                            >
                              👁️ বিস্তারিত
                            </button>
                            {acc.payableAmount > 0 && (
                              <button
                                type="button"
                                onClick={() => handleOpenDirectPay(acc)}
                                style={{ background: "#16a34a", color: "#fff", border: "none", padding: "5px 12px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}
                              >
                                💸 Pay
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PAYMENT IN REVIEW */}
      {!detailEmail && activeTab === "review" && renderStagingOrdersTab(reviewOrders, "In Review")}

      {/* TAB 3: PREPARING FOR INVOICE */}
      {!detailEmail && activeTab === "preparing" && renderStagingOrdersTab(preparingOrders, "Preparing for Invoice")}

      {/* TAB 4: PAYMENT INVOICED & PAYOUT HISTORY */}
      {!detailEmail && activeTab === "invoiced" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
            <div style={{ background: "#fff", border: "1.5px solid #bae6fd", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0369a1" }}>📅 আজকের পেমেন্ট</span>
                <span style={{ background: "#e0f2fe", color: "#0369a1", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 900 }}>{Number(stats?.todayCount || 0)} টি</span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#0284c7", marginTop: 6 }}>৳{Number(stats?.todayAmount || 0).toLocaleString()}</div>
            </div>
            <div style={{ background: "#fff", border: "1.5px solid #ddd6fe", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#6d28d9" }}>📅 এই সপ্তাহে</span>
                <span style={{ background: "#ede9fe", color: "#6d28d9", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 900 }}>{Number(stats?.weekCount || 0)} টি</span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#7c3aed", marginTop: 6 }}>৳{Number(stats?.weekAmount || 0).toLocaleString()}</div>
            </div>
            <div style={{ background: "#fff", border: "1.5px solid #bbf7d0", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#15803d" }}>📅 এই মাসে</span>
                <span style={{ background: "#dcfce7", color: "#15803d", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 900 }}>{Number(stats?.monthCount || 0)} টি</span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#16a34a", marginTop: 6 }}>৳{Number(stats?.monthAmount || 0).toLocaleString()}</div>
            </div>
            <div style={{ background: "#fff", border: "1.5px solid #fde68a", borderRadius: 12, padding: "14px 18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#b45309" }}>⏳ অপেক্ষমাণ রিকোয়েস্ট</span>
                <span style={{ background: "#fef3c7", color: "#b45309", padding: "2px 8px", borderRadius: 12, fontSize: 11, fontWeight: 900 }}>{Number(stats?.pendingCount || 0)} টি</span>
              </div>
              <div style={{ fontSize: 22, fontWeight: 900, color: "#d97706", marginTop: 6 }}>৳{Number(stats?.pendingAmount || 0).toLocaleString()}</div>
            </div>
          </div>

          {/* Control Bar */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12, background: "#fff", padding: "14px 16px", borderRadius: 12, border: "1px solid #e2e8f0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: "#475569" }}>📅 সময়কাল:</span>
              {[
                { id: "all", label: "🔘 সকল সময়" },
                { id: "today", label: "☀️ আজকে" },
                { id: "this_week", label: "🗓️ এই সপ্তাহে" },
                { id: "this_month", label: "📊 এই মাসে" },
              ].map((period) => (
                <button
                  key={period.id}
                  type="button"
                  onClick={() => setPeriodFilter(period.id)}
                  style={{
                    background: periodFilter === period.id ? "#0f172a" : "#f8fafc",
                    color: periodFilter === period.id ? "#fff" : "#475569",
                    border: "1px solid #cbd5e1",
                    padding: "5px 12px",
                    borderRadius: 20,
                    fontSize: 11.5,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  {period.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  { id: "all", label: "🔘 সকল", count: Number(stats?.totalCompletedCount || 0) + Number(stats?.pendingCount || 0) + Number(stats?.cancelledCount || 0), color: "#0f172a" },
                  { id: "completed", label: "✅ পরিশোধিত (Invoiced)", count: Number(stats?.totalCompletedCount || 0), color: "#16a34a" },
                  { id: "pending", label: "⏳ অপেক্ষমাণ", count: Number(stats?.pendingCount || 0), color: "#d97706" },
                  { id: "cancelled", label: "❌ বাতিল", count: Number(stats?.cancelledCount || 0), color: "#64748b" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    style={{
                      background: statusFilter === tab.id ? tab.color : "#f8fafc",
                      color: statusFilter === tab.id ? "#fff" : "#334155",
                      border: "1px solid #cbd5e1",
                      padding: "6px 14px",
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {tab.label} ({tab.count})
                  </button>
                ))}
              </div>

              <form onSubmit={handleSearchSubmit} style={{ display: "flex", gap: 8, flex: "1 1 260px", maxWidth: 400 }}>
                <input
                  type="text"
                  placeholder="ইনভয়েস নং, ইমেইল, নম্বর বা TrxID খুঁজুন..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ flex: 1, padding: "7px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12.5 }}
                />
                <button type="submit" style={{ background: "#0f172a", color: "#fff", border: "none", padding: "7px 14px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
                  সার্চ
                </button>
              </form>
            </div>
          </div>

          <div style={{ background: "#fff", borderRadius: 12, border: "1px solid #cbd5e1", overflow: "hidden" }}>
            <div style={{ padding: "12px 16px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 900, color: "#0f172a" }}>
                  🧾 পরিশোধিত পেমেন্ট ইনভয়েস ও রিকোয়েস্ট হিস্ট্রি (ইনভয়েসে ক্লিক করলে ভেতরের অর্ডার দেখাবে)
                </h3>
              </div>
              <span style={{ fontSize: 12, fontWeight: 800, color: "#475569" }}>মোট: {payouts.length} টি</span>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                  <tr>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>তারিখ ও সময়</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>রিসেলার তথ্য</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>টাকার পরিমাণ</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>অর্ডার ও ইনভয়েস</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>প্রাপক নম্বর ও TrxID</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800 }}>স্ট্যাটাস</th>
                    <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "center" }}>অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#64748b" }}>🔄 লোড হচ্ছে...</td>
                    </tr>
                  ) : payouts.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: 36, textAlign: "center", color: "#64748b" }}>কোনো পে-আউট রেকর্ড পাওয়া যায়নি।</td>
                    </tr>
                  ) : (
                    payouts.map((p) => {
                      const reqAmount = Math.abs(p.amount);
                      const linkedCount = p.ordersCount || p.paidOrderNumbers?.length || 0;
                      return (
                        <tr key={p._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "12px 14px", color: "#64748b", whiteSpace: "nowrap" }}>
                            <div style={{ fontWeight: 800, color: "#0f172a" }}>
                              {new Date(p.paidAt || p.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                            </div>
                            <div style={{ fontSize: 10.5, color: "#94a3b8" }}>
                              {new Date(p.paidAt || p.createdAt).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}
                            </div>
                          </td>

                          <td style={{ padding: "12px 14px" }}>
                            <button
                              type="button"
                              onClick={() => loadResellerDetail(p.resellerEmail)}
                              style={{ background: "none", border: "none", padding: 0, textAlign: "left", cursor: "pointer", fontWeight: 800, color: "#be123c", textDecoration: "underline" }}
                            >
                              {p.resellerStoreName || p.resellerName || "রিসেলার"}
                            </button>
                            <div style={{ fontSize: 11, color: "#475569" }}>{p.resellerEmail}</div>
                            {(p.resellerPhone || p.payoutAccount) && (
                              <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                                <span style={{ fontSize: 10.5, color: "#64748b" }}>{p.resellerPhone || p.payoutAccount}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const resellerLabel = p.resellerStoreName || p.resellerName || "রিসেলার বন্ধু";
                                    const statusLabel = p.status === "completed" ? "সফলভাবে সম্পন্ন হয়েছে ✅" : p.status === "cancelled" ? "বাতিল করা হয়েছে" : "প্রক্রিয়াধীন আছে ⏳";
                                    const msg = `আসসালামু আলাইকুম ${resellerLabel}! 🌸\nLIORA Beauty & Wear থেকে আপনার ৳${Number(reqAmount).toLocaleString()} (${p.payoutMethod || "bKash"}: ${p.payoutAccount || ""}) রিসেলার পে-আউট ${statusLabel}।\nইনভয়েস: ${p.receiptNumber || "—"}\nধন্যবাদ! ✨`;
                                    openWhatsAppBusiness(p.resellerPhone || p.payoutAccount, msg);
                                  }}
                                  style={{ background: "#128c7e", color: "#fff", border: "none", borderRadius: 5, padding: "1px 6px", fontSize: 10, fontWeight: 800, cursor: "pointer" }}
                                >
                                  💬 WA Biz
                                </button>
                              </div>
                            )}
                          </td>

                          <td style={{ padding: "12px 14px", textAlign: "right" }}>
                            <div style={{ fontSize: 16, fontWeight: 900, color: p.status === "completed" ? "#16a34a" : "#be123c" }}>
                              ৳{Number(reqAmount).toLocaleString()}
                            </div>
                          </td>

                          <td style={{ padding: "12px 14px" }}>
                            {p.receiptNumber && (
                              <div style={{ fontWeight: 800, color: "#7c3aed", fontSize: 11.5 }}>{p.receiptNumber}</div>
                            )}
                            {p.status === "completed" && (
                              <button
                                type="button"
                                onClick={() => openInvoiceDetails(p._id)}
                                style={{ marginTop: 3, background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", padding: "3px 9px", borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                              >
                                📦 {linkedCount > 0 ? `${linkedCount}টি অর্ডার দেখুন` : "ইনভয়েস বিস্তারিত"}
                              </button>
                            )}
                          </td>

                          <td style={{ padding: "12px 14px" }}>
                            <div style={{ fontWeight: 800, fontFamily: "monospace", color: "#0f172a" }}>
                              {p.payoutMethod || "bKash"}: {p.payoutAccount}
                            </div>
                            {p.transactionId && (
                              <div style={{ fontSize: 11, fontWeight: 800, color: "#15803d", fontFamily: "monospace" }}>
                                TrxID: {p.transactionId}
                              </div>
                            )}
                          </td>

                          <td style={{ padding: "12px 14px" }}>
                            <span style={{
                              padding: "3px 10px",
                              borderRadius: 20,
                              fontSize: 11,
                              fontWeight: 800,
                              background: p.status === "completed" ? "#dcfce7" : p.status === "pending" ? "#fef3c7" : "#fee2e2",
                              color: p.status === "completed" ? "#15803d" : p.status === "pending" ? "#b45309" : "#b91c1c",
                            }}>
                              {p.status === "completed" ? "✓ Paid" : p.status === "pending" ? "⏳ Pending" : "✕ Cancelled"}
                            </span>
                          </td>

                          <td style={{ padding: "12px 14px", textAlign: "center" }}>
                            <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
                              {p.status === "pending" && (
                                <>
                                  <button type="button" onClick={() => handleOpenPay(p)} style={{ background: "#16a34a", color: "#fff", border: "none", padding: "6px 12px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}>
                                    💸 টাকা পাঠান
                                  </button>
                                  <button type="button" onClick={() => handleOpenReject(p)} style={{ background: "#fee2e2", color: "#b91c1c", border: "1px solid #fca5a5", padding: "6px 10px", borderRadius: 8, fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                                    ✕ বাতিল
                                  </button>
                                </>
                              )}
                              {p.status === "completed" && (
                                <>
                                  <button
                                    type="button"
                                    disabled={downloadingPdfId === String(p._id)}
                                    onClick={() => handleDownloadPayoutPdf(p)}
                                    style={{ background: "#be123c", color: "#fff", border: "none", padding: "5px 11px", borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                                    title="১ ক্লিকে অফিশিয়াল PDF রিসিট ডাউনলোড করুন"
                                  >
                                    {downloadingPdfId === String(p._id) ? "⏳..." : "📥 PDF"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReceiptData(p);
                                      setIsReceiptModalOpen(true);
                                    }}
                                    style={{ background: "#fdf2f8", color: "#be185d", border: "1.5px solid #fbcfe8", padding: "5px 10px", borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                                  >
                                    🧾 রিসিট
                                  </button>
                                  <button type="button" onClick={() => handleDelete(p)} style={{ background: "#f8fafc", color: "#94a3b8", border: "1px solid #e2e8f0", padding: "5px 8px", borderRadius: 8, fontSize: 11, cursor: "pointer" }}>
                                    🗑️
                                  </button>
                                </>
                              )}
                              {p.status === "cancelled" && (
                                <button type="button" onClick={() => handleDelete(p)} style={{ background: "#f8fafc", color: "#94a3b8", border: "1px solid #e2e8f0", padding: "5px 8px", borderRadius: 8, fontSize: 11, cursor: "pointer" }}>
                                  🗑️ Delete
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* MODAL: INVOICE ORDER BREAKDOWN (Pathao Invoice Detail View) */}
      {(invoiceModalData || loadingInvoiceModal) && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, overflowY: "auto" }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 880, borderRadius: 16, padding: 24, boxShadow: "0 25px 60px rgba(0,0,0,0.3)", maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: 12, marginBottom: 16 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "#0f172a" }}>
                  🧾 Payout Invoice Breakdown: {invoiceModalData?.invoice?.receiptNumber || "..."}
                </h3>
                {invoiceModalData?.invoice && (
                  <p style={{ margin: "3px 0 0", fontSize: 12, color: "#64748b" }}>
                    রিসেলার: <b>{invoiceModalData.customer?.resellerStoreName || invoiceModalData.customer?.name || invoiceModalData.invoice.resellerEmail}</b> • তারিখ: <b>{new Date(invoiceModalData.invoice.paidAt || invoiceModalData.invoice.createdAt).toLocaleString()}</b> • TrxID: <b style={{ fontFamily: "monospace", color: "#15803d" }}>{invoiceModalData.invoice.transactionId}</b>
                  </p>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {invoiceModalData?.invoice && (
                  <button
                    type="button"
                    disabled={downloadingPdfId === String(invoiceModalData.invoice._id)}
                    onClick={() =>
                      handleDownloadPayoutPdf(
                        invoiceModalData.invoice,
                        invoiceModalData.orders || [],
                        invoiceModalData.customer
                      )
                    }
                    style={{ background: "#be123c", color: "#fff", border: "none", borderRadius: 8, padding: "7px 14px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    {downloadingPdfId === String(invoiceModalData.invoice._id) ? "⏳ তৈরি হচ্ছে..." : "📥 PDF ইনভয়েস ডাউনলোড"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInvoiceModalData(null)}
                  style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "6px 12px", fontSize: 14, cursor: "pointer", fontWeight: 800 }}
                >
                  ✕
                </button>
              </div>
            </div>

            {loadingInvoiceModal ? (
              <div style={{ padding: 40, textAlign: "center" }}>🔄 ইনভয়েস অর্ডারগুলো লোড হচ্ছে...</div>
            ) : (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 16 }}>
                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 16px" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b" }}>Order Count</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: "#0f172a" }}>{invoiceModalData.orders?.length || 0}</div>
                  </div>
                  <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "12px 16px" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#15803d" }}>Total Paid</div>
                    <div style={{ fontSize: 22, fontWeight: 900, color: "#16a34a" }}>
                      ৳{Number(Math.abs(invoiceModalData.invoice?.amount || 0)).toLocaleString()}
                    </div>
                  </div>
                  <div style={{ background: "#fdf2f8", border: "1px solid #fbcfe8", borderRadius: 10, padding: "12px 16px" }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#9d174d" }}>Paid To</div>
                    <div style={{ fontSize: 14, fontWeight: 900, color: "#be185d", fontFamily: "monospace", marginTop: 4 }}>
                      {invoiceModalData.invoice?.payoutMethod}: {invoiceModalData.invoice?.payoutAccount}
                    </div>
                  </div>
                </div>

                <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                    <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                      <tr>
                        <th style={{ padding: "9px 12px", fontWeight: 800 }}>Order Date</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800 }}>Consignment ID</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800 }}>Order ID</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800 }}>Recipient</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800, textAlign: "right" }}>COD</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800, textAlign: "right" }}>কেনা রেট</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800, textAlign: "right" }}>ডেলিভারি / Pathao</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800, textAlign: "right" }}>বাড়তি কাটা (-)</th>
                        <th style={{ padding: "9px 12px", fontWeight: 800, textAlign: "right" }}>Payable (Net)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(!invoiceModalData.orders || invoiceModalData.orders.length === 0) ? (
                        <tr>
                          <td colSpan={9} style={{ padding: 24, textAlign: "center", color: "#64748b" }}>
                            এই পেমেন্টের সাথে সরাসরি কোনো অর্ডার লিংক করা ছিল না (পুরনো ডাইরেক্ট পেমেন্ট)।
                          </td>
                        </tr>
                      ) : (
                        invoiceModalData.orders.map((ord) => {
                          const hasPathao = (ord.pathaoTotalCharge || 0) > 0;
                          const extraCut = Number(ord.extraCourierFee || 0);
                          return (
                            <tr key={ord._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                              <td style={{ padding: "9px 12px" }}>{new Date(ord.createdAt).toLocaleDateString("en-GB")}</td>
                              <td style={{ padding: "9px 12px", fontFamily: "monospace" }}>{ord.consignmentId || "—"}</td>
                              <td style={{ padding: "9px 12px", fontWeight: 800, color: "#0284c7" }}>{ord.orderNumber}</td>
                              <td style={{ padding: "9px 12px" }}>{ord.customerName}</td>
                              <td style={{ padding: "9px 12px", textAlign: "right" }}>৳{ord.customerCodAmount}</td>
                              <td style={{ padding: "9px 12px", textAlign: "right" }}>৳{ord.baseCost}</td>
                              <td style={{ padding: "9px 12px", textAlign: "right" }}>
                                <div>বেস: ৳{ord.deliveryFee}</div>
                                {hasPathao && (
                                  <div style={{ fontSize: 10, color: "#64748b" }}>
                                    Pathao: ৳{ord.pathaoDeliveryFee}+৳{ord.pathaoCodFee} COD
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: "9px 12px", textAlign: "right", fontWeight: 800, color: extraCut > 0 ? "#dc2626" : "#64748b" }}>
                                {extraCut > 0 ? `-৳${extraCut}` : "৳0"}
                              </td>
                              <td style={{ padding: "9px 12px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>
                                <div>৳{ord.resellerProfit}</div>
                                {extraCut > 0 && (
                                  <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>
                                    মূল: ৳{ord.grossProfit || (ord.resellerProfit + extraCut)}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                {invoiceModalData.orders?.some((o) => (o.extraCourierFee || 0) > 0) && (
                  <div style={{ marginTop: 10, padding: "10px 14px", background: "#fff1f2", border: "1px solid #fecdd3", borderRadius: 8, fontSize: 12, color: "#9f1239", fontWeight: 700 }}>
                    💡 এই ইনভয়েসে ওজন বা Pathao 1% COD চার্জের কারণে বেস ডেলিভারি (৳৭০/৳১৩০) থেকে বাড়তি কুরিয়ার খরচ মোট{" "}
                    <strong>
                      -৳{invoiceModalData.orders.reduce((s, o) => s + Number(o.extraCourierFee || 0), 0).toLocaleString()}
                    </strong>{" "}
                    বাদ দিয়ে নিট পেমেন্ট হিসাব করা হয়েছে।
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL: PATHAO-STYLE ORDER FEE BREAKDOWN */}
      {orderFeeViewModal && (() => {
        const ord = orderFeeViewModal;
        const pDel = Number(ord.pathaoDeliveryFee || ord.deliveryFee || 0);
        const pCod = Number(ord.pathaoCodFee || 0);
        const pTotal = Number(ord.pathaoTotalCharge || (pDel + pCod));
        const extraCut = Number(ord.extraCourierFee || 0);
        const gross = Number(ord.grossProfit || (Number(ord.resellerProfit || 0) + extraCut));
        return (
          <div
            onClick={() => setOrderFeeViewModal(null)}
            style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.65)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, overflowY: "auto" }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ background: "#fff", width: "100%", maxWidth: 540, borderRadius: 16, padding: 22, boxShadow: "0 25px 60px rgba(0,0,0,0.3)", maxHeight: "90vh", overflowY: "auto" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e2e8f0", paddingBottom: 12, marginBottom: 14 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 900, color: "#0f172a" }}>
                    📦 Order #{ord.orderNumber} — Fee & Profit Breakdown
                  </h3>
                  <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 3 }}>
                    Consignment: <b style={{ fontFamily: "monospace" }}>{ord.consignmentId || "—"}</b> • Weight: <b>{ord.chargedWeightKg || 0.5} kg</b> • কাস্টমার: <b>{ord.customerName}</b>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOrderFeeViewModal(null)}
                  style={{ background: "#f1f5f9", border: "none", borderRadius: 8, width: 30, height: 30, cursor: "pointer", fontWeight: 800 }}
                >
                  ✕
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#475569" }}>কাস্টমার COD কালেকশন</span>
                  <strong>৳{Number(ord.customerCodAmount || 0).toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#475569" }}>(-) রিসেলার কেনা রেট (Base Cost)</span>
                  <strong>-৳{Number(ord.baseCost || 0).toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ color: "#475569" }}>(-) বেস ডেলিভারি ({ord.district || "Standard"})</span>
                  <strong>-৳{Number(ord.deliveryFee || 0).toLocaleString()}</strong>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6, borderTop: "1px dashed #e2e8f0" }}>
                  <span style={{ fontWeight: 700 }}>প্রাথমিক লাভ (Gross Profit)</span>
                  <strong>৳{gross.toLocaleString()}</strong>
                </div>

                <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#be123c", marginBottom: 5 }}>
                    🐆 Pathao চার্জ বিস্তারিত:
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span>Pathao ডেলিভারি ফি ({ord.chargedWeightKg || 0.5} kg)</span>
                    <span>৳{pDel}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginTop: 3 }}>
                    <span>Pathao 1% COD ফি</span>
                    <span>৳{pCod}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800, borderTop: "1px solid #e2e8f0", paddingTop: 4, marginTop: 4 }}>
                    <span>মোট Pathao চার্জ</span>
                    <span>৳{pTotal}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800, marginTop: 4, color: extraCut > 0 ? "#dc2626" : "#16a34a" }}>
                    <span>বাড়তি কাটা (বেস ৳{ord.deliveryFee || 0} এর উপরে)</span>
                    <span>{extraCut > 0 ? `-৳${extraCut}` : "৳0"}</span>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 14px" }}>
                  <span style={{ fontWeight: 900, color: "#15803d" }}>নিট Payable প্রফিট</span>
                  <span style={{ fontWeight: 900, color: "#16a34a", fontSize: 19 }}>৳{Number(ord.resellerProfit || 0).toLocaleString()}</span>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                  <button
                    type="button"
                    onClick={() => {
                      const target = ord;
                      setOrderFeeViewModal(null);
                      openFeeEditModal(target);
                    }}
                    style={{ background: "#be123c", color: "#fff", border: "none", borderRadius: 8, padding: "8px 14px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    ✏️ চার্জ ও ওজন এডিট করুন
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: PATHAO FEE / WEIGHT ADJUSTMENT */}
      {feeEditOrder && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 440, borderRadius: 16, padding: 22, boxShadow: "0 25px 50px rgba(0,0,0,0.25)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#0f172a" }}>🐆 Pathao চার্জ ও ওজন এডিট</h3>
                <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#64748b" }}>
                  অর্ডার #{feeEditOrder.orderNumber} • COD: ৳{feeEditOrder.customerCodAmount} • বেস: ৳{feeEditOrder.deliveryFee}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeeEditOrder(null)}
                style={{ background: "#f1f5f9", border: "none", borderRadius: 8, padding: "5px 10px", cursor: "pointer", fontWeight: 800 }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveFeeEdit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>ওজন (Weight kg)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={feeEditForm.chargedWeightKg}
                  onChange={(e) => setFeeEditForm((p) => ({ ...p, chargedWeightKg: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>Pathao ডেলিভারি চার্জ (৳)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={feeEditForm.pathaoDeliveryFee}
                  onChange={(e) => setFeeEditForm((p) => ({ ...p, pathaoDeliveryFee: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                  required
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>Pathao 1% COD ফি (৳)</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={feeEditForm.pathaoCodFee}
                  onChange={(e) => setFeeEditForm((p) => ({ ...p, pathaoCodFee: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                  required
                />
              </div>
              <div style={{ background: "#f8fafc", padding: "10px 12px", borderRadius: 8, fontSize: 12, color: "#334155" }}>
                {(() => {
                  const totalP = Math.round(Number(feeEditForm.pathaoDeliveryFee || 0) + Number(feeEditForm.pathaoCodFee || 0));
                  const baseD = Number(feeEditOrder.deliveryFee || 0);
                  const extra = totalP > baseD ? totalP - baseD : 0;
                  return (
                    <div>
                      Pathao মোট: <strong>৳{totalP}</strong> | বেস: <strong>৳{baseD}</strong> →{" "}
                      <strong style={{ color: extra > 0 ? "#dc2626" : "#16a34a" }}>
                        {extra > 0 ? `বাড়তি কাটা: -৳${extra}` : "৳0 (কোনো বাড়তি কাটবে না)"}
                      </strong>
                    </div>
                  );
                })()}
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 4 }}>
                <button type="button" onClick={() => setFeeEditOrder(null)} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid #cbd5e1", background: "#fff", cursor: "pointer", fontWeight: 700 }}>
                  বাতিল
                </button>
                <button type="submit" disabled={savingFeeEdit} style={{ padding: "8px 18px", borderRadius: 8, border: "none", background: "#be123c", color: "#fff", fontWeight: 900, cursor: "pointer" }}>
                  {savingFeeEdit ? "সেভ হচ্ছে..." : "💾 সেভ ও সিঙ্ক করুন"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 0: DIRECT / INVOICE PAYOUT */}
      {isDirectPayModalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 520, borderRadius: 16, padding: 24, boxShadow: "0 25px 50px rgba(0,0,0,0.25)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#be123c" }}>
                  💸 পে-আউট ও ইনভয়েস তৈরি করুন
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#64748b" }}>
                  {directPayForm.orderIds?.length > 0
                    ? `সিলেক্টেড ${directPayForm.orderIds.length}টি অর্ডার এই পেমেন্টের সাথে Paid হিসেবে লক হয়ে যাবে`
                    : "রিসেলারের ব্যালেন্স থেকে বিকাশ/নগদে টাকা পাঠিয়ে TrxID এন্ট্রি দিন"}
                </p>
              </div>
              <button type="button" onClick={() => setIsDirectPayModalOpen(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#64748b" }}>
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmitDirectPay}>
              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>রিসেলার নির্বাচন করুন *</label>
                <select
                  required
                  value={directPayForm.resellerEmail}
                  onChange={(e) => handleSelectResellerInModal(e.target.value)}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #cbd5e1", fontSize: 13, background: "#fff" }}
                >
                  <option value="">-- রিসেলার সিলেক্ট করুন --</option>
                  {resellerAccounts.map((r) => (
                    <option key={r.email} value={r.email}>
                      {r.resellerStoreName || r.name || r.email} (পাবে: ৳{r.payableAmount}) - {r.email}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>টাকার পরিমাণ (Tk) *</label>
                <input
                  type="number"
                  required
                  min="1"
                  value={directPayForm.amount}
                  onChange={(e) => setDirectPayForm({ ...directPayForm, amount: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, fontWeight: 900, color: "#be123c", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 10, marginBottom: 12 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>মেথড</label>
                  <select
                    value={directPayForm.payoutMethod}
                    onChange={(e) => setDirectPayForm({ ...directPayForm, payoutMethod: e.target.value })}
                    style={{ width: "100%", padding: "9px 8px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                  >
                    <option value="bKash">bKash</option>
                    <option value="Nagad">Nagad</option>
                    <option value="Rocket">Rocket</option>
                    <option value="Bank">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>প্রাপক বিকাশ/নগদ নম্বর *</label>
                  <input
                    type="text"
                    required
                    placeholder="01XXXXXXXXX"
                    value={directPayForm.payoutAccount}
                    onChange={(e) => setDirectPayForm({ ...directPayForm, payoutAccount: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, fontFamily: "monospace", fontWeight: 700, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>আপনার প্রেরক নম্বর</label>
                <input
                  type="text"
                  placeholder="018XXXXXXXX"
                  value={directPayForm.adminSenderAccount}
                  onChange={(e) => setDirectPayForm({ ...directPayForm, adminSenderAccount: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>Transaction ID (TrxID) *</label>
                <input
                  type="text"
                  required
                  placeholder="যেমন: BL89K29AL9"
                  value={directPayForm.transactionId}
                  onChange={(e) => setDirectPayForm({ ...directPayForm, transactionId: e.target.value })}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "2px solid #0f172a", fontSize: 14, fontWeight: 900, fontFamily: "monospace", boxSizing: "border-box" }}
                />
              </div>

              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", borderTop: "1px solid #f1f5f9", paddingTop: 14 }}>
                <button type="button" onClick={() => setIsDirectPayModalOpen(false)} style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "8px 16px", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}>
                  ক্যানসেল
                </button>
                <button type="submit" disabled={processing} style={{ background: "#16a34a", color: "#fff", border: "none", padding: "9px 20px", borderRadius: 8, fontSize: 13, fontWeight: 900, cursor: "pointer" }}>
                  {processing ? "প্রসেসিং..." : "✓ পেমেন্ট কনফার্ম ও ইনভয়েস তৈরি"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 1: Mark Pending Request as Paid */}
      {isPayModalOpen && selectedPayout && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 500, borderRadius: 16, padding: 24, boxShadow: "0 25px 50px rgba(0,0,0,0.25)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#0f172a" }}>💸 পে-আউট কনফার্মেশন</h3>
              <button type="button" onClick={() => setIsPayModalOpen(false)} style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#64748b" }}>✕</button>
            </div>
            <div style={{ background: "#fdf2f8", border: "1.5px solid #fbcfe8", borderRadius: 12, padding: 14, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 800, color: "#9d174d" }}>{selectedPayout?.payoutMethod || "bKash"}</span>
                <span style={{ fontSize: 16, fontWeight: 900, color: "#be123c" }}>৳{Number(Math.abs(selectedPayout?.amount || 0)).toLocaleString()}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#fff", padding: "8px 12px", borderRadius: 8, border: "1px solid #f9a8d4" }}>
                <div style={{ fontSize: 15, fontWeight: 900, fontFamily: "monospace" }}>{selectedPayout?.payoutAccount || "—"}</div>
                <button type="button" onClick={() => copyToClipboard(selectedPayout.payoutAccount, "modal_acc")} style={{ background: "#ec4899", color: "#fff", border: "none", padding: "5px 10px", borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: "pointer" }}>
                  {copiedId === "modal_acc" ? "✓ Copied" : "📋 Copy"}
                </button>
              </div>
            </div>
            <form onSubmit={handleSubmitPay}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, marginBottom: 4 }}>আপনার প্রেরক নম্বর</label>
                <input type="text" placeholder="018XXXXXXXX" value={payForm.adminSenderAccount} onChange={(e) => setPayForm({ ...payForm, adminSenderAccount: e.target.value })} style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", boxSizing: "border-box" }} />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, marginBottom: 4 }}>Transaction ID (TrxID) *</label>
                <input type="text" required placeholder="BL89K29AL9" value={payForm.transactionId} onChange={(e) => setPayForm({ ...payForm, transactionId: e.target.value })} style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1.5px solid #0f172a", fontWeight: 800, fontFamily: "monospace", boxSizing: "border-box" }} />
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button type="button" onClick={() => setIsPayModalOpen(false)} style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "8px 16px", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}>ক্যানসেল</button>
                <button type="submit" disabled={processing} style={{ background: "#16a34a", color: "#fff", border: "none", padding: "9px 20px", borderRadius: 8, fontSize: 13, fontWeight: 900, cursor: "pointer" }}>
                  {processing ? "প্রসেসিং..." : "✓ পেমেন্ট কনফার্ম করুন"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Reject & Refund */}
      {isRejectModalOpen && selectedPayout && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14 }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 460, borderRadius: 16, padding: 22 }}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 900, color: "#b91c1c" }}>❌ রিকোয়েস্ট বাতিল ও রিফান্ড</h3>
            <p style={{ margin: "0 0 14px", fontSize: 12, color: "#64748b" }}>বাতিল করলে <b>৳{Math.abs(selectedPayout.amount)}</b> টাকা ওয়ালেটে ফেরত যাবে।</p>
            <form onSubmit={handleSubmitReject}>
              <textarea required rows={3} placeholder="বাতিলের কারণ..." value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", boxSizing: "border-box", marginBottom: 14 }} />
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button type="button" onClick={() => setIsRejectModalOpen(false)} style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "8px 16px", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}>ফিরে যান</button>
                <button type="submit" disabled={processing} style={{ background: "#dc2626", color: "#fff", border: "none", padding: "8px 18px", borderRadius: 8, fontWeight: 800, cursor: "pointer" }}>নিশ্চিত বাতিল ও রিফান্ড</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Printable Receipt Voucher */}
      {isReceiptModalOpen && receiptData && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, overflowY: "auto" }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 580, borderRadius: 16, padding: 26, boxShadow: "0 25px 60px rgba(0,0,0,0.3)" }}>
            <div className="no-print" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, borderBottom: "1px solid #f1f5f9", paddingBottom: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: "#16a34a" }}>✓ Official Payout Invoice Receipt</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  disabled={downloadingPdfId === String(receiptData._id || receiptData.receiptNumber || "pdf")}
                  onClick={() => handleDownloadPayoutPdf(receiptData)}
                  style={{ background: "#be123c", color: "#fff", border: "none", padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                >
                  {downloadingPdfId === String(receiptData._id || receiptData.receiptNumber || "pdf") ? "⏳ তৈরি হচ্ছে..." : "📥 Download PDF Receipt"}
                </button>
                <button type="button" onClick={() => window.print()} style={{ background: "#0f172a", color: "#fff", border: "none", padding: "6px 14px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}>🖨️ Print</button>
                <button type="button" onClick={() => setIsReceiptModalOpen(false)} style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}>✕</button>
              </div>
            </div>

            <div ref={receiptRef} style={{ border: "2px solid #fecdd3", borderRadius: 14, padding: 22, background: "linear-gradient(180deg, #fff5f5 0%, #ffffff 100%)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "2px dashed #f43f5e", paddingBottom: 14, marginBottom: 16 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 900, color: "#be123c" }}>LIORA BEAUTY & WEAR</h2>
                  <div style={{ fontSize: 11, color: "#475569" }}>Official Reseller Payout Invoice & Receipt</div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ background: "#f43f5e", color: "#fff", padding: "3px 10px", borderRadius: 6, fontSize: 11, fontWeight: 900 }}>PAID INVOICE</div>
                  <div style={{ fontSize: 12, fontWeight: 800, marginTop: 4 }}>{receiptData.receiptNumber || "INV-PAID"}</div>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 16, fontSize: 12 }}>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: "#94a3b8" }}>প্রাপক রিসেলার:</div>
                  <div style={{ fontWeight: 800, fontSize: 13 }}>{receiptData.resellerStoreName || receiptData.resellerName || "রিসেলার"}</div>
                  <div style={{ color: "#475569", fontSize: 11 }}>{receiptData.resellerEmail}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: "#94a3b8" }}>পেমেন্ট বিবরণ:</div>
                  <div style={{ fontSize: 11 }}>তারিখ: <b>{new Date(receiptData?.paidAt || receiptData?.createdAt || Date.now()).toLocaleString()}</b></div>
                  <div style={{ fontSize: 11 }}>নম্বর: <b>{receiptData?.payoutMethod || "bKash"} • {receiptData?.payoutAccount || "—"}</b></div>
                </div>
              </div>
              <div style={{ background: "#fff", border: "1.5px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 800 }}>পরিশোধকৃত টাকা:</span>
                  <span style={{ fontSize: 20, fontWeight: 900, color: "#16a34a" }}>৳{Number(Math.abs(receiptData?.amount || 0)).toLocaleString()}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                  <span style={{ color: "#64748b" }}>TrxID:</span>
                  <span style={{ fontWeight: 900, fontFamily: "monospace" }}>{receiptData.transactionId || "—"}</span>
                </div>
                {Array.isArray(receiptData.paidOrderNumbers) && receiptData.paidOrderNumbers.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #e2e8f0", fontSize: 11, color: "#334155" }}>
                    <b>অর্ডারসমূহ ({receiptData.paidOrderNumbers.length}):</b> {receiptData.paidOrderNumbers.join(", ")}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
