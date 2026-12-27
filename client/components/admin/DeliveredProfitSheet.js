"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { downloadInvoicePdf } from "@/lib/invoicePdf";

const PAYMENT_METHODS = [
  "Pathao Settlement",
  "bKash",
  "Nagad",
  "Bank Transfer",
  "Cash / Hand",
];

function formatMoney(n) {
  return `৳${Math.round(Number(n) || 0).toLocaleString("en-US")}`;
}

function formatDate(d) {
  if (!d) return "-";
  try {
    return new Date(d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "-";
  }
}

export default function DeliveredProfitSheet() {
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({ deliveryInside: 70, deliveryOutside: 130 });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  // Filters & View Mode
  const [viewMode, setViewMode] = useState("ledger"); // 'ledger' (never clips) | 'sheet' (compact table)
  const [settlementFilter, setSettlementFilter] = useState("all"); // all | unreceived | received
  const [datePreset, setDatePreset] = useState("all"); // all | today | 7d | 30d | custom
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortDir, setSortDir] = useState("desc"); // desc = newest serial first, asc = oldest serial first

  // Multi-select checkboxes for combined profit & bulk payment settlement
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkMethod, setBulkMethod] = useState("Pathao Settlement");
  const [bulkNote, setBulkNote] = useState("");

  // Inline / Modal Editor state
  const [editingOrder, setEditingOrder] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");

  const handleCopyText = async (text, key) => {
    const val = String(text || "").trim();
    if (!val) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
      } else {
        const ta = document.createElement("textarea");
        ta.value = val;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? "" : prev));
      }, 1500);
    } catch {
      setNotice({ type: "error", text: "❌ কপি করা যায়নি, ম্যানুয়ালি কপি করুন।" });
    }
  };

  const selectAllReceived = () => {
    const recIds = filteredOrders.filter((o) => o.paymentReceived).map((o) => o._id);
    setSelectedIds(recIds);
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/admin/delivered-profit`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "ডাটা লোড করা যায়নি");
      setOrders(Array.isArray(data.orders) ? data.orders : []);
      if (data.settings) setSettings(data.settings);
    } catch (err) {
      setNotice({ type: "error", text: `❌ ${err.message}` });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ESC closes edit modal
  useEffect(() => {
    if (!editingOrder) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setEditingOrder(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editingOrder]);

  // Date + search + settlement filtering
  const filteredOrders = useMemo(() => {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();

    const list = orders.filter((ord) => {
      if (settlementFilter === "received" && !ord.paymentReceived) return false;
      if (settlementFilter === "unreceived" && ord.paymentReceived) return false;

      if (datePreset !== "all") {
        const ordTime = new Date(ord.createdAt).getTime();
        if (datePreset === "today") {
          const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
          if (ordTime < start) return false;
        } else if (datePreset === "7d") {
          if (ordTime < Date.now() - 7 * 86400000) return false;
        } else if (datePreset === "30d") {
          if (ordTime < Date.now() - 30 * 86400000) return false;
        } else if (datePreset === "custom") {
          if (fromDate && ordTime < new Date(fromDate).getTime()) return false;
          if (toDate && ordTime > new Date(`${toDate}T23:59:59.999`).getTime()) return false;
        }
      }

      if (q) {
        const hay = [
          ord.orderNumber,
          ord.serial ? `#${ord.serial}` : "",
          ord.customerName,
          ord.phone,
          ord.consignmentId,
          ...(ord.items || []).map((i) => i.productName),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    if (sortDir === "asc") {
      return [...list].reverse();
    }
    return list;
  }, [orders, settlementFilter, datePreset, fromDate, toDate, searchQuery, sortDir]);

  // Overall KPI metrics (across filtered orders)
  const kpi = useMemo(() => {
    let totalSell = 0;
    let totalCost = 0;
    let totalDiscount = 0;
    let totalDelDeduction = 0;
    let totalResellerCut = 0;
    let totalNetRevenue = 0;
    let totalProfit = 0;

    let receivedCount = 0;
    let receivedAmount = 0;
    let receivedProfit = 0;

    let unreceivedCount = 0;
    let unreceivedAmount = 0;
    let unreceivedProfit = 0;

    for (const o of filteredOrders) {
      totalSell += o.grossCollection ?? o.itemsSellTotal;
      totalCost += o.itemsCostTotal;
      totalDiscount += o.discount;
      totalDelDeduction += o.deliveryCostDeduction;
      totalResellerCut += o.resellerProfit || 0;
      totalNetRevenue += o.netRevenue;
      totalProfit += o.netProfit;

      if (o.paymentReceived) {
        receivedCount += 1;
        receivedAmount += o.netRevenue;
        receivedProfit += o.netProfit;
      } else {
        unreceivedCount += 1;
        unreceivedAmount += o.netRevenue;
        unreceivedProfit += o.netProfit;
      }
    }

    return {
      count: filteredOrders.length,
      totalSell,
      totalCost,
      totalDiscount,
      totalDelDeduction,
      totalResellerCut,
      totalNetRevenue,
      totalProfit,
      receivedCount,
      receivedAmount,
      receivedProfit,
      unreceivedCount,
      unreceivedAmount,
      unreceivedProfit,
    };
  }, [filteredOrders]);

  // Selected orders combined profit summary
  const selectedOrders = useMemo(() => {
    const idSet = new Set(selectedIds);
    return orders.filter((o) => idSet.has(o._id));
  }, [orders, selectedIds]);

  const selectedSummary = useMemo(() => {
    return selectedOrders.reduce(
      (acc, o) => {
        acc.count += 1;
        acc.sell += o.grossCollection ?? o.itemsSellTotal;
        acc.cost += o.itemsCostTotal;
        acc.discount += o.discount;
        acc.delDeduction += o.deliveryCostDeduction;
        acc.resellerCut += o.resellerProfit || 0;
        acc.netRevenue += o.netRevenue;
        acc.profit += o.netProfit;
        return acc;
      },
      { count: 0, sell: 0, cost: 0, discount: 0, delDeduction: 0, resellerCut: 0, netRevenue: 0, profit: 0 }
    );
  }, [selectedOrders]);

  const allVisibleSelected =
    filteredOrders.length > 0 && filteredOrders.every((o) => selectedIds.includes(o._id));

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredOrders.map((o) => o._id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...filteredOrders.map((o) => o._id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const selectAllUnreceived = () => {
    const dueIds = filteredOrders.filter((o) => !o.paymentReceived).map((o) => o._id);
    setSelectedIds(dueIds);
  };

  const handleToggleSinglePayment = async (order, nextReceived) => {
    try {
      setSaving(true);
      setNotice(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/delivered-profit`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          action: "toggle_payment",
          orderIds: [order._id],
          paymentReceived: nextReceived,
          paymentReceivedMethod: nextReceived ? bulkMethod || "Pathao Settlement" : "",
          paymentReceivedNote: nextReceived ? bulkNote : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "আপডেট ব্যর্থ হয়েছে");

      setOrders((prev) =>
        prev.map((o) =>
          o._id === order._id
            ? {
                ...o,
                paymentReceived: nextReceived,
                paymentReceivedAt: data.paymentReceivedAt || null,
                paymentReceivedMethod: data.paymentReceivedMethod || "",
                paymentReceivedNote: data.paymentReceivedNote || "",
              }
            : o
        )
      );
      setNotice({
        type: "success",
        text: nextReceived
          ? `✅ #${order.orderNumber} এর টাকা রিসিভড Done মার্ক হয়েছে!`
          : `⏳ #${order.orderNumber} আবার বকেয়া (Unreceived) করা হয়েছে।`,
      });
    } catch (err) {
      setNotice({ type: "error", text: `❌ ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  const handleBulkPayment = async (nextReceived) => {
    if (selectedIds.length === 0) return;
    try {
      setSaving(true);
      setNotice(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/delivered-profit`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          action: "bulk_payment",
          orderIds: selectedIds,
          paymentReceived: nextReceived,
          paymentReceivedMethod: nextReceived ? bulkMethod || "Pathao Settlement" : "",
          paymentReceivedNote: nextReceived ? bulkNote : "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "বাল্ক আপডেট ব্যর্থ হয়েছে");

      const idSet = new Set(selectedIds);
      setOrders((prev) =>
        prev.map((o) =>
          idSet.has(o._id)
            ? {
                ...o,
                paymentReceived: nextReceived,
                paymentReceivedAt: data.paymentReceivedAt || null,
                paymentReceivedMethod: data.paymentReceivedMethod || "",
                paymentReceivedNote: data.paymentReceivedNote || "",
              }
            : o
        )
      );
      setNotice({
        type: "success",
        text: nextReceived
          ? `✅ সিলেক্ট করা ${selectedIds.length}টি অর্ডার টাকা রিসিভড Done করা হয়েছে!`
          : `⏳ সিলেক্ট করা ${selectedIds.length}টি অর্ডার বকেয়া করা হয়েছে।`,
      });
      setSelectedIds([]);
    } catch (err) {
      setNotice({ type: "error", text: `❌ ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (order) => {
    setEditingOrder({
      _id: order._id,
      orderNumber: order.orderNumber,
      serial: order.serial,
      customerName: order.customerName,
      createdAt: order.createdAt,
      isReseller: Boolean(order.isReseller),
      resellerName: order.resellerName || "",
      customerCodAmount: order.customerCodAmount || 0,
      resellerProfit: order.resellerProfit || 0,
      items: (order.items || []).map((it) => ({ ...it })),
      discount: order.discount,
      deliveryCharge: order.deliveryCharge,
      deliveryCostDeduction: order.deliveryCostDeduction,
      profitNote: order.profitNote || "",
      paymentReceived: order.paymentReceived,
      paymentReceivedMethod: order.paymentReceivedMethod || "Pathao Settlement",
      paymentReceivedNote: order.paymentReceivedNote || "",
    });
  };

  const updateEditingItem = (idx, field, value) => {
    setEditingOrder((prev) => {
      if (!prev) return prev;
      const nextItems = prev.items.map((it, i) =>
        i === idx ? { ...it, [field]: value === "" ? "" : Number(value) } : it
      );
      return { ...prev, items: nextItems };
    });
  };

  const handleSaveEditModal = async () => {
    if (!editingOrder) return;
    try {
      setSaving(true);
      setNotice(null);
      const res = await fetch(`${API_BASE_URL}/api/admin/delivered-profit`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          action: "update_pricing",
          orderId: editingOrder._id,
          items: editingOrder.items.map((it) => ({
            productId: it.productId,
            productName: it.productName,
            quantity: Math.max(1, Number(it.quantity) || 1),
            buyPrice: Math.max(0, Number(it.buyPrice) || 0),
            sellPrice: Math.max(0, Number(it.sellPrice) || 0),
          })),
          discount: Math.max(0, Number(editingOrder.discount) || 0),
          deliveryCharge: Math.max(0, Number(editingOrder.deliveryCharge) || 0),
          deliveryCostDeduction:
            editingOrder.deliveryCostDeduction === "" || editingOrder.deliveryCostDeduction === null
              ? null
              : Math.max(0, Number(editingOrder.deliveryCostDeduction) || 0),
          customerCodAmount: editingOrder.isReseller
            ? Math.max(0, Number(editingOrder.customerCodAmount) || 0)
            : undefined,
          resellerProfit: editingOrder.isReseller
            ? Math.max(0, Number(editingOrder.resellerProfit) || 0)
            : undefined,
          profitNote: editingOrder.profitNote || "",
          paymentReceived: Boolean(editingOrder.paymentReceived),
          paymentReceivedMethod: editingOrder.paymentReceivedMethod || "",
          paymentReceivedNote: editingOrder.paymentReceivedNote || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "সেভ ব্যর্থ হয়েছে");

      setEditingOrder(null);
      await loadData();
      setNotice({
        type: "success",
        text: `✅ #${editingOrder.orderNumber} এর কেনা-বিক্রি ও লাভ আপডেট হয়েছে!`,
      });
    } catch (err) {
      setNotice({ type: "error", text: `❌ ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    const targetList = selectedOrders.length > 0 ? selectedOrders : filteredOrders;
    if (targetList.length === 0) return;

    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    const headers = [
      "Serial",
      "Order ID",
      "Date",
      "Type",
      "Customer",
      "Phone",
      "Products Breakdown",
      "Gross COD / Sell (Tk)",
      "Reseller Cut (-Tk)",
      "Delivery Minus (-Tk)",
      "Discount (-Tk)",
      "LIORA Net Revenue (Tk)",
      "Order Costing (Tk)",
      "Order Net Profit (Tk)",
      "Payment Received?",
      "Payment Method",
      "Note",
    ];

    const rows = targetList.map((o, idx) => {
      const breakdown = (o.items || [])
        .map(
          (it, i) =>
            `${i + 1}) ${it.productName} x${it.quantity} [Buy:${it.buyPrice}, Sell:${it.sellPrice}, Profit:${it.lineProfit}]`
        )
        .join(" | ");
      return [
        idx + 1,
        o.orderNumber,
        formatDate(o.createdAt),
        o.isReseller ? `Reseller (${o.resellerName})` : o.orderType,
        o.customerName,
        o.phone,
        breakdown,
        o.grossCollection ?? o.itemsSellTotal,
        o.resellerProfit || 0,
        o.deliveryCostDeduction,
        o.discount,
        o.netRevenue,
        o.itemsCostTotal,
        o.netProfit,
        o.paymentReceived ? "DONE" : "PENDING",
        o.paymentReceivedMethod || "",
        o.profitNote || o.paymentReceivedNote || "",
      ]
        .map(escapeCsv)
        .join(",");
    });

    const summaryProfit = targetList.reduce((s, o) => s + o.netProfit, 0);
    const totalRow = [
      "",
      "TOTAL",
      "",
      "",
      `${targetList.length} Orders`,
      "",
      "",
      targetList.reduce((s, o) => s + (o.grossCollection ?? o.itemsSellTotal), 0),
      targetList.reduce((s, o) => s + (o.resellerProfit || 0), 0),
      targetList.reduce((s, o) => s + o.deliveryCostDeduction, 0),
      targetList.reduce((s, o) => s + o.discount, 0),
      targetList.reduce((s, o) => s + o.netRevenue, 0),
      targetList.reduce((s, o) => s + o.itemsCostTotal, 0),
      summaryProfit,
      "",
      "",
      "",
    ]
      .map(escapeCsv)
      .join(",");

    const csv = "\uFEFF" + [headers.map(escapeCsv).join(","), ...rows, totalRow].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `LIORA-Delivered-Profit-Sheet-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const editPreview = useMemo(() => {
    if (!editingOrder) return null;
    const cost = (editingOrder.items || []).reduce(
      (s, it) => s + Math.max(0, Number(it.buyPrice) || 0) * Math.max(1, Number(it.quantity) || 1),
      0
    );
    const sell = (editingOrder.items || []).reduce(
      (s, it) => s + Math.max(0, Number(it.sellPrice) || 0) * Math.max(1, Number(it.quantity) || 1),
      0
    );
    const disc = Math.max(0, Number(editingOrder.discount) || 0);
    const delDed = Math.max(0, Number(editingOrder.deliveryCostDeduction) || 0);
    const cod = Math.max(0, Number(editingOrder.customerCodAmount) || 0);
    const resCut = editingOrder.isReseller ? Math.max(0, Number(editingOrder.resellerProfit) || 0) : 0;
    const netSell = editingOrder.isReseller
      ? Math.max(0, cod - delDed - resCut - disc)
      : Math.max(0, sell - disc - delDed);
    const profit = netSell - cost;
    return { cost, sell, disc, delDed, cod, resCut, netSell, profit };
  }, [editingOrder]);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "16px",
        width: "100%",
        maxWidth: "100%",
        boxSizing: "border-box",
        fontFamily: "var(--font-sans), 'Segoe UI', system-ui, -apple-system, sans-serif",
        fontVariantNumeric: "tabular-nums",
      }}
    >
      {/* HEADER CARD */}
      <div
        style={{
          background: "linear-gradient(135deg, #fff1f2 0%, #fff9fa 60%, #ffffff 100%)",
          border: "1.5px solid #fecdd3",
          borderRadius: "18px",
          padding: "18px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div style={{ minWidth: 0, flex: "1 1 320px" }}>
          <h2 style={{ margin: 0, fontSize: "20px", fontWeight: "900", color: "#800F35" }}>
            📊 Delivered Orders Profit &amp; Cash Settlement Sheet
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#475569", lineHeight: 1.55 }}>
            সিরিয়াল অনুযায়ী ডেলিভার্ড অর্ডারগুলোর কেনা, বিক্রি, ফ্রি ডেলিভারি মাইনাস (ডিফল্ট ঢাকা ৳{settings.deliveryInside}/বাইরে ৳{settings.deliveryOutside}), সিলেক্টেড লাভ এবং টাকা রিসিভড Done ট্র্যাকার
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredOrders.length === 0}
            style={{
              background: "#065f46",
              color: "#ffffff",
              border: "none",
              padding: "9px 15px",
              borderRadius: "10px",
              fontSize: "12.5px",
              fontWeight: "800",
              cursor: filteredOrders.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            📥 {selectedOrders.length > 0 ? `Selected (${selectedOrders.length}) Excel/CSV` : "Excel / CSV ডাউনলোড"}
          </button>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            style={{
              background: "#0f172a",
              color: "#ffffff",
              border: "none",
              padding: "9px 14px",
              borderRadius: "10px",
              fontSize: "12.5px",
              fontWeight: "800",
              cursor: "pointer",
            }}
          >
            🔄 রিফ্রেশ
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            padding: "11px 16px",
            borderRadius: "12px",
            fontSize: "13px",
            fontWeight: "800",
            background: notice.type === "error" ? "#fef2f2" : "#f0fdf4",
            color: notice.type === "error" ? "#b91c1c" : "#15803d",
            border: `1px solid ${notice.type === "error" ? "#fecaca" : "#bbf7d0"}`,
          }}
        >
          {notice.text}
        </div>
      )}

      {/* 4 KPI SUMMARY CARDS */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: "12px",
        }}
      >
        <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "800", color: "#64748b" }}>📦 মোট COD / বিক্রি ({kpi.count} অর্ডার)</div>
          <div style={{ fontSize: "22px", fontWeight: "900", color: "#0f172a", marginTop: "4px" }}>{formatMoney(kpi.totalSell)}</div>
          <div style={{ fontSize: "11.5px", color: "#475569", marginTop: "2px" }}>
            লিওরা পাবে: {formatMoney(kpi.totalNetRevenue)} {kpi.totalResellerCut > 0 ? `• রিসেলার (-): ${formatMoney(kpi.totalResellerCut)}` : ""}
          </div>
        </div>

        <div style={{ background: "#ffffff", border: "1px solid #fecaca", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "800", color: "#b91c1c" }}>🧾 কেনা + রিসেলার + ডেলিভারি (-)</div>
          <div style={{ fontSize: "22px", fontWeight: "900", color: "#dc2626", marginTop: "4px" }}>
            {formatMoney(kpi.totalCost + kpi.totalDelDeduction + kpi.totalResellerCut + kpi.totalDiscount)}
          </div>
          <div style={{ fontSize: "11.5px", color: "#64748b", marginTop: "2px" }}>
            কেনা: {formatMoney(kpi.totalCost)} • ডেল(-): {formatMoney(kpi.totalDelDeduction)}{kpi.totalResellerCut > 0 ? ` • রিসেলার: ${formatMoney(kpi.totalResellerCut)}` : ""}
          </div>
        </div>

        <div style={{ background: "linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%)", border: "1.5px solid #86efac", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "800", color: "#15803d" }}>💰 মোট নিট লাভ (Net Profit)</div>
          <div style={{ fontSize: "24px", fontWeight: "900", color: kpi.totalProfit >= 0 ? "#15803d" : "#dc2626", marginTop: "4px" }}>
            {formatMoney(kpi.totalProfit)}
          </div>
          <div style={{ fontSize: "11.5px", color: "#047857", marginTop: "2px" }}>
            ফ্রি ডেলিভারি ও ডিসকাউন্ট বাদ দিয়ে প্রকৃত লাভ
          </div>
        </div>

        <div style={{ background: "linear-gradient(135deg, #fffbeb 0%, #ffffff 100%)", border: "1.5px solid #fde68a", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "800", color: "#92400e" }}>💳 টাকা রিসিভড বনাম বাকি</div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "6px", fontSize: "12px", fontWeight: "800", gap: "6px" }}>
            <span style={{ color: "#15803d" }}>✅ রিসিভড ({kpi.receivedCount}):</span>
            <span style={{ color: "#15803d" }}>{formatMoney(kpi.receivedAmount)} (লাভ {formatMoney(kpi.receivedProfit)})</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "4px", fontSize: "12px", fontWeight: "800", gap: "6px" }}>
            <span style={{ color: "#b45309" }}>⏳ বাকি ({kpi.unreceivedCount}):</span>
            <span style={{ color: "#b45309" }}>{formatMoney(kpi.unreceivedAmount)} (লাভ {formatMoney(kpi.unreceivedProfit)})</span>
          </div>
        </div>
      </div>

      {/* FILTER, VIEW MODE & SEARCH TOOLBAR */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: "14px",
          padding: "14px 16px",
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
          {/* Payment Settlement Filter Pills */}
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
            {[
              { key: "all", label: `সব ডেলিভার্ড (${orders.length})` },
              {
                key: "unreceived",
                label: `⏳ টাকা এখনো পাইনি (${orders.filter((o) => !o.paymentReceived).length})`,
              },
              {
                key: "received",
                label: `✅ টাকা নেয়া Done (${orders.filter((o) => o.paymentReceived).length})`,
              },
            ].map((tab) => {
              const active = settlementFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setSettlementFilter(tab.key)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: "999px",
                    fontSize: "12.5px",
                    fontWeight: "800",
                    cursor: "pointer",
                    border: active ? "1.5px solid #800F35" : "1px solid #cbd5e1",
                    background: active ? "#800F35" : "#f8fafc",
                    color: active ? "#ffffff" : "#334155",
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* View Mode + Bulk Selection Helpers */}
          <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
            <div style={{ display: "flex", background: "#f1f5f9", padding: "3px", borderRadius: "10px", border: "1px solid #cbd5e1" }}>
              <button
                type="button"
                onClick={() => setViewMode("ledger")}
                style={{
                  padding: "5px 11px",
                  borderRadius: "7px",
                  border: "none",
                  fontSize: "12px",
                  fontWeight: "800",
                  cursor: "pointer",
                  background: viewMode === "ledger" ? "#800F35" : "transparent",
                  color: viewMode === "ledger" ? "#ffffff" : "#475569",
                }}
              >
                📋 সুন্দর সিরিয়াল ভিউ
              </button>
              <button
                type="button"
                onClick={() => setViewMode("sheet")}
                style={{
                  padding: "5px 11px",
                  borderRadius: "7px",
                  border: "none",
                  fontSize: "12px",
                  fontWeight: "800",
                  cursor: "pointer",
                  background: viewMode === "sheet" ? "#800F35" : "transparent",
                  color: viewMode === "sheet" ? "#ffffff" : "#475569",
                }}
              >
                📊 এক্সেল টেবিল ভিউ
              </button>
            </div>

            <button
              type="button"
              onClick={toggleSelectAllVisible}
              style={{
                background: allVisibleSelected ? "#800F35" : "#ffffff",
                color: allVisibleSelected ? "#ffffff" : "#800F35",
                border: "1.5px solid #800F35",
                padding: "7px 13px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: "900",
                cursor: "pointer",
              }}
            >
              {allVisibleSelected ? "☑ Unselect All" : `☑️ Select All (${filteredOrders.length})`}
            </button>

            <button
              type="button"
              onClick={selectAllUnreceived}
              style={{
                background: "#fffbeb",
                color: "#b45309",
                border: "1px solid #fcd34d",
                padding: "7px 11px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: "800",
                cursor: "pointer",
              }}
            >
              ⏳ শুধু বকেয়া সিলেক্ট
            </button>

            <button
              type="button"
              onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}
              style={{
                background: "#f1f5f9",
                color: "#0f172a",
                border: "1px solid #cbd5e1",
                padding: "7px 11px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: "800",
                cursor: "pointer",
              }}
            >
              {sortDir === "desc" ? "⬇️ নতুন সিরিয়াল আগে" : "⬆️ পুরোনো সিরিয়াল আগে"}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center" }}>
          <input
            type="text"
            placeholder="🔍 Order ID (LIORA-...), Serial, পণ্যের নাম বা কাস্টমারের নাম/ফোন দিয়ে খুঁজুন..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: "2 1 260px",
              padding: "9px 12px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "13px",
              outline: "none",
            }}
          />
          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value)}
            style={{
              padding: "9px 12px",
              borderRadius: "10px",
              border: "1px solid #cbd5e1",
              fontSize: "12.5px",
              fontWeight: "700",
              background: "#f8fafc",
            }}
          >
            <option value="all">📅 সব সময় (All Time)</option>
            <option value="today">📅 আজকে (Today)</option>
            <option value="7d">📅 গত ৭ দিন</option>
            <option value="30d">📅 গত ৩০ দিন</option>
            <option value="custom">📅 কাস্টম তারিখ</option>
          </select>
          {datePreset === "custom" && (
            <>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px" }}
              />
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                style={{ padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px" }}
              />
            </>
          )}
        </div>
      </div>

      {/* SELECTED ORDERS COMBINED PROFIT & BULK PAYMENT BAR */}
      {selectedSummary.count > 0 && (
        <div
          style={{
            position: "sticky",
            top: "74px",
            zIndex: 50,
            background: "linear-gradient(135deg, #800F35 0%, #580a24 100%)",
            color: "#ffffff",
            borderRadius: "16px",
            padding: "16px 20px",
            boxShadow: "0 14px 36px rgba(128, 15, 53, 0.35)",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <div>
              <div style={{ fontSize: "12px", color: "#fecdd3", fontWeight: "800" }}>
                🎯 সিলেক্ট করা অর্ডারের সম্মিলিত হিসাব ({selectedSummary.count}টি অর্ডার)
              </div>
              <div style={{ fontSize: "12px", color: "#fff1f2", marginTop: "3px" }}>
                {selectedOrders.slice(0, 6).map((o) => `#${o.orderNumber}`).join(", ")}
                {selectedOrders.length > 6 ? ` + আরও ${selectedOrders.length - 6}টি` : ""}
              </div>
            </div>

            <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: "10.5px", color: "#fecdd3" }}>মোট COD / বিক্রি</div>
                <div style={{ fontSize: "16px", fontWeight: "900" }}>{formatMoney(selectedSummary.sell)}</div>
              </div>
              {selectedSummary.resellerCut > 0 && (
                <div>
                  <div style={{ fontSize: "10.5px", color: "#fecdd3" }}>রিসেলারের টাকা (-)</div>
                  <div style={{ fontSize: "16px", fontWeight: "900" }}>-{formatMoney(selectedSummary.resellerCut)}</div>
                </div>
              )}
              <div>
                <div style={{ fontSize: "10.5px", color: "#fecdd3" }}>ডেলিভারি/ছাড় (-)</div>
                <div style={{ fontSize: "16px", fontWeight: "900" }}>
                  -{formatMoney(selectedSummary.delDeduction + selectedSummary.discount)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: "10.5px", color: "#fecdd3" }}>মোট কেনা</div>
                <div style={{ fontSize: "16px", fontWeight: "900" }}>{formatMoney(selectedSummary.cost)}</div>
              </div>
              <div style={{ background: "#ffffff", color: "#065f46", padding: "8px 16px", borderRadius: "12px" }}>
                <div style={{ fontSize: "10.5px", fontWeight: "800" }}>সিলেক্টেড মোট নিট লাভ</div>
                <div style={{ fontSize: "22px", fontWeight: "900" }}>
                  {formatMoney(selectedSummary.profit)}
                </div>
              </div>
            </div>
          </div>

          {/* Bulk Mark Received Controls */}
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center", borderTop: "1px solid rgba(255,255,255,0.2)", paddingTop: "10px" }}>
            <select
              value={bulkMethod}
              onChange={(e) => setBulkMethod(e.target.value)}
              style={{
                padding: "7px 10px",
                borderRadius: "8px",
                border: "none",
                fontSize: "12px",
                fontWeight: "700",
                color: "#0f172a",
              }}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <input
              type="text"
              placeholder="পেমেন্ট রেফারেন্স/নোট (যেমন: Pathao Inv #...)"
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
              style={{
                flex: "1 1 180px",
                padding: "7px 10px",
                borderRadius: "8px",
                border: "none",
                fontSize: "12px",
                color: "#0f172a",
              }}
            />
            <button
              type="button"
              disabled={saving}
              onClick={() => handleBulkPayment(true)}
              style={{
                background: "#10b981",
                color: "#ffffff",
                border: "none",
                padding: "8px 16px",
                borderRadius: "8px",
                fontSize: "12.5px",
                fontWeight: "900",
                cursor: "pointer",
              }}
            >
              ✅ টাকা রিসিভড Done ({selectedSummary.count}টি)
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleBulkPayment(false)}
              style={{
                background: "#f59e0b",
                color: "#ffffff",
                border: "none",
                padding: "8px 12px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: "800",
                cursor: "pointer",
              }}
            >
              ⏳ বকেয়া মার্ক
            </button>
            <button
              type="button"
              onClick={() => {
                const names = selectedOrders
                  .flatMap((o) => (o.items || []).map((it) => it.productName))
                  .filter(Boolean);
                handleCopyText(Array.from(new Set(names)).join("\n"), "selected-names");
              }}
              style={{
                background: copiedKey === "selected-names" ? "#059669" : "#ffffff",
                color: copiedKey === "selected-names" ? "#ffffff" : "#800F35",
                border: "none",
                padding: "8px 12px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: "800",
                cursor: "pointer",
              }}
            >
              {copiedKey === "selected-names" ? "✅ নাম কপি হয়েছে!" : "📋 সব পণ্যের নাম কপি"}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              style={{
                background: "rgba(255,255,255,0.16)",
                color: "#ffffff",
                border: "1px solid rgba(255,255,255,0.3)",
                padding: "8px 12px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: "700",
                cursor: "pointer",
              }}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* LIST CONTENT */}
      {loading ? (
        <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "40px", textAlign: "center", color: "#64748b", fontWeight: "700" }}>
          ⏳ ডেলিভার্ড অর্ডারের শিট লোড হচ্ছে...
        </div>
      ) : filteredOrders.length === 0 ? (
        <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "40px", textAlign: "center", color: "#64748b", fontWeight: "700" }}>
          কোনো ডেলিভার্ড অর্ডার পাওয়া যায়নি।
        </div>
      ) : viewMode === "ledger" ? (
        /* ✨ SERIAL LEDGER CARDS VIEW (ZERO HORIZONTAL CLIPPING, SUPER CLEAN) */
        <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
          {/* Dedicated Select All Strip above Cards */}
          <div
            style={{
              background: "#f8fafc",
              border: "1.5px solid #cbd5e1",
              borderRadius: "12px",
              padding: "10px 16px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
            }}
          >
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "10px",
                fontSize: "13px",
                fontWeight: "900",
                color: "#0f172a",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAllVisible}
                style={{ width: "18px", height: "18px", cursor: "pointer", accentColor: "#800F35" }}
              />
              <span>
                {allVisibleSelected
                  ? `✅ সবগুলো সিলেক্টেড (${filteredOrders.length}টি অর্ডার) — ক্লিক করে আনসিলেক্ট করুন`
                  : `☑️ Select All (সব ${filteredOrders.length}টি অর্ডার একসাথে সিলেক্ট করুন)`}
              </span>
            </label>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={selectAllUnreceived}
                style={{
                  background: "#fef3c7",
                  color: "#92400e",
                  border: "1px solid #fcd34d",
                  padding: "5px 10px",
                  borderRadius: "8px",
                  fontSize: "11.5px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                ⏳ সব বাকি সিলেক্ট
              </button>
              <button
                type="button"
                onClick={selectAllReceived}
                style={{
                  background: "#dcfce7",
                  color: "#166534",
                  border: "1px solid #86efac",
                  padding: "5px 10px",
                  borderRadius: "8px",
                  fontSize: "11.5px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                ✅ সব Done সিলেক্ট
              </button>
            </div>
          </div>

          {filteredOrders.map((ord, idx) => {
            const isSelected = selectedIds.includes(ord._id);
            const isMultiProduct = ord.items.length > 1;
            const hasZeroCost = ord.items.some((it) => it.buyPrice <= 0);

            return (
              <div
                key={ord._id}
                style={{
                  background: isSelected
                    ? "#fff5f7"
                    : ord.paymentReceived
                    ? "#f8fffb"
                    : "#ffffff",
                  border: isSelected
                    ? "2px solid #800F35"
                    : ord.paymentReceived
                    ? "1.5px solid #bbf7d0"
                    : "1.5px solid #e2e8f0",
                  borderRadius: "16px",
                  overflow: "hidden",
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.04)",
                  width: "100%",
                  boxSizing: "border-box",
                }}
              >
                {/* Card Top Strip: Checkbox, Serial, Order ID, Customer & Action Pills */}
                <div
                  style={{
                    padding: "12px 16px",
                    background: isSelected ? "#ffe4e6" : "#f8fafc",
                    borderBottom: "1px solid #e2e8f0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "10px",
                  }}
                >
                  {/* Left Identity */}
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectOne(ord._id)}
                      style={{ width: "18px", height: "18px", cursor: "pointer", accentColor: "#800F35" }}
                    />
                    <span
                      style={{
                        background: "#0f172a",
                        color: "#ffffff",
                        fontSize: "12px",
                        fontWeight: "900",
                        padding: "3px 9px",
                        borderRadius: "8px",
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <span style={{ fontSize: "14px", fontWeight: "900", color: "#800F35" }}>
                      {ord.orderNumber}
                    </span>
                    {ord.serial && (
                      <span style={{ fontSize: "11.5px", color: "#64748b", fontWeight: "700" }}>
                        (SR: {ord.serial})
                      </span>
                    )}
                    <span style={{ fontSize: "12px", color: "#475569", fontWeight: "600" }}>
                      • {formatDate(ord.createdAt)}
                    </span>
                    <span style={{ fontSize: "13px", fontWeight: "800", color: "#0f172a" }}>
                      • {ord.customerName}
                    </span>
                    <span style={{ fontSize: "12px", color: "#64748b" }}>({ord.phone})</span>

                    {ord.orderType === "reseller" && (
                      <span style={{ background: "#fdf2f8", color: "#be185d", border: "1px solid #fbcfe8", fontSize: "11px", fontWeight: "800", padding: "2px 8px", borderRadius: "999px" }}>
                        Reseller
                      </span>
                    )}
                    {ord.consignmentId && (
                      <span style={{ background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", fontSize: "11px", fontWeight: "700", padding: "2px 8px", borderRadius: "999px" }}>
                        🐆 {ord.consignmentId}
                      </span>
                    )}
                    {isMultiProduct && (
                      <span style={{ background: "#fef3c7", color: "#92400e", border: "1px solid #fcd34d", fontSize: "11px", fontWeight: "800", padding: "2px 8px", borderRadius: "999px" }}>
                        📦 {ord.itemsCount}টি প্রোডাক্ট ({ord.totalQty} পিস)
                      </span>
                    )}
                  </div>

                  {/* Right Actions — Always Fits Inside Row */}
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleToggleSinglePayment(ord, !ord.paymentReceived)}
                      style={{
                        background: ord.paymentReceived ? "#dcfce7" : "#fef3c7",
                        color: ord.paymentReceived ? "#166534" : "#92400e",
                        border: `1.5px solid ${ord.paymentReceived ? "#86efac" : "#fcd34d"}`,
                        padding: "6px 12px",
                        borderRadius: "999px",
                        fontSize: "12px",
                        fontWeight: "800",
                        cursor: "pointer",
                      }}
                    >
                      {ord.paymentReceived
                        ? `✅ টাকা নেয়া Done${ord.paymentReceivedMethod ? ` (${ord.paymentReceivedMethod})` : ""}`
                        : "⏳ টাকা পাইনি — Done করুন"}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(ord)}
                      style={{
                        background: "#2563eb",
                        color: "#ffffff",
                        border: "none",
                        padding: "6px 12px",
                        borderRadius: "8px",
                        fontSize: "12px",
                        fontWeight: "800",
                        cursor: "pointer",
                      }}
                    >
                      ✏️ Edit দাম
                    </button>

                    <button
                      type="button"
                      onClick={() => downloadInvoicePdf(ord.rawOrder)}
                      style={{
                        background: "#fff1f2",
                        color: "#be123c",
                        border: "1px solid #fecdd3",
                        padding: "6px 11px",
                        borderRadius: "8px",
                        fontSize: "12px",
                        fontWeight: "800",
                        cursor: "pointer",
                      }}
                    >
                      📄 PDF
                    </button>
                  </div>
                </div>

                {/* Card Body: Responsive Products Sub-Table + Order Totals Strip */}
                <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: "10px" }}>
                  {/* Products Breakdown Rows */}
                  <div style={{ width: "100%", overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                      <thead>
                        <tr style={{ borderBottom: "1px solid #f1f5f9", color: "#64748b", fontSize: "11.5px", textAlign: "left" }}>
                          <th style={{ padding: "4px 6px 6px 0", fontWeight: "700" }}>প্রোডাক্টের নাম</th>
                          <th style={{ padding: "4px 8px 6px", fontWeight: "700", textAlign: "center", width: "60px" }}>Qty</th>
                          <th style={{ padding: "4px 8px 6px", fontWeight: "700", textAlign: "right", width: "110px" }}>কেনা দাম</th>
                          <th style={{ padding: "4px 8px 6px", fontWeight: "700", textAlign: "right", width: "110px" }}>বিক্রি দাম</th>
                          <th style={{ padding: "4px 0 6px 8px", fontWeight: "700", textAlign: "right", width: "110px" }}>আইটেম লাভ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ord.items.map((it, iIdx) => (
                          <tr
                            key={iIdx}
                            style={{
                              borderBottom: iIdx < ord.items.length - 1 ? "1px dashed #e2e8f0" : "none",
                            }}
                          >
                            <td style={{ padding: "7px 6px 7px 0", fontWeight: "700", color: "#0f172a" }}>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                                <span>
                                  {isMultiProduct ? `${iIdx + 1}. ` : ""}
                                  {it.productName}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyText(it.productName, `l-${ord._id}-${iIdx}`)}
                                  title="প্রোডাক্টের নাম কপি করুন"
                                  style={{
                                    background: copiedKey === `l-${ord._id}-${iIdx}` ? "#dcfce7" : "#f1f5f9",
                                    color: copiedKey === `l-${ord._id}-${iIdx}` ? "#166534" : "#334155",
                                    border: `1px solid ${copiedKey === `l-${ord._id}-${iIdx}` ? "#86efac" : "#cbd5e1"}`,
                                    padding: "2px 7px",
                                    borderRadius: "6px",
                                    fontSize: "10.5px",
                                    fontWeight: "800",
                                    cursor: "pointer",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {copiedKey === `l-${ord._id}-${iIdx}` ? "✓ Copied" : "📋 Copy"}
                                </button>
                                {it.buyPrice <= 0 && (
                                  <span style={{ fontSize: "10.5px", color: "#dc2626", background: "#fef2f2", padding: "1px 6px", borderRadius: "4px" }}>
                                    ⚠️ কেনা ৳0
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: "7px 8px", textAlign: "center", fontWeight: "800", color: "#800F35" }}>
                              ×{it.quantity}
                            </td>
                            <td style={{ padding: "7px 8px", textAlign: "right", fontWeight: "700", color: it.buyPrice <= 0 ? "#dc2626" : "#334155" }}>
                              {formatMoney(it.buyPrice)}
                              {it.quantity > 1 && (
                                <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: "600" }}>মোট {formatMoney(it.lineCost)}</div>
                              )}
                            </td>
                            <td style={{ padding: "7px 8px", textAlign: "right", fontWeight: "800", color: "#0f172a" }}>
                              {formatMoney(it.sellPrice)}
                              {it.quantity > 1 && (
                                <div style={{ fontSize: "10.5px", color: "#64748b", fontWeight: "600" }}>মোট {formatMoney(it.lineSell)}</div>
                              )}
                            </td>
                            <td style={{ padding: "7px 0 7px 8px", textAlign: "right", fontWeight: "800", color: it.lineProfit >= 0 ? "#15803d" : "#dc2626" }}>
                              {formatMoney(it.lineProfit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Card Financial Footer Strip */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
                      gap: "10px",
                      background: "#fff9fa",
                      border: "1px solid #fecdd3",
                      borderRadius: "12px",
                      padding: "10px 14px",
                      alignItems: "center",
                    }}
                  >
                    {ord.isReseller ? (
                      <>
                        <div>
                          <div style={{ fontSize: "11px", color: "#800F35", fontWeight: "800" }}>💵 কাস্টমার COD</div>
                          <div style={{ fontSize: "15px", fontWeight: "900", color: "#0f172a" }}>
                            {formatMoney(ord.customerCodAmount)}
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: "11px", color: "#be185d", fontWeight: "800" }}>
                            🤝 রিসেলার পায় (নিট) (-)
                          </div>
                          <div style={{ fontSize: "15px", fontWeight: "900", color: "#be185d" }}>
                            -{formatMoney(ord.resellerProfit)}
                          </div>
                          {ord.extraCourierFee > 0 && (
                            <div style={{ fontSize: "10.5px", color: "#dc2626", fontWeight: "700" }}>
                              মূল {formatMoney(ord.grossResellerProfit)} (−{formatMoney(ord.extraCourierFee)} বাড়তি চার্জ)
                            </div>
                          )}
                          {ord.resellerName && (
                            <div style={{ fontSize: "10.5px", color: "#64748b" }}>{ord.resellerName}</div>
                          )}
                        </div>

                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>
                            {ord.isFreeDelivery ? "🚚 ফ্রি ডেলিভারি (-)" : "🚚 কুরিয়ার চার্জ (-)"}
                          </div>
                          <div style={{ fontSize: "15px", fontWeight: "900", color: "#dc2626" }}>
                            -{formatMoney(ord.deliveryCostDeduction)}
                          </div>
                          {ord.pathaoTotalCharge > 0 && (
                            <div style={{ fontSize: "10px", color: "#64748b" }}>
                              Pathao: ৳{ord.pathaoDeliveryFee}+৳{ord.pathaoCodFee} COD
                            </div>
                          )}
                        </div>

                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>
                            লিওরা পায় • কেনা
                          </div>
                          <div style={{ fontSize: "13.5px", fontWeight: "900", color: "#0f172a" }}>
                            {formatMoney(ord.netRevenue)}{" "}
                            <span style={{ color: hasZeroCost ? "#dc2626" : "#64748b", fontWeight: "700" }}>
                              − {formatMoney(ord.itemsCostTotal)}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>অর্ডার মোট কেনা</div>
                          <div style={{ fontSize: "15px", fontWeight: "900", color: hasZeroCost ? "#dc2626" : "#0f172a" }}>
                            {formatMoney(ord.itemsCostTotal)}
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>
                            অর্ডার বিক্রি {ord.discount > 0 ? `(ছাড় -${formatMoney(ord.discount)})` : ""}
                          </div>
                          <div style={{ fontSize: "15px", fontWeight: "900", color: "#0f172a" }}>
                            {formatMoney(ord.itemsSellTotal - ord.discount)}
                          </div>
                        </div>

                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>
                            {ord.isFreeDelivery ? "🚚 ফ্রি ডেলিভারি মাইনাস" : `ডেলিভারি (কাস্টমার ${formatMoney(ord.deliveryCharge)})`}
                          </div>
                          <div style={{ fontSize: "15px", fontWeight: "900", color: ord.deliveryCostDeduction > 0 ? "#dc2626" : "#15803d" }}>
                            {ord.deliveryCostDeduction > 0 ? `-${formatMoney(ord.deliveryCostDeduction)}` : "৳0 মাইনাস"}
                          </div>
                          {ord.pathaoTotalCharge > 0 && (
                            <div style={{ fontSize: "10px", color: "#64748b" }}>
                              Pathao: ৳{ord.pathaoDeliveryFee}+৳{ord.pathaoCodFee} COD
                            </div>
                          )}
                        </div>
                      </>
                    )}

                    <div style={{ background: ord.netProfit >= 0 ? "#ecfdf5" : "#fef2f2", border: `1px solid ${ord.netProfit >= 0 ? "#86efac" : "#fecaca"}`, borderRadius: "10px", padding: "6px 12px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "800", color: ord.netProfit >= 0 ? "#15803d" : "#b91c1c" }}>
                        লিওরার নিট লাভ
                      </div>
                      <div style={{ fontSize: "18px", fontWeight: "900", color: ord.netProfit >= 0 ? "#15803d" : "#dc2626" }}>
                        {formatMoney(ord.netProfit)}
                      </div>
                    </div>
                  </div>

                  {(ord.profitNote || ord.paymentReceivedNote) && (
                    <div style={{ fontSize: "11.5px", color: "#0369a1", background: "#f0f9ff", padding: "5px 10px", borderRadius: "8px", border: "1px solid #bae6fd" }}>
                      📝 {ord.profitNote || ord.paymentReceivedNote}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* 📊 COMPACT EXCEL SHEET TABLE (ZERO OVERFLOW, 100% FITS SCREEN) */
        <div
          style={{
            background: "#ffffff",
            border: "1.5px solid #cbd5e1",
            borderRadius: "16px",
            overflowX: "auto",
            width: "100%",
            boxShadow: "0 4px 16px rgba(15, 23, 42, 0.04)",
          }}
        >
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
            <thead>
              <tr style={{ background: "#f1f5f9", color: "#0f172a", textAlign: "left" }}>
                <th style={{ padding: "10px 8px", borderBottom: "1.5px solid #cbd5e1", width: "32px", textAlign: "center" }}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    style={{ width: "15px", height: "15px", cursor: "pointer" }}
                  />
                </th>
                <th style={{ padding: "10px 6px", borderBottom: "1.5px solid #cbd5e1" }}>SL &amp; Order ID</th>
                <th style={{ padding: "10px 6px", borderBottom: "1.5px solid #cbd5e1" }}>প্রোডাক্ট ও আলাদা হিসাব</th>
                <th style={{ padding: "10px 6px", borderBottom: "1.5px solid #cbd5e1", textAlign: "right" }}>কেনা / বিক্রি / ডেলিভারি (-)</th>
                <th style={{ padding: "10px 6px", borderBottom: "1.5px solid #cbd5e1", textAlign: "right" }}>নিট লাভ</th>
                <th style={{ padding: "10px 6px", borderBottom: "1.5px solid #cbd5e1", textAlign: "center" }}>টাকা &amp; অ্যাকশন</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((ord, idx) => {
                const isSelected = selectedIds.includes(ord._id);
                const isMultiProduct = ord.items.length > 1;
                return (
                  <tr
                    key={ord._id}
                    style={{
                      background: isSelected ? "#fff1f2" : ord.paymentReceived ? "#f8fffb" : idx % 2 === 0 ? "#ffffff" : "#f8fafc",
                      borderBottom: "1px solid #e2e8f0",
                      verticalAlign: "top",
                    }}
                  >
                    <td style={{ padding: "10px 8px", textAlign: "center" }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(ord._id)}
                        style={{ width: "15px", height: "15px", cursor: "pointer" }}
                      />
                    </td>
                    <td style={{ padding: "10px 6px" }}>
                      <div style={{ fontWeight: "900", color: "#0f172a" }}>#{idx + 1} • {formatDate(ord.createdAt)}</div>
                      <div style={{ fontWeight: "900", color: "#800F35", fontSize: "12.5px", marginTop: "2px" }}>{ord.orderNumber}</div>
                      <div style={{ fontWeight: "700", color: "#334155", marginTop: "2px" }}>{ord.customerName}</div>
                      <div style={{ fontSize: "11px", color: "#64748b" }}>{ord.phone}</div>
                    </td>
                    <td style={{ padding: "10px 6px" }}>
                      {isMultiProduct && (
                        <div style={{ fontSize: "10.5px", fontWeight: "800", color: "#92400e", background: "#fef3c7", display: "inline-block", padding: "1px 7px", borderRadius: "6px", marginBottom: "4px" }}>
                          📦 এক অর্ডারে {ord.itemsCount}টি প্রোডাক্ট
                        </div>
                      )}
                      {ord.items.map((it, iIdx) => (
                        <div key={iIdx} style={{ marginBottom: iIdx < ord.items.length - 1 ? "5px" : 0 }}>
                          <div style={{ fontWeight: "700", color: "#0f172a", display: "flex", alignItems: "center", gap: "5px", flexWrap: "wrap" }}>
                            <span>{isMultiProduct ? `${iIdx + 1}. ` : ""}{it.productName} ×{it.quantity}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(it.productName, `s-${ord._id}-${iIdx}`)}
                              title="প্রোডাক্টের নাম কপি করুন"
                              style={{
                                background: copiedKey === `s-${ord._id}-${iIdx}` ? "#dcfce7" : "#f1f5f9",
                                color: copiedKey === `s-${ord._id}-${iIdx}` ? "#166534" : "#334155",
                                border: `1px solid ${copiedKey === `s-${ord._id}-${iIdx}` ? "#86efac" : "#cbd5e1"}`,
                                padding: "1px 6px",
                                borderRadius: "5px",
                                fontSize: "10px",
                                fontWeight: "800",
                                cursor: "pointer",
                              }}
                            >
                              {copiedKey === `s-${ord._id}-${iIdx}` ? "✓ Copied" : "📋 Copy"}
                            </button>
                          </div>
                          <div style={{ fontSize: "11px", color: "#475569" }}>
                            কেনা {formatMoney(it.buyPrice)} • বিক্রি {formatMoney(it.sellPrice)} •{" "}
                            <strong style={{ color: it.lineProfit >= 0 ? "#15803d" : "#dc2626" }}>লাভ {formatMoney(it.lineProfit)}</strong>
                          </div>
                        </div>
                      ))}
                    </td>
                    <td style={{ padding: "10px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                      {ord.isReseller ? (
                        <>
                          <div>COD: <strong>{formatMoney(ord.customerCodAmount)}</strong></div>
                          <div style={{ color: "#be185d", fontSize: "11px" }}>
                            রিসেলার: <strong>-{formatMoney(ord.resellerProfit)}</strong>
                            {ord.extraCourierFee > 0 ? ` (-৳${ord.extraCourierFee})` : ""}
                          </div>
                          <div style={{ color: "#dc2626", fontSize: "11px" }}>
                            ডেল (-): -{formatMoney(ord.deliveryCostDeduction)}
                            {ord.pathaoTotalCharge > 0 ? ` (৳${ord.pathaoDeliveryFee}+৳${ord.pathaoCodFee})` : ""}
                          </div>
                          <div>কেনা: <strong>{formatMoney(ord.itemsCostTotal)}</strong></div>
                        </>
                      ) : (
                        <>
                          <div>কেনা: <strong>{formatMoney(ord.itemsCostTotal)}</strong></div>
                          <div>বিক্রি: <strong>{formatMoney(ord.itemsSellTotal - ord.discount)}</strong></div>
                          <div style={{ color: ord.deliveryCostDeduction > 0 ? "#dc2626" : "#64748b", fontSize: "11px" }}>
                            {ord.isFreeDelivery ? `ফ্রি ডেল: -${formatMoney(ord.deliveryCostDeduction)}` : `ডেল (-): -${formatMoney(ord.deliveryCostDeduction)}`}
                            {ord.pathaoTotalCharge > 0 ? ` (৳${ord.pathaoDeliveryFee}+৳${ord.pathaoCodFee})` : ""}
                          </div>
                        </>
                      )}
                    </td>
                    <td style={{ padding: "10px 6px", textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ fontSize: "15px", fontWeight: "900", color: ord.netProfit >= 0 ? "#15803d" : "#dc2626" }}>
                        {formatMoney(ord.netProfit)}
                      </div>
                    </td>
                    <td style={{ padding: "10px 6px", textAlign: "center" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "5px", alignItems: "center" }}>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleSinglePayment(ord, !ord.paymentReceived)}
                          style={{
                            background: ord.paymentReceived ? "#dcfce7" : "#fef3c7",
                            color: ord.paymentReceived ? "#166534" : "#92400e",
                            border: `1px solid ${ord.paymentReceived ? "#86efac" : "#fcd34d"}`,
                            padding: "4px 9px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: "800",
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {ord.paymentReceived ? "✅ টাকা Done" : "⏳ টাকা পাইনি"}
                        </button>
                        <div style={{ display: "flex", gap: "4px" }}>
                          <button
                            type="button"
                            onClick={() => openEditModal(ord)}
                            style={{ background: "#2563eb", color: "#fff", border: "none", padding: "4px 8px", borderRadius: "6px", fontSize: "11px", fontWeight: "800", cursor: "pointer" }}
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadInvoicePdf(ord.rawOrder)}
                            style={{ background: "#fff1f2", color: "#be123c", border: "1px solid #fecdd3", padding: "4px 7px", borderRadius: "6px", fontSize: "11px", fontWeight: "800", cursor: "pointer" }}
                          >
                            📄 PDF
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* MANUAL PRICING & SETTLEMENT EDIT MODAL */}
      {editingOrder && (
        <div
          onClick={() => setEditingOrder(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.72)",
            backdropFilter: "blur(4px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            overflowY: "auto",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#ffffff",
              width: "100%",
              maxWidth: "780px",
              borderRadius: "20px",
              padding: "22px",
              maxHeight: "90vh",
              overflowY: "auto",
              border: "2px solid #fecdd3",
              boxShadow: "0 24px 60px rgba(0,0,0,0.3)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: "12px", marginBottom: "16px" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "900", color: "#800F35" }}>
                  ✏️ ম্যানুয়াল প্রাইস, কেনা দাম ও লাভ এডিট — #{editingOrder.orderNumber}
                </h3>
                <div style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>
                  কাস্টমার: {editingOrder.customerName} • তারিখ: {formatDate(editingOrder.createdAt)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                style={{ background: "#f1f5f9", border: "none", borderRadius: "999px", width: "34px", height: "34px", fontWeight: "800", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            {/* Items Costing & Selling Inputs */}
            <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "16px" }}>
              {editingOrder.items.map((it, idx) => (
                <div
                  key={idx}
                  style={{
                    background: "#fff9fa",
                    border: "1px solid #fecdd3",
                    borderRadius: "12px",
                    padding: "12px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <strong style={{ fontSize: "13.5px", color: "#0f172a" }}>
                        {idx + 1}. {it.productName}
                      </strong>
                      <button
                        type="button"
                        onClick={() => handleCopyText(it.productName, `m-${idx}`)}
                        style={{
                          background: copiedKey === `m-${idx}` ? "#dcfce7" : "#f1f5f9",
                          color: copiedKey === `m-${idx}` ? "#166534" : "#334155",
                          border: `1px solid ${copiedKey === `m-${idx}` ? "#86efac" : "#cbd5e1"}`,
                          padding: "2px 8px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: "800",
                          cursor: "pointer",
                        }}
                      >
                        {copiedKey === `m-${idx}` ? "✓ Copied" : "📋 Copy"}
                      </button>
                    </div>
                    {it.suggestedCost > 0 && Number(it.buyPrice) !== it.suggestedCost && (
                      <button
                        type="button"
                        onClick={() => updateEditingItem(idx, "buyPrice", it.suggestedCost)}
                        style={{
                          background: "#eff6ff",
                          color: "#1d4ed8",
                          border: "1px solid #bfdbfe",
                          padding: "3px 9px",
                          borderRadius: "6px",
                          fontSize: "11px",
                          fontWeight: "800",
                          cursor: "pointer",
                        }}
                      >
                        ⚡ ক্যাটালগ কেনা দাম (৳{it.suggestedCost}) বসাও
                      </button>
                    )}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: "10px" }}>
                    <div>
                      <label style={{ display: "block", fontSize: "11px", fontWeight: "800", color: "#475569", marginBottom: "3px" }}>
                        পরিমাণ (Qty)
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={it.quantity}
                        onChange={(e) => updateEditingItem(idx, "quantity", e.target.value)}
                        style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", boxSizing: "border-box" }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "11px", fontWeight: "800", color: "#b91c1c", marginBottom: "3px" }}>
                        কেনা দাম (Buying Price ৳)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={it.buyPrice}
                        onChange={(e) => updateEditingItem(idx, "buyPrice", e.target.value)}
                        style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #fca5a5", fontWeight: "800", boxSizing: "border-box" }}
                      />
                    </div>
                    <div>
                      <label style={{ display: "block", fontSize: "11px", fontWeight: "800", color: "#0f172a", marginBottom: "3px" }}>
                        বিক্রি দাম (Selling Price ৳)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={it.sellPrice}
                        onChange={(e) => updateEditingItem(idx, "sellPrice", e.target.value)}
                        style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", boxSizing: "border-box" }}
                      />
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "6px 10px" }}>
                      <span style={{ fontSize: "10.5px", color: "#64748b", fontWeight: "700" }}>আইটেম লাভ</span>
                      <strong style={{ fontSize: "14px", color: "#15803d" }}>
                        {formatMoney(
                          ((Number(it.sellPrice) || 0) - (Number(it.buyPrice) || 0)) *
                            Math.max(1, Number(it.quantity) || 1)
                        )}
                      </strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Reseller COD & Reseller Payout Section (only for reseller orders) */}
            {editingOrder.isReseller && (
              <div style={{ background: "#fdf2f8", border: "1.5px solid #fbcfe8", borderRadius: "12px", padding: "12px", marginBottom: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "10px" }}>
                  <strong style={{ fontSize: "13px", color: "#9d174d" }}>
                    🤝 রিসেলার COD কালেকশন ও রিসেলার পাওনা ({editingOrder.resellerName || "Reseller"})
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      const itemsSell = (editingOrder.items || []).reduce(
                        (s, it) => s + (Number(it.sellPrice) || 0) * Math.max(1, Number(it.quantity) || 1),
                        0
                      );
                      const autoResellerProfit = Math.max(
                        0,
                        (Number(editingOrder.customerCodAmount) || 0) -
                          itemsSell -
                          (Number(editingOrder.deliveryCostDeduction) || 0)
                      );
                      setEditingOrder({ ...editingOrder, resellerProfit: autoResellerProfit });
                    }}
                    style={{
                      background: "#ffffff",
                      color: "#be185d",
                      border: "1px solid #f9a8d4",
                      padding: "4px 10px",
                      borderRadius: "6px",
                      fontSize: "11px",
                      fontWeight: "800",
                      cursor: "pointer",
                    }}
                  >
                    🔄 অটো রিসেলার লাভ হিসাব
                  </button>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "800", color: "#831843", marginBottom: "3px" }}>
                      কাস্টমার COD কালেকশন (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={editingOrder.customerCodAmount}
                      onChange={(e) => setEditingOrder({ ...editingOrder, customerCodAmount: e.target.value })}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #f9a8d4", fontWeight: "800", boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "800", color: "#be185d", marginBottom: "3px" }}>
                      রিসেলারের টাকা / লাভ বাদ (-) (৳)
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={editingOrder.resellerProfit}
                      onChange={(e) => setEditingOrder({ ...editingOrder, resellerProfit: e.target.value })}
                      style={{ width: "100%", padding: "7px 10px", borderRadius: "8px", border: "1px solid #f9a8d4", fontWeight: "800", boxSizing: "border-box" }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Order-level Discount & Delivery Deduction */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "12px", marginBottom: "14px" }}>
              <div>
                <label style={{ display: "block", fontSize: "11.5px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  অর্ডার ডিসকাউন্ট (৳)
                </label>
                <input
                  type="number"
                  min="0"
                  value={editingOrder.discount}
                  onChange={(e) => setEditingOrder({ ...editingOrder, discount: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", boxSizing: "border-box" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "11.5px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  কাস্টমার ডেলিভারি ফি (৳) (০ = ফ্রি ডেলিভারি)
                </label>
                <input
                  type="number"
                  min="0"
                  value={editingOrder.deliveryCharge}
                  onChange={(e) => setEditingOrder({ ...editingOrder, deliveryCharge: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", boxSizing: "border-box" }}
                />
              </div>
              <div>
                <label style={{ display: "block", fontSize: "11.5px", fontWeight: "800", color: "#be123c", marginBottom: "4px" }}>
                  ফ্রি ডেলিভারি / কুরিয়ার মাইনাস (৳)
                </label>
                <input
                  type="number"
                  min="0"
                  value={editingOrder.deliveryCostDeduction}
                  onChange={(e) => setEditingOrder({ ...editingOrder, deliveryCostDeduction: e.target.value })}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid #fecdd3", fontWeight: "800", boxSizing: "border-box" }}
                />
              </div>
            </div>

            {/* Payment Received & Note */}
            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px", marginBottom: "14px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px", alignItems: "center" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: "800", color: "#15803d", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={Boolean(editingOrder.paymentReceived)}
                  onChange={(e) => setEditingOrder({ ...editingOrder, paymentReceived: e.target.checked })}
                  style={{ width: "17px", height: "17px" }}
                />
                ✅ টাকা রিসিভড Done
              </label>
              <select
                value={editingOrder.paymentReceivedMethod}
                onChange={(e) => setEditingOrder({ ...editingOrder, paymentReceivedMethod: e.target.value })}
                style={{ padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px", fontWeight: "700" }}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
              <input
                type="text"
                placeholder="প্রফিট / পেমেন্ট নোট লিখুন..."
                value={editingOrder.profitNote}
                onChange={(e) => setEditingOrder({ ...editingOrder, profitNote: e.target.value })}
                style={{ padding: "7px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "12px" }}
              />
            </div>

            {/* Live Calculation Preview */}
            {editPreview && (
              <div style={{ background: "#ecfdf5", border: "1.5px solid #86efac", borderRadius: "12px", padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
                <div style={{ fontSize: "12.5px", color: "#065f46", fontWeight: "700" }}>
                  {editingOrder.isReseller
                    ? `COD ${formatMoney(editPreview.cod)} − রিসেলার ${formatMoney(editPreview.resCut)} − ডেলিভারি ${formatMoney(editPreview.delDed)} − ছাড় ${formatMoney(editPreview.disc)} − কেনা ${formatMoney(editPreview.cost)}`
                    : `বিক্রি ${formatMoney(editPreview.sell)} − ছাড় ${formatMoney(editPreview.disc)} − কেনা ${formatMoney(editPreview.cost)} − ডেলিভারি মাইনাস ${formatMoney(editPreview.delDed)}`}
                </div>
                <div style={{ fontSize: "18px", fontWeight: "900", color: editPreview.profit >= 0 ? "#15803d" : "#dc2626" }}>
                  নতুন নিট লাভ: {formatMoney(editPreview.profit)}
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                style={{ background: "#f1f5f9", color: "#334155", border: "none", padding: "10px 18px", borderRadius: "10px", fontWeight: "800", cursor: "pointer" }}
              >
                বাতিল
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveEditModal}
                style={{ background: "#800F35", color: "#ffffff", border: "none", padding: "10px 22px", borderRadius: "10px", fontWeight: "900", cursor: "pointer" }}
              >
                {saving ? "সেভ হচ্ছে..." : "💾 সেভ ও রিক্যালকুলেট করুন"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
