# Phase 11 — Permissions Hardening: Audit Findings & Fix

> **Date:** 2026-06-15 · **Branch:** `feat/add-task-ui`

## Audit verdict

A full audit of the enforcement chain (helper functions, RLS policies, the
`apply_schedule_edit` RPC, the server layer, and the SQL/e2e tests) found:

- **No critical privilege-escalation or data-leak gaps.** The `SECURITY DEFINER`
  RPC gates on `has_capability('edit_schedule', project_id)` before any write,
  EXECUTE is revoked from `anon`/`public`, the route runs under the user's JWT
  (not service role), internal comments are hidden from external users at SELECT
  time, and a `before update on activities` trigger (`enforce_external_progress_only`)
  blocks external users from editing anything but progress columns.
- The `role_capabilities` seed faithfully matches the Section 4.3 matrix
  (`scope='responsible'` encodes the "limited"/"scoped"/"own activities" cells).
- `supabase/tests/rls_verification.sql` proves the DB-layer rules: internal
  comments hidden, external editor can update progress on own activities, is
  blocked on duration, and affects 0 rows on non-responsible activities.

## Fixed in this phase

**UI defense layer 1 (was missing).** The client had no role awareness, so the
Edit Mode button rendered for everyone and external viewers were only stopped by
RLS-rejection toasts. Added:

- `src/lib/state/use-can-edit.ts` — `roleCanEdit()` pure predicate + `useCanEdit()`
  hook reading the user's own membership role.
- `Toolbar` now hides the Edit Mode button when `canEdit` is false; `ScheduleApp`
  wires it. Tests: `use-can-edit.test.ts`, `Toolbar.test.tsx`, and the previously
  deferred assertion in `tests/e2e/external-user.spec.ts` now checks the button is
  absent for a trade-partner viewer.

## Known latent gap (documented, not fixed — dormant code)

The intent/RPC path (`apply_schedule_edit` + `apply-schedule-edit/*`) is **dormant**
— all live client edits go direct-to-Supabase under RLS (per the Section 5 spec's
"Phase 3 server pipeline still dormant"). Within that dormant path:

- The RPC gates with `has_capability('edit_schedule', project_id)` and **no
  responsibility argument**, so scoped roles (superintendent, trade_partner_editor)
  would always get `FORBIDDEN`.
- The `setProgress` op writes only `activity_history` rows, never the
  `percent_complete`/`actual_*` columns, so progress would not persist via the RPC.

Neither is user-facing today (no UI dispatches `setProgress`, and master-activity
progress editing is not a wired feature). **If/when the intent path or
master-activity progress editing is activated, the RPC must:** (a) compute
per-activity responsibility and gate progress-only edits via `update_progress` +
`is_responsible`, and (b) actually write the progress columns (routing through the
column-guard trigger). Tracked here so it isn't silently shipped.
