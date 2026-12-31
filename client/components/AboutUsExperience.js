"use client";

import React from "react";
import Link from "next/link";
import Header from "@/components/Header";
import LioraLogo from "@/components/LioraLogo";
import FounderPhotoFrame from "@/components/FounderPhotoFrame";
import TeamSpotlightSection from "@/components/TeamSpotlightSection";
import { normalizeAboutUs } from "@/lib/aboutDefaults";

function InlineEditBtn({ editable, onClick, label = "✏️ Edit" }) {
  if (!editable || typeof onClick !== "function") return null;
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: "#FFF0F5",
        color: "#7A0C2E",
        border: "1px solid #DFB4C3",
        padding: "7px 14px",
        borderRadius: "8px",
        fontSize: "12px",
        fontWeight: "700",
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        flexShrink: 0,
      }}
    >
      {label}
    </button>
  );
}

export default function AboutUsExperience({
  aboutUs: rawAboutUs,
  brandName = "LIORA Beauty & Wear",
  brandSubtitle = "Beauty. Style. You.",
  showChrome = true,
  editable = false,
  onEditSection = null,
  onSelectFounder = null,
  onUploadMainPhoto = null,
  onUploadFounderPhoto = null,
}) {
  const aboutUs = normalizeAboutUs(rawAboutUs);
  const journey = aboutUs.journey || [];
  const coreValues = aboutUs.coreValues || [];
  const commitments = aboutUs.commitments || [];

  return (
    <main
      className="jt-page"
      style={{
        background: "#FFFFFF",
        color: "#252525",
        minHeight: "100vh",
        fontFamily: "var(--font-jakarta), 'Inter', sans-serif",
        overflowX: "hidden",
      }}
    >
      {showChrome && <Header brandName={brandName} brandSubtitle={brandSubtitle} />}

      {/* 1. HERO SECTION — BRAND INTRODUCTION (No founder portraits) */}
      <section
        style={{
          background: "linear-gradient(135deg, #FFF0F5 0%, #FFFFFF 68%)",
          borderBottom: "1px solid #EFE0E5",
          padding: "clamp(40px, 6vw, 84px) 20px",
        }}
      >
        <div style={{ maxWidth: "1180px", margin: "0 auto" }}>
          <div className="about-two-col">
            {/* Left Typography */}
            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", flexWrap: "wrap", marginBottom: "18px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
                  <div
                    style={{
                      background: "#FFFFFF",
                      padding: "6px 12px",
                      borderRadius: "10px",
                      border: "1px solid #EFE0E5",
                    }}
                  >
                    <LioraLogo style={{ height: "40px" }} />
                  </div>
                  <span
                    style={{
                      fontSize: "11.5px",
                      fontWeight: "700",
                      letterSpacing: "2px",
                      textTransform: "uppercase",
                      color: "#7A0C2E",
                    }}
                  >
                    {aboutUs.heroTagline || "ABOUT LIORA"}
                  </span>
                </div>
                <InlineEditBtn editable={editable} onClick={() => onEditSection && onEditSection("hero")} />
              </div>

              <h1
                style={{
                  margin: "0 0 18px",
                  fontFamily: "var(--font-playfair), Georgia, serif",
                  fontSize: "clamp(32px, 4.6vw, 52px)",
                  fontWeight: "700",
                  lineHeight: 1.15,
                  color: "#252525",
                }}
              >
                {aboutUs.headline || "More Than Beauty. A Commitment to Trust."}
              </h1>

              <p
                style={{
                  margin: "0 0 28px",
                  fontSize: "16px",
                  lineHeight: 1.8,
                  color: "#555555",
                  maxWidth: "560px",
                }}
              >
                {aboutUs.heroSubtitle}
              </p>

              <a
                href="#our-story"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "13px 26px",
                  background: "#7A0C2E",
                  color: "#FFFFFF",
                  borderRadius: "8px",
                  fontSize: "14px",
                  fontWeight: "700",
                  textDecoration: "none",
                }}
              >
                {aboutUs.heroCtaLabel || "Discover Our Story"} ↓
              </a>
            </div>

            {/* Right: Premium Liora Product / Lifestyle Photograph */}
            <div>
              <FounderPhotoFrame
                src={aboutUs.heroImage}
                alt="LIORA Beauty & Wear Collection"
                ratio="4 / 3"
                slotLabel="Hero Product / Lifestyle Photo"
                isPortrait={false}
                editable={editable}
                onUploadClick={() => onUploadMainPhoto && onUploadMainPhoto("heroImage")}
                rounded="14px"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. WHO WE ARE — COMPANY INTRODUCTION */}
      <section style={{ padding: "clamp(48px, 6vw, 84px) 20px", borderBottom: "1px solid #F3E6EA" }}>
        <div style={{ maxWidth: "1180px", margin: "0 auto" }}>
          <div className="about-two-col">
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "11.5px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E" }}>
                  {aboutUs.whoWeAreLabel || "WHO WE ARE"}
                </span>
                <InlineEditBtn editable={editable} onClick={() => onEditSection && onEditSection("who_we_are")} />
              </div>

              <h2
                style={{
                  margin: "0 0 18px",
                  fontFamily: "var(--font-playfair), Georgia, serif",
                  fontSize: "clamp(26px, 3.6vw, 38px)",
                  fontWeight: "700",
                  color: "#252525",
                  lineHeight: 1.22,
                }}
              >
                {aboutUs.whoWeAreTitle}
              </h2>

              <p style={{ margin: "0 0 16px", fontSize: "16px", lineHeight: 1.85, color: "#3D3D3D" }}>
                {aboutUs.whoWeAreDescription}
              </p>

              <div
                style={{
                  background: "#FFF0F5",
                  borderLeft: "3px solid #7A0C2E",
                  borderRadius: "0 8px 8px 0",
                  padding: "14px 18px",
                  marginBottom: "16px",
                }}
              >
                <div style={{ fontSize: "11.5px", fontWeight: "700", color: "#7A0C2E", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "4px" }}>
                  What We Offer
                </div>
                <div style={{ fontSize: "14.5px", lineHeight: 1.7, color: "#252525" }}>
                  {aboutUs.whoWeAreCategories}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: "15.5px", lineHeight: 1.8, color: "#555555" }}>
                {aboutUs.whoWeArePhilosophy}
              </p>
            </div>

            <div>
              <FounderPhotoFrame
                src={aboutUs.whoWeAreImage}
                alt="LIORA Authentic Sourcing & Products"
                ratio="3 / 2"
                slotLabel="Who We Are · Business / Product Photo (3:2)"
                isPortrait={false}
                editable={editable}
                onUploadClick={() => onUploadMainPhoto && onUploadMainPhoto("whoWeAreImage")}
                rounded="12px"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. OUR STORY — FOUNDING JOURNEY */}
      <section
        id="our-story"
        style={{
          padding: "clamp(48px, 6vw, 84px) 20px",
          background: "#FFF0F5",
          borderBottom: "1px solid #EFE0E5",
        }}
      >
        <div style={{ maxWidth: "1180px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "12px", flexWrap: "wrap", marginBottom: "28px" }}>
            <div style={{ maxWidth: "720px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "8px" }}>
                {aboutUs.storyLabel || "OUR STORY"}
              </div>
              <h2
                style={{
                  margin: 0,
                  fontFamily: "var(--font-playfair), Georgia, serif",
                  fontSize: "clamp(26px, 3.6vw, 38px)",
                  fontWeight: "700",
                  color: "#252525",
                  lineHeight: 1.22,
                }}
              >
                {aboutUs.storyTitle}
              </h2>
            </div>
            <InlineEditBtn editable={editable} onClick={() => onEditSection && onEditSection("our_story")} />
          </div>

          <div className="about-two-col" style={{ marginBottom: "36px" }}>
            <div>
              <p style={{ margin: "0 0 18px", fontSize: "16px", lineHeight: 1.85, color: "#333333" }}>
                {aboutUs.story}
              </p>
              {(aboutUs.location || aboutUs.establishedYear) && (
                <div style={{ display: "flex", gap: "14px", flexWrap: "wrap", fontSize: "13px", color: "#7A0C2E", fontWeight: "700" }}>
                  {aboutUs.location && <span>📍 {aboutUs.location}</span>}
                  {aboutUs.establishedYear && <span>• Est. {aboutUs.establishedYear}</span>}
                </div>
              )}
            </div>

            <div>
              <FounderPhotoFrame
                src={aboutUs.storyImage}
                alt="LIORA Early Business & Operations"
                ratio="3 / 2"
                slotLabel="Our Story · Authentic Operations Photo (3:2)"
                isPortrait={false}
                editable={editable}
                onUploadClick={() => onUploadMainPhoto && onUploadMainPhoto("storyImage")}
                rounded="12px"
              />
            </div>
          </div>

          {/* Chronological Timeline Stages */}
          <div className="about-timeline-grid" style={{ marginBottom: aboutUs.groupPhoto || editable ? "36px" : 0 }}>
            {journey.map((j, idx) => (
              <div
                key={j.id || idx}
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE0E5",
                  borderRadius: "10px",
                  padding: "22px",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                  <span style={{ fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "20px", fontWeight: "700", color: "#7A0C2E" }}>
                    {j.step || String(idx + 1).padStart(2, "0")}
                  </span>
                  {j.year && (
                    <span style={{ fontSize: "11px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px" }}>
                      {j.year}
                    </span>
                  )}
                </div>
                <h3 style={{ margin: "0 0 8px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "18.5px", color: "#252525" }}>
                  {j.title}
                </h3>
                <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.7, color: "#555555" }}>
                  {j.description}
                </p>
              </div>
            ))}
          </div>

          {/* Optional Group Photo (16:9 / 8:5) */}
          {(aboutUs.groupPhoto || editable) && (
            <div style={{ background: "#FFFFFF", border: "1px solid #EFE0E5", borderRadius: "14px", padding: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", flexWrap: "wrap", gap: "8px" }}>
                <div style={{ fontSize: "12px", fontWeight: "700", color: "#7A0C2E", textTransform: "uppercase", letterSpacing: "1.2px" }}>
                  {aboutUs.groupPhotoCaption || "LIORA Beauty & Wear — Founding Team"}
                </div>
                {editable && (
                  <span style={{ fontSize: "11.5px", color: "#777777" }}>
                    4 জন ফাউন্ডারের গ্রুপ ছবি (16:9) এখান থেকে আপলোড করুন
                  </span>
                )}
              </div>
              <FounderPhotoFrame
                src={aboutUs.groupPhoto}
                alt="LIORA Four Founders Group Photo"
                ratio="16 / 9"
                slotLabel="Four Founders Group Photograph (16:9)"
                isPortrait={false}
                editable={editable}
                onUploadClick={() => onUploadMainPhoto && onUploadMainPhoto("groupPhoto")}
                rounded="10px"
              />
            </div>
          )}
        </div>
      </section>

      {/* 4. MEET OUR FOUNDERS — LEADERSHIP INTRODUCTION */}
      <TeamSpotlightSection
        aboutUs={aboutUs}
        compact={false}
        editable={editable}
        onEditSection={onEditSection}
        onSelectFounder={onSelectFounder}
        onUploadFounderPhoto={onUploadFounderPhoto}
      />

      {/* 5. MISSION, VISION & CORE VALUES */}
      <section style={{ padding: "clamp(48px, 6vw, 84px) 20px", background: "#FFFFFF", borderBottom: "1px solid #F3E6EA" }}>
        <div style={{ maxWidth: "1180px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "28px" }}>
            <div>
              <div style={{ fontSize: "11.5px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "8px" }}>
                PURPOSE & PRINCIPLES
              </div>
              <h2 style={{ margin: 0, fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(26px, 3.6vw, 38px)", color: "#252525" }}>
                Mission, Vision & Core Values
              </h2>
            </div>
            <InlineEditBtn editable={editable} onClick={() => onEditSection && onEditSection("mission_vision")} />
          </div>

          {/* Two separate Mission & Vision blocks */}
          <div className="about-two-col" style={{ marginBottom: "28px" }}>
            <div style={{ background: "#FFF0F5", border: "1px solid #EFE0E5", borderRadius: "12px", padding: "28px" }}>
              <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "1.8px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "10px" }}>
                OUR MISSION · আমাদের লক্ষ্য
              </div>
              <p style={{ margin: 0, fontSize: "16px", lineHeight: 1.8, color: "#252525" }}>
                {aboutUs.mission}
              </p>
            </div>

            <div style={{ background: "#FFF0F5", border: "1px solid #EFE0E5", borderRadius: "12px", padding: "28px" }}>
              <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "1.8px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "10px" }}>
                OUR VISION · আমাদের স্বপ্ন
              </div>
              <p style={{ margin: 0, fontSize: "16px", lineHeight: 1.8, color: "#252525" }}>
                {aboutUs.vision}
              </p>
            </div>
          </div>

          {/* Third block: 6 Core Values */}
          <div>
            <div style={{ fontSize: "12px", fontWeight: "700", letterSpacing: "1.6px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "14px" }}>
              CORE VALUES
            </div>
            <div className="about-three-col">
              {coreValues.map((cv, idx) => (
                <div
                  key={cv.id || idx}
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #EFE0E5",
                    borderRadius: "10px",
                    padding: "20px 22px",
                  }}
                >
                  <div style={{ fontSize: "11px", fontWeight: "700", color: "#7A0C2E", marginBottom: "6px" }}>
                    {String(idx + 1).padStart(2, "0")}
                  </div>
                  <h3 style={{ margin: "0 0 8px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "19px", color: "#252525" }}>
                    {cv.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.65, color: "#555555" }}>
                    {cv.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 6. OUR COMMITMENT */}
      <section style={{ padding: "clamp(48px, 6vw, 84px) 20px", background: "#FFF9FB", borderBottom: "1px solid #EFE0E5" }}>
        <div style={{ maxWidth: "1180px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "12px", marginBottom: "30px" }}>
            <div style={{ maxWidth: "700px" }}>
              <div style={{ fontSize: "11.5px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "8px" }}>
                {aboutUs.commitmentLabel || "OUR COMMITMENT"}
              </div>
              <h2 style={{ margin: "0 0 10px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(26px, 3.6vw, 38px)", color: "#252525" }}>
                {aboutUs.commitmentHeading}
              </h2>
              <p style={{ margin: 0, fontSize: "15.5px", lineHeight: 1.75, color: "#666666" }}>
                {aboutUs.commitmentIntro}
              </p>
            </div>
            <InlineEditBtn editable={editable} onClick={() => onEditSection && onEditSection("commitment")} />
          </div>

          <div className="about-three-col">
            {commitments.map((cm, idx) => (
              <div
                key={cm.id || idx}
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE0E5",
                  borderRadius: "10px",
                  padding: "22px",
                }}
              >
                <div style={{ width: "28px", height: "2px", background: "#7A0C2E", marginBottom: "14px" }} />
                <h3 style={{ margin: "0 0 8px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "18.5px", color: "#252525" }}>
                  {cm.title}
                </h3>
                <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.7, color: "#555555" }}>
                  {cm.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. CLOSING BRAND STATEMENT */}
      <section style={{ padding: "clamp(56px, 7vw, 96px) 20px", background: "#7A0C2E", color: "#FFFFFF" }}>
        <div style={{ maxWidth: "880px", margin: "0 auto", textAlign: "center" }}>
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", marginBottom: "16px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "11.5px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#FFD8E4" }}>
              LIORA BEAUTY & WEAR
            </span>
            {editable && (
              <button
                type="button"
                onClick={() => onEditSection && onEditSection("closing")}
                style={{
                  background: "#FFFFFF",
                  color: "#7A0C2E",
                  border: "none",
                  padding: "5px 12px",
                  borderRadius: "6px",
                  fontSize: "12px",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                ✏️ Edit Closing
              </button>
            )}
          </div>

          <h2
            style={{
              margin: "0 0 18px",
              fontFamily: "var(--font-playfair), Georgia, serif",
              fontSize: "clamp(28px, 4vw, 44px)",
              fontWeight: "700",
              lineHeight: 1.25,
              color: "#FFFFFF",
            }}
          >
            “{aboutUs.closingHeadline || "Beauty Deserves Authenticity. Trust Deserves Commitment."}”
          </h2>

          <p
            style={{
              margin: "0 auto 30px",
              maxWidth: "620px",
              fontSize: "16px",
              lineHeight: 1.75,
              color: "#FFE5EE",
            }}
          >
            {aboutUs.closingText}
          </p>

          <Link
            href="/products"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "14px 30px",
              background: "#FFFFFF",
              color: "#7A0C2E",
              borderRadius: "8px",
              fontSize: "14.5px",
              fontWeight: "700",
              textDecoration: "none",
            }}
          >
            {aboutUs.closingCtaLabel || "Explore Collection"} →
          </Link>
        </div>
      </section>

      <style jsx>{`
        .about-two-col {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: clamp(26px, 5vw, 56px);
          align-items: center;
        }
        .about-timeline-grid,
        .about-three-col {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 20px;
        }
        @media (max-width: 960px) {
          .about-two-col {
            grid-template-columns: 1fr;
          }
          .about-timeline-grid,
          .about-three-col {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 620px) {
          .about-timeline-grid,
          .about-three-col {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </main>
  );
}
