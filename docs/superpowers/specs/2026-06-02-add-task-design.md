# Add Task — Inline quick-add in the Activity table

**Date:** 2026-06-02
**Status:** Approved (design)

## Problem

The scheduling tool can edit, delete, and link activities, but there is **no way to
create a new activity through the UI**. The backend is fully capable (validated
`CreateActivityOp`, schedule engine, RPC), but no front-end control exists. Users
cannot build a schedule from scratch — they can only modify the seeded activities.

This feature adds the ability to create a new task (e.g. "Demob") directly in the UI.

## Goal

Let an editor add a new task to a WBS group inline, in a few keystrokes, so real
schedules can be built in the tool.

## Approach

Match the **existing client mutation pattern**, not the `/api/schedule/apply`
pipeline. The current UI (`useSaveActivity`, `useInsertDependency`,
`useDeleteActivity` in `src/lib/state/mutations.ts`) writes **directly to Supabase
via the browser client** with optimistic cache updates, a client-side recalc engine
(`runRecalc`), cascade writes of engine-shifted dates, and `activity_history` rows.
The new create path follows the same shape for consistency.

## UX

A faint **`+ Add task`** row at the bottom of each WBS group's children in the left
Activity table (`ActivityTable`), shown **only in edit mode** (`mode === "edit"`,
the existing `canEdit` gate).

Interaction:
- Click `+ Add task` → a **draft row** appears: an autofocused **name** input plus a
  small **duration** input (default `1`).
- **Enter** (or blur with a non-empty trimmed name) → creates the task.
- **Esc**, or a blank/whitespace-only name → discards the draft. **Nothing is
  written** (no junk rows).
- **Tab** moves focus name → duration.
- The new task is created as type `task`, with the entered duration, **attached to
  that group's `wbs_node_id`**, using the project's default calendar.

Draft state is local to the add-row component; only one group can be in "adding"
state at a time is **not** required — each group's add-row manages its own local
draft independently.

## Data layer

New hook **`useCreateActivity(projectId)`** in `src/lib/state/mutations.ts`, mirroring
`useInsertDependency` / `useSaveActivity`:

Insert payload into `activities`:
- `project_id`
- `wbs_node_id` (the clicked group's node)
- `name` (trimmed)
- `activity_type: "task"`
- `original_duration: n`, `remaining_duration: n`
- `percent_complete: 0`
- `calendar_id`: the project's default calendar id (from `BootstrapData`)
- `version`: initial version consistent with how other rows start

On success:
1. Insert via `sb.from("activities").insert(payload).select(ACTIVITY_SELECT).single()`.
2. Add the returned row to the React Query cache (`["schedule", projectId]`).
3. `markInflight(id)` so the realtime echo is ignored.
4. Run the same **`runRecalc` + cascade-write** logic `useSaveActivity` uses: persist
   the new activity's engine-computed fields (`planned_start/finish`,
   `early/late_start/finish`, `total_float`, `free_float`, `is_critical`) and any
   sibling activities whose dates shifted, bumping their `version`.
5. Write an `activity_history` row: `entity_type: "activity"`, `field: "created"`,
   `old_value: null`, `new_value: name` (visibility derived from
   `project.comment_visibility_default`, as the other mutations do).

On error: `toast.error(...)`, no cache mutation.

## Components

- New **`AddTaskRow`** component under `src/components/schedule/ActivityTable/`.
  Renders the `+ Add task` affordance and the draft inputs; owns its local draft
  state; calls `useCreateActivity`.
- **`ActivityTable`** loops an `AddTaskRow` in per group (after that group's
  activity rows). The exact insertion point depends on the existing `TreeRow`
  flattening in `ActivityTable/utils.ts` — the add-row is keyed to the group's
  `wbs_node_id`.
- **`WbsRow`** is left unchanged.

## Permissions

- The `+ Add task` affordance renders only when `mode === "edit"`.
- RLS `activities_insert ... with check (has_capability('edit_schedule', project_id))`
  is the server backstop. The scheduler role has this capability.

## Testing

- **Unit (vitest)** in `src/lib/state/`: `useCreateActivity` inserts the correct
  payload, adds the row to cache, and writes computed dates + a `created` history
  row. Follow the existing mutation test style.
- **Component (testing-library)**: `+ Add task` is visible in edit mode and hidden in
  view mode; clicking reveals the draft; **Enter** triggers create with the typed
  name/duration; **Esc** cancels with no mutation call.

## Out of scope (YAGNI — possible follow-ups)

- Creating WBS groups.
- Milestone creation (task-only for v1).
- Choosing calendar / responsible company / activity type at creation.
- Drag-reordering activities.
