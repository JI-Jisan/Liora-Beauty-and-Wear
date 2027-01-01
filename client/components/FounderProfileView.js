"use client";

import React from "react";
import Link from "next/link";
import Header from "@/components/Header";
import FounderPhotoFrame from "@/components/FounderPhotoFrame";
import { normalizeAboutUs, createFounderSlug } from "@/lib/aboutDefaults";

function SectionEditButton({ editable, onClick, label = "✏️ Edit" }) {
  if (!editable || typeof onClick !== "function") return null;
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: "#FFF0F5",
        color: "#7A0C2E",
        border: "1px solid #DFB4C3",
        padding: "6px 13px",
        borderRadius: "7px",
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

export default function FounderProfileView({
  aboutUs: rawAboutUs,
  founderSlug,
  brandName = "LIORA Beauty & Wear",
  brandSubtitle = "Beauty. Style. You.",
  showChrome = true,
  editable = false,
  onEditFounderSection = null,
  onUploadFounderPhoto = null,
  onSelectFounder = null,
  onBackToAboutUs = null,
}) {
  const aboutUs = normalizeAboutUs(rawAboutUs);
  const members = aboutUs.teamMembers || [];
  const currentIndex = Math.max(
    0,
    members.findIndex(
      (m, i) =>
        (m.slug || createFounderSlug(m.name, i)) === founderSlug || m.id === founderSlug
    )
  );
  const founder = members[currentIndex] || members[0];
  const prevFounder = members[(currentIndex - 1 + members.length) % members.length];
  const nextFounder = members[(currentIndex + 1) % members.length];
  const otherFounders = members.filter((_, i) => i !== currentIndex);

  const edu = founder.educationDetails || {};
  const hasEduDetails = Boolean(
    edu.degree ||
      edu.institution ||
      edu.department ||
      edu.graduationYear ||
      edu.certifications ||
      edu.achievements
  );
  const hasAchievements =
    Array.isArray(founder.achievements) && founder.achievements.length > 0;

  const triggerEdit = (sectionKey) => {
    if (editable && typeof onEditFounderSection === "function") {
      onEditFounderSection(currentIndex, sectionKey);
    }
  };

  return (
    <div
      style={{
        background: "#FFFFFF",
        color: "#252525",
        fontFamily: "var(--font-jakarta), 'Inter', sans-serif",
        overflowX: "hidden",
      }}
    >
      {showChrome && <Header brandName={brandName} brandSubtitle={brandSubtitle} />}

      {/* Top Breadcrumb Bar */}
      <div
        style={{
          background: "#FFF0F5",
          borderBottom: "1px solid #EFE0E5",
          padding: "14px 20px",
        }}
      >
        <div
          style={{
            maxWidth: "1120px",
            margin: "0 auto",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
            fontSize: "13px",
          }}
        >
          {editable && typeof onBackToAboutUs === "function" ? (
            <button
              type="button"
              onClick={onBackToAboutUs}
              style={{
                background: "#FFFFFF",
                color: "#7A0C2E",
                border: "1px solid #DFB4C3",
                padding: "7px 14px",
                borderRadius: "7px",
                fontWeight: "700",
                cursor: "pointer",
              }}
            >
              ← Back to Main About Us Preview
            </button>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#777777" }}>
              <Link href="/" style={{ color: "#777777", textDecoration: "none" }}>
                Home
              </Link>
              <span>/</span>
              <Link href="/about-us" style={{ color: "#7A0C2E", fontWeight: "700", textDecoration: "none" }}>
                About Us
              </Link>
              <span>/</span>
              <span style={{ color: "#252525", fontWeight: "700" }}>{founder.name}</span>
            </div>
          )}

          <div style={{ fontSize: "12px", fontWeight: "700", color: "#7A0C2E", letterSpacing: "1px", textTransform: "uppercase" }}>
            Founder Profile · {founder.role}
          </div>
        </div>
      </div>

      {/* SECTION 01 — EXECUTIVE INTRODUCTION / FOUNDER IDENTITY */}
      <section style={{ padding: "clamp(40px, 5vw, 72px) 20px", borderBottom: "1px solid #F3E6EA" }}>
        <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
          <div className="founder-hero-grid">
            {/* Left: 4:5 Portrait Photo A */}
            <div style={{ maxWidth: "430px", width: "100%", margin: "0 auto" }}>
              <FounderPhotoFrame
                src={founder.avatar}
                alt={`${founder.name} — ${founder.role}${founder.isFounder ? ` & Owner of ${brandName}` : ` at ${brandName}`}`}
                ratio="4 / 5"
                name={founder.name}
                slotLabel="Photo A · Executive Portrait (4:5)"
                isPortrait={true}
                editable={editable}
                onUploadClick={() => onUploadFounderPhoto && onUploadFounderPhoto(currentIndex, "avatar")}
                rounded="12px"
              />
            </div>

            {/* Right: Identity & Short Bio */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", marginBottom: "12px" }}>
                <span
                  style={{
                    fontSize: "11.5px",
                    fontWeight: "700",
                    letterSpacing: "2px",
                    textTransform: "uppercase",
                    color: "#7A0C2E",
                  }}
                >
                  01 · EXECUTIVE INTRODUCTION · LIORA LEADERSHIP
                </span>
                <SectionEditButton editable={editable} onClick={() => triggerEdit("identity")} />
              </div>

              <h1
                style={{
                  margin: "0 0 8px",
                  fontFamily: "var(--font-playfair), Georgia, serif",
                  fontSize: "clamp(32px, 4.5vw, 48px)",
                  fontWeight: "700",
                  color: "#252525",
                  lineHeight: 1.15,
                }}
              >
                {founder.name}
              </h1>

              <div
                style={{
                  fontSize: "17px",
                  fontWeight: "700",
                  color: "#7A0C2E",
                  marginBottom: "6px",
                }}
              >
                {founder.role} · LIORA Beauty & Wear
              </div>

              {founder.educationShort && (
                <div
                  style={{
                    fontSize: "14.5px",
                    fontWeight: "600",
                    color: "#777777",
                    paddingBottom: "20px",
                    marginBottom: "20px",
                    borderBottom: "1px solid #EFE0E5",
                  }}
                >
                  {founder.educationShort}
                </div>
              )}

              <p
                style={{
                  margin: "0 0 22px",
                  fontSize: "16px",
                  lineHeight: 1.8,
                  color: "#252525",
                }}
              >
                {founder.tagline}
              </p>

              {/* Verified Contact / Profile Links */}
              {(founder.linkedinUrl || founder.facebookUrl || founder.instagramUrl || founder.email) && (
                <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                  {founder.linkedinUrl && (
                    <a
                      href={founder.linkedinUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        padding: "8px 16px",
                        borderRadius: "6px",
                        border: "1px solid #D9C4CB",
                        color: "#252525",
                        fontSize: "12.5px",
                        fontWeight: "700",
                        textDecoration: "none",
                      }}
                    >
                      LinkedIn ↗
                    </a>
                  )}
                  {founder.facebookUrl && (
                    <a
                      href={founder.facebookUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        padding: "8px 16px",
                        borderRadius: "6px",
                        border: "1px solid #D9C4CB",
                        color: "#252525",
                        fontSize: "12.5px",
                        fontWeight: "700",
                        textDecoration: "none",
                      }}
                    >
                      Facebook ↗
                    </a>
                  )}
                  {founder.instagramUrl && (
                    <a
                      href={founder.instagramUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        padding: "8px 16px",
                        borderRadius: "6px",
                        border: "1px solid #D9C4CB",
                        color: "#252525",
                        fontSize: "12.5px",
                        fontWeight: "700",
                        textDecoration: "none",
                      }}
                    >
                      Instagram ↗
                    </a>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 02 — ACADEMIC FOUNDATION + COMPACT POLAROID UNIVERSITY PHOTO */}
      {(hasEduDetails || founder.educationShort || editable) && (
        <section style={{ padding: "clamp(42px, 5vw, 68px) 20px", background: "linear-gradient(180deg, #FFF5F8 0%, #FFF0F5 100%)", borderBottom: "1px solid #EFE0E5" }}>
          <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "22px", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "6px" }}>
                  02 · ACADEMIC CHAPTER · পড়াশোনা ও ভিত্তি
                </div>
                <h2 style={{ margin: 0, fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(24px, 3vw, 34px)", color: "#252525" }}>
                  Educational Background
                </h2>
              </div>
              <SectionEditButton editable={editable} onClick={() => triggerEdit("education")} />
            </div>

            <div className={founder.graduationPhoto || editable ? "founder-edu-with-photo" : ""}>
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EAD3DC",
                  borderRadius: "14px",
                  padding: "clamp(20px, 3vw, 28px)",
                  boxShadow: "0 10px 28px rgba(122, 12, 46, 0.04)",
                }}
              >
                <div style={{ fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "15px", fontStyle: "italic", color: "#7A0C2E", marginBottom: "14px" }}>
                  “যেখান থেকে জ্ঞান, শৃঙ্খলা আর বড় কিছু গড়ার ভাবনাটা তৈরি হয়েছিল…”
                </div>
                <div className="founder-edu-grid">
                  {(edu.degree || founder.educationShort || editable) && (
                    <div style={{ background: "#FFF9FB", border: "1px solid #EFE0E5", borderRadius: "10px", padding: "15px 18px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "5px" }}>
                        Degree
                      </div>
                      <div style={{ fontSize: "15.5px", fontWeight: "700", color: "#252525" }}>
                        {edu.degree || founder.educationShort || "To be confirmed"}
                      </div>
                    </div>
                  )}

                  {(edu.department || editable) && (
                    <div style={{ background: "#FFF9FB", border: "1px solid #EFE0E5", borderRadius: "10px", padding: "15px 18px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "5px" }}>
                        Department / Subject
                      </div>
                      <div style={{ fontSize: "15.5px", fontWeight: "700", color: "#252525" }}>
                        {edu.department || "To be updated"}
                      </div>
                    </div>
                  )}

                  {(edu.institution || editable) && (
                    <div style={{ background: "#FFF9FB", border: "1px solid #EFE0E5", borderRadius: "10px", padding: "15px 18px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "5px" }}>
                        University / Institution
                      </div>
                      <div style={{ fontSize: "15.5px", fontWeight: "700", color: "#252525" }}>
                        {edu.institution || "To be confirmed"}
                      </div>
                    </div>
                  )}

                  {(edu.graduationYear || editable) && (
                    <div style={{ background: "#FFF9FB", border: "1px solid #EFE0E5", borderRadius: "10px", padding: "15px 18px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "5px" }}>
                        Graduation Year
                      </div>
                      <div style={{ fontSize: "15.5px", fontWeight: "700", color: "#252525" }}>
                        {edu.graduationYear || "To be confirmed"}
                      </div>
                    </div>
                  )}

                  {(edu.certifications || editable) && (
                    <div style={{ background: "#FFF9FB", border: "1px solid #EFE0E5", borderRadius: "10px", padding: "15px 18px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "5px" }}>
                        Relevant Certifications
                      </div>
                      <div style={{ fontSize: "14.5px", color: "#252525", lineHeight: 1.6 }}>
                        {edu.certifications || "Optional — এডিট বাটনে ক্লিক করে যোগ করুন"}
                      </div>
                    </div>
                  )}

                  {(edu.achievements || editable) && (
                    <div style={{ background: "#FFF9FB", border: "1px solid #EFE0E5", borderRadius: "10px", padding: "15px 18px" }}>
                      <div style={{ fontSize: "10.5px", fontWeight: "700", color: "#777777", textTransform: "uppercase", letterSpacing: "1px", marginBottom: "5px" }}>
                        Academic Highlights
                      </div>
                      <div style={{ fontSize: "14.5px", color: "#252525", lineHeight: 1.6 }}>
                        {edu.achievements || "Optional — এডিট বাটনে ক্লিক করে যোগ করুন"}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {(founder.graduationPhoto || editable) && (
                <div
                  style={{
                    maxWidth: "245px",
                    width: "100%",
                    margin: "0 auto",
                    background: "#FFFFFF",
                    padding: "10px 10px 14px",
                    borderRadius: "12px",
                    border: "1px solid #EBD4DC",
                    boxShadow: "0 14px 32px rgba(122, 12, 46, 0.08)",
                  }}
                >
                  <FounderPhotoFrame
                    src={founder.graduationPhoto}
                    alt={`${founder.name} — University / Academic`}
                    ratio="4 / 3"
                    name={founder.name}
                    slotLabel="University Memory (ছোট ছবি)"
                    isPortrait={true}
                    editable={editable}
                    onUploadClick={() => onUploadFounderPhoto && onUploadFounderPhoto(currentIndex, "graduationPhoto")}
                    rounded="8px"
                  />
                  <div
                    style={{
                      fontFamily: "var(--font-playfair), Georgia, serif",
                      fontSize: "12.5px",
                      fontStyle: "italic",
                      color: "#7A0C2E",
                      textAlign: "center",
                      marginTop: "10px",
                      lineHeight: 1.4,
                    }}
                  >
                    {edu.institution || "🎓 বিশ্ববিদ্যালয় জীবনের স্মৃতি"}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* SECTION 03 — PROFESSIONAL BACKGROUND & EXPERTISE */}
      <section style={{ padding: "clamp(44px, 5vw, 72px) 20px", borderBottom: "1px solid #F3E6EA" }}>
        <div style={{ maxWidth: "960px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E" }}>
              03 · PROFESSIONAL BACKGROUND & EXPERTISE
            </span>
            <SectionEditButton editable={editable} onClick={() => triggerEdit("experience")} />
          </div>
          <h2 style={{ margin: "0 0 18px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(24px, 3vw, 34px)", color: "#252525" }}>
            Experience & Core Capabilities
          </h2>
          <p style={{ margin: "0 0 22px", fontSize: "15.5px", lineHeight: 1.85, color: "#444444" }}>
            {founder.experienceSummary || "পেশাগত অভিজ্ঞতা ও দক্ষতার বিবরণ অ্যাডমিন প্যানেল থেকে আপডেট করা যাবে।"}
          </p>

          {(founder.expertise || []).length > 0 && (
            <div>
              <div style={{ fontSize: "12px", fontWeight: "700", color: "#7A0C2E", textTransform: "uppercase", letterSpacing: "1.2px", marginBottom: "12px" }}>
                Confirmed Areas of Focus
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
                {founder.expertise.map((skill, sIdx) => (
                  <span
                    key={sIdx}
                    style={{
                      padding: "8px 14px",
                      background: "#FFF0F5",
                      border: "1px solid #EBD4DC",
                      borderRadius: "6px",
                      fontSize: "13.5px",
                      fontWeight: "600",
                      color: "#252525",
                    }}
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* SECTION 04 — THE BEGINNING: WHY LIORA? */}
      <section style={{ padding: "clamp(44px, 5vw, 72px) 20px", background: "#FFF9FB", borderBottom: "1px solid #EFE0E5" }}>
        <div style={{ maxWidth: "920px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E" }}>
              04 · THE BEGINNING
            </span>
            <SectionEditButton editable={editable} onClick={() => triggerEdit("why_liora")} />
          </div>
          <h2 style={{ margin: "0 0 20px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(26px, 3.4vw, 36px)", color: "#252525" }}>
            {founder.whyLioraTitle || "Where the Vision Began"}
          </h2>

          {founder.pullQuote && (
            <blockquote
              style={{
                margin: "0 0 24px",
                padding: "20px 24px",
                background: "#FFFFFF",
                borderLeft: "4px solid #7A0C2E",
                borderTop: "1px solid #EFE0E5",
                borderRight: "1px solid #EFE0E5",
                borderBottom: "1px solid #EFE0E5",
                borderRadius: "0 10px 10px 0",
                fontFamily: "var(--font-playfair), Georgia, serif",
                fontSize: "clamp(18px, 2.2vw, 22px)",
                fontStyle: "italic",
                lineHeight: 1.55,
                color: "#7A0C2E",
              }}
            >
              “{founder.pullQuote}”
            </blockquote>
          )}

          <p style={{ margin: 0, fontSize: "16px", lineHeight: 1.85, color: "#333333" }}>
            {founder.whyLiora}
          </p>
        </div>
      </section>

      {/* SECTION 05 — ENTREPRENEURIAL JOURNEY & CHALLENGES (NOVEL STORY + WIDE DOCUMENTARY PHOTO) */}
      <section style={{ padding: "clamp(48px, 5vw, 76px) 20px", borderBottom: "1px solid #F3E6EA", background: "#FFFFFF" }}>
        <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "22px", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "6px" }}>
                05 · CHAPTER II · সংগ্রাম ও পথচলার গল্প
              </div>
              <h2 style={{ margin: 0, fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(26px, 3.2vw, 36px)", color: "#252525" }}>
                Building From the Ground Up
              </h2>
            </div>
            <SectionEditButton editable={editable} onClick={() => triggerEdit("journey")} />
          </div>

          <div className={founder.journeyPhoto || editable ? "founder-two-col" : ""} style={{ marginBottom: "30px" }}>
            <div
              style={{
                background: "linear-gradient(135deg, #FFF9FB 0%, #FFFFFF 100%)",
                borderLeft: "4px solid #7A0C2E",
                borderTop: "1px solid #F2DCE4",
                borderRight: "1px solid #F2DCE4",
                borderBottom: "1px solid #F2DCE4",
                borderRadius: "0 14px 14px 0",
                padding: "clamp(20px, 3vw, 28px)",
                boxShadow: "0 8px 24px rgba(122, 12, 46, 0.04)",
              }}
            >
              <div style={{ fontSize: "11.5px", fontWeight: "700", letterSpacing: "1.4px", textTransform: "uppercase", color: "#9D174D", marginBottom: "10px" }}>
                মাঠপর্যায়ের অভিজ্ঞতা
              </div>
              <p style={{ margin: 0, fontSize: "16px", lineHeight: 1.9, color: "#2E2E2E" }}>
                {founder.personalStory}
              </p>
            </div>

            {(founder.journeyPhoto || editable) && (
              <div
                style={{
                  background: "#FFFFFF",
                  padding: "10px 10px 14px",
                  borderRadius: "14px",
                  border: "1px solid #EBD4DC",
                  boxShadow: "0 14px 34px rgba(122, 12, 46, 0.08)",
                }}
              >
                <FounderPhotoFrame
                  src={founder.journeyPhoto}
                  alt={`${founder.name} — Field & Journey`}
                  ratio="16 / 10"
                  name={founder.name}
                  slotLabel="শুরুর সংগ্রাম ও মাঠের ছবি (16:10)"
                  isPortrait={false}
                  editable={editable}
                  onUploadClick={() => onUploadFounderPhoto && onUploadFounderPhoto(currentIndex, "journeyPhoto")}
                  rounded="10px"
                />
                <div
                  style={{
                    fontFamily: "var(--font-playfair), Georgia, serif",
                    fontSize: "12.5px",
                    fontStyle: "italic",
                    color: "#7A0C2E",
                    textAlign: "center",
                    marginTop: "9px",
                  }}
                >
                  মাঠপর্যায়ে পরিশ্রম ও শুরুর দিনগুলো · {founder.name}
                </div>
              </div>
            )}
          </div>

          {(founder.journeySteps || []).length > 0 && (
            <div className="founder-steps-grid">
              {founder.journeySteps.map((st, sIdx) => (
                <div
                  key={st.id || sIdx}
                  style={{
                    background: "linear-gradient(180deg, #FFF5F8 0%, #FFFFFF 100%)",
                    border: "1px solid #EBD4DC",
                    borderRadius: "14px",
                    padding: "22px",
                    boxShadow: "0 6px 18px rgba(122, 12, 46, 0.04)",
                  }}
                >
                  <div style={{ fontSize: "11.5px", fontWeight: "800", letterSpacing: "1.4px", color: "#7A0C2E", marginBottom: "8px" }}>
                    অধ্যায় {String(sIdx + 1).padStart(2, "0")}
                  </div>
                  <h3 style={{ margin: "0 0 8px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "19.5px", color: "#252525" }}>
                    {st.title}
                  </h3>
                  <p style={{ margin: 0, fontSize: "14.5px", lineHeight: 1.75, color: "#555555" }}>
                    {st.description}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 06 — ROLE & RESPONSIBILITIES AT LIORA (ALTERNATING: LARGE WORKING PHOTO LEFT + WORK STORY RIGHT) */}
      <section style={{ padding: "clamp(48px, 5vw, 76px) 20px", background: "#FFF0F5", borderBottom: "1px solid #EFE0E5" }}>
        <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "24px", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "6px" }}>
                06 · CHAPTER III · কাজের গল্প ও দায়িত্ব
              </div>
              <h2 style={{ margin: 0, fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(26px, 3.2vw, 36px)", color: "#252525" }}>
                {founder.role}
              </h2>
            </div>
            <SectionEditButton editable={editable} onClick={() => triggerEdit("responsibilities")} />
          </div>

          <div className={founder.workingPhoto || editable ? "founder-role-split" : ""}>
            {/* Working Portrait on LEFT where work & daily responsibilities come alive */}
            {(founder.workingPhoto || editable) && (
              <div
                style={{
                  background: "#FFFFFF",
                  padding: "12px 12px 16px",
                  borderRadius: "16px",
                  border: "1px solid #EBD4DC",
                  boxShadow: "0 16px 38px rgba(122, 12, 46, 0.09)",
                }}
              >
                <FounderPhotoFrame
                  src={founder.workingPhoto}
                  alt={`${founder.name} — Working at LIORA`}
                  ratio="3 / 2"
                  name={founder.name}
                  slotLabel="Working Photo (কাজের মুহূর্ত · বড় 3:2)"
                  isPortrait={false}
                  editable={editable}
                  onUploadClick={() => onUploadFounderPhoto && onUploadFounderPhoto(currentIndex, "workingPhoto")}
                  rounded="10px"
                />
                <div
                  style={{
                    fontFamily: "var(--font-playfair), Georgia, serif",
                    fontSize: "13px",
                    fontStyle: "italic",
                    color: "#7A0C2E",
                    textAlign: "center",
                    marginTop: "10px",
                  }}
                >
                  কাজের সময় · {founder.role} at LIORA Beauty & Wear
                </div>
              </div>
            )}

            <div>
              {(founder.responsibilities || []).length > 0 ? (
                <div className={founder.workingPhoto || editable ? "founder-resp-single" : "founder-resp-grid"}>
                  {founder.responsibilities.map((item, rIdx) => (
                    <div
                      key={rIdx}
                      style={{
                        background: "#FFFFFF",
                        border: "1px solid #EFE0E5",
                        borderLeft: "3px solid #7A0C2E",
                        borderRadius: "10px",
                        padding: "16px 18px",
                        display: "flex",
                        alignItems: "flex-start",
                        gap: "12px",
                        boxShadow: "0 4px 14px rgba(122, 12, 46, 0.03)",
                      }}
                    >
                      <span style={{ fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "17px", fontWeight: "700", color: "#7A0C2E", minWidth: "26px" }}>
                        {String(rIdx + 1).padStart(2, "0")}
                      </span>
                      <div style={{ fontSize: "15px", fontWeight: "600", color: "#252525", lineHeight: 1.55 }}>
                        {item}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ background: "#FFFFFF", border: "1px dashed #DFB4C3", borderRadius: "10px", padding: "22px", fontSize: "14.5px", color: "#777777" }}>
                  দায়িত্বসমূহ এখনো নিশ্চিত করা হয়নি। এডিট বাটনে ক্লিক করে যুক্ত করা যাবে।
                </div>
              )}

              {editable && founder.responsibilitiesNote && (
                <p style={{ margin: "14px 0 0", fontSize: "13px", color: "#777777", fontStyle: "italic" }}>
                  {founder.responsibilitiesNote}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 07 — ACHIEVEMENTS & MILESTONES (Omitted on public view if empty) */}
      {(hasAchievements || editable) && (
        <section style={{ padding: "clamp(44px, 5vw, 72px) 20px", borderBottom: "1px solid #F3E6EA" }}>
          <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "22px", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "6px" }}>
                  07 · VERIFIED MILESTONES
                </div>
                <h2 style={{ margin: 0, fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(24px, 3vw, 32px)", color: "#252525" }}>
                  Achievements & Milestones
                </h2>
              </div>
              <SectionEditButton editable={editable} onClick={() => triggerEdit("achievements")} label="✏️ Add / Edit Achievements" />
            </div>

            {hasAchievements ? (
              <div className="founder-steps-grid">
                {founder.achievements.map((ach, aIdx) => (
                  <div
                    key={ach.id || aIdx}
                    style={{
                      background: "#FFFFFF",
                      border: "1px solid #EFE0E5",
                      borderRadius: "10px",
                      padding: "20px",
                    }}
                  >
                    {ach.date && (
                      <div style={{ fontSize: "11.5px", fontWeight: "700", color: "#7A0C2E", marginBottom: "6px" }}>
                        {ach.date}
                      </div>
                    )}
                    <h3 style={{ margin: "0 0 8px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "18.5px", color: "#252525" }}>
                      {ach.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: "14px", lineHeight: 1.65, color: "#555555" }}>
                      {ach.description}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ background: "#FFF9FB", border: "1px dashed #DFB4C3", borderRadius: "10px", padding: "20px", fontSize: "13.5px", color: "#777777" }}>
                এখনো কোনো নিশ্চিত অর্জন যুক্ত করা হয়নি—তাই পাবলিক পেজে এই সেকশনটি লুকানো থাকবে। যুক্ত করতে চাইলে উপরে “Add / Edit Achievements” চাপুন।
              </div>
            )}
          </div>
        </section>
      )}

      {/* SECTION 08 — DREAM, VISION & LEADERSHIP PHILOSOPHY (EMOTIONAL VISION + EDITORIAL PORTRAIT) */}
      <section style={{ padding: "clamp(48px, 5vw, 78px) 20px", borderBottom: "1px solid #F3E6EA", background: "linear-gradient(180deg, #FFFFFF 0%, #FFF9FB 100%)" }}>
        <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
          <div className={founder.editorialPhoto || editable ? "founder-two-col" : ""}>
            <div style={{ maxWidth: founder.editorialPhoto || editable ? "100%" : "880px", margin: "0 auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", marginBottom: "12px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E" }}>
                  08 · CHAPTER IV · স্বপ্ন, লক্ষ্য ও ভবিষ্যৎ দর্শন
                </span>
                <SectionEditButton editable={editable} onClick={() => triggerEdit("vision")} />
              </div>
              <h2 style={{ margin: "0 0 18px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(26px, 3.2vw, 38px)", color: "#252525" }}>
                Looking Ahead — আমাদের স্বপ্ন ও লক্ষ্য
              </h2>
              <div
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE0E5",
                  borderRadius: "14px",
                  padding: "22px 24px",
                  marginBottom: "20px",
                  boxShadow: "0 8px 24px rgba(122, 12, 46, 0.04)",
                }}
              >
                <p style={{ margin: 0, fontSize: "16.5px", lineHeight: 1.9, color: "#333333" }}>
                  {founder.vision}
                </p>
              </div>
              {founder.visionQuote && (
                <div
                  style={{
                    padding: "20px 24px",
                    background: "#FFF0F5",
                    borderLeft: "4px solid #7A0C2E",
                    borderRadius: "0 12px 12px 0",
                    fontFamily: "var(--font-playfair), Georgia, serif",
                    fontSize: "18.5px",
                    fontStyle: "italic",
                    color: "#7A0C2E",
                    lineHeight: 1.6,
                  }}
                >
                  “{founder.visionQuote}”
                </div>
              )}
            </div>

            {(founder.editorialPhoto || editable) && (
              <div
                style={{
                  maxWidth: "310px",
                  width: "100%",
                  margin: "0 auto",
                  background: "#FFFFFF",
                  padding: "10px 10px 14px",
                  borderRadius: "14px",
                  border: "1px solid #EBD4DC",
                  boxShadow: "0 14px 34px rgba(122, 12, 46, 0.09)",
                }}
              >
                <FounderPhotoFrame
                  src={founder.editorialPhoto}
                  alt={`${founder.name} — Editorial Portrait`}
                  ratio="4 / 5"
                  name={founder.name}
                  slotLabel="স্বপ্ন ও ভিশন পোর্ট্রেট (4:5)"
                  isPortrait={true}
                  editable={editable}
                  onUploadClick={() => onUploadFounderPhoto && onUploadFounderPhoto(currentIndex, "editorialPhoto")}
                  rounded="10px"
                />
                <div
                  style={{
                    fontFamily: "var(--font-playfair), Georgia, serif",
                    fontSize: "12.5px",
                    fontStyle: "italic",
                    color: "#7A0C2E",
                    textAlign: "center",
                    marginTop: "9px",
                  }}
                >
                  স্বপ্ন ও অঙ্গীকার · {founder.name}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 09 — PERSONAL MESSAGE TO CUSTOMERS */}
      <section style={{ padding: "clamp(48px, 5vw, 76px) 20px", background: "#7A0C2E", color: "#FFFFFF" }}>
        <div style={{ maxWidth: "880px", margin: "0 auto", textAlign: "center" }}>
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "12px", marginBottom: "14px", flexWrap: "wrap" }}>
            <span style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#FFD8E4" }}>
              09 · A MESSAGE FROM {founder.name.toUpperCase()}
            </span>
            {editable && (
              <button
                type="button"
                onClick={() => triggerEdit("message")}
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
                ✏️ Edit Message
              </button>
            )}
          </div>

          <blockquote
            style={{
              margin: "0 0 26px",
              fontFamily: "var(--font-playfair), Georgia, serif",
              fontSize: "clamp(21px, 2.8vw, 28px)",
              lineHeight: 1.55,
              fontWeight: "500",
              color: "#FFFFFF",
            }}
          >
            “{founder.customerMessage}”
          </blockquote>

          <div style={{ fontSize: "16px", fontWeight: "700", color: "#FFFFFF" }}>
            {founder.name}
          </div>
          <div style={{ fontSize: "13px", color: "#FFD8E4", marginTop: "4px" }}>
            {founder.role} · LIORA Beauty & Wear
          </div>
        </div>
      </section>

      {/* SECTION 10 — MEET THE OTHER FOUNDERS */}
      <section style={{ padding: "clamp(48px, 6vw, 76px) 20px", background: "#FFF0F5" }}>
        <div style={{ maxWidth: "1120px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: "16px", marginBottom: "30px" }}>
            <div>
              <div style={{ fontSize: "11px", fontWeight: "700", letterSpacing: "2px", textTransform: "uppercase", color: "#7A0C2E", marginBottom: "6px" }}>
                10 · LEADERSHIP TEAM
              </div>
              <h2 style={{ margin: 0, fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "clamp(24px, 3vw, 34px)", color: "#252525" }}>
                Meet the Other Founders
              </h2>
            </div>

            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              {editable && onSelectFounder ? (
                <>
                  <button
                    type="button"
                    onClick={() => onSelectFounder((currentIndex - 1 + members.length) % members.length)}
                    style={{ background: "#FFFFFF", color: "#252525", border: "1px solid #DFB4C3", padding: "8px 14px", borderRadius: "7px", fontSize: "12.5px", fontWeight: "700", cursor: "pointer" }}
                  >
                    ← {prevFounder.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectFounder((currentIndex + 1) % members.length)}
                    style={{ background: "#7A0C2E", color: "#FFFFFF", border: "none", padding: "8px 14px", borderRadius: "7px", fontSize: "12.5px", fontWeight: "700", cursor: "pointer" }}
                  >
                    {nextFounder.name} →
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href={`/about-us/${prevFounder.slug || createFounderSlug(prevFounder.name)}`}
                    style={{ background: "#FFFFFF", color: "#252525", border: "1px solid #DFB4C3", padding: "8px 14px", borderRadius: "7px", fontSize: "12.5px", fontWeight: "700", textDecoration: "none" }}
                  >
                    ← {prevFounder.name}
                  </Link>
                  <Link
                    href={`/about-us/${nextFounder.slug || createFounderSlug(nextFounder.name)}`}
                    style={{ background: "#7A0C2E", color: "#FFFFFF", border: "none", padding: "8px 14px", borderRadius: "7px", fontSize: "12.5px", fontWeight: "700", textDecoration: "none" }}
                  >
                    {nextFounder.name} →
                  </Link>
                </>
              )}
            </div>
          </div>

          <div className="other-founders-grid">
            {otherFounders.map((om) => {
              const origIdx = members.findIndex((x) => x === om);
              const href = `/about-us/${om.slug || createFounderSlug(om.name, origIdx)}`;
              return (
                <div
                  key={om.id || href}
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #EFE0E5",
                    borderRadius: "12px",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                  }}
                >
                  <div>
                    <div style={{ padding: "12px 12px 0" }}>
                      <FounderPhotoFrame
                        src={om.avatar}
                        alt={om.name}
                        ratio="4 / 5"
                        name={om.name}
                        slotLabel="Executive Portrait"
                        isPortrait={true}
                        rounded="8px"
                      />
                    </div>
                    <div style={{ padding: "16px 18px 12px" }}>
                      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-playfair), Georgia, serif", fontSize: "19px", color: "#252525" }}>
                        {om.name}
                      </h3>
                      <div style={{ fontSize: "12.5px", fontWeight: "700", color: "#7A0C2E" }}>
                        {om.role}
                      </div>
                    </div>
                  </div>
                  <div style={{ padding: "0 18px 18px" }}>
                    {editable && onSelectFounder ? (
                      <button
                        type="button"
                        onClick={() => onSelectFounder(origIdx)}
                        style={{ background: "none", border: "none", padding: 0, color: "#7A0C2E", fontWeight: "700", fontSize: "13px", cursor: "pointer" }}
                      >
                        View / Edit Profile →
                      </button>
                    ) : (
                      <Link href={href} style={{ color: "#7A0C2E", fontWeight: "700", fontSize: "13px", textDecoration: "none" }}>
                        View Profile →
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ textAlign: "center", marginTop: "32px" }}>
            {editable && onBackToAboutUs ? (
              <button
                type="button"
                onClick={onBackToAboutUs}
                style={{ background: "#FFFFFF", color: "#7A0C2E", border: "1px solid #7A0C2E", padding: "10px 22px", borderRadius: "8px", fontSize: "13.5px", fontWeight: "700", cursor: "pointer" }}
              >
                ← Back to About Us Overview
              </button>
            ) : (
              <Link
                href="/about-us"
                style={{ display: "inline-block", background: "#FFFFFF", color: "#7A0C2E", border: "1px solid #7A0C2E", padding: "10px 22px", borderRadius: "8px", fontSize: "13.5px", fontWeight: "700", textDecoration: "none" }}
              >
                ← Back to About Us
              </Link>
            )}
          </div>
        </div>
      </section>

      <style jsx>{`
        .founder-hero-grid {
          display: grid;
          grid-template-columns: minmax(280px, 400px) 1fr;
          gap: clamp(28px, 5vw, 56px);
          align-items: center;
        }
        .founder-two-col {
          display: grid;
          grid-template-columns: 1.15fr 0.85fr;
          gap: clamp(28px, 5vw, 52px);
          align-items: center;
        }
        .founder-edu-with-photo {
          display: grid;
          grid-template-columns: 1fr 270px;
          gap: 24px;
          align-items: center;
        }
        .founder-role-split {
          display: grid;
          grid-template-columns: 1.05fr 0.95fr;
          gap: clamp(26px, 4vw, 48px);
          align-items: center;
        }
        .founder-resp-single {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .founder-edu-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
          gap: 16px;
        }
        .founder-steps-grid,
        .other-founders-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 20px;
        }
        .founder-resp-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        @media (max-width: 900px) {
          .founder-hero-grid,
          .founder-two-col,
          .founder-edu-with-photo,
          .founder-role-split {
            grid-template-columns: 1fr;
          }
          .founder-steps-grid,
          .other-founders-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 620px) {
          .founder-steps-grid,
          .other-founders-grid,
          .founder-resp-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
}
