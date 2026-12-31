"use client";

import React from "react";
import AboutLiveEditorHost from "@/components/AboutLiveEditorHost";

export default function AboutTeamManager({ siteSettings, onUpdateSettings }) {
  return (
    <AboutLiveEditorHost
      initialAboutUs={siteSettings?.aboutUs || null}
      brandName={siteSettings?.brandName || "LIORA Beauty & Wear"}
      brandSubtitle={siteSettings?.brandSubtitle || "Beauty. Style. You."}
      initialViewMode="main"
      showChrome={false}
      isAdminPanel={true}
      editable={true}
      onUpdateSettings={onUpdateSettings}
    />
  );
}
