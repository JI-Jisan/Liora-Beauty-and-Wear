"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";

export default function CartDrawer({
  cartItems = [],
  isOpen,
  onClose,
  onIncrease,
  onDecrease,
  onRemove,
}) {
  const router = useRouter();
  const { role, profile } = useAuth();
  const isResellerOrWholesaleCart =
    role === "reseller" ||
    role === "team_leader" ||
    role === "wholesale" ||
    profile?.role === "reseller" ||
    profile?.role === "team_leader" ||
    profile?.role === "wholesale" ||
    cartItems.some((i) => i.orderType === "reseller" || i.orderType === "wholesale");

  // Android Hardware Back Button Handling
  useEffect(() => {
    if (!isOpen) return;

    window.history.pushState({ cartOpen: true }, "");

    const handlePopState = () => {
      onClose();
    };

    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const y = window.scrollY;
    const body = document.body;
    body.style.position = 'fixed';
    body.style.top = `-${y}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.overflow = 'hidden';

    return () => {
      body.style.position = '';
      body.style.top = '';
      body.style.left = '';
      body.style.right = '';
      body.style.overflow = '';
      window.scrollTo(0, y);
    };
  }, [isOpen]);

  const unit = (i) => Number(i.price !== undefined ? i.price : (i.offerPrice ?? 0));
  const qty = (i) => Number(i.quantity) || 1;
  const subtotal = cartItems.reduce((s, i) => s + unit(i) * qty(i), 0);
  const totalQty = cartItems.reduce((s, i) => s + qty(i), 0);

  return (
    <>
      <div
        onClick={onClose}
        aria-hidden="true"
        style={{
          position: 'fixed', inset: 0, zIndex: 1000,
          background: 'rgba(0,0,0,.35)',
          backdropFilter: 'blur(3px)',
          touchAction: 'none',
          opacity: isOpen ? 1 : 0,
          visibility: isOpen ? 'visible' : 'hidden',
          transition: 'all 0.3s ease'
        }}
      />
      <aside
        style={{
          position: 'fixed', top: 0, right: 0, height: '100%',
          width: 'min(88%, 380px)', maxWidth: '100%', zIndex: 1001,
          background: '#fff', opacity: 1, filter: 'none',
          transform: isOpen ? 'translateX(0)' : 'translateX(100%)',
          transition: 'transform .28s ease',
          visibility: isOpen ? 'visible' : 'hidden',
          display: 'flex', flexDirection: 'column'
        }}
      >
        <div className="jt-cart-header" style={{ flexShrink: 0 }}>
          <h3>Your Cart ({totalQty})</h3>
          <button onClick={onClose} aria-label="Close cart">
            ✕
          </button>
        </div>

        {cartItems.length > 0 && !isResellerOrWholesaleCart && (
          <div
            style={{
              padding: "10px 14px",
              background: subtotal >= 2999 ? "#ecfdf5" : subtotal >= 1999 ? "#f0fdf4" : "#fff1f2",
              borderBottom: "1px solid #fecdd3",
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: subtotal >= 1999 ? "#047857" : "#be123c" }}>
                {subtotal >= 2999
                  ? "🎉 অভিনন্দন! সারাদেশে ফ্রি ডেলিভারি আনলক!"
                  : subtotal >= 1999
                  ? `🎉 ঢাকায় ফ্রি ডেলিভারি আনলক! (সারাদেশে আর ৳${2999 - subtotal})`
                  : `🚚 ঢাকায় ফ্রি ডেলিভারির জন্য আর ৳${1999 - subtotal} যোগ করুন!`}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b" }}>
                {subtotal >= 2999 ? "100%" : `${Math.min(100, Math.round((subtotal / 2999) * 100))}%`}
              </span>
            </div>
            <div style={{ width: "100%", height: 5, background: "#e2e8f0", borderRadius: 999, overflow: "hidden" }}>
              <div
                style={{
                  width: `${Math.min(100, (subtotal / 2999) * 100)}%`,
                  height: "100%",
                  background: subtotal >= 1999 ? "linear-gradient(90deg, #10b981, #059669)" : "linear-gradient(90deg, #f43f5e, #e11d48)",
                  borderRadius: 999,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#64748b", marginTop: 3 }}>
              <span>ঢাকা: ৳১৯৯৯ (ফ্রি)</span>
              <span>ঢাকার বাইরে: ৳২৯৯৯ (ফ্রি)</span>
            </div>
          </div>
        )}
        {cartItems.length > 0 && isResellerOrWholesaleCart && (
          <div
            style={{
              padding: "9px 14px",
              background: "#fff7ed",
              borderBottom: "1px solid #fed7aa",
              flexShrink: 0,
              fontSize: 11.5,
              fontWeight: 700,
              color: "#9a3412",
            }}
          >
            🚚 রিসেলার ও হোলসেল অর্ডারে ফ্রি ডেলিভারি প্রযোজ্য নয় (শুধু রিটেইল কাস্টমারদের জন্য)।
          </div>
        )}

        {cartItems.length === 0 ? (
          <div className="jt-empty-cart-view" style={{ flex: 1 }}>
            <p className="jt-empty-cart">Your cart is empty</p>
            <button className="jt-continue-shopping-btn" onClick={onClose}>
              Start Shopping
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}>
            {/* ---- স্ক্রলযোগ্য আইটেম লিস্ট ---- */}
            <div
              style={{
                flex: 1,
                overflowY: "auto",
                overflowX: "hidden",
                overscrollBehavior: "contain",
                padding: "12px",
                paddingBottom: "24px",
                WebkitOverflowScrolling: "touch",
              }}
            >
              {cartItems.map((item) => (
                <div
                  key={item._id}
                  style={{
                    border: "1px solid #e5e7eb",
                    borderRadius: "12px",
                    padding: "12px",
                    marginBottom: "10px",
                    background: "#fff",
                  }}
                >
                  <strong style={{ fontSize: "14px", lineHeight: 1.4, display: "block", overflowWrap: "anywhere" }}>
                    {item.name}
                  </strong>

                  {item.categoryName && (
                    <p style={{ fontSize: "12px", color: "#94a3b8", margin: "4px 0 0" }}>
                      Category: {item.categoryName}
                    </p>
                  )}

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: "10px",
                      gap: "8px",
                    }}
                  >
                    {/* quantity কন্ট্রোল */}
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <button
                        type="button"
                        onClick={() => onDecrease(item._id)}
                        disabled={qty(item) <= 1}
                        aria-label="কমান"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          border: "none",
                          background: qty(item) <= 1 ? "#fca5a5" : "#f43f5e",
                          color: "#fff",
                          fontSize: 18,
                          cursor: "pointer",
                        }}
                      >
                        −
                      </button>
                      <span style={{ minWidth: 20, textAlign: "center", fontWeight: 600 }}>
                        {qty(item)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const available = Number(item.stockQuantity ?? 0);
                          if ((item.quantity || 1) >= available) {
                            alert(`দুঃখিত, স্টকে মাত্র ${available} টি আছে।`);
                            return;
                          }
                          onIncrease(item._id);
                        }}
                        aria-label="বাড়ান"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: 8,
                          border: "none",
                          background: "#f43f5e",
                          color: "#fff",
                          fontSize: 18,
                          cursor: "pointer",
                        }}
                      >
                        +
                      </button>
                    </div>

                    {/* পাশে: unit × qty এবং ওই আইটেমের মোট */}
                    <div style={{ textAlign: "right" }}>
                      {item.orderType === "wholesale" && (
                        <div style={{ marginBottom: "2px" }}>
                          <span style={{ fontSize: "10px", fontWeight: 800, background: "#ede9fe", color: "#6d28d9", padding: "2px 6px", borderRadius: "4px" }}>
                            🏬 পাইকারি রেট
                          </span>
                        </div>
                      )}
                      {item.orderType === "reseller" && (
                        <div style={{ marginBottom: "2px" }}>
                          <span style={{ fontSize: "10px", fontWeight: 800, background: "#ffe4e6", color: "#be123c", padding: "2px 6px", borderRadius: "4px" }}>
                            🚀 রিসেলার রেট
                          </span>
                        </div>
                      )}
                      {item.isCampusSpecial && !item.orderType && (
                        <div style={{ marginBottom: "2px" }}>
                          <span style={{ fontSize: "10px", fontWeight: 800, background: "#ffe4e6", color: "#e11d48", padding: "2px 6px", borderRadius: "4px" }}>
                            🎓 {item.campusName} Special
                          </span>
                        </div>
                      )}
                      <div style={{ fontSize: "12px", color: "#64748b" }}>
                        {unit(item).toLocaleString("en-US")} × {qty(item)}
                      </div>
                      <strong style={{ fontSize: "15px", color: item.orderType === "wholesale" ? "#6d28d9" : "#0f172a" }}>
                        {(unit(item) * qty(item)).toLocaleString("en-US")} Tk
                      </strong>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemove(item._id)}
                    style={{
                      marginTop: 8,
                      background: "none",
                      border: "none",
                      color: "#ef4444",
                      fontSize: 13,
                      padding: 0,
                      cursor: "pointer",
                    }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>

            {/* ---- নিচে আটকানো subtotal + checkout ---- */}
            <div
              className="has-bottom-nav"
              style={{
                borderTop: "1px solid #e5e7eb",
                background: "#fff",
                padding: "14px",
                position: "sticky",
                bottom: 0,
                boxShadow: "0 -4px 12px rgba(0,0,0,0.05)",
                zIndex: 10,
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "14px",
                  color: "#475569",
                }}
              >
                <span>মোট আইটেম</span>
                <span>{totalQty} টি</span>
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  margin: "8px 0 4px",
                }}
              >
                <span style={{ fontSize: "16px", fontWeight: 700 }}>Subtotal</span>
                <strong style={{ fontSize: "20px", color: cartItems.some((i) => i.orderType === "wholesale") ? "#6d28d9" : "#0f172a" }}>
                  {subtotal.toLocaleString("en-US")} Tk
                </strong>
              </div>

              <p style={{ fontSize: "12px", color: "#64748b", margin: "0 0 12px" }}>
                ডেলিভারি চার্জ চেকআউট পেজে যোগ হবে
              </p>

              <Link
                href="/checkout"
                onClick={() => {
                  localStorage.setItem("jt_cart", JSON.stringify(cartItems));
                  onClose();
                }}
                style={{
                  display: "block",
                  textAlign: "center",
                  padding: "15px",
                  background: cartItems.some((i) => i.orderType === "wholesale")
                    ? "linear-gradient(135deg, #6d28d9, #9333ea)"
                    : "#ef4444",
                  color: "#fff",
                  borderRadius: "12px",
                  fontWeight: 700,
                  fontSize: "16px",
                  textDecoration: "none",
                  boxShadow: cartItems.some((i) => i.orderType === "wholesale")
                    ? "0 4px 16px rgba(109, 40, 217, 0.3)"
                    : "none",
                }}
              >
                {cartItems.some((i) => i.orderType === "wholesale")
                  ? `Wholesale Checkout (${subtotal.toLocaleString("en-US")} Tk) →`
                  : `Checkout করুন (${subtotal.toLocaleString("en-US")} Tk) →`}
              </Link>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}