"use client";

import Link from "next/link";
import Header from "@/components/Header";
import LioraLogo from "@/components/LioraLogo";
import TeamSpotlightSection from "@/components/TeamSpotlightSection";
import CustomerLove from "@/components/CustomerLove";
import { getImageUrl } from "@/lib/api";
import { normalizeAboutUs } from "@/lib/aboutDefaults";

const TRUST_PILLARS = [
  {
    step: "01",
    title: "Authentic Product Commitment",
    bnTitle: "১০০% আসল পণ্যের নিশ্চয়তা",
    desc: "শুধুমাত্র ভেরিফায়েড ও অথরাইজড সোর্স থেকে সংগৃহীত অরিজিনাল স্কিনকেয়ার, মেকআপ এবং ফ্যাশন কালেকশন।",
  },
  {
    step: "02",
    title: "Product Quality Assurance",
    bnTitle: "প্রতিটি ব্যাচ যাচাইকৃত",
    desc: "স্টকে যুক্ত হওয়ার আগে প্রতিটি প্রোডাক্টের সিল, ব্যাচ কোড এবং মেয়াদ আমাদের QC টিম সরাসরি পরীক্ষা করে।",
  },
  {
    step: "03",
    title: "Transparent Pricing",
    bnTitle: "স্বচ্ছ ও ন্যায্য মূল্য",
    desc: "কোনো গোপন চার্জ ছাড়া অফার, ক্যাম্পাস ডিসকাউন্ট ও সরাসরি ওয়েবসাইটে প্রকাশিত নির্ধারিত মূল্যে কেনাকাটা।",
  },
  {
    step: "04",
    title: "Delivery & Customer Support",
    bnTitle: "সারা দেশে COD ও সাপোর্ট",
    desc: "ক্যাশ অন ডেলিভারিতে পণ্য হাতে পেয়ে যাচাইয়ের সুযোগ এবং প্রতিদিন সরাসরি হেল্পলাইন সাপোর্ট।",
  },
];

export default function AboutUsExperience({
  aboutUs: rawAboutUs,
  brandName = "LIORA Beauty & Wear",
  brandSubtitle = "Beauty. Style. You.",
}) {
  const aboutUs = normalizeAboutUs(rawAboutUs);
  const heroImageUrl = getImageUrl(aboutUs.heroImage || "/images/about-hero-story.jpg");
  const journey = aboutUs.journey || [];

  return (
    <main className="jt-page" style={{ background: "#FFF9FA", color: "#3D3035", minHeight: "100vh" }}>
      <Header brandName={brandName} brandSubtitle={brandSubtitle} />

      {/* 01 · HERO — OUR STORY */}
      <section
        style={{
          background: "linear-gradient(135deg, #FCECEF 0%, #FFF9FA 62%, #FFFFFF 100%)",
          borderBottom: "1px solid #E8B8C5",
          padding: "clamp(36px, 5vw, 68px) 20px",
        }}
      >
        <div
          style={{
            maxWidth: "1160px",
            margin: "0 auto",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: "clamp(28px, 4vw, 52px)",
            alignItems: "center",
          }}
        >
          {/* Left Editorial Copy */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap", marginBottom: "18px" }}>
              <div
                style={{
                  background: "#FFFFFF",
                  padding: "8px 14px",
                  borderRadius: "14px",
                  border: "1px solid #E8B8C5",
                  boxShadow: "0 4px 14px rgba(128, 15, 53, 0.08)",
                }}
              >
                <LioraLogo style={{ height: "48px" }} />
              </div>
              <span
                style={{
                  background: "#FFFFFF",
                  color: "#800F35",
                  border: "1px solid #E8B8C5",
                  padding: "6px 14px",
                  borderRadius: "999px",
                  fontSize: "12px",
                  fontWeight: "800",
                  letterSpacing: "1.2px",
                  textTransform: "uppercase",
                }}
              >
                01 · {aboutUs.heroTagline || "Our Story"}
              </span>
            </div>

            <h1
              className="jt-luxury-serif"
              style={{
                margin: "0 0 16px",
                fontSize: "clamp(30px, 4.2vw, 44px)",
                fontWeight: "800",
                color: "#800F35",
                lineHeight: 1.2,
              }}
            >
              {aboutUs.headline}
            </h1>

            <p
              style={{
                margin: "0 0 22px",
                fontSize: "16px",
                color: "#3D3035",
                lineHeight: 1.75,
              }}
            >
              {aboutUs.story}
            </p>

            {/* Authenticity Proof Pills */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", marginBottom: "26px" }}>
              {[
                "100% Authentic Promise",
                "Batch-Checked Sourcing",
                `Est. ${aboutUs.establishedYear || "2026"} · Dhaka`,
                "DBID / Trade License Verified",
              ].map((badge) => (
                <span
                  key={badge}
                  style={{
                    background: "#FFFFFF",
                    color: "#3D3035",
                    border: "1px solid #E8B8C5",
                    padding: "6px 13px",
                    borderRadius: "999px",
                    fontSize: "12.5px",
                    fontWeight: "700",
                  }}
                >
                  ✓ {badge}
                </span>
              ))}
            </div>

            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
              <Link
                href="/products"
                style={{
                  background: "#800F35",
                  color: "#FFFFFF",
                  padding: "13px 26px",
                  borderRadius: "999px",
                  fontSize: "15px",
                  fontWeight: "700",
                  textDecoration: "none",
                  boxShadow: "0 10px 24px rgba(128, 15, 53, 0.22)",
                }}
              >
                Shop Our Collection →
              </Link>
              <a
                href="#meet-our-team"
                style={{
                  background: "#FFFFFF",
                  color: "#800F35",
                  border: "1.5px solid #E8B8C5",
                  padding: "13px 24px",
                  borderRadius: "999px",
                  fontSize: "15px",
                  fontWeight: "700",
                  textDecoration: "none",
                }}
              >
                Meet The Founders
              </a>
            </div>
          </div>

          {/* Right Editorial Hero Image */}
          <div style={{ position: "relative" }}>
            <div
              style={{
                borderRadius: "28px",
                overflow: "hidden",
                border: "2px solid #E8B8C5",
                background: "#FCECEF",
                boxShadow: "0 24px 54px rgba(128, 15, 53, 0.14)",
                aspectRatio: "4 / 3",
              }}
            >
              <img
                src={heroImageUrl}
                alt="LIORA Beauty & Wear Authentic Skincare & Beauty Collection"
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            </div>

            {/* Subtle Editorial Floating Seal */}
            <div
              style={{
                marginTop: "-28px",
                marginLeft: "18px",
                marginRight: "18px",
                position: "relative",
                zIndex: 2,
                background: "rgba(255, 249, 250, 0.96)",
                backdropFilter: "blur(8px)",
                border: "1px solid #E8B8C5",
                borderRadius: "16px",
                padding: "14px 18px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
                boxShadow: "0 10px 28px rgba(61, 48, 53, 0.1)",
              }}
            >
              <div>
                <div style={{ fontSize: "11.5px", fontWeight: "800", color: "#800F35", textTransform: "uppercase", letterSpacing: "1px" }}>
                  Verified Authenticity Guarantee
                </div>
                <div style={{ fontSize: "14.5px", fontWeight: "700", color: "#3D3035", marginTop: "2px" }}>
                  {aboutUs.location}
                </div>
              </div>
              <span
                style={{
                  background: "#FCECEF",
                  color: "#800F35",
                  border: "1px solid #E8B8C5",
                  padding: "5px 12px",
                  borderRadius: "999px",
                  fontSize: "12px",
                  fontWeight: "800",
                }}
              >
                64 Districts COD
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 02 · MISSION & VISION */}
      <section style={{ maxWidth: "1160px", margin: "0 auto", padding: "54px 20px 24px" }}>
        <div style={{ textAlign: "center", maxWidth: "700px", margin: "0 auto 30px" }}>
          <span
            style={{
              display: "inline-block",
              background: "#FCECEF",
              color: "#800F35",
              border: "1px solid #E8B8C5",
              fontSize: "12px",
              fontWeight: "800",
              letterSpacing: "1.4px",
              padding: "5px 15px",
              borderRadius: "999px",
              textTransform: "uppercase",
              marginBottom: "12px",
            }}
          >
            02 · Mission &amp; Vision
          </span>
          <h2
            className="jt-luxury-serif"
            style={{ margin: 0, fontSize: "clamp(28px, 3.6vw, 36px)", fontWeight: "800", color: "#800F35", lineHeight: 1.25 }}
          >
            আমাদের লক্ষ্য ও স্বপ্ন
          </h2>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "22px",
          }}
        >
          <div
            style={{
              background: "#FFFFFF",
              border: "1.5px solid #E8B8C5",
              borderRadius: "22px",
              padding: "28px 30px",
              boxShadow: "0 10px 28px rgba(128, 15, 53, 0.05)",
            }}
          >
            <div style={{ fontSize: "12px", fontWeight: "800", color: "#800F35", letterSpacing: "1.2px", textTransform: "uppercase", marginBottom: "8px" }}>
              Our Mission · আমাদের লক্ষ্য
            </div>
            <h3 className="jt-luxury-serif" style={{ margin: "0 0 10px", fontSize: "20px", fontWeight: "800", color: "#3D3035" }}>
              Authenticity In Every Bottle
            </h3>
            <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.72 }}>
              {aboutUs.mission}
            </p>
          </div>

          <div
            style={{
              background: "linear-gradient(135deg, #FCECEF 0%, #FFFFFF 100%)",
              border: "1.5px solid #E8B8C5",
              borderRadius: "22px",
              padding: "28px 30px",
              boxShadow: "0 10px 28px rgba(128, 15, 53, 0.05)",
            }}
          >
            <div style={{ fontSize: "12px", fontWeight: "800", color: "#800F35", letterSpacing: "1.2px", textTransform: "uppercase", marginBottom: "8px" }}>
              Our Vision · আমাদের স্বপ্ন
            </div>
            <h3 className="jt-luxury-serif" style={{ margin: "0 0 10px", fontSize: "20px", fontWeight: "800", color: "#3D3035" }}>
              Trusted Beauty Destination
            </h3>
            <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.72 }}>
              {aboutUs.vision}
            </p>
          </div>
        </div>
      </section>

      {/* 03 · OUR PROMISE — TRUST & AUTHENTICITY */}
      <section style={{ maxWidth: "1160px", margin: "0 auto", padding: "40px 20px 44px" }}>
        <div
          style={{
            background: "#FFFFFF",
            border: "1.5px solid #E8B8C5",
            borderRadius: "28px",
            padding: "clamp(26px, 4vw, 44px)",
            boxShadow: "0 14px 36px rgba(128, 15, 53, 0.06)",
          }}
        >
          <div style={{ textAlign: "center", maxWidth: "700px", margin: "0 auto 30px" }}>
            <span
              style={{
                display: "inline-block",
                background: "#FCECEF",
                color: "#800F35",
                border: "1px solid #E8B8C5",
                fontSize: "12px",
                fontWeight: "800",
                letterSpacing: "1.4px",
                padding: "5px 15px",
                borderRadius: "999px",
                textTransform: "uppercase",
                marginBottom: "12px",
              }}
            >
              03 · Our Promise
            </span>
            <h2
              className="jt-luxury-serif"
              style={{ margin: "0 0 10px", fontSize: "clamp(28px, 3.6vw, 36px)", fontWeight: "800", color: "#800F35" }}
            >
              কেন LIORA-কে বিশ্বাস করবেন?
            </h2>
            <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.7 }}>
              আমরা কেবল সেই প্রতিশ্রুতিগুলোই দিই যা প্রতিদিন প্রতিটি অর্ডারে বাস্তবে পূরণ করি।
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(235px, 1fr))",
              gap: "18px",
            }}
          >
            {TRUST_PILLARS.map((item) => (
              <div
                key={item.step}
                style={{
                  background: "#FFF9FA",
                  border: "1px solid #E8B8C5",
                  borderRadius: "18px",
                  padding: "22px 20px",
                }}
              >
                <div
                  className="jt-luxury-serif"
                  style={{
                    fontSize: "24px",
                    fontWeight: "800",
                    color: "#800F35",
                    marginBottom: "10px",
                  }}
                >
                  {item.step}
                </div>
                <h3 style={{ margin: "0 0 4px", fontSize: "18px", fontWeight: "800", color: "#3D3035", lineHeight: 1.35 }}>
                  {item.title}
                </h3>
                <div style={{ fontSize: "13px", fontWeight: "700", color: "#800F35", marginBottom: "8px" }}>
                  {item.bnTitle}
                </div>
                <p style={{ margin: 0, fontSize: "15px", color: "#3D3035", lineHeight: 1.65 }}>
                  {item.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 04 · OUR PEOPLE — MEET THE TEAM */}
      <TeamSpotlightSection aboutUs={aboutUs} compact={false} />

      {/* 05 · OUR JOURNEY — MILESTONES */}
      {journey.length > 0 && (
        <section
          style={{
            background: "linear-gradient(180deg, #FCECEF 0%, #FFF9FA 100%)",
            borderTop: "1px solid #E8B8C5",
            borderBottom: "1px solid #E8B8C5",
            padding: "54px 20px",
          }}
        >
          <div style={{ maxWidth: "1160px", margin: "0 auto" }}>
            <div style={{ textAlign: "center", maxWidth: "700px", margin: "0 auto 34px" }}>
              <span
                style={{
                  display: "inline-block",
                  background: "#FFFFFF",
                  color: "#800F35",
                  border: "1px solid #E8B8C5",
                  fontSize: "12px",
                  fontWeight: "800",
                  letterSpacing: "1.4px",
                  padding: "5px 15px",
                  borderRadius: "999px",
                  textTransform: "uppercase",
                  marginBottom: "12px",
                }}
              >
                05 · Our Journey
              </span>
              <h2
                className="jt-luxury-serif"
                style={{ margin: "0 0 10px", fontSize: "clamp(28px, 3.6vw, 36px)", fontWeight: "800", color: "#800F35" }}
              >
                আমাদের পথচলা
              </h2>
              <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.7 }}>
                প্রতিষ্ঠা থেকে শুরু করে দেশব্যাপী বিশ্বস্ত বিউটি ডেলিভারি নেটওয়ার্ক গড়ে তোলার প্রতিটি ধাপ।
              </p>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                gap: "18px",
              }}
            >
              {journey.map((item, idx) => (
                <div
                  key={item.id || idx}
                  style={{
                    background: "#FFFFFF",
                    border: "1.5px solid #E8B8C5",
                    borderRadius: "20px",
                    padding: "24px 22px",
                    boxShadow: "0 8px 22px rgba(128, 15, 53, 0.05)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                    <span
                      className="jt-luxury-serif"
                      style={{ fontSize: "22px", fontWeight: "800", color: "#800F35" }}
                    >
                      {item.step || String(idx + 1).padStart(2, "0")}
                    </span>
                    <span
                      style={{
                        background: "#FCECEF",
                        color: "#800F35",
                        padding: "4px 10px",
                        borderRadius: "999px",
                        fontSize: "12px",
                        fontWeight: "700",
                      }}
                    >
                      {item.year}
                    </span>
                  </div>
                  <h3 style={{ margin: "0 0 8px", fontSize: "18px", fontWeight: "800", color: "#3D3035" }}>
                    {item.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: "15px", color: "#3D3035", lineHeight: 1.65 }}>
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 06 · CUSTOMER CONNECTION — VERIFIED REVIEWS & CTA */}
      <section style={{ padding: "48px 0 64px" }}>
        <div style={{ maxWidth: "1160px", margin: "0 auto 12px", padding: "0 20px", textAlign: "center" }}>
          <span
            style={{
              display: "inline-block",
              background: "#FCECEF",
              color: "#800F35",
              border: "1px solid #E8B8C5",
              fontSize: "12px",
              fontWeight: "800",
              letterSpacing: "1.4px",
              padding: "5px 15px",
              borderRadius: "999px",
              textTransform: "uppercase",
            }}
          >
            06 · Customer Connection
          </span>
        </div>

        <CustomerLove />

        {/* Shop Our Collection Editorial Banner */}
        <div style={{ maxWidth: "1160px", margin: "28px auto 0", padding: "0 20px" }}>
          <div
            style={{
              background: "linear-gradient(135deg, #800F35 0%, #5c0925 100%)",
              color: "#FFFFFF",
              borderRadius: "28px",
              padding: "clamp(28px, 4vw, 48px) clamp(22px, 4vw, 44px)",
              textAlign: "center",
              boxShadow: "0 20px 46px rgba(128, 15, 53, 0.25)",
            }}
          >
            <h2
              className="jt-luxury-serif"
              style={{ margin: "0 0 12px", fontSize: "clamp(26px, 3.6vw, 36px)", fontWeight: "800", color: "#FFFFFF" }}
            >
              আপনার সৌন্দর্যের যাত্রায় LIORA
            </h2>
            <p
              style={{
                margin: "0 auto 26px",
                maxWidth: "660px",
                fontSize: "15.5px",
                color: "#FCECEF",
                lineHeight: 1.72,
              }}
            >
              স্কিনকেয়ার, মেকআপ কিংবা ফ্যাশন—আসল পণ্যের নিশ্চয়তা নিয়ে আজই বেছে নিন আপনার পছন্দের কালেকশন।
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: "14px", flexWrap: "wrap" }}>
              <Link
                href="/products"
                style={{
                  background: "#FFFFFF",
                  color: "#800F35",
                  padding: "13px 28px",
                  borderRadius: "999px",
                  fontWeight: "800",
                  fontSize: "15px",
                  textDecoration: "none",
                }}
              >
                Shop Our Collection →
              </Link>
              <Link
                href="/contact"
                style={{
                  background: "transparent",
                  color: "#FFFFFF",
                  border: "1.5px solid #E8B8C5",
                  padding: "13px 26px",
                  borderRadius: "999px",
                  fontWeight: "700",
                  fontSize: "15px",
                  textDecoration: "none",
                }}
              >
                Contact Our Team
              </Link>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
