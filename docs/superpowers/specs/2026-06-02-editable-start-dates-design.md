# Editable Task Start Dates (SNET constraint)

**Date:** 2026-06-02
**Status:** Approved (design)
**Branch:** continues on `feat/add-task-ui`

## Problem

This is a CPM scheduler: task start/finish dates are *computed* by the engine from
project start + duration + dependencies + calendar. There is no way to place a task
on a specific date. Real schedules are not built purely linearly — a planner needs to
say "this task starts on Aug 1" without first wiring up a dependency chain.

In CPM terms, a manual start date is a **constraint**. The codebase already has the
full constraint machinery — it is only missing a write path and a UI.

## What already exists (do not rebuild)

- `activity_constraints` table: `(id, activity_id, type constraint_type, constraint_date date, unique(activity_id))`.
- `constraint_type` enum includes `SNET` (Start No Earlier Than).
- The engine (`src/lib/schedule-engine/constraints.ts`, `forwardPass.ts`) applies `SNET`
  in the forward pass: `earlyStart = max(logicEarlyStart, constraint.date)`.
- `recalc.ts` (`buildEngineInput` / `toEngineActivity`) reads `bootstrap.constraints` and
  maps each to the engine, using `constraint_date ?? "1970-01-01"` — so a **null date is a
  no-op constraint** (1970 never wins the `max`).
- `BootstrapData.constraints: DbActivityConstraint[]` is loaded by `bootstrap.ts`.
- Realtime (`reducers.ts` `reduceConstraints`) already syncs INSERT/UPDATE/DELETE of
  constraint rows into the cache.
- RLS: `activity_constraints_insert` and `_update` are gated on `has_capability('edit_schedule')`.
  (There is **no** delete policy — see Clearing, below.)

## Goal

Let an editor set, change, or clear a task's start date inline in the Activity table.
Setting a date writes a soft `SNET` constraint; the engine reschedules the task and its
successors automatically.

## Decisions (locked)

- **Constraint type:** `SNET` only ("start no earlier than", soft). If a later-added
  predecessor pushes the task past the date, it flexes forward with no error.
- **Scope:** new *and* existing tasks — handled by one mechanism (inline date cell), since
  a new task is just an existing task immediately after creation. The create form is
  unchanged (still name + duration).
- **Layout:** inline date cell in the row, double-click to edit, mirroring the existing
  name/duration inline editors. A pin icon marks tasks with a manual start date.
- **Clearing:** sets `constraint_date = null` (a no-op constraint) via UPDATE — **not** a
  DELETE. This avoids needing a new RLS delete policy / DB migration. A proper delete +
  RLS policy is a documented future cleanup, not required for v1.

## Behavior

In **edit mode** only:
- Double-click a task's **start date** in the Activity table → a `<input type="date">`
  opens, prefilled with the current constraint date if present, else the computed
  `plannedStart`.
- Type a date + **Enter** (or blur) → writes/updates a `SNET` constraint with that date.
  The engine reschedules; the row and Gantt update; downstream tasks shift.
- Clear the field + **Enter** → sets the constraint date to null (removes the manual
  start). The pin disappears; the engine returns the task to its logic-driven date.
- **Esc** → cancels with no write.
- A **pin icon** renders next to the start date whenever the task has a constraint with a
  non-null `constraint_date`.

## Data layer

New hook **`useSetActivityStartDate(projectId)`** in `src/lib/state/mutations.ts`, mirroring
`useSaveActivity`'s direct-write + recalc-cascade + history shape:

Input: `{ activityId: string; date: string | null }`.

1. Read cache `BootstrapData`. Capture the existing constraint for `activityId` (if any).
2. Build the optimistic next state: upsert the constraint into `bootstrap.constraints`
   (type `SNET`, the given `date`). If no row exists, synthesize one with a client UUID id;
   if one exists, update its `constraint_date`.
3. `prevIndexed = runRecalc(data)`, `nextIndexed = runRecalc(optimistic)`. Set the optimistic
   cache.
4. Persist the constraint: `sb.from("activity_constraints").upsert({ activity_id, type: "SNET",
   constraint_date: date }, { onConflict: "activity_id" }).select(...).single()`.
5. On error: roll back the constraint in cache, `toast.error`, return.
6. On success: replace the optimistic constraint row with the returned row in cache;
   `markInflight(returned.id)`.
7. **Cascade**: for every activity whose `plannedStart`/`plannedFinish` changed between
   `prevIndexed` and `nextIndexed`, write the engine fields (`planned_*`, `early_*`,
   `late_*`, `total_float`, `free_float`, `is_critical`, version+1) — identical to
   `useSaveActivity`'s cascade block.
8. Write a history row: `entity_type: "activity"`, `entity_id: activityId`,
   `field: "start_constraint"`, `old_value` = prior date or null, `new_value` = date or null.

Pure helper extracted for unit testing: **`applyOptimisticConstraint(data, activityId, date, id)`**
in a new `src/lib/state/constraint-helpers.ts` — returns a new `BootstrapData` with the
constraint upserted (mirrors `applyOptimisticActivityPatch`). The `id` is used only when a
new row must be synthesized.

## UI changes

- `ActivityTable.tsx`: build `constraintsByActivity = new Map(bootstrap.constraints.map(c => [c.activity_id, c]))`
  and pass each `WbsRow` its `constraint={constraintsByActivity.get(a.id)}`.
- `WbsRow.tsx`: add a third inline-editable field — the start date. The row currently
  renders `{plannedStart} → {plannedFinish}`. Make the `plannedStart` portion double-click
  editable (in edit mode), using the same `editingField` state machine already present for
  name/duration (extend the union to include `"start"`). On commit, call
  `useSetActivityStartDate`. Render a `Pin` (lucide) icon before the date when
  `constraint?.constraint_date` is non-null. The `<input type="date">` value is the
  constraint date or the computed plannedStart; an empty submit → `date: null`.

## Testing

- **Unit (vitest)** `src/lib/state/constraint-helpers.test.ts`: `applyOptimisticConstraint`
  upserts a new constraint and updates an existing one; setting null clears the date.
- **Unit (vitest)**: a recalc test confirming that adding a `SNET` constraint with a future
  date shifts the activity's `plannedStart` to that date (reuse the `makeBootstrap` fixture
  pattern from `recalc.test.ts`).
- **Component (testing-library)** `WbsRow` (or a focused date-cell test): in edit mode,
  double-click the start date → date input appears; entering a date calls the mutation with
  `{ activityId, date }`; clearing + Enter calls it with `date: null`; the pin renders only
  when a non-null constraint is present; not editable in view mode.

## Out of scope (YAGNI)

- Other constraint types (MSO/SNLT/FNET/FNLT/MFO/ALAP) and a type picker.
- Finish-date constraints.
- Hard delete of constraint rows + the RLS delete policy migration (clearing uses null).
- Bulk date editing.
