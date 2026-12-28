"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import MobileBottomNav from "@/components/MobileBottomNav";
import { useAuth, getIdToken } from "@/components/AuthProvider";
import { API_BASE_URL, getImageUrl } from "@/lib/api";
import { downloadPayoutReceiptPdf } from "@/lib/payoutReceiptPdf";

export default function ResellerPage() {
  const { user, role, isReseller, isAdmin, profile } = useAuth();

  const [walletData, setWalletData] = useState({
    walletBalance: 0,
    resellerStoreName: "",
    resellerStorePhone: "",
    ordersCount: 0,
    pendingProfit: 0,
    totalEarned: 0,
    totalPaid: 0,
    paidCount: 0,
    pendingWithdrawalAmount: 0,
    orders: [],
    payoutInvoices: [],
    ledger: [],
  });
  const [loadingWallet, setLoadingWallet] = useState(true);
  const [orderEarningsFilter, setOrderEarningsFilter] = useState("all"); // 'all' | 'due' | 'paid' | 'upcoming'
  const [selectedInvoiceModal, setSelectedInvoiceModal] = useState(null);
  const [selectedOrderModal, setSelectedOrderModal] = useState(null); // Pathao-style Order Fee Breakdown Modal

  // Products for dropship order builder
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [productSearch, setProductSearch] = useState("");

  // Dropship Order Form State
  const [dropshipForm, setDropshipForm] = useState({
    customerName: "",
    phone: "",
    district: "Dhaka",
    address: "",
    note: "",
    customerCodAmount: "",
    qty: 1,
  });
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [orderError, setOrderError] = useState("");

  // Payout Request Modal State (Order-Selection based so Reseller cannot enter arbitrary fake amount)
  const [isPayoutModalOpen, setIsPayoutModalOpen] = useState(false);
  const [selectedPayoutOrderIds, setSelectedPayoutOrderIds] = useState([]);
  const [payoutForm, setPayoutForm] = useState({
    payoutMethod: "bKash",
    payoutAccount: "",
    note: "",
  });
  const [submittingPayout, setSubmittingPayout] = useState(false);
  const [payoutSuccess, setPayoutSuccess] = useState("");
  const [payoutError, setPayoutError] = useState("");

  // Unpaid Delivered orders eligible for payout request
  const eligiblePayoutOrders = useMemo(() => {
    const lockedSet = new Set((walletData.lockedOrderIds || []).map(String));
    return (walletData.orders || []).filter((ord) => {
      const rd = ord.resellerDetails || {};
      const ps = rd.payoutStatus || "pending_delivery";
      const isSettled = ord.status === "Delivered" || Boolean(rd.settledToWallet);
      const isNotCancelled = ord.status !== "Cancelled";
      const isNotPaid = ps !== "invoiced" && !rd.payoutInvoiceId;
      const isNotLocked = !lockedSet.has(String(ord._id)) && !rd.isPendingWithdrawal;
      return isNotCancelled && isSettled && isNotPaid && isNotLocked && (Number(rd.resellerProfit || 0) > 0);
    });
  }, [walletData.orders, walletData.lockedOrderIds]);

  const selectedPayoutTotal = useMemo(() => {
    const selSet = new Set(selectedPayoutOrderIds.map(String));
    return eligiblePayoutOrders
      .filter((o) => selSet.has(String(o._id)))
      .reduce((sum, o) => sum + Math.max(0, Number(o.resellerDetails?.resellerProfit || 0)), 0);
  }, [eligiblePayoutOrders, selectedPayoutOrderIds]);

  const openPayoutModal = () => {
    setPayoutError("");
    setSelectedPayoutOrderIds(eligiblePayoutOrders.map((o) => String(o._id)));
    setIsPayoutModalOpen(true);
  };

  // Application Form for Non-Resellers
  const [applyForm, setApplyForm] = useState({
    storeName: "",
    name: "",
    email: "",
    phone: "",
    fbPageLink: "",
    note: "",
  });
  const [applying, setApplying] = useState(false);
  const [applyDone, setApplyDone] = useState(false);
  const [applyErr, setApplyErr] = useState("");

  const isApproved = (isReseller || isAdmin) && profile?.status !== "suspended";

  // Load Reseller Wallet & Orders
  const loadWallet = async () => {
    try {
      setLoadingWallet(true);
      const token = await getIdToken();
      if (!token) return;

      const res = await fetch("/api/reseller/wallet", {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        setWalletData(data);
      }
    } catch (e) {
      console.error("Wallet load error:", e);
    } finally {
      setLoadingWallet(false);
    }
  };

  useEffect(() => {
    if (user && isApproved) {
      loadWallet();
    }
  }, [user, isApproved]);

  useEffect(() => {
    if (profile) {
      setApplyForm((prev) => ({
        ...prev,
        name: profile.name || prev.name || "",
        email: profile.email || user?.email || prev.email || "",
        phone: profile.phone || prev.phone || "",
        storeName: profile.resellerStoreName || profile.businessName || prev.storeName || "",
      }));
    } else if (user) {
      setApplyForm((prev) => ({
        ...prev,
        email: user.email || prev.email || "",
        name: user.displayName || prev.name || "",
      }));
    }
  }, [profile, user]);

  // Reseller dynamic margin rates: Standard 8% vs Weekly Star 10%
  const isWeeklyStar = Boolean(walletData?.isWeeklyStar || profile?.isWeeklyStar);
  const currentMarginDiscountPct = isWeeklyStar ? 10 : 8;
  const discountMultiplier = isWeeklyStar ? 0.90 : 0.92;

  // Load Products
  useEffect(() => {
    async function fetchProducts() {
      try {
        setLoadingProducts(true);
        const res = await fetch(`${API_BASE_URL}/api/products?limit=100`);
        const data = await res.json();
        const list = Array.isArray(data?.products) ? data.products : Array.isArray(data) ? data : [];
        setProducts(list);
        if (list.length > 0) {
          setSelectedProduct(list[0]);
          const mrpPrice = Number(list[0].originalPrice || list[0].offerPrice || 200);
          setDropshipForm((prev) => ({
            ...prev,
            customerCodAmount: mrpPrice + (prev.district === "Dhaka" ? 80 : 130),
          }));
        }
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingProducts(false);
      }
    }
    fetchProducts();
  }, []);

  // Filtered Products for picker
  const filteredProducts = useMemo(() => {
    if (!productSearch.trim()) return products.slice(0, 30);
    const q = productSearch.trim().toLowerCase();
    return products.filter(
      (p) =>
        (p.name || "").toLowerCase().includes(q) ||
        (p.brand?.name || "").toLowerCase().includes(q)
    );
  }, [products, productSearch]);

  // Live profit calculation
  const deliveryCharge = dropshipForm.district === "Dhaka" ? 80 : 130;
  const unitResellerCost = selectedProduct
    ? Number(
      selectedProduct.resellerPrice > 0
        ? selectedProduct.resellerPrice
        : Math.round(Number(selectedProduct.offerPrice || selectedProduct.originalPrice || 100) * discountMultiplier)
    )
    : 0;
  const totalCost = unitResellerCost * (Number(dropshipForm.qty) || 1);
  const codAmount = Number(dropshipForm.customerCodAmount) || 0;
  const netProfit = Math.max(0, codAmount - totalCost - deliveryCharge);

  const handleSelectProduct = (p) => {
    setSelectedProduct(p);
    const mrpPrice = Number(p.originalPrice || p.offerPrice || 200);
    setDropshipForm((prev) => ({
      ...prev,
      customerCodAmount: mrpPrice * prev.qty + (prev.district === "Dhaka" ? 80 : 130),
    }));
  };

  const handlePlaceDropshipOrder = async (e) => {
    e.preventDefault();
    if (!selectedProduct) return;

    if (codAmount < totalCost + deliveryCharge) {
      alert("⚠️ কাস্টমার কালেকশন (COD) অ্যামাউন্ট অবশ্যই প্রডাক্টের দাম ও কুরিয়ার চার্জের চেয়ে বেশি হতে হবে।");
      return;
    }

    try {
      setPlacingOrder(true);
      setOrderMessage("");
      setOrderError("");

      const token = await getIdToken();
      const payload = {
        orderType: "reseller",
        isReseller: true,
        customerName: dropshipForm.customerName,
        phone: dropshipForm.phone,
        district: dropshipForm.district,
        address: dropshipForm.address,
        note: dropshipForm.note,
        customerCodAmount: codAmount,
        storeName: walletData.resellerStoreName || profile?.resellerStoreName || "Official Reseller",
        storePhone: walletData.resellerStorePhone || profile?.resellerStorePhone || profile?.phone || "",
        items: [
          {
            productId: selectedProduct._id,
            quantity: Number(dropshipForm.qty) || 1,
            price: unitResellerCost,
          },
        ],
        deliveryCharge,
      };

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "অর্ডার প্লেস করা যায়নি");

      setOrderMessage(`🎉 ড্রপশিপ অর্ডার #${data.orderNumber} সফলভাবে গ্রহণ করা হয়েছে! পার্সেলটি ডেলিভারি হলে ৳${netProfit} সরাসরি আপনার ওয়ালেটে জমা হবে।`);
      setDropshipForm({
        customerName: "",
        phone: "",
        district: "Dhaka",
        address: "",
        note: "",
        customerCodAmount: "",
        qty: 1,
      });
      loadWallet();
    } catch (err) {
      setOrderError(err.message);
    } finally {
      setPlacingOrder(false);
    }
  };

  const handlePayoutSubmit = async (e) => {
    e.preventDefault();
    if (selectedPayoutOrderIds.length === 0) {
      setPayoutError("ক্যাশআউট করার জন্য কমপক্ষে ১টি ডেলিভারি হওয়া অর্ডার সিলেক্ট করুন");
      return;
    }
    if (selectedPayoutTotal < 300) {
      setPayoutError("নির্বাচিত অর্ডারগুলোর মোট নিট প্রাপ্য কমপক্ষে ৩০০ টাকা হতে হবে");
      return;
    }

    try {
      setSubmittingPayout(true);
      setPayoutError("");
      setPayoutSuccess("");

      const token = await getIdToken();
      const res = await fetch("/api/reseller/wallet", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          orderIds: selectedPayoutOrderIds,
          payoutMethod: payoutForm.payoutMethod,
          payoutAccount: payoutForm.payoutAccount,
          note: payoutForm.note,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "ক্যাশআউট রিকোয়েস্ট ব্যর্থ হয়েছে");

      setPayoutSuccess(data.message);
      setIsPayoutModalOpen(false);
      loadWallet();
    } catch (err) {
      setPayoutError(err.message);
    } finally {
      setSubmittingPayout(false);
    }
  };

  const handleApplyReseller = async (e) => {
    e.preventDefault();
    try {
      setApplying(true);
      setApplyErr("");
      let token = null;
      try {
        token = await getIdToken();
      } catch { }

      const res = await fetch("/api/wholesale/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          ...applyForm,
          businessName: applyForm.storeName,
          role: "reseller",
          ...(user?.uid ? { firebaseUid: user.uid } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "আবেদন ব্যর্থ হয়েছে");
      setApplyDone(true);
    } catch (err) {
      setApplyErr(err.message);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div style={{ background: "#fcf8f9", minHeight: "100vh", paddingBottom: 80 }}>
      <Header />

      {/* Hero Section */}
      <section
        style={{
          background: "linear-gradient(135deg, #fff1f2 0%, #fecdd3 50%, #fda4af 100%)",
          borderBottom: "1px solid #fecdd3",
          padding: "clamp(26px, 5vw, 44px) 16px",
          textAlign: "center",
        }}
      >
        <div style={{ maxWidth: 880, margin: "0 auto" }}>
          <span
            style={{
              background: "#9f1239",
              color: "#fff",
              padding: "4px 14px",
              borderRadius: 50,
              fontSize: 11.5,
              fontWeight: 800,
              letterSpacing: 0.5,
              textTransform: "uppercase",
              display: "inline-block",
              marginBottom: 10,
            }}
          >
            LIORA Reseller Network (50+ Program)
          </span>
          <h1
            style={{
              margin: 0,
              fontSize: "clamp(24px, 5vw, 36px)",
              fontWeight: 900,
              color: "#881337",
              lineHeight: 1.25,
            }}
          >
            শূন্য পুঁজিতে আপনার নিজস্ব বিউটি বিজনেস
          </h1>
          <p style={{ margin: "10px auto 0", fontSize: 14, color: "#4c0519", maxWidth: 640, lineHeight: 1.6 }}>
            আপনি বিক্রি করবেন আপনার নামে ও ফেসবুক পেজে, প্যাকিং ও ডেলিভারি করবে LIORA! কোনো স্টক রাখতে হবে না। প্রতিটি ডেলিভারিতে
            কমিশন সরাসরি আপনার ওয়ালেটে জমা হবে।
          </p>
        </div>
      </section>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "20px 14px" }}>
        {/* Suspended Notice if account is suspended */}
        {profile?.status === "suspended" ? (
          <div style={{ background: "#fef2f2", border: "2px solid #ef4444", borderRadius: 16, padding: "32px 24px", textAlign: "center", maxWidth: 650, margin: "30px auto", boxShadow: "0 10px 30px rgba(239, 68, 68, 0.15)" }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>🚫</div>
            <h2 style={{ fontSize: 22, fontWeight: 900, color: "#991b1b", margin: "0 0 8px" }}>
              আপনার রিসেলার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত (Suspended) করা হয়েছে
            </h2>
            <p style={{ fontSize: 14, color: "#7f1d1d", lineHeight: 1.6, margin: "0 0 20px" }}>
              অ্যাডমিন পর্যালোচনার কারণে আপনার রিসেলার সুবিধা ও স্পেশাল প্রাইসিং সাময়িকভাবে বন্ধ রাখা হয়েছে। পুনরায় সক্রিয় করতে অনুগ্রহ করে অ্যাডমিন বা হেল্পলাইনে যোগাযোগ করুন।
            </p>
            <a href="tel:01837223147" style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#e11d48", color: "#fff", padding: "11px 24px", borderRadius: 10, fontWeight: 800, textDecoration: "none", fontSize: 14 }}>
              <span>📞</span> হেল্পলাইনে কল করুন (+880 1837-223147)
            </a>
          </div>
        ) : isApproved ? (
          <>
            {/* VIP Star Club & Squad Leader Status Banner */}
            <div
              style={{
                background: isWeeklyStar
                  ? "linear-gradient(135deg, #78350f 0%, #b45309 50%, #d97706 100%)"
                  : "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
                color: "#fff",
                borderRadius: 16,
                padding: "20px 24px",
                marginBottom: 20,
                boxShadow: isWeeklyStar ? "0 8px 24px rgba(217, 119, 6, 0.25)" : "0 4px 14px rgba(0,0,0,0.06)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 16,
              }}
            >
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 24 }}>{isWeeklyStar ? "⭐" : "🚀"}</span>
                  <h2 style={{ margin: 0, fontSize: "clamp(17px, 3.5vw, 20px)", fontWeight: 900 }}>
                    {isWeeklyStar ? "VIP Star Performer of the Week" : "Standard Reseller Tier"}
                  </h2>
                  <span
                    style={{
                      background: isWeeklyStar ? "#fef3c7" : "#334155",
                      color: isWeeklyStar ? "#b45309" : "#e2e8f0",
                      fontSize: 11.5,
                      fontWeight: 900,
                      padding: "4px 12px",
                      borderRadius: 20,
                      letterSpacing: 0.3,
                    }}
                  >
                    {isWeeklyStar ? "⭐ 10% OFF RETAIL ACTIVE" : "⚪ 8% BASE MARGIN"}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: isWeeklyStar ? "#fef3c7" : "#94a3b8", lineHeight: 1.5 }}>
                  {isWeeklyStar
                    ? "অভিনন্দন! আপনার সেলস পারফরম্যান্সের কারণে আপনি এই সপ্তাহের Star Club-এ অন্তর্ভুক্ত হয়েছেন। রিটেইল থেকে ১০% কমে প্রোডাক্ট কিনে অধিক প্রফিট উপভোগ করুন!"
                    : "আপনার বর্তমান বেস মার্জিন ৮%। চলতি সপ্তাহে বেশি সেল দিলে অথবা টিম লিডারের রিকমেন্ডেশনে আপনি পাবেন '⭐ 10% Star Club' বুস্টার সুযোগ!"}
                </p>
              </div>

              <div
                style={{
                  background: "rgba(255,255,255,0.12)",
                  backdropFilter: "blur(4px)",
                  padding: "12px 18px",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.2)",
                  minWidth: 200,
                }}
              >
                <div style={{ fontSize: 11, color: isWeeklyStar ? "#fde68a" : "#cbd5e1", fontWeight: 700 }}>
                  👑 অ্যাসাইনড টিম লিডার (Squad)
                </div>
                <div style={{ fontSize: 14, fontWeight: 900, color: "#fff", marginTop: 2 }}>
                  {walletData.teamLeaderName || walletData.teamLeaderEmail ? `${walletData.teamLeaderName || walletData.teamLeaderEmail}` : "Liora Headquarter"}
                </div>
                <div style={{ fontSize: 10.5, color: isWeeklyStar ? "#fed7aa" : "#94a3b8", marginTop: 2 }}>
                  {isWeeklyStar ? "Star Performer Marked" : "Standard Squad"}
                </div>
              </div>
            </div>

            {/* Reseller KPI Bar (Pathao-Style: পাবে vs পেয়েছে vs আসন্ন vs মোট আয়) */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                gap: 14,
                marginBottom: 24,
              }}
            >
              <div
                style={{
                  background: "linear-gradient(135deg, #ffffff, #fff1f2)",
                  padding: "16px 18px",
                  borderRadius: 14,
                  border: "1.5px solid #fecdd3",
                  boxShadow: "0 4px 12px rgba(190, 18, 60, 0.05)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#9f1239" }}>💰 এখন পাবেন (Payable)</span>
                  <span style={{ fontSize: 20 }}>💳</span>
                </div>
                <div style={{ fontSize: 28, fontWeight: 900, color: "#881337", marginTop: 4 }}>
                  ৳{Number(walletData.walletBalance || 0).toLocaleString()}
                </div>
                {walletData.pendingWithdrawalAmount > 0 && (
                  <div style={{ fontSize: 11, color: "#b45309", fontWeight: 700, marginTop: 2 }}>
                    ⏳ ৳{Number(walletData.pendingWithdrawalAmount).toLocaleString()} উইথড্র প্রসেসিংয়ে আছে
                  </div>
                )}
                <button
                  type="button"
                  onClick={openPayoutModal}
                  style={{
                    marginTop: 8,
                    background: "#be123c",
                    color: "#fff",
                    border: "none",
                    padding: "6px 14px",
                    borderRadius: 6,
                    fontSize: 11.5,
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  💸 Request Payout (অর্ডার সিলেক্ট করে)
                </button>
              </div>

              <div
                style={{
                  background: "linear-gradient(135deg, #ffffff, #f0fdf4)",
                  padding: "16px 18px",
                  borderRadius: 14,
                  border: "1.5px solid #bbf7d0",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>✅ মোট পেয়েছেন (Total Paid)</span>
                  <span style={{ fontSize: 20 }}>🏦</span>
                </div>
                <div style={{ fontSize: 28, fontWeight: 900, color: "#16a34a", marginTop: 4 }}>
                  ৳{Number(walletData.totalPaid || 0).toLocaleString()}
                </div>
                <span style={{ fontSize: 11, color: "#14532d", fontWeight: 700 }}>
                  {walletData.paidCount || 0}টি পেমেন্ট ইনভয়েসে পরিশোধিত
                </span>
              </div>

              <div
                style={{
                  background: "#ffffff",
                  padding: "16px 18px",
                  borderRadius: 14,
                  border: "1px solid #fde68a",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#b45309" }}>⏳ আসন্ন আয় (কুরিয়ারে)</span>
                  <span style={{ fontSize: 20 }}>🚚</span>
                </div>
                <div style={{ fontSize: 28, fontWeight: 900, color: "#d97706", marginTop: 4 }}>
                  ৳{Number(walletData.pendingProfit || 0).toLocaleString()}
                </div>
                <span style={{ fontSize: 11, color: "#b45309" }}>পার্সেল ডেলিভারি হলেই ওয়ালেটে যোগ হবে</span>
              </div>

              <div
                style={{
                  background: "#ffffff",
                  padding: "16px 18px",
                  borderRadius: 14,
                  border: "1px solid #e2e8f0",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#64748b" }}>📈 সর্বমোট অর্জিত আয়</span>
                  <span style={{ fontSize: 20 }}>📦</span>
                </div>
                <div style={{ fontSize: 28, fontWeight: 900, color: "#0f172a", marginTop: 4 }}>
                  ৳{Number(walletData.totalEarned || 0).toLocaleString()}
                </div>
                <span style={{ fontSize: 11, color: "#475569", fontWeight: 700 }}>
                  মোট {walletData.ordersCount || 0}টি অর্ডার • শপ: {walletData.resellerStoreName || profile?.resellerStoreName || "Reseller"}
                </span>
              </div>
            </div>

            {/* Dropship Order Generator */}
            <div
              style={{
                background: "#ffffff",
                borderRadius: 16,
                border: "1.5px solid #fecdd3",
                padding: "22px 20px",
                marginBottom: 28,
                boxShadow: "0 6px 20px rgba(190, 18, 60, 0.04)",
              }}
            >
              <div style={{ marginBottom: 16 }}>
                <span style={{ background: "#be123c", color: "#fff", padding: "3px 10px", borderRadius: 4, fontSize: 11, fontWeight: 800 }}>
                  STEP 1
                </span>
                <h2 style={{ margin: "6px 0 2px", fontSize: 18, fontWeight: 900, color: "#881337" }}>
                  🚀 গ্রাহকের জন্য নতুন ড্রপশিপ পার্সেল বুকিং করুন
                </h2>
                <p style={{ margin: 0, fontSize: 12.5, color: "#64748b" }}>
                  প্রোডাক্ট সিলেক্ট করুন, আপনার কাঙ্ক্ষিত বিক্রয়মূল্য (COD) দিন এবং কাস্টমারের ঠিকানা প্রদান করুন।
                </p>
              </div>

              {orderMessage && (
                <div style={{ background: "#ecfdf5", border: "1px solid #10b981", color: "#065f46", padding: "12px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
                  {orderMessage}
                </div>
              )}
              {orderError && (
                <div style={{ background: "#fee2e2", border: "1px solid #f87171", color: "#b91c1c", padding: "12px 14px", borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
                  ⚠️ {orderError}
                </div>
              )}

              <form onSubmit={handlePlaceDropshipOrder}>
                {/* Product Selection */}
                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    প্রোডাক্ট নির্বাচন করুন *
                  </label>
                  <input
                    type="text"
                    placeholder="পণ্য সার্চ করুন..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      fontSize: 12.5,
                      marginBottom: 8,
                      boxSizing: "border-box",
                    }}
                  />
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      overflowX: "auto",
                      paddingBottom: 8,
                    }}
                  >
                    {filteredProducts.slice(0, 15).map((p) => {
                      const isSel = selectedProduct?._id === p._id;
                      const resCost = Number(
                        p.resellerPrice > 0
                          ? p.resellerPrice
                          : Math.round((p.offerPrice || p.originalPrice || 100) * discountMultiplier)
                      );
                      return (
                        <div
                          key={p._id}
                          onClick={() => handleSelectProduct(p)}
                          style={{
                            minWidth: 160,
                            maxWidth: 160,
                            padding: 8,
                            borderRadius: 10,
                            border: isSel ? "2px solid #be123c" : "1px solid #e2e8f0",
                            background: isSel ? "#fff1f2" : "#fff",
                            cursor: "pointer",
                            flexShrink: 0,
                          }}
                        >
                          <img
                            src={getImageUrl(p.image)}
                            alt=""
                            style={{ width: "100%", height: 90, objectFit: "cover", borderRadius: 6, marginBottom: 4 }}
                          />
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: "#0f172a", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            {p.name}
                          </div>
                          <div style={{ fontSize: 10.5, color: "#64748b", margin: "2px 0", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                            MRP: <strong style={{ color: "#334155" }}>৳{p.originalPrice || p.offerPrice}</strong>
                          </div>
                          <div style={{ fontSize: 11, color: "#be123c", fontWeight: 800, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span>Buy: ৳{resCost}</span>
                            <span style={{ fontSize: 9.5, color: "#16a34a", background: "#dcfce7", padding: "1px 5px", borderRadius: 4, fontWeight: 700 }}>
                              +৳{Math.max(0, (p.originalPrice || p.offerPrice || 0) - resCost)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Profit Preview Card */}
                {selectedProduct && (
                  <div
                    style={{
                      background: "linear-gradient(135deg, #f8fafc, #fff1f2)",
                      border: "1.5px solid #fecdd3",
                      borderRadius: 12,
                      padding: "14px 18px",
                      marginBottom: 16,
                    }}
                  >
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8, textAlign: "center" }}>
                      <div>
                        <span style={{ fontSize: 11, color: "#64748b" }}>মার্কেট MRP</span>
                        <div style={{ fontSize: 16, fontWeight: 800, color: "#0f172a" }}>
                          ৳{selectedProduct.originalPrice || selectedProduct.offerPrice}
                        </div>
                      </div>
                      <div style={{ background: "#ffe4e6", padding: "6px 8px", borderRadius: 8 }}>
                        <span style={{ fontSize: 11, color: "#be123c", fontWeight: 700 }}>রিসেলার কেনা দাম</span>
                        <div style={{ fontSize: 17, fontWeight: 900, color: "#be123c" }}>৳{unitResellerCost}</div>
                      </div>
                      <div>
                        <span style={{ fontSize: 11, color: "#64748b" }}>কুরিয়ার ফি ({dropshipForm.district})</span>
                        <div style={{ fontSize: 16, fontWeight: 800, color: "#ea580c" }}>৳{deliveryCharge}</div>
                      </div>
                      <div style={{ background: "#dcfce7", padding: "6px 10px", borderRadius: 8 }}>
                        <span style={{ fontSize: 11, color: "#166534", fontWeight: 800 }}>আপনার নিট প্রফিট</span>
                        <div style={{ fontSize: 19, fontWeight: 900, color: "#15803d" }}>৳{netProfit}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Form Fields: COD Price & Customer Info */}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      কাস্টমারের কাছে কালেকশন অ্যামাউন্ট (COD Price) *
                    </label>
                    <input
                      type="number"
                      required
                      placeholder="যেমন: 750"
                      value={dropshipForm.customerCodAmount}
                      onChange={(e) => setDropshipForm({ ...dropshipForm, customerCodAmount: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 14, fontWeight: 800, color: "#be123c", boxSizing: "border-box" }}
                    />
                    <span style={{ fontSize: 11, color: "#64748b" }}>কুরিয়ার ম্যান কাস্টমার থেকে মোট এই টাকা কালেকশন করবে</span>
                  </div>

                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      পরিমাণ (Quantity)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={dropshipForm.qty}
                      onChange={(e) => setDropshipForm({ ...dropshipForm, qty: Math.max(1, Number(e.target.value)) })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      কাস্টমারের নাম *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="ক্রেতার নাম"
                      value={dropshipForm.customerName}
                      onChange={(e) => setDropshipForm({ ...dropshipForm, customerName: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      কাস্টমারের মোবাইল নম্বর *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="017XXXXXXXX"
                      value={dropshipForm.phone}
                      onChange={(e) => setDropshipForm({ ...dropshipForm, phone: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      জেলা *
                    </label>
                    <select
                      value={dropshipForm.district}
                      onChange={(e) => setDropshipForm({ ...dropshipForm, district: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, background: "#f8fafc" }}
                    >
                      <option value="Dhaka">Dhaka (ঢাকা সিটি - কুরিয়ার ৳৮০)</option>
                      <option value="Outside Dhaka">Outside Dhaka (ঢাকার বাইরে - কুরিয়ার ৳১৩০)</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      অর্ডার নোট (ঐচ্ছিক)
                    </label>
                    <input
                      type="text"
                      placeholder="যেমন: বিকেলে ডেলিভারি করতে হবে"
                      value={dropshipForm.note}
                      onChange={(e) => setDropshipForm({ ...dropshipForm, note: e.target.value })}
                      style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 18 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                    কাস্টমারের সম্পূর্ণ ডেলিভারি ঠিকানা *
                  </label>
                  <textarea
                    required
                    rows={2}
                    placeholder="বাড়ি, রাস্তা, এলাকা..."
                    value={dropshipForm.address}
                    onChange={(e) => setDropshipForm({ ...dropshipForm, address: e.target.value })}
                    style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={placingOrder}
                  style={{
                    background: "linear-gradient(135deg, #be123c, #9f1239)",
                    color: "#fff",
                    border: "none",
                    padding: "13px 26px",
                    borderRadius: 10,
                    fontSize: 14,
                    fontWeight: 900,
                    cursor: placingOrder ? "not-allowed" : "pointer",
                    boxShadow: "0 4px 14px rgba(190, 18, 60, 0.25)",
                  }}
                >
                  {placingOrder ? "Booking Parcel..." : `🚀 Place Dropship Order (Earn ৳${netProfit})`}
                </button>
              </form>
            </div>

            {/* Orders & Commission Breakdown (Pathao-Style: কোন অর্ডারের জন্য কত টাকা পেলেন/পাবেন) */}
            <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #cbd5e1", overflow: "hidden" }}>
              <div style={{ padding: "14px 18px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                    📦 কোন অর্ডারের জন্য কত টাকা পাবেন / পেয়েছেন ({walletData.orders?.length || 0})
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#64748b" }}>
                    প্রতিটি অর্ডারের COD কালেকশন, কেনা রেট, ডেলিভারি ফি, আপনার নেট লাভ এবং পেমেন্ট স্ট্যাটাস
                  </p>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {[
                    { id: "all", label: "সব অর্ডার" },
                    { id: "due", label: "💰 পাবেন (ওয়ালেটে)" },
                    { id: "paid", label: "✅ পরিশোধিত (Paid)" },
                    { id: "upcoming", label: "⏳ আসন্ন (কুরিয়ারে)" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setOrderEarningsFilter(f.id)}
                      style={{
                        padding: "5px 12px",
                        borderRadius: 16,
                        fontSize: 11.5,
                        fontWeight: 800,
                        border: "1px solid #cbd5e1",
                        background: orderEarningsFilter === f.id ? "#be123c" : "#fff",
                        color: orderEarningsFilter === f.id ? "#fff" : "#475569",
                        cursor: "pointer",
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
                  <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                    <tr>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>তারিখ</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>Order #</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>কাস্টমার ও প্রোডাক্ট</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>COD</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>কেনা + বেস / Pathao</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>আপনার আয় (নিট)</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "center" }}>ডেলিভারি & পেমেন্ট স্ট্যাটাস</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingWallet ? (
                      <tr>
                        <td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#64748b" }}>
                          লোড হচ্ছে...
                        </td>
                      </tr>
                    ) : (() => {
                      const list = (walletData.orders || []).filter((ord) => {
                        const ps = ord.resellerDetails?.payoutStatus || "pending_delivery";
                        if (orderEarningsFilter === "due") return ["in_review", "due", "preparing"].includes(ps);
                        if (orderEarningsFilter === "paid") return ps === "invoiced";
                        if (orderEarningsFilter === "upcoming") return ps === "pending_delivery";
                        return true;
                      });
                      if (list.length === 0) {
                        return (
                          <tr>
                            <td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#64748b" }}>
                              এই ফিল্টারে কোনো ড্রপশিপ অর্ডার পাওয়া যায়নি।
                            </td>
                          </tr>
                        );
                      }
                      return list.map((ord) => {
                        const rd = ord.resellerDetails || {};
                        const ps = rd.payoutStatus || "pending_delivery";
                        const matchedInvoice = (walletData.payoutInvoices || []).find(
                          (inv) =>
                            String(inv._id) === String(rd.payoutInvoiceId || "") ||
                            (rd.payoutReceiptNumber && inv.receiptNumber === rd.payoutReceiptNumber)
                        );
                        return (
                          <tr
                            key={ord._id}
                            onClick={() => setSelectedOrderModal(ord)}
                            style={{ borderBottom: "1px solid #f1f5f9", cursor: "pointer", transition: "background 0.15s" }}
                            title="ক্লিক করে COD, ডেলিভারি ও 1% COD ফি-র বিস্তারিত দেখুন"
                          >
                            <td style={{ padding: "12px 14px", color: "#64748b", whiteSpace: "nowrap" }}>
                              {new Date(ord.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                            </td>
                            <td style={{ padding: "12px 14px", fontWeight: 800, color: "#0284c7" }}>
                              <div style={{ textDecoration: "underline" }}>{ord.orderNumber}</div>
                              {ord.courierDetails?.consignmentId && (
                                <div style={{ fontSize: 10, color: "#64748b", fontFamily: "monospace", fontWeight: 600 }}>
                                  {ord.courierDetails.consignmentId}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "12px 14px" }}>
                              <div style={{ fontWeight: 700, color: "#0f172a" }}>{ord.customerName}</div>
                              <div style={{ fontSize: 11, color: "#64748b" }}>
                                {ord.items?.[0]?.productName || "Product"} (x{ord.items?.[0]?.quantity || 1})
                              </div>
                            </td>
                            <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 800 }}>
                              ৳{rd.customerCodAmount || ord.total}
                            </td>
                            <td style={{ padding: "12px 14px", textAlign: "right", fontSize: 11.5, color: "#64748b" }}>
                              <div>কেনা ৳{rd.baseCost || ord.subtotal} + বেস ৳{rd.deliveryFee ?? ord.deliveryCharge ?? 0}</div>
                              {((rd.pathaoDeliveryFee || 0) > 0 || (rd.pathaoCodFee || 0) > 0) && (
                                <div style={{ fontSize: 10.5, color: "#475569", marginTop: 2 }}>
                                  Pathao: ৳{rd.pathaoDeliveryFee || 0}+৳{rd.pathaoCodFee || 0} (1% COD)
                                </div>
                              )}
                              {(rd.extraCourierFee || 0) > 0 && (
                                <div style={{ fontSize: 10.5, fontWeight: 800, color: "#dc2626", background: "#fef2f2", padding: "1px 6px", borderRadius: 4, display: "inline-block", marginTop: 2 }}>
                                  বাড়তি চার্জ: -৳{rd.extraCourierFee}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: 900, color: ord.status === "Cancelled" ? "#94a3b8" : "#16a34a" }}>
                              <div>৳{ord.status === "Cancelled" ? 0 : (rd.resellerProfit || 0)}</div>
                              {ord.status !== "Cancelled" && (rd.extraCourierFee || 0) > 0 && (
                                <div style={{ fontSize: 10, fontWeight: 700, color: "#64748b" }}>
                                  মূল: ৳{rd.grossProfit || ((rd.resellerProfit || 0) + (rd.extraCourierFee || 0))}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: "12px 14px", textAlign: "center" }}>
                              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                                <span
                                  style={{
                                    padding: "3px 8px",
                                    borderRadius: 8,
                                    fontSize: 10.5,
                                    fontWeight: 800,
                                    background:
                                      ord.status === "Delivered"
                                        ? "#dcfce7"
                                        : ord.status === "Shipped"
                                          ? "#ede9fe"
                                          : ord.status === "Cancelled"
                                            ? "#fee2e2"
                                            : "#fef3c7",
                                    color:
                                      ord.status === "Delivered"
                                        ? "#15803d"
                                        : ord.status === "Shipped"
                                          ? "#6d28d9"
                                          : ord.status === "Cancelled"
                                            ? "#b91c1c"
                                            : "#b45309",
                                  }}
                                >
                                  {ord.status}
                                </span>
                                {ps === "invoiced" ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (matchedInvoice) setSelectedInvoiceModal(matchedInvoice);
                                    }}
                                    style={{
                                      background: "#dcfce7",
                                      color: "#15803d",
                                      border: "1px solid #86efac",
                                      padding: "2px 8px",
                                      borderRadius: 8,
                                      fontSize: 10.5,
                                      fontWeight: 800,
                                      cursor: matchedInvoice ? "pointer" : "default",
                                    }}
                                  >
                                    ✅ Paid {rd.payoutReceiptNumber ? `• ${rd.payoutReceiptNumber}` : ""}
                                  </button>
                                ) : rd.isPendingWithdrawal ? (
                                  <span style={{ fontSize: 10.5, fontWeight: 800, color: "#b45309", background: "#fef3c7", padding: "2px 7px", borderRadius: 8, border: "1px solid #fde68a" }}>
                                    ⏳ ক্যাশআউট প্রসেসিংয়ে
                                  </span>
                                ) : ["in_review", "due", "preparing"].includes(ps) ? (
                                  <span style={{ fontSize: 10.5, fontWeight: 800, color: "#be123c", background: "#fff1f2", padding: "2px 7px", borderRadius: 8, border: "1px solid #fecdd3" }}>
                                    💰 ওয়ালেটে জমা (পাবেন)
                                  </span>
                                ) : ps === "pending_delivery" ? (
                                  <span style={{ fontSize: 10.5, color: "#64748b" }}>⏳ ডেলিভারি বাকি</span>
                                ) : null}
                                <span style={{ fontSize: 10, color: "#0284c7", fontWeight: 700 }}>
                                  🔍 বিস্তারিত চার্জ দেখুন
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payout Invoices Section (কবে কত টাকা ও কোন কোন অর্ডারের টাকা পেয়েছেন) */}
            {walletData.payoutInvoices && walletData.payoutInvoices.length > 0 && (
              <div style={{ background: "#ffffff", borderRadius: 16, border: "1.5px solid #bbf7d0", overflow: "hidden", marginTop: 16 }}>
                <div style={{ padding: "14px 18px", background: "#f0fdf4", borderBottom: "1px solid #bbf7d0" }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, color: "#15803d" }}>
                    🧾 আপনার পেমেন্ট ইনভয়েসসমূহ (ইনভয়েসে ক্লিক করে কোন অর্ডারের টাকা পেলেন দেখুন)
                  </h3>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
                    <thead style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                      <tr>
                        <th style={{ padding: "10px 14px", fontWeight: 800 }}>পেমেন্ট তারিখ</th>
                        <th style={{ padding: "10px 14px", fontWeight: 800 }}>Invoice #</th>
                        <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>টাকার পরিমাণ</th>
                        <th style={{ padding: "10px 14px", fontWeight: 800 }}>মাধ্যম ও TrxID</th>
                        <th style={{ padding: "10px 14px", fontWeight: 800 }}>স্ট্যাটাস</th>
                        <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "center" }}>বিস্তারিত অর্ডার</th>
                      </tr>
                    </thead>
                    <tbody>
                      {walletData.payoutInvoices.map((inv) => (
                        <tr key={inv._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "10px 14px", whiteSpace: "nowrap" }}>
                            {new Date(inv.paidAt || inv.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                          </td>
                          <td style={{ padding: "10px 14px", fontWeight: 800, color: "#7c3aed" }}>
                            {inv.receiptNumber || "Pending"}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>
                            ৳{Number(inv.amountAbs || Math.abs(inv.amount || 0)).toLocaleString()}
                          </td>
                          <td style={{ padding: "10px 14px", fontFamily: "monospace" }}>
                            <div>{inv.payoutMethod}: {inv.payoutAccount}</div>
                            {inv.transactionId && <div style={{ fontSize: 11, color: "#15803d", fontWeight: 800 }}>TrxID: {inv.transactionId}</div>}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <span style={{ fontWeight: 800, color: inv.status === "completed" ? "#15803d" : inv.status === "pending" ? "#d97706" : "#b91c1c" }}>
                              {inv.status === "completed" ? "✅ Paid" : inv.status === "pending" ? "⏳ Pending" : "✕ Cancelled"}
                            </span>
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>
                            <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
                              <button
                                type="button"
                                onClick={() => setSelectedInvoiceModal(inv)}
                                style={{ background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", padding: "4px 10px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}
                              >
                                📦 {inv.linkedOrders?.length || inv.ordersCount || 0}টি অর্ডার
                              </button>
                              {inv.status === "completed" && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadPayoutReceiptPdf(inv, inv.linkedOrders || [], {
                                      name: profile?.name,
                                      email: profile?.email || user?.email,
                                      phone: profile?.phone,
                                      resellerStoreName: walletData.resellerStoreName || profile?.resellerStoreName,
                                    })
                                  }
                                  style={{ background: "#be123c", color: "#fff", border: "none", padding: "4px 10px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}
                                >
                                  📥 PDF
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Reseller Invoice Order Breakdown Modal */}
            {selectedInvoiceModal && (
              <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, overflowY: "auto" }}>
                <div style={{ background: "#fff", width: "100%", maxWidth: 760, borderRadius: 16, padding: 22, boxShadow: "0 25px 60px rgba(0,0,0,0.3)", maxHeight: "88vh", overflowY: "auto" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #e2e8f0", paddingBottom: 10, marginBottom: 14 }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#0f172a" }}>
                        🧾 পেমেন্ট ইনভয়েস: {selectedInvoiceModal.receiptNumber || "Payout"}
                      </h3>
                      <p style={{ margin: "2px 0 0", fontSize: 12, color: "#64748b" }}>
                        তারিখ: <b>{new Date(selectedInvoiceModal.paidAt || selectedInvoiceModal.createdAt).toLocaleString()}</b> • মোট পেলেন: <b style={{ color: "#16a34a" }}>৳{Number(selectedInvoiceModal.amountAbs || Math.abs(selectedInvoiceModal.amount || 0)).toLocaleString()}</b> • TrxID: <b style={{ fontFamily: "monospace" }}>{selectedInvoiceModal.transactionId || "—"}</b>
                      </p>
                    </div>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      {selectedInvoiceModal.status === "completed" && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadPayoutReceiptPdf(selectedInvoiceModal, selectedInvoiceModal.linkedOrders || [], {
                              name: profile?.name,
                              email: profile?.email || user?.email,
                              phone: profile?.phone,
                              resellerStoreName: walletData.resellerStoreName || profile?.resellerStoreName,
                            })
                          }
                          style={{ background: "#be123c", color: "#fff", border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                        >
                          📥 PDF ডাউনলোড
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedInvoiceModal(null)}
                        style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: 8, padding: "6px 12px", fontWeight: 800, cursor: "pointer" }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10 }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                      <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                        <tr>
                          <th style={{ padding: "8px 10px", fontWeight: 800 }}>Order #</th>
                          <th style={{ padding: "8px 10px", fontWeight: 800 }}>তারিখ</th>
                          <th style={{ padding: "8px 10px", fontWeight: 800 }}>কাস্টমার</th>
                          <th style={{ padding: "8px 10px", fontWeight: 800, textAlign: "right" }}>COD</th>
                          <th style={{ padding: "8px 10px", fontWeight: 800, textAlign: "right" }}>কেনা + বেস / Pathao</th>
                          <th style={{ padding: "8px 10px", fontWeight: 800, textAlign: "right" }}>বাড়তি (-)</th>
                          <th style={{ padding: "8px 10px", fontWeight: 800, textAlign: "right" }}>নিট আয়</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(!selectedInvoiceModal.linkedOrders || selectedInvoiceModal.linkedOrders.length === 0) ? (
                          <tr>
                            <td colSpan={7} style={{ padding: 20, textAlign: "center", color: "#64748b" }}>
                              এই পেমেন্টের সাথে কোনো আলাদা অর্ডার লিংক করা ছিল না।
                            </td>
                          </tr>
                        ) : (
                          selectedInvoiceModal.linkedOrders.map((o) => {
                            const ordRd = o.resellerDetails || {};
                            const extraCut = Number(ordRd.extraCourierFee || 0);
                            const hasPathao = (ordRd.pathaoDeliveryFee || 0) > 0 || (ordRd.pathaoCodFee || 0) > 0;
                            return (
                              <tr key={o._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "8px 10px", fontWeight: 800, color: "#0284c7" }}>{o.orderNumber}</td>
                                <td style={{ padding: "8px 10px" }}>{new Date(o.createdAt).toLocaleDateString("en-GB")}</td>
                                <td style={{ padding: "8px 10px" }}>{o.customerName}</td>
                                <td style={{ padding: "8px 10px", textAlign: "right" }}>৳{ordRd.customerCodAmount || o.total}</td>
                                <td style={{ padding: "8px 10px", textAlign: "right" }}>
                                  <div>৳{ordRd.baseCost ?? o.subtotal} + বেস ৳{ordRd.deliveryFee ?? o.deliveryCharge ?? 0}</div>
                                  {hasPathao && (
                                    <div style={{ fontSize: 10, color: "#64748b" }}>
                                      Pathao: ৳{ordRd.pathaoDeliveryFee || 0}+৳{ordRd.pathaoCodFee || 0} COD
                                    </div>
                                  )}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 800, color: extraCut > 0 ? "#dc2626" : "#64748b" }}>
                                  {extraCut > 0 ? `-৳${extraCut}` : "৳0"}
                                </td>
                                <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 900, color: "#16a34a" }}>
                                  <div>৳{ordRd.resellerProfit || 0}</div>
                                  {extraCut > 0 && (
                                    <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700 }}>
                                      মূল: ৳{ordRd.grossProfit || ((ordRd.resellerProfit || 0) + extraCut)}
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
            )}

            {/* Payout & Ledger History Table */}
            <div style={{ background: "#ffffff", borderRadius: 16, border: "1px solid #cbd5e1", overflow: "hidden", marginTop: 16 }}>
              <div style={{ padding: "14px 18px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#0f172a" }}>
                    💳 ক্যাশআউট ও ওয়ালেট ট্রানজ্যাকশন হিস্ট্রি ({walletData.ledger?.length || 0})
                  </h3>
                  <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#64748b" }}>
                    আপনার বিকাশ/নগদ ক্যাশআউট রিকোয়েস্টের স্ট্যাটাস, TrxID ও পেমেন্ট রসিদ
                  </p>
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, textAlign: "left" }}>
                  <thead style={{ background: "#f1f5f9", borderBottom: "1px solid #e2e8f0" }}>
                    <tr>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>তারিখ</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>বিবরণ</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "right" }}>পরিমাণ</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>প্রাপক একাউন্ট</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800 }}>পেমেন্ট প্রমাণ (TrxID)</th>
                      <th style={{ padding: "10px 14px", fontWeight: 800, textAlign: "center" }}>স্ট্যাটাস</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!walletData.ledger || walletData.ledger.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: 24, textAlign: "center", color: "#64748b" }}>
                          কোনো ট্রানজ্যাকশন রেকর্ড পাওয়া যায়নি।
                        </td>
                      </tr>
                    ) : (
                      walletData.ledger.map((lg) => (
                        <tr key={lg._id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                          <td style={{ padding: "10px 14px", color: "#64748b", whiteSpace: "nowrap" }}>
                            {new Date(lg.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            <span
                              style={{
                                padding: "3px 8px",
                                borderRadius: 8,
                                fontSize: 10.5,
                                fontWeight: 800,
                                background:
                                  lg.type === "profit_credit"
                                    ? "#dcfce7"
                                    : lg.type === "payout_withdrawal"
                                      ? "#fef3c7"
                                      : "#f1f5f9",
                                color:
                                  lg.type === "profit_credit"
                                    ? "#15803d"
                                    : lg.type === "payout_withdrawal"
                                      ? "#b45309"
                                      : "#475569",
                              }}
                            >
                              {lg.type === "payout_withdrawal"
                                ? "💸 ক্যাশআউট পে-আউট"
                                : lg.type === "profit_credit"
                                  ? "📈 প্রফিট ক্রেডিট"
                                  : lg.type === "delivery_fee_charge"
                                    ? "🚚 কুরিয়ার চার্জ সমন্বয়"
                                    : "⚙️ ওয়ালেট সমন্বয়"}
                            </span>
                          </td>
                          <td
                            style={{
                              padding: "10px 14px",
                              textAlign: "right",
                              fontWeight: 900,
                              color: lg.amount >= 0 ? "#15803d" : "#be123c",
                            }}
                          >
                            {lg.amount >= 0 ? `+৳${lg.amount}` : `-৳${Math.abs(lg.amount)}`}
                          </td>
                          <td style={{ padding: "10px 14px", fontFamily: "monospace", fontWeight: 700 }}>
                            {lg.type === "profit_credit"
                              ? "— (ওয়ালেটে জমা)"
                              : lg.payoutAccount
                                ? `${lg.payoutMethod || "bKash"}: ${lg.payoutAccount}`
                                : "—"}
                          </td>
                          <td style={{ padding: "10px 14px" }}>
                            {lg.type === "profit_credit" ? (
                              <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 700 }}>
                                — (অর্ডারের লাভ ব্যালেন্সে যুক্ত)
                              </span>
                            ) : lg.status === "completed" && lg.transactionId ? (
                              <div>
                                <span style={{ fontWeight: 800, color: "#15803d", fontFamily: "monospace" }}>
                                  TrxID: {lg.transactionId}
                                </span>
                                {lg.receiptNumber && (
                                  <div style={{ fontSize: 10.5, color: "#7c3aed" }}>
                                    রিসিট: {lg.receiptNumber}
                                  </div>
                                )}
                              </div>
                            ) : lg.status === "cancelled" ? (
                              <span style={{ fontSize: 11, color: "#b91c1c" }}>
                                {lg.adminNote || "বাতিল ও রিফান্ড"}
                              </span>
                            ) : (
                              <span style={{ fontSize: 11, color: "#d97706" }}>
                                {lg.type === "payout_withdrawal" ? "⏳ বিকাশ/নগদে পাঠানো হচ্ছে" : "—"}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: "10px 14px", textAlign: "center" }}>
                            {lg.type === "profit_credit" ? (
                              <span
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: 8,
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  background: "#dcfce7",
                                  color: "#15803d",
                                  border: "1px solid #86efac",
                                  display: "inline-block",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                💰 ব্যালেন্সে জমা (Credited)
                              </span>
                            ) : lg.type === "payout_withdrawal" ? (
                              <span
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: 8,
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  background:
                                    lg.status === "completed"
                                      ? "#dcfce7"
                                      : lg.status === "pending"
                                        ? "#fef3c7"
                                        : "#fee2e2",
                                  color:
                                    lg.status === "completed"
                                      ? "#15803d"
                                      : lg.status === "pending"
                                        ? "#b45309"
                                        : "#b91c1c",
                                  border:
                                    lg.status === "completed"
                                      ? "1px solid #86efac"
                                      : lg.status === "pending"
                                        ? "1px solid #fde68a"
                                        : "1px solid #fecaca",
                                  display: "inline-block",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {lg.status === "completed"
                                  ? "✓ পরিশোধিত (Paid)"
                                  : lg.status === "pending"
                                    ? "⏳ অপেক্ষমাণ (Pending)"
                                    : "✕ বাতিলকৃত (Cancelled)"}
                              </span>
                            ) : (
                              <span
                                style={{
                                  padding: "3px 8px",
                                  borderRadius: 8,
                                  fontSize: 10.5,
                                  fontWeight: 800,
                                  background: "#f1f5f9",
                                  color: "#475569",
                                  border: "1px solid #cbd5e1",
                                  display: "inline-block",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                ⚙️ সমন্বয় (Adjusted)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          /* Application Form for Visitors */
          <div
            style={{
              background: "#ffffff",
              borderRadius: 18,
              border: "1.5px solid #fecdd3",
              padding: "clamp(20px, 4vw, 36px)",
              maxWidth: 650,
              margin: "0 auto",
              boxShadow: "0 10px 30px rgba(190, 18, 60, 0.05)",
            }}
          >
            <div style={{ textAlign: "center", marginBottom: 20 }}>
              <span style={{ fontSize: 32 }}>🚀</span>
              <h2 style={{ margin: "6px 0 4px", fontSize: 22, fontWeight: 900, color: "#881337" }}>
                LIORA অফিসিয়াল রিসেলার হতে আবেদন করুন
              </h2>
              <p style={{ margin: 0, fontSize: 13, color: "#64748b" }}>
                আমাদের রিসেলার নেটওয়ার্কে যুক্ত হয়ে নিজের পেজে প্রোডাক্ট সেল শুরু করুন।
              </p>
            </div>

            {applyDone ? (
              <div style={{ background: "#ecfdf5", border: "1px solid #34d399", borderRadius: 12, padding: 24, textAlign: "center" }}>
                <div style={{ fontSize: 32, marginBottom: 8 }}>✅</div>
                <h3 style={{ margin: 0, color: "#065f46", fontSize: 18, fontWeight: 900 }}>
                  আপনার রিসেলার আবেদন সফলভাবে গৃহীত হয়েছে!
                </h3>
                <p style={{ margin: "6px 0 0", color: "#047857", fontSize: 13 }}>
                  আমাদের টিম দ্রুত আপনার তথ্য যাচাই করে অ্যাকাউন্ট অ্যাক্টিভ করে দেবে।
                </p>
              </div>
            ) : (
              <form onSubmit={handleApplyReseller}>
                {applyErr && (
                  <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "10px", borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
                    ⚠️ {applyErr}
                  </div>
                )}
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                    আপনার ফেসবুক পেজ / অনলাইন স্টোরের নাম *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="যেমন: Glow Up BD"
                    value={applyForm.storeName}
                    onChange={(e) => setApplyForm({ ...applyForm, storeName: e.target.value })}
                    style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      আপনার নাম *
                    </label>
                    <input
                      type="text"
                      required
                      value={applyForm.name}
                      onChange={(e) => setApplyForm({ ...applyForm, name: e.target.value })}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                      মোবাইল নম্বর *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="017XXXXXXXX"
                      value={applyForm.phone}
                      onChange={(e) => setApplyForm({ ...applyForm, phone: e.target.value })}
                      style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                    />
                  </div>
                </div>

                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                    ইমেইল অ্যাড্রেস * (লগইন ইমেইল)
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="yourname@gmail.com"
                    value={applyForm.email}
                    onChange={(e) => setApplyForm({ ...applyForm, email: e.target.value })}
                    style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>

                <div style={{ marginBottom: 16 }}>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                    ফেসবুক পেজ বা প্রোফাইল লিঙ্ক
                  </label>
                  <input
                    type="text"
                    placeholder="https://facebook.com/yourpage"
                    value={applyForm.fbPageLink}
                    onChange={(e) => setApplyForm({ ...applyForm, fbPageLink: e.target.value })}
                    style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={applying}
                  style={{
                    width: "100%",
                    background: "linear-gradient(135deg, #be123c, #9f1239)",
                    color: "#fff",
                    border: "none",
                    padding: "13px",
                    borderRadius: 10,
                    fontSize: 14,
                    fontWeight: 900,
                    cursor: applying ? "not-allowed" : "pointer",
                  }}
                >
                  {applying ? "পাঠানো হচ্ছে..." : "✓ Submit Reseller Application"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Order Fee Breakdown Modal (Pathao-Style View) */}
      {selectedOrderModal && (() => {
        const ord = selectedOrderModal;
        const rd = ord.resellerDetails || {};
        const cd = ord.courierDetails || {};
        const codAmt = Number(rd.customerCodAmount || ord.total || 0);
        const baseCost = Number(rd.baseCost ?? ord.subtotal ?? 0);
        const baseDel = Number(rd.deliveryFee ?? ord.deliveryCharge ?? 0);
        const netProfit = ord.status === "Cancelled" ? 0 : Number(rd.resellerProfit || 0);
        const extraCut = ord.status === "Cancelled" ? 0 : Number(rd.extraCourierFee || cd.extraCourierDeduction || 0);
        const grossProfit = ord.status === "Cancelled" ? 0 : Number(rd.grossProfit || (netProfit + extraCut));
        const pDel = Number(rd.pathaoDeliveryFee || cd.pathaoDeliveryFee || baseDel || 0);
        const pCod = Number(rd.pathaoCodFee || cd.pathaoCodFee || 0);
        const pTotal = Number(cd.pathaoTotalCharge || (pDel + pCod));
        const wt = Number(cd.chargedWeightKg || 0.5);
        return (
          <div
            onClick={() => setSelectedOrderModal(null)}
            style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.65)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, overflowY: "auto" }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ background: "#fff", width: "100%", maxWidth: 560, borderRadius: 18, padding: 22, boxShadow: "0 25px 60px rgba(0,0,0,0.3)", maxHeight: "90vh", overflowY: "auto" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", borderBottom: "1px solid #e2e8f0", paddingBottom: 12, marginBottom: 14 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "#0f172a" }}>
                      📦 অর্ডার #{ord.orderNumber}
                    </h3>
                    <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 9px", borderRadius: 10, background: ord.status === "Delivered" ? "#dcfce7" : ord.status === "Cancelled" ? "#fee2e2" : "#ede9fe", color: ord.status === "Delivered" ? "#15803d" : ord.status === "Cancelled" ? "#b91c1c" : "#6d28d9" }}>
                      {ord.status}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
                    Consignment ID: <b style={{ fontFamily: "monospace", color: "#0f172a" }}>{cd.consignmentId || "—"}</b> • ওজন: <b>{wt} kg</b>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrderModal(null)}
                  style={{ background: "#f1f5f9", border: "none", borderRadius: 8, width: 32, height: 32, fontWeight: 900, cursor: "pointer" }}
                >
                  ✕
                </button>
              </div>

              {/* Recipient & Product Summary */}
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: "12px 14px", marginBottom: 14 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b", textTransform: "uppercase", marginBottom: 6 }}>
                  কাস্টমার ও প্রোডাক্ট তথ্য
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a" }}>
                  {ord.customerName} • <span style={{ color: "#be123c", fontFamily: "monospace" }}>{ord.phone}</span>
                </div>
                <div style={{ fontSize: 12, color: "#475569", marginTop: 3 }}>
                  {ord.address}{ord.district ? `, ${ord.district}` : ""}
                </div>
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #cbd5e1", fontSize: 12, color: "#334155" }}>
                  {(ord.items || []).map((it, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", marginBottom: 2 }}>
                      <span>{it.productName} × {it.quantity}</span>
                      <b>৳{(Number(it.price || 0) * Number(it.quantity || 1)).toLocaleString()}</b>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pathao-Style Cost of Delivery & Net Profit Breakdown */}
              <div style={{ border: "1.5px solid #fecdd3", borderRadius: 14, overflow: "hidden" }}>
                <div style={{ background: "#fff1f2", padding: "10px 14px", borderBottom: "1px solid #fecdd3", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 13, fontWeight: 900, color: "#881337" }}>
                    📊 Cost of Delivery ও লাভের পূর্ণাঙ্গ হিসাব
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "#be123c" }}>
                    COD কালেকশন: ৳{codAmt.toLocaleString()}
                  </span>
                </div>
                <div style={{ padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#475569" }}>কাস্টমারের কাছ থেকে COD কালেকশন</span>
                    <strong style={{ color: "#0f172a" }}>৳{codAmt.toLocaleString()}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#475569" }}>(-) আপনার প্রোডাক্ট কেনা রেট (Base Cost)</span>
                    <strong style={{ color: "#475569" }}>-৳{baseCost.toLocaleString()}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#475569" }}>(-) ইনভয়েস বেস ডেলিভারি ({ord.district === "Dhaka" ? "ঢাকা" : "ঢাকার বাইরে"})</span>
                    <strong style={{ color: "#475569" }}>-৳{baseDel.toLocaleString()}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6, borderTop: "1px dashed #e2e8f0" }}>
                    <span style={{ fontWeight: 700, color: "#334155" }}>(=) প্রাথমিক লাভ (Gross Profit)</span>
                    <strong style={{ color: "#0f172a" }}>৳{grossProfit.toLocaleString()}</strong>
                  </div>

                  {/* Pathao Actual Courier Box */}
                  <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px", marginTop: 4 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: "#be123c", marginBottom: 6 }}>
                      🐆 Pathao কুরিয়ার আসল চার্জ ব্রেকডাউন:
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                      <span style={{ color: "#64748b" }}>Delivery Fee ({wt} kg)</span>
                      <span>৳{pDel}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                      <span style={{ color: "#64748b" }}>Pathao COD Fee (1% on ৳{codAmt})</span>
                      <span>৳{pCod}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800, borderTop: "1px solid #e2e8f0", paddingTop: 4, marginTop: 4 }}>
                      <span>মোট Pathao চার্জ</span>
                      <span>৳{pTotal}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800, marginTop: 4, color: extraCut > 0 ? "#dc2626" : "#16a34a" }}>
                      <span>বেস ডেলিভারি (৳{baseDel}) এর চেয়ে বাড়তি কাটা</span>
                      <span>{extraCut > 0 ? `-৳${extraCut}` : "৳0 (কাটা হয়নি)"}</span>
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 14px", marginTop: 4 }}>
                    <span style={{ fontWeight: 900, color: "#15803d", fontSize: 14 }}>আপনার নিট প্রাপ্য লাভ (Net Profit)</span>
                    <span style={{ fontWeight: 900, color: "#16a34a", fontSize: 20 }}>৳{netProfit.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Payout Request Modal (Order-Selection based so amount is exact and auto-calculated) */}
      {isPayoutModalOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 14, overflowY: "auto" }}>
          <div style={{ background: "#fff", width: "100%", maxWidth: 540, borderRadius: 16, padding: 22, maxHeight: "90vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "#881337" }}>
                💸 অর্ডার সিলেক্ট করে ক্যাশআউট আবেদন করুন
              </h3>
              <button type="button" onClick={() => setIsPayoutModalOpen(false)} style={{ background: "none", border: "none", fontSize: 18, cursor: "pointer" }}>✕</button>
            </div>

            <p style={{ margin: "0 0 12px", fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>
              শুধুমাত্র ডেলিভারি সম্পন্ন হওয়া আনপেইড অর্ডারগুলো সিলেক্ট করুন। টাকার পরিমাণ অটোমেটিক হিসাব হবে (নূন্যতম ৳৩০০)।
            </p>

            {payoutError && (
              <div style={{ background: "#fee2e2", color: "#b91c1c", padding: "8px 12px", borderRadius: 6, fontSize: 12, marginBottom: 10 }}>
                ⚠️ {payoutError}
              </div>
            )}

            <form onSubmit={handlePayoutSubmit}>
              {/* Selectable Orders List */}
              <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, overflow: "hidden", marginBottom: 12 }}>
                <div style={{ background: "#f8fafc", padding: "8px 12px", borderBottom: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>
                    যোগ্য অর্ডার ({eligiblePayoutOrders.length}টি)
                  </span>
                  {eligiblePayoutOrders.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPayoutOrderIds(
                          selectedPayoutOrderIds.length === eligiblePayoutOrders.length
                            ? []
                            : eligiblePayoutOrders.map((o) => String(o._id))
                        )
                      }
                      style={{ background: "none", border: "none", color: "#be123c", fontSize: 11.5, fontWeight: 800, cursor: "pointer", textDecoration: "underline" }}
                    >
                      {selectedPayoutOrderIds.length === eligiblePayoutOrders.length ? "সব বাদ দিন" : "সব সিলেক্ট করুন"}
                    </button>
                  )}
                </div>
                <div style={{ maxHeight: 220, overflowY: "auto" }}>
                  {eligiblePayoutOrders.length === 0 ? (
                    <div style={{ padding: 18, textAlign: "center", fontSize: 12, color: "#64748b" }}>
                      এখন কোনো ডেলিভারি সম্পন্ন আনপেইড অর্ডার বাকি নেই।
                    </div>
                  ) : (
                    eligiblePayoutOrders.map((ord) => {
                      const rd = ord.resellerDetails || {};
                      const checked = selectedPayoutOrderIds.includes(String(ord._id));
                      const extraCut = Number(rd.extraCourierFee || 0);
                      return (
                        <label
                          key={ord._id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                            padding: "9px 12px",
                            borderBottom: "1px solid #f1f5f9",
                            background: checked ? "#fff1f2" : "#fff",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const idStr = String(ord._id);
                                setSelectedPayoutOrderIds((prev) =>
                                  e.target.checked ? [...prev, idStr] : prev.filter((x) => x !== idStr)
                                );
                              }}
                            />
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0284c7" }}>
                                {ord.orderNumber} <span style={{ color: "#334155", fontWeight: 600 }}>• {ord.customerName}</span>
                              </div>
                              <div style={{ fontSize: 10.5, color: "#64748b" }}>
                                COD: ৳{rd.customerCodAmount || ord.total}
                                {extraCut > 0 ? ` • বাড়তি কুরিয়ার কাটা: -৳${extraCut}` : ""}
                              </div>
                            </div>
                          </div>
                          <div style={{ textAlign: "right", fontWeight: 900, color: "#16a34a", fontSize: 13 }}>
                            ৳{rd.resellerProfit || 0}
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Auto-Calculated Non-Editable Payout Total */}
              <div style={{ background: "#f0fdf4", border: "1.5px solid #86efac", borderRadius: 10, padding: "10px 14px", marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#15803d" }}>
                    নির্বাচিত {selectedPayoutOrderIds.length}টি অর্ডারের মোট পে-আউট (অটো হিসাব)
                  </div>
                  {selectedPayoutTotal > 0 && selectedPayoutTotal < 300 && (
                    <div style={{ fontSize: 10.5, color: "#dc2626", fontWeight: 700 }}>
                      নূন্যতম ৳৩০০ হলে আবেদন করতে পারবেন
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 22, fontWeight: 900, color: "#16a34a" }}>
                  ৳{selectedPayoutTotal.toLocaleString()}
                </div>
              </div>

              <div style={{ marginBottom: 12 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                  পেমেন্ট মেথড
                </label>
                <select
                  value={payoutForm.payoutMethod}
                  onChange={(e) => setPayoutForm({ ...payoutForm, payoutMethod: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                >
                  <option value="bKash">bKash (বিকাশ পার্সোনাল)</option>
                  <option value="Nagad">Nagad (নগদ পার্সোনাল)</option>
                  <option value="Rocket">Rocket (রকেট)</option>
                  <option value="Bank">Bank Account (ব্যাংক অ্যাকাউন্ট)</option>
                </select>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 4 }}>
                  বিকাশ/নগদ নম্বর বা ব্যাংক বিবরণী *
                </label>
                <input
                  type="text"
                  required
                  placeholder="017XXXXXXXX"
                  value={payoutForm.payoutAccount}
                  onChange={(e) => setPayoutForm({ ...payoutForm, payoutAccount: e.target.value })}
                  style={{ width: "100%", padding: "9px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                />
              </div>

              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setIsPayoutModalOpen(false)}
                  style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", padding: "8px 14px", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingPayout || selectedPayoutOrderIds.length === 0 || selectedPayoutTotal < 300}
                  style={{
                    background: selectedPayoutOrderIds.length === 0 || selectedPayoutTotal < 300 ? "#94a3b8" : "#be123c",
                    color: "#fff",
                    border: "none",
                    padding: "8px 18px",
                    borderRadius: 8,
                    fontWeight: 800,
                    cursor: submittingPayout || selectedPayoutOrderIds.length === 0 || selectedPayoutTotal < 300 ? "not-allowed" : "pointer",
                  }}
                >
                  {submittingPayout ? "Submitting..." : `✓ আবেদন করুন (৳${selectedPayoutTotal})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <Footer />
      <MobileBottomNav />
    </div>
  );
}
