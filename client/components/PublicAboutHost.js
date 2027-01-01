"use client";

import React, { useEffect, useState } from "react";
import AboutUsExperience from "@/components/AboutUsExperience";
import FounderProfileView from "@/components/FounderProfileView";
import AboutLiveEditorHost from "@/components/AboutLiveEditorHost";
import { useAuth } from "@/components/AuthProvider";

/**
 * Renders the public About Us or Founder Profile page for visitors.
 * If the current user is an Admin (via Firebase role or jt_admin_token),
 * renders a clean Admin Edit Mode bar so they can edit any section or upload
 * photos directly on the public page itself as well as from /admin.
 */
export default function PublicAboutHost({
  aboutUs,
  brandName,
  brandSubtitle,
  viewType = "main", // 'main' | 'founder'
  founderSlug = "",
}) {
  const { isAdmin } = useAuth();
  const [hasAdminSession, setHasAdminSession] = useState(false);
  const [editMode, setEditMode] = useState(true);

  useEffect(() => {
    try {
      if (typeof window !== "undefined") {
        const tok = localStorage.getItem("jt_admin_token");
        const flag = localStorage.getItem("jt_admin_logged_in") === "true";
        const storedRole = localStorage.getItem("jt_user_role") === "admin";
        if (isAdmin || Boolean(tok) || flag || storedRole) {
          setHasAdminSession(true);
        }
      } else if (isAdmin) {
        setHasAdminSession(true);
      }
    } catch {
      setHasAdminSession(Boolean(isAdmin));
    }
  }, [isAdmin]);

  if (hasAdminSession) {
    return (
      <AboutLiveEditorHost
        initialAboutUs={aboutUs}
        brandName={brandName}
        brandSubtitle={brandSubtitle}
        initialViewMode={viewType === "founder" ? `founder:${founderSlug}` : "main"}
        showChrome={true}
        isAdminPanel={false}
        editable={editMode}
        onToggleEditable={() => setEditMode((v) => !v)}
      />
    );
  }

  if (viewType === "founder") {
    return (
      <FounderProfileView
        aboutUs={aboutUs}
        founderSlug={founderSlug}
        brandName={brandName}
        brandSubtitle={brandSubtitle}
        showChrome={true}
        editable={false}
      />
    );
  }

  return (
    <AboutUsExperience
      aboutUs={aboutUs}
      brandName={brandName}
      brandSubtitle={brandSubtitle}
      showChrome={true}
      editable={false}
    />
  );
}
