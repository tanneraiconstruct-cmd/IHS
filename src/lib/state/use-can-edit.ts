"use client";

import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Project roles permitted to enter Edit Mode at all (Section 4.3 "Enter Edit
 * Mode" row). Trade-partner editors and superintendents enter a *scoped* edit
 * mode — their individual writes are further gated by RLS to their own
 * responsible activities. Viewers cannot enter Edit Mode.
 */
const EDIT_ROLES = new Set([
  "org_admin",
  "project_admin",
  "scheduler",
  "project_manager",
  "superintendent",
  "trade_partner_editor",
]);

/** Pure predicate so the role→edit mapping is unit-testable without Supabase. */
export function roleCanEdit(role: string | null | undefined): boolean {
  return role != null && EDIT_ROLES.has(role);
}

/**
 * UI defense layer (Section 4.1): hide Edit Mode for roles that can't use it.
 * Reads the current user's own membership row (allowed by `memberships_select`
 * RLS). RLS + the column-guard trigger remain the authoritative enforcement;
 * this is purely the UI affordance gate. Defaults to false until resolved.
 */
export function useCanEdit(projectId: string): boolean {
  const [canEdit, setCanEdit] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const sb = createSupabaseBrowserClient();
    void (async () => {
      const { data: { user } } = await sb.auth.getUser();
      if (!user || cancelled) return;
      const { data } = await sb
        .from("memberships")
        .select("role")
        .eq("project_id", projectId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!cancelled) setCanEdit(roleCanEdit(data?.role));
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  return canEdit;
}
