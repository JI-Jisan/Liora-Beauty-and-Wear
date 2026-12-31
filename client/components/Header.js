"use client";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useCart } from "@/context/CartContext";
import { useState, useEffect, useRef, useMemo } from "react";
import LioraLogo from "./LioraLogo";
import CategoryDrawer from "./CategoryDrawer";
import { API_BASE_URL, getImageUrl } from "@/lib/api";
import { buildTree } from "@/lib/categoryTree";
import useHideOnScroll from "@/lib/useHideOnScroll";
import { useAuth } from "./AuthProvider";

import VisualSearchModal from "./VisualSearchModal";

export default function Header({
  cartCount: propsCartCount,
  onOpenCart: propsOnOpenCart,
  searchTerm: propsSearchTerm,
  onSearchChange,
  showProductTabs = false,
  activeProductTab = "overview",
  onProductTabClick,
}) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const [filterParam, setFilterParam] = useState("");
  const [searchParam, setSearchParam] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const f = sp.get("filter") || "";
      const s = sp.get("search") || "";
      setTimeout(() => {
        setFilterParam(f);
        setSearchParam(s);
      }, 0);
    }
  }, [pathname]);

  const isHome = pathname === "/";
  const isProducts = (pathname === "/products" || pathname.startsWith("/products/")) && !filterParam && !searchParam;
  const isOffers = filterParam === "offers";
  const isWholesalePage = pathname === "/wholesale";
  const isResellerPage = pathname === "/reseller";
  const isTrackingPage = pathname === "/order-tracking";
  const isAboutPage = pathname === "/about-us" || pathname.startsWith("/about-us/");

  const cartContext = useCart();
  const { user, role, isWholesale, isReseller, isAdmin, profile } = useAuth();
  const homeHref = isWholesale ? "/wholesale" : "/";

  const [localSearch, setLocalSearch] = useState("");
  const [liveSearchResults, setLiveSearchResults] = useState([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isVisualSearchOpen, setIsVisualSearchOpen] = useState(false);
  const [isCategoryDrawerOpen, setIsCategoryDrawerOpen] = useState(false);
  const [categories, setCategories] = useState([]);
  const [hoveredCategory, setHoveredCategory] = useState(null);

  const clientSearchCache = useRef(new Map());
  const abortControllerRef = useRef(null);

  const cartCount =
    cartContext?.cartCount !== undefined ? cartContext.cartCount : propsCartCount || 0;

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/categories`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data)) setCategories(data);
      })
      .catch((err) => console.error(err));
  }, []);

  const categoryTree = useMemo(() => buildTree(categories), [categories]);

  const handleOpenCart = () => {
    if (cartContext?.openCart) {
      cartContext.openCart();
    } else if (propsOnOpenCart) {
      propsOnOpenCart();
    }
  };

  const currentSearchValue =
    propsSearchTerm !== undefined ? propsSearchTerm : localSearch;

  useEffect(() => {
    const q = currentSearchValue.trim().toLowerCase();
    if (!q) {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setTimeout(() => {
        setLiveSearchResults([]);
        setIsSearchingLive(false);
      }, 0);
      return;
    }

    // 1. INSTANT CLIENT CACHE HIT (0ms — appears in the blink of an eye!)
    if (clientSearchCache.current.has(q)) {
      setLiveSearchResults(clientSearchCache.current.get(q));
      setIsSearchingLive(false);
      return;
    }

    // 2. Ultra-responsive 120ms debounce with request cancellation
    setIsSearchingLive(true);
    const timer = setTimeout(() => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      fetch(`${API_BASE_URL}/api/products?search=${encodeURIComponent(q)}&limit=8`, {
        signal: controller.signal,
      })
        .then((res) => res.json())
        .then((data) => {
          const items = Array.isArray(data?.products)
            ? data.products
            : Array.isArray(data)
            ? data
            : [];
          clientSearchCache.current.set(q, items);
          setLiveSearchResults(items);
          setIsSearchingLive(false);
        })
        .catch((err) => {
          if (err.name !== "AbortError") {
            setLiveSearchResults([]);
            setIsSearchingLive(false);
          }
        });
    }, 120);

    return () => clearTimeout(timer);
  }, [currentSearchValue]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!event.target.closest(".jt-pill-search-form")) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setIsSearchOpen(false);
    const query = currentSearchValue.trim();
    onSearchChange?.(query);
    if (query) {
      if (pathname !== "/" && pathname !== "/products") {
        router.push(`/products?search=${encodeURIComponent(query)}`);
      }
    } else {
      if (pathname !== "/" && pathname !== "/products") {
        router.push("/products");
      }
    }
  };

  const handleSelectProduct = (productId) => {
    setIsSearchOpen(false);
    router.push(`/products/${productId}`);
  };

  const isStuck = useHideOnScroll(120, 90);

  const renderSearchForm = () => (
    <form
      className="jt-pill-search-form"
      onSubmit={handleSearchSubmit}
    >
      <button
        type="submit"
        className="jt-pill-search-icon"
        style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "inline-flex", alignItems: "center" }}
        title="Search"
        aria-label="Search"
      >
        🔍
      </button>
      <input
        type="text"
        placeholder="Search for products..."
        value={currentSearchValue}
        onFocus={() => setIsSearchOpen(true)}
        onChange={(e) => {
          const val = e.target.value;
          setLocalSearch(val);
          onSearchChange?.(val);
          setIsSearchOpen(true);
        }}
      />
      {currentSearchValue.trim().length > 0 && (
        <button
          type="button"
          className="jt-clear-search-btn"
          onClick={(e) => {
            e.stopPropagation();
            setLocalSearch("");
            onSearchChange?.("");
            setIsSearchOpen(false);
            if (typeof window !== "undefined" && window.location.pathname === "/products") {
              router.replace("/products");
            }
          }}
          title="Clear search"
          aria-label="Clear search"
        >
          ✕
        </button>
      )}

      {/* GOOGLE LENS / VISUAL SEARCH BUTTON */}
      <button
        type="button"
        className="jt-lens-trigger-btn"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsVisualSearchOpen(true);
        }}
        title="Search by image (Google Lens)"
        aria-label="Search by image"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 15C13.6569 15 15 13.6569 15 12C15 10.3431 13.6569 9 12 9C10.3431 9 9 10.3431 9 12C9 13.6569 10.3431 15 12 15Z" stroke="#e07a82" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M4 8V6C4 4.89543 4.89543 4 6 4H8" stroke="#f43f5e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M16 4H18C19.1046 4 20 4.89543 20 6V8" stroke="#f43f5e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M20 16V18C20 19.1046 19.1046 20 18 20H16" stroke="#f43f5e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M8 20H6C4.89543 20 4 19.1046 4 18V16" stroke="#f43f5e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {/* INSTANT LIVE SEARCH POPUP DROPDOWN */}
      {isSearchOpen && currentSearchValue.trim().length > 0 && (
        <div className="jt-live-search-dropdown">
          {liveSearchResults.length > 0 ? (
            <>
              <div className="jt-live-search-header">
                <span>Matching Products ({liveSearchResults.length})</span>
              </div>

              <div className="jt-live-search-list">
                {liveSearchResults.map((product) => {
                  const imageSrc =
                    getImageUrl(product.image) ||
                    "https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=200&auto=format&fit=crop&q=80";

                  const catName =
                    typeof product.category === "object"
                      ? product.category?.name
                      : product.category || "Beauty & Wear";

                  return (
                    <div
                      key={product._id}
                      className="jt-live-search-item"
                      onClick={() => handleSelectProduct(product._id)}
                    >
                      <img
                        src={imageSrc}
                        alt={product.name}
                        className="jt-live-search-thumb"
                        onError={(e) => {
                          e.currentTarget.src =
                            "https://images.unsplash.com/photo-1592945403244-b3fbafd7f539?w=200&auto=format&fit=crop&q=80";
                        }}
                      />

                      <div className="jt-live-search-info">
                        <h5 className="jt-live-search-title">{product.name}</h5>
                        <span className="jt-live-search-cat">{catName}</span>
                        <p className="jt-live-search-price">
                          {product.offerPrice} Tk
                          {product.originalPrice && (
                            <span>{product.originalPrice} Tk</span>
                          )}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="jt-live-search-footer"
                onClick={handleSearchSubmit}
              >
                View all results for &quot;{currentSearchValue}&quot; &rarr;
              </div>
            </>
          ) : isSearchingLive ? (
            <div className="jt-live-search-empty" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", color: "#881337", fontWeight: "600", fontSize: "13px", padding: "18px 16px" }}>
              <span className="jt-search-inline-spinner" />
              <span>প্রোডাক্ট খোঁজা হচ্ছে...</span>
            </div>
          ) : (
            <div className="jt-live-search-empty" style={{ fontSize: "13px", color: "#64748b", padding: "18px 16px" }}>
              &quot;{currentSearchValue}&quot; দিয়ে কোনো প্রোডাক্ট পাওয়া যায়নি
            </div>
          )}
        </div>
      )}
    </form>
  );

  return (
    <>
      {/* Category Drawer Component */}
      <CategoryDrawer
        isOpen={isCategoryDrawerOpen}
        onClose={() => setIsCategoryDrawerOpen(false)}
      />

      {/* FLOATING STICKY COMPACT BAR (PINNED TO TOP ON SCROLL - ALWAYS VISIBLE) */}
      <div
        className={`jt-sticky-floating-bar ${isStuck ? "visible" : ""}`}
        aria-hidden={!isStuck}
      >
        <div className="jt-sticky-floating-inner">
          <button
            type="button"
            className="jt-sticky-bar-hamburger"
            onClick={() => setIsCategoryDrawerOpen(true)}
            title="Open Menu"
            aria-label="Open Navigation Menu"
            tabIndex={isStuck ? 0 : -1}
          >
            ☰
          </button>

          {renderSearchForm()}

          <button
            type="button"
            className="jt-sticky-bar-cart"
            onClick={handleOpenCart}
            title="Open Shopping Cart"
            aria-label={`Open Cart (${cartCount})`}
            tabIndex={isStuck ? 0 : -1}
          >
            <span className="jt-sticky-cart-icon">🛍️</span>
            <span className="jt-sticky-cart-text">Cart</span>
            <span className="jt-sticky-cart-badge">{cartCount}</span>
          </button>
        </div>
      </div>

      {/* MAIN FULL HEADER (AT TOP OF PAGE) */}
      <header className="jt-header-new">
        {/* TOP ANNOUNCEMENT BAR */}
        <div className="jt-top-announcement-bar" style={isWholesale ? { background: "linear-gradient(135deg, #881337, #9f1239)" } : isReseller ? { background: "linear-gradient(135deg, #be123c, #881337)" } : undefined}>
          <div className="jt-announcement-content">
            {isWholesale ? (
              <>
                <span>🏬 LIORA B2B Wholesale Portal</span>
                <span className="jt-announcement-divider">|</span>
                <span>Verified Partner: <strong>{profile?.businessName || profile?.name || user?.email}</strong></span>
                <span className="jt-announcement-divider">|</span>
                <span>📞 B2B Helpline: +8801837223147</span>
              </>
            ) : isReseller ? (
              <>
                <span>🚀 LIORA Reseller Dropship Hub</span>
                <span className="jt-announcement-divider">|</span>
                <span>Reseller Partner: <strong>{profile?.resellerStoreName || profile?.name || user?.email}</strong></span>
                <span className="jt-announcement-divider">|</span>
                <span>💰 Wallet: ৳{profile?.walletBalance || 0}</span>
              </>
            ) : (
              <>
                <span style={{ fontWeight: 800, color: "#fef08a" }}>🎉 LIORA আসল উৎসব লাইভ</span>
                <span className="jt-announcement-divider">•</span>
                <span>✨ নকল নয়, শুধু আসলের উৎসব! অথেনটিক স্কিনকেয়ারে আকর্ষণীয় ছাড়</span>
                <span className="jt-announcement-divider">•</span>
                <span>🚚 ফ্রি ডেলিভারি (শুধু রিটেইল): ঢাকায় ৳১৯৯৯ | সারাদেশে ৳২৯৯৯</span>
                <span className="jt-announcement-divider">•</span>
                <span>💵 সারা বাংলাদেশে ক্যাশ অন ডেলিভারি (COD)</span>
                <span className="jt-announcement-divider">•</span>
                <span>🛡️ ১০০% আসল আমদানিকৃত প্রোডাক্ট গ্যারান্টি</span>
              </>
            )}
          </div>
        </div>

        {/* MAIN LOGO & HEADER ROW */}
        <div className="jt-header-logo-row">
          <div className="jt-header-logo-container">
            <button
              type="button"
              className="jt-hamburger-btn"
              onClick={() => setIsCategoryDrawerOpen(true)}
              title="Open Menu"
              aria-label="Open Navigation Menu"
            >
              ☰
            </button>

            <Link href={homeHref} className="jt-logo-center-link">
              <LioraLogo />
            </Link>

            <button type="button" className="jt-cart-pill-btn" onClick={handleOpenCart}>
              <span className="jt-cart-icon">🛍️</span> Cart ({cartCount})
            </button>
          </div>
        </div>

        {/* SEARCH BAR ROW (Clean in main header - NO double buttons!) */}
        <div className="jt-header-search-container">
          {renderSearchForm()}

          {/* ✨ SKINORA AI CONCIERGE STRIP (Admin Testing Mode Only) */}
          {isAdmin && !isWholesale && !isReseller && (
            <div
              className="jt-header-concierge-strip"
              onClick={() => {
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("openSkinora"));
                }
              }}
              role="button"
              tabIndex={0}
              title="Open Skinora AI Skincare Assistant (Admin Testing)"
            >
              <div className="jt-concierge-strip-left">
                <span className="jt-concierge-sparkle">✨</span>
                <span className="jt-concierge-title">Skinora AI [Admin Test]:</span>
                <span className="jt-concierge-subtitle">টেস্টিং কনসোল — প্রোডাক্ট ও পরামর্শ যাচাই করুন</span>
              </div>
              <span className="jt-concierge-action">টেস্ট করুন ➔</span>
            </div>
          )}
        </div>

        {/* HORIZONTAL PILL NAV TABS STRIP */}
        <div className="jt-header-tabs-strip">
        <div className="jt-tabs-strip-inner" style={{
          display: 'flex', gap: 8, flexWrap: 'nowrap',
          overflowX: 'auto', WebkitOverflowScrolling: 'touch',
          width: '100%', minWidth: 0,
          padding: '8px 12px', scrollbarWidth: 'none'
        }}>
          {isWholesale ? (
            <>
              <Link href="/wholesale" className={`jt-tab-pill ${pathname === "/wholesale" ? "active" : ""}`} style={{ background: "#881337", color: "#fff", fontWeight: 800 }}>
                <span className="jt-tab-icon">🏬</span> Wholesale Home
              </Link>
              <button
                type="button"
                className="jt-tab-pill"
                onClick={() => setIsCategoryDrawerOpen(true)}
              >
                <span className="jt-tab-icon">🔲</span> Wholesale Categories
              </button>
              <Link href="/wholesale#quotation" className="jt-tab-pill" style={{ color: "#be123c", fontWeight: 700 }}>
                <span className="jt-tab-icon">📋</span> Price Quotation & PDF
              </Link>
              <Link href="/account/orders" className="jt-tab-pill">
                <span className="jt-tab-icon">📦</span> My Wholesale Orders
              </Link>
              <a href="https://wa.me/8801837223147" target="_blank" rel="noopener noreferrer" className="jt-tab-pill" style={{ color: "#16a34a", fontWeight: 700 }}>
                <span className="jt-tab-icon">💬</span> B2B VIP Helpline
              </a>
            </>
          ) : isReseller ? (
            <>
              <Link href="/" className={`jt-tab-pill ${isHome ? "active" : ""}`}>
                <span className="jt-tab-icon">🏠</span> Home
              </Link>
              <Link href="/reseller" className={`jt-tab-pill ${pathname === "/reseller" ? "active" : ""}`} style={{ background: "#be123c", color: "#fff", fontWeight: 800 }}>
                <span className="jt-tab-icon">🚀</span> Reseller Hub
              </Link>
              <Link href="/reseller#wallet" className="jt-tab-pill" style={{ color: "#059669", fontWeight: 700 }}>
                <span className="jt-tab-icon">💰</span> Wallet (৳{profile?.walletBalance || 0})
              </Link>
              <Link href="/account/orders" className="jt-tab-pill">
                <span className="jt-tab-icon">📦</span> Reseller Orders
              </Link>
              <Link href="/products" className="jt-tab-pill">
                <span className="jt-tab-icon">🛍️</span> Browse Products
              </Link>
            </>
          ) : (
            <>
              <Link href="/" className={`jt-tab-pill ${isHome ? "active" : ""}`}>
                <span className="jt-tab-icon">🏠</span> Home
              </Link>
          <div
            className="jt-tab-pill-dropdown-wrapper"
            style={{ position: "relative" }}
            onMouseEnter={() => setHoveredCategory("root")}
            onMouseLeave={() => setHoveredCategory(null)}
          >
            <button
              type="button"
              className="jt-tab-pill"
              onClick={() => setIsCategoryDrawerOpen(true)}
            >
              <span className="jt-tab-icon">🔲</span> Categories
            </button>
            {hoveredCategory === "root" && categoryTree.length > 0 && (
              <div
                style={{
                  position: "absolute",
                  top: "100%",
                  left: 0,
                  width: 260,
                  background: "#fff",
                  boxShadow: "0 10px 25px rgba(0,0,0,0.1)",
                  borderRadius: 12,
                  padding: "8px 0",
                  zIndex: 9999,
                  border: "1px solid #e2e8f0",
                }}
              >
                {categoryTree.map((cat) => (
                  <div
                    key={cat._id}
                    style={{ position: "relative" }}
                    onMouseEnter={() => setHoveredCategory(cat._id)}
                    onMouseLeave={() => setHoveredCategory("root")}
                  >
                    <div
                      onClick={() => router.push(`/products?category=${cat._id}`)}
                      style={{
                        padding: "10px 16px",
                        cursor: "pointer",
                        fontWeight: 600,
                        fontSize: 14,
                        color: "#334155",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        background: hoveredCategory === cat._id ? "#f1f5f9" : "#fff",
                      }}
                    >
                      {cat.name}
                      {cat.children?.length > 0 && <span>▶</span>}
                    </div>
                    {hoveredCategory === cat._id && cat.children?.length > 0 && (
                      <div
                        style={{
                          position: "absolute",
                          top: 0,
                          left: "100%",
                          width: 240,
                          background: "#fff",
                          boxShadow: "0 10px 25px rgba(0,0,0,0.1)",
                          borderRadius: 12,
                          padding: "8px 0",
                          border: "1px solid #e2e8f0",
                        }}
                      >
                        {cat.children.map((child) => (
                          <div
                            key={child._id}
                            style={{ position: "relative" }}
                          >
                            <div
                              onClick={() => router.push(`/products?category=${child._id}`)}
                              style={{
                                padding: "8px 16px",
                                cursor: "pointer",
                                fontWeight: 500,
                                fontSize: 13,
                                color: "#475569",
                              }}
                              onMouseEnter={(e) => e.currentTarget.style.background = "#f8fafc"}
                              onMouseLeave={(e) => e.currentTarget.style.background = "#fff"}
                            >
                              {child.name}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <Link href="/products" className={`jt-tab-pill ${isProducts ? "active" : ""}`}>
            <span className="jt-tab-icon">🛍️</span> Products
          </Link>
          <Link href="/products?filter=offers" className={`jt-tab-pill ${isOffers ? "active" : ""}`}>
            <span className="jt-tab-icon">🏷️</span> Offers
          </Link>
          <Link
            href="/wholesale"
            className={`jt-tab-pill ${isWholesalePage ? "active" : ""}`}
            style={{
              background: isWholesale ? "#ede9fe" : undefined,
              color: isWholesale ? "#6d28d9" : "#be123c",
              fontWeight: "700",
            }}
          >
            <span className="jt-tab-icon">🏬</span> Wholesale
            {isWholesale && <span style={{ fontSize: 9, background: "#6d28d9", color: "#fff", padding: "1px 5px", borderRadius: 10, marginLeft: 4 }}>VIP</span>}
          </Link>
          <Link
            href="/reseller"
            className={`jt-tab-pill ${isResellerPage ? "active" : ""}`}
            style={{
              background: isReseller ? "#ffe4e6" : undefined,
              color: isReseller ? "#be123c" : "#9f1239",
              fontWeight: "700",
            }}
          >
            <span className="jt-tab-icon">🚀</span> Reseller Hub
          </Link>
          <Link href="/order-tracking" className={`jt-tab-pill ${isTrackingPage ? "active" : ""}`}>
            <span className="jt-tab-icon">📦</span> Track Order
          </Link>
          <Link href="/about-us" className={`jt-tab-pill ${isAboutPage ? "active" : ""}`}>
            <span className="jt-tab-icon">👥</span> About Us
          </Link>
            </>
          )}
        </div>
      </div>

      {/* Dedicated Sticky Product Details Navigation Tabs Row (Overview, Ratings, Product Details, Recommendations) */}
      {showProductTabs && (
        <div className="jt-header-tabs-row">
          <div className="jt-product-tabs-inner">
            <button
              type="button"
              className={`jt-product-tab-item ${activeProductTab === 'overview' ? 'active' : ''}`}
              onClick={() => onProductTabClick?.('overview')}
            >
              Overview
            </button>
            <button
              type="button"
              className={`jt-product-tab-item ${activeProductTab === 'ratings' ? 'active' : ''}`}
              onClick={() => onProductTabClick?.('ratings')}
            >
              Ratings
            </button>
            <button
              type="button"
              className={`jt-product-tab-item ${activeProductTab === 'details' ? 'active' : ''}`}
              onClick={() => onProductTabClick?.('details')}
            >
              Product Details
            </button>
            <button
              type="button"
              className={`jt-product-tab-item ${activeProductTab === 'recommendations' ? 'active' : ''}`}
              onClick={() => onProductTabClick?.('recommendations')}
            >
              Recommendations
            </button>
          </div>
        </div>
      )}
    </header>

    {/* GOOGLE LENS VISUAL SEARCH MODAL */}
    <VisualSearchModal
      isOpen={isVisualSearchOpen}
      onClose={() => setIsVisualSearchOpen(false)}
      onSearch={(q) => {
        onSearchChange?.(q);
        if (pathname !== "/" && pathname !== "/products") {
          router.push(`/products?search=${encodeURIComponent(q)}`);
        }
        setIsVisualSearchOpen(false);
      }}
    />
    </>
  );
}