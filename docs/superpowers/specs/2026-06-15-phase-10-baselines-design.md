# Phase 10 — Baselines & Variance (Design Spec)

> **Status:** Approved scope (user opted into full Phases 9–12).
> **Scope:** Section 2 (Baseline entity) + §5.7 (Compare to Latest Master) + Phase 10 of `docs/SCHEDULING-TOOL-PLAN.md`.
> **Date:** 2026-06-15
> **Branch:** `feat/add-task-ui`.

---

## 1. Goal

Let a scheduler **freeze a named snapshot** of the current schedule (a baseline) and then **see variance** — how far each activity's current planned dates have drifted from that baseline. This is the planned-vs-actual comparison from §2 (Baseline) and the "Compare to Latest Master" idea from §5.7, delivered as a Procore-style baseline overlay.

## 2. What already exists (do not change)

- **Schema** (`20260522143858_collaboration.sql`): `baselines (id, project_id, name, created_by, created_at)` and `baseline_activities (id, baseline_id, activity_id, name, planned_start, planned_finish, original_duration, percent_complete, created_at)`.
- **RLS** (`20260522145151_rls_policies.sql`): `select` for any member; `insert` gated by `has_capability('manage_baselines', project_id)` (org_admin / project_admin / scheduler). **No update or delete policy** → baselines are immutable, create-and-read only. The UI offers no edit/delete.

**No migrations, no new server actions, no RPCs.** Same client-side-CRUD-under-RLS posture as Phases 4 and 9.

## 3. Architecture

### 3.1 Types (`src/lib/schedule/types.ts`)

```ts
export interface DbBaseline {
  id: string; project_id: string; name: string;
  created_by: string; created_at: string;
}
export interface DbBaselineActivity {
  id: string; baseline_id: string; activity_id: string; name: string;
  planned_start: string | null; planned_finish: string | null;
  original_duration: number; percent_complete: number;
}
```
Add `baselines: DbBaseline[]` and `baselineActivities: DbBaselineActivity[]` to `BootstrapData`.

### 3.2 Bootstrap (`src/lib/schedule/bootstrap.ts`)

Add two parallel fetches: all `baselines` for the project, and all `baseline_activities` whose `baseline_id` is in those baselines (or filtered by project via the join). Keep `created_at` order.

### 3.3 Variance helper (`src/lib/state/variance.ts`, pure + unit-tested)

```ts
export interface ActivityVariance {
  startVarianceDays: number;   // current plannedStart − baseline planned_start (calendar days; + = slipped later)
  finishVarianceDays: number;  // current plannedFinish − baseline planned_finish
  isNew: boolean;              // activity not present in the baseline
}
export function computeVariance(
  indexed: IndexedResult,
  baselineActivities: DbBaselineActivity[],
): Map<string, ActivityVariance>
```
Uses `isoDiffDays(baseline, current)` from Gantt `layout.ts`. Activities present in the engine result but absent from the baseline are flagged `isNew` with `0`/`0` variance. Baseline rows whose activity no longer exists are ignored.

### 3.4 Snapshot builder (`src/lib/state/baseline-snapshot.ts`, pure + unit-tested)

```ts
export function buildBaselineActivityRows(
  baselineId: string,
  bootstrap: BootstrapData,
  indexed: IndexedResult,
): Omit<DbBaselineActivity, "id">[]
```
One row per alive task/milestone activity, freezing engine-computed `plannedStart`/`plannedFinish` (falling back to the cached `planned_start`/`planned_finish`), `original_duration`, and `percent_complete`. Extracted pure so the mutation stays thin and the snapshot is directly testable.

### 3.5 Mutation (`src/lib/state/mutations.ts`)

`useCreateBaseline(projectId)` — mirrors `useCreateLookahead`:
1. Read bootstrap from cache + authed user.
2. Insert `baselines` row (`project_id`, `name`, `created_by`) → get id.
3. `buildBaselineActivityRows(id, bootstrap, indexed)` → bulk-insert `baseline_activities`.
4. Optimistically patch cache (`baselines`, `baselineActivities`); roll back + toast on error.

No update/delete hooks (RLS forbids; baselines are immutable).

### 3.6 UI state (`src/lib/state/ui-store.ts`)

Add `baselineId: string | null` (the baseline currently being compared against; `null` = no overlay) and `setBaselineId(id)`. Reset to `null` in `initialState`.

### 3.7 Toolbar (`src/components/schedule/Toolbar.tsx` + new `BaselineControl.tsx`)

A `BaselineControl` rendered in the toolbar `right` slot:
- A `<select>` listing project baselines + an "(off)" option → sets `baselineId`.
- A **"Save baseline"** button → opens a tiny name prompt (reuse the modal pattern from `NewLookaheadModal`, or a minimal inline input) → `useCreateBaseline`. Visible only when the user can manage baselines; RLS rejection surfaces as a toast otherwise (UI does not hard-gate, matching the Phase 9 posture).

### 3.8 Gantt overlay (`GanttChart.tsx` + `GanttBar.tsx`)

When `baselineId` is set, render a thin, muted **baseline ghost bar** (e.g. `h-1.5`, slate-300) directly under each activity's main bar, positioned with `barRect` using the baseline activity's `planned_start`/`planned_finish`. Activities with no baseline row get no ghost. This is the visual variance cue.

### 3.9 List variance columns (`ListView.tsx`)

When `baselineId` is set, append **"Start Δ"** and **"Finish Δ"** columns showing `+N` / `−N` days (green if ≤ 0, red if > 0), `—` for new activities. Hidden when no baseline selected.

## 4. Testing

| File | Coverage |
|---|---|
| `src/lib/state/variance.test.ts` | slip later (+), pull earlier (−), exact match (0), new activity flagged, baseline row for deleted activity ignored. |
| `src/lib/state/baseline-snapshot.test.ts` | one row per alive task/milestone; summaries/deleted excluded; freezes engine dates; falls back to cached dates when no engine result. |
| `src/lib/state/mutations.baseline.test.ts` | `useCreateBaseline` optimistic insert + rollback + RLS-reject toast (mirrors `mutations.lookahead.test.ts`). |
| `src/components/schedule/BaselineControl.test.tsx` | selector sets `baselineId`; Save triggers the create mutation with the typed name. |

## 5. Out of scope (v2)

- Baseline-vs-baseline comparison (only current-vs-one-baseline in v1).
- Variance in the Calendar view (Gantt + List only).
- Duration / % complete variance columns (date variance only for v1).
- Deleting/renaming baselines (RLS forbids; immutable by design).
- History/feed entries for baseline creation.

## 6. File summary

**New:** `src/lib/state/variance.ts` (+test), `src/lib/state/baseline-snapshot.ts` (+test), `src/lib/state/mutations.baseline.test.ts`, `src/components/schedule/BaselineControl.tsx` (+test).
**Modified:** `types.ts` (2 interfaces + 2 BootstrapData fields), `bootstrap.ts` (2 fetches), `mutations.ts` (1 hook + cache-patch helper), `ui-store.ts` (baselineId), `Toolbar.tsx` (mount BaselineControl), `GanttChart.tsx`/`GanttBar.tsx` (ghost bar), `ListView.tsx` (2 columns).
