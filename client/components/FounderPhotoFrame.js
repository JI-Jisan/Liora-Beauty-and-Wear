"use client";

import React from "react";
import { getImageUrl } from "@/lib/api";

/**
 * Consistent editorial photography frame supporting 4:5 (portraits), 3:2 (working/story),
 * and 16:9 / 8:5 (group/editorial banner). Uses real images when uploaded; renders
 * a clean minimalist studio slot (never fake AI portraits) when awaiting upload.
 */
export default function FounderPhotoFrame({
  src = "",
  alt = "LIORA Beauty & Wear",
  ratio = "4 / 5",
  name = "",
  slotLabel = "Executive Portrait",
  isPortrait = true,
  editable = false,
  onUploadClick = null,
  rounded = "12px",
}) {
  const resolved = src ? getImageUrl(src) : "";
  const initials =
    String(name || "L")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || "")
      .join("") || "L";

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: ratio,
        borderRadius: rounded,
        overflow: "hidden",
        background: "linear-gradient(160deg, #FFF0F5 0%, #FFFFFF 55%, #FCECEF 100%)",
        border: "1px solid #E8D5DC",
      }}
    >
      {resolved ? (
        <img
          src={resolved}
          alt={alt}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition: isPortrait ? "center top" : "center center",
            display: "block",
          }}
        />
      ) : (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "24px",
            textAlign: "center",
            boxSizing: "border-box",
          }}
        >
          {isPortrait ? (
            <div
              style={{
                width: "76px",
                height: "76px",
                borderRadius: "50%",
                background: "#FFFFFF",
                border: "1.5px solid #E2C5CF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: "var(--font-playfair), Georgia, serif",
                fontSize: "26px",
                fontWeight: "700",
                color: "#7A0C2E",
                marginBottom: "14px",
                boxShadow: "0 8px 24px rgba(122, 12, 46, 0.08)",
              }}
            >
              {initials}
            </div>
          ) : (
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "12px",
                background: "#FFFFFF",
                border: "1.5px solid #E2C5CF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "22px",
                color: "#7A0C2E",
                marginBottom: "12px",
              }}
            >
              🖼️
            </div>
          )}
          <div
            style={{
              fontSize: "11px",
              fontWeight: "700",
              letterSpacing: "1.6px",
              textTransform: "uppercase",
              color: "#7A0C2E",
            }}
          >
            {slotLabel}
          </div>
          {editable ? (
            <div style={{ fontSize: "12px", color: "#777777", marginTop: "6px", maxWidth: "220px" }}>
              আসল ছবি অ্যাডমিন থেকেই আপলোড করতে নিচের বাটনে ক্লিক করুন
            </div>
          ) : (
            <div style={{ fontSize: "12px", color: "#777777", marginTop: "6px" }}>
              LIORA Leadership · Authentic Portrait
            </div>
          )}
        </div>
      )}

      {editable && typeof onUploadClick === "function" && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onUploadClick();
          }}
          style={{
            position: "absolute",
            bottom: "12px",
            right: "12px",
            background: "rgba(37, 37, 37, 0.88)",
            color: "#FFFFFF",
            border: "1px solid rgba(255,255,255,0.28)",
            padding: "7px 13px",
            borderRadius: "8px",
            fontSize: "12px",
            fontWeight: "700",
            cursor: "pointer",
            backdropFilter: "blur(6px)",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            zIndex: 4,
          }}
        >
          📷 {resolved ? "ছবি পরিবর্তন করুন" : "ছবি আপলোড করুন"}
        </button>
      )}
    </div>
  );
}
