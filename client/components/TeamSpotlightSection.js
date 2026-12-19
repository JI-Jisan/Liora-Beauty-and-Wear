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

  const members = aboutUs.teamMembers || [];

  const getInitials = (name = "") =>
    String(name)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "L";

  return (
    <section
      id="meet-our-team"
      style={{
        maxWidth: "1440px",
        margin: compact ? "16px auto 28px" : "0 auto 36px",
        padding: compact ? "28px 20px" : "24px 20px",
        background: compact
          ? "linear-gradient(180deg, #fff1f2 0%, #fff8f9 60%, #ffffff 100%)"
          : "transparent",
        borderRadius: compact ? "24px" : "0",
        boxSizing: "border-box",
      }}
    >
      {/* Section Heading */}
      <div style={{ textAlign: "center", maxWidth: "760px", margin: "0 auto 26px" }}>
        <span
          style={{
            display: "inline-block",
            background: "linear-gradient(135deg, #be123c, #e11d48)",
            color: "#ffffff",
            fontSize: "11px",
            fontWeight: "800",
            letterSpacing: "0.8px",
            padding: "4px 14px",
            borderRadius: "999px",
            textTransform: "uppercase",
            marginBottom: "10px",
          }}
        >
          ✨ Meet The 4 Faces Behind LIORA
        </span>
        <h2
          style={{
            margin: "0 0 8px",
            fontSize: "clamp(22px, 3vw, 30px)",
            fontWeight: "900",
            color: "#881337",
            lineHeight: 1.25,
          }}
        >
          আমাদের ৪ জনের টিম ও তাদের ব্যক্তিগত গল্প
        </h2>
        <p style={{ margin: 0, fontSize: "14px", color: "#64748b", lineHeight: 1.6 }}>
          প্রতিটি মেম্বারের ওপর ক্লিক করে দেখুন তাদের নিজস্ব গল্প এবং ৪–৫টি ছবির সাথে প্রতিদিনের কাজের মুহূর্ত
        </p>
      </div>

      {/* 4-Member Cards Grid */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "18px",
        }}
      >
        {members.map((member, idx) => {
          const validPhotos = (member.gallery || []).filter((g) => g.image && g.image.trim());
          return (
            <div
              key={member.id || idx}
              onClick={() => setSelectedMember(member)}
              style={{
                background: "#ffffff",
                border: "1.5px solid #fecdd3",
                borderRadius: "20px",
                padding: "20px 18px",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                boxShadow: "0 8px 24px rgba(190, 18, 60, 0.06)",
                transition: "transform 0.2s ease, box-shadow 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-4px)";
                e.currentTarget.style.boxShadow = "0 14px 30px rgba(190, 18, 60, 0.13)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "0 8px 24px rgba(190, 18, 60, 0.06)";
              }}
            >
              <div>
                {/* Avatar */}
                <div
                  style={{
                    width: "108px",
                    height: "108px",
                    margin: "0 auto 14px",
                    borderRadius: "50%",
                    padding: "3px",
                    background: "linear-gradient(135deg, #f43f5e, #be123c)",
                    boxShadow: "0 6px 16px rgba(190, 18, 60, 0.18)",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: "50%",
                      overflow: "hidden",
                      background: "#fff1f2",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: "2px solid #ffffff",
                    }}
                  >
                    {member.avatar ? (
                      <img
                        src={getImageUrl(member.avatar)}
                        alt={member.name}
                        style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      />
                    ) : (
                      <span style={{ fontSize: "30px", fontWeight: "900", color: "#be123c" }}>
                        {getInitials(member.name)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Name & Role */}
                <div style={{ textAlign: "center", marginBottom: "10px" }}>
                  <h3 style={{ margin: "0 0 5px", fontSize: "17px", fontWeight: "900", color: "#0f172a" }}>
                    {member.name}
                  </h3>
                  <span
                    style={{
                      display: "inline-block",
                      background: "#fff1f2",
                      color: "#be123c",
                      border: "1px solid #fecdd3",
                      padding: "3px 10px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: "800",
                    }}
                  >
                    {member.role}
                  </span>
                </div>

                {/* Tagline / Short Quote */}
                {member.tagline && (
                  <p
                    style={{
                      margin: "0 0 12px",
                      fontSize: "12.5px",
                      color: "#475569",
                      textAlign: "center",
                      lineHeight: 1.55,
                      fontStyle: "italic",
                    }}
                  >
                    &ldquo;{member.tagline}&rdquo;
                  </p>
                )}

                {/* Mini Preview Strip of 4-5 Gallery Photos */}
                {validPhotos.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      gap: "6px",
                      marginBottom: "12px",
                      flexWrap: "wrap",
                    }}
                  >
                    {validPhotos.slice(0, 5).map((g, gIdx) => (
                      <div
                        key={g.id || gIdx}
                        style={{
                          width: "40px",
                          height: "40px",
                          borderRadius: "8px",
                          overflow: "hidden",
                          border: "1.5px solid #fecdd3",
                        }}
                      >
                        <img
                          src={getImageUrl(g.image)}
                          alt={g.caption || "Story"}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Action Pill */}
              <div style={{ textAlign: "center", paddingTop: "8px", borderTop: "1px dashed #ffe4e6" }}>
                <span
                  style={{
                    fontSize: "12px",
                    fontWeight: "800",
                    color: "#be123c",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "5px",
                  }}
                >
                  📖 ব্যক্তিগত গল্প ও {(member.gallery || []).length}টি ছবির স্টোরি দেখুন →
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* On Homepage compact mode, link to full /about story page */}
      {compact && (
        <div style={{ textAlign: "center", marginTop: "22px" }}>
          <Link
            href="/about"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              background: "#be123c",
              color: "#ffffff",
              padding: "11px 24px",
              borderRadius: "999px",
              fontSize: "13.5px",
              fontWeight: "800",
              textDecoration: "none",
              boxShadow: "0 6px 18px rgba(190, 18, 60, 0.22)",
            }}
          >
            🌸 আমাদের পুরো গল্প ও ৪ জনের ফটো জার্নাল দেখুন →
          </Link>
        </div>
      )}

      {/* On Full /about Page: Show All 4 Members' Photo Stories Directly Below */}
      {!compact && (
        <div style={{ marginTop: "42px" }}>
          <div style={{ textAlign: "center", marginBottom: "22px" }}>
            <h2 style={{ margin: "0 0 6px", fontSize: "24px", fontWeight: "900", color: "#881337" }}>
              📸 সবার ব্যক্তিগত ফটো ও ছোট ছোট গল্প
            </h2>
            <p style={{ margin: 0, fontSize: "13.5px", color: "#64748b" }}>
              LIORA-র পেছনের প্রতিদিনকার পরিশ্রম, প্রোডাক্ট যাচাই ও সুন্দর কিছু মুহূর্ত
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "26px" }}>
            {members.map((member, mIdx) => {
              const items = (member.gallery || []).filter((g) => g.image || g.caption || g.story);
              return (
                <div
                  key={member.id || mIdx}
                  style={{
                    background: "#ffffff",
                    border: "1.5px solid #fecdd3",
                    borderRadius: "20px",
                    padding: "22px",
                    boxShadow: "0 6px 20px rgba(190, 18, 60, 0.04)",
                  }}
                >
                  {/* Member Strip Header */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "12px",
                      borderBottom: "1px solid #ffe4e6",
                      paddingBottom: "14px",
                      marginBottom: "16px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                      <div
                        style={{
                          width: "56px",
                          height: "56px",
                          borderRadius: "50%",
                          overflow: "hidden",
                          border: "2px solid #be123c",
                          background: "#fff1f2",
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
                          <span style={{ fontWeight: "900", color: "#be123c", fontSize: "18px" }}>
                            {getInitials(member.name)}
                          </span>
                        )}
                      </div>
                      <div>
                        <h3 style={{ margin: 0, fontSize: "18px", fontWeight: "900", color: "#0f172a" }}>
                          {member.name}
                        </h3>
                        <span style={{ fontSize: "12px", fontWeight: "800", color: "#be123c" }}>
                          {member.role}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedMember(member)}
                      style={{
                        background: "#fff1f2",
                        color: "#be123c",
                        border: "1px solid #fecdd3",
                        padding: "7px 14px",
                        borderRadius: "999px",
                        fontSize: "12px",
                        fontWeight: "800",
                        cursor: "pointer",
                      }}
                    >
                      📖 পুরো প্রোফাইল পড়ুন
                    </button>
                  </div>

                  {/* Personal Story Text */}
                  {member.personalStory && (
                    <div
                      style={{
                        background: "#fff8f9",
                        borderLeft: "4px solid #be123c",
                        padding: "12px 16px",
                        borderRadius: "0 12px 12px 0",
                        marginBottom: "16px",
                        fontSize: "13.5px",
                        color: "#334155",
                        lineHeight: 1.65,
                      }}
                    >
                      {member.personalStory}
                    </div>
                  )}

                  {/* 4-5 Photo Cards Grid with Short Story Under Each Photo */}
                  {items.length > 0 && (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
                        gap: "14px",
                      }}
                    >
                      {items.map((g, gIdx) => (
                        <div
                          key={g.id || gIdx}
                          onClick={() => g.image && setLightboxItem({ ...g, memberName: member.name })}
                          style={{
                            background: "#ffffff",
                            border: "1px solid #ffe4e6",
                            borderRadius: "14px",
                            overflow: "hidden",
                            cursor: g.image ? "pointer" : "default",
                            boxShadow: "0 4px 12px rgba(0,0,0,0.03)",
                            display: "flex",
                            flexDirection: "column",
                          }}
                        >
                          <div
                            style={{
                              height: "185px",
                              background: "linear-gradient(135deg, #fff1f2, #ffe4e6)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              overflow: "hidden",
                            }}
                          >
                            {g.image ? (
                              <img
                                src={getImageUrl(g.image)}
                                alt={g.caption || member.name}
                                style={{ width: "100%", height: "100%", objectFit: "cover" }}
                              />
                            ) : (
                              <span style={{ fontSize: "12px", fontWeight: "700", color: "#be123c" }}>
                                🌸 ফটো শীঘ্রই যুক্ত হবে
                              </span>
                            )}
                          </div>
                          <div style={{ padding: "11px 12px", flex: 1 }}>
                            {g.caption && (
                              <div style={{ fontSize: "13px", fontWeight: "800", color: "#881337", marginBottom: "4px" }}>
                                {g.caption}
                              </div>
                            )}
                            {g.story && (
                              <p style={{ margin: 0, fontSize: "12px", color: "#475569", lineHeight: 1.5 }}>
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

      {/* MEMBER PERSONAL STORY + 4-5 PHOTO STORIES MODAL */}
      {selectedMember && (
        <div
          onClick={() => setSelectedMember(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.7)",
            zIndex: 9999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            overflowY: "auto",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#ffffff",
              width: "100%",
              maxWidth: "820px",
              borderRadius: "22px",
              padding: "24px",
              maxHeight: "90vh",
              overflowY: "auto",
              border: "2px solid #fecdd3",
              boxShadow: "0 25px 60px rgba(0,0,0,0.3)",
            }}
          >
            {/* Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "14px", borderBottom: "1px solid #ffe4e6", paddingBottom: "16px", marginBottom: "18px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "14px", flexWrap: "wrap" }}>
                <div style={{ width: "76px", height: "76px", borderRadius: "50%", overflow: "hidden", border: "3px solid #be123c", background: "#fff1f2", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  {selectedMember.avatar ? (
                    <img src={getImageUrl(selectedMember.avatar)} alt={selectedMember.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  ) : (
                    <span style={{ fontSize: "24px", fontWeight: "900", color: "#be123c" }}>{getInitials(selectedMember.name)}</span>
                  )}
                </div>
                <div>
                  <h3 style={{ margin: "0 0 4px", fontSize: "20px", fontWeight: "900", color: "#0f172a" }}>
                    {selectedMember.name}
                  </h3>
                  <span style={{ background: "#fff1f2", color: "#be123c", border: "1px solid #fecdd3", padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: "800" }}>
                    {selectedMember.role}
                  </span>
                  <div style={{ display: "flex", gap: "10px", marginTop: "8px", flexWrap: "wrap" }}>
                    {selectedMember.facebookUrl && (
                      <a href={selectedMember.facebookUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: "11.5px", fontWeight: "800", color: "#1d4ed8", textDecoration: "none" }}>
                        📘 Facebook
                      </a>
                    )}
                    {selectedMember.instagramUrl && (
                      <a href={selectedMember.instagramUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: "11.5px", fontWeight: "800", color: "#db2777", textDecoration: "none" }}>
                        📸 Instagram
                      </a>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMember(null)}
                style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: "10px", padding: "6px 12px", fontSize: "15px", fontWeight: "800", cursor: "pointer" }}
              >
                ✕
              </button>
            </div>

            {/* Personal Story */}
            <div style={{ background: "linear-gradient(135deg, #fff1f2, #ffffff)", border: "1px solid #fecdd3", borderRadius: "14px", padding: "16px 18px", marginBottom: "20px" }}>
              <div style={{ fontSize: "12px", fontWeight: "900", color: "#be123c", marginBottom: "6px", textTransform: "uppercase" }}>
                📖 Personal Story — আমার কথা
              </div>
              <p style={{ margin: 0, fontSize: "14px", color: "#334155", lineHeight: 1.7, whiteSpace: "pre-line" }}>
                {selectedMember.personalStory || selectedMember.tagline || "LIORA Beauty & Wear-এর সাথে আমার পথচলা।"}
              </p>
            </div>

            {/* 4-5 Photo Stories */}
            <h4 style={{ margin: "0 0 12px", fontSize: "15px", fontWeight: "900", color: "#0f172a" }}>
              📸 ছবির গল্প ({(selectedMember.gallery || []).length}টি মুহূর্ত)
            </h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "14px" }}>
              {(selectedMember.gallery || []).map((g, gIdx) => (
                <div
                  key={g.id || gIdx}
                  onClick={() => g.image && setLightboxItem({ ...g, memberName: selectedMember.name })}
                  style={{ border: "1px solid #e2e8f0", borderRadius: "14px", overflow: "hidden", background: "#fff", cursor: g.image ? "pointer" : "default" }}
                >
                  <div style={{ height: "175px", background: "#fff1f2", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                    {g.image ? (
                      <img src={getImageUrl(g.image)} alt={g.caption || "Photo"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <span style={{ fontSize: "12px", color: "#be123c", fontWeight: "700" }}>🖼️ ছবি #{gIdx + 1}</span>
                    )}
                  </div>
                  <div style={{ padding: "10px 12px" }}>
                    {g.caption && <div style={{ fontSize: "13px", fontWeight: "800", color: "#881337", marginBottom: "4px" }}>{g.caption}</div>}
                    {g.story && <p style={{ margin: 0, fontSize: "12px", color: "#475569", lineHeight: 1.5 }}>{g.story}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PHOTO LIGHTBOX */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.85)",
            zIndex: 10000,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: "#fff", borderRadius: "18px", maxWidth: "640px", width: "100%", overflow: "hidden" }}
          >
            <img
              src={getImageUrl(lightboxItem.image)}
              alt={lightboxItem.caption || "Photo"}
              style={{ width: "100%", maxHeight: "65vh", objectFit: "contain", background: "#0f172a", display: "block" }}
            />
            <div style={{ padding: "16px 20px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                <h4 style={{ margin: 0, fontSize: "16px", fontWeight: "900", color: "#881337" }}>
                  {lightboxItem.caption || lightboxItem.memberName}
                </h4>
                <button type="button" onClick={() => setLightboxItem(null)} style={{ background: "#f1f5f9", border: "none", borderRadius: "8px", padding: "4px 10px", fontWeight: "800", cursor: "pointer" }}>
                  ✕
                </button>
              </div>
              {lightboxItem.story && (
                <p style={{ margin: 0, fontSize: "13.5px", color: "#334155", lineHeight: 1.6 }}>{lightboxItem.story}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
