"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { API_BASE_URL, getImageUrl } from "@/lib/api";
import { DEFAULT_ABOUT_US, normalizeAboutUs } from "@/lib/aboutDefaults";

export default function TeamSpotlightSection({ aboutUs: initialAboutUs = null, compact = false }) {
  const [aboutUs, setAboutUs] = useState(
    initialAboutUs ? normalizeAboutUs(initialAboutUs) : DEFAULT_ABOUT_US
  );
  const [selectedMember, setSelectedMember] = useState(null);
  const [lightboxItem, setLightboxItem] = useState(null);

  useEffect(() => {
    if (initialAboutUs) {
      setAboutUs(normalizeAboutUs(initialAboutUs));
    } else {
      fetch(`${API_BASE_URL}/api/settings`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.aboutUs) setAboutUs(normalizeAboutUs(d.aboutUs));
        })
        .catch(() => {});
    }
  }, [initialAboutUs]);

  // ESC key support + body scroll lock for modals & lightbox
  useEffect(() => {
    const isModalOpen = Boolean(selectedMember || lightboxItem);
    if (!isModalOpen) return undefined;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        if (lightboxItem) {
          setLightboxItem(null);
        } else if (selectedMember) {
          setSelectedMember(null);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedMember, lightboxItem]);

  const members = aboutUs.teamMembers || [];
  const founder = members.find((m) => m.isFounder) || members[0];
  const otherMembers = members.filter((m) => m !== founder);

  const getInitials = (name = "") =>
    String(name)
      .replace(/Co-Founder\s*·\s*/i, "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "L";

  const renderSocialLinks = (member, stopPropagation = false) => {
    const links = [
      member.linkedinUrl && {
        label: "LinkedIn",
        href: member.linkedinUrl,
        bg: "#f1f5f9",
        color: "#0f172a",
        border: "#cbd5e1",
      },
      member.facebookUrl && {
        label: "Facebook",
        href: member.facebookUrl,
        bg: "#eff6ff",
        color: "#1d4ed8",
        border: "#bfdbfe",
      },
      member.instagramUrl && {
        label: "Instagram",
        href: member.instagramUrl,
        bg: "#fdf2f8",
        color: "#be185d",
        border: "#fbcfe8",
      },
    ].filter(Boolean);

    if (links.length === 0) return null;

    return (
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        {links.map((item) => (
          <a
            key={item.label}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => stopPropagation && e.stopPropagation()}
            style={{
              fontSize: "12.5px",
              fontWeight: "700",
              color: item.color,
              background: item.bg,
              border: `1px solid ${item.border}`,
              padding: "5px 12px",
              borderRadius: "999px",
              textDecoration: "none",
              transition: "opacity 0.15s ease",
            }}
          >
            {item.label} ↗
          </a>
        ))}
      </div>
    );
  };

  return (
    <section
      id="meet-our-team"
      className="liora-fade-in"
      style={{
        maxWidth: compact ? "1280px" : "1160px",
        margin: compact ? "24px auto 34px" : "0 auto",
        padding: compact ? "40px 24px" : "12px 20px 52px",
        background: compact ? "#FFF9FA" : "transparent",
        border: compact ? "1px solid #E8B8C5" : "none",
        borderRadius: compact ? "28px" : "0",
        boxSizing: "border-box",
      }}
    >
      {/* Section Heading */}
      <div style={{ textAlign: "center", maxWidth: "740px", margin: "0 auto 34px" }}>
        <div
          style={{
            display: "inline-block",
            background: "#FCECEF",
            color: "#800F35",
            border: "1px solid #E8B8C5",
            fontSize: "12px",
            fontWeight: "800",
            letterSpacing: "1.4px",
            padding: "6px 16px",
            borderRadius: "999px",
            textTransform: "uppercase",
            marginBottom: "14px",
          }}
        >
          04 · Our People · Meet The Team
        </div>
        <h2
          className="jt-luxury-serif"
          style={{
            margin: "0 0 12px",
            fontSize: "clamp(28px, 3.6vw, 36px)",
            fontWeight: "800",
            color: "#800F35",
            lineHeight: 1.25,
          }}
        >
          লিওরা-র পেছনের মানুষ ও আমাদের গল্প
        </h2>
        <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.7 }}>
          নকলমুক্ত আসল বিউটি প্রোডাক্ট পৌঁছে দেওয়ার প্রতিশ্রুতি নিয়ে কাজ করা ৪ সদস্যের নিবেদিত টিম। প্রতিটি কার্ডে ক্লিক করে বিস্তারিত গল্প দেখুন।
        </p>
      </div>

      {/* FOUNDER SPOTLIGHT CARD */}
      {founder && (
        <div
          onClick={() => setSelectedMember(founder)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && setSelectedMember(founder)}
          className="liora-editorial-card"
          style={{
            background: "linear-gradient(135deg, #FFFFFF 0%, #FFF9FA 58%, #FCECEF 100%)",
            border: "1.5px solid #E8B8C5",
            borderRadius: "24px",
            padding: "clamp(22px, 3vw, 34px)",
            marginBottom: "26px",
            cursor: "pointer",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
            gap: "28px",
            alignItems: "center",
            boxShadow: "0 14px 36px rgba(128, 15, 53, 0.08)",
          }}
        >
          {/* Founder Portrait / Visual */}
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center" }}>
            <div
              style={{
                width: "168px",
                height: "168px",
                borderRadius: "50%",
                padding: "4px",
                background: "linear-gradient(135deg, #800F35, #E8B8C5)",
                boxShadow: "0 12px 28px rgba(128, 15, 53, 0.2)",
                marginBottom: "14px",
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  borderRadius: "50%",
                  overflow: "hidden",
                  background: "#FCECEF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "3px solid #FFFFFF",
                }}
              >
                {founder.avatar ? (
                  <img
                    src={getImageUrl(founder.avatar)}
                    alt={`${founder.name} — ${founder.role}`}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <span className="jt-luxury-serif" style={{ fontSize: "46px", fontWeight: "800", color: "#800F35" }}>
                    {getInitials(founder.name)}
                  </span>
                )}
              </div>
            </div>
            <span
              style={{
                background: "#800F35",
                color: "#FFFFFF",
                fontSize: "11.5px",
                fontWeight: "800",
                letterSpacing: "1px",
                textTransform: "uppercase",
                padding: "5px 14px",
                borderRadius: "999px",
              }}
            >
              Founder Spotlight
            </span>
          </div>

          {/* Founder Editorial Story */}
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div>
              <h3
                className="jt-luxury-serif"
                style={{
                  margin: "0 0 6px",
                  fontSize: "clamp(22px, 2.5vw, 28px)",
                  fontWeight: "800",
                  color: "#3D3035",
                }}
              >
                {founder.name}
              </h3>
              <div style={{ fontSize: "14px", fontWeight: "800", color: "#800F35", letterSpacing: "0.3px" }}>
                {founder.role} · LIORA Beauty &amp; Wear
              </div>
            </div>

            {founder.tagline && (
              <blockquote
                style={{
                  margin: 0,
                  padding: "12px 16px",
                  background: "#FFFFFF",
                  borderLeft: "4px solid #800F35",
                  borderRadius: "0 12px 12px 0",
                  fontSize: "15.5px",
                  color: "#3D3035",
                  lineHeight: 1.68,
                  fontStyle: "italic",
                }}
              >
                &ldquo;{founder.tagline}&rdquo;
              </blockquote>
            )}

            {founder.personalStory && (
              <p style={{ margin: 0, fontSize: "15px", color: "#3D3035", lineHeight: 1.7 }}>
                {founder.personalStory}
              </p>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", paddingTop: "6px" }}>
              {renderSocialLinks(founder, true)}
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: "#800F35",
                  color: "#FFFFFF",
                  padding: "10px 18px",
                  borderRadius: "999px",
                  fontSize: "13.5px",
                  fontWeight: "700",
                }}
              >
                ফাউন্ডারের স্টোরি ও ফটো দেখুন →
              </span>
            </div>
          </div>
        </div>
      )}

      {/* CO-FOUNDERS & LEADERSHIP 3-COLUMN GRID */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
          gap: "20px",
        }}
      >
        {otherMembers.map((member, idx) => {
          const validPhotos = (member.gallery || []).filter((g) => g.image && g.image.trim());
          const leadPhoto = validPhotos[0];
          return (
            <div
              key={member.id || idx}
              onClick={() => setSelectedMember(member)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setSelectedMember(member)}
              className="liora-editorial-card"
              style={{
                background: "#FFFFFF",
                border: "1.5px solid #E8B8C5",
                borderRadius: "22px",
                overflow: "hidden",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                boxShadow: "0 10px 26px rgba(128, 15, 53, 0.05)",
              }}
            >
              {/* Top Portrait / Editorial Cover */}
              <div>
                <div
                  style={{
                    position: "relative",
                    height: "200px",
                    background: "linear-gradient(135deg, #FCECEF 0%, #FFF9FA 100%)",
                    overflow: "hidden",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {member.avatar ? (
                    <img
                      src={getImageUrl(member.avatar)}
                      alt={member.name}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : leadPhoto?.image ? (
                    <>
                      <img
                        src={getImageUrl(leadPhoto.image)}
                        alt={member.role}
                        style={{ width: "100%", height: "100%", objectFit: "cover", filter: "brightness(0.92)" }}
                      />
                      <div
                        style={{
                          position: "absolute",
                          bottom: "14px",
                          left: "14px",
                          width: "54px",
                          height: "54px",
                          borderRadius: "50%",
                          background: "#FFFFFF",
                          border: "2px solid #800F35",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 6px 16px rgba(0,0,0,0.16)",
                        }}
                      >
                        <span className="jt-luxury-serif" style={{ fontSize: "20px", fontWeight: "800", color: "#800F35" }}>
                          {getInitials(member.name)}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div
                      style={{
                        width: "96px",
                        height: "96px",
                        borderRadius: "50%",
                        background: "#FFFFFF",
                        border: "2px solid #800F35",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <span className="jt-luxury-serif" style={{ fontSize: "30px", fontWeight: "800", color: "#800F35" }}>
                        {getInitials(member.name)}
                      </span>
                    </div>
                  )}

                  <span
                    style={{
                      position: "absolute",
                      top: "14px",
                      right: "14px",
                      background: "rgba(255, 249, 250, 0.94)",
                      color: "#800F35",
                      border: "1px solid #E8B8C5",
                      padding: "4px 12px",
                      borderRadius: "999px",
                      fontSize: "11.5px",
                      fontWeight: "800",
                    }}
                  >
                    Leadership
                  </span>
                </div>

                {/* Member Body */}
                <div style={{ padding: "20px 22px 14px" }}>
                  <h3 style={{ margin: "0 0 6px", fontSize: "18.5px", fontWeight: "800", color: "#3D3035", lineHeight: 1.3 }}>
                    {member.name}
                  </h3>
                  <div style={{ fontSize: "13px", fontWeight: "700", color: "#800F35", marginBottom: "12px" }}>
                    {member.role}
                  </div>
                  {member.tagline && (
                    <p style={{ margin: "0 0 14px", fontSize: "15px", color: "#3D3035", lineHeight: 1.65 }}>
                      &ldquo;{member.tagline}&rdquo;
                    </p>
                  )}
                  {renderSocialLinks(member, true)}
                </div>
              </div>

              {/* Card Footer Action */}
              <div
                style={{
                  padding: "14px 22px",
                  background: "#FFF9FA",
                  borderTop: "1px solid #FCECEF",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: "13.5px", fontWeight: "800", color: "#800F35" }}>
                  বিস্তারিত গল্প দেখুন
                </span>
                <span style={{ fontSize: "16px", color: "#800F35", fontWeight: "800" }}>→</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Homepage Compact CTA */}
      {compact && (
        <div style={{ textAlign: "center", marginTop: "30px" }}>
          <Link
            href="/about-us"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "#800F35",
              color: "#FFFFFF",
              padding: "13px 28px",
              borderRadius: "999px",
              fontSize: "15px",
              fontWeight: "700",
              textDecoration: "none",
              boxShadow: "0 10px 24px rgba(128, 15, 53, 0.22)",
            }}
          >
            আমাদের পুরো গল্প ও ব্র্যান্ড জার্নাল পড়ুন →
          </Link>
        </div>
      )}

      {/* FULL PAGE PHOTO STORIES SHOWCASE */}
      {!compact && (
        <div style={{ marginTop: "56px" }}>
          <div style={{ textAlign: "center", maxWidth: "720px", margin: "0 auto 30px" }}>
            <div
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
              Behind The Scenes · Photo Stories
            </div>
            <h2
              className="jt-luxury-serif"
              style={{ margin: "0 0 10px", fontSize: "clamp(28px, 3.6vw, 34px)", fontWeight: "800", color: "#800F35" }}
            >
              সবার কাজের গল্প ও ফটো জার্নাল
            </h2>
            <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.7 }}>
              সোর্সিং থেকে শুরু করে ব্যাচ যাচাই, প্যাকেজিং ও ডেলিভারি—প্রতিদিনের বাস্তব মুহূর্তগুলো।
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "28px" }}>
            {members.map((member, mIdx) => {
              const items = (member.gallery || []).filter(
                (g) => (g.image && g.image.trim()) || (g.caption && g.caption.trim()) || (g.story && g.story.trim())
              );
              if (items.length === 0 && !member.personalStory) return null;

              return (
                <div
                  key={member.id || mIdx}
                  style={{
                    background: "#FFFFFF",
                    border: "1.5px solid #E8B8C5",
                    borderRadius: "24px",
                    padding: "clamp(20px, 3vw, 30px)",
                    boxShadow: "0 8px 24px rgba(128, 15, 53, 0.04)",
                  }}
                >
                  {/* Member Strip Header */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "14px",
                      borderBottom: "1px solid #FCECEF",
                      paddingBottom: "16px",
                      marginBottom: "18px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                      <div
                        style={{
                          width: "60px",
                          height: "60px",
                          borderRadius: "50%",
                          overflow: "hidden",
                          border: "2px solid #800F35",
                          background: "#FCECEF",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        {member.avatar ? (
                          <img
                            src={getImageUrl(member.avatar)}
                            alt={member.name}
                            style={{ width: "100%", height: "100%", objectFit: "cover" }}
                          />
                        ) : (
                          <span className="jt-luxury-serif" style={{ fontWeight: "800", color: "#800F35", fontSize: "20px" }}>
                            {getInitials(member.name)}
                          </span>
                        )}
                      </div>
                      <div>
                        <h3 style={{ margin: "0 0 3px", fontSize: "19px", fontWeight: "800", color: "#3D3035" }}>
                          {member.name}
                        </h3>
                        <span style={{ fontSize: "13.5px", fontWeight: "700", color: "#800F35" }}>
                          {member.role}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedMember(member)}
                      style={{
                        background: "#FCECEF",
                        color: "#800F35",
                        border: "1px solid #E8B8C5",
                        padding: "9px 18px",
                        borderRadius: "999px",
                        fontSize: "13.5px",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      পুরো প্রোফাইল পড়ুন →
                    </button>
                  </div>

                  {/* Personal Story Excerpt */}
                  {member.personalStory && (
                    <div
                      style={{
                        background: "#FFF9FA",
                        borderLeft: "4px solid #800F35",
                        padding: "16px 20px",
                        borderRadius: "0 14px 14px 0",
                        marginBottom: items.length > 0 ? "22px" : 0,
                        fontSize: "15.5px",
                        color: "#3D3035",
                        lineHeight: 1.72,
                      }}
                    >
                      {member.personalStory}
                    </div>
                  )}

                  {/* Large Story Cards Grid */}
                  {items.length > 0 && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
                        gap: "18px",
                      }}
                    >
                      {items.map((g, gIdx) => (
                        <div
                          key={g.id || gIdx}
                          onClick={() => g.image && setLightboxItem({ ...g, memberName: member.name })}
                          className="liora-story-thumb-card"
                          style={{
                            background: "#FFF9FA",
                            border: "1px solid #E8B8C5",
                            borderRadius: "18px",
                            overflow: "hidden",
                            cursor: g.image ? "pointer" : "default",
                            display: "flex",
                            flexDirection: "column",
                          }}
                        >
                          {g.image && (
                            <div style={{ height: "225px", overflow: "hidden", background: "#FCECEF" }}>
                              <img
                                src={getImageUrl(g.image)}
                                alt={g.caption || member.name}
                                className="liora-story-img"
                                style={{ width: "100%", height: "100%", objectFit: "cover", transition: "transform 0.35s ease" }}
                              />
                            </div>
                          )}
                          <div style={{ padding: "16px 18px", flex: 1 }}>
                            {g.caption && (
                              <h4 style={{ margin: "0 0 6px", fontSize: "17px", fontWeight: "800", color: "#800F35", lineHeight: 1.35 }}>
                                {g.caption}
                              </h4>
                            )}
                            {g.story && (
                              <p style={{ margin: 0, fontSize: "15px", color: "#3D3035", lineHeight: 1.65 }}>
                                {g.story}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ACCESSIBLE MEMBER STORY MODAL */}
      {selectedMember && (
        <div
          onClick={() => setSelectedMember(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`${selectedMember.name} Profile`}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(31, 17, 22, 0.72)",
            backdropFilter: "blur(6px)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            overflowY: "auto",
            animation: "lioraFadeIn 0.2s ease-out",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#FFF9FA",
              width: "100%",
              maxWidth: "860px",
              borderRadius: "24px",
              padding: "clamp(20px, 3vw, 32px)",
              maxHeight: "90vh",
              overflowY: "auto",
              border: "1.5px solid #E8B8C5",
              boxShadow: "0 28px 65px rgba(0, 0, 0, 0.35)",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "16px",
                borderBottom: "1px solid #E8B8C5",
                paddingBottom: "18px",
                marginBottom: "20px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "16px", flexWrap: "wrap" }}>
                <div
                  style={{
                    width: "84px",
                    height: "84px",
                    borderRadius: "50%",
                    overflow: "hidden",
                    border: "3px solid #800F35",
                    background: "#FCECEF",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {selectedMember.avatar ? (
                    <img
                      src={getImageUrl(selectedMember.avatar)}
                      alt={selectedMember.name}
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <span className="jt-luxury-serif" style={{ fontSize: "28px", fontWeight: "800", color: "#800F35" }}>
                      {getInitials(selectedMember.name)}
                    </span>
                  )}
                </div>
                <div>
                  <h3 style={{ margin: "0 0 6px", fontSize: "22px", fontWeight: "800", color: "#3D3035" }}>
                    {selectedMember.name}
                  </h3>
                  <div style={{ fontSize: "14px", fontWeight: "700", color: "#800F35", marginBottom: "8px" }}>
                    {selectedMember.role}
                  </div>
                  {renderSocialLinks(selectedMember, false)}
                </div>
              </div>

              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setSelectedMember(null)}
                style={{
                  background: "#FCECEF",
                  color: "#800F35",
                  border: "1px solid #E8B8C5",
                  borderRadius: "999px",
                  width: "38px",
                  height: "38px",
                  fontSize: "16px",
                  fontWeight: "800",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                ✕
              </button>
            </div>

            {/* Personal Story */}
            <div
              style={{
                background: "#FFFFFF",
                border: "1px solid #E8B8C5",
                borderRadius: "16px",
                padding: "20px 22px",
                marginBottom: "22px",
              }}
            >
              <div style={{ fontSize: "12px", fontWeight: "800", color: "#800F35", marginBottom: "8px", letterSpacing: "1px", textTransform: "uppercase" }}>
                Personal Story · আমার কথা
              </div>
              <p style={{ margin: 0, fontSize: "15.5px", color: "#3D3035", lineHeight: 1.75, whiteSpace: "pre-line" }}>
                {selectedMember.personalStory || selectedMember.tagline || "LIORA Beauty & Wear-এর সাথে আমার পথচলা।"}
              </p>
            </div>

            {/* Story Cards Inside Modal */}
            {(() => {
              const modalStories = (selectedMember.gallery || []).filter(
                (g) => (g.image && g.image.trim()) || (g.caption && g.caption.trim()) || (g.story && g.story.trim())
              );
              if (modalStories.length === 0) return null;

              return (
                <>
                  <h4 style={{ margin: "0 0 14px", fontSize: "18px", fontWeight: "800", color: "#800F35" }}>
                    কাজের মুহূর্ত ও গল্প ({modalStories.length})
                  </h4>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))",
                      gap: "16px",
                    }}
                  >
                    {modalStories.map((g, gIdx) => (
                      <div
                        key={g.id || gIdx}
                        onClick={() => g.image && setLightboxItem({ ...g, memberName: selectedMember.name })}
                        style={{
                          border: "1px solid #E8B8C5",
                          borderRadius: "16px",
                          overflow: "hidden",
                          background: "#FFFFFF",
                          cursor: g.image ? "pointer" : "default",
                        }}
                      >
                        {g.image && (
                          <div style={{ height: "210px", background: "#FCECEF", overflow: "hidden" }}>
                            <img
                              src={getImageUrl(g.image)}
                              alt={g.caption || "Story"}
                              style={{ width: "100%", height: "100%", objectFit: "cover" }}
                            />
                          </div>
                        )}
                        <div style={{ padding: "14px 16px" }}>
                          {g.caption && (
                            <div style={{ fontSize: "16.5px", fontWeight: "800", color: "#800F35", marginBottom: "5px" }}>
                              {g.caption}
                            </div>
                          )}
                          {g.story && (
                            <p style={{ margin: 0, fontSize: "14.5px", color: "#3D3035", lineHeight: 1.6 }}>
                              {g.story}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ACCESSIBLE PHOTO LIGHTBOX */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Photo Lightbox"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 10, 12, 0.88)",
            backdropFilter: "blur(6px)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
            animation: "lioraFadeIn 0.2s ease-out",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#FFF9FA",
              borderRadius: "20px",
              maxWidth: "700px",
              width: "100%",
              overflow: "hidden",
              border: "1.5px solid #E8B8C5",
            }}
          >
            <img
              src={getImageUrl(lightboxItem.image)}
              alt={lightboxItem.caption || "Photo"}
              style={{ width: "100%", maxHeight: "65vh", objectFit: "contain", background: "#1f1116", display: "block" }}
            />
            <div style={{ padding: "18px 22px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" }}>
                <h4 style={{ margin: 0, fontSize: "18px", fontWeight: "800", color: "#800F35" }}>
                  {lightboxItem.caption || lightboxItem.memberName}
                </h4>
                <button
                  type="button"
                  aria-label="Close photo"
                  onClick={() => setLightboxItem(null)}
                  style={{
                    background: "#FCECEF",
                    color: "#800F35",
                    border: "1px solid #E8B8C5",
                    borderRadius: "999px",
                    width: "34px",
                    height: "34px",
                    fontWeight: "800",
                    cursor: "pointer",
                  }}
                >
                  ✕
                </button>
              </div>
              {lightboxItem.story && (
                <p style={{ margin: 0, fontSize: "15px", color: "#3D3035", lineHeight: 1.65 }}>
                  {lightboxItem.story}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes lioraFadeIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .liora-fade-in {
          animation: lioraFadeIn 0.45s ease-out both;
        }
        .liora-editorial-card {
          transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        .liora-editorial-card:hover {
          transform: translateY(-4px);
          box-shadow: 0 18px 40px rgba(128, 15, 53, 0.13) !important;
        }
        .liora-story-thumb-card:hover .liora-story-img {
          transform: scale(1.04);
        }
        @media (prefers-reduced-motion: reduce) {
          .liora-fade-in, .liora-editorial-card, .liora-story-img {
            animation: none !important;
            transition: none !important;
          }
        }
      `}</style>
    </section>
  );
}
