"use client";

import React, { useEffect, useState, useRef } from "react";
import Link from "next/link";
import AboutUsExperience from "@/components/AboutUsExperience";
import FounderProfileView from "@/components/FounderProfileView";
import { API_BASE_URL, getAuthHeaders } from "@/lib/api";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { DEFAULT_ABOUT_US, normalizeAboutUs, createFounderSlug } from "@/lib/aboutDefaults";

const inputStyle = {
  width: "100%",
  padding: "9px 12px",
  borderRadius: "8px",
  border: "1px solid #cbd5e1",
  fontSize: "13.5px",
  color: "#0f172a",
  boxSizing: "border-box",
  fontFamily: "inherit",
};

const labelStyle = {
  display: "block",
  fontSize: "12px",
  fontWeight: "700",
  color: "#334155",
  marginBottom: "5px",
};

/**
 * Shared Live Visual WYSIWYG Editor for both Admin Panel (/admin)
 * and Admin visiting public /about-us or /about-us/[slug] directly.
 */
export default function AboutLiveEditorHost({
  initialAboutUs = DEFAULT_ABOUT_US,
  brandName = "LIORA Beauty & Wear",
  brandSubtitle = "Beauty. Style. You.",
  initialViewMode = "main", // 'main' | 'founder:0' | 'founder:slug'
  showChrome = false,
  isAdminPanel = true,
  editable = true,
  onToggleEditable = null,
  onUpdateSettings = null,
}) {
  const resolveInitialMode = (data) => {
    if (initialViewMode === "main") return "main";
    if (initialViewMode.startsWith("founder:")) {
      const target = initialViewMode.slice("founder:".length);
      if (/^\d+$/.test(target)) return initialViewMode;
      const members = data?.teamMembers || [];
      const foundIdx = members.findIndex(
        (m, i) => (m.slug || createFounderSlug(m.name, i)) === target || m.id === target
      );
      return `founder:${foundIdx >= 0 ? foundIdx : 0}`;
    }
    return "main";
  };

  const [aboutUs, setAboutUs] = useState(() => normalizeAboutUs(initialAboutUs));
  const [viewMode, setViewMode] = useState(() => resolveInitialMode(normalizeAboutUs(initialAboutUs)));
  const [saving, setSaving] = useState(false);
  const [uploadingLabel, setUploadingLabel] = useState("");
  const [notice, setNotice] = useState(null);
  const [editModal, setEditModal] = useState(null);

  const fileInputRef = useRef(null);
  const pendingUploadTargetRef = useRef(null);

  useEffect(() => {
    if (initialAboutUs) {
      const norm = normalizeAboutUs(initialAboutUs);
      setAboutUs(norm);
    }
  }, [initialAboutUs]);

  // Fetch fresh settings in Admin view so public ISR cache never hides recent edits
  useEffect(() => {
    if (!isAdminPanel || !initialAboutUs) {
      fetch(`${API_BASE_URL}/api/settings?fresh=1`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.aboutUs) setAboutUs(normalizeAboutUs(d.aboutUs));
        })
        .catch(() => {});
    }
  }, [isAdminPanel, initialAboutUs]);

  const persistAboutUs = async (nextData, successText = "✅ সব পরিবর্তন সেভ ও লাইভ হয়েছে!") => {
    try {
      setSaving(true);
      setNotice(null);
      const res = await fetch(`${API_BASE_URL}/api/settings`, {
        method: "PUT",
        headers: {
          ...getAuthHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ aboutUs: nextData }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "সেভ ব্যর্থ হয়েছে");
      const normalized = normalizeAboutUs(data.aboutUs || nextData);
      setAboutUs(normalized);
      if (onUpdateSettings) onUpdateSettings(data);
      setNotice({ type: "success", text: successText });
      return true;
    } catch (err) {
      setNotice({ type: "error", text: "সেভ হয়নি: " + err.message });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const triggerPhotoUpload = (target) => {
    pendingUploadTargetRef.current = target;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
      fileInputRef.current.click();
    }
  };

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    const target = pendingUploadTargetRef.current;
    if (!file || !target) return;

    if (!file.type?.startsWith("image/")) {
      setNotice({ type: "error", text: "শুধুমাত্র JPG / PNG / WEBP ছবি আপলোড করুন।" });
      return;
    }

    try {
      setUploadingLabel("⏳ ছবি আপলোড হচ্ছে...");
      const url = await uploadToCloudinary(file);
      let nextData = aboutUs;

      if (target.scope === "main") {
        nextData = { ...aboutUs, [target.field]: url };
      } else if (target.scope === "founder") {
        nextData = {
          ...aboutUs,
          teamMembers: aboutUs.teamMembers.map((m, i) =>
            i === target.founderIdx ? { ...m, [target.field]: url } : m
          ),
        };
      }

      setAboutUs(nextData);
      await persistAboutUs(nextData, "✅ ছবি সফলভাবে আপলোড এবং লাইভ সেভ হয়েছে!");
    } catch (err) {
      setNotice({ type: "error", text: "ছবি আপলোড ব্যর্থ: " + err.message });
    } finally {
      setUploadingLabel("");
      pendingUploadTargetRef.current = null;
    }
  };

  const handleEditMainSection = (sectionKey) => {
    if (sectionKey.startsWith("founder_card:")) {
      const fIdx = Number(sectionKey.split(":")[1] || 0);
      handleEditFounderSection(fIdx, "identity");
      return;
    }
    setEditModal({
      type: "main",
      section: sectionKey,
      draft: JSON.parse(JSON.stringify(aboutUs)),
    });
  };

  const handleEditFounderSection = (founderIdx, sectionKey) => {
    const member = aboutUs.teamMembers[founderIdx];
    if (!member) return;
    setEditModal({
      type: "founder",
      section: sectionKey,
      founderIdx,
      draft: JSON.parse(JSON.stringify(member)),
    });
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    if (!editModal) return;

    let nextData = aboutUs;
    if (editModal.type === "main") {
      nextData = normalizeAboutUs(editModal.draft);
    } else {
      const idx = editModal.founderIdx;
      const updatedMember = {
        ...editModal.draft,
        slug: editModal.draft.slug || createFounderSlug(editModal.draft.name, idx),
      };
      nextData = normalizeAboutUs({
        ...aboutUs,
        teamMembers: aboutUs.teamMembers.map((m, i) => (i === idx ? updatedMember : m)),
      });
    }

    const ok = await persistAboutUs(nextData);
    if (ok) {
      setEditModal(null);
    }
  };

  const activeFounderIdx = viewMode.startsWith("founder:") ? Number(viewMode.split(":")[1] || 0) : null;
  const activeFounder = activeFounderIdx !== null ? aboutUs.teamMembers[activeFounderIdx] : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: isAdminPanel ? "14px" : "0px" }}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={handleFileSelected}
      />

      {/* Sticky Admin Visual Bar */}
      <div
        style={{
          background: isAdminPanel ? "#FFFFFF" : "linear-gradient(90deg, #252525 0%, #7A0C2E 100%)",
          color: isAdminPanel ? "#252525" : "#FFFFFF",
          border: isAdminPanel ? "1.5px solid #EBD4DC" : "none",
          borderRadius: isAdminPanel ? "14px" : "0px",
          padding: isAdminPanel ? "14px 18px" : "10px 20px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <span
            style={{
              background: isAdminPanel ? "#7A0C2E" : "#FFFFFF",
              color: isAdminPanel ? "#FFFFFF" : "#7A0C2E",
              fontSize: "11px",
              fontWeight: "800",
              padding: "3px 10px",
              borderRadius: "999px",
            }}
          >
            {editable ? "✏️ EDIT MODE ON" : "👑 ADMIN VIEW"}
          </span>
          <span style={{ fontSize: "13px", fontWeight: "700" }}>
            {editable
              ? "যেকোনো সেকশনের পাশের “✏️ Edit” এবং ছবির “📷 ছবি আপলোড করুন” বাটনে ক্লিক করে সরাসরি সেভ করুন।"
              : "এই পেজের লেখা ও ছবি সরাসরি এডিট/আপলোড করতে ডানপাশের Edit Mode বাটনে ক্লিক করুন।"}
          </span>
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          {!isAdminPanel && typeof onToggleEditable === "function" && (
            <button
              type="button"
              onClick={onToggleEditable}
              style={{
                background: editable ? "#16a34a" : "#FFFFFF",
                color: editable ? "#FFFFFF" : "#7A0C2E",
                border: "none",
                padding: "7px 14px",
                borderRadius: "7px",
                fontSize: "12px",
                fontWeight: "800",
                cursor: "pointer",
              }}
            >
              {editable ? "👁️ Visitor View দেখুন (Edit বন্ধ)" : "✏️ লেখা ও ছবি এডিট করুন"}
            </button>
          )}
          {isAdminPanel && (
            <>
              <Link
                href={
                  activeFounder
                    ? `/about-us/${activeFounder.slug || createFounderSlug(activeFounder.name, activeFounderIdx)}`
                    : "/about-us"
                }
                target="_blank"
                style={{
                  background: "#FFF0F5",
                  color: "#7A0C2E",
                  border: "1px solid #DFB4C3",
                  padding: "8px 14px",
                  borderRadius: "8px",
                  fontSize: "12px",
                  fontWeight: "700",
                  textDecoration: "none",
                }}
              >
                👁️ লাইভ পেজ দেখুন ↗
              </Link>
              <button
                type="button"
                disabled={saving}
                onClick={() => persistAboutUs(aboutUs)}
                style={{
                  background: "#7A0C2E",
                  color: "#FFFFFF",
                  border: "none",
                  padding: "9px 18px",
                  borderRadius: "8px",
                  fontSize: "12.5px",
                  fontWeight: "800",
                  cursor: saving ? "not-allowed" : "pointer",
                }}
              >
                {saving ? "⏳ সেভ হচ্ছে..." : "💾 সব সেভ করুন"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Inside Admin Panel: Page / Founder View Switcher */}
      {isAdminPanel && (
        <div
          style={{
            display: "flex",
            gap: "8px",
            flexWrap: "wrap",
            alignItems: "center",
            background: "#FFF0F5",
            border: "1px solid #EFE0E5",
            borderRadius: "12px",
            padding: "10px 14px",
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode("main")}
            style={{
              padding: "8px 14px",
              borderRadius: "8px",
              border: viewMode === "main" ? "1.5px solid #7A0C2E" : "1px solid #DFB4C3",
              background: viewMode === "main" ? "#7A0C2E" : "#FFFFFF",
              color: viewMode === "main" ? "#FFFFFF" : "#252525",
              fontSize: "12.5px",
              fontWeight: "700",
              cursor: "pointer",
            }}
          >
            📄 Main About Us Page
          </button>

          <span style={{ color: "#94a3b8", fontSize: "12px", margin: "0 4px" }}>| Founder Profiles:</span>

          {(aboutUs.teamMembers || []).map((m, idx) => {
            const isSelected = viewMode === `founder:${idx}`;
            return (
              <button
                key={m.id || idx}
                type="button"
                onClick={() => setViewMode(`founder:${idx}`)}
                style={{
                  padding: "8px 14px",
                  borderRadius: "8px",
                  border: isSelected ? "1.5px solid #7A0C2E" : "1px solid #DFB4C3",
                  background: isSelected ? "#7A0C2E" : "#FFFFFF",
                  color: isSelected ? "#FFFFFF" : "#252525",
                  fontSize: "12.5px",
                  fontWeight: "700",
                  cursor: "pointer",
                }}
              >
                {m.isFounder ? "👑 " : "👤 "}
                {m.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Notices */}
      {(notice || uploadingLabel) && (
        <div
          style={{
            padding: "10px 16px",
            borderRadius: isAdminPanel ? "10px" : "0px",
            fontSize: "13px",
            fontWeight: "700",
            background:
              notice?.type === "error"
                ? "#fef2f2"
                : notice?.type === "success"
                ? "#f0fdf4"
                : "#fffbeb",
            color:
              notice?.type === "error"
                ? "#b91c1c"
                : notice?.type === "success"
                ? "#15803d"
                : "#b45309",
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          {uploadingLabel || notice?.text}
        </div>
      )}

      {/* MAIN LIVE PAGE OR FOUNDER PROFILE */}
      <div
        style={
          isAdminPanel
            ? {
                border: "2px solid #EBD4DC",
                borderRadius: "16px",
                overflow: "hidden",
                background: "#FFFFFF",
                boxShadow: "0 12px 36px rgba(15, 23, 42, 0.06)",
              }
            : {}
        }
      >
        {viewMode === "main" ? (
          <AboutUsExperience
            aboutUs={aboutUs}
            brandName={brandName}
            brandSubtitle={brandSubtitle}
            showChrome={showChrome}
            editable={editable}
            onEditSection={handleEditMainSection}
            onSelectFounder={isAdminPanel ? (idx) => setViewMode(`founder:${idx}`) : null}
            onUploadMainPhoto={(field) => triggerPhotoUpload({ scope: "main", field })}
            onUploadFounderPhoto={(founderIdx, field) =>
              triggerPhotoUpload({ scope: "founder", founderIdx, field })
            }
          />
        ) : (
          <FounderProfileView
            aboutUs={aboutUs}
            founderSlug={
              activeFounder?.slug ||
              createFounderSlug(activeFounder?.name || "", activeFounderIdx || 0)
            }
            brandName={brandName}
            brandSubtitle={brandSubtitle}
            showChrome={showChrome}
            editable={editable}
            onEditFounderSection={handleEditFounderSection}
            onUploadFounderPhoto={(founderIdx, field) =>
              triggerPhotoUpload({ scope: "founder", founderIdx, field })
            }
            onSelectFounder={isAdminPanel ? (idx) => setViewMode(`founder:${idx}`) : null}
            onBackToAboutUs={isAdminPanel ? () => setViewMode("main") : null}
          />
        )}
      </div>

      {/* SECTION INLINE EDIT MODAL */}
      {editModal && (
        <div
          onClick={() => setEditModal(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.65)",
            backdropFilter: "blur(3px)",
            zIndex: 10000,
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
              background: "#FFFFFF",
              width: "100%",
              maxWidth: "680px",
              borderRadius: "16px",
              padding: "24px",
              maxHeight: "90vh",
              overflowY: "auto",
              boxShadow: "0 25px 60px rgba(0, 0, 0, 0.3)",
              border: "2px solid #EBD4DC",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid #f1f5f9",
                paddingBottom: "12px",
                marginBottom: "16px",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "17px", fontWeight: "900", color: "#7A0C2E" }}>
                  ✏️ Edit Section:{" "}
                  {editModal.type === "founder"
                    ? `${editModal.draft.name} (${editModal.section})`
                    : editModal.section.replace(/_/g, " ").toUpperCase()}
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#64748b" }}>
                  পরিবর্তন করে “সেভ ও লাইভ করুন” বাটনে চাপলেই সাথে সাথে ওয়েবসাইটে আপডেট হয়ে যাবে
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                style={{
                  background: "#f1f5f9",
                  border: "none",
                  borderRadius: "8px",
                  width: "32px",
                  height: "32px",
                  fontWeight: "900",
                  cursor: "pointer",
                }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveModal} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {/* MAIN ABOUT US SECTION EDITORS */}
              {editModal.type === "main" && editModal.section === "hero" && (
                <>
                  <div>
                    <label style={labelStyle}>Small Top Label (e.g. ABOUT LIORA)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.heroTagline || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, heroTagline: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Main Headline</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.headline || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, headline: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Short Brand Introduction (Bangla + English)</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.heroSubtitle || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, heroSubtitle: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>CTA Button Text</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.heroCtaLabel || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, heroCtaLabel: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Hero Image URL</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.heroImage || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, heroImage: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "main" && editModal.section === "who_we_are" && (
                <>
                  <div>
                    <label style={labelStyle}>Section Label</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.whoWeAreLabel || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whoWeAreLabel: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Who We Are Title</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.whoWeAreTitle || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whoWeAreTitle: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Company Introduction</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.whoWeAreDescription || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whoWeAreDescription: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>What We Offer (Categories)</label>
                    <textarea
                      rows={2}
                      style={inputStyle}
                      value={editModal.draft.whoWeAreCategories || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whoWeAreCategories: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Customer-Focused Philosophy & Quality Commitment</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.whoWeArePhilosophy || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whoWeArePhilosophy: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Who We Are Image URL</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.whoWeAreImage || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whoWeAreImage: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "main" && editModal.section === "our_story" && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>Section Label</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.storyLabel || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, storyLabel: e.target.value } }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Location</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.location || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, location: e.target.value } }))
                        }
                      />
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>Story Title</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.storyTitle || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, storyTitle: e.target.value } }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Established Year (ঐচ্ছিক)</label>
                      <input
                        type="text"
                        placeholder="যেমন: 2026 বা ফাঁকা"
                        style={inputStyle}
                        value={editModal.draft.establishedYear || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, establishedYear: e.target.value } }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Founding Narrative</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={editModal.draft.story || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, story: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Group Photo Caption</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.groupPhotoCaption || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, groupPhotoCaption: e.target.value } }))
                      }
                    />
                  </div>

                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "12px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                      <strong style={{ fontSize: "13px", color: "#7A0C2E" }}>Journey Timeline Stages</strong>
                      <button
                        type="button"
                        onClick={() =>
                          setEditModal((p) => ({
                            ...p,
                            draft: {
                              ...p.draft,
                              journey: [
                                ...(p.draft.journey || []),
                                {
                                  id: `j-${Date.now()}`,
                                  step: String((p.draft.journey?.length || 0) + 1).padStart(2, "0"),
                                  year: "",
                                  title: "",
                                  description: "",
                                },
                              ],
                            },
                          }))
                        }
                        style={{ background: "#FFF0F5", color: "#7A0C2E", border: "1px solid #DFB4C3", borderRadius: "6px", padding: "4px 10px", fontSize: "11.5px", fontWeight: "700", cursor: "pointer" }}
                      >
                        + Add Stage
                      </button>
                    </div>
                    {(editModal.draft.journey || []).map((j, idx) => (
                      <div key={j.id || idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px", marginBottom: "8px" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "60px 1fr 1.5fr auto", gap: "8px", marginBottom: "6px" }}>
                          <input
                            type="text"
                            placeholder="01"
                            style={inputStyle}
                            value={j.step || ""}
                            onChange={(e) => {
                              const next = [...editModal.draft.journey];
                              next[idx] = { ...next[idx], step: e.target.value };
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, journey: next } }));
                            }}
                          />
                          <input
                            type="text"
                            placeholder="Stage / Year"
                            style={inputStyle}
                            value={j.year || ""}
                            onChange={(e) => {
                              const next = [...editModal.draft.journey];
                              next[idx] = { ...next[idx], year: e.target.value };
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, journey: next } }));
                            }}
                          />
                          <input
                            type="text"
                            placeholder="Stage Title"
                            style={inputStyle}
                            value={j.title || ""}
                            onChange={(e) => {
                              const next = [...editModal.draft.journey];
                              next[idx] = { ...next[idx], title: e.target.value };
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, journey: next } }));
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = editModal.draft.journey.filter((_, i) => i !== idx);
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, journey: next } }));
                            }}
                            style={{ background: "#fee2e2", color: "#b91c1c", border: "none", borderRadius: "6px", padding: "0 10px", cursor: "pointer", fontWeight: "700" }}
                          >
                            ✕
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Stage description..."
                          style={inputStyle}
                          value={j.description || ""}
                          onChange={(e) => {
                            const next = [...editModal.draft.journey];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setEditModal((p) => ({ ...p, draft: { ...p.draft, journey: next } }));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {editModal.type === "main" && editModal.section === "founders_header" && (
                <>
                  <div>
                    <label style={labelStyle}>Section Label</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.foundersLabel || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, foundersLabel: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Founders Heading</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.foundersHeading || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, foundersHeading: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Founders Subheading</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.foundersSubheading || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, foundersSubheading: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "main" && editModal.section === "mission_vision" && (
                <>
                  <div>
                    <label style={labelStyle}>Our Mission</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.mission || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, mission: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Our Vision</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.vision || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, vision: e.target.value } }))
                      }
                    />
                  </div>
                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "10px" }}>
                    <strong style={{ display: "block", fontSize: "13px", color: "#7A0C2E", marginBottom: "8px" }}>
                      Core Values
                    </strong>
                    {(editModal.draft.coreValues || []).map((cv, idx) => (
                      <div key={cv.id || idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px", marginBottom: "8px" }}>
                        <input
                          type="text"
                          style={{ ...inputStyle, marginBottom: "6px", fontWeight: "700" }}
                          value={cv.title || ""}
                          onChange={(e) => {
                            const next = [...editModal.draft.coreValues];
                            next[idx] = { ...next[idx], title: e.target.value };
                            setEditModal((p) => ({ ...p, draft: { ...p.draft, coreValues: next } }));
                          }}
                        />
                        <textarea
                          rows={2}
                          style={inputStyle}
                          value={cv.description || ""}
                          onChange={(e) => {
                            const next = [...editModal.draft.coreValues];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setEditModal((p) => ({ ...p, draft: { ...p.draft, coreValues: next } }));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {editModal.type === "main" && editModal.section === "commitment" && (
                <>
                  <div>
                    <label style={labelStyle}>Commitment Heading</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.commitmentHeading || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, commitmentHeading: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Commitment Intro</label>
                    <textarea
                      rows={2}
                      style={inputStyle}
                      value={editModal.draft.commitmentIntro || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, commitmentIntro: e.target.value } }))
                      }
                    />
                  </div>
                  {(editModal.draft.commitments || []).map((cm, idx) => (
                    <div key={cm.id || idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px" }}>
                      <input
                        type="text"
                        style={{ ...inputStyle, marginBottom: "6px", fontWeight: "700" }}
                        value={cm.title || ""}
                        onChange={(e) => {
                          const next = [...editModal.draft.commitments];
                          next[idx] = { ...next[idx], title: e.target.value };
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, commitments: next } }));
                        }}
                      />
                      <textarea
                        rows={2}
                        style={inputStyle}
                        value={cm.description || ""}
                        onChange={(e) => {
                          const next = [...editModal.draft.commitments];
                          next[idx] = { ...next[idx], description: e.target.value };
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, commitments: next } }));
                        }}
                      />
                    </div>
                  ))}
                </>
              )}

              {editModal.type === "main" && editModal.section === "closing" && (
                <>
                  <div>
                    <label style={labelStyle}>Closing Statement Headline</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.closingHeadline || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, closingHeadline: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Concluding Text</label>
                    <textarea
                      rows={3}
                      style={inputStyle}
                      value={editModal.draft.closingText || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, closingText: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Explore Button Label</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.closingCtaLabel || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, closingCtaLabel: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {/* FOUNDER PROFILE SECTION EDITORS */}
              {editModal.type === "founder" && editModal.section === "identity" && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>Full Name *</label>
                      <input
                        type="text"
                        required
                        style={inputStyle}
                        value={editModal.draft.name || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, name: e.target.value } }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Official Designation *</label>
                      <input
                        type="text"
                        required
                        style={inputStyle}
                        value={editModal.draft.role || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, role: e.target.value } }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Short Education Line (Hero & Card-এ দেখাবে)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.educationShort || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, educationShort: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Short Professional Introduction (50-80 words)</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={editModal.draft.tagline || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, tagline: e.target.value } }))
                      }
                    />
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>Facebook URL</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.facebookUrl || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, facebookUrl: e.target.value } }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>LinkedIn URL</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.linkedinUrl || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, linkedinUrl: e.target.value } }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Instagram URL</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.instagramUrl || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, instagramUrl: e.target.value } }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Photo A URL (Portrait 4:5)</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.avatar || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({ ...p, draft: { ...p.draft, avatar: e.target.value } }))
                        }
                      />
                    </div>
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "education" && (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>Degree</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.educationDetails?.degree || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({
                            ...p,
                            draft: {
                              ...p.draft,
                              educationDetails: { ...(p.draft.educationDetails || {}), degree: e.target.value },
                            },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Department / Subject</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.educationDetails?.department || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({
                            ...p,
                            draft: {
                              ...p.draft,
                              educationDetails: { ...(p.draft.educationDetails || {}), department: e.target.value },
                            },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>University / Institution</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.educationDetails?.institution || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({
                            ...p,
                            draft: {
                              ...p.draft,
                              educationDetails: { ...(p.draft.educationDetails || {}), institution: e.target.value },
                            },
                          }))
                        }
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Graduation Year</label>
                      <input
                        type="text"
                        style={inputStyle}
                        value={editModal.draft.educationDetails?.graduationYear || ""}
                        onChange={(e) =>
                          setEditModal((p) => ({
                            ...p,
                            draft: {
                              ...p.draft,
                              educationDetails: { ...(p.draft.educationDetails || {}), graduationYear: e.target.value },
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>Relevant Certifications (ঐচ্ছিক)</label>
                    <textarea
                      rows={2}
                      style={inputStyle}
                      value={editModal.draft.educationDetails?.certifications || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({
                          ...p,
                          draft: {
                            ...p.draft,
                            educationDetails: { ...(p.draft.educationDetails || {}), certifications: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Academic Achievements (ঐচ্ছিক)</label>
                    <textarea
                      rows={2}
                      style={inputStyle}
                      value={editModal.draft.educationDetails?.achievements || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({
                          ...p,
                          draft: {
                            ...p.draft,
                            educationDetails: { ...(p.draft.educationDetails || {}), achievements: e.target.value },
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>University / Campus Photo URL (ছোট 4:3 ছবি)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.graduationPhoto || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, graduationPhoto: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "experience" && (
                <>
                  <div>
                    <label style={labelStyle}>Professional Experience & Background</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={editModal.draft.experienceSummary || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, experienceSummary: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Skills & Expertise (প্রতি লাইনে একটি করে লিখুন)</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={(editModal.draft.expertise || []).join("\n")}
                      onChange={(e) =>
                        setEditModal((p) => ({
                          ...p,
                          draft: {
                            ...p.draft,
                            expertise: e.target.value
                              .split("\n")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          },
                        }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "why_liora" && (
                <>
                  <div>
                    <label style={labelStyle}>Section Heading</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.whyLioraTitle || "Where the Vision Began"}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whyLioraTitle: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Pull Quote (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.pullQuote || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, pullQuote: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Why Liora Story (ব্যক্তিগত প্রেরণা ও কারণ)</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={editModal.draft.whyLiora || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, whyLiora: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "journey" && (
                <>
                  <div>
                    <label style={labelStyle}>Entrepreneurial Journey & Challenges Narrative</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={editModal.draft.personalStory || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, personalStory: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Documentary Journey Photo URL (ঐচ্ছিক 16:10)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.journeyPhoto || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, journeyPhoto: e.target.value } }))
                      }
                    />
                  </div>
                  <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: "10px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                      <strong style={{ fontSize: "13px", color: "#7A0C2E" }}>Chronological Experience Cards</strong>
                      <button
                        type="button"
                        onClick={() =>
                          setEditModal((p) => ({
                            ...p,
                            draft: {
                              ...p.draft,
                              journeySteps: [
                                ...(p.draft.journeySteps || []),
                                { id: `st-${Date.now()}`, title: "", description: "" },
                              ],
                            },
                          }))
                        }
                        style={{ background: "#FFF0F5", color: "#7A0C2E", border: "1px solid #DFB4C3", borderRadius: "6px", padding: "4px 10px", fontSize: "11.5px", fontWeight: "700", cursor: "pointer" }}
                      >
                        + Add Step
                      </button>
                    </div>
                    {(editModal.draft.journeySteps || []).map((st, idx) => (
                      <div key={st.id || idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px", marginBottom: "8px" }}>
                        <div style={{ display: "flex", gap: "8px", marginBottom: "6px" }}>
                          <input
                            type="text"
                            placeholder="Title"
                            style={inputStyle}
                            value={st.title || ""}
                            onChange={(e) => {
                              const next = [...(editModal.draft.journeySteps || [])];
                              next[idx] = { ...next[idx], title: e.target.value };
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, journeySteps: next } }));
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (editModal.draft.journeySteps || []).filter((_, i) => i !== idx);
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, journeySteps: next } }));
                            }}
                            style={{ background: "#fee2e2", color: "#b91c1c", border: "none", borderRadius: "6px", padding: "0 10px", cursor: "pointer", fontWeight: "700" }}
                          >
                            ✕
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Real experience details..."
                          style={inputStyle}
                          value={st.description || ""}
                          onChange={(e) => {
                            const next = [...(editModal.draft.journeySteps || [])];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setEditModal((p) => ({ ...p, draft: { ...p.draft, journeySteps: next } }));
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "responsibilities" && (
                <>
                  <div>
                    <label style={labelStyle}>Responsibilities at LIORA (প্রতি লাইনে একটি করে দায়িত্ব লিখুন)</label>
                    <textarea
                      rows={6}
                      style={inputStyle}
                      value={(editModal.draft.responsibilities || []).join("\n")}
                      onChange={(e) =>
                        setEditModal((p) => ({
                          ...p,
                          draft: {
                            ...p.draft,
                            responsibilities: e.target.value
                              .split("\n")
                              .map((s) => s.trim())
                              .filter(Boolean),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Note (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.responsibilitiesNote || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, responsibilitiesNote: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Working Photo URL (কাজের সময়ের বড় ছবি 3:2)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.workingPhoto || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, workingPhoto: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "achievements" && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: "13px", color: "#7A0C2E" }}>Verified Achievements & Milestones</strong>
                    <button
                      type="button"
                      onClick={() =>
                        setEditModal((p) => ({
                          ...p,
                          draft: {
                            ...p.draft,
                            achievements: [
                              ...(p.draft.achievements || []),
                              { id: `ach-${Date.now()}`, date: "", title: "", description: "" },
                            ],
                          },
                        }))
                      }
                      style={{ background: "#FFF0F5", color: "#7A0C2E", border: "1px solid #DFB4C3", borderRadius: "6px", padding: "5px 10px", fontSize: "12px", fontWeight: "700", cursor: "pointer" }}
                    >
                      + Add Milestone
                    </button>
                  </div>
                  {(editModal.draft.achievements || []).length === 0 ? (
                    <p style={{ fontSize: "13px", color: "#64748b", margin: "4px 0" }}>
                      কোনো অর্জন যুক্ত নেই (ফাঁকা থাকলে পাবলিক পেজে সেকশনটি দেখানো হবে না)।
                    </p>
                  ) : (
                    (editModal.draft.achievements || []).map((ach, idx) => (
                      <div key={ach.id || idx} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: "8px", padding: "10px" }}>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: "8px", marginBottom: "6px" }}>
                          <input
                            type="text"
                            placeholder="Date (e.g. 2026)"
                            style={inputStyle}
                            value={ach.date || ""}
                            onChange={(e) => {
                              const next = [...(editModal.draft.achievements || [])];
                              next[idx] = { ...next[idx], date: e.target.value };
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, achievements: next } }));
                            }}
                          />
                          <input
                            type="text"
                            placeholder="Achievement Title"
                            style={inputStyle}
                            value={ach.title || ""}
                            onChange={(e) => {
                              const next = [...(editModal.draft.achievements || [])];
                              next[idx] = { ...next[idx], title: e.target.value };
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, achievements: next } }));
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = (editModal.draft.achievements || []).filter((_, i) => i !== idx);
                              setEditModal((p) => ({ ...p, draft: { ...p.draft, achievements: next } }));
                            }}
                            style={{ background: "#fee2e2", color: "#b91c1c", border: "none", borderRadius: "6px", padding: "0 10px", cursor: "pointer", fontWeight: "700" }}
                          >
                            ✕
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="Details..."
                          style={inputStyle}
                          value={ach.description || ""}
                          onChange={(e) => {
                            const next = [...(editModal.draft.achievements || [])];
                            next[idx] = { ...next[idx], description: e.target.value };
                            setEditModal((p) => ({ ...p, draft: { ...p.draft, achievements: next } }));
                          }}
                        />
                      </div>
                    ))
                  )}
                </>
              )}

              {editModal.type === "founder" && editModal.section === "vision" && (
                <>
                  <div>
                    <label style={labelStyle}>Vision & Leadership Philosophy (Looking Ahead)</label>
                    <textarea
                      rows={4}
                      style={inputStyle}
                      value={editModal.draft.vision || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, vision: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Vision Quote (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.visionQuote || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, visionQuote: e.target.value } }))
                      }
                    />
                  </div>
                  <div>
                    <label style={labelStyle}>Editorial Photo C URL (4:5)</label>
                    <input
                      type="text"
                      style={inputStyle}
                      value={editModal.draft.editorialPhoto || ""}
                      onChange={(e) =>
                        setEditModal((p) => ({ ...p, draft: { ...p.draft, editorialPhoto: e.target.value } }))
                      }
                    />
                  </div>
                </>
              )}

              {editModal.type === "founder" && editModal.section === "message" && (
                <div>
                  <label style={labelStyle}>Personal Message to Customers</label>
                  <textarea
                    rows={4}
                    style={inputStyle}
                    value={editModal.draft.customerMessage || ""}
                    onChange={(e) =>
                      setEditModal((p) => ({ ...p, draft: { ...p.draft, customerMessage: e.target.value } }))
                    }
                  />
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "8px", borderTop: "1px solid #f1f5f9", paddingTop: "14px" }}>
                <button
                  type="button"
                  onClick={() => setEditModal(null)}
                  style={{
                    background: "#f1f5f9",
                    color: "#334155",
                    border: "1px solid #cbd5e1",
                    padding: "9px 18px",
                    borderRadius: "8px",
                    fontWeight: "700",
                    cursor: "pointer",
                  }}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    background: "#7A0C2E",
                    color: "#FFFFFF",
                    border: "none",
                    padding: "9px 22px",
                    borderRadius: "8px",
                    fontWeight: "800",
                    cursor: saving ? "not-allowed" : "pointer",
                  }}
                >
                  {saving ? "⏳ সেভ হচ্ছে..." : "✓ সেভ ও লাইভ করুন"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Floating Quick Admin Toggle Pill on Public Storefront */}
      {!isAdminPanel && typeof onToggleEditable === "function" && (
        <button
          type="button"
          onClick={onToggleEditable}
          style={{
            position: "fixed",
            bottom: "20px",
            left: "20px",
            zIndex: 85,
            background: editable ? "#7A0C2E" : "#252525",
            color: "#FFFFFF",
            border: "2px solid #FBCFE8",
            padding: "10px 16px",
            borderRadius: "999px",
            fontSize: "12.5px",
            fontWeight: "800",
            cursor: "pointer",
            boxShadow: "0 10px 26px rgba(122, 12, 46, 0.35)",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          {editable ? "✏️ Edit Mode ON · 👁️ Visitor View" : "📷 ছবি ও লেখা এডিট করুন"}
        </button>
      )}
    </div>
  );
}
