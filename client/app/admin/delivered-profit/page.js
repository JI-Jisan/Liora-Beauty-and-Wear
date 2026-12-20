"use client";

import Link from "next/link";
import DeliveredProfitSheet from "@/components/admin/DeliveredProfitSheet";

export default function AdminDeliveredProfitPage() {
  return (
    <div style={{ maxWidth: "1440px", margin: "0 auto", padding: "18px 16px 48px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "14px" }}>
        <Link
          href="/admin"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            background: "#ffffff",
            border: "1px solid #cbd5e1",
            padding: "8px 14px",
            borderRadius: "10px",
            fontSize: "13px",
            fontWeight: "800",
            color: "#0f172a",
            textDecoration: "none",
          }}
        >
          ← Admin Dashboard-এ ফিরুন
        </Link>
        <div style={{ fontSize: "12.5px", fontWeight: "700", color: "#64748b" }}>
          LIORA Beauty &amp; Wear • Delivered Orders Profit &amp; Cash Reconciliation
        </div>
      </div>

      <DeliveredProfitSheet />
    </div>
  );
}
