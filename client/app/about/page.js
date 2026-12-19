"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Header from "@/components/Header";
import LioraLogo from "@/components/LioraLogo";
import TeamSpotlightSection from "@/components/TeamSpotlightSection";
import { API_BASE_URL } from "@/lib/api";
import { DEFAULT_ABOUT_US, normalizeAboutUs } from "@/lib/aboutDefaults";

export default function AboutUsPage() {
  const [aboutUs, setAboutUs] = useState(DEFAULT_ABOUT_US);
  const [brandName, setBrandName] = useState("LIORA Beauty & Wear");
  const [brandSubtitle, setBrandSubtitle] = useState("Beauty. Style. You.");

  useEffect(() => {
    fetch(`${API_BASE_URL}/api/settings`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.brandName) setBrandName(data.brandName);
        if (data?.brandSubtitle) setBrandSubtitle(data.brandSubtitle);
        if (data?.aboutUs) setAboutUs(normalizeAboutUs(data.aboutUs));
      })
      .catch(() => {});
  }, []);

  return (
    <main className="jt-page" style={{ background: "#fffafc", minHeight: "100vh" }}>
      <Header brandName={brandName} brandSubtitle={brandSubtitle} />

      {/* 1. HERO STORY BANNER */}
      <section
        style={{
          background: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 50%, #fff8f9 100%)",
          borderBottom: "1.5px solid #fecdd3",
          padding: "46px 20px 40px",
        }}
      >
        <div style={{ maxWidth: "1040px", margin: "0 auto", textAlign: "center" }}>
          <div
            style={{
              display: "inline-block",
              background: "#ffffff",
              padding: "10px 20px",
              borderRadius: "16px",
              border: "1px solid #fecdd3",
              marginBottom: "16px",
              boxShadow: "0 4px 14px rgba(190, 18, 60, 0.08)",
            }}
          >
            <LioraLogo />
          </div>

          <h1
            style={{
              margin: "0 0 14px",
              fontSize: "clamp(26px, 4vw, 38px)",
              fontWeight: "900",
              color: "#881337",
              lineHeight: 1.25,
            }}
          >
            {aboutUs.headline}
          </h1>

          <p
            style={{
              margin: "0 auto 24px",
              maxWidth: "780px",
              fontSize: "15.5px",
              color: "#334155",
              lineHeight: 1.75,
            }}
          >
            {aboutUs.story}
          </p>

          {/* Mission & Vision Pills */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "16px",
              textAlign: "left",
              marginTop: "20px",
            }}
          >
            <div style={{ background: "#ffffff", border: "1px solid #fecdd3", borderRadius: "16px", padding: "18px 20px" }}>
              <div style={{ fontSize: "12.5px", fontWeight: "900", color: "#be123c", marginBottom: "6px" }}>
                🎯 আমাদের লক্ষ্য (Our Mission)
              </div>
              <p style={{ margin: 0, fontSize: "13.5px", color: "#475569", lineHeight: 1.6 }}>
                {aboutUs.mission}
              </p>
            </div>
            <div style={{ background: "#ffffff", border: "1px solid #fecdd3", borderRadius: "16px", padding: "18px 20px" }}>
              <div style={{ fontSize: "12.5px", fontWeight: "900", color: "#be123c", marginBottom: "6px" }}>
                ✨ আমাদের স্বপ্ন (Our Vision)
              </div>
              <p style={{ margin: 0, fontSize: "13.5px", color: "#475569", lineHeight: 1.6 }}>
                {aboutUs.vision}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. 4 MEMBERS + PERSONAL STORIES + 4-5 PHOTO GALLERIES */}
      <div style={{ paddingTop: "28px" }}>
        <TeamSpotlightSection aboutUs={aboutUs} compact={false} />
      </div>

      {/* 3. WHY CHOOSE LIORA (4 TRUST PILLARS) */}
      <section style={{ maxWidth: "1200px", margin: "0 auto 42px", padding: "0 20px" }}>
        <div
          style={{
            background: "#ffffff",
            border: "1.5px solid #fecdd3",
            borderRadius: "24px",
            padding: "30px 24px",
            boxShadow: "0 8px 28px rgba(190, 18, 60, 0.05)",
          }}
        >
          <h2 style={{ margin: "0 0 20px", textAlign: "center", fontSize: "22px", fontWeight: "900", color: "#881337" }}>
            💖 কেন কাস্টমাররা LIORA-কে বিশ্বাস করেন?
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px" }}>
            {[
              { icon: "✅", title: "১০০% অথেনটিক প্রোডাক্ট", desc: "ভেরিফায়েড সোর্স থেকে সরাসরি সংগৃহীত এবং প্রতিটি ব্যাচ যাচাইকৃত।" },
              { icon: "📦", title: "সারা দেশে ক্যাশ অন ডেলিভারি", desc: "পণ্য হাতে পেয়ে যাচাই করে মূল্য পরিশোধের সম্পূর্ণ নিশ্চয়তা।" },
              { icon: "🎓", title: "Campus & Reseller Hub", desc: "বিশ্ববিদ্যালয়ের শিক্ষার্থীদের জন্য বিশেষ ছাড় এবং উদ্যোক্তাদের ড্রপশিপিং সাপোর্ট।" },
              { icon: "🛡️", title: "DBID / Trade License Verified", desc: `রেজিস্টার্ড স্টোর ও সরাসরি হেল্পলাইন সাপোর্ট (${aboutUs.location})।` },
            ].map((item, idx) => (
              <div key={idx} style={{ background: "#fff8f9", border: "1px solid #ffe4e6", borderRadius: "16px", padding: "18px" }}>
                <div style={{ fontSize: "26px", marginBottom: "8px" }}>{item.icon}</div>
                <h3 style={{ margin: "0 0 6px", fontSize: "15px", fontWeight: "900", color: "#0f172a" }}>{item.title}</h3>
                <p style={{ margin: 0, fontSize: "12.5px", color: "#475569", lineHeight: 1.55 }}>{item.desc}</p>
              </div>
            ))}
          </div>

          <div style={{ textAlign: "center", marginTop: "26px", display: "flex", justifyContent: "center", gap: "12px", flexWrap: "wrap" }}>
            <Link
              href="/products"
              style={{
                background: "linear-gradient(135deg, #e11d48, #be123c)",
                color: "#ffffff",
                padding: "12px 26px",
                borderRadius: "999px",
                fontWeight: "800",
                fontSize: "14px",
                textDecoration: "none",
              }}
            >
              🛍️ আমাদের সব প্রোডাক্ট দেখুন
            </Link>
            <Link
              href="/contact"
              style={{
                background: "#fff1f2",
                color: "#be123c",
                border: "1.5px solid #fecdd3",
                padding: "12px 26px",
                borderRadius: "999px",
                fontWeight: "800",
                fontSize: "14px",
                textDecoration: "none",
              }}
            >
              💬 আমাদের সাথে যোগাযোগ করুন
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
