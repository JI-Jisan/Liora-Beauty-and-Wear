"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { API_BASE_URL, getAuthHeaders, getImageUrl } from "@/lib/api";
import { uploadToCloudinary } from "@/lib/cloudinary";
import { DEFAULT_ABOUT_US, normalizeAboutUs } from "@/lib/aboutDefaults";

export default function AboutTeamManager({ siteSettings, onUpdateSettings }) {
  const [aboutUs, setAboutUs] = useState(DEFAULT_ABOUT_US);
  const [activeMemberIdx, setActiveMemberIdx] = useState(0);
  const [uploadingKey, setUploadingKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (siteSettings?.aboutUs) {
      setAboutUs(normalizeAboutUs(siteSettings.aboutUs));
    } else {
      fetch(`${API_BASE_URL}/api/settings?fresh=1`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.aboutUs) setAboutUs(normalizeAboutUs(d.aboutUs));
        })
        .catch(() => {});
    }
  }, [siteSettings]);

  const members = aboutUs.teamMembers || [];
  const activeMember = members[activeMemberIdx] || members[0];

  const updateMemberField = (idx, field, val) => {
    setAboutUs((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m, i) => (i === idx ? { ...m, [field]: val } : m)),
    }));
  };

  const handleAvatarUpload = async (idx, file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setNotice({ type: "error", text: "শুধুমাত্র JPG / PNG / WEBP ছবি আপলোড করুন।" });
      return;
    }
    try {
      setUploadingKey(`avatar-${idx}`);
      setNotice({ type: "info", text: "⏳ প্রোফাইল ছবি আপলোড হচ্ছে..." });
      const url = await uploadToCloudinary(file);
      updateMemberField(idx, "avatar", url);
      setNotice({ type: "success", text: "✅ প্রোফাইল ছবি আপলোড সম্পন্ন! লাইভ করতে Save বাটনে চাপ দিন।" });
    } catch (err) {
      setNotice({ type: "error", text: "আপলোড ব্যর্থ: " + err.message });
    } finally {
      setUploadingKey("");
    }
  };

  const handleGalleryUpload = async (memberIdx, files, replaceIndex = null) => {
    const fileList = Array.from(files || []).filter((f) => f.type?.startsWith("image/"));
    if (fileList.length === 0) return;

    const currentGallery = members[memberIdx]?.gallery || [];
    if (replaceIndex === null && currentGallery.length >= 5) {
      setNotice({ type: "error", text: "প্রতি সদস্যের জন্য সর্বোচ্চ ৫টি স্টোরি ছবি রাখা যাবে।" });
      return;
    }

    try {
      setUploadingKey(replaceIndex !== null ? `gal-${memberIdx}-${replaceIndex}` : `gal-add-${memberIdx}`);
      setNotice({ type: "info", text: "⏳ স্টোরি ছবি আপলোড হচ্ছে..." });

      if (replaceIndex !== null) {
        const url = await uploadToCloudinary(fileList[0]);
        setAboutUs((prev) => ({
          ...prev,
          teamMembers: prev.teamMembers.map((m, i) => {
            if (i !== memberIdx) return m;
            const nextGal = [...(m.gallery || [])];
            nextGal[replaceIndex] = { ...nextGal[replaceIndex], image: url };
            return { ...m, gallery: nextGal };
          }),
        }));
      } else {
        const remainingSlots = Math.max(0, 5 - currentGallery.length);
        const filesToUpload = fileList.slice(0, remainingSlots);
        const uploadedUrls = [];
        for (const f of filesToUpload) {
          uploadedUrls.push(await uploadToCloudinary(f));
        }
        setAboutUs((prev) => ({
          ...prev,
          teamMembers: prev.teamMembers.map((m, i) => {
            if (i !== memberIdx) return m;
            const additions = uploadedUrls.map((url, k) => ({
              id: `g-${Date.now()}-${k}`,
              image: url,
              caption: "",
              story: "",
            }));
            return { ...m, gallery: [...(m.gallery || []), ...additions].slice(0, 5) };
          }),
        }));
      }

      setNotice({ type: "success", text: "✅ স্টোরি ছবি আপলোড সম্পন্ন! নিচে ছবির গল্প লিখে Save করুন।" });
    } catch (err) {
      setNotice({ type: "error", text: "আপলোড ব্যর্থ: " + err.message });
    } finally {
      setUploadingKey("");
    }
  };

  const updateGalleryItem = (memberIdx, gIdx, field, val) => {
    setAboutUs((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m, i) => {
        if (i !== memberIdx) return m;
        const nextGal = (m.gallery || []).map((g, gi) => (gi === gIdx ? { ...g, [field]: val } : g));
        return { ...m, gallery: nextGal };
      }),
    }));
  };

  const removeGalleryItem = (memberIdx, gIdx) => {
    setAboutUs((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m, i) => {
        if (i !== memberIdx) return m;
        return { ...m, gallery: (m.gallery || []).filter((_, gi) => gi !== gIdx) };
      }),
    }));
  };

  const addGallerySlot = (memberIdx) => {
    const cur = members[memberIdx]?.gallery || [];
    if (cur.length >= 5) return;
    setAboutUs((prev) => ({
      ...prev,
      teamMembers: prev.teamMembers.map((m, i) => {
        if (i !== memberIdx) return m;
        return {
          ...m,
          gallery: [...(m.gallery || []), { id: `g-${Date.now()}`, image: "", caption: "", story: "" }],
        };
      }),
    }));
  };

  const handleHeroImageUpload = async (file) => {
    if (!file || !file.type.startsWith("image/")) {
      setNotice({ type: "error", text: "শুধুমাত্র JPG / PNG / WEBP ছবি আপলোড করুন।" });
      return;
    }
    try {
      setUploadingKey("hero-image");
      setNotice({ type: "info", text: "⏳ Hero Brand Story ছবি আপলোড হচ্ছে..." });
      const url = await uploadToCloudinary(file);
      setAboutUs((prev) => ({ ...prev, heroImage: url }));
      setNotice({ type: "success", text: "✅ Hero ছবি আপলোড সম্পন্ন! লাইভ করতে Save বাটনে চাপ দিন।" });
    } catch (err) {
      setNotice({ type: "error", text: "আপলোড ব্যর্থ: " + err.message });
    } finally {
      setUploadingKey("");
    }
  };

  const updateJourneyField = (jIdx, field, val) => {
    setAboutUs((prev) => ({
      ...prev,
      journey: (prev.journey || []).map((j, idx) => (idx === jIdx ? { ...j, [field]: val } : j)),
    }));
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setNotice(null);
      const res = await fetch(`${API_BASE_URL}/api/settings`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ aboutUs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "সেভ ব্যর্থ হয়েছে");
      if (onUpdateSettings) onUpdateSettings(data);
      setNotice({ type: "success", text: "✅ About Us ও ৪ জন মেম্বারের সব তথ্য ও ছবির গল্প সেভ ও লাইভ হয়ে গেছে!" });
    } catch (err) {
      setNotice({ type: "error", text: "সেভ হয়নি: " + err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Top Bar */}
      <div
        style={{
          background: "linear-gradient(135deg, #fff1f2 0%, #ffffff 100%)",
          border: "1.5px solid #fecdd3",
          borderRadius: 16,
          padding: "18px 22px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: "#be123c" }}>
            👥 About Us & ৪ মেম্বারের প্রোফাইল + ফটো স্টোরি ম্যানেজার
          </h2>
          <p style={{ margin: "3px 0 0", fontSize: 12.5, color: "#475569" }}>
            ব্র্যান্ড স্টোরি, ৪ জন মেম্বারের বিস্তারিত, ব্যক্তিগত গল্প এবং প্রত্যেকের ৪–৫টি ছবি ও ছবির নিচের ছোট গল্প এখান থেকে আপলোড/এডিট করুন
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link
            href="/about-us"
            target="_blank"
            style={{
              background: "#fff",
              color: "#be123c",
              border: "1.5px solid #fecdd3",
              padding: "9px 16px",
              borderRadius: 10,
              fontSize: 12.5,
              fontWeight: 800,
              textDecoration: "none",
            }}
          >
            👁️ লাইভ /about-us পেজ দেখুন
          </Link>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            style={{
              background: "linear-gradient(135deg, #e11d48, #be123c)",
              color: "#fff",
              border: "none",
              padding: "10px 22px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 900,
              cursor: saving ? "not-allowed" : "pointer",
              boxShadow: "0 4px 14px rgba(190, 18, 60, 0.25)",
            }}
          >
            {saving ? "সেভ হচ্ছে..." : "💾 সব তথ্য সেভ করুন"}
          </button>
        </div>
      </div>

      {notice && (
        <div
          style={{
            padding: "11px 16px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 700,
            background: notice.type === "error" ? "#fef2f2" : notice.type === "info" ? "#eff6ff" : "#f0fdf4",
            color: notice.type === "error" ? "#b91c1c" : notice.type === "info" ? "#1d4ed8" : "#15803d",
            border: `1px solid ${notice.type === "error" ? "#fecaca" : notice.type === "info" ? "#bfdbfe" : "#bbf7d0"}`,
          }}
        >
          {notice.text}
        </div>
      )}

      {/* Brand Story Card */}
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 18 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 900, color: "#0f172a" }}>
          🌸 LIORA-র মূল ব্র্যান্ড স্টোরি, Hero Image ও তথ্য
        </h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12, marginBottom: 12, alignItems: "center", background: "#fff9fa", border: "1px solid #fecdd3", borderRadius: 12, padding: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 96, height: 72, borderRadius: 10, overflow: "hidden", border: "1px solid #e8b8c5", background: "#fcecef", flexShrink: 0 }}>
              {aboutUs.heroImage ? (
                <img src={getImageUrl(aboutUs.heroImage)} alt="Hero Story" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              ) : null}
            </div>
            <div>
              <label style={{ display: "inline-block", background: "#800F35", color: "#fff", padding: "6px 12px", borderRadius: 8, fontSize: 11.5, fontWeight: 800, cursor: "pointer" }}>
                {uploadingKey === "hero-image" ? "⏳ আপলোড হচ্ছে..." : "🖼️ Hero Image আপলোড"}
                <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => handleHeroImageUpload(e.target.files?.[0])} />
              </label>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>অথবা ডিফল্ট: /images/about-hero-story.jpg</div>
            </div>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>Hero ট্যাগলাইন (Eyebrow)</label>
            <input
              type="text"
              value={aboutUs.heroTagline || ""}
              onChange={(e) => setAboutUs({ ...aboutUs, heroTagline: e.target.value })}
              placeholder="Our Story · সৌন্দর্যের যাত্রা"
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
            />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginBottom: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>হেডলাইন (Headline)</label>
            <input
              type="text"
              value={aboutUs.headline || ""}
              onChange={(e) => setAboutUs({ ...aboutUs, headline: e.target.value })}
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>অফিস / হাব ঠিকানা</label>
            <input
              type="text"
              value={aboutUs.location || ""}
              onChange={(e) => setAboutUs({ ...aboutUs, location: e.target.value })}
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
            />
          </div>
        </div>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>আমাদের গল্প (Brand Story)</label>
          <textarea
            rows={3}
            value={aboutUs.story || ""}
            onChange={(e) => setAboutUs({ ...aboutUs, story: e.target.value })}
            style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
          />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>মিশন (Mission)</label>
            <textarea
              rows={2}
              value={aboutUs.mission || ""}
              onChange={(e) => setAboutUs({ ...aboutUs, mission: e.target.value })}
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
            />
          </div>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>ভিশন (Vision)</label>
            <textarea
              rows={2}
              value={aboutUs.vision || ""}
              onChange={(e) => setAboutUs({ ...aboutUs, vision: e.target.value })}
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
            />
          </div>
        </div>
      </div>

      {/* Member Selector Tabs */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {members.map((m, idx) => {
          const isAct = activeMemberIdx === idx;
          return (
            <button
              key={m.id || idx}
              type="button"
              onClick={() => setActiveMemberIdx(idx)}
              style={{
                padding: "9px 16px",
                borderRadius: 12,
                border: isAct ? "2px solid #be123c" : "1px solid #cbd5e1",
                background: isAct ? "#be123c" : "#fff",
                color: isAct ? "#fff" : "#334155",
                fontSize: 12.5,
                fontWeight: 800,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <span>👤 {idx + 1}. {m.name || `Member ${idx + 1}`}</span>
              <span
                style={{
                  fontSize: 10.5,
                  background: isAct ? "rgba(255,255,255,0.22)" : "#fff1f2",
                  color: isAct ? "#fff" : "#be123c",
                  padding: "1px 7px",
                  borderRadius: 10,
                }}
              >
                {(m.gallery || []).filter((g) => g.image).length}/5 ছবি
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Member Editor */}
      {activeMember && (
        <div style={{ background: "#fff", border: "1.5px solid #fecdd3", borderRadius: 16, padding: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 18, marginBottom: 18 }}>
            {/* Avatar Upload */}
            <div style={{ background: "#fff1f2", border: "1px solid #fecdd3", borderRadius: 14, padding: 16, textAlign: "center" }}>
              <div style={{ width: 120, height: 120, margin: "0 auto 10px", borderRadius: "50%", overflow: "hidden", border: "3px solid #be123c", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {activeMember.avatar ? (
                  <img src={getImageUrl(activeMember.avatar)} alt={activeMember.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                ) : (
                  <span style={{ fontSize: 42 }}>👤</span>
                )}
              </div>
              <label
                style={{
                  display: "inline-block",
                  background: "#be123c",
                  color: "#fff",
                  padding: "7px 14px",
                  borderRadius: 8,
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                {uploadingKey === `avatar-${activeMemberIdx}` ? "⏳ আপলোড হচ্ছে..." : "📷 প্রোফাইল ছবি আপলোড"}
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={(e) => handleAvatarUpload(activeMemberIdx, e.target.files?.[0])}
                />
              </label>
              <div style={{ fontSize: 11, color: "#64748b", marginTop: 6 }}>অথবা সরাসরি Image URL দিন:</div>
              <input
                type="text"
                placeholder="https://..."
                value={activeMember.avatar || ""}
                onChange={(e) => updateMemberField(activeMemberIdx, "avatar", e.target.value)}
                style={{ width: "100%", marginTop: 4, padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 11.5, boxSizing: "border-box" }}
              />
            </div>

            {/* Basic Details & Personal Story */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>সদস্যের নাম *</label>
                  <input
                    type="text"
                    value={activeMember.name || ""}
                    onChange={(e) => updateMemberField(activeMemberIdx, "name", e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>পদবি / দায়িত্ব (Role) *</label>
                  <input
                    type="text"
                    value={activeMember.role || ""}
                    onChange={(e) => updateMemberField(activeMemberIdx, "role", e.target.value)}
                    style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                  />
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 4 }}>কার্ডের ১-লাইনের কথা (Quote / Tagline)</label>
                <input
                  type="text"
                  value={activeMember.tagline || ""}
                  onChange={(e) => updateMemberField(activeMemberIdx, "tagline", e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 12, fontWeight: 800, color: "#be123c", marginBottom: 4 }}>📖 ব্যক্তিগত গল্প (Personal Story — ক্লিক করলে দেখাবে)</label>
                <textarea
                  rows={4}
                  placeholder="তার নিজের গল্প, কীভাবে LIORA-র সাথে যুক্ত হলেন এবং কাস্টমারদের জন্য তার প্রতিশ্রুতি..."
                  value={activeMember.personalStory || ""}
                  onChange={(e) => updateMemberField(activeMemberIdx, "personalStory", e.target.value)}
                  style={{ width: "100%", padding: "8px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13, boxSizing: "border-box" }}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#475569", marginBottom: 3 }}>LinkedIn Profile Link (SEO & Trust)</label>
                  <input
                    type="text"
                    placeholder="https://linkedin.com/in/..."
                    value={activeMember.linkedinUrl || ""}
                    onChange={(e) => updateMemberField(activeMemberIdx, "linkedinUrl", e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#475569", marginBottom: 3 }}>Facebook Link</label>
                  <input
                    type="text"
                    placeholder="https://facebook.com/..."
                    value={activeMember.facebookUrl || ""}
                    onChange={(e) => updateMemberField(activeMemberIdx, "facebookUrl", e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#475569", marginBottom: 3 }}>Instagram Link</label>
                  <input
                    type="text"
                    placeholder="https://instagram.com/..."
                    value={activeMember.instagramUrl || ""}
                    onChange={(e) => updateMemberField(activeMemberIdx, "instagramUrl", e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: 11.5, fontWeight: 700, color: "#475569", marginBottom: 3 }}>Phone (ঐচ্ছিক)</label>
                  <input
                    type="text"
                    placeholder="01XXXXXXXXX"
                    value={activeMember.phone || ""}
                    onChange={(e) => updateMemberField(activeMemberIdx, "phone", e.target.value)}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12, boxSizing: "border-box" }}
                  />
                </div>
              </div>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 800, color: "#800F35", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={!!activeMember.isFounder}
                  onChange={(e) => updateMemberField(activeMemberIdx, "isFounder", e.target.checked)}
                />
                👑 এই সদস্যকে Founder হিসেবে আলাদা গুরুত্ব দিয়ে হাইলাইট করুন
              </label>
            </div>
          </div>

          {/* 4-5 Photo Stories Gallery Editor */}
          <div style={{ borderTop: "1.5px dashed #fecdd3", paddingTop: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div>
                <h4 style={{ margin: 0, fontSize: 14.5, fontWeight: 900, color: "#0f172a" }}>
                  📸 {activeMember.name}-এর ফটো ও ছোট গল্প গ্যালারি ({(activeMember.gallery || []).length}/5)
                </h4>
                <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#64748b" }}>
                  প্রতিটি সদস্যের ৪–৫টি ছবি আপলোড করুন এবং প্রতিটি ছবির নিচে ছোট একটি গল্প লিখুন
                </p>
              </div>
              {(activeMember.gallery || []).length < 5 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <label
                    style={{
                      background: "#0f172a",
                      color: "#fff",
                      padding: "7px 14px",
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    {uploadingKey === `gal-add-${activeMemberIdx}` ? "⏳ আপলোড হচ্ছে..." : "➕ একসাথে ছবি আপলোড করুন"}
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={(e) => handleGalleryUpload(activeMemberIdx, e.target.files, null)}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => addGallerySlot(activeMemberIdx)}
                    style={{ background: "#fff1f2", color: "#be123c", border: "1px solid #fecdd3", padding: "7px 12px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer" }}
                  >
                    + খালি কার্ড যোগ
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
              {(activeMember.gallery || []).map((g, gIdx) => (
                <div key={g.id || gIdx} style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ position: "relative", height: 150, background: "#e2e8f0", borderRadius: 8, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {g.image ? (
                      <img src={getImageUrl(g.image)} alt={g.caption || "Moment"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <span style={{ fontSize: 12, color: "#64748b", fontWeight: 700 }}>🖼️ ছবি #{gIdx + 1} নেই</span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeGalleryItem(activeMemberIdx, gIdx)}
                      style={{ position: "absolute", top: 6, right: 6, background: "rgba(220,38,38,0.9)", color: "#fff", border: "none", borderRadius: 6, padding: "2px 7px", fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                    >
                      🗑️
                    </button>
                  </div>

                  <label style={{ background: "#fff", border: "1px solid #cbd5e1", textAlign: "center", padding: "5px 8px", borderRadius: 6, fontSize: 11.5, fontWeight: 800, cursor: "pointer", color: "#0f172a" }}>
                    {uploadingKey === `gal-${activeMemberIdx}-${gIdx}` ? "⏳ আপলোড হচ্ছে..." : "📤 ছবি বদলান / আপলোড"}
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={(e) => handleGalleryUpload(activeMemberIdx, e.target.files, gIdx)}
                    />
                  </label>

                  <input
                    type="text"
                    placeholder="ছবির শিরোনাম (যেমন: প্রথম শিপমেন্ট)"
                    value={g.caption || ""}
                    onChange={(e) => updateGalleryItem(activeMemberIdx, gIdx, "caption", e.target.value)}
                    style={{ width: "100%", padding: "6px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12, fontWeight: 700, boxSizing: "border-box" }}
                  />
                  <textarea
                    rows={2}
                    placeholder="ছবির নিচের ছোট গল্প লিখুন..."
                    value={g.story || ""}
                    onChange={(e) => updateGalleryItem(activeMemberIdx, gIdx, "story", e.target.value)}
                    style={{ width: "100%", padding: "6px 9px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5, boxSizing: "border-box" }}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Journey Milestones Editor */}
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 18 }}>
        <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 900, color: "#0f172a" }}>
          🚀 05 · Our Journey — ব্র্যান্ডের পথচলার ধাপসমূহ
        </h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
          {(aboutUs.journey || []).map((j, jIdx) => (
            <div key={j.id || jIdx} style={{ background: "#fff9fa", border: "1px solid #e8b8c5", borderRadius: 12, padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  value={j.step || ""}
                  onChange={(e) => updateJourneyField(jIdx, "step", e.target.value)}
                  placeholder="01"
                  style={{ width: 48, padding: "5px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12, fontWeight: 800 }}
                />
                <input
                  type="text"
                  value={j.year || ""}
                  onChange={(e) => updateJourneyField(jIdx, "year", e.target.value)}
                  placeholder="সময়/ধাপ"
                  style={{ flex: 1, padding: "5px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12 }}
                />
              </div>
              <input
                type="text"
                value={j.title || ""}
                onChange={(e) => updateJourneyField(jIdx, "title", e.target.value)}
                placeholder="শিরোনাম"
                style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 12.5, fontWeight: 800, boxSizing: "border-box" }}
              />
              <textarea
                rows={2}
                value={j.description || ""}
                onChange={(e) => updateJourneyField(jIdx, "description", e.target.value)}
                placeholder="বিস্তারিত বিবরণ"
                style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid #cbd5e1", fontSize: 11.5, boxSizing: "border-box" }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
