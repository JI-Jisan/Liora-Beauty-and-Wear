"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { BD_DISTRICT_PATHS, BD_MAP_VIEWBOX } from "@/lib/bdDistrictMapPaths";

// 5-stop Blush Pink -> Deep Liora Burgundy ramp
const PINK_STOPS = [
  [253, 232, 240], // Very light blush pink (#FDE8F0)
  [249, 168, 212], // Soft pink (#F9A8D4)
  [236, 72, 153],  // Medium vibrant pink (#EC4899)
  [190, 24, 93],   // Deep rose (#BE185D)
  [122, 12, 46],   // Liora deep burgundy (#7A0C2E)
];

function interpolatePink(ratio) {
  const clamped = Math.max(0, Math.min(1, ratio));
  const scaled = clamped * (PINK_STOPS.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const c1 = PINK_STOPS[idx];
  const c2 = PINK_STOPS[Math.min(idx + 1, PINK_STOPS.length - 1)];
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * frac);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * frac);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * frac);
  return `rgb(${r}, ${g}, ${b})`;
}

function getDistrictFill(count, maxCount) {
  if (!count || count <= 0) return "#FFFFFF";
  if (!maxCount || maxCount <= 1) return "rgb(236, 72, 153)";
  // Logarithmic ratio keeps smaller-volume districts visibly differentiated from high-volume hubs like Dhaka
  const ratio = Math.pow(Math.log1p(count) / Math.log1p(maxCount), 0.92);
  return interpolatePink(ratio);
}

export default function BangladeshDeliveryMap({ onNavigateToOrders }) {
  const [range, setRange] = useState("all"); // 'all' | 'month' | '30d' | '90d'
  const [metricMode, setMetricMode] = useState("delivered"); // 'delivered' | 'all'
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hoveredId, setHoveredId] = useState(null);
  const [pinnedId, setPinnedId] = useState(null);
  const [tooltipPos, setTooltipPos] = useState({ x: 0, y: 0 });
  const [listTab, setListTab] = useState("top"); // 'top' | 'zero'
  const [searchDistrict, setSearchDistrict] = useState("");

  const mapContainerRef = useRef(null);

  const fetchMapData = async (selectedRange = range) => {
    try {
      setLoading(true);
      setError("");
      const res = await fetch(`${API_BASE_URL}/api/admin/delivery-map?range=${encodeURIComponent(selectedRange)}`, {
        headers: {
          ...getAuthHeaders(),
        },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "ডেলিভারি ম্যাপ লোড করা যায়নি");
      setData(json);
    } catch (err) {
      setError(err.message || "ডেটা লোড করতে সমস্যা হয়েছে");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMapData(range);
  }, [range]);

  const districtStatsById = useMemo(() => {
    const map = {};
    for (const d of data?.districts || []) {
      map[d.id] = d;
    }
    return map;
  }, [data]);

  const metaById = useMemo(() => {
    const map = {};
    for (const p of BD_DISTRICT_PATHS) {
      map[p.id] = p;
    }
    return map;
  }, []);

  const getCount = (item) => {
    if (!item) return 0;
    return metricMode === "delivered" ? Number(item.deliveredCount || 0) : Number(item.totalOrders || 0);
  };

  const getSales = (item) => {
    if (!item) return 0;
    return metricMode === "delivered" ? Number(item.deliveredSales || 0) : Number(item.totalSales || 0);
  };

  const maxCount = useMemo(() => {
    if (!data?.districts) return 0;
    return data.districts.reduce((max, item) => Math.max(max, getCount(item)), 0);
  }, [data, metricMode]);

  const totalMetricCount = useMemo(() => {
    if (!data?.districts) return 0;
    return data.districts.reduce((sum, item) => sum + getCount(item), 0);
  }, [data, metricMode]);

  const totalMetricSales = useMemo(() => {
    if (!data?.districts) return 0;
    return data.districts.reduce((sum, item) => sum + getSales(item), 0);
  }, [data, metricMode]);

  const coveredCount = useMemo(() => {
    if (!data?.districts) return 0;
    return data.districts.filter((d) => getCount(d) > 0).length;
  }, [data, metricMode]);

  const sortedDistricts = useMemo(() => {
    const list = [...(data?.districts || [])];
    return list.sort((a, b) => {
      const diff = getCount(b) - getCount(a);
      if (diff !== 0) return diff;
      return getSales(b) - getSales(a);
    });
  }, [data, metricMode]);

  const zeroDistricts = useMemo(() => {
    return (data?.districts || [])
      .filter((d) => getCount(d) === 0)
      .sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  }, [data, metricMode]);

  const filteredList = useMemo(() => {
    const base = listTab === "zero" ? zeroDistricts : sortedDistricts.filter((d) => getCount(d) > 0);
    const q = searchDistrict.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (d) =>
        d.nameEn.toLowerCase().includes(q) ||
        d.nameBn.includes(q) ||
        d.id.toLowerCase().includes(q)
    );
  }, [listTab, zeroDistricts, sortedDistricts, searchDistrict, metricMode]);

  const activeId = hoveredId || pinnedId;
  const activeDistrict = activeId ? districtStatsById[activeId] : null;
  const activeGeo = activeId ? metaById[activeId] : null;

  const handleMouseMove = (e, id) => {
    setHoveredId(id);
    if (!mapContainerRef.current) return;
    const rect = mapContainerRef.current.getBoundingClientRect();
    setTooltipPos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const tooltipLeftPercent = useMemo(() => {
    if (!mapContainerRef.current) return false;
    return tooltipPos.x > mapContainerRef.current.clientWidth * 0.6;
  }, [tooltipPos.x]);

  const tooltipTopPercent = useMemo(() => {
    if (!mapContainerRef.current) return false;
    return tooltipPos.y > mapContainerRef.current.clientHeight * 0.68;
  }, [tooltipPos.y]);

  const rangeLabels = {
    all: "সর্বমোট (All Time)",
    month: "এই মাস",
    "30d": "গত ৩০ দিন",
    "90d": "গত ৯০ দিন",
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {/* Header & Filter Bar */}
      <div
        style={{
          background: "linear-gradient(135deg, #fff5f8 0%, #ffffff 100%)",
          border: "1.5px solid #f4d3df",
          borderRadius: "16px",
          padding: "18px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "14px",
          boxShadow: "0 4px 16px rgba(122, 12, 46, 0.05)",
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "22px" }}>🗺️</span>
            <h2 style={{ margin: 0, fontSize: "20px", fontWeight: "900", color: "#7A0C2E" }}>
              Bangladesh 64-District Delivery Map
            </h2>
            <span
              style={{
                background: "#fce7f3",
                color: "#9d174d",
                fontSize: "11px",
                fontWeight: "800",
                padding: "3px 10px",
                borderRadius: "999px",
                border: "1px solid #f9a8d4",
              }}
            >
              {coveredCount}/64 জেলা কভার্ড
            </span>
          </div>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
            ম্যাপের যেকোনো জেলার ওপর মাউস রাখুন—কয়টি ডেলিভারি ও কত টাকা বিক্রি হয়েছে তা দেখতে পাবেন। সাদা রঙ মানে এখনো সেল হয়নি।
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          {/* Metric Toggle */}
          <div
            style={{
              display: "inline-flex",
              background: "#fce7f3",
              borderRadius: "10px",
              padding: "3px",
              border: "1px solid #fbcfe8",
            }}
          >
            <button
              type="button"
              onClick={() => setMetricMode("delivered")}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: "800",
                background: metricMode === "delivered" ? "#7A0C2E" : "transparent",
                color: metricMode === "delivered" ? "#FFFFFF" : "#831843",
              }}
            >
              ✅ শুধু Delivered
            </button>
            <button
              type="button"
              onClick={() => setMetricMode("all")}
              style={{
                padding: "7px 12px",
                borderRadius: "8px",
                border: "none",
                cursor: "pointer",
                fontSize: "12px",
                fontWeight: "800",
                background: metricMode === "all" ? "#7A0C2E" : "transparent",
                color: metricMode === "all" ? "#FFFFFF" : "#831843",
              }}
            >
              📦 সব অর্ডার
            </button>
          </div>

          {/* Date Range Select */}
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            style={{
              padding: "8px 12px",
              borderRadius: "10px",
              border: "1.5px solid #e2cbd3",
              background: "#FFFFFF",
              color: "#334155",
              fontSize: "12.5px",
              fontWeight: "700",
              cursor: "pointer",
            }}
          >
            {Object.entries(rangeLabels).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => fetchMapData(range)}
            disabled={loading}
            style={{
              padding: "8px 14px",
              borderRadius: "10px",
              border: "1.5px solid #7A0C2E",
              background: "#FFFFFF",
              color: "#7A0C2E",
              fontSize: "12.5px",
              fontWeight: "800",
              cursor: loading ? "wait" : "pointer",
            }}
          >
            {loading ? "লোড হচ্ছে..." : "🔄 রিফ্রেশ"}
          </button>
        </div>
      </div>

      {/* Summary KPI Row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "12px",
        }}
      >
        <div style={{ background: "#FFFFFF", border: "1px solid #f1dbe3", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "700", color: "#64748b" }}>
            {metricMode === "delivered" ? "মোট Delivered অর্ডার" : "মোট সক্রিয় অর্ডার"}
          </div>
          <div style={{ fontSize: "24px", fontWeight: "900", color: "#7A0C2E", marginTop: "4px" }}>
            {totalMetricCount.toLocaleString("en-US")} টি
          </div>
        </div>

        <div style={{ background: "#FFFFFF", border: "1px solid #f1dbe3", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "700", color: "#64748b" }}>
            মোট বিক্রির পরিমাণ
          </div>
          <div style={{ fontSize: "24px", fontWeight: "900", color: "#be185d", marginTop: "4px" }}>
            ৳{Math.round(totalMetricSales).toLocaleString("en-US")}
          </div>
        </div>

        <div style={{ background: "#fff1f5", border: "1px solid #fbcfe8", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "700", color: "#9d174d" }}>
            কভার হওয়া জেলা (Pink)
          </div>
          <div style={{ fontSize: "24px", fontWeight: "900", color: "#9d174d", marginTop: "4px" }}>
            {coveredCount} <span style={{ fontSize: "14px", fontWeight: "700" }}>/ 64 জেলা</span>
          </div>
        </div>

        <div style={{ background: "#FFFFFF", border: "1px solid #e2e8f0", borderRadius: "14px", padding: "14px 16px" }}>
          <div style={{ fontSize: "11.5px", fontWeight: "700", color: "#64748b" }}>
            এখনো সেল হয়নি (White)
          </div>
          <div style={{ fontSize: "24px", fontWeight: "900", color: "#334155", marginTop: "4px" }}>
            {64 - coveredCount} <span style={{ fontSize: "14px", fontWeight: "700" }}>টি জেলা</span>
          </div>
        </div>
      </div>

      {error && (
        <div
          style={{
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#b91c1c",
            padding: "12px 16px",
            borderRadius: "12px",
            fontSize: "13px",
            fontWeight: "700",
          }}
        >
          ⚠️ {error}
        </div>
      )}

      {/* Main Split View: Map Left + Insights/District Table Right */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: "18px",
          alignItems: "start",
        }}
      >
        {/* Interactive Map Card */}
        <div
          style={{
            background: "#FFF5F8",
            border: "1.5px solid #f2cedb",
            borderRadius: "18px",
            padding: "16px",
            position: "relative",
            boxShadow: "0 8px 28px rgba(122, 12, 46, 0.06)",
          }}
        >
          {/* Color Intensity Legend */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "10px",
              marginBottom: "10px",
              padding: "8px 12px",
              background: "rgba(255,255,255,0.85)",
              borderRadius: "10px",
              border: "1px solid #f4dbe4",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "11.5px", fontWeight: "700", color: "#475569" }}>
              <span
                style={{
                  width: "16px",
                  height: "16px",
                  borderRadius: "4px",
                  background: "#FFFFFF",
                  border: "1.5px solid #cbd5e1",
                  display: "inline-block",
                }}
              />
              <span>০টি (সাদা = সেল নেই)</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "11.5px", fontWeight: "700", color: "#7A0C2E" }}>
              <span>কম</span>
              <div
                style={{
                  width: "120px",
                  height: "12px",
                  borderRadius: "999px",
                  background: "linear-gradient(90deg, #FDE8F0 0%, #F9A8D4 30%, #EC4899 60%, #BE185D 82%, #7A0C2E 100%)",
                  border: "1px solid rgba(122,12,46,0.2)",
                }}
              />
              <span>বেশি ({maxCount}টি)</span>
            </div>
          </div>

          {/* SVG Container with Mouse Hover Tooltip */}
          <div
            ref={mapContainerRef}
            onMouseLeave={() => setHoveredId(null)}
            style={{
              position: "relative",
              width: "100%",
              maxWidth: "560px",
              margin: "0 auto",
              userSelect: "none",
            }}
          >
            <svg
              viewBox={BD_MAP_VIEWBOX}
              style={{
                width: "100%",
                height: "auto",
                display: "block",
                filter: "drop-shadow(0 8px 18px rgba(122, 12, 46, 0.08))",
              }}
              role="img"
              aria-label="Bangladesh 64 Districts Delivery Map"
            >
              {BD_DISTRICT_PATHS.map((geo) => {
                const stat = districtStatsById[geo.id];
                const count = getCount(stat);
                const isHovered = hoveredId === geo.id;
                const isPinned = pinnedId === geo.id;
                const isHighlighted = isHovered || isPinned;
                const fill = getDistrictFill(count, maxCount);

                return (
                  <path
                    key={geo.id}
                    d={geo.d}
                    fill={fill}
                    stroke={isHighlighted ? "#4A0419" : count > 0 ? "#FDF2F8" : "#D6BEC7"}
                    strokeWidth={isHighlighted ? 2.4 : 0.9}
                    strokeLinejoin="round"
                    onMouseEnter={(e) => handleMouseMove(e, geo.id)}
                    onMouseMove={(e) => handleMouseMove(e, geo.id)}
                    onClick={() => setPinnedId((prev) => (prev === geo.id ? null : geo.id))}
                    style={{
                      cursor: "pointer",
                      transition: "fill 0.2s ease, stroke-width 0.12s ease, opacity 0.15s ease",
                      opacity: hoveredId && !isHovered ? 0.88 : 1,
                    }}
                  />
                );
              })}

              {/* Small subtle white/burgundy dot markers on Dhaka & Top 3 hubs when nothing hovered */}
              {BD_DISTRICT_PATHS.map((geo) => {
                const stat = districtStatsById[geo.id];
                const count = getCount(stat);
                if (count <= 0) return null;
                const isTop = maxCount > 0 && count >= maxCount * 0.45;
                if (!isTop && geo.id !== "Dhaka") return null;
                return (
                  <circle
                    key={`dot-${geo.id}`}
                    cx={geo.cx}
                    cy={geo.cy}
                    r={3.2}
                    fill="#FFFFFF"
                    stroke="#7A0C2E"
                    strokeWidth={1.4}
                    pointerEvents="none"
                  />
                );
              })}
            </svg>

            {/* Floating Cursor Tooltip on Hover */}
            {hoveredId && activeDistrict && (
              <div
                style={{
                  position: "absolute",
                  left: `${tooltipPos.x}px`,
                  top: `${tooltipPos.y}px`,
                  transform: `translate(${tooltipLeftPercent ? "-106%" : "14px"}, ${tooltipTopPercent ? "-106%" : "12px"})`,
                  background: "rgba(25, 11, 18, 0.95)",
                  color: "#FFFFFF",
                  padding: "11px 14px",
                  borderRadius: "12px",
                  border: "1.5px solid #f472b6",
                  boxShadow: "0 10px 25px rgba(0,0,0,0.28)",
                  pointerEvents: "none",
                  zIndex: 30,
                  minWidth: "185px",
                  maxWidth: "240px",
                }}
              >
                <div style={{ fontSize: "10.5px", color: "#fbcfe8", fontWeight: "700", textTransform: "uppercase", letterSpacing: "0.8px" }}>
                  {activeGeo?.division ? `${activeGeo.division} Division` : "Bangladesh"}
                </div>
                <div style={{ fontSize: "15.5px", fontWeight: "900", color: "#FFFFFF", marginTop: "2px" }}>
                  {activeDistrict.nameEn}{" "}
                  <span style={{ fontSize: "13px", fontWeight: "700", color: "#f9a8d4" }}>
                    ({activeDistrict.nameBn})
                  </span>
                </div>

                <div
                  style={{
                    marginTop: "8px",
                    paddingTop: "8px",
                    borderTop: "1px solid rgba(255,255,255,0.14)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                    fontSize: "12.5px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                    <span style={{ color: "#cbd5e1" }}>
                      {metricMode === "delivered" ? "ডেলিভারি সংখ্যা:" : "মোট অর্ডার:"}
                    </span>
                    <strong style={{ color: getCount(activeDistrict) > 0 ? "#f472b6" : "#e2e8f0" }}>
                      {getCount(activeDistrict)} টি
                    </strong>
                  </div>

                  {getCount(activeDistrict) > 0 ? (
                    <>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                        <span style={{ color: "#cbd5e1" }}>মোট বিক্রি:</span>
                        <strong style={{ color: "#FFFFFF" }}>
                          ৳{Math.round(getSales(activeDistrict)).toLocaleString("en-US")}
                        </strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: "10px" }}>
                        <span style={{ color: "#cbd5e1" }}>শেয়ার:</span>
                        <strong style={{ color: "#fbcfe8" }}>
                          {totalMetricCount > 0 ? ((getCount(activeDistrict) / totalMetricCount) * 100).toFixed(1) : "0"}%
                        </strong>
                      </div>
                    </>
                  ) : (
                    <div style={{ color: "#cbd5e1", fontSize: "11.5px", fontStyle: "italic" }}>
                      এই জেলায় এখনো কোনো ডেলিভারি হয়নি
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Side Panel: Selected Info + Top Districts / White Districts List */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {/* Selected / Active District Highlight Card */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1.5px solid #f1dbe3",
              borderRadius: "16px",
              padding: "16px 18px",
              boxShadow: "0 4px 16px rgba(15,23,42,0.04)",
            }}
          >
            {activeDistrict ? (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px" }}>
                  <div>
                    <div style={{ fontSize: "11px", fontWeight: "800", color: "#9d174d", textTransform: "uppercase", letterSpacing: "0.8px" }}>
                      {pinnedId ? "📌 পিন করা জেলা" : "📍 নির্বাচিত জেলা"} • {activeGeo?.division || "Bangladesh"}
                    </div>
                    <h3 style={{ margin: "4px 0 0", fontSize: "20px", fontWeight: "900", color: "#1e293b" }}>
                      {activeDistrict.nameEn} ({activeDistrict.nameBn})
                    </h3>
                  </div>
                  {pinnedId && (
                    <button
                      type="button"
                      onClick={() => setPinnedId(null)}
                      style={{
                        background: "#fdf2f8",
                        border: "1px solid #fbcfe8",
                        color: "#9d174d",
                        borderRadius: "8px",
                        padding: "4px 10px",
                        fontSize: "11.5px",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      ✕ আনপিন
                    </button>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "10px",
                    marginTop: "12px",
                  }}
                >
                  <div style={{ background: "#fff5f8", borderRadius: "10px", padding: "10px 12px" }}>
                    <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>Delivered অর্ডার</div>
                    <div style={{ fontSize: "19px", fontWeight: "900", color: "#7A0C2E" }}>
                      {activeDistrict.deliveredCount} টি
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#9d174d", fontWeight: "700" }}>
                      ৳{Math.round(activeDistrict.deliveredSales).toLocaleString("en-US")}
                    </div>
                  </div>
                  <div style={{ background: "#f8fafc", borderRadius: "10px", padding: "10px 12px" }}>
                    <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>সব অর্ডার (Active)</div>
                    <div style={{ fontSize: "19px", fontWeight: "900", color: "#0f172a" }}>
                      {activeDistrict.totalOrders} টি
                    </div>
                    <div style={{ fontSize: "11.5px", color: "#475569", fontWeight: "700" }}>
                      Retail: {activeDistrict.retailOrders} • Reseller: {activeDistrict.resellerOrders}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: "8px 4px", color: "#64748b", fontSize: "13px" }}>
                👆 ম্যাপে বা নিচের তালিকায় যেকোনো জেলায় মাউস রাখুন বা ক্লিক করুন বিস্তারিত দেখতে।
              </div>
            )}
          </div>

          {/* District Breakdown List Card */}
          <div
            style={{
              background: "#FFFFFF",
              border: "1.5px solid #f1dbe3",
              borderRadius: "16px",
              padding: "16px",
              boxShadow: "0 4px 16px rgba(15,23,42,0.04)",
            }}
          >
            <div style={{ display: "flex", gap: "8px", marginBottom: "12px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => setListTab("top")}
                style={{
                  flex: 1,
                  minWidth: "130px",
                  padding: "8px 10px",
                  borderRadius: "9px",
                  border: "1px solid",
                  borderColor: listTab === "top" ? "#7A0C2E" : "#e2e8f0",
                  background: listTab === "top" ? "#7A0C2E" : "#f8fafc",
                  color: listTab === "top" ? "#FFFFFF" : "#334155",
                  fontSize: "12px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                💗 সেল হওয়া জেলা ({coveredCount})
              </button>
              <button
                type="button"
                onClick={() => setListTab("zero")}
                style={{
                  flex: 1,
                  minWidth: "130px",
                  padding: "8px 10px",
                  borderRadius: "9px",
                  border: "1px solid",
                  borderColor: listTab === "zero" ? "#334155" : "#e2e8f0",
                  background: listTab === "zero" ? "#334155" : "#f8fafc",
                  color: listTab === "zero" ? "#FFFFFF" : "#334155",
                  fontSize: "12px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                🤍 বাকি জেলা / সাদা ({64 - coveredCount})
              </button>
            </div>

            <input
              type="text"
              value={searchDistrict}
              onChange={(e) => setSearchDistrict(e.target.value)}
              placeholder="🔍 জেলার নাম খুঁজুন (যেমন: Dhaka, কুমিল্লা)..."
              style={{
                width: "100%",
                padding: "9px 12px",
                borderRadius: "9px",
                border: "1px solid #cbd5e1",
                fontSize: "13px",
                marginBottom: "10px",
                boxSizing: "border-box",
              }}
            />

            <div style={{ maxHeight: "410px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "6px", paddingRight: "4px" }}>
              {filteredList.length === 0 ? (
                <div style={{ textAlign: "center", padding: "24px 10px", color: "#94a3b8", fontSize: "13px" }}>
                  কোনো জেলা পাওয়া যায়নি।
                </div>
              ) : (
                filteredList.map((d, idx) => {
                  const cnt = getCount(d);
                  const sales = getSales(d);
                  const pct = totalMetricCount > 0 ? ((cnt / totalMetricCount) * 100).toFixed(1) : "0.0";
                  const barPct = maxCount > 0 ? Math.max(4, Math.round((cnt / maxCount) * 100)) : 0;
                  const swatch = getDistrictFill(cnt, maxCount);
                  const isActive = activeId === d.id;

                  return (
                    <div
                      key={d.id}
                      onMouseEnter={() => setHoveredId(d.id)}
                      onMouseLeave={() => setHoveredId(null)}
                      onClick={() => setPinnedId((prev) => (prev === d.id ? null : d.id))}
                      style={{
                        padding: "9px 12px",
                        borderRadius: "10px",
                        border: isActive ? "1.5px solid #7A0C2E" : "1px solid #f1f5f9",
                        background: isActive ? "#fff5f8" : "#ffffff",
                        cursor: "pointer",
                        transition: "all 0.12s ease",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                          <span
                            style={{
                              width: "14px",
                              height: "14px",
                              borderRadius: "4px",
                              background: swatch,
                              border: "1px solid #cbd5e1",
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: "13px", fontWeight: "800", color: "#1e293b" }}>
                            {listTab === "top" ? `${idx + 1}. ` : ""}
                            {d.nameEn}
                          </span>
                          <span style={{ fontSize: "12px", color: "#64748b", fontWeight: "600" }}>
                            ({d.nameBn})
                          </span>
                        </div>

                        <div style={{ textAlign: "right", fontSize: "12.5px", fontWeight: "800", color: cnt > 0 ? "#7A0C2E" : "#94a3b8" }}>
                          {cnt} টি {cnt > 0 ? `(${pct}%)` : ""}
                        </div>
                      </div>

                      {cnt > 0 && (
                        <div style={{ marginTop: "6px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                          <div style={{ flex: 1, height: "5px", background: "#fce7f3", borderRadius: "999px", overflow: "hidden" }}>
                            <div
                              style={{
                                width: `${barPct}%`,
                                height: "100%",
                                background: swatch,
                                borderRadius: "999px",
                              }}
                            />
                          </div>
                          <span style={{ fontSize: "11px", color: "#475569", fontWeight: "700", minWidth: "72px", textAlign: "right" }}>
                            ৳{Math.round(sales).toLocaleString("en-US")}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {typeof onNavigateToOrders === "function" && (
              <button
                type="button"
                onClick={onNavigateToOrders}
                style={{
                  marginTop: "12px",
                  width: "100%",
                  padding: "9px 12px",
                  borderRadius: "10px",
                  border: "1px solid #f4d3df",
                  background: "#fff5f8",
                  color: "#7A0C2E",
                  fontSize: "12.5px",
                  fontWeight: "800",
                  cursor: "pointer",
                }}
              >
                📦 অর্ডার লিস্টে যান →
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
