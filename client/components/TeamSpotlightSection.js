"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import FounderPhotoFrame from "@/components/FounderPhotoFrame";
import { API_BASE_URL } from "@/lib/api";
import { DEFAULT_ABOUT_US, normalizeAboutUs, createFounderSlug } from "@/lib/aboutDefaults";

export default function TeamSpotlightSection({
  aboutUs: initialAboutUs = null,
  compact = false,
  editable = false,
  onEditSection = null,
  onSelectFounder = null,
  onUploadFounderPhoto = null,
}) {
  const [aboutUs, setAboutUs] = useState(
    initialAboutUs ? normalizeAboutUs(initialAboutUs) : DEFAULT_ABOUT_US
  );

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

  return (
    <section
      id="founders"
      style={{
        padding: compact ? "48px 20px" : "clamp(52px, 6vw, 84px) 20px",
        background: "#FFFFFF",
        borderTop: "1px solid #F0DFE5",
        borderBottom: "1px solid #F0DFE5",
      }}
    >
      <div style={{ maxWidth: "1180px", margin: "0 auto" }}>
        {/* Header Row */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: "16px",
            marginBottom: "clamp(28px, 4vw, 44px)",
          }}
        >
          <div style={{ maxWidth: "680px" }}>
            <div
              style={{
                fontSize: "11.5px",
                fontWeight: "700",
                letterSpacing: "2px",
                textTransform: "uppercase",
                color: "#7A0C2E",
                marginBottom: "10px",
              }}
            >
              {aboutUs.foundersLabel || "LEADERSHIP"}
            </div>
            <h2
              style={{
                margin: "0 0 10px",
                fontFamily: "var(--font-playfair), Georgia, serif",
                fontSize: "clamp(26px, 3.6vw, 38px)",
                fontWeight: "700",
                color: "#252525",
                lineHeight: 1.2,
              }}
            >
              {aboutUs.foundersHeading || "Meet the People Behind Liora."}
            </h2>
            {aboutUs.foundersSubheading && (
              <p
                style={{
                  margin: 0,
                  fontSize: "15.5px",
                  lineHeight: 1.7,
                  color: "#777777",
                }}
              >
                {aboutUs.foundersSubheading}
              </p>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            {editable && typeof onEditSection === "function" && (
              <button
                type="button"
                onClick={() => onEditSection("founders_header")}
                style={{
                  background: "#FFF0F5",
                  color: "#7A0C2E",
                  border: "1px solid #E2B8C6",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontSize: "12.5px",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                ✏️ Edit Section Header
              </button>
            )}
            {compact && !editable && (
              <Link
                href="/about-us"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "10px 20px",
                  borderRadius: "8px",
                  border: "1px solid #7A0C2E",
                  color: "#7A0C2E",
                  fontSize: "13.5px",
                  fontWeight: "700",
                  textDecoration: "none",
                  background: "#FFFFFF",
                }}
              >
                আমাদের সম্পূর্ণ গল্প পড়ুন →
              </Link>
            )}
          </div>
        </div>

        {/* Responsive 4 -> 2 -> 1 Grid */}
        <div className="liora-founders-grid">
          {members.map((m, idx) => {
            const slug = m.slug || createFounderSlug(m.name, idx);
            const profileHref = `/about-us/${slug}`;
            const shortIntro =
              m.tagline && m.tagline.length > 135
                ? `${m.tagline.slice(0, 132).trim()}...`
                : m.tagline;

            return (
              <article
                key={m.id || slug}
                className="liora-founder-card"
                style={{
                  background: "#FFFFFF",
                  border: "1px solid #EFE0E5",
                  borderRadius: "12px",
                  overflow: "hidden",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  transition: "transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease",
                }}
              >
                <div>
                  {/* 4:5 Portrait Frame */}
                  <div style={{ padding: "12px 12px 0" }}>
                    <FounderPhotoFrame
                      src={m.avatar}
                      alt={`${m.name} — ${m.role}`}
                      ratio="4 / 5"
                      name={m.name}
                      slotLabel={m.isFounder ? "Executive Portrait · CEO" : "Executive Portrait"}
                      isPortrait={true}
                      editable={editable}
                      onUploadClick={
                        editable && onUploadFounderPhoto
                          ? () => onUploadFounderPhoto(idx, "avatar")
                          : null
                      }
                      rounded="8px"
                    />
                  </div>

                  {/* Text Details */}
                  <div style={{ padding: "18px 18px 14px" }}>
                    <h3
                      style={{
                        margin: "0 0 4px",
                        fontFamily: "var(--font-playfair), Georgia, serif",
                        fontSize: "20px",
                        fontWeight: "700",
                        color: "#252525",
                        lineHeight: 1.25,
                      }}
                    >
                      {m.name}
                    </h3>
                    <div
                      style={{
                        fontSize: "12.5px",
                        fontWeight: "700",
                        color: "#7A0C2E",
                        marginBottom: "6px",
                      }}
                    >
                      {m.role}
                    </div>
                    {m.educationShort && (
                      <div
                        style={{
                          fontSize: "12px",
                          color: "#777777",
                          paddingBottom: "10px",
                          marginBottom: "10px",
                          borderBottom: "1px solid #F5EAEE",
                        }}
                      >
                        {m.educationShort}
                      </div>
                    )}
                    {shortIntro && (
                      <p
                        style={{
                          margin: 0,
                          fontSize: "13.5px",
                          lineHeight: 1.65,
                          color: "#555555",
                        }}
                      >
                        {shortIntro}
                      </p>
                    )}
                  </div>
                </div>

                {/* Card Footer Link & Inline Admin Edit */}
                <div
                  style={{
                    padding: "12px 18px 18px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    flexWrap: "wrap",
                  }}
                >
                  {editable && typeof onSelectFounder === "function" ? (
                    <button
                      type="button"
                      onClick={() => onSelectFounder(idx)}
                      style={{
                        background: "#7A0C2E",
                        color: "#FFFFFF",
                        border: "none",
                        padding: "8px 14px",
                        borderRadius: "6px",
                        fontSize: "12.5px",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      View / Edit Full Profile →
                    </button>
                  ) : (
                    <Link
                      href={profileHref}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "13px",
                        fontWeight: "700",
                        color: "#7A0C2E",
                        textDecoration: "none",
                      }}
                    >
                      View Full Profile →
                    </Link>
                  )}

                  {editable && typeof onEditSection === "function" && (
                    <button
                      type="button"
                      onClick={() => onEditSection(`founder_card:${idx}`)}
                      style={{
                        background: "#FFF0F5",
                        color: "#7A0C2E",
                        border: "1px solid #E2B8C6",
                        padding: "6px 10px",
                        borderRadius: "6px",
                        fontSize: "11.5px",
                        fontWeight: "700",
                        cursor: "pointer",
                      }}
                    >
                      ✏️ Edit
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <style jsx>{`
        .liora-founders-grid {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 22px;
        }
        .liora-founder-card:hover {
          transform: translateY(-4px);
          border-color: #d9a7b7 !important;
          box-shadow: 0 16px 36px rgba(122, 12, 46, 0.08);
        }
        @media (max-width: 1080px) {
          .liora-founders-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }
        @media (max-width: 620px) {
          .liora-founders-grid {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </section>
  );
}
