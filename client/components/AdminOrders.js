"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { downloadInvoicePdf } from "@/lib/invoicePdf";
import QRCode from "qrcode";

const STATUS_OPTIONS = ["Pending", "Confirmed", "Shipped", "Delivered", "Cancelled"];

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(587.33, now); // D5
    gain1.gain.setValueAtTime(0.2, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.3);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(880, now + 0.12); // A5
    gain2.gain.setValueAtTime(0.25, now + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.12);
    osc2.stop(now + 0.55);
  } catch (e) {
    console.debug("Chime playback skipped:", e?.message);
  }
}

export default function AdminOrders({ onOrderUpdated }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [message, setMessage] = useState("");

  // Notification & Polling states
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [newOrderAlert, setNewOrderAlert] = useState(null);
  const isFirstLoadRef = useRef(true);
  const latestOrderIdRef = useRef(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("liora_admin_order_sound");
      if (saved !== null) {
        setSoundEnabled(saved === "true");
      }
    } catch {}
  }, []);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("liora_admin_order_sound", String(next));
      } catch {}
      if (next) playNotificationChime();
      return next;
    });
  };

  // Edit Order Modal State
  const [editingOrder, setEditingOrder] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [hoveredCardItem, setHoveredCardItem] = useState(null); // { orderId, itemIdx }

  // Product search for adding new product to order
  const [productSearchQuery, setProductSearchQuery] = useState("");
  const [productSearchResults, setProductSearchResults] = useState([]);
  const [searchingProducts, setSearchingProducts] = useState(false);

  // 🐆 Pathao Courier Integration States (Single + Bulk Auto-Routing)
  const [sendingPathaoId, setSendingPathaoId] = useState(null);
  const [sendingPathaoBulk, setSendingPathaoBulk] = useState(false);
  const [syncingPathaoId, setSyncingPathaoId] = useState(null);
  const [selectedPathaoIds, setSelectedPathaoIds] = useState([]);
  const [pathaoModalOrder, setPathaoModalOrder] = useState(null);
  const [pathaoForm, setPathaoForm] = useState({
    address: "",
    codAmount: "",
    note: "",
    itemWeight: "0.5",
    deliveryType: "48",
  });

  const isOrderDispatched = (ord) =>
    Boolean(
      ord?.courierDetails?.consignmentId ||
        ord?.courierDetails?.trackingCode ||
        ord?.courierDetails?.courierStatus === "bulk_queued"
    );

  const handleOpenPathaoModal = (order) => {
    let cod = order.total;
    if (order.orderType === "reseller" && order.resellerDetails?.customerCodAmount > 0) {
      cod = order.resellerDetails.customerCodAmount;
    }
    const oneLineAddress = [order.address, order.thana, order.district]
      .map((s) => String(s || "").trim())
      .filter(Boolean)
      .join(", ");

    setPathaoModalOrder(order);
    setPathaoForm({
      address: oneLineAddress,
      codAmount: String(cod || 0),
      note: order.note || "LIORA Authentic Beauty & Wear - Call before delivery",
      itemWeight: "0.5",
      deliveryType: "48",
    });
  };

  const handleConfirmPathaoSend = async (e) => {
    e?.preventDefault();
    if (!pathaoModalOrder) return;
    const orderId = pathaoModalOrder._id;

    try {
      setSendingPathaoId(orderId);
      setMessage("");

      const res = await fetch("/api/admin/courier/pathao/send", {
        method: "POST",
        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          orderId,
          overrideAddress: pathaoForm.address,
          overrideCod: Number(pathaoForm.codAmount),
          note: pathaoForm.note,
          itemWeight: Number(pathaoForm.itemWeight) || 0.5,
          deliveryType: Number(pathaoForm.deliveryType) || 48,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Pathao পার্সেল বুকিং ব্যর্থ হয়েছে");
      }

      setOrders((prev) =>
        prev.map((ord) =>
          ord._id === orderId
            ? {
                ...ord,
                status: ord.status === "Pending" || ord.status === "Confirmed" ? "Shipped" : ord.status,
                courierDetails: {
                  courierName: "Pathao",
                  consignmentId: data.consignmentId,
                  trackingCode: data.trackingCode,
                  courierStatus: data.status || "Pending",
                  codAmount: Number(pathaoForm.codAmount),
                  dispatchedAt: new Date(),
                },
              }
            : ord
        )
      );
      setSelectedPathaoIds((prev) => prev.filter((id) => id !== orderId));

      setMessage(
        `🐆 অর্ডার #${pathaoModalOrder.orderNumber || orderId} সিঙ্গেল অর্ডার হিসেবে Pathao-তে বুক সম্পন্ন! Consignment ID: ${data.consignmentId}`
      );
      setPathaoModalOrder(null);
    } catch (err) {
      console.error(err);
      alert(err.message || "Pathao বুকিং ব্যর্থ");
    } finally {
      setSendingPathaoId(null);
    }
  };

  // Smart Dispatcher: 1 Selected -> Single Order API | 2+ Selected -> Pathao Bulk API
  const handleSmartBulkPathaoSend = async () => {
    if (selectedPathaoIds.length === 0) return;

    // If only 1 order selected, use Single Pathao modal/dispatch
    if (selectedPathaoIds.length === 1) {
      const targetOrder = orders.find((o) => o._id === selectedPathaoIds[0]);
      if (targetOrder) {
        handleOpenPathaoModal(targetOrder);
        return;
      }
    }

    const okConfirm = window.confirm(
      `আপনি ${selectedPathaoIds.length}টি অর্ডার একসাথে Pathao Bulk Order হিসেবে পাঠাতে যাচ্ছেন। নিশ্চিত করুন?`
    );
    if (!okConfirm) return;

    try {
      setSendingPathaoBulk(true);
      setMessage("");
      const res = await fetch("/api/admin/courier/pathao/send", {
        method: "POST",
        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          orderIds: selectedPathaoIds,
          itemWeight: 0.5,
          deliveryType: 48,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Pathao বাল্ক বুকিং ব্যর্থ হয়েছে");
      }

      const updatedMap = new Map((data.orders || []).map((o) => [String(o._id), o]));
      setOrders((prev) =>
        prev.map((ord) => updatedMap.get(String(ord._id)) || ord)
      );
      setSelectedPathaoIds([]);
      setMessage(
        data.message || `📦 ${selectedPathaoIds.length}টি অর্ডার সফলভাবে Pathao Bulk Order-এ পাঠানো হয়েছে!`
      );
    } catch (err) {
      console.error(err);
      alert(err.message || "Pathao বাল্ক বুকিং ব্যর্থ");
    } finally {
      setSendingPathaoBulk(false);
    }
  };

  const [syncingAllPathao, setSyncingAllPathao] = useState(false);

  // Pathao Weight & Fee Edit Modal State
  const [feeModalOrder, setFeeModalOrder] = useState(null);
  const [feeForm, setFeeForm] = useState({
    chargedWeightKg: "0.5",
    pathaoDeliveryFee: "",
    pathaoCodFee: "",
  });
  const [savingFee, setSavingFee] = useState(false);

  const handleOpenFeeModal = (order) => {
    const cd = order.courierDetails || {};
    const rd = order.resellerDetails || {};
    const codAmt = Number(order.orderType === "reseller" ? (rd.customerCodAmount || order.total) : order.total || 0);
    const baseDel = Number(order.orderType === "reseller" ? (rd.deliveryFee ?? order.deliveryCharge ?? 0) : (order.deliveryCharge || 0));
    const defaultDel = Number(cd.pathaoDeliveryFee || rd.pathaoDeliveryFee || baseDel || 0);
    const existingCodFee = cd.pathaoCodFee ?? rd.pathaoCodFee;
    const defaultCodFee = existingCodFee !== undefined && existingCodFee !== null && existingCodFee > 0
      ? Number(existingCodFee)
      : Math.round(codAmt * 0.01);

    setFeeModalOrder(order);
    setFeeForm({
      chargedWeightKg: String(cd.chargedWeightKg ?? 0.5),
      pathaoDeliveryFee: String(defaultDel),
      pathaoCodFee: String(defaultCodFee),
    });
  };

  const handleSaveCourierFee = async (e) => {
    e.preventDefault();
    if (!feeModalOrder) return;
    try {
      setSavingFee(true);
      const delFee = Math.max(0, Number(feeForm.pathaoDeliveryFee || 0));
      const codFee = Math.max(0, Number(feeForm.pathaoCodFee || 0));
      const res = await fetch("/api/admin/courier/pathao/fee", {
        method: "PATCH",
        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          orderId: feeModalOrder._id,
          chargedWeightKg: Math.max(0.1, Number(feeForm.chargedWeightKg || 0.5)),
          pathaoDeliveryFee: delFee,
          pathaoCodFee: codFee,
          pathaoTotalCharge: Math.round(delFee + codFee),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || "কুরিয়ার চার্জ আপডেট ব্যর্থ হয়েছে");
      }
      if (data.order) {
        setOrders((prev) => prev.map((o) => (o._id === data.order._id ? data.order : o)));
      } else {
        fetchOrders(true);
      }
      if (typeof onOrderUpdated === "function") onOrderUpdated();
      setMessage(data.message || "✅ Pathao চার্জ ও প্রফিট হিসাব আপডেট হয়েছে!");
      setFeeModalOrder(null);
    } catch (err) {
      alert(`❌ ${err.message || "আপডেট করা যায়নি"}`);
    } finally {
      setSavingFee(false);
    }
  };

  const handleSyncAllPathaoOrders = async () => {
    try {
      setSyncingAllPathao(true);
      setMessage("🐆 Pathao থেকে সব অ্যাক্টিভ অর্ডারের স্ট্যাটাস সিঙ্ক হচ্ছে...");
      const res = await fetch("/api/admin/courier/pathao/track", {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.message || "সিঙ্ক করা যায়নি");
      }
      setMessage(data.message || "✅ Pathao স্ট্যাটাস সিঙ্ক সম্পন্ন!");
      if (data.syncedCount > 0) {
        fetchOrders(true);
      }
    } catch (err) {
      setMessage(`❌ ${err.message || "Pathao সিঙ্ক ব্যর্থ"}`);
    } finally {
      setSyncingAllPathao(false);
    }
  };

  const handleSyncPathaoStatus = async (order) => {
    const code = order?.courierDetails?.consignmentId || order?.courierDetails?.trackingCode;
    if (!code) return;
    try {
      setSyncingPathaoId(order._id);
      const res = await fetch(
        `/api/admin/courier/pathao/track?code=${encodeURIComponent(code)}&orderId=${order._id}`,
        { headers: getAuthHeaders() }
      );
      const data = await res.json();
      if (res.ok && data?.success) {
        fetchOrders(true);
        setMessage(`🔄 Pathao স্ট্যাটাস আপডেট: ${data.orderStatus || "Synced"}`);
      } else {
        setMessage(data?.message || "স্ট্যাটাস পাওয়া যায়নি");
      }
    } catch {
      setMessage("স্ট্যাটাস সিঙ্ক করা যায়নি");
    } finally {
      setSyncingPathaoId(null);
    }
  };

  const toggleSelectOrder = (orderId) => {
    setSelectedPathaoIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const fetchOrders = async (isBackground = false) => {
    try {
      if (!isBackground) setLoading(true);
      const res = await fetch(`${API_BASE_URL}/api/orders`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      let orderList = [];
      if (Array.isArray(data)) {
        orderList = data;
      } else if (data && Array.isArray(data.orders)) {
        orderList = data.orders;
      }

      if (orderList.length > 0) {
        const topOrder = orderList[0];
        if (!isFirstLoadRef.current && latestOrderIdRef.current && topOrder._id !== latestOrderIdRef.current) {
          // New Order Arrived!
          if (soundEnabled) {
            playNotificationChime();
          }
          setNewOrderAlert({
            orderNumber: topOrder.orderNumber || topOrder._id,
            total: topOrder.total,
            isFlagged: topOrder.isFlagged,
          });
          setTimeout(() => setNewOrderAlert(null), 9000);
        }
        latestOrderIdRef.current = topOrder._id;
        isFirstLoadRef.current = false;
      }

      setOrders(orderList);
    } catch (error) {
      console.error("Failed to fetch orders:", error);
      if (!isBackground) setOrders([]);
    } finally {
      if (!isBackground) setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders(false);

    // Pause background polling when tab is hidden to save Vercel CPU & DB queries
    const pollIfVisible = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        fetchOrders(true);
      }
    };

    const timer = setInterval(pollIfVisible, 60000);
    const onVisChange = () => {
      if (document.visibilityState === "visible") {
        fetchOrders(true);
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisChange);
    }

    return () => {
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisChange);
      }
    };
  }, [soundEnabled]);

  const updateStatus = async (id, status) => {
    try {
      setUpdatingId(id);
      setMessage("");

      const res = await fetch(`${API_BASE_URL}/api/orders/${id}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ status }),
      });

      if (!res.ok) {
        throw new Error("Failed to update order status");
      }

      setOrders((prev) =>
        prev.map((ord) => (ord._id === id ? { ...ord, status } : ord))
      );
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated();
      }
      setMessage("Order status updated successfully!");
    } catch (error) {
      console.error("Failed to update status:", error);
      setMessage("Error updating status");
    } finally {
      setUpdatingId(null);
      setTimeout(() => setMessage(""), 3500);
    }
  };

  const updateShippedBy = async (id, shippedBy) => {
    try {
      setUpdatingId(id);
      setMessage("");

      const res = await fetch(`${API_BASE_URL}/api/admin/orders/${id}/dispatch`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ shippedBy }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || "Failed to reassign owner");
      }

      setOrders((prev) =>
        prev.map((ord) => (ord._id === id ? { ...ord, shippedBy } : ord))
      );
      setMessage(`✅ প্রেরণকারী '${shippedBy}' সফলভাবে সেভ হয়েছে!`);
    } catch (error) {
      console.error("Failed to update shippedBy:", error);
      setMessage(`❌ ${error.message}`);
    } finally {
      setUpdatingId(null);
      setTimeout(() => setMessage(""), 3500);
    }
  };

  const deleteOrder = async (id) => {
    const confirmDelete = window.confirm(
      "Are you sure you want to delete this order?"
    );
    if (!confirmDelete) return;

    try {
      setUpdatingId(id);
      const res = await fetch(`${API_BASE_URL}/api/orders/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        throw new Error("Failed to delete order");
      }

      setOrders((prev) => prev.filter((ord) => ord._id !== id));
      setMessage("Order deleted successfully!");
    } catch (error) {
      console.error("Failed to delete order:", error);
      setMessage("Error deleting order");
    } finally {
      setUpdatingId(null);
      setTimeout(() => setMessage(""), 3500);
    }
  };

  // 1-Click PDF Download (Same as Client Side with Offline QR Code)
  const handleDownloadPdf = async (order) => {
    try {
      setMessage("ইনভয়েস PDF তৈরি হচ্ছে...");
      await downloadInvoicePdf(order);
      setMessage("✅ ইনভয়েস PDF ডাউনলোড সম্পন্ন হয়েছে!");
    } catch (err) {
      console.error("PDF Download error:", err);
      setMessage("❌ PDF ডাউনলোড করা সম্ভব হয়নি");
    } finally {
      setTimeout(() => setMessage(""), 3000);
    }
  };

  // Print Invoice with 100% Offline Embedded Base64 QR Code
  const handlePrintInvoice = async (order) => {
    const siteUrl =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://liorabeautyandwear.com";

    const orderNo = order.orderNumber || order._id;
    const verifyUrl = order.accessToken
      ? `${siteUrl}/order/verify?no=${encodeURIComponent(orderNo)}&k=${encodeURIComponent(order.accessToken)}`
      : `${siteUrl}/order-tracking?query=${encodeURIComponent(orderNo)}`;

    let qrDataUrl = "";
    try {
      qrDataUrl = await QRCode.toDataURL(verifyUrl, {
        margin: 1,
        width: 140,
        color: { dark: "#0f172a", light: "#ffffff" },
      });
    } catch (qrErr) {
      console.warn("QR generation error:", qrErr);
    }

    const printWindow = window.open("", "_blank", "width=850,height=750");
    if (!printWindow) {
      alert("ব্রাউজার পপ-আপ ব্লক করেছে। ইনভয়েস প্রিন্ট করতে পপ-আপ অ্যালাউ (Allow Popups) করুন।");
      return;
    }

    const discount = Number(order.discount) || 0;
    const delivery = Number(order.deliveryCharge ?? order.deliveryFee ?? 0);
    const subtotal = Number(order.subtotal) || (order.total - delivery + discount);
    const total = Number(order.total) || (subtotal + delivery - discount);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>Invoice - ${orderNo}</title>
          <style>
            @media print {
              body, body * { visibility: visible !important; }
              @page { margin: 10mm; size: A4 portrait; }
            }
            body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 25px; color: #0f172a; background: #fff; margin: 0; }
            .header-bar { border-bottom: 3px solid #e11d48; padding-bottom: 16px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
            .brand h1 { margin: 0 0 4px; font-size: 26px; color: #0f172a; letter-spacing: 1px; }
            .brand p { margin: 0; font-size: 11px; color: #64748b; }
            .invoice-tag { text-align: right; }
            .invoice-tag h2 { margin: 0 0 4px; font-size: 22px; color: #e11d48; }
            .invoice-tag p { margin: 2px 0; font-size: 11px; color: #475569; }
            .details-grid { display: flex; justify-content: space-between; gap: 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 20px; }
            .details-col { flex: 1; font-size: 12px; line-height: 1.6; }
            .qr-box { text-align: center; background: #fff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; width: 110px; }
            .items-table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; }
            .items-table th { background: #0f172a; color: #fff; padding: 8px 10px; text-align: left; }
            .items-table td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; }
            .total-section { display: flex; justify-content: flex-end; margin-top: 10px; }
            .total-card { width: 280px; font-size: 13px; line-height: 1.8; }
            .total-row { display: flex; justify-content: space-between; }
            .grand-total { border-top: 2px solid #e11d48; padding-top: 6px; font-size: 16px; font-weight: bold; color: #e11d48; }
            .footer-note { margin-top: 30px; text-align: center; font-size: 10px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
          </style>
        </head>
        <body>
          <div class="header-bar">
            <div class="brand">
              <h1>LIORA BEAUTY & WEAR</h1>
              <p>Authentic Skincare, Cosmetics & Fashion Wear</p>
              <p>Web: liorabeautyandwear.com  |  Phone: 01700-000000</p>
            </div>
            <div class="invoice-tag">
              <h2>INVOICE</h2>
              <p><strong>#${orderNo}</strong></p>
              <p>Date: ${new Date(order.createdAt || Date.now()).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}</p>
              <p>Status: <strong>${(order.status || "Pending").toUpperCase()}</strong></p>
            </div>
          </div>
          
          <div class="details-grid">
            <div class="details-col">
              <strong style="color: #e11d48;">🚚 BILL TO / DELIVERY:</strong><br/>
              <strong>Name:</strong> ${order.customerName}<br/>
              <strong>Phone:</strong> ${order.phone}<br/>
              <strong>District:</strong> ${order.district || "Dhaka"}<br/>
              <strong>Address:</strong> ${order.address}<br/>
              ${order.note ? `<strong>Note:</strong> ${order.note}` : ""}
            </div>
            <div class="details-col">
              <strong style="color: #0f172a;">💳 PAYMENT INFO:</strong><br/>
              <strong>Method:</strong> Cash on Delivery (COD)<br/>
              <strong>Currency:</strong> BDT (Tk)<br/>
            </div>
            <div class="qr-box">
              ${qrDataUrl ? `<img src="${qrDataUrl}" alt="QR Code" width="94" height="94" style="display: block; margin: 0 auto;" />` : ""}
              <p style="font-size: 9px; font-weight: bold; margin: 4px 0 0; color: #e11d48;">SCAN TO VERIFY</p>
            </div>
          </div>

          <table class="items-table">
            <thead>
              <tr>
                <th style="width: 30px;">#</th>
                <th>Product Description</th>
                <th style="text-align: center; width: 60px;">Qty</th>
                <th style="text-align: right; width: 100px;">Price (Tk)</th>
                <th style="text-align: right; width: 110px;">Total (Tk)</th>
              </tr>
            </thead>
            <tbody>
              ${(order.items || [])
                .map(
                  (item, i) => `
                <tr>
                  <td>${i + 1}</td>
                  <td><strong>${item.productName || item.name}</strong></td>
                  <td style="text-align: center;">${item.quantity || 1}</td>
                  <td style="text-align: right;">${item.price} Tk</td>
                  <td style="text-align: right; font-weight: 600;">${(item.price || 0) * (item.quantity || 1)} Tk</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>

          <div class="total-section">
            <div class="total-card">
              <div class="total-row">
                <span>Subtotal:</span>
                <span>Tk ${subtotal.toLocaleString()}</span>
              </div>
              <div class="total-row">
                <span>Delivery Charge:</span>
                <span>Tk ${delivery.toLocaleString()}</span>
              </div>
              ${
                discount > 0
                  ? `<div class="total-row" style="color: #e11d48;">
                      <span>Discount:</span>
                      <span>-Tk ${discount.toLocaleString()}</span>
                    </div>`
                  : ""
              }
              <div class="total-row grand-total">
                <span>Total Payable:</span>
                <span>Tk ${total.toLocaleString()}</span>
              </div>
            </div>
          </div>

          <div class="footer-note">
            <p>• অনুগ্রহ করে ডেলিভারি রাইডারের সামনে পণ্য যাচাই করে নিন। যেকোনো অভিযোগের জন্য ২৪ ঘণ্টার মধ্যে আমাদের সাথে যোগাযোগ করুন।</p>
            <p>Thank you for shopping with LIORA! Beauty. Style. You. (liorabeautyandwear.com)</p>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      try {
        printWindow.print();
      } catch (err) {
        console.error("Print error:", err);
      }
    }, 250);
  };

  // Open Edit Order Modal
  const handleOpenEdit = (order) => {
    // Deep clone order
    setEditingOrder(JSON.parse(JSON.stringify(order)));
    setProductSearchQuery("");
    setProductSearchResults([]);
  };

  // Live item edits in modal
  const handleItemPriceChange = (index, value) => {
    if (!editingOrder) return;
    const newItems = [...editingOrder.items];
    const num = Math.max(0, Number(value) || 0);
    newItems[index].price = num;
    newItems[index].offerPrice = num;
    setEditingOrder({ ...editingOrder, items: newItems });
  };

  const handleItemQtyChange = (index, value) => {
    if (!editingOrder) return;
    const newItems = [...editingOrder.items];
    newItems[index].quantity = Math.max(1, parseInt(value) || 1);
    setEditingOrder({ ...editingOrder, items: newItems });
  };

  const handleRemoveItem = (index) => {
    if (!editingOrder) return;
    if (editingOrder.items.length <= 1) {
      alert("একটি অর্ডারে কমপক্ষে ১টি পণ্য থাকতে হবে।");
      return;
    }
    const newItems = editingOrder.items.filter((_, i) => i !== index);
    setEditingOrder({ ...editingOrder, items: newItems });
  };

  // Search and add product to order
  const handleSearchProducts = async (q) => {
    setProductSearchQuery(q);
    if (!q.trim()) {
      setProductSearchResults([]);
      return;
    }
    try {
      setSearchingProducts(true);
      const res = await fetch(`${API_BASE_URL}/api/products?search=${encodeURIComponent(q)}&limit=8`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.products || [];
      setProductSearchResults(list);
    } catch (err) {
      console.error("Product search error:", err);
    } finally {
      setSearchingProducts(false);
    }
  };

  const handleAddProductToOrder = (prod) => {
    if (!editingOrder) return;
    const exists = editingOrder.items.some(
      (it) => String(it.productId) === String(prod._id)
    );
    if (exists) {
      alert("এই পণ্যটি ইতিমধ্যে এই অর্ডারে আছে। পরিমাণ বাড়াতে নিচে কোয়ান্টিটি পরিবর্তন করুন।");
      return;
    }

    const newItem = {
      productId: prod._id,
      productName: prod.name,
      quantity: 1,
      price: Number(prod.offerPrice || prod.originalPrice || 0),
      purchasePrice: Number(prod.purchasePrice || 0),
      originalPrice: Number(prod.originalPrice || prod.offerPrice || 0),
      costAtSale: Number(prod.purchasePrice || 0),
      categoryName: prod.category?.name || "",
      image: prod.image || (Array.isArray(prod.images) ? prod.images[0] : ""),
    };

    setEditingOrder({
      ...editingOrder,
      items: [...editingOrder.items, newItem],
    });
    setProductSearchQuery("");
    setProductSearchResults([]);
  };

  // Calculated totals for modal
  const editSubtotal = useMemo(() => {
    if (!editingOrder?.items) return 0;
    return editingOrder.items.reduce(
      (sum, it) => sum + (Number(it.price) || 0) * (Number(it.quantity) || 1),
      0
    );
  }, [editingOrder?.items]);

  const editTotalCost = useMemo(() => {
    if (!editingOrder?.items) return 0;
    return editingOrder.items.reduce(
      (sum, it) =>
        sum +
        (Number(it.purchasePrice || it.costAtSale) || 0) *
          (Number(it.quantity) || 1),
      0
    );
  }, [editingOrder?.items]);

  const editTotal = useMemo(() => {
    if (!editingOrder) return 0;
    const delivery = Number(editingOrder.deliveryCharge) || 0;
    const discount = Number(editingOrder.discount) || 0;
    return Math.max(0, editSubtotal + delivery - discount);
  }, [editingOrder, editSubtotal]);

  const editProfit = useMemo(() => {
    const discount = Number(editingOrder?.discount) || 0;
    const commission = Number(editingOrder?.commission) || 0;
    return editSubtotal - editTotalCost - discount - commission;
  }, [editSubtotal, editTotalCost, editingOrder?.discount, editingOrder?.commission]);

  // Save edited order
  const handleSaveEdit = async () => {
    if (!editingOrder) return;
    try {
      setSavingEdit(true);
      setMessage("");

      const payload = {
        customerName: editingOrder.customerName,
        phone: editingOrder.phone,
        district: editingOrder.district,
        address: editingOrder.address,
        note: editingOrder.note,
        status: editingOrder.status,
        deliveryCharge: Number(editingOrder.deliveryCharge) || 0,
        discount: Number(editingOrder.discount) || 0,
        commission: Number(editingOrder.commission) || 0,
        commissionNote: editingOrder.commissionNote || "",
        items: editingOrder.items,
        subtotal: editSubtotal,
        total: editTotal,
        totalCost: editTotalCost,
      };

      const res = await fetch(`${API_BASE_URL}/api/orders/${editingOrder._id}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify(payload),
      });

      const updated = await res.json();
      if (!res.ok) {
        throw new Error(updated.message || "Failed to update order");
      }

      setOrders((prev) =>
        prev.map((ord) => (ord._id === updated._id ? updated : ord))
      );
      if (typeof onOrderUpdated === "function") {
        onOrderUpdated();
      }
      setMessage("✅ অর্ডার এবং ইনভয়েস সফলভাবে আপডেট হয়েছে!");
      setEditingOrder(null);
    } catch (err) {
      console.error("Save edit error:", err);
      alert(`❌ আপডেট ব্যর্থ হয়েছে: ${err.message}`);
    } finally {
      setSavingEdit(false);
      setTimeout(() => setMessage(""), 3500);
    }
  };

  const flaggedCount = useMemo(() => {
    return orders.filter(
      (o) =>
        (o.isFlagged || (o.pendingOrdersCount && o.pendingOrdersCount > 0)) &&
        o.status === "Pending"
    ).length;
  }, [orders]);

  const pathaoPendingCount = useMemo(() => {
    return orders.filter(
      (o) =>
        (o.status === "Confirmed" || o.status === "Pending") &&
        !isOrderDispatched(o)
    ).length;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const matchesStatus =
        filterStatus === "All"
          ? true
          : filterStatus === "Flagged"
          ? (order.isFlagged || (order.pendingOrdersCount && order.pendingOrdersCount > 0)) &&
            order.status === "Pending"
          : filterStatus === "PathaoPending"
          ? (order.status === "Confirmed" || order.status === "Pending") &&
            !isOrderDispatched(order)
          : order.status === filterStatus;

      const keyword = (searchTerm || "").trim().toLowerCase();
      const matchesSearch =
        !keyword ||
        String(order?.customerName || "").toLowerCase().includes(keyword) ||
        String(order?.phone || "").toLowerCase().includes(keyword) ||
        String(order?.orderNumber || "").toLowerCase().includes(keyword) ||
        String(order?._id || "").toLowerCase().includes(keyword);

      return matchesStatus && matchesSearch;
    });
  }, [orders, filterStatus, searchTerm]);

  const getStatusColor = (status) => {
    switch (status) {
      case "Pending":
        return { bg: "#FFF7ED", color: "#C2410C", border: "#FFEDD5" };
      case "Confirmed":
        return { bg: "#EFF6FF", color: "#1D4ED8", border: "#DBEAFE" };
      case "Shipped":
        return { bg: "#F5F3FF", color: "#6D28D9", border: "#DDD6FE" };
      case "Delivered":
        return { bg: "#ECFDF5", color: "#047857", border: "#A7F3D0" };
      case "Cancelled":
        return { bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA" };
      default:
        return { bg: "#F8FAFC", color: "#475569", border: "#E2E8F0" };
    }
  };

  return (
    <div className="jt-admin-orders-container">
      {/* Header Bar with Search, Sound Toggle, Refresh & Filter Tabs */}
      <div className="jt-orders-header-bar">
        <div className="jt-orders-search" style={{ marginBottom: "10px", display: "flex", gap: "8px", alignItems: "center" }}>
          <input
            type="text"
            placeholder="Search by name, phone, or order ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              fontSize: "14px",
            }}
          />
          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? "সাউন্ড চালু আছে (ক্লিক করে বন্ধ করুন)" : "সাউন্ড বন্ধ আছে (ক্লিক করে চালু করুন)"}
            style={{
              padding: "10px 14px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              background: soundEnabled ? "#f0fdf4" : "#f8fafc",
              color: soundEnabled ? "#166534" : "#64748b",
              fontWeight: "700",
              fontSize: "13px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              whiteSpace: "nowrap",
            }}
          >
            {soundEnabled ? "🔊 Sound ON" : "🔇 Sound OFF"}
          </button>
          {/* 🐆 Pathao Courier Live Store Badge + 1-Click Sync */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "9px 14px",
              borderRadius: "8px",
              background: "#fff1f2",
              border: "1.5px solid #fecdd3",
              color: "#be123c",
              fontSize: "12.5px",
              fontWeight: "800",
              whiteSpace: "nowrap",
            }}
            title="Pathao Courier API Connected (Single + Bulk + Auto Webhook)"
          >
            <span>🐆 Pathao:</span>
            <span style={{ fontSize: "13px", fontWeight: "900", color: "#9f1239" }}>
              Store #516414 ● Live
            </span>
            <button
              type="button"
              disabled={syncingAllPathao}
              onClick={handleSyncAllPathaoOrders}
              style={{
                background: "#ffffff",
                border: "1px solid #fda4af",
                borderRadius: "6px",
                padding: "2px 8px",
                fontSize: "11px",
                fontWeight: "800",
                color: "#be123c",
                cursor: syncingAllPathao ? "not-allowed" : "pointer",
              }}
              title="Pathao থেকে সব Shipped অর্ডারের Delivered / Return স্ট্যাটাস সিঙ্ক করুন"
            >
              {syncingAllPathao ? "⏳..." : "🔄 সিঙ্ক"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchOrders(false)}
            title="নতুন অর্ডারের জন্য রিফ্রেশ করুন"
            style={{
              padding: "10px 14px",
              borderRadius: "8px",
              border: "1px solid #cbd5e1",
              background: "#f8fafc",
              color: "#334155",
              fontWeight: "700",
              fontSize: "13px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "4px",
              whiteSpace: "nowrap",
            }}
          >
            🔄 Refresh
          </button>
        </div>

        <div
          className="jt-orders-filter-tabs"
          style={{
            display: "flex",
            gap: "6px",
            overflowX: "auto",
            paddingBottom: "4px",
            WebkitOverflowScrolling: "touch",
            scrollbarWidth: "none",
          }}
        >
          <button
            type="button"
            className={`jt-tab ${filterStatus === "All" ? "active" : ""}`}
            onClick={() => setFilterStatus("All")}
            style={{
              flexShrink: 0,
              whiteSpace: "nowrap",
              padding: "6px 14px",
              borderRadius: "20px",
              fontSize: "12px",
              fontWeight: "700",
              cursor: "pointer",
            }}
          >
            All ({orders.length})
          </button>
          {STATUS_OPTIONS.map((st) => {
            const count = orders.filter((o) => o.status === st).length;
            return (
              <button
                key={st}
                type="button"
                className={`jt-tab ${filterStatus === st ? "active" : ""}`}
                onClick={() => setFilterStatus(st)}
                style={{
                  flexShrink: 0,
                  whiteSpace: "nowrap",
                  padding: "6px 14px",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                {st} ({count})
              </button>
            );
          })}
          {pathaoPendingCount > 0 && (
            <button
              type="button"
              className={`jt-tab ${filterStatus === "PathaoPending" ? "active" : ""}`}
              onClick={() => setFilterStatus("PathaoPending")}
              style={{
                flexShrink: 0,
                whiteSpace: "nowrap",
                padding: "6px 14px",
                borderRadius: "20px",
                fontSize: "12px",
                fontWeight: "700",
                cursor: "pointer",
                background: filterStatus === "PathaoPending" ? "#be123c" : "#fff1f2",
                color: filterStatus === "PathaoPending" ? "#ffffff" : "#be123c",
                border: "1px solid #fecdd3",
              }}
            >
              🐆 পাঠাও বুকিং বাকি ({pathaoPendingCount})
            </button>
          )}
          <Link
            href="/admin/delivered-profit"
            style={{
              flexShrink: 0,
              whiteSpace: "nowrap",
              padding: "6px 14px",
              borderRadius: "20px",
              fontSize: "12px",
              fontWeight: "800",
              background: "#ecfdf5",
              color: "#065f46",
              border: "1px solid #86efac",
              textDecoration: "none",
              display: "inline-flex",
              alignItems: "center",
              gap: "4px",
            }}
          >
            📊 Delivered Profit Sheet
          </Link>
          {flaggedCount > 0 && (
            <button
              type="button"
              className={`jt-tab ${filterStatus === "Flagged" ? "active" : ""}`}
              onClick={() => setFilterStatus("Flagged")}
              style={{
                flexShrink: 0,
                whiteSpace: "nowrap",
                padding: "6px 14px",
                borderRadius: "20px",
                fontSize: "12px",
                fontWeight: "700",
                cursor: "pointer",
                background: filterStatus === "Flagged" ? "#dc2626" : "#fef2f2",
                color: filterStatus === "Flagged" ? "#ffffff" : "#dc2626",
                border: "1px solid #fecaca",
              }}
            >
              ⚠️ Multiple Pending ({flaggedCount})
            </button>
          )}
        </div>
      </div>

      {newOrderAlert && (
        <div
          style={{
            background: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
            color: "#ffffff",
            padding: "12px 18px",
            borderRadius: "10px",
            marginBottom: "16px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            boxShadow: "0 4px 14px rgba(16, 185, 129, 0.3)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ fontSize: "22px" }}>🔔</span>
            <div>
              <strong style={{ fontSize: "14px", display: "block" }}>
                নতুন অর্ডার এসেছে! (#{newOrderAlert.orderNumber})
              </strong>
              <span style={{ fontSize: "12px", opacity: 0.95 }}>
                সর্বমোট: ৳{newOrderAlert.total} {newOrderAlert.isFlagged ? " • ⚠️ একাধিক অর্ডার পেন্ডিং রয়েছে" : ""}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchTerm(String(newOrderAlert.orderNumber));
              setNewOrderAlert(null);
            }}
            style={{
              background: "#ffffff",
              color: "#065f46",
              border: "none",
              padding: "6px 12px",
              borderRadius: "6px",
              fontWeight: "800",
              fontSize: "12px",
              cursor: "pointer",
            }}
          >
            অর্ডারটি দেখুন
          </button>
        </div>
      )}

      {message && <div className="jt-orders-toast">{message}</div>}

      {/* 🐆 Pathao Smart Single / Bulk Dispatch Bar */}
      {pathaoPendingCount > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "10px",
            background: selectedPathaoIds.length > 0 ? "#fff1f2" : "#f8fafc",
            border: selectedPathaoIds.length > 0 ? "1.5px solid #fb7185" : "1px solid #e2e8f0",
            borderRadius: "10px",
            padding: "10px 14px",
            marginBottom: "14px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => {
                const eligible = filteredOrders
                  .filter((o) => !isOrderDispatched(o) && o.status !== "Cancelled")
                  .map((o) => o._id);
                setSelectedPathaoIds(eligible);
              }}
              style={{
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                borderRadius: "7px",
                padding: "6px 12px",
                fontSize: "12px",
                fontWeight: "700",
                color: "#0f172a",
                cursor: "pointer",
              }}
            >
              ☑️ আন-বুকড সব সিলেক্ট করুন
            </button>

            {selectedPathaoIds.length > 0 && (
              <>
                <span style={{ fontSize: "12.5px", fontWeight: "800", color: "#9f1239" }}>
                  সিলেক্টেড: {selectedPathaoIds.length}টি অর্ডার
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedPathaoIds([])}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#64748b",
                    fontSize: "12px",
                    fontWeight: "700",
                    cursor: "pointer",
                    textDecoration: "underline",
                  }}
                >
                  ক্লিয়ার
                </button>
              </>
            )}
          </div>

          {selectedPathaoIds.length > 0 && (
            <button
              type="button"
              disabled={sendingPathaoBulk}
              onClick={handleSmartBulkPathaoSend}
              style={{
                background: "linear-gradient(135deg, #e11d48 0%, #be123c 100%)",
                color: "#ffffff",
                border: "none",
                padding: "8px 16px",
                borderRadius: "8px",
                fontSize: "12.5px",
                fontWeight: "800",
                cursor: sendingPathaoBulk ? "not-allowed" : "pointer",
                boxShadow: "0 3px 10px rgba(225, 29, 72, 0.25)",
              }}
            >
              {sendingPathaoBulk
                ? "Pathao-তে পাঠানো হচ্ছে..."
                : selectedPathaoIds.length === 1
                ? "🐆 সিঙ্গেল অর্ডার Pathao-তে পাঠান (1টি)"
                : `📦 বাল্ক অর্ডার হিসেবে Pathao-তে পাঠান (${selectedPathaoIds.length}টি)`}
            </button>
          )}
        </div>
      )}

      {/* Orders List */}
      {loading ? (
        <div className="jt-orders-loading">Loading recent orders...</div>
      ) : filteredOrders.length === 0 ? (
        <div className="jt-orders-empty">
          <p>No orders found matching your filter.</p>
        </div>
      ) : (
        <div className="jt-orders-grid">
          {filteredOrders.map((order) => {
            const stColor = getStatusColor(order.status);

            return (
              <div
                key={order._id}
                className="jt-admin-order-card admin-card"
                style={{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }}
              >
                {/* Card Top: Order ID & Status Badge */}
                <div
                  className="jt-admin-order-head"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                  }}
                >
                  <div
                    className="jt-admin-order-meta"
                    style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}
                  >
                    {!isOrderDispatched(order) && order.status !== "Cancelled" && (
                      <input
                        type="checkbox"
                        checked={selectedPathaoIds.includes(order._id)}
                        onChange={() => toggleSelectOrder(order._id)}
                        title="সিঙ্গেল বা বাল্ক Pathao ডেলিভারির জন্য সিলেক্ট করুন"
                        style={{
                          width: "17px",
                          height: "17px",
                          accentColor: "#e11d48",
                          cursor: "pointer",
                        }}
                      />
                    )}
                    <span
                      className="jt-order-num-tag"
                      style={{
                        background: "#0f172a",
                        color: "#fff",
                        fontSize: "12px",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        fontWeight: "800",
                      }}
                    >
                      #{order.serial ? `${order.serial} | ` : ""}
                      {order.orderNumber || order._id}
                    </span>
                    <span className="jt-order-date" style={{ fontSize: "11px", color: "#64748b" }}>
                      {order.createdAt
                        ? new Date(order.createdAt).toLocaleDateString("bn-BD")
                        : "Recent"}
                    </span>
                  </div>

                  <span
                    className="jt-admin-status-badge"
                    style={{
                      background: stColor.bg,
                      color: stColor.color,
                      borderColor: stColor.border,
                      fontSize: "11px",
                      padding: "3px 8px",
                      borderRadius: "6px",
                      fontWeight: "800",
                    }}
                  >
                    {order.status}
                  </span>
                </div>

                {/* ⚠️ Warning Banner if Customer has Multiple Pending Orders */}
                {(order.isFlagged || (order.pendingOrdersCount && order.pendingOrdersCount > 0)) && order.status === "Pending" && (
                  <div
                    style={{
                      background: "#fff1f2",
                      border: "1px solid #fecdd3",
                      borderRadius: "8px",
                      padding: "10px 12px",
                      marginTop: "10px",
                      marginBottom: "6px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontSize: "20px", lineHeight: "1" }}>⚠️</span>
                      <div>
                        <strong style={{ color: "#be123c", fontSize: "12px", display: "block" }}>
                          সতর্কতা: এই নম্বরে পূর্বের {order.pendingOrdersCount || "একাধিক"}টি অর্ডার পেন্ডিং/প্রসেসিং আছে!
                        </strong>
                        <span style={{ color: "#9f1239", fontSize: "11px" }}>
                          {order.flagReason || "গ্রাহককে কল করে নিশ্চিত হন এবং কোনো ডুপ্লিকেট অর্ডার থাকলে Cancelled করুন।"}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchTerm(order.phone)}
                      style={{
                        background: "#e11d48",
                        color: "#fff",
                        border: "none",
                        borderRadius: "6px",
                        padding: "5px 10px",
                        fontSize: "11px",
                        fontWeight: "700",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "4px",
                      }}
                    >
                      🔍 এই গ্রাহকের সব অর্ডার
                    </button>
                  </div>
                )}

                {/* Customer Details Grid */}
                <div className="jt-admin-order-body">
                  <div className="jt-customer-info-box">
                    <h5>Customer Details</h5>
                    <p>
                      <strong>Name:</strong> {order.customerName}
                    </p>
                    <p>
                      <strong>Phone:</strong> {order.phone}
                    </p>
                    <p style={{ wordBreak: "break-word" }}>
                      <strong>Address:</strong> {order.address}
                    </p>
                    {order.note && (
                      <p className="jt-order-note" style={{ wordBreak: "break-word" }}>
                        <strong>Note:</strong> {order.note}
                      </p>
                    )}
                  </div>

                  {/* Items List */}
                  <div className="jt-order-items-box">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                      <h5 style={{ margin: 0 }}>Ordered Items</h5>
                      <span style={{ fontSize: "11px", color: "#15803d", fontWeight: "700" }}>✓ কেনার দাম ও লাভ সরাসরি দৃশ্যমান</span>
                    </div>

                    <div className="jt-order-items-table">
                      {order.items && order.items.length > 0 ? (
                        order.items.map((item, idx) => {
                          const costPrice = Number(item.purchasePrice || item.costAtSale || 0);
                          const unitPrice = Number(item.price) || 0;
                          const unitProfit = unitPrice - costPrice;
                          const qty = Number(item.quantity) || 1;

                          return (
                            <div
                              key={idx}
                              className="jt-order-item-row"
                              style={{ alignItems: "flex-start", padding: "8px 0", borderBottom: "1px solid #f1f5f9" }}
                            >
                              {/* Product Thumbnail & Details */}
                              <div style={{ display: "flex", alignItems: "flex-start", gap: "10px", flex: 1, minWidth: 0 }}>
                                {item.image ? (
                                  <img
                                    src={item.image}
                                    alt={item.productName}
                                    style={{ width: "38px", height: "38px", objectFit: "cover", borderRadius: "6px", border: "1px solid #e2e8f0", flexShrink: 0, marginTop: "2px" }}
                                  />
                                ) : (
                                  <div style={{ width: "38px", height: "38px", background: "#f1f5f9", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "16px", flexShrink: 0, marginTop: "2px" }}>
                                    🛍️
                                  </div>
                                )}

                                <div style={{ minWidth: 0, flex: 1 }}>
                                  <span className="jt-item-title" style={{ display: "block", fontWeight: "700", color: "#0f172a", wordBreak: "break-word", fontSize: "13px" }}>
                                    {item.productName || item.name}
                                  </span>

                                  {/* Clean, Non-Clipping Inline Badges */}
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center", marginTop: "4px" }}>
                                    <span style={{ background: "#dcfce7", color: "#15803d", fontSize: "11px", fontWeight: "800", padding: "1px 7px", borderRadius: "5px", border: "1px solid #bbf7d0" }}>
                                      💰 কেনা: ৳{costPrice}
                                    </span>
                                    <span style={{
                                      background: unitProfit >= 0 ? "#eff6ff" : "#fef2f2",
                                      color: unitProfit >= 0 ? "#1d4ed8" : "#dc2626",
                                      fontSize: "11px",
                                      fontWeight: "800",
                                      padding: "1px 7px",
                                      borderRadius: "5px",
                                      border: unitProfit >= 0 ? "1px solid #bfdbfe" : "1px solid #fecaca"
                                    }}>
                                      {unitProfit >= 0
                                        ? `📈 লাভ: +৳${unitProfit * qty}`
                                        : `⚠️ লস: -৳${Math.abs(unitProfit * qty)}`}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div style={{ textAlign: "right", marginLeft: "10px", flexShrink: 0 }}>
                                <span className="jt-item-qty" style={{ display: "block", fontSize: "12px", color: "#64748b" }}>
                                  {qty} × {unitPrice} Tk
                                </span>
                                <strong className="jt-item-total" style={{ fontSize: "13px", color: "#0f172a" }}>
                                  {qty * unitPrice} Tk
                                </strong>
                              </div>
                            </div>
                          );
                        })
                      ) : (
                        <p className="jt-no-items">No item details</p>
                      )}
                    </div>

                    <div className="jt-order-price-breakdown">
                      <div>
                        Subtotal: <span>{order.subtotal} Tk</span> | Delivery:{" "}
                        <span>{order.deliveryCharge} Tk</span>
                        {order.discount ? <span> | Discount: -{order.discount} Tk</span> : null}
                        {order.commission ? (
                          <span style={{ color: "#d97706", fontWeight: "700" }}>
                            {" "}
                            | 🔒 কমিশন: ৳{order.commission}
                            {order.commissionNote ? ` (${order.commissionNote})` : ""}
                          </span>
                        ) : null}
                      </div>
                      <div className="jt-grand-total">
                        Total Amount: <strong>{order.total} Tk (COD)</strong>
                      </div>

                      {/* Reseller Dropship Order Overview in Admin */}
                      {order.orderType === "reseller" && (
                        <div style={{
                          marginTop: "10px",
                          padding: "10px 12px",
                          background: "#fff1f2",
                          border: "1.5px solid #fecdd3",
                          borderRadius: "8px",
                          fontSize: "12px",
                          textAlign: "left"
                        }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                            <strong style={{ color: "#9f1239", display: "flex", alignItems: "center", gap: "4px" }}>
                              💼 রিসেলার ড্রপশিপ অর্ডার
                            </strong>
                            <span style={{
                              background: order.resellerDetails?.settledToWallet ? "#dcfce7" : "#ffedd5",
                              color: order.resellerDetails?.settledToWallet ? "#15803d" : "#c2410c",
                              padding: "2px 7px",
                              borderRadius: "4px",
                              fontWeight: "800",
                              fontSize: "10px"
                            }}>
                              {order.resellerDetails?.settledToWallet ? "✅ প্রফিট ওয়ালেটে ক্রেডিট হয়েছে" : "⏳ Delivered হলে ওয়ালেটে ঢুকবে"}
                            </span>
                          </div>

                          <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", color: "#334155", fontSize: "12px" }}>
                            <span>কুরিয়ার কালেকশন (COD): <strong style={{ color: "#0f172a" }}>৳{order.resellerDetails?.customerCodAmount || order.total}</strong></span>
                            <span>রিসেলার কেনা রেট: <strong>৳{order.resellerDetails?.baseCost || order.subtotal}</strong></span>
                            <span>বেস ডেলিভারি: <strong>৳{order.resellerDetails?.deliveryFee ?? order.deliveryCharge}</strong></span>
                            {((order.courierDetails?.pathaoTotalCharge || 0) > 0 || (order.resellerDetails?.pathaoDeliveryFee || 0) > 0) && (
                              <span>
                                Pathao চার্জ:{" "}
                                <strong>
                                  ৳{order.courierDetails?.pathaoDeliveryFee ?? order.resellerDetails?.pathaoDeliveryFee ?? 0} + ৳{order.courierDetails?.pathaoCodFee ?? order.resellerDetails?.pathaoCodFee ?? 0} (COD 1%)
                                  {order.courierDetails?.chargedWeightKg ? ` • ${order.courierDetails.chargedWeightKg}kg` : ""}
                                </strong>
                              </span>
                            )}
                            {(order.resellerDetails?.extraCourierFee || 0) > 0 && (
                              <span style={{ color: "#dc2626", background: "#fef2f2", padding: "1px 6px", borderRadius: "4px", border: "1px solid #fecaca", fontWeight: "800" }}>
                                বাড়তি কাটা: -৳{order.resellerDetails.extraCourierFee}
                              </span>
                            )}
                            <span>
                              রিসেলার লাভ:{" "}
                              <strong style={{ color: "#16a34a" }}>
                                ৳{order.resellerDetails?.resellerProfit || 0}
                              </strong>
                              {(order.resellerDetails?.extraCourierFee || 0) > 0 && (
                                <span style={{ color: "#64748b", fontSize: "11px" }}>
                                  {" "}(মূল: ৳{order.resellerDetails?.grossProfit || ((order.resellerDetails?.resellerProfit || 0) + (order.resellerDetails?.extraCourierFee || 0))})
                                </span>
                              )}
                            </span>
                          </div>

                          {(order.resellerDetails?.storeName || order.resellerDetails?.storePhone || order.resellerDetails?.resellerName) && (
                            <div style={{ marginTop: "6px", paddingTop: "6px", borderTop: "1px dashed #fecdd3", fontSize: "11px", color: "#64748b" }}>
                              {order.resellerDetails?.storeName && <span>🏪 শপ/পেইজ: <strong style={{ color: "#0f172a" }}>{order.resellerDetails.storeName}</strong> </span>}
                              {order.resellerDetails?.storePhone && <span> | হেল্পলাইন: <strong>{order.resellerDetails.storePhone}</strong> </span>}
                              {order.resellerDetails?.resellerName && <span> | রিসেলার: <strong>{order.resellerDetails.resellerName}</strong></span>}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Actions Row */}
                <div
                  className="jt-admin-order-footer"
                  style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}
                >
                  <div className="jt-status-select-wrap">
                    <label>Status:</label>
                    <select
                      value={order.status}
                      disabled={updatingId === order._id}
                      onChange={(e) => updateStatus(order._id, e.target.value)}
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="jt-status-select-wrap">
                    <label>কে পাঠাচ্ছে (হিসাব):</label>
                    <select
                      value={
                        (order.shippedBy || "").toLowerCase() === "arif" ||
                        (order.shippedBy || "").toLowerCase() === "partner"
                          ? "Arif"
                          : "Jisan"
                      }
                      disabled={updatingId === order._id}
                      onChange={(e) => updateShippedBy(order._id, e.target.value)}
                      style={{
                        padding: "7px 10px",
                        borderRadius: "8px",
                        border: "1px solid",
                        borderColor:
                          (order.shippedBy || "").toLowerCase() === "arif" ||
                          (order.shippedBy || "").toLowerCase() === "partner"
                            ? "#8b5cf6"
                            : "#0284c7",
                        fontSize: "12px",
                        fontWeight: "700",
                        color:
                          (order.shippedBy || "").toLowerCase() === "arif" ||
                          (order.shippedBy || "").toLowerCase() === "partner"
                            ? "#7c3aed"
                            : "#0369a1",
                        background: "#ffffff",
                        cursor: "pointer",
                      }}
                    >
                      <option value="Jisan">👑 জিসান (Jisan)</option>
                      <option value="Arif">🤝 আরিফ (Arif)</option>
                    </select>
                  </div>

                  {/* ✅ One-Click Quick Confirm Button */}
                  {order.status === "Pending" && (
                    <button
                      type="button"
                      disabled={updatingId === order._id}
                      onClick={() => updateStatus(order._id, "Confirmed")}
                      style={{
                        background: "#16a34a",
                        color: "#ffffff",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "6px",
                        fontWeight: "700",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "5px",
                        fontSize: "12px",
                      }}
                      title="অর্ডারটি সরাসরি Confirmed করুন"
                    >
                      {updatingId === order._id ? "Updating..." : "✅ Confirm"}
                    </button>
                  )}

                  {/* 🐆 Pathao Courier 1-Click Booking or Tracking Badge */}
                  {isOrderDispatched(order) ? (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        background: "#fff1f2",
                        border: "1.5px solid #fda4af",
                        padding: "5px 10px",
                        borderRadius: "8px",
                      }}
                    >
                      <span style={{ fontSize: "14px" }}>
                        {order.courierDetails?.courierStatus === "bulk_queued" ? "📦" : "🐆"}
                      </span>
                      <div>
                        <div style={{ fontSize: "10px", color: "#be123c", fontWeight: "800", textTransform: "uppercase" }}>
                          {order.courierDetails?.courierName || "Pathao"}
                          {order.courierDetails?.courierStatus ? ` • ${order.courierDetails.courierStatus}` : ""}
                        </div>
                        <div style={{ fontSize: "12px", fontWeight: "900", color: "#881337", fontFamily: "monospace" }}>
                          {order.courierDetails?.trackingCode ||
                            order.courierDetails?.consignmentId ||
                            "Bulk Order Queued"}
                        </div>
                      </div>
                      {(order.courierDetails?.consignmentId || order.courierDetails?.trackingCode) && (
                        <>
                          {(!order.courierDetails?.courierName ||
                            order.courierDetails.courierName === "Pathao") && (
                            <button
                              type="button"
                              disabled={syncingPathaoId === order._id}
                              onClick={() => handleSyncPathaoStatus(order)}
                              style={{
                                background: "#ffffff",
                                color: "#be123c",
                                border: "1px solid #fda4af",
                                padding: "4px 7px",
                                borderRadius: "6px",
                                fontSize: "11px",
                                fontWeight: "800",
                                cursor: "pointer",
                              }}
                              title="Pathao থেকে লাইভ স্ট্যাটাস সিঙ্ক করুন"
                            >
                              {syncingPathaoId === order._id ? "⏳" : "🔄"}
                            </button>
                          )}
                          <a
                            href={
                              order.courierDetails?.courierName === "Steadfast"
                                ? `https://steadfast.com.bd/t/${order.courierDetails.trackingCode}`
                                : `https://merchant.pathao.com/tracking?consignment_id=${encodeURIComponent(
                                    order.courierDetails.consignmentId || order.courierDetails.trackingCode
                                  )}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              background: "#e11d48",
                              color: "#ffffff",
                              padding: "4px 8px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: "800",
                              textDecoration: "none",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                              marginLeft: "2px",
                            }}
                            title="Pathao লাইভ ট্র্যাকিং পেজ দেখুন"
                          >
                            🔍 ট্র্যাক ↗
                          </a>
                        </>
                      )}
                    </div>
                  ) : order.status !== "Cancelled" && (
                    <button
                      type="button"
                      disabled={sendingPathaoId === order._id}
                      onClick={() => handleOpenPathaoModal(order)}
                      style={{
                        background: "linear-gradient(135deg, #e11d48 0%, #be123c 100%)",
                        color: "#ffffff",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "6px",
                        fontWeight: "800",
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "12px",
                        boxShadow: "0 2px 6px rgba(225, 29, 72, 0.25)",
                      }}
                      title="সরাসরি Pathao কুরিয়ারে সিঙ্গেল অর্ডার বুক করুন"
                    >
                      {sendingPathaoId === order._id ? "বুকিং হচ্ছে..." : "🐆 Pathao-তে পাঠান"}
                    </button>
                  )}

                  {/* 🐆 Courier Fee / Weight Edit Button */}
                  <button
                    type="button"
                    onClick={() => handleOpenFeeModal(order)}
                    style={{
                      background: "#fff1f2",
                      color: "#be123c",
                      border: "1px solid #fecdd3",
                      padding: "7px 11px",
                      borderRadius: "6px",
                      fontWeight: "800",
                      fontSize: "12px",
                      cursor: "pointer",
                    }}
                    title="Pathao ওজন, ডেলিভারি চার্জ ও 1% COD ফি এডিট করুন"
                  >
                    ⚖️ কুরিয়ার চার্জ
                  </button>

                  {/* ✏️ Edit Order / Invoice Button */}
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(order)}
                    style={{
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      padding: "8px 14px",
                      borderRadius: "6px",
                      fontWeight: "700",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "12px",
                    }}
                  >
                    ✏️ Edit Order
                  </button>

                  {/* 📥 One-Click PDF Download Button (Same as Client) */}
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(order)}
                    style={{
                      background: "#e11d48",
                      color: "#ffffff",
                      border: "none",
                      padding: "8px 14px",
                      borderRadius: "6px",
                      fontWeight: "700",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "12px",
                    }}
                  >
                    📥 Download PDF
                  </button>

                  {/* 🖨️ Print Invoice Button (with Offline QR) */}
                  <button
                    type="button"
                    onClick={() => handlePrintInvoice(order)}
                    style={{
                      background: "#0f172a",
                      color: "#ffffff",
                      border: "none",
                      padding: "8px 14px",
                      borderRadius: "6px",
                      fontWeight: "700",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      fontSize: "12px",
                    }}
                  >
                    🖨️ Print
                  </button>

                  <button
                    type="button"
                    className="jt-delete-order-btn"
                    disabled={updatingId === order._id}
                    onClick={() => deleteOrder(order._id)}
                    style={{ fontSize: "12px", padding: "8px 12px" }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ======================================================== */}
      {/* ✏️ ORDER & INVOICE EDIT MODAL (WITH COST PRICE HOVER)    */}
      {/* ======================================================== */}
      {editingOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            overflowY: "auto",
          }}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "850px",
              maxHeight: "92vh",
              overflowY: "auto",
              boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: "#f8fafc",
                borderTopLeftRadius: "16px",
                borderTopRightRadius: "16px",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "18px", color: "#0f172a", fontWeight: "800" }}>
                  ✏️ ইনভয়েস ও অর্ডার এডিট (Invoice & Order Edit)
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                  অর্ডার নং: <strong>#{editingOrder.orderNumber || editingOrder._id}</strong> · পরিচিতদের কমে দিতে চাইলে পণ্যের দাম সহজে পরিবর্তন করুন
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                style={{
                  background: "#e2e8f0",
                  border: "none",
                  borderRadius: "50%",
                  width: "32px",
                  height: "32px",
                  cursor: "pointer",
                  fontWeight: "bold",
                  fontSize: "16px",
                  color: "#475569",
                }}
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "20px" }}>
              {/* Customer Details Row */}
              <div>
                <h4 style={{ margin: "0 0 10px", fontSize: "14px", color: "#0f172a" }}>👤 গ্রাহক ও ডেলিভারি তথ্য</h4>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "10px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                      কাস্টমারের নাম
                    </label>
                    <input
                      type="text"
                      value={editingOrder.customerName || ""}
                      onChange={(e) => setEditingOrder({ ...editingOrder, customerName: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                      ফোন নম্বর
                    </label>
                    <input
                      type="text"
                      value={editingOrder.phone || ""}
                      onChange={(e) => setEditingOrder({ ...editingOrder, phone: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                      জেলা / লোকেশন
                    </label>
                    <input
                      type="text"
                      value={editingOrder.district || ""}
                      onChange={(e) => setEditingOrder({ ...editingOrder, district: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                    />
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                      অর্ডার স্ট্যাটাস
                    </label>
                    <select
                      value={editingOrder.status}
                      onChange={(e) => setEditingOrder({ ...editingOrder, status: e.target.value })}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px", background: "#fff" }}
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ marginTop: "10px" }}>
                  <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                    সম্পূর্ণ ঠিকানা
                  </label>
                  <input
                    type="text"
                    value={editingOrder.address || ""}
                    onChange={(e) => setEditingOrder({ ...editingOrder, address: e.target.value })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />
                </div>
              </div>

              {/* Products & Pricing Section (With Cost Tooltips) */}
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: "14px", color: "#0f172a" }}>
                      🛍️ অর্ডারের পণ্য ও দাম নির্ধারণ
                    </h4>
                    <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#15803d", fontWeight: "600" }}>
                      💡 পণ্যের ছবি বা নামের ওপর মাউস রাখলে কেনার দাম (Cost Price) দেখতে পাবেন
                    </p>
                  </div>
                </div>

                {/* Items Table in Modal */}
                <div style={{ border: "1px solid #e2e8f0", borderRadius: "10px", overflow: "hidden", background: "#f8fafc" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                    <thead>
                      <tr style={{ background: "#0f172a", color: "#fff", textAlign: "left" }}>
                        <th style={{ padding: "10px 12px" }}>পণ্য (মাউস রাখুন)</th>
                        <th style={{ padding: "10px 12px", width: "120px" }}>বিক্রয় মূল্য (Tk)</th>
                        <th style={{ padding: "10px 12px", width: "80px", textAlign: "center" }}>পরিমাণ</th>
                        <th style={{ padding: "10px 12px", width: "110px", textAlign: "right" }}>মোট (Tk)</th>
                        <th style={{ padding: "10px 12px", width: "50px", textAlign: "center" }}>বাদ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {editingOrder.items.map((item, idx) => {
                        const costPrice = Number(item.purchasePrice || item.costAtSale || 0);
                        const unitProfit = Number(item.price) - costPrice;
                        const rowTotal = (Number(item.price) || 0) * (Number(item.quantity) || 1);

                        return (
                          <tr key={idx} style={{ borderBottom: "1px solid #e2e8f0", background: idx % 2 === 0 ? "#fff" : "#fafafa" }}>
                            {/* Product Name & Photo with permanent inline details */}
                            <td style={{ padding: "10px 12px" }}>
                              <div style={{ display: "flex", alignItems: "flex-start", gap: "10px" }}>
                                {item.image ? (
                                  <img
                                    src={item.image}
                                    alt={item.productName}
                                    style={{ width: "38px", height: "38px", objectFit: "cover", borderRadius: "6px", border: "1px solid #cbd5e1", flexShrink: 0, marginTop: "2px" }}
                                  />
                                ) : (
                                  <div style={{ width: "38px", height: "38px", background: "#e2e8f0", borderRadius: "6px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "16px", flexShrink: 0, marginTop: "2px" }}>
                                    🧴
                                  </div>
                                )}
                                <div>
                                  <div style={{ fontWeight: "700", color: "#0f172a", fontSize: "13px" }}>
                                    {item.productName}
                                  </div>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "4px" }}>
                                    <span style={{ background: "#dcfce7", color: "#15803d", fontSize: "11px", fontWeight: "800", padding: "1px 6px", borderRadius: "4px", border: "1px solid #bbf7d0" }}>
                                      💰 কেনা দাম: ৳{costPrice}
                                    </span>
                                    <span style={{ background: "#f1f5f9", color: "#475569", fontSize: "11px", fontWeight: "700", padding: "1px 6px", borderRadius: "4px" }}>
                                      🏷️ রেগুলার: ৳{item.originalPrice || item.price}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Price Input with Live Margin Info */}
                            <td style={{ padding: "10px 12px" }}>
                              <input
                                type="number"
                                min="0"
                                value={item.price}
                                onChange={(e) => handleItemPriceChange(idx, e.target.value)}
                                style={{
                                  width: "100%",
                                  padding: "6px 8px",
                                  borderRadius: "6px",
                                  border: unitProfit < 0 ? "2px solid #ef4444" : "1px solid #cbd5e1",
                                  fontWeight: "700",
                                  fontSize: "13px",
                                }}
                              />
                              <div style={{ fontSize: "10px", marginTop: "3px", fontWeight: "700" }}>
                                {unitProfit > 0 ? (
                                  <span style={{ color: "#16a34a" }}>লাভ: +৳{unitProfit}</span>
                                ) : unitProfit === 0 ? (
                                  <span style={{ color: "#64748b" }}>০ লাভ (কেনা দাম)</span>
                                ) : (
                                  <span style={{ color: "#dc2626" }}>⚠️ লস: -৳{Math.abs(unitProfit)}</span>
                                )}
                              </div>
                            </td>

                            {/* Quantity Input */}
                            <td style={{ padding: "10px 12px", textAlign: "center" }}>
                              <input
                                type="number"
                                min="1"
                                max="100"
                                value={item.quantity}
                                onChange={(e) => handleItemQtyChange(idx, e.target.value)}
                                style={{
                                  width: "55px",
                                  padding: "6px 6px",
                                  borderRadius: "6px",
                                  border: "1px solid #cbd5e1",
                                  textAlign: "center",
                                  fontWeight: "700",
                                  fontSize: "13px",
                                }}
                              />
                            </td>

                            {/* Row Total */}
                            <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: "800", color: "#0f172a" }}>
                              ৳{rowTotal.toLocaleString()}
                            </td>

                            {/* Delete Button */}
                            <td style={{ padding: "10px 12px", textAlign: "center" }}>
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(idx)}
                                title="পণ্যটি বাদ দিন"
                                style={{
                                  background: "#fee2e2",
                                  color: "#dc2626",
                                  border: "none",
                                  borderRadius: "6px",
                                  width: "28px",
                                  height: "28px",
                                  cursor: "pointer",
                                  fontWeight: "bold",
                                }}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Add Additional Product Search */}
                <div style={{ marginTop: "12px", position: "relative" }}>
                  <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                    ➕ এই অর্ডারে নতুন কোনো পণ্য যুক্ত করতে চাইলে সার্চ করুন:
                  </label>
                  <input
                    type="text"
                    placeholder="প্রোডাক্টের নাম লিখে সার্চ করুন..."
                    value={productSearchQuery}
                    onChange={(e) => handleSearchProducts(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: "6px",
                      border: "1px dashed #94a3b8",
                      fontSize: "13px",
                      background: "#fff",
                    }}
                  />

                  {/* Search Results Dropdown */}
                  {productSearchResults.length > 0 && (
                    <div
                      style={{
                        position: "absolute",
                        top: "100%",
                        left: 0,
                        right: 0,
                        zIndex: 1200,
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        boxShadow: "0 8px 20px rgba(0,0,0,0.15)",
                        maxHeight: "220px",
                        overflowY: "auto",
                        marginTop: "4px",
                      }}
                    >
                      {productSearchResults.map((prod) => (
                        <div
                          key={prod._id}
                          onClick={() => handleAddProductToOrder(prod)}
                          style={{
                            padding: "8px 12px",
                            borderBottom: "1px solid #f1f5f9",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            cursor: "pointer",
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                          onMouseLeave={(e) => (e.currentTarget.style.background = "#fff")}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {prod.image && (
                              <img src={prod.image} alt="" style={{ width: "28px", height: "28px", borderRadius: "4px", objectFit: "cover" }} />
                            )}
                            <span style={{ fontSize: "13px", fontWeight: "600", color: "#0f172a" }}>{prod.name}</span>
                          </div>
                          <div style={{ textAlign: "right", fontSize: "12px" }}>
                            <span style={{ color: "#16a34a", fontWeight: "700" }}>কেনার দাম: ৳{prod.purchasePrice || 0}</span> |{" "}
                            <strong style={{ color: "#e11d48" }}>৳{prod.offerPrice || prod.originalPrice}</strong>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Delivery Fee, Discount & Financial Summary */}
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  borderRadius: "12px",
                  padding: "16px",
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                  gap: "16px",
                  alignItems: "center",
                }}
              >
                <div>
                  <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                    🚚 ডেলিভারি চার্জ (Tk):
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editingOrder.deliveryCharge ?? 0}
                    onChange={(e) => setEditingOrder({ ...editingOrder, deliveryCharge: Number(e.target.value) || 0 })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px", fontWeight: "700" }}
                  />
                  <span style={{ fontSize: "10px", color: "#64748b" }}>কাছের মানুষ হলে ডেলিভারি 0 Tk করে দিতে পারেন</span>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "11px", fontWeight: "700", color: "#475569", marginBottom: "4px" }}>
                    🎁 অতিরিক্ত ডিসকাউন্ট (Tk):
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editingOrder.discount ?? 0}
                    onChange={(e) => setEditingOrder({ ...editingOrder, discount: Number(e.target.value) || 0 })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "13px", fontWeight: "700" }}
                  />
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                    <label style={{ fontSize: "11px", fontWeight: "700", color: "#b45309" }}>
                      🤝 বিক্রয় কমিশন (Tk):
                    </label>
                    <span style={{ fontSize: "10px", color: "#dc2626", fontWeight: "700", background: "#fef2f2", padding: "1px 6px", borderRadius: "4px", border: "1px solid #fecaca" }}>
                      🔒 ইনভয়েসে প্রিন্ট হবে না
                    </span>
                  </div>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={editingOrder.commission ?? 0}
                    onChange={(e) => setEditingOrder({ ...editingOrder, commission: Number(e.target.value) || 0 })}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: "6px", border: "1.5px solid #fcd34d", background: "#fffbeb", fontSize: "13px", fontWeight: "700", color: "#92400e" }}
                  />
                  <input
                    type="text"
                    placeholder="কার কমিশন / নোট (যেমন: করিম ভাই / ৫%)"
                    value={editingOrder.commissionNote || ""}
                    onChange={(e) => setEditingOrder({ ...editingOrder, commissionNote: e.target.value })}
                    style={{ width: "100%", marginTop: "6px", padding: "6px 10px", borderRadius: "6px", border: "1px solid #cbd5e1", fontSize: "12px" }}
                  />
                </div>

                {/* Calculation Summary Box */}
                <div
                  style={{
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    padding: "10px 14px",
                    fontSize: "12px",
                    lineHeight: "1.6",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>সাব-টোটাল:</span>
                    <strong>৳{editSubtotal.toLocaleString()}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span>ডেলিভারি চার্জ:</span>
                    <span>+৳{(Number(editingOrder.deliveryCharge) || 0).toLocaleString()}</span>
                  </div>
                  {(Number(editingOrder.discount) || 0) > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#e11d48" }}>
                      <span>ডিসকাউন্ট:</span>
                      <span>-৳{(Number(editingOrder.discount) || 0).toLocaleString()}</span>
                    </div>
                  )}
                  {(Number(editingOrder.commission) || 0) > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", color: "#d97706", fontWeight: "600" }}>
                      <span>কমিশন খরচ (গোপন):</span>
                      <span>-৳{(Number(editingOrder.commission) || 0).toLocaleString()}</span>
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      borderTop: "1px solid #e2e8f0",
                      paddingTop: "4px",
                      marginTop: "4px",
                      fontSize: "14px",
                      fontWeight: "800",
                      color: "#0f172a",
                    }}
                  >
                    <span>মোট প্রদেয়:</span>
                    <span style={{ color: "#e11d48" }}>৳{editTotal.toLocaleString()}</span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      marginTop: "4px",
                      fontSize: "11px",
                      color: editProfit >= 0 ? "#16a34a" : "#dc2626",
                      fontWeight: "700",
                    }}
                  >
                    <span>এই অর্ডারে আপনার নিট লাভ:</span>
                    <span>{editProfit >= 0 ? `+৳${editProfit.toLocaleString()}` : `-৳${Math.abs(editProfit).toLocaleString()} (লস)`}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div
              style={{
                padding: "16px 20px",
                borderTop: "1px solid #e2e8f0",
                display: "flex",
                justifyContent: "flex-end",
                gap: "10px",
                background: "#f8fafc",
                borderBottomLeftRadius: "16px",
                borderBottomRightRadius: "16px",
              }}
            >
              <button
                type="button"
                onClick={() => setEditingOrder(null)}
                disabled={savingEdit}
                style={{
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "1px solid #cbd5e1",
                  background: "#fff",
                  color: "#475569",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                বাতিল (Cancel)
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                disabled={savingEdit}
                style={{
                  padding: "10px 22px",
                  borderRadius: "8px",
                  border: "none",
                  background: "#2563eb",
                  color: "#ffffff",
                  fontWeight: "800",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                {savingEdit ? "সেভ হচ্ছে..." : "💾 Save Changes & Update Invoice"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🐆 PATHAO COURIER ONE-CLICK SINGLE DISPATCH MODAL */}
      {pathaoModalOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 99999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
          }}
          onClick={() => setPathaoModalOrder(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "540px",
              width: "100%",
              padding: "24px",
              boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.15)",
              border: "1.5px solid #fda4af",
              maxHeight: "92vh",
              overflowY: "auto",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", borderBottom: "1px solid #f1f5f9", paddingBottom: "12px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <span style={{ fontSize: "24px" }}>🐆</span>
                <div>
                  <h3 style={{ margin: 0, fontSize: "17px", fontWeight: "900", color: "#9f1239" }}>
                    Pathao Courier সিঙ্গেল পার্সেল বুকিং
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                    Store #516414 • অর্ডার #{pathaoModalOrder.orderNumber || pathaoModalOrder._id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPathaoModalOrder(null)}
                style={{ background: "none", border: "none", fontSize: "20px", cursor: "pointer", color: "#94a3b8" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleConfirmPathaoSend}>
              {/* Recipient Details Preview Card */}
              <div style={{ background: "#f8fafc", borderRadius: "12px", padding: "12px 14px", border: "1px solid #e2e8f0", marginBottom: "14px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", fontSize: "13px" }}>
                  <div>
                    <span style={{ color: "#64748b", fontWeight: "700" }}>👤 নাম: </span>
                    <strong style={{ color: "#0f172a" }}>{pathaoModalOrder.customerName}</strong>
                  </div>
                  <div>
                    <span style={{ color: "#64748b", fontWeight: "700" }}>📞 মোবাইল: </span>
                    <strong style={{ color: "#0f172a", fontFamily: "monospace", fontSize: "14px" }}>{pathaoModalOrder.phone}</strong>
                  </div>
                </div>
              </div>

              {/* Single-Line Editable Delivery Address */}
              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  📍 ডেলিভারি ঠিকানা (এক লাইনে — Pathao অটো এরিয়া বুঝে নেবে):
                </label>
                <input
                  type="text"
                  value={pathaoForm.address}
                  onChange={(e) => setPathaoForm({ ...pathaoForm, address: e.target.value })}
                  required
                  minLength={8}
                  placeholder="বাসা, রোড, এলাকা, থানা, জেলা — এক লাইনে লিখুন"
                  style={{
                    width: "100%",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "13px",
                    color: "#0f172a",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {/* COD Amount & Weight */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "14px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                    💵 COD Amount (Tk):
                  </label>
                  <input
                    type="number"
                    value={pathaoForm.codAmount}
                    onChange={(e) => setPathaoForm({ ...pathaoForm, codAmount: e.target.value })}
                    required
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "15px",
                      fontWeight: "900",
                      color: "#0f172a",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "12.5px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                    ⚖️ ওজন (KG):
                  </label>
                  <select
                    value={pathaoForm.itemWeight}
                    onChange={(e) => setPathaoForm({ ...pathaoForm, itemWeight: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1.5px solid #cbd5e1",
                      fontSize: "13.5px",
                      fontWeight: "700",
                      color: "#0f172a",
                      boxSizing: "border-box",
                      background: "#ffffff",
                    }}
                  >
                    <option value="0.5">0.5 kg (Standard)</option>
                    <option value="1">1.0 kg</option>
                    <option value="1.5">1.5 kg</option>
                    <option value="2">2.0 kg</option>
                    <option value="3">3.0 kg</option>
                    <option value="5">5.0 kg</option>
                  </select>
                </div>
              </div>

              {/* Delivery Note Input */}
              <div style={{ marginBottom: "18px" }}>
                <label style={{ display: "block", fontSize: "12.5px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  📝 ডেলিভারি নোট (Pathao রাইডারের জন্য):
                </label>
                <input
                  type="text"
                  value={pathaoForm.note}
                  onChange={(e) => setPathaoForm({ ...pathaoForm, note: e.target.value })}
                  placeholder="যেমন: LIORA Authentic Products - কল দিয়ে ডেলিভারি দিন"
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1.5px solid #cbd5e1",
                    fontSize: "13px",
                    color: "#0f172a",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              {/* Actions */}
              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setPathaoModalOrder(null)}
                  style={{
                    padding: "10px 18px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1",
                    background: "#f8fafc",
                    color: "#475569",
                    fontWeight: "700",
                    fontSize: "13px",
                    cursor: "pointer",
                  }}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={sendingPathaoId === pathaoModalOrder._id}
                  style={{
                    padding: "10px 22px",
                    borderRadius: "8px",
                    border: "none",
                    background: "linear-gradient(135deg, #e11d48 0%, #be123c 100%)",
                    color: "#ffffff",
                    fontWeight: "900",
                    fontSize: "13.5px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    boxShadow: "0 4px 12px rgba(225, 29, 72, 0.3)",
                  }}
                >
                  {sendingPathaoId === pathaoModalOrder._id ? "বুকিং হচ্ছে..." : "🚀 নিশ্চিত করুন ও Pathao-তে পাঠান"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ⚖️ Pathao Courier Weight & Fee Adjustment Modal */}
      {feeModalOrder && (
        <div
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
          }}
          onClick={() => setFeeModalOrder(null)}
        >
          <div
            style={{
              background: "#ffffff",
              borderRadius: "16px",
              maxWidth: "460px",
              width: "100%",
              padding: "22px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.35)",
              border: "2px solid #fda4af",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9", paddingBottom: "12px", marginBottom: "14px" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "17px", fontWeight: "900", color: "#0f172a" }}>
                  ⚖️ Pathao চার্জ ও ওজন এডিট
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                  অর্ডার #{feeModalOrder.orderNumber} ({feeModalOrder.orderType === "reseller" ? "রিসেলার" : "রেগুলার/হোলসেল"}) • COD: ৳
                  {feeModalOrder.orderType === "reseller"
                    ? (feeModalOrder.resellerDetails?.customerCodAmount || feeModalOrder.total)
                    : feeModalOrder.total}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeeModalOrder(null)}
                style={{ background: "#f1f5f9", border: "none", borderRadius: "8px", width: "30px", height: "30px", cursor: "pointer", fontWeight: "900" }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveCourierFee} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  পার্সেলের ওজন (Weight kg)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={feeForm.chargedWeightKg}
                  onChange={(e) => setFeeForm((p) => ({ ...p, chargedWeightKg: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  Pathao ডেলিভারি চার্জ (৳)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={feeForm.pathaoDeliveryFee}
                  onChange={(e) => setFeeForm((p) => ({ ...p, pathaoDeliveryFee: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box" }}
                  required
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "12px", fontWeight: "800", color: "#334155", marginBottom: "4px" }}>
                  Pathao COD 1% ফি (৳)
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={feeForm.pathaoCodFee}
                  onChange={(e) => setFeeForm((p) => ({ ...p, pathaoCodFee: e.target.value }))}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: "8px", border: "1.5px solid #cbd5e1", fontSize: "13.5px", boxSizing: "border-box" }}
                  required
                />
              </div>

              <div style={{ background: "#fff1f2", border: "1px solid #fecdd3", padding: "10px 12px", borderRadius: "8px", fontSize: "12px", color: "#334155" }}>
                {(() => {
                  const totalP = Math.round(Number(feeForm.pathaoDeliveryFee || 0) + Number(feeForm.pathaoCodFee || 0));
                  const baseD = Number(
                    feeModalOrder.orderType === "reseller"
                      ? (feeModalOrder.resellerDetails?.deliveryFee ?? feeModalOrder.deliveryCharge ?? 0)
                      : (feeModalOrder.deliveryCharge || 0)
                  );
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

              <div style={{ display: "flex", gap: "10px", justifyContent: "flex-end", marginTop: "6px" }}>
                <button
                  type="button"
                  onClick={() => setFeeModalOrder(null)}
                  style={{ padding: "9px 16px", borderRadius: "8px", border: "1px solid #cbd5e1", background: "#f8fafc", cursor: "pointer", fontWeight: "700" }}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={savingFee}
                  style={{ padding: "9px 18px", borderRadius: "8px", border: "none", background: "#be123c", color: "#fff", cursor: "pointer", fontWeight: "900" }}
                >
                  {savingFee ? "সেভ হচ্ছে..." : "💾 সেভ ও সিঙ্ক করুন"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}