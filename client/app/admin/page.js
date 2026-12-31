"use client";

import { useEffect, useState, useMemo } from "react";
import AdminOrders from "@/components/AdminOrders";
import { downloadInvoicePdf } from "@/lib/invoicePdf";
import { useRouter } from "next/navigation";
import { API_BASE_URL, getAuthHeaders, getImageUrl } from "@/lib/api";
import ProductForm from "@/components/admin/ProductForm";
import CategoryManager from "@/components/admin/CategoryManager";
import StatCard from "@/components/StatCard";
import AdminStorefrontPOS from "@/components/admin/AdminStorefrontPOS";
import AdminUserManager from "@/components/admin/AdminUserManager";
import B2BManager from "@/components/admin/B2BManager";
import WholesaleCatalog from "@/components/admin/WholesaleCatalog";
import ErrorBoundary from "@/components/ErrorBoundary";
import { buildTree, flattenWithPath } from "@/lib/categoryTree";
import { useAuth } from "@/components/AuthProvider";
import BannerManager from "@/components/admin/BannerManager";
import AboutTeamManager from "@/components/admin/AboutTeamManager";
import CampusCouponManager from "@/components/admin/CampusCouponManager";
import DeliveredProfitSheet from "@/components/admin/DeliveredProfitSheet";
import BangladeshDeliveryMap from "@/components/admin/BangladeshDeliveryMap";

// Helper to get selected category ID and all its descendant category IDs
function getCategoryAndDescendantIds(selectedCatId, allCategories = []) {
  if (!selectedCatId || selectedCatId === "all") return null;

  const targetIds = new Set();
  const strSelected = String(selectedCatId).trim().toLowerCase();

  // Find category by ID or name
  const foundCat = allCategories.find(
    (c) =>
      String(c._id).toLowerCase() === strSelected ||
      String(c.name).trim().toLowerCase() === strSelected
  );

  const rootId = foundCat ? String(foundCat._id) : String(selectedCatId);
  targetIds.add(rootId);
  if (foundCat?.name) {
    targetIds.add(String(foundCat.name).trim().toLowerCase());
  }

  // Traverse tree to get all descendants (children, grandchildren, etc.)
  const queue = [rootId];
  const visited = new Set([rootId]);

  while (queue.length > 0) {
    const currentId = queue.shift();

    allCategories.forEach((c) => {
      const cId = String(c._id);
      const parentId = c.parent ? String(c.parent?._id || c.parent) : null;
      const hasInAncestors =
        c.ancestors &&
        Array.isArray(c.ancestors) &&
        c.ancestors.some((a) => String(a?._id || a) === currentId);

      if ((parentId === currentId || hasInAncestors) && !visited.has(cId)) {
        visited.add(cId);
        targetIds.add(cId);
        if (c.name) targetIds.add(String(c.name).trim().toLowerCase());
        queue.push(cId);
      }
    });
  }

  return targetIds;
}

export default function AdminPage() {
  const router = useRouter();
  const { user: authUser, isAdmin, loading: authLoading, logout } = useAuth();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [message, setMessage] = useState("");
  const [editingProduct, setEditingProduct] = useState(null);
  const [quickPriceProduct, setQuickPriceProduct] = useState(null);
  const [quickPriceForm, setQuickPriceForm] = useState({ offerPrice: "", originalPrice: "", purchasePrice: "" });
  const [quickPriceSaving, setQuickPriceSaving] = useState(false);
  const [quickPriceMsg, setQuickPriceMsg] = useState("");

  // Slide-out Drawer State
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Active Tab State (কোন পেজটি এখন দেখাবে তার জন্য)
  const [activeTab, setActiveTab] = useState("dashboard");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  // Report states
  const [reportFilter, setReportFilter] = useState("30"); // ডিফল্ট ৩০ দিন (মান্থলি)
  const [reportData, setReportData] = useState([]);
  const [stockCategoryFilter, setStockCategoryFilter] = useState("all");
  const [stockViewMode, setStockViewMode] = useState("cards"); // 'cards' or 'table'
  const [reportViewMode, setReportViewMode] = useState("cards"); // 'cards' or 'table'
  const [reportSellerFilter, setReportSellerFilter] = useState("all"); // 'all' | 'Owner' | 'Partner'

  // Manage Products Advanced Controls State
  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("all");
  const [productStockFilter, setProductStockFilter] = useState("all");
  const [productSortBy, setProductSortBy] = useState("newest");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 8;

  const categoryOptions = useMemo(() => {
    try {
      return flattenWithPath(buildTree(categories));
    } catch {
      return categories;
    }
  }, [categories]);

  const [settings, setSettings] = useState({
    brandName: "",
    brandSubtitle: "",
    heroTitle: "",
    heroText: "",
    heroImage: "",
    offerText: "",
    promoSlides: [],
    flashTitle: "",
    flashSubtitle: "",
    flashButtonText: "",
    flashButtonLink: "",
    flashDurationHours: 6,
  });

  const handleLogout = async () => {
    try {
      if (logout) {
        await logout();
      }
    } catch (err) {
      console.error("Logout error:", err);
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("jt_admin_logged_in");
      localStorage.removeItem("jt_admin_token");
      localStorage.removeItem("jt_admin_user");
      window.location.href = "/login";
    }
  };

  const uploadToCloudinary = async (file) => {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", "liora_store");

    const res = await fetch("https://api.cloudinary.com/v1_1/dlgubaefs/image/upload", {
      method: "POST",
      body: formData,
    });

    if (!res.ok) {
      throw new Error("Failed to upload image to Cloudinary");
    }

    const data = await res.json();
    return data.secure_url;
  };

  const [formData, setFormData] = useState({
    name: "",
    category: "",
    purchasePrice: "",
    originalPrice: "",
    offerPrice: "",
    stockQuantity: "",
    discountBadge: "",
    description: "",
    stockStatus: "In Stock",
    image: "",
    image2: "",
    image3: "",
    rating: "",
    reviewCount: "",
    isFeatured: false,
    isTrending: false,
    isNewArrival: false,
  });

  const loadCategories = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/categories`);
      const data = await res.json();
      setCategories(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    }
  };

  const loadProducts = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/products?admin=1&limit=10000&_t=${Date.now()}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const data = await res.json();
      const list = Array.isArray(data) ? data : (Array.isArray(data?.products) ? data.products : []);
      setProducts(list);
    } catch (err) {
      console.error(err);
    }
  };

  const loadSettings = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/settings`);
      const data = await res.json();

      setSettings({
        brandName: data.brandName || "",
        brandSubtitle: data.brandSubtitle || "",
        heroTitle: data.heroTitle || "",
        heroText: data.heroText || "",
        heroImage: data.heroImage || "",
        offerText: data.offerText || "",
        promoSlides: Array.isArray(data.promoSlides) ? data.promoSlides : [],
        flashTitle: data.flashTitle || "Limited Time Special Offer",
        flashSubtitle:
          data.flashSubtitle ||
          "Grab selected trending products before the timer runs out.",
        flashButtonText: data.flashButtonText || "Shop Flash Sale",
        flashButtonLink: data.flashButtonLink || "/products",
        flashDurationHours: data.flashDurationHours || 6,
      });
    } catch (error) {
      console.error(error);
    }
  };

  const loadReports = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/reports`, {
        cache: "no-store",
        headers: getAuthHeaders(),
      });
      if (res.ok) {
        const data = await res.json();
        setReportData(data.orders || []);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (activeTab === "reports") {
      loadReports();
    }
  }, [activeTab]);

  useEffect(() => {
    if (authLoading) return;

    // If a logged-in Firebase user is NOT an admin, immediately kick out to /account!
    if (authUser && !isAdmin) {
      localStorage.removeItem("jt_admin_logged_in");
      localStorage.removeItem("jt_admin_token");
      localStorage.removeItem("jt_admin_user");
      router.push("/account");
      return;
    }

    if (isAdmin) {
      setIsAuthenticated(true);
      loadCategories();
      loadProducts();
      loadSettings();
      loadReports();
    } else {
      router.push("/login?redirect=/admin");
    }
  }, [router, isAdmin, authUser, authLoading]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const resetForm = () => {
    setFormData({
      name: "",
      category: "",
      purchasePrice: "",
      originalPrice: "",
      offerPrice: "",
      stockQuantity: "",
      discountBadge: "",
      description: "",
      stockStatus: "In Stock",
      stockStatus: "In Stock",
      image: "",
      isFeatured: false,
      isTrending: false,
      isNewArrival: false,
    });
    setEditingProduct(null);
  };

  const handleSlideChange = (index, field, value) => {
    const updatedSlides = settings.promoSlides.map((slide, i) =>
      i === index ? { ...slide, [field]: value } : slide
    );

    setSettings((prev) => ({
      ...prev,
      promoSlides: updatedSlides,
    }));
  };

  const handleSlideImageUpload = async (index, file) => {
    if (!file) return;
    setMessage("⏳ Uploading slide image to Cloudinary...");

    try {
      const imageUrl = await uploadToCloudinary(file);
      handleSlideChange(index, "image", imageUrl);
      setMessage("✅ Slide image uploaded! Now click '💾 Save Settings' below.");
    } catch (error) {
      setMessage("❌ Failed to upload slide image.");
      console.error(error);
    }
  };

  const addSlide = () => {
    setSettings({
      ...settings,
      promoSlides: [
        ...settings.promoSlides,
        {
          badge: "",
          title: "",
          subtitle: "",
          buttonText: "",
          buttonLink: "",
          image: "",
        },
      ],
    });
  };

  const handleHeroImageUpload = async (file) => {
    if (!file) return;
    setMessage("⏳ Uploading hero image to Cloudinary...");

    try {
      const imageUrl = await uploadToCloudinary(file);
      setSettings((prev) => ({ ...prev, heroImage: imageUrl }));
      setMessage("✅ Hero banner image uploaded! Click '💾 Save Settings' below.");
    } catch (error) {
      setMessage("❌ Failed to upload hero image.");
      console.error(error);
    }
  };

  const removeSlide = (index) => {
    const updatedSlides = settings.promoSlides.filter((_, i) => i !== index);

    setSettings({
      ...settings,
      promoSlides: updatedSlides,
    });
  };

  const savePromoSlides = async () => {
    setIsSavingSettings(true);
    setMessage("⏳ Saving settings to MongoDB server...");
    try {
      const res = await fetch(`${API_BASE_URL}/api/settings`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify(settings),
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.message || "Failed to save settings");
      }

      setMessage("✅ Settings & Cover Images saved successfully!");
      if (result.promoSlides) {
        setSettings(result);
      }
    } catch (error) {
      setMessage(`❌ Save Failed: ${error.message}`);
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleProductImageUpload = async (file, fieldName = "image") => {
    if (!file) return;
    const label = fieldName === "image" ? "Image 1" : fieldName === "image2" ? "Image 2" : "Image 3";
    setMessage(`⏳ Uploading ${label} to Cloudinary...`);

    try {
      const imageUrl = await uploadToCloudinary(file);
      setFormData((prev) => ({ ...prev, [fieldName]: imageUrl }));
      setMessage(`✅ ${label} uploaded successfully!`);
    } catch (error) {
      setMessage(`❌ Failed to upload ${label}.`);
      console.error(error);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage(editingId ? "⏳ Updating product..." : "⏳ Saving product...");

    try {
      const finalProduct = {
        ...formData,
        purchasePrice: Number(formData.purchasePrice),
        originalPrice: Number(formData.originalPrice),
        offerPrice: Number(formData.offerPrice),
        stockQuantity: Number(formData.stockQuantity),
        image: formData.image || "",
        image2: formData.image2 || "",
        image3: formData.image3 || "",
        images: [formData.image, formData.image2, formData.image3].filter(Boolean),
      };

      const url = editingId
        ? `${API_BASE_URL}/api/products/${editingId}`
        : `${API_BASE_URL}/api/products`;

      const method = editingId ? "PUT" : "POST";

      const productRes = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(finalProduct),
      });

      const productResult = await productRes.json();

      if (!productRes.ok) {
        throw new Error(productResult.message || "Save failed");
      }

      setMessage(
        editingId
          ? "✅ Product updated successfully!"
          : "✅ Product added successfully!"
      );
      resetForm();
      loadProducts();
    } catch (error) {
      setMessage(`❌ Product Save Failed: ${error.message}`);
    }
  };

  const handleDeleteProduct = async (id) => {
    const confirmDelete = window.confirm("Are you sure you want to delete this product?");
    if (!confirmDelete) return;

    // Optimistically update local UI state
    setProducts((prev) => prev.filter((p) => p._id !== id));

    try {
      const res = await fetch(`${API_BASE_URL}/api/products/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });

      const result = await res.json();

      if (!res.ok) {
        throw new Error(result.message || "Delete failed");
      }

      setMessage("✓ Product deleted successfully");
      loadProducts();
    } catch (error) {
      setMessage(`❌ Delete Error: ${error.message}`);
      loadProducts();
    }
  };

  const handleClearAllProducts = async () => {
    const confirmClear = window.confirm("Are you sure you want to delete ALL products to start adding your real products?");
    if (!confirmClear) return;

    setProducts([]);

    try {
      const res = await fetch(`${API_BASE_URL}/api/products/clear-all`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        throw new Error("Clear failed");
      }

      setMessage("✓ All products deleted successfully! You can now add your real products.");
      loadProducts();
    } catch (error) {
      setMessage(`❌ Clear Error: ${error.message}`);
      loadProducts();
    }
  };

  const handleToggleSlider = async (product) => {
    try {
      // আমরা নতুন /slider রাউট বাদ দিয়ে, আপনার আগে থেকে কাজ করা "Edit Product" রাউট ব্যবহার করছি
      const res = await fetch(`${API_BASE_URL}/api/products/${product._id}`, {
        method: "PUT", // আপনার সিস্টেমে প্রোডাক্ট আপডেটের লিগ্যাল মেথড
        headers: getAuthHeaders(),
        body: JSON.stringify({ ...product, isSlider: !product.isSlider })
      });
      
      if (res.ok) {
        // UI আপডেট 
        setProducts(products.map(p => 
          p._id === product._id ? { ...p, isSlider: !product.isSlider } : p
        ));
        alert(!product.isSlider ? "✅ স্লাইডারে সফলভাবে যুক্ত হয়েছে!" : "❌ স্লাইডার থেকে রিমুভ করা হয়েছে!");
      } else {
        const errorData = await res.json();
        alert(`⚠️ সার্ভার এরর: ${errorData.message}`);
      }
    } catch (error) {
      alert("⚠️ নেটওয়ার্ক বা ফেচ এরর: " + error.message);
    }
  };

  const handleEditProduct = (product) => {
    setEditingProduct(product);
    setActiveTab("add-product");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleOpenQuickPrice = (product) => {
    setQuickPriceProduct(product);
    setQuickPriceForm({
      offerPrice: product.offerPrice ?? "",
      originalPrice: product.originalPrice ?? product.offerPrice ?? "",
      purchasePrice: product.purchasePrice ?? "",
    });
    setQuickPriceMsg("");
  };

  const handleSaveQuickPrice = async (e) => {
    if (e) e.preventDefault();
    if (!quickPriceProduct || quickPriceSaving) return;

    let offer = Number(quickPriceForm.offerPrice);
    let orig = Number(quickPriceForm.originalPrice);
    if (!orig && offer) orig = offer;
    if (!offer && orig) offer = orig;
    if (offer > orig) orig = offer;

    if (!offer || offer <= 0) {
      setQuickPriceMsg("❌ সঠিক বিক্রয় মূল্য দিন");
      return;
    }

    setQuickPriceSaving(true);
    setQuickPriceMsg("⏳ আপডেট হচ্ছে...");

    try {
      const res = await fetch(`${API_BASE_URL}/api/products/${quickPriceProduct._id}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          offerPrice: offer,
          originalPrice: orig,
          purchasePrice: quickPriceForm.purchasePrice !== "" ? Number(quickPriceForm.purchasePrice) : undefined,
        }),
      });

      const updated = await res.json();
      if (!res.ok) {
        throw new Error(updated.message || "প্রাইস আপডেট ব্যর্থ হয়েছে");
      }

      // Optimistically update products state immediately
      setProducts((prev) =>
        prev.map((p) => (p._id === quickPriceProduct._id ? { ...p, ...updated } : p))
      );

      setQuickPriceMsg("✅ দাম সফলভাবে আপডেট হয়েছে!");
      setTimeout(() => {
        setQuickPriceProduct(null);
        setQuickPriceMsg("");
        loadProducts();
      }, 700);
    } catch (err) {
      setQuickPriceMsg(`❌ ${err.message}`);
    } finally {
      setQuickPriceSaving(false);
    }
  };



  // Filter & Sort Products for Manage Products section
  const filteredAndSortedProducts = useMemo(() => {
    const safeProducts = Array.isArray(products) ? products : [];
    let result = [...safeProducts];

    if (productSearch && typeof productSearch === "string" && productSearch.trim()) {
      const keyword = productSearch.trim().toLowerCase();
      result = result.filter(
        (p) =>
          (p && p.name && String(p.name).toLowerCase().includes(keyword)) ||
          (p && p.description && String(p.description).toLowerCase().includes(keyword)) ||
          (p && p.category && typeof p.category === "object" && p.category.name && String(p.category.name).toLowerCase().includes(keyword))
      );
    }

    if (productCategoryFilter && productCategoryFilter !== "all") {
      const prodMatchingCategoryIds = getCategoryAndDescendantIds(
        productCategoryFilter,
        categories
      );
      if (prodMatchingCategoryIds) {
        result = result.filter((p) => {
          if (!p) return false;
          const catId = String(p.category?._id || p.category || "");
          const catName = p.category?.name
            ? String(p.category.name).trim().toLowerCase()
            : typeof p.category === "string"
            ? p.category.trim().toLowerCase()
            : "";
          return (
            prodMatchingCategoryIds.has(catId) ||
            (catName && prodMatchingCategoryIds.has(catName))
          );
        });
      }
    }

    if (productStockFilter && productStockFilter !== "all") {
      result = result.filter((p) => p && p.stockStatus === productStockFilter);
    }

    if (productSortBy === "price-low") {
      result.sort((a, b) => (Number(a?.offerPrice) || 0) - (Number(b?.offerPrice) || 0));
    } else if (productSortBy === "price-high") {
      result.sort((a, b) => (Number(b?.offerPrice) || 0) - (Number(a?.offerPrice) || 0));
    } else if (productSortBy === "name") {
      result.sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || "")));
    } else {
      result.sort(
        (a, b) => new Date(b?.createdAt || 0) - new Date(a?.createdAt || 0)
      );
    }

    return result;
  }, [
    products,
    productSearch,
    productCategoryFilter,
    productStockFilter,
    productSortBy,
    categories,
  ]);

  const totalPages =
    Math.ceil(filteredAndSortedProducts.length / itemsPerPage) || 1;

  const paginatedProducts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredAndSortedProducts.slice(start, start + itemsPerPage);
  }, [filteredAndSortedProducts, currentPage, itemsPerPage]);

  // Fetch Reports Logic
  useEffect(() => {
    if (activeTab === "reports") {
      const fetchReports = async () => {
        try {
          const res = await fetch(`${API_BASE_URL}/api/admin/reports`, { 
            headers: {
              Authorization: `Bearer ${localStorage.getItem("jt_admin_token")}`
            }
          });
          const data = await res.json();
          setReportData(data.orders || []);
        } catch (err) {
          console.error("Failed to fetch reports", err);
        }
      };
      fetchReports();
    }
  }, [activeTab]);

  // Excel-like Calculation based on selected Time & Seller Filter
  let totalRevenue = 0;
  let totalCost = 0;
  let totalProfit = 0;
  let totalDiscounts = 0;
  const soldItems = [];

  const now = new Date();
  
  // 1. Time-filtered Delivered Orders (সব ডেলিভারড অর্ডার)
  const timeFilteredOrders = reportData.filter((order) => {
    const isDelivered = ["delivered", "completed"].includes(String(order.status || "").toLowerCase());
    if (!isDelivered) return false;

    if (reportFilter === "all") return true;
    const days = parseInt(reportFilter);
    const cutoffDate = new Date();
    cutoffDate.setDate(now.getDate() - days);
    return new Date(order.createdAt) >= cutoffDate;
  });

  // 2. Fund & Money Position (টাকা কার কাছে আছে: Owner vs Partner)
  let ownerRevenue = 0;
  let ownerCost = 0;
  let ownerProfit = 0;
  let ownerOrderCount = 0;

  let partnerRevenue = 0;
  let partnerCost = 0;
  let partnerProfit = 0;
  let partnerOrderCount = 0;

  timeFilteredOrders.forEach((order) => {
    const rawShipper = (order.shippedBy || "").toLowerCase();
    const seller = rawShipper === "arif" || rawShipper === "partner" ? "Arif" : "Jisan";
    const orderDiscount = Number(order.discount) || 0;
    let ordRev = 0;
    let ordCost = 0;

    (order.items || []).forEach((item) => {
      const buyPrice = Number(item.purchasePrice || item.costAtSale || 0);
      const sellPrice = Number(item.price !== undefined && item.price !== null ? item.price : (item.offerPrice || 0));
      const qty = Number(item.quantity || 1);
      ordRev += sellPrice * qty;
      ordCost += buyPrice * qty;
    });

    const netOrdRev = Math.max(0, ordRev - orderDiscount);
    const netOrdProfit = netOrdRev - ordCost;

    if (seller === "Jisan") {
      ownerRevenue += netOrdRev;
      ownerCost += ordCost;
      ownerProfit += netOrdProfit;
      ownerOrderCount += 1;
    } else {
      partnerRevenue += netOrdRev;
      partnerCost += ordCost;
      partnerProfit += netOrdProfit;
      partnerOrderCount += 1;
    }
  });

  // 3. Filter orders based on reportSellerFilter
  const filteredOrders = timeFilteredOrders.filter((order) => {
    if (reportSellerFilter === "all") return true;
    const rawShipper = (order.shippedBy || "").toLowerCase();
    const seller = rawShipper === "arif" || rawShipper === "partner" ? "Arif" : "Jisan";
    return seller === reportSellerFilter;
  });

  filteredOrders.forEach((order) => {
    const orderDiscount = Number(order.discount) || 0;
    totalDiscounts += orderDiscount;

    (order.items || []).forEach((item) => {
      const buyPrice = Number(item.purchasePrice || item.costAtSale || 0);
      const sellPrice = Number(item.price !== undefined && item.price !== null ? item.price : (item.offerPrice || 0));
      const origPrice = Number(item.originalPrice || sellPrice);
      const qty = Number(item.quantity || 1);

      const rowRevenue = sellPrice * qty;
      const rowCost = buyPrice * qty;
      const rowProfit = rowRevenue - rowCost;

      // শতকরা হিসাব (Percentage Calculation)
      const discountPct = origPrice > 0 ? Math.round(((origPrice - sellPrice) / origPrice) * 100) : 0;
      const profitPct = buyPrice > 0 ? Math.round(((sellPrice - buyPrice) / buyPrice) * 100) : (rowProfit > 0 ? 100 : 0);

      totalRevenue += rowRevenue;
      totalCost += rowCost;
      totalProfit += rowProfit;

      const rawShipper = (order.shippedBy || "").toLowerCase();
      const seller = rawShipper === "arif" || rawShipper === "partner" ? "Arif" : "Jisan";

      soldItems.push({
        date: new Date(order.createdAt).toLocaleDateString(),
        orderId: order.orderNumber || order._id,
        seller,
        name: item.productName || item.name || "Product Item",
        category: item.categoryName || "Product", // ক্যাটাগরি নাম
        buyPrice,
        sellPrice,
        qty,
        discountPct,
        profitPct,
        rowProfit,
        order: order,
      });
    });
  });

  // Deduct order-level discounts from Total Revenue and Net Profit
  totalRevenue = Math.max(0, totalRevenue - totalDiscounts);
  totalProfit = totalRevenue - totalCost;

  const overallProfitPct = totalCost > 0 ? Math.round((totalProfit / totalCost) * 100) : 0;

  // Stock Calculation Logic
  let totalStockItems = 0;
  let outOfStockCount = 0;
  let lowStockCount = 0;
  let totalStockValue = 0; // গোডাউনে মোট কত টাকার মাল আছে (কেনার দাম অনুযায়ী)

  const stockMatchingCategoryIds = useMemo(() => {
    return getCategoryAndDescendantIds(stockCategoryFilter, categories);
  }, [stockCategoryFilter, categories]);

  // products স্টেট থেকে ডেটা ফিল্টার করা (মেইন ক্যাটাগরি সিলেক্ট করলে তার ভেতরের সব সাবক্যাটাগরির প্রোডাক্টও অন্তর্ভুক্ত হবে)
  const filteredStock = useMemo(() => {
    return (products || []).filter((p) => {
      if (!stockMatchingCategoryIds) return true;
      const catId = String(p.category?._id || p.category || "");
      const catName = p.category?.name
        ? String(p.category.name).trim().toLowerCase()
        : typeof p.category === "string"
        ? p.category.trim().toLowerCase()
        : "";
      return (
        stockMatchingCategoryIds.has(catId) ||
        (catName && stockMatchingCategoryIds.has(catName))
      );
    });
  }, [products, stockMatchingCategoryIds]);

  filteredStock.forEach((p) => {
    const qty = Number(p.stockQuantity || 0);
    const buyPrice = Number(p.purchasePrice || 0);
    
    totalStockItems += qty;
    totalStockValue += (qty * buyPrice);
    
    if (qty === 0) outOfStockCount++;
    else if (qty <= 5) lowStockCount++;
  });

  if (!isAuthenticated) return null;

  if (activeTab === "storefront") {
    return (
      <AdminStorefrontPOS onBackToDashboard={() => setActiveTab("dashboard")} />
    );
  }

  return (
    <main id="top" className="jt-admin-dashboard">
      {/* Backdrop Overlay for Slide-out Drawer */}
      <div
        className={`jt-admin-sidebar-overlay ${isSidebarOpen ? "open" : ""}`}
        onClick={() => setIsSidebarOpen(false)}
      />

      {/* Slide-out Navigation Drawer */}
      <aside className={`jt-admin-sidebar ${isSidebarOpen ? "open" : ""}`}>
        <div className="jt-admin-sidebar-header">
          <h2>LIORA Beauty & Wear</h2>
          <button
            type="button"
            className="jt-admin-sidebar-close"
            onClick={() => setIsSidebarOpen(false)}
            aria-label="Close Sidebar"
          >
            ✕
          </button>
        </div>

        <ul>
          <li
            className={activeTab === "dashboard" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("dashboard");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            📊 Dashboard
          </li>
          <li
            className={activeTab === "storefront" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("storefront");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              color: activeTab === "storefront" ? "#ffffff" : "#f43f5e",
              fontWeight: "800",
              background: activeTab === "storefront" ? undefined : "#fff1f2",
            }}
          >
            🛒 Live Store (Offline POS)
          </li>
          <li
            className={activeTab === "categories" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("categories");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            📁 Categories
          </li>
          <li
            onClick={() => {
              router.push("/admin/brands");
            }}
          >
            🏷️ Brands
          </li>
          <li
            onClick={() => {
              router.push("/admin/menus");
            }}
          >
            ☰ Menus
          </li>
          <li
            onClick={() => {
              router.push("/admin/marketing");
            }}
            style={{
              background: "linear-gradient(135deg, #e11d48, #be123c)",
              color: "#ffffff",
              fontWeight: "800",
              borderRadius: "8px",
              boxShadow: "0 2px 8px rgba(225, 29, 72, 0.3)",
              margin: "6px 0",
            }}
          >
            ⚡ Facebook Auto Promoter
          </li>
          <li
            onClick={() => {
              router.push("/admin/profit-matrix");
            }}
            style={{
              background: "linear-gradient(135deg, #10b981, #059669)",
              color: "#ffffff",
              fontWeight: "900",
              borderRadius: "8px",
              boxShadow: "0 2px 8px rgba(16, 185, 129, 0.3)",
              margin: "6px 0",
              cursor: "pointer",
            }}
          >
            💰 Profit & Pricing Matrix
          </li>
          <li
            className={activeTab === "campus-coupons" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("campus-coupons");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              background: activeTab === "campus-coupons" ? undefined : "linear-gradient(135deg, #f43f5e, #be123c)",
              color: "#ffffff",
              fontWeight: "900",
              borderRadius: "8px",
              boxShadow: "0 2px 8px rgba(244, 63, 94, 0.3)",
              margin: "6px 0",
              cursor: "pointer",
            }}
          >
            🎓 University Coupons
          </li>
          <li
            onClick={() => {
              router.push("/admin/id-cards");
            }}
            style={{
              background: "linear-gradient(135deg, #ff4d6d, #be185d)",
              color: "#ffffff",
              fontWeight: "800",
              borderRadius: "8px",
              boxShadow: "0 2px 8px rgba(255, 77, 109, 0.3)",
              margin: "6px 0",
              cursor: "pointer",
            }}
          >
            🪪 ID Card Studio
          </li>
          <li
            className={activeTab === "add-product" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("add-product");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            ➕ Add Product
          </li>
          <li
            className={activeTab === "manage-products" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("manage-products");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            🛍️ Manage Products
          </li>
          <li
            className={activeTab === "orders" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("orders");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            📦 Orders
          </li>
          <li
            className={activeTab === "banners" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("banners");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              background: activeTab === "banners" ? undefined : "linear-gradient(135deg, #fff1f2, #ffe4e6)",
              color: activeTab === "banners" ? "#ffffff" : "#be123c",
              fontWeight: "800",
              borderRadius: "8px",
              boxShadow: "0 2px 6px rgba(190, 18, 60, 0.15)",
              margin: "4px 0",
            }}
          >
            🖼️ Banners & Sliders (ব্যানার আপলোড)
          </li>
          <li
            className={activeTab === "about_team" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("about_team");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            👥 About Us & 4 Team Stories
          </li>
          <li
            className={activeTab === "branding" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("branding");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            ✨ Branding & Flash Sale
          </li>
          <li
            className={activeTab === "reports" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("reports");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            📈 Profit & Reports
          </li>
          <li
            className={activeTab === "delivered-profit" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("delivered-profit");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              background: activeTab === "delivered-profit" ? undefined : "linear-gradient(135deg, #ecfdf5, #d1fae5)",
              color: activeTab === "delivered-profit" ? "#ffffff" : "#065f46",
              fontWeight: "800",
              borderRadius: "8px",
              margin: "4px 0",
            }}
          >
            📊 Delivered Profit & Cash Sheet
          </li>
          <li
            className={activeTab === "delivery-map" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("delivery-map");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              background: activeTab === "delivery-map" ? undefined : "linear-gradient(135deg, #fdf2f8, #fce7f3)",
              color: activeTab === "delivery-map" ? "#ffffff" : "#9d174d",
              fontWeight: "800",
              borderRadius: "8px",
              margin: "4px 0",
            }}
          >
            🗺️ Delivery Map
          </li>
          <li
            className={activeTab === "stock" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("stock");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            📋 Inventory / Stock
          </li>
          <li
            className={activeTab === "wholesale" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("wholesale");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              color: activeTab === "wholesale" ? undefined : "#e11d48",
              fontWeight: "800",
            }}
          >
            💼 Wholesale & PDF Rate Sheet
          </li>
          <li
            className={activeTab === "b2b" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("b2b");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              background: activeTab === "b2b" ? undefined : "linear-gradient(135deg, #fff1f2, #ffe4e6)",
              color: activeTab === "b2b" ? "#ffffff" : "#be123c",
              fontWeight: "800",
              borderRadius: "8px",
              boxShadow: "0 2px 6px rgba(190, 18, 60, 0.15)",
              margin: "4px 0",
            }}
          >
            🤝 Wholesale & Resellers (50+)
          </li>
          <li
            className={activeTab === "users" ? "active-tab" : ""}
            onClick={() => {
              setActiveTab("users");
              setIsSidebarOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            👥 Admin & Users
          </li>
          <li
            onClick={() => {
              window.open("/", "_blank");
            }}
            style={{
              color: "#0284c7",
              fontWeight: "700",
              marginTop: "12px",
              borderTop: "1px dashed #e2e8f0",
              paddingTop: "12px",
            }}
          >
            🌐 Open Client Site ↗
          </li>
        </ul>
      </aside>

      <section className="jt-admin-main admin-wrap" style={{ width: "100%", maxWidth: "1200px", margin: "0 auto", boxSizing: "border-box" }}>
        {/* Sticky Admin Header */}
        <header className="no-print" style={{ position: "sticky", top: 0, zIndex: 40, background: "rgba(255,255,255,0.96)", backdropFilter: "blur(8px)", borderBottom: "1px solid #e2e8f0", padding: "10px 12px", borderRadius: "14px", marginBottom: "16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", boxShadow: "0 2px 8px rgba(0,0,0,0.03)" }}>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            style={{ flexShrink: 0, background: "#0f172a", color: "#ffffff", border: "none", padding: "8px 12px", borderRadius: "8px", fontWeight: "700", fontSize: "13px", cursor: "pointer", display: "flex", alignItems: "center", gap: "4px" }}
          >
            ☰ <span className="hidden sm:inline">Menu</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("storefront");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            style={{
              flexShrink: 0,
              background: activeTab === "storefront" ? "linear-gradient(135deg, #f43f5e 0%, #e11d48 100%)" : "#fff1f2",
              color: activeTab === "storefront" ? "#ffffff" : "#e11d48",
              border: "1px solid #fecdd3",
              padding: "7px 12px",
              borderRadius: "8px",
              fontWeight: "800",
              fontSize: "12px",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "5px",
            }}
          >
            <span>🛒</span>
            <span className="hidden sm:inline">Offline POS</span>
          </button>

          <h1 style={{ flex: 1, textAlign: "center", margin: 0, fontWeight: "900", color: "#0f172a", fontSize: "15px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", letterSpacing: "0.5px" }}>
            LIORA ADMIN
          </h1>

          <button
            onClick={handleLogout}
            style={{ flexShrink: 0, background: "#fee2e2", color: "#dc2626", border: "none", padding: "8px 12px", borderRadius: "8px", fontWeight: "800", fontSize: "12px", cursor: "pointer" }}
          >
            Logout
          </button>
        </header>

        <div className="jt-admin-grid">
          
          {/* Dashboard Tab - Premium Look */}
          {activeTab === "dashboard" && (
            <div style={{ background: "transparent", border: "none", padding: 0, boxShadow: "none" }} className="jt-admin-panel">
              <h2 style={{ marginBottom: "16px", color: "#0f172a", fontSize: "18px", fontWeight: "800" }}>Welcome, Admin! 🚀</h2>
              
              {/* 2-Column Grid on Mobile */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px", width: "100%" }}>
                
                {/* Offline Storefront Box (High Priority for offline orders) */}
                <div 
                  onClick={() => { setActiveTab("storefront"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(244,63,94,0.12)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🛒</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#e11d48", fontWeight: "800", textAlign: "center" }}>Live Store (POS)</h3>
                  <span style={{ fontSize: "11px", color: "#94a3b8", textAlign: "center", marginTop: "2px" }}>Browse & Take Orders</span>
                </div>

                {/* Orders Box (High Priority) */}
                <div 
                  onClick={() => { setActiveTab("orders"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fed7aa", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(249,115,22,0.08)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>📦</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#c2410c", fontWeight: "800", textAlign: "center" }}>Recent Orders</h3>
                </div>

                {/* Delivered Profit & Cash Settlement Sheet Box */}
                <div 
                  onClick={() => { setActiveTab("delivered-profit"); window.scrollTo(0,0); }}
                  style={{ background: "linear-gradient(135deg, #fff1f2 0%, #ecfdf5 100%)", padding: "18px 10px", borderRadius: "16px", border: "1.5px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(128,15,53,0.12)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>📊</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#800F35", fontWeight: "900", textAlign: "center" }}>Delivered Profit Sheet</h3>
                  <span style={{ fontSize: "11px", color: "#065f46", textAlign: "center", marginTop: "2px", fontWeight: "700" }}>টাকা রিসিভড & লাভ হিসাব</span>
                </div>

                {/* Facebook Auto Promoter Box (High Priority) */}
                <div 
                  onClick={() => { router.push("/admin/marketing"); }}
                  style={{ background: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(225,29,72,0.12)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>⚡</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#e11d48", fontWeight: "800", textAlign: "center" }}>FB Auto Promoter</h3>
                  <span style={{ fontSize: "11px", color: "#be123c", textAlign: "center", marginTop: "2px", fontWeight: "600" }}>AI Banners & Posts</span>
                </div>

                {/* Profit & Pricing Matrix Box (High Priority Business Analytics) */}
                <div 
                  onClick={() => { router.push("/admin/profit-matrix"); }}
                  style={{ background: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)", padding: "18px 10px", borderRadius: "16px", border: "1px solid #a7f3d0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(16,185,129,0.14)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>💰</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#065f46", fontWeight: "900", textAlign: "center" }}>Profit & Pricing Matrix</h3>
                  <span style={{ fontSize: "11px", color: "#047857", textAlign: "center", marginTop: "2px", fontWeight: "700" }}>Live Profit & Margin Editor</span>
                </div>

                {/* ID Card Studio Box */}
                <div 
                  onClick={() => { router.push("/admin/id-cards"); }}
                  style={{ background: "linear-gradient(135deg, #fdf2f8 0%, #fce7f3 100%)", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fbcfe8", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(219,39,119,0.12)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🪪</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#be185d", fontWeight: "800", textAlign: "center" }}>ID Card Studio</h3>
                  <span style={{ fontSize: "11px", color: "#9d174d", textAlign: "center", marginTop: "2px", fontWeight: "600" }}>Canva-Style Cards</span>
                </div>

                {/* University Coupons Box */}
                <div 
                  onClick={() => { setActiveTab("campus-coupons"); window.scrollTo(0,0); }}
                  style={{ background: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(225,29,72,0.14)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🎓</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#9f1239", fontWeight: "900", textAlign: "center" }}>University Coupons</h3>
                  <span style={{ fontSize: "11px", color: "#be123c", textAlign: "center", marginTop: "2px", fontWeight: "700" }}>Campus Privileges & Engine</span>
                </div>


                {/* Manage Products Box */}
                <div 
                  onClick={() => { setActiveTab("manage-products"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🛍️</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Products ({products.length})</h3>
                </div>

                {/* Add Product Box */}
                <div 
                  onClick={() => { setActiveTab("add-product"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>➕</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Add Product</h3>
                </div>

                {/* Profit Reports Box */}
                <div 
                  onClick={() => { setActiveTab("reports"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>📈</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Profit Reports</h3>
                </div>

                {/* Delivery Map Box */}
                <div 
                  onClick={() => { setActiveTab("delivery-map"); window.scrollTo(0,0); }}
                  style={{ background: "linear-gradient(135deg, #fff5f8 0%, #fce7f3 100%)", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fbcfe8", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(157,23,77,0.08)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🗺️</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#831843", fontWeight: "800", textAlign: "center" }}>Delivery Map</h3>
                </div>

                {/* Inventory Box */}
                <div 
                  onClick={() => { setActiveTab("stock"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>📋</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Inventory / Stock</h3>
                </div>

                {/* Stock In Batches Box */}
                <div 
                  onClick={() => { router.push("/admin/batches"); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>📦</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Stock In (Batches)</h3>
                </div>

                {/* Expenses Box */}
                <div 
                  onClick={() => { router.push("/admin/expenses"); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>💸</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Expenses</h3>
                </div>

                {/* Categories Box */}
                <div 
                  onClick={() => { setActiveTab("categories"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>📁</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Categories</h3>
                </div>

                {/* Brands Box */}
                <div 
                  onClick={() => { router.push("/admin/brands"); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🏷️</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Brands</h3>
                </div>

                {/* Menus Box */}
                <div 
                  onClick={() => { router.push("/admin/menus"); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>☰</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Menus</h3>
                </div>

                {/* Branding Box */}
                <div 
                  onClick={() => { setActiveTab("branding"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>✨</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Branding</h3>
                </div>

                {/* About Us & 4-Member Team Box */}
                <div 
                  onClick={() => { setActiveTab("about_team"); window.scrollTo(0,0); }}
                  style={{ background: "linear-gradient(135deg, #fff1f2, #ffffff)", padding: "18px 10px", borderRadius: "16px", border: "1.5px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(190,18,60,0.08)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>👥</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#be123c", fontWeight: "800", textAlign: "center" }}>About Us & Team</h3>
                  <span style={{ fontSize: "11px", color: "#9f1239", textAlign: "center", marginTop: "2px", fontWeight: "600" }}>4 Members & Stories</span>
                </div>

                {/* Wholesale Quotations Box */}
                <div 
                  onClick={() => { setActiveTab("wholesale"); window.scrollTo(0,0); }}
                  style={{ background: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)", padding: "18px 10px", borderRadius: "16px", border: "1px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(225,29,72,0.08)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>💼</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#e11d48", fontWeight: "900", textAlign: "center" }}>Wholesale PDF</h3>
                </div>

                {/* Wholesale & Resellers Network Box */}
                <div 
                  onClick={() => { setActiveTab("b2b"); window.scrollTo(0,0); }}
                  style={{ background: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)", padding: "18px 10px", borderRadius: "16px", border: "1.5px solid #fecdd3", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 10px rgba(190,18,60,0.12)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>🤝</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#be123c", fontWeight: "900", textAlign: "center" }}>Wholesale & Resellers</h3>
                  <span style={{ fontSize: "11px", color: "#9f1239", textAlign: "center", marginTop: "2px", fontWeight: "700" }}>50+ Resellers & B2B Hub</span>
                </div>

                {/* Admin & Users Box */}
                <div 
                  onClick={() => { setActiveTab("users"); window.scrollTo(0,0); }}
                  style={{ background: "#ffffff", padding: "18px 10px", borderRadius: "16px", border: "1px solid #e2e8f0", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0,0,0,0.04)" }}
                >
                  <div style={{ fontSize: "28px", marginBottom: "8px" }}>👥</div>
                  <h3 style={{ margin: "0", fontSize: "14px", color: "#334155", fontWeight: "800", textAlign: "center" }}>Admin & Users</h3>
                </div>

              </div>
            </div>
          )}

          {/* Admin & Users Tab */}
          {activeTab === "users" && (
            <div id="users-section" className="jt-admin-panel">
              <AdminUserManager />
            </div>
          )}

          {/* Categories Tab */}
          {activeTab === "categories" && (
            <div id="category-section" className="jt-admin-panel">
              <CategoryManager />
            </div>
          )}

          {/* 1. Add / Edit Product Tab */}
          {activeTab === "add-product" && (
            <div id="add-product-section" className="jt-admin-panel jt-admin-panel-wide">
              <ProductForm
                editing={editingProduct}
                onCancel={() => {
                  setEditingProduct(null);
                  setActiveTab("manage-products");
                }}
                onSaved={(savedProd) => {
                  if (savedProd && savedProd._id) {
                    setProducts((prev) =>
                      prev.map((p) => (p._id === savedProd._id ? { ...p, ...savedProd } : p))
                    );
                  }
                  setEditingProduct(null);
                  loadProducts();
                  setActiveTab("manage-products");
                }}
              />
            </div>
          )}

          {/* 2. Manage Products Tab */}
          {activeTab === "manage-products" && (
            <div id="manage-products-section" className="jt-admin-panel jt-admin-panel-wide">
            <div className="jt-manage-products-header">
              <h3>Manage Products ({products.length})</h3>
              <span className="jt-products-count-badge">
                Showing {filteredAndSortedProducts.length} of {products.length} Products
              </span>
            </div>

            {/* Advanced Controls Bar */}
            <div className="jt-manage-products-toolbar">
              {/* Search Bar */}
              <div className="jt-products-search-box">
                <input
                  type="text"
                  placeholder="🔍 Search products by name, category..."
                  value={productSearch}
                  onChange={(e) => {
                    setProductSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                />
              </div>

              {/* Category Filter */}
              <div className="jt-products-filter-select">
                <select
                  value={productCategoryFilter}
                  onChange={(e) => {
                    setProductCategoryFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Categories</option>
                  {(categoryOptions?.length ? categoryOptions : categories).map((cat) => (
                    <option key={cat._id} value={cat._id}>
                      {cat.path || cat.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Stock Status Filter */}
              <div className="jt-products-filter-select">
                <select
                  value={productStockFilter}
                  onChange={(e) => {
                    setProductStockFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                >
                  <option value="all">All Stock Status</option>
                  <option value="In Stock">In Stock</option>
                  <option value="Limited Stock">Limited Stock</option>
                  <option value="Out of Stock">Out of Stock</option>
                </select>
              </div>

              {/* Sort By Dropdown */}
              <div className="jt-products-filter-select">
                <select
                  value={productSortBy}
                  onChange={(e) => setProductSortBy(e.target.value)}
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="name">Name: A to Z</option>
                </select>
              </div>

              {/* Clear All Products Button */}
              {products.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAllProducts}
                  style={{
                    background: "#dc2626",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "10px",
                    fontWeight: "800",
                    fontSize: "13px",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  🗑️ Clear All Products ({products.length})
                </button>
              )}
            </div>

            {/* Product Cards List */}
            {filteredAndSortedProducts.length === 0 ? (
              <div className="jt-admin-empty-products">
                <p>No products match your search or filter criteria.</p>
              </div>
            ) : (
              <>
                <div className="plist">
                  {paginatedProducts.map((product) => {
                    const imageSrc = getImageUrl(product.image);

                    return (
                      <div key={product._id} className="pcard">
                        <div className="pcard-thumb">
                          {imageSrc ? (
                            <img src={imageSrc} alt={product.name} />
                          ) : (
                            <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#94a3b8' }}>No Image</div>
                          )}
                        </div>

                        <div className="pcard-body">
                          <h3 className="pcard-title">{product.name}</h3>
                          
                          <div className="pcard-badges">
                            <span className="jt-cat-pill">{product.category?.name || "Uncategorized"}</span>
                            <span
                              className={`jt-stock-tag ${
                                product.stockStatus === "In Stock"
                                  ? "in-stock"
                                  : product.stockStatus === "Limited Stock"
                                  ? "limited-stock"
                                  : "out-stock"
                              }`}
                            >
                              {product.stockStatus}
                            </span>
                            {product.isFeatured && <span className="jt-flag-tag featured">⭐ Featured</span>}
                            {product.isTrending && <span className="jt-flag-tag trending">🔥 Hot Deals</span>}
                            {product.isNewArrival && <span className="jt-flag-tag new-arrival">✨ New</span>}
                          </div>

                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                              <strong style={{ fontSize: '15px', color: '#0f172a' }}>{product.offerPrice} Tk</strong>
                              {product.originalPrice > product.offerPrice && (
                                <span className="jt-old-price">{product.originalPrice} Tk</span>
                              )}
                              {product.discountBadge && (
                                <span className="jt-disc-badge">{product.discountBadge}% OFF</span>
                              )}
                            </div>
                          </div>

                          <div className="pcard-actions">
                            <button
                              type="button"
                              onClick={() => handleOpenQuickPrice(product)}
                              style={{
                                background: "#fdf2f8",
                                color: "#e11d48",
                                border: "1px solid #fecdd3",
                                cursor: "pointer",
                                fontWeight: "700"
                              }}
                            >
                              🏷️ দাম এডিট
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleSlider(product)}
                              style={{
                                background: product.isSlider ? "#16a34a" : "#f1f5f9",
                                color: product.isSlider ? "#ffffff" : "#334155",
                                cursor: "pointer",
                                fontWeight: "700"
                              }}
                            >
                              {product.isSlider ? "✅ In Slider" : "🖼️ Slider"}
                            </button>

                            <button
                              type="button"
                              className="jt-edit-btn"
                              onClick={() => handleEditProduct(product)}
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              className="jt-delete-btn"
                              onClick={() => handleDeleteProduct(product._id)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Quick Price Edit Modal */}
                {quickPriceProduct && (
                  <div style={{
                    position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.65)',
                    zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    padding: '16px', backdropFilter: 'blur(4px)'
                  }}>
                    <div style={{
                      background: '#fff', borderRadius: '16px', maxWidth: '440px', width: '100%',
                      padding: '24px', boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)',
                      boxSizing: 'border-box'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
                        <div>
                          <h3 style={{ margin: 0, fontSize: '17px', color: '#0f172a', fontWeight: 800 }}>
                            ⚡ প্রোডাক্টের দাম পরিবর্তন
                          </h3>
                          <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
                            {quickPriceProduct.name}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setQuickPriceProduct(null)}
                          style={{
                            background: '#f1f5f9', border: 'none', borderRadius: '50%',
                            width: 32, height: 32, cursor: 'pointer', fontSize: 16,
                            color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center'
                          }}
                        >
                          ✕
                        </button>
                      </div>

                      <form onSubmit={handleSaveQuickPrice}>
                        <div style={{ marginBottom: 14 }}>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                            বিক্রয় মূল্য / অফার প্রাইস (Selling Price) *
                          </label>
                          <input
                            type="number"
                            min="0"
                            required
                            value={quickPriceForm.offerPrice}
                            onChange={(e) => {
                              const val = e.target.value;
                              setQuickPriceForm(prev => {
                                const updated = { ...prev, offerPrice: val };
                                if (!prev.originalPrice || Number(prev.originalPrice) < Number(val)) {
                                  updated.originalPrice = val;
                                }
                                return updated;
                              });
                            }}
                            placeholder="উদাহরণ: 1200"
                            style={{
                              width: '100%', padding: '10px 12px', borderRadius: '10px',
                              border: '1.5px solid #e2e8f0', fontSize: '15px', fontWeight: 700,
                              boxSizing: 'border-box'
                            }}
                          />
                          <span style={{ fontSize: '11px', color: '#64748b' }}>গ্রাহক ওয়েবসাইটে এই দাম দেখবে ও কিনবে</span>
                        </div>

                        <div style={{ marginBottom: 14 }}>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                            রেগুলার প্রাইস / কাটা দাম (Original Price) - অপশনাল
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={quickPriceForm.originalPrice}
                            onChange={(e) => setQuickPriceForm({ ...quickPriceForm, originalPrice: e.target.value })}
                            placeholder="উদাহরণ: 1500"
                            style={{
                              width: '100%', padding: '10px 12px', borderRadius: '10px',
                              border: '1.5px solid #e2e8f0', fontSize: '15px',
                              boxSizing: 'border-box'
                            }}
                          />
                          <span style={{ fontSize: '11px', color: '#64748b' }}>বিক্রয় মূল্যের চেয়ে বেশি হলে ডিসকাউন্ট ব্যাজ শো করবে</span>
                        </div>

                        <div style={{ marginBottom: 18 }}>
                          <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#334155', marginBottom: 6 }}>
                            ক্রয় মূল্য (কেনা দাম) - অপশনাল
                          </label>
                          <input
                            type="number"
                            min="0"
                            value={quickPriceForm.purchasePrice}
                            onChange={(e) => setQuickPriceForm({ ...quickPriceForm, purchasePrice: e.target.value })}
                            placeholder="0"
                            style={{
                              width: '100%', padding: '10px 12px', borderRadius: '10px',
                              border: '1.5px solid #e2e8f0', fontSize: '14px',
                              boxSizing: 'border-box'
                            }}
                          />
                          <span style={{ fontSize: '11px', color: '#64748b' }}>আপনার লাভ ও রিপোর্টের জন্য</span>
                        </div>

                        {quickPriceMsg && (
                          <div style={{
                            padding: '8px 12px', borderRadius: '8px', marginBottom: 14,
                            fontSize: '13px', fontWeight: 600,
                            background: quickPriceMsg.startsWith('✅') ? '#f0fdf4' : quickPriceMsg.startsWith('⏳') ? '#eff6ff' : '#fef2f2',
                            color: quickPriceMsg.startsWith('✅') ? '#16a34a' : quickPriceMsg.startsWith('⏳') ? '#2563eb' : '#dc2626'
                          }}>
                            {quickPriceMsg}
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: 10 }}>
                          <button
                            type="button"
                            onClick={() => setQuickPriceProduct(null)}
                            style={{
                              flex: 1, padding: '11px', borderRadius: '10px',
                              border: '1px solid #cbd5e1', background: '#fff',
                              fontSize: '14px', fontWeight: 600, color: '#64748b', cursor: 'pointer'
                            }}
                          >
                            বাতিল
                          </button>
                          <button
                            type="submit"
                            disabled={quickPriceSaving}
                            style={{
                              flex: 2, padding: '11px', borderRadius: '10px',
                              border: 'none', background: quickPriceSaving ? '#f5a3bf' : '#e11d48',
                              fontSize: '14px', fontWeight: 700, color: '#fff',
                              cursor: quickPriceSaving ? 'not-allowed' : 'pointer',
                              boxShadow: '0 4px 12px rgba(225,29,99,0.25)'
                            }}
                          >
                            {quickPriceSaving ? 'সেভ হচ্ছে...' : '💾 দাম সেভ করুন'}
                          </button>
                        </div>
                      </form>
                    </div>
                  </div>
                )}

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="jt-admin-pagination">
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                    >
                      « Previous
                    </button>

                    <div className="jt-pagination-pages">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                        (page) => (
                          <button
                            key={page}
                            type="button"
                            className={currentPage === page ? "active" : ""}
                            onClick={() => setCurrentPage(page)}
                          >
                            {page}
                          </button>
                        )
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={currentPage === totalPages}
                      onClick={() =>
                        setCurrentPage((prev) => Math.min(prev + 1, totalPages))
                      }
                    >
                      Next »
                    </button>
                  </div>
                )}
                <div style={{ paddingBottom: 'calc(72px + env(safe-area-inset-bottom))' }} />
              </>
            )}
          </div>
          )}

          {/* Banners & Sliders Tab */}
          {activeTab === "banners" && (
            <div style={{ gridColumn: "1 / -1", width: "100%" }}>
              <BannerManager
                siteSettings={settings}
                onUpdateSettings={(updated) => setSettings((prev) => ({ ...prev, ...updated }))}
              />
            </div>
          )}

          {/* About Us & Team Tab */}
          {activeTab === "about_team" && (
            <div style={{ gridColumn: "1 / -1", width: "100%" }}>
              <AboutTeamManager
                siteSettings={settings}
                onUpdateSettings={(updated) => setSettings((prev) => ({ ...prev, ...updated }))}
              />
            </div>
          )}

          {/* Branding Tab */}
          {activeTab === "branding" && (
            <div id="branding-section" className="jt-admin-panel jt-admin-panel-wide">
              {/* Top Banner Manager inside Branding */}
              <BannerManager
                siteSettings={settings}
                onUpdateSettings={(updated) => setSettings((prev) => ({ ...prev, ...updated }))}
              />

              <h3>Homepage Hero Banner & Settings</h3>

            {/* HERO BANNER IMAGE UPLOAD CONTROL */}
            <div style={{ background: "#fff0f5", padding: "18px", borderRadius: "16px", border: "1.5px solid #fecdd3", marginBottom: "24px" }}>
              <h4 style={{ margin: "0 0 8px", color: "#e11d48", fontSize: "16px", fontWeight: "900", display: "flex", alignItems: "center", gap: "8px" }}>
                🖼️ Homepage Main Hero Banner Image (হোমপেজ মেইন ব্যানার ছবি)
              </h4>
              <p style={{ fontSize: "13px", color: "#64748b", margin: "0 0 8px" }}>
                Upload or change the primary showcase image displayed in the homepage hero banner.
              </p>

              <div style={{ background: "#ffffff", padding: "6px 12px", borderRadius: "8px", border: "1px solid #fecdd3", display: "inline-block", fontSize: "12px", color: "#e11d48", fontWeight: "700", marginBottom: "14px" }}>
                💡 <strong>Recommended Aspect Ratio:</strong> 4:3 (e.g. 800×600 px or 1200×900 px) or 16:9 (e.g. 1200×675 px)
              </div>

              {settings.heroImage && (
                <div style={{ marginBottom: "14px", width: "100%", maxWidth: "320px", borderRadius: "14px", overflow: "hidden", border: "2px solid #e11d48", boxShadow: "0 4px 14px rgba(225, 29, 72, 0.15)" }}>
                  <img src={getImageUrl(settings.heroImage)} alt="Hero Banner Preview" style={{ width: "100%", height: "auto", display: "block" }} />
                </div>
              )}

              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center", marginBottom: "14px" }}>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleHeroImageUpload(e.target.files[0])}
                  style={{ fontSize: "13px" }}
                />
                <span style={{ fontSize: "12px", color: "#94a3b8", fontWeight: "700" }}>OR Image URL:</span>
                <input
                  type="text"
                  placeholder="Paste Image URL"
                  value={settings.heroImage || ""}
                  onChange={(e) => setSettings({ ...settings, heroImage: e.target.value })}
                  style={{ flex: 1, minWidth: "220px", padding: "9px 14px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                />
              </div>

              <div style={{ marginTop: "10px" }}>
                <label style={{ fontSize: "13px", fontWeight: "700", color: "#0f172a", display: "block", marginBottom: "6px" }}>
                  Hero Description Text (ব্যানারের বর্ণনা):
                </label>
                <textarea
                  placeholder="Hero Description Text"
                  value={settings.heroText || ""}
                  onChange={(e) => setSettings({ ...settings, heroText: e.target.value })}
                  style={{ width: "100%", padding: "10px", borderRadius: "10px", border: "1px solid #cbd5e1", fontSize: "13px", minHeight: "70px" }}
                />
              </div>

              <button
                type="button"
                onClick={savePromoSlides}
                disabled={isSavingSettings}
                style={{
                  marginTop: "12px",
                  background: "linear-gradient(135deg, #e11d48 0%, #f97316 100%)",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 22px",
                  borderRadius: "10px",
                  fontWeight: "800",
                  fontSize: "14px",
                  cursor: "pointer",
                  boxShadow: "0 4px 14px rgba(225, 29, 72, 0.3)"
                }}
              >
                {isSavingSettings ? "⏳ Saving..." : "💾 Save Hero Banner Settings"}
              </button>
            </div>

            <div style={{ marginBottom: "20px" }}>
              <input
                type="text"
                placeholder="Flash Title"
                value={settings.flashTitle}
                onChange={(e) =>
                  setSettings({ ...settings, flashTitle: e.target.value })
                }
                style={{ width: "100%", marginBottom: "10px", padding: "10px" }}
              />

              <textarea
                placeholder="Flash Subtitle"
                value={settings.flashSubtitle}
                onChange={(e) =>
                  setSettings({ ...settings, flashSubtitle: e.target.value })
                }
                style={{ width: "100%", marginBottom: "10px", padding: "10px" }}
              />

              <input
                type="text"
                placeholder="Button Text"
                value={settings.flashButtonText}
                onChange={(e) =>
                  setSettings({ ...settings, flashButtonText: e.target.value })
                }
                style={{ width: "100%", marginBottom: "10px", padding: "10px" }}
              />

              <input
                type="text"
                placeholder="Button Link"
                value={settings.flashButtonLink}
                onChange={(e) =>
                  setSettings({ ...settings, flashButtonLink: e.target.value })
                }
                style={{ width: "100%", marginBottom: "10px", padding: "10px" }}
              />

              <input
                type="number"
                placeholder="Duration (hours)"
                value={settings.flashDurationHours}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    flashDurationHours: Number(e.target.value),
                  })
                }
                style={{ width: "100%", marginBottom: "10px", padding: "10px" }}
              />
            </div>

            <h4>Homepage Promo Slider Settings</h4>
            {settings.promoSlides.map((slide, index) => (
              <div
                key={index}
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "14px",
                  padding: "16px",
                  marginBottom: "16px",
                  background: "#f8fafc",
                  boxShadow: "0 2px 10px rgba(15, 23, 42, 0.03)"
                }}
              >
                {/* Select Product Dropdown to Auto-fill info */}
                <div style={{ marginBottom: "14px", background: "#e0e7ff", padding: "12px 14px", borderRadius: "10px", border: "1px solid #c7d2fe" }}>
                  <label style={{ fontWeight: "800", display: "block", marginBottom: "6px", color: "#3730a3", fontSize: "13px" }}>
                    🛍️ Select Product (Auto-fills Title, Subtitle, Price, Badge & Link):
                  </label>
                  <select
                    value={slide.productId || ""}
                    onChange={(e) => {
                      const selectedProdId = e.target.value;
                      const prod = products.find((p) => p._id === selectedProdId);
                      if (prod) {
                        const offerPriceVal = prod.offerPrice || prod.originalPrice;
                        const origPriceVal = prod.offerPrice && prod.originalPrice > prod.offerPrice ? prod.originalPrice : null;
                        const discountPct = origPriceVal ? Math.round((1 - offerPriceVal / origPriceVal) * 100) : null;

                        const updatedSlides = settings.promoSlides.map((s, i) =>
                          i === index
                            ? {
                                ...s,
                                productId: prod._id,
                                title: prod.name,
                                subtitle: prod.description || `Special deal on ${prod.name}`,
                                price: `${offerPriceVal} Tk`,
                                originalPrice: origPriceVal ? `${origPriceVal} Tk` : "",
                                badge: discountPct ? `🔥 ${discountPct}% OFF` : "🔥 SPECIAL OFFER",
                                buttonText: "Shop Now",
                                buttonLink: `/products/${prod._id}`,
                              }
                            : s
                        );
                        setSettings((prev) => ({ ...prev, promoSlides: updatedSlides }));
                      } else {
                        handleSlideChange(index, "productId", "");
                      }
                    }}
                    style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #a5b4fc", fontWeight: "700", background: "white", fontSize: "13px" }}
                  >
                    <option value="">-- Choose a Product (Optional) --</option>
                    {products.map((p) => (
                      <option key={p._id} value={p._id}>
                        {p.name} ({p.offerPrice || p.originalPrice} Tk)
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Badge Tag:</label>
                    <input
                      type="text"
                      placeholder="e.g. 🔥 HOT DEAL - 25% OFF"
                      value={slide.badge || ""}
                      onChange={(e) =>
                        handleSlideChange(index, "badge", e.target.value)
                      }
                      style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Offer Price:</label>
                    <input
                      type="text"
                      placeholder="e.g. 1,350 Tk"
                      value={slide.price || ""}
                      onChange={(e) =>
                        handleSlideChange(index, "price", e.target.value)
                      }
                      style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "10px" }}>
                  <div>
                    <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Original Price (Strikethrough):</label>
                    <input
                      type="text"
                      placeholder="e.g. 1,800 Tk"
                      value={slide.originalPrice || ""}
                      onChange={(e) =>
                        handleSlideChange(index, "originalPrice", e.target.value)
                      }
                      style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>

                  <div>
                    <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Button Link:</label>
                    <input
                      type="text"
                      placeholder="e.g. /products/id"
                      value={slide.buttonLink || ""}
                      onChange={(e) =>
                        handleSlideChange(index, "buttonLink", e.target.value)
                      }
                      style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                    />
                  </div>
                </div>

                <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Product Title:</label>
                <input
                  type="text"
                  placeholder="Product Title"
                  value={slide.title || ""}
                  onChange={(e) =>
                    handleSlideChange(index, "title", e.target.value)
                  }
                  style={{ width: "100%", marginBottom: "10px", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                />

                <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Subtitle / Description:</label>
                <textarea
                  placeholder="Subtitle or short description"
                  value={slide.subtitle || ""}
                  onChange={(e) =>
                    handleSlideChange(index, "subtitle", e.target.value)
                  }
                  style={{
                    width: "100%",
                    marginBottom: "10px",
                    padding: "10px",
                    minHeight: "75px",
                    borderRadius: "8px",
                    border: "1px solid #cbd5e1"
                  }}
                />

                <label style={{ fontSize: "12px", fontWeight: "700", color: "#475569" }}>Button Label:</label>
                <input
                  type="text"
                  placeholder="Button Text (e.g. Shop Now)"
                  value={slide.buttonText || ""}
                  onChange={(e) =>
                    handleSlideChange(index, "buttonText", e.target.value)
                  }
                  style={{ width: "100%", marginBottom: "12px", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1" }}
                />

                <div style={{ marginTop: "10px", marginBottom: "14px", background: "#ffffff", padding: "14px", borderRadius: "10px", border: "1px solid #cbd5e1" }}>
                  <label style={{ fontWeight: "700", display: "block", marginBottom: "8px", fontSize: "14px", color: "#0f172a" }}>
                    🖼️ Cover Image File Upload:
                  </label>

                  <div style={{ display: "flex", gap: "12px", alignItems: "center", flexWrap: "wrap", marginBottom: "10px" }}>
                    <input
                      type="file"
                      accept="image/*"
                      id={`slide-file-input-${index}`}
                      style={{ display: "none" }}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleSlideImageUpload(index, e.target.files[0]);
                        }
                      }}
                    />
                    <label
                      htmlFor={`slide-file-input-${index}`}
                      style={{
                        background: "#0f172a",
                        color: "#ffffff",
                        padding: "10px 18px",
                        borderRadius: "10px",
                        fontWeight: "800",
                        fontSize: "13px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "8px",
                        boxShadow: "0 2px 8px rgba(15, 23, 42, 0.15)"
                      }}
                    >
                      📁 Upload Image from Computer / Phone
                    </label>

                    <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "600" }}>Or paste URL below</span>
                  </div>

                  <input
                    type="text"
                    placeholder="Image URL or Base64 String"
                    value={slide.image || ""}
                    onChange={(e) =>
                      handleSlideChange(index, "image", e.target.value)
                    }
                    style={{ width: "100%", padding: "10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
                  />

                  {slide.image && (
                    <div style={{ marginTop: "10px" }}>
                      <span style={{ fontSize: "12px", fontWeight: "800", color: "#047857" }}>
                        ✓ Image Preview:
                      </span>
                      <img
                        src={
                          slide.image.startsWith("http") || slide.image.startsWith("data:")
                            ? slide.image
                            : slide.image.startsWith("/uploads")
                            ? `${API_BASE_URL}${slide.image}`
                            : slide.image
                        }
                        alt="Slide Cover Preview"
                        style={{
                          width: "100%",
                          maxHeight: "160px",
                          objectFit: "cover",
                          borderRadius: "10px",
                          marginTop: "6px",
                          border: "2px solid #0f172a"
                        }}
                      />
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => removeSlide(index)}
                  style={{
                    border: "none",
                    background: "#ef4444",
                    color: "white",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    fontWeight: "700",
                  }}
                >
                  Delete Slide
                </button>
              </div>
            ))}

            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", marginTop: "10px" }}>
              <button
                type="button"
                onClick={addSlide}
                style={{
                  border: "none",
                  background: "#223a67",
                  color: "white",
                  padding: "12px 16px",
                  borderRadius: "10px",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                + Add Slide
              </button>

              <button
                type="button"
                onClick={savePromoSlides}
                disabled={isSavingSettings}
                style={{
                  border: "none",
                  background: isSavingSettings ? "#94a3b8" : "#1f9d67",
                  color: "white",
                  padding: "12px 22px",
                  borderRadius: "10px",
                  fontWeight: "800",
                  cursor: isSavingSettings ? "wait" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  boxShadow: "0 4px 12px rgba(31, 157, 103, 0.2)"
                }}
              >
                {isSavingSettings ? "⏳ Saving..." : "💾 Save Settings"}
              </button>
            </div>

            {message && (
              <div
                style={{
                  marginTop: "16px",
                  padding: "12px 18px",
                  borderRadius: "10px",
                  background: message.includes("❌") ? "#fef2f2" : "#f0fdf4",
                  border: `1px solid ${message.includes("❌") ? "#fca5a5" : "#86efac"}`,
                  color: message.includes("❌") ? "#991b1b" : "#166534",
                  fontWeight: "700",
                  fontSize: "14px"
                }}
              >
                {message}
              </div>
            )}
          </div>
          )}

          {/* Orders Tab */}
          {activeTab === "orders" && (
            <div id="orders-section" className="jt-admin-panel jt-admin-panel-wide">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "10px" }}>
                <h3 style={{ margin: 0 }}>Recent Orders</h3>
                <button
                  type="button"
                  onClick={() => { setActiveTab("delivered-profit"); window.scrollTo(0, 0); }}
                  style={{
                    background: "linear-gradient(135deg, #800F35, #be123c)",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "10px",
                    fontSize: "12.5px",
                    fontWeight: "800",
                    cursor: "pointer",
                  }}
                >
                  📊 Delivered Profit &amp; Cash Sheet খুলুন →
                </button>
              </div>
              <AdminOrders onOrderUpdated={loadReports} />
            </div>
          )}

          {/* Delivered Orders Profit & Cash Settlement Tab */}
          {activeTab === "delivered-profit" && (
            <div className="jt-admin-panel jt-admin-panel-wide admin-card">
              <DeliveredProfitSheet />
            </div>
          )}

          {/* Bangladesh 64-District Delivery Heatmap Tab */}
          {activeTab === "delivery-map" && (
            <div className="jt-admin-panel jt-admin-panel-wide admin-card">
              <BangladeshDeliveryMap
                onNavigateToOrders={() => {
                  setActiveTab("orders");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />
            </div>
          )}

          {/* Analytics & Profit Reports Tab */}
          {activeTab === "reports" && (
            <div className="print-area jt-admin-panel jt-admin-panel-wide admin-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <h2 style={{ margin: "0 0 4px", color: "#0f172a", fontSize: "18px", fontWeight: "800" }}>📊 Sales & Profit Report</h2>
                  <p style={{ margin: 0, color: "#64748b", fontSize: "12px" }}>আপনার ব্যবসার রিয়েল-টাইম লাভ-ক্ষতির হিসাব</p>
                  <span style={{ display: "inline-block", background: "#dcfce7", color: "#15803d", fontSize: "11px", fontWeight: "700", padding: "2px 8px", borderRadius: "12px", marginTop: "4px" }}>
                    ✓ লাভ শুধুমাত্র ডেলিভারড (Delivered) অর্ডারে হিসাবকৃত
                  </span>
                </div>
                
                <div className="no-print" style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", width: "100%" }}>
                  <select 
                    value={reportFilter} 
                    onChange={(e) => setReportFilter(e.target.value)}
                    style={{ flex: 1, minWidth: "140px", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", background: "#f8fafc", cursor: "pointer", color: "#0f172a", fontSize: "12px" }}
                  >
                    <option value="1">📅 Today (আজকের হিসাব)</option>
                    <option value="7">📅 Last 7 Days (উইকলি)</option>
                    <option value="30">📅 Last 30 Days (মান্থলি)</option>
                    <option value="180">📅 Last 6 Months (ষান্মাসিক)</option>
                    <option value="365">📅 Last 1 Year (বাৎসরিক)</option>
                    <option value="all">📅 All Time (শুরু থেকে সব)</option>
                  </select>

                  <select 
                    value={reportSellerFilter} 
                    onChange={(e) => setReportSellerFilter(e.target.value)}
                    style={{ flex: 1, minWidth: "160px", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", background: "#f8fafc", cursor: "pointer", color: "#0f172a", fontSize: "12px" }}
                  >
                    <option value="all">👥 সব বিক্রেতা (All: Jisan & Arif)</option>
                    <option value="Jisan">👑 শুধু জিসান (Jisan Sales & Cash)</option>
                    <option value="Arif">🤝 শুধু আরিফ (Arif Sales & Cash)</option>
                  </select>

                  <button
                    onClick={() => window.print()}
                    style={{ background: "#0f172a", color: "#fff", border: "none", padding: "8px 12px", borderRadius: "8px", fontWeight: "800", cursor: "pointer", display: "flex", alignItems: "center", gap: "4px", fontSize: "12px" }}
                  >
                    🖨️ Print
                  </button>
                </div>
              </div>

              {/* Fund Position & Partner Breakdown Bar */}
              <div className="no-print" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "10px", marginBottom: "16px" }}>
                <div style={{ background: "#ffffff", border: "1px solid #bae6fd", borderLeft: "5px solid #0284c7", borderRadius: "10px", padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "15px" }}>👑</span>
                      <span style={{ fontSize: "13px", fontWeight: "800", color: "#0369a1" }}>জিসান (Jisan - ক্যাশ টাকা)</span>
                      <span style={{ fontSize: "10px", background: "#e0f2fe", color: "#0284c7", fontWeight: "800", padding: "1px 6px", borderRadius: "8px" }}>{ownerOrderCount} অর্ডার</span>
                    </div>
                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>
                      লাভ: <strong style={{ color: "#16a34a" }}>৳{ownerProfit}</strong> • কেনা খরচ: ৳{ownerCost}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: "10px", color: "#64748b", fontWeight: "700" }}>ক্যাশ কালেকশন</div>
                    <div style={{ fontSize: "16px", fontWeight: "900", color: "#0f172a" }}>৳{ownerRevenue}</div>
                  </div>
                </div>

                <div style={{ background: "#ffffff", border: "1px solid #e9d5ff", borderLeft: "5px solid #9333ea", borderRadius: "10px", padding: "12px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.04)" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span style={{ fontSize: "15px" }}>🤝</span>
                      <span style={{ fontSize: "13px", fontWeight: "800", color: "#7e22ce" }}>আরিফ (Arif - ক্যাশ টাকা)</span>
                      <span style={{ fontSize: "10px", background: "#f3e8ff", color: "#9333ea", fontWeight: "800", padding: "1px 6px", borderRadius: "8px" }}>{partnerOrderCount} অর্ডার</span>
                    </div>
                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>
                      লাভ: <strong style={{ color: "#16a34a" }}>৳{partnerProfit}</strong> • কেনা খরচ: ৳{partnerCost}
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: "10px", color: "#64748b", fontWeight: "700" }}>ক্যাশ কালেকশন</div>
                    <div style={{ fontSize: "16px", fontWeight: "900", color: "#0f172a" }}>৳{partnerRevenue}</div>
                  </div>
                </div>
              </div>

              {/* Stat Cards - 2 cols on mobile, 4 cols on print/desktop */}
              <div className="stat-grid admin-stat-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px", marginBottom: "16px" }}>
                <StatCard label="Total Revenue" value={`${totalRevenue} Tk`} tone="green" icon="💵" />
                <StatCard label="Total Cost" value={`${totalCost} Tk`} tone="red" icon="📦" />
                <StatCard label="Net Profit" value={`${totalProfit} Tk`} tone="blue" icon="✨" />
                <StatCard label="Margin" value={`${overallProfitPct}%`} tone="pink" icon="📈" />
              </div>

              {/* View Mode Switcher */}
              <div className="no-print" style={{ display: "flex", gap: "6px", background: "#e2e8f0", padding: "4px", borderRadius: "10px", width: "fit-content", marginBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => setReportViewMode("cards")}
                  style={{
                    padding: "6px 14px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontWeight: "800",
                    border: "none",
                    cursor: "pointer",
                    background: reportViewMode === "cards" ? "#0f172a" : "transparent",
                    color: reportViewMode === "cards" ? "#ffffff" : "#475569",
                  }}
                >
                  📱 Cards View (কার্ড ভিউ)
                </button>
                <button
                  type="button"
                  onClick={() => setReportViewMode("table")}
                  style={{
                    padding: "6px 14px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontWeight: "800",
                    border: "none",
                    cursor: "pointer",
                    background: reportViewMode === "table" ? "#0f172a" : "transparent",
                    color: reportViewMode === "table" ? "#ffffff" : "#475569",
                  }}
                >
                  📊 Table View (টেবিল ভিউ)
                </button>
              </div>

              {reportViewMode === "cards" ? (
                /* Cards View */
                <div style={{ display: "grid", gap: "10px", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
                  {soldItems.length === 0 ? (
                    <p style={{ textAlign: "center", color: "#64748b", padding: "20px" }}>No sales data found for the selected period.</p>
                  ) : (
                    soldItems.map((item, idx) => (
                      <div key={idx} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "12px", boxShadow: "0 2px 6px rgba(0,0,0,0.03)" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px", gap: "6px", flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            <span style={{ fontSize: "11px", fontWeight: "800", color: "#2563eb", background: "#eff6ff", padding: "3px 8px", borderRadius: "6px" }}>
                              {item.orderId}
                            </span>
                            {item.seller === "Partner" ? (
                              <span style={{ background: "#f3e8ff", color: "#7e22ce", border: "1px solid #d8b4fe", padding: "2px 6px", borderRadius: "6px", fontWeight: "800", fontSize: "10px" }}>
                                🤝 Partner
                              </span>
                            ) : (
                              <span style={{ background: "#e0f2fe", color: "#0369a1", border: "1px solid #bae6fd", padding: "2px 6px", borderRadius: "6px", fontWeight: "800", fontSize: "10px" }}>
                                👑 Owner
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: "11px", color: "#64748b" }}>{item.date}</span>
                        </div>
                        <p style={{ margin: "0 0 6px", fontSize: "14px", fontWeight: "800", color: "#0f172a", wordBreak: "break-word" }}>{item.name}</p>
                        
                        {item.order?.discount > 0 && (
                          <div style={{ margin: "0 0 8px", background: "#fef2f2", border: "1px dashed #fca5a5", borderRadius: "6px", padding: "3px 8px", fontSize: "11px", color: "#e11d48", fontWeight: "700" }}>
                            🎁 স্পেশাল ছাড়: -৳{item.order.discount} (অর্ডার মোট: ৳{item.order.total})
                          </div>
                        )}
                        
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "4px", textAlign: "center", background: "#f8fafc", padding: "8px", borderRadius: "10px", marginBottom: "10px" }}>
                          <div>
                            <p style={{ margin: 0, fontSize: "10px", color: "#64748b" }}>কেনা</p>
                            <p style={{ margin: "2px 0 0", fontSize: "13px", fontWeight: "700" }}>{item.buyPrice} ৳</p>
                          </div>
                          <div>
                            <p style={{ margin: 0, fontSize: "10px", color: "#64748b" }}>বিক্রি ({item.qty}টি)</p>
                            <p style={{ margin: "2px 0 0", fontSize: "13px", fontWeight: "700" }}>{item.sellPrice} ৳</p>
                          </div>
                          <div>
                            <p style={{ margin: 0, fontSize: "10px", color: "#16a34a" }}>নিট লাভ</p>
                            <p style={{ margin: "2px 0 0", fontSize: "13px", fontWeight: "900", color: "#16a34a" }}>{item.rowProfit} ৳</p>
                          </div>
                        </div>

                        <div style={{ display: "flex", gap: "6px" }}>
                          <button
                            type="button"
                            onClick={() => downloadInvoicePdf(item.order)}
                            style={{
                              flex: 1,
                              background: "#e11d48",
                              color: "#fff",
                              border: "none",
                              padding: "7px 10px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: "800",
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "4px",
                            }}
                          >
                            📥 Download PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveTab("orders");
                              window.scrollTo({ top: 0, behavior: "smooth" });
                            }}
                            style={{
                              background: "#2563eb",
                              color: "#fff",
                              border: "none",
                              padding: "7px 12px",
                              borderRadius: "6px",
                              fontSize: "11px",
                              fontWeight: "800",
                              cursor: "pointer",
                            }}
                          >
                            ✏️ Edit
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                /* Desktop & Mobile Table View */
                <div className="admin-table-scroll" style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: "12px" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px", textAlign: "left" }}>
                    <thead style={{ background: "#f1f5f9" }}>
                      <tr>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155" }}>Date</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155" }}>Order ID</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>প্রেরক (Seller)</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155" }}>Product Name</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "right" }}>Buy Price</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "right" }}>Sell Price</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>Qty</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>Disc. %</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>Profit %</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "right" }}>Net Profit</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>Invoice / Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {soldItems.length === 0 ? (
                        <tr><td colSpan="11" style={{ padding: "24px", textAlign: "center", color: "#64748b", fontWeight: "700" }}>No sales data found for the selected period.</td></tr>
                      ) : (
                        soldItems.map((item, idx) => (
                          <tr key={idx} style={{ background: idx % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", color: "#475569", whiteSpace: "nowrap" }}>{item.date}</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", color: "#2563eb", fontWeight: "700", whiteSpace: "nowrap" }}>{item.orderId}</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", whiteSpace: "nowrap" }}>
                              {item.seller === "Partner" ? (
                                <span style={{ background: "#f3e8ff", color: "#7e22ce", border: "1px solid #d8b4fe", padding: "2px 8px", borderRadius: "6px", fontWeight: "800", fontSize: "11px" }}>
                                  🤝 Partner
                                </span>
                              ) : (
                                <span style={{ background: "#e0f2fe", color: "#0369a1", border: "1px solid #bae6fd", padding: "2px 8px", borderRadius: "6px", fontWeight: "800", fontSize: "11px" }}>
                                  👑 Owner
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", fontWeight: "700", color: "#0f172a" }}>
                              {item.name}
                              {item.order?.discount > 0 && (
                                <span style={{ display: "inline-block", marginLeft: "6px", fontSize: "10px", color: "#e11d48", background: "#fef2f2", border: "1px solid #fecaca", padding: "1px 5px", borderRadius: "4px" }}>
                                  🎁 স্পেশাল ছাড়: -৳{item.order.discount}
                                </span>
                              )}
                            </td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#64748b", whiteSpace: "nowrap" }}>{item.buyPrice} Tk</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#0f172a", fontWeight: "800", whiteSpace: "nowrap" }}>{item.sellPrice} Tk</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", fontWeight: "700" }}>{item.qty}</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", color: "#ea580c", fontWeight: "700" }}>{item.discountPct}%</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", color: "#16a34a", fontWeight: "800" }}>{item.profitPct}%</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#2563eb", fontWeight: "900", whiteSpace: "nowrap" }}>{item.rowProfit} Tk</td>
                            <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", whiteSpace: "nowrap" }}>
                              <div style={{ display: "flex", gap: "5px", justifyContent: "center" }}>
                                <button
                                  type="button"
                                  title="Download Official PDF Invoice"
                                  onClick={() => downloadInvoicePdf(item.order)}
                                  style={{
                                    background: "#e11d48",
                                    color: "#ffffff",
                                    border: "none",
                                    padding: "5px 10px",
                                    borderRadius: "6px",
                                    fontSize: "11px",
                                    fontWeight: "800",
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "3px",
                                  }}
                                >
                                  📥 PDF
                                </button>
                                <button
                                  type="button"
                                  title="Edit Order in Orders Tab"
                                  onClick={() => {
                                    setActiveTab("orders");
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                  }}
                                  style={{
                                    background: "#2563eb",
                                    color: "#ffffff",
                                    border: "none",
                                    padding: "5px 10px",
                                    borderRadius: "6px",
                                    fontSize: "11px",
                                    fontWeight: "800",
                                    cursor: "pointer",
                                  }}
                                >
                                  ✏️ Edit
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Inventory & Stock Management Tab */}
          {activeTab === "stock" && (
            <div className="print-area jt-admin-panel jt-admin-panel-wide admin-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
                <div>
                  <h2 style={{ margin: "0 0 4px", color: "#0f172a", fontSize: "18px", fontWeight: "800" }}>📋 Inventory & Stock Report</h2>
                  <p style={{ margin: 0, color: "#64748b", fontSize: "12px" }}>আপনার গোডাউনের রিয়েল-টাইম স্টক এবং ভ্যালুয়েশন রিপোর্ট</p>
                </div>
                
                <div className="no-print" style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap", width: "100%" }}>
                  {/* Category Filter */}
                  <select 
                    value={stockCategoryFilter} 
                    onChange={(e) => setStockCategoryFilter(e.target.value)}
                    style={{ flex: 1, minWidth: "140px", padding: "8px 10px", borderRadius: "8px", border: "1px solid #cbd5e1", fontWeight: "800", background: "#f8fafc", cursor: "pointer", color: "#0f172a", fontSize: "12px" }}
                  >
                    <option value="all">📁 All Categories</option>
                    {(categoryOptions?.length ? categoryOptions : categories).map((cat) => (
                      <option key={cat._id} value={cat._id}>
                        {cat.path || cat.name}
                      </option>
                    ))}
                  </select>

                  <button
                    onClick={() => window.print()}
                    style={{ background: "#0f172a", color: "#fff", border: "none", padding: "8px 12px", borderRadius: "8px", fontWeight: "800", cursor: "pointer", display: "flex", alignItems: "center", gap: "4px", fontSize: "12px" }}
                  >
                    🖨️ Print
                  </button>
                </div>
              </div>

              {/* Stock Stat Cards - 2 cols on mobile, 4 cols on print/desktop */}
              <div className="stat-grid admin-stat-grid" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px", marginBottom: "16px" }}>
                <StatCard label="Total Products" value={`${filteredStock.length} Items`} tone="blue" icon="📦" />
                <StatCard label="Total Units" value={`${totalStockItems} Pcs`} tone="green" icon="🔢" />
                <StatCard label="Low / Out Stock" value={`${lowStockCount + outOfStockCount} Items`} tone="red" icon="⚠️" />
                <StatCard label="Total Asset Value" value={`${totalStockValue} Tk`} tone="amber" icon="💰" />
              </div>

              {/* View Mode Switcher */}
              <div className="no-print" style={{ display: "flex", gap: "6px", background: "#e2e8f0", padding: "4px", borderRadius: "10px", width: "fit-content", marginBottom: "16px" }}>
                <button
                  type="button"
                  onClick={() => setStockViewMode("cards")}
                  style={{
                    padding: "6px 14px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontWeight: "800",
                    border: "none",
                    cursor: "pointer",
                    background: stockViewMode === "cards" ? "#0f172a" : "transparent",
                    color: stockViewMode === "cards" ? "#ffffff" : "#475569",
                  }}
                >
                  📱 Cards View (মোবাইল ফ্রেন্ডলি)
                </button>
                <button
                  type="button"
                  onClick={() => setStockViewMode("table")}
                  style={{
                    padding: "6px 14px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontWeight: "800",
                    border: "none",
                    cursor: "pointer",
                    background: stockViewMode === "table" ? "#0f172a" : "transparent",
                    color: stockViewMode === "table" ? "#ffffff" : "#475569",
                  }}
                >
                  📊 Table View (ফুল টেবিল)
                </button>
              </div>

              {stockViewMode === "cards" ? (
                /* Interactive Mobile Card View */
                <div style={{ display: "grid", gap: "10px", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
                  {filteredStock.length === 0 ? (
                    <p style={{ textAlign: "center", color: "#64748b", padding: "20px" }}>No products found in this category.</p>
                  ) : (
                    filteredStock.map((p) => {
                      const qty = Number(p.stockQuantity || 0);
                      const buyPrice = Number(p.purchasePrice || 0);
                      const sellPrice = Number(p.offerPrice || p.originalPrice || 0);
                      const catName = categories.find(c => String(c._id) === String(p.category?._id || p.category))?.name || "Uncategorized";
                      return (
                        <div key={p._id} style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "14px", boxShadow: "0 2px 6px rgba(0,0,0,0.03)", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px", marginBottom: "6px" }}>
                              <h4 style={{ margin: 0, fontSize: "14px", fontWeight: "800", color: "#0f172a", flex: 1, wordBreak: "break-word" }}>{p.name}</h4>
                              <span style={{ fontSize: "10px", fontWeight: "800", padding: "3px 8px", borderRadius: "12px", background: qty === 0 ? "#fee2e2" : qty <= 5 ? "#ffedd5" : "#ecfdf5", color: qty === 0 ? "#dc2626" : qty <= 5 ? "#c2410c" : "#166534", flexShrink: 0 }}>
                                {qty === 0 ? "Out of Stock" : qty <= 5 ? "Low Stock" : "In Stock"}
                              </span>
                            </div>
                            <p style={{ margin: "0 0 10px", fontSize: "11px", color: "#64748b" }}>📁 {catName}</p>

                            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px", textAlign: "center", background: "#f8fafc", padding: "8px", borderRadius: "10px", marginBottom: "10px" }}>
                              <div>
                                <p style={{ margin: 0, fontSize: "10px", color: "#64748b" }}>কেনা দাম</p>
                                <p style={{ margin: "2px 0 0", fontSize: "13px", fontWeight: "800", color: "#0f172a" }}>{buyPrice} ৳</p>
                              </div>
                              <div>
                                <p style={{ margin: 0, fontSize: "10px", color: "#64748b" }}>বিক্রি দাম</p>
                                <p style={{ margin: "2px 0 0", fontSize: "13px", fontWeight: "800", color: "#0f172a" }}>{sellPrice} ৳</p>
                              </div>
                              <div>
                                <p style={{ margin: 0, fontSize: "10px", color: "#2563eb" }}>স্টক পরিমাণ</p>
                                <p style={{ margin: "2px 0 0", fontSize: "14px", fontWeight: "900", color: qty === 0 ? "#dc2626" : "#2563eb" }}>{qty} Pcs</p>
                              </div>
                            </div>
                          </div>

                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "8px", borderTop: "1px solid #f1f5f9" }}>
                            <span style={{ fontSize: "12px", color: "#475569" }}>
                              মোট ভ্যালু: <strong style={{ color: "#0f172a" }}>{qty * buyPrice} ৳</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(p);
                                setActiveTab("products");
                                window.scrollTo({ top: 0, behavior: "smooth" });
                              }}
                              style={{ background: "#0f172a", color: "#fff", border: "none", padding: "6px 14px", borderRadius: "8px", fontSize: "12px", fontWeight: "700", cursor: "pointer" }}
                            >
                              ✏️ Edit
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                /* Mobile & Desktop: Table View with Admin Table Scroll */
                <div className="admin-table-scroll" style={{ background: "#fff", border: "1px solid #cbd5e1", borderRadius: "12px" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px", textAlign: "left" }}>
                    <thead style={{ background: "#f1f5f9" }}>
                      <tr>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155" }}>Product Name</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155" }}>Category</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "right" }}>Buy Price</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "right" }}>Sell Price</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>In Stock</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>Status</th>
                        <th style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "right" }}>Asset Value</th>
                        <th className="no-print" style={{ padding: "10px 8px", border: "1px solid #cbd5e1", color: "#334155", textAlign: "center" }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStock.length === 0 ? (
                        <tr><td colSpan="8" style={{ padding: "24px", textAlign: "center", color: "#64748b", fontWeight: "700" }}>No products found in this category.</td></tr>
                      ) : (
                        filteredStock.map((item, idx) => {
                          const qty = Number(item.stockQuantity || 0);
                          const buyPrice = Number(item.purchasePrice || 0);
                          const assetValue = qty * buyPrice;
                          
                          let statusColor = "#16a34a"; // Green
                          let statusText = "In Stock";
                          if (qty === 0) {
                            statusColor = "#dc2626"; // Red
                            statusText = "Out of Stock";
                          } else if (qty <= 5) {
                            statusColor = "#ea580c"; // Orange
                            statusText = "Low Stock";
                          }

                          return (
                            <tr key={item._id} style={{ background: idx % 2 === 0 ? "#ffffff" : "#f8fafc" }}>
                              <td className="admin-stock-name-cell" style={{ padding: "8px", border: "1px solid #cbd5e1", fontWeight: "700", color: "#0f172a" }}>{item.name}</td>
                              <td style={{ padding: "8px", border: "1px solid #cbd5e1", color: "#475569", whiteSpace: "nowrap" }}>
                                {categories.find(c => String(c._id) === String(item.category?._id || item.category))?.name || "Unknown"}
                              </td>
                              <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#64748b", whiteSpace: "nowrap" }}>{buyPrice} Tk</td>
                              <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#0f172a", fontWeight: "800", whiteSpace: "nowrap" }}>{item.offerPrice || item.originalPrice} Tk</td>
                              <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", fontWeight: "900", color: qty === 0 ? "#dc2626" : "#2563eb", fontSize: "14px" }}>
                                {qty}
                              </td>
                              <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center", fontWeight: "800", color: statusColor, whiteSpace: "nowrap" }}>
                                {statusText}
                              </td>
                              <td style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "right", color: "#2563eb", fontWeight: "900", whiteSpace: "nowrap" }}>{assetValue} Tk</td>
                              <td className="no-print" style={{ padding: "8px", border: "1px solid #cbd5e1", textAlign: "center" }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingProduct(item);
                                    setActiveTab("products");
                                    window.scrollTo({ top: 0, behavior: "smooth" });
                                  }}
                                  style={{ background: "#0f172a", color: "#fff", border: "none", padding: "4px 10px", borderRadius: "6px", fontSize: "11px", fontWeight: "700", cursor: "pointer" }}
                                >
                                  Edit
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Wholesale Rate Sheet Tab */}
          {activeTab === "wholesale" && (
            <div className="jt-admin-panel jt-admin-panel-wide admin-card">
              <ErrorBoundary>
                <WholesaleCatalog products={products} categories={categories} />
              </ErrorBoundary>
            </div>
          )}

          {/* B2B Wholesale & Resellers Tab */}
          {activeTab === "b2b" && (
            <div className="jt-admin-panel jt-admin-panel-wide admin-card">
              <ErrorBoundary>
                <B2BManager />
              </ErrorBoundary>
            </div>
          )}

          {/* Admin & Users Tab */}
          {activeTab === "users" && (
            <div className="jt-admin-panel jt-admin-panel-wide admin-card">
              <ErrorBoundary>
                <AdminUserManager />
              </ErrorBoundary>
            </div>
          )}

          {/* University Campus Coupons Tab */}
          {activeTab === "campus-coupons" && (
            <div className="jt-admin-panel jt-admin-panel-wide admin-card">
              <ErrorBoundary>
                <CampusCouponManager />
              </ErrorBoundary>
            </div>
          )}
        </div>
      </section>

      {/* Floating Scroll To Top Button */}
      <button
        type="button"
        className="jt-admin-floating-top-btn"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        title="Scroll to Top"
      >
        ↑ Top
      </button>
    </main>
  );
}