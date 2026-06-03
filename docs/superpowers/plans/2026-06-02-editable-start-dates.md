# Editable Task Start Dates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an editor set/change/clear a task's start date inline in the Activity table; setting a date writes a soft `SNET` constraint and the engine reschedules.

**Architecture:** Reuse the existing constraint machinery (engine, realtime, bootstrap, RLS). Add a direct-Supabase-write mutation (`useSetActivityStartDate`) that upserts an `activity_constraints` row and cascade-writes engine-shifted dates, modeled exactly on `useSaveActivity`. Display is already recalc-driven (`runRecalc` over the cached bootstrap), so an optimistic constraint change updates the UI immediately. Clearing sets `constraint_date = null` (a no-op constraint) — no DB/RLS migration.

**Tech Stack:** Next.js 16, React 19, TanStack Query v5, Zustand, `@supabase/ssr`, Vitest + Testing Library.

---

## File Structure

- `src/lib/state/constraint-helpers.ts` — **new**. Pure `applyOptimisticConstraint(data, activityId, date, id)`.
- `src/lib/state/constraint-helpers.test.ts` — **new**. Unit tests.
- `src/lib/state/recalc.snet.test.ts` — **new**. Engine-integration test: a SNET date shifts `plannedStart`.
- `src/lib/state/mutations.ts` — **modify**. Add `useSetActivityStartDate(projectId)`.
- `src/components/schedule/ActivityTable/ActivityTable.tsx` — **modify**. Pass each row its constraint.
- `src/components/schedule/ActivityTable/WbsRow.tsx` — **modify**. Inline start-date editor + pin icon.
- `src/components/schedule/ActivityTable/WbsRow.test.tsx` — **new**. Component test for the date cell.

---

## Task 1: `applyOptimisticConstraint` pure helper

**Files:**
- Create: `src/lib/state/constraint-helpers.ts`
- Test: `src/lib/state/constraint-helpers.test.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/state/constraint-helpers.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { applyOptimisticConstraint } from "./constraint-helpers";
import type { BootstrapData, DbActivityConstraint } from "@/lib/schedule/types";

const projectId = "70000000-0000-0000-0000-000000000000";

function makeData(constraints: DbActivityConstraint[] = []): BootstrapData {
  return {
    project: {
      id: projectId, name: "P", number: null, project_start: "2026-05-04",
      data_date: null, default_calendar_id: "cal", critical_float_threshold: 0,
      comment_visibility_default: "internal",
    },
    calendars: [], calendarExceptions: [], wbsNodes: [], activities: [],
    dependencies: [], constraints, comments: [], history: [],
    lookaheads: [], lookaheadTasks: [], users: {},
  };
}

describe("applyOptimisticConstraint", () => {
  it("adds a new SNET constraint when none exists for the activity", () => {
    const next = applyOptimisticConstraint(makeData(), "act-1", "2026-08-01", "c-new");
    expect(next.constraints).toHaveLength(1);
    expect(next.constraints[0]).toMatchObject({
      id: "c-new", project_id: projectId, activity_id: "act-1",
      type: "SNET", constraint_date: "2026-08-01",
    });
  });

  it("updates the date of an existing constraint, preserving its id", () => {
    const existing: DbActivityConstraint = {
      id: "c-1", project_id: projectId, activity_id: "act-1",
      type: "SNET", constraint_date: "2026-08-01",
    };
    const next = applyOptimisticConstraint(makeData([existing]), "act-1", "2026-09-15", "ignored");
    expect(next.constraints).toHaveLength(1);
    expect(next.constraints[0]).toMatchObject({ id: "c-1", constraint_date: "2026-09-15" });
  });

  it("sets constraint_date to null when clearing", () => {
    const existing: DbActivityConstraint = {
      id: "c-1", project_id: projectId, activity_id: "act-1",
      type: "SNET", constraint_date: "2026-08-01",
    };
    const next = applyOptimisticConstraint(makeData([existing]), "act-1", null, "ignored");
    expect(next.constraints[0]).toMatchObject({ id: "c-1", constraint_date: null });
  });

  it("does not mutate the input array", () => {
    const data = makeData();
    applyOptimisticConstraint(data, "act-1", "2026-08-01", "c-new");
    expect(data.constraints).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/lib/state/constraint-helpers.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write the implementation**

Create `src/lib/state/constraint-helpers.ts`:

```ts
import type { BootstrapData, DbActivityConstraint } from "@/lib/schedule/types";

/**
 * Return a new BootstrapData with a SNET constraint for `activityId` upserted to
 * `date` (null = no-op constraint, i.e. cleared). If a constraint row already
 * exists for the activity, its id is preserved and only the date changes;
 * otherwise a new row is created with id `id`. Pure: input is not mutated.
 */
export function applyOptimisticConstraint(
  data: BootstrapData,
  activityId: string,
  date: string | null,
  id: string,
): BootstrapData {
  const existing = data.constraints.find((c) => c.activity_id === activityId);
  if (existing) {
    return {
      ...data,
      constraints: data.constraints.map((c) =>
        c.activity_id === activityId ? { ...c, type: "SNET", constraint_date: date } : c,
      ),
    };
  }
  const row: DbActivityConstraint = {
    id,
    project_id: data.project.id,
    activity_id: activityId,
    type: "SNET",
    constraint_date: date,
  };
  return { ...data, constraints: [...data.constraints, row] };
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `npx vitest run src/lib/state/constraint-helpers.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/state/constraint-helpers.ts src/lib/state/constraint-helpers.test.ts
git commit -m "feat: add applyOptimisticConstraint pure helper"
```

---

## Task 2: Engine-integration test — SNET shifts plannedStart

Proves the existing engine honors a SNET constraint written through `bootstrap.constraints`. No production code in this task — it locks in the behavior the feature relies on.

**Files:**
- Test: `src/lib/state/recalc.snet.test.ts`

- [ ] **Step 1: Write the test**

Create `src/lib/state/recalc.snet.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { runRecalc } from "./recalc";
import { applyOptimisticConstraint } from "./constraint-helpers";
import type { BootstrapData } from "@/lib/schedule/types";

const calendarId = "11111111-1111-1111-1111-111111111111";
const projectId = "70000000-0000-0000-0000-000000000000";

function makeBootstrap(): BootstrapData {
  return {
    project: {
      id: projectId, name: "P", number: null, project_start: "2026-05-04",
      data_date: null, default_calendar_id: calendarId, critical_float_threshold: 0,
      comment_visibility_default: "internal",
    },
    calendars: [
      { id: calendarId, project_id: projectId, name: "Standard 5-Day", working_weekdays: [1, 2, 3, 4, 5], is_default: true },
    ],
    calendarExceptions: [],
    wbsNodes: [],
    activities: [
      {
        id: "act-A", project_id: projectId, wbs_node_id: null, name: "A",
        activity_type: "task", original_duration: 3, remaining_duration: 3,
        calendar_id: null, actual_start: null, actual_finish: null,
        percent_complete: 0, responsible_company_id: null,
        early_start: null, early_finish: null, late_start: null, late_finish: null,
        planned_start: null, planned_finish: null, total_float: null, free_float: null,
        is_critical: false, version: 1, deleted_at: null,
      },
    ],
    dependencies: [],
    constraints: [], comments: [], history: [], lookaheads: [], lookaheadTasks: [], users: {},
  };
}

describe("SNET constraint via recalc", () => {
  it("with no constraint, the task starts at project start", () => {
    const r = runRecalc(makeBootstrap()).byActivity.get("act-A");
    expect(r?.plannedStart).toBe("2026-05-04");
  });

  it("a SNET date pushes plannedStart to that date", () => {
    const withC = applyOptimisticConstraint(makeBootstrap(), "act-A", "2026-08-03", "c-1");
    const r = runRecalc(withC).byActivity.get("act-A");
    // 2026-08-03 is a Monday; SNET clamps the early start to it.
    expect(r?.plannedStart).toBe("2026-08-03");
  });

  it("a null SNET date (cleared) is a no-op — back to project start", () => {
    const cleared = applyOptimisticConstraint(makeBootstrap(), "act-A", null, "c-1");
    const r = runRecalc(cleared).byActivity.get("act-A");
    expect(r?.plannedStart).toBe("2026-05-04");
  });
});
```

- [ ] **Step 2: Run the test**

Run: `npx vitest run src/lib/state/recalc.snet.test.ts`
Expected: PASS. If the SNET date literal does not land on a working day and the engine nudges it to the next working day, adjust the expected value to the engine's real output (read the received value; the engine is the source of truth). Pick a Monday like `2026-08-03` to avoid weekend nudging.

- [ ] **Step 3: Commit**

```bash
git add src/lib/state/recalc.snet.test.ts
git commit -m "test: lock in SNET constraint reschedules plannedStart via recalc"
```

---

## Task 3: `useSetActivityStartDate` mutation hook

Modeled on `useSaveActivity` (same cascade + history pattern), but the primary write is an `activity_constraints` upsert.

**Files:**
- Modify: `src/lib/state/mutations.ts`

- [ ] **Step 1: Add imports + a constraint select constant**

At the top of `src/lib/state/mutations.ts`, add to the existing type import from `@/lib/schedule/types` the type `DbActivityConstraint` (it is currently not imported — add it to the existing import list alongside `DbActivity`, `BootstrapData`, etc.). After the `ACTIVITY_SELECT` constant near the top, add:

```ts
import { applyOptimisticConstraint } from "./constraint-helpers";

const CONSTRAINT_SELECT = "id, project_id, activity_id, type, constraint_date";
```

(Place the `import` with the other imports at the very top; place `CONSTRAINT_SELECT` next to `ACTIVITY_SELECT`.)

- [ ] **Step 2: Add the hook**

Insert this function immediately after `useSaveActivity`'s closing `}` (before `useInsertDependency`) in `src/lib/state/mutations.ts`:

```ts
/**
 * Set, change, or clear a task's start date by upserting a soft SNET constraint.
 * date=null clears it (no-op constraint). Cascades engine-shifted dates + history,
 * mirroring useSaveActivity.
 */
export function useSetActivityStartDate(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: ["setStartDate", projectId],
    mutationFn: async (vars: { activityId: string; date: string | null }) => {
      const sb = createSupabaseBrowserClient();
      const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      if (!data) throw new Error("No schedule cache");
      const { data: { user } } = await sb.auth.getUser();
      if (!user) throw new Error("No user");

      const existing = data.constraints.find((c) => c.activity_id === vars.activityId);
      const constraintId = existing?.id ?? crypto.randomUUID();
      const oldDate = existing?.constraint_date ?? null;

      const optimistic = applyOptimisticConstraint(data, vars.activityId, vars.date, constraintId);
      const prevIndexed = runRecalc(data);
      const nextIndexed = runRecalc(optimistic);
      qc.setQueryData(["schedule", projectId], optimistic);

      const { data: inserted, error } = await sb
        .from("activity_constraints")
        .upsert(
          {
            id: constraintId,
            project_id: projectId,
            activity_id: vars.activityId,
            type: "SNET",
            constraint_date: vars.date,
          },
          { onConflict: "activity_id" },
        )
        .select(CONSTRAINT_SELECT)
        .single();

      if (error || !inserted) {
        // Roll back the constraint to its prior state.
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          const constraints = existing
            ? cur.constraints.map((c) => (c.id === existing.id ? existing : c))
            : cur.constraints.filter((c) => c.id !== constraintId);
          return { ...cur, constraints };
        });
        toast.error(`Set start date failed: ${error?.message ?? "unknown"}`);
        return;
      }

      const insertedConstraint = inserted as unknown as DbActivityConstraint;
      // Replace the optimistic constraint row with the authoritative one.
      qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
        if (!cur) return cur;
        const has = cur.constraints.some((c) => c.id === insertedConstraint.id);
        const constraints = has
          ? cur.constraints.map((c) => (c.id === insertedConstraint.id ? insertedConstraint : c))
          : cur.constraints.map((c) => (c.activity_id === vars.activityId ? insertedConstraint : c));
        return { ...cur, constraints };
      });
      markInflight(insertedConstraint.id);

      // Cascade: write any activities whose engine-computed dates shifted.
      const cascadeUpdates: DbActivity[] = [];
      const historyRows: HistoryRowInput[] = [];
      for (const a of optimistic.activities) {
        const prev = prevIndexed.byActivity.get(a.id);
        const next = nextIndexed.byActivity.get(a.id);
        if (!prev || !next) continue;
        if (prev.plannedStart !== next.plannedStart || prev.plannedFinish !== next.plannedFinish) {
          cascadeUpdates.push({
            ...a,
            planned_start: next.plannedStart, planned_finish: next.plannedFinish,
            early_start: next.earlyStart, early_finish: next.earlyFinish,
            late_start: next.lateStart, late_finish: next.lateFinish,
            total_float: next.totalFloat, free_float: next.freeFloat, is_critical: next.isCritical,
          });
          historyRows.push({
            projectId, entityType: "activity", entityId: a.id, field: "planned_start",
            oldValue: prev.plannedStart, newValue: next.plannedStart, sessionNote: "engine_cascade",
          });
        }
      }
      if (cascadeUpdates.length > 0) {
        const results = await Promise.all(
          cascadeUpdates.map((a) =>
            sb.from("activities").update({
              planned_start: a.planned_start, planned_finish: a.planned_finish,
              early_start: a.early_start, early_finish: a.early_finish,
              late_start: a.late_start, late_finish: a.late_finish,
              total_float: a.total_float, free_float: a.free_float, is_critical: a.is_critical,
              version: a.version + 1,
            }).eq("id", a.id),
          ),
        );
        const cascadeErr = results.find((r) => r.error)?.error;
        if (cascadeErr) toast.warn(`Cascade write failed: ${cascadeErr.message}`);
        qc.setQueryData(["schedule", projectId], (cur: BootstrapData | undefined) => {
          if (!cur) return cur;
          const byId = new Map(cascadeUpdates.map((a) => [a.id, a]));
          return {
            ...cur,
            activities: cur.activities.map((a) =>
              byId.has(a.id) ? { ...byId.get(a.id)!, version: a.version + 1 } : a),
          };
        });
      }

      const sessionId = useUiStore.getState().editSessionId;
      const cache = qc.getQueryData<BootstrapData>(["schedule", projectId]);
      const visibility = cache?.project.comment_visibility_default === "shared" ? "shared" : "internal";
      historyRows.push({
        projectId, entityType: "activity", entityId: vars.activityId, field: "start_constraint",
        oldValue: oldDate, newValue: vars.date,
      });
      await insertHistoryRows(sb, historyRows, sessionId, visibility, user.id);
    },
  });
}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: clean. Confirm `DbActivityConstraint` is imported (added in Step 1); all other identifiers (`runRecalc`, `markInflight`, `insertHistoryRows`, `HistoryRowInput`, `toast`, `useUiStore`, `ACTIVITY_SELECT` not needed here, `DbActivity`, `BootstrapData`) already exist in the file.

- [ ] **Step 4: Run existing mutation tests**

Run: `npx vitest run src/lib/state/mutations.test.ts`
Expected: PASS (unchanged).

- [ ] **Step 5: Commit**

```bash
git add src/lib/state/mutations.ts
git commit -m "feat: add useSetActivityStartDate mutation (SNET upsert + cascade)"
```

---

## Task 4: Pass each row its constraint from `ActivityTable`

**Files:**
- Modify: `src/components/schedule/ActivityTable/ActivityTable.tsx`

- [ ] **Step 1: Build the constraint map and pass it down**

In `src/components/schedule/ActivityTable/ActivityTable.tsx`, after the `tree` memo, add a memoized map:

```tsx
  const constraintsByActivity = useMemo(
    () => new Map(bootstrap.constraints.map((c) => [c.activity_id, c])),
    [bootstrap.constraints],
  );
```

Then in the render, pass the constraint to the `WbsRow` branch only (the `AddTaskRow` branch is unchanged). Update the `<WbsRow .../>` usage to add the prop:

```tsx
          <WbsRow
            key={`${row.kind}-${row.id}`}
            row={row}
            expanded={expanded}
            onToggle={toggle}
            indexed={indexed}
            projectId={projectId}
            constraint={row.kind === "activity" ? constraintsByActivity.get(row.id) : undefined}
          />
```

- [ ] **Step 2: Typecheck (expected to fail until Task 5)**

Run: `npx tsc --noEmit`
Expected: a type error that `WbsRow` does not accept a `constraint` prop. That is fine — Task 5 adds it. If you prefer a green intermediate state, do Step 1 here and the WbsRow prop addition in Task 5, committing them together. To keep commits green, **defer the commit of this file to Task 5, Step 6** (commit ActivityTable + WbsRow together).

- [ ] **Step 3:** (No separate commit — committed with Task 5.)

---

## Task 5: Inline start-date editor + pin in `WbsRow`

**Files:**
- Modify: `src/components/schedule/ActivityTable/WbsRow.tsx`
- Modify: `src/components/schedule/ActivityTable/ActivityTable.tsx` (commit the Task 4 change here)
- Test: `src/components/schedule/ActivityTable/WbsRow.test.tsx` (new)

- [ ] **Step 1: Write the failing component test**

Create `src/components/schedule/ActivityTable/WbsRow.test.tsx`:

```tsx
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WbsRow } from "./WbsRow";
import type { ActivityRow } from "./utils";
import type { DbActivity, DbActivityConstraint, IndexedResult } from "@/lib/schedule/types";

const setStartDate = vi.fn();
vi.mock("@/lib/state/mutations", () => ({
  useSaveActivity: () => ({ mutate: vi.fn() }),
  useSetActivityStartDate: () => ({ mutate: setStartDate }),
}));

const editState = { mode: "edit" as "edit" | "view", selectedActivityId: null as string | null };
vi.mock("@/lib/state/ui-store", () => ({
  useUiStore: (sel: (s: { mode: string; selectedActivityId: string | null; select: () => void }) => unknown) =>
    sel({ mode: editState.mode, selectedActivityId: editState.selectedActivityId, select: () => {} }),
}));

function act(id: string): DbActivity {
  return {
    id, project_id: "p", wbs_node_id: "G", name: id, activity_type: "task",
    original_duration: 3, remaining_duration: 3, calendar_id: null, actual_start: null,
    actual_finish: null, percent_complete: 0, responsible_company_id: null,
    early_start: null, early_finish: null, late_start: null, late_finish: null,
    planned_start: null, planned_finish: null, total_float: null, free_float: null,
    is_critical: false, version: 1, deleted_at: null,
  };
}
function row(a: DbActivity): ActivityRow {
  return { kind: "activity", id: a.id, depth: 1, activity: a };
}
function indexed(a: DbActivity): IndexedResult {
  return {
    byActivity: new Map([[a.id, {
      id: a.id, earlyStart: "2026-06-01", earlyFinish: "2026-06-04",
      lateStart: "2026-06-01", lateFinish: "2026-06-04",
      plannedStart: "2026-06-01", plannedFinish: "2026-06-04",
      totalFloat: 0, freeFloat: 0, isCritical: false,
    }]]),
    projectFinish: "2026-06-04", problems: [],
  };
}

describe("WbsRow start-date cell", () => {
  beforeEach(() => { setStartDate.mockClear(); editState.mode = "edit"; });
  afterEach(() => cleanup());

  it("renders a pin icon when the activity has a non-null start constraint", () => {
    const a = act("a");
    const c: DbActivityConstraint = { id: "c", project_id: "p", activity_id: "a", type: "SNET", constraint_date: "2026-06-01" };
    render(<WbsRow row={row(a)} expanded={new Set()} onToggle={() => {}} indexed={indexed(a)} projectId="p" constraint={c} />);
    expect(screen.getByTestId("start-constraint-pin")).toBeInTheDocument();
  });

  it("does not render a pin when there is no constraint", () => {
    const a = act("a");
    render(<WbsRow row={row(a)} expanded={new Set()} onToggle={() => {}} indexed={indexed(a)} projectId="p" constraint={undefined} />);
    expect(screen.queryByTestId("start-constraint-pin")).not.toBeInTheDocument();
  });

  it("commits a date on Enter via the start-date mutation", async () => {
    const user = userEvent.setup();
    const a = act("a");
    render(<WbsRow row={row(a)} expanded={new Set()} onToggle={() => {}} indexed={indexed(a)} projectId="p" constraint={undefined} />);
    await user.dblClick(screen.getByTestId("start-date-cell"));
    const input = screen.getByTestId("start-date-input");
    await user.clear(input);
    await user.type(input, "2026-08-03");
    await user.keyboard("{Enter}");
    expect(setStartDate).toHaveBeenCalledWith({ activityId: "a", date: "2026-08-03" });
  });

  it("clears the date (null) when the input is emptied and committed", async () => {
    const user = userEvent.setup();
    const a = act("a");
    const c: DbActivityConstraint = { id: "c", project_id: "p", activity_id: "a", type: "SNET", constraint_date: "2026-08-03" };
    render(<WbsRow row={row(a)} expanded={new Set()} onToggle={() => {}} indexed={indexed(a)} projectId="p" constraint={c} />);
    await user.dblClick(screen.getByTestId("start-date-cell"));
    const input = screen.getByTestId("start-date-input");
    await user.clear(input);
    await user.keyboard("{Enter}");
    expect(setStartDate).toHaveBeenCalledWith({ activityId: "a", date: null });
  });

  it("is not editable in view mode", async () => {
    const user = userEvent.setup();
    editState.mode = "view";
    const a = act("a");
    render(<WbsRow row={row(a)} expanded={new Set()} onToggle={() => {}} indexed={indexed(a)} projectId="p" constraint={undefined} />);
    await user.dblClick(screen.getByTestId("start-date-cell"));
    expect(screen.queryByTestId("start-date-input")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run src/components/schedule/ActivityTable/WbsRow.test.tsx`
Expected: FAIL — `WbsRow` has no `constraint` prop / no date-cell test ids.

- [ ] **Step 3: Implement the WbsRow changes**

Edit `src/components/schedule/ActivityTable/WbsRow.tsx`:

(a) Add the import for the new hook and the `Pin` icon. Change the lucide import line to include `Pin`:

```tsx
import { ChevronDown, ChevronRight, Diamond, Pin } from "lucide-react";
```

and add to the mutations import:

```tsx
import { useSaveActivity, useSetActivityStartDate } from "@/lib/state/mutations";
```

(b) Add the constraint prop to `Props` and the type import:

```tsx
import type { IndexedResult, DbActivityConstraint } from "@/lib/schedule/types";
```

```tsx
interface Props {
  row: TreeRow;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  indexed: IndexedResult;
  projectId: string;
  constraint?: DbActivityConstraint;
}
```

and destructure it:

```tsx
export function WbsRow({ row, expanded, onToggle, indexed, projectId, constraint }: Props) {
```

(c) Extend the inline-edit field union and add the hook. Change:

```tsx
  const [editingField, setEditingField] = useState<"name" | "duration" | null>(null);
```

to:

```tsx
  const [editingField, setEditingField] = useState<"name" | "duration" | "start" | null>(null);
  const setStartDate = useSetActivityStartDate(projectId);
```

(d) Add a commit handler for the start date. Place it next to `commitName`/`commitDuration`:

```tsx
  function commitStartDate(value: string) {
    setEditingField(null);
    const date = value.trim() === "" ? null : value;
    const current = constraint?.constraint_date ?? null;
    if (date !== current) {
      setStartDate.mutate({ id: a.id, date } as never);
    }
  }
```

Wait — the mutation variable shape is `{ activityId, date }`, not `{ id, date }`. Use the correct shape:

```tsx
  function commitStartDate(value: string) {
    setEditingField(null);
    const date = value.trim() === "" ? null : value;
    const current = constraint?.constraint_date ?? null;
    if (date !== current) {
      setStartDate.mutate({ activityId: a.id, date });
    }
  }
```

(e) Replace the static date span at the end of the activity row. The current code is:

```tsx
      <span className="ml-2 text-[10px] text-slate-500">
        {r?.plannedStart ?? "—"} → {r?.plannedFinish ?? "—"}
      </span>
```

Replace it with an editable start date + pin + the finish (finish stays read-only):

```tsx
      <span className="ml-2 flex items-center gap-0.5 text-[10px] text-slate-500">
        {constraint?.constraint_date && (
          <Pin data-testid="start-constraint-pin" size={9} className="text-sky-500" />
        )}
        {editingField === "start" ? (
          <input
            type="date"
            data-testid="start-date-input"
            defaultValue={constraint?.constraint_date ?? r?.plannedStart ?? ""}
            autoFocus
            onBlur={(e) => commitStartDate(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              if (e.key === "Escape") setEditingField(null);
            }}
            className="rounded border border-sky-300 px-1 text-[10px]"
          />
        ) : (
          <span
            data-testid="start-date-cell"
            className="cursor-text"
            onDoubleClick={() => canEdit && setEditingField("start")}
          >
            {r?.plannedStart ?? "—"}
          </span>
        )}
        {" → "}
        {r?.plannedFinish ?? "—"}
      </span>
```

(f) Note: the `onClick={() => editingField === null && select(a.id)}` on the row container already guards selection while editing — no change needed.

- [ ] **Step 4: Apply the Task 4 `ActivityTable.tsx` change** (if not already applied), exactly as described in Task 4 Step 1.

- [ ] **Step 5: Run the tests + typecheck**

Run:
```bash
npx vitest run src/components/schedule/ActivityTable/WbsRow.test.tsx
npx tsc --noEmit
npx vitest run src/components/schedule/ActivityTable/
```
Expected: WbsRow test 5/5 pass; tsc clean; ActivityTable suite green.

> If `user.type(input, "2026-08-03")` on a native `type="date"` input is unreliable in jsdom, set the value via `fireEvent.change(input, { target: { value: "2026-08-03" } })` instead, then dispatch the Enter key — but keep the assertion `setStartDate` called with `{ activityId: "a", date: "2026-08-03" }`. Do not weaken the assertion.

- [ ] **Step 6: Commit (ActivityTable + WbsRow + test together)**

```bash
git add src/components/schedule/ActivityTable/WbsRow.tsx src/components/schedule/ActivityTable/WbsRow.test.tsx src/components/schedule/ActivityTable/ActivityTable.tsx
git commit -m "feat: inline editable start date with SNET constraint + pin indicator"
```

---

## Task 6: Verification

**Files:** none (verification only).

- [ ] **Step 1: Full checks**

Run: `npx tsc --noEmit && npm test`
Expected: tsc clean; all unit tests pass (previous 239 + new constraint/recalc/WbsRow tests).

- [ ] **Step 2: Lint the changed files only** (the repo-wide `eslint .` has a known pre-existing baseline from a stray `.worktrees/.next` dir):

```bash
npx eslint src/lib/state/constraint-helpers.ts src/lib/state/constraint-helpers.test.ts \
  src/lib/state/recalc.snet.test.ts src/lib/state/mutations.ts \
  src/components/schedule/ActivityTable/ActivityTable.tsx \
  src/components/schedule/ActivityTable/WbsRow.tsx \
  src/components/schedule/ActivityTable/WbsRow.test.tsx
```
Expected: exit 0, no output.

- [ ] **Step 3: Real-app E2E** (dev server on `feat/add-task-ui`, sign in as Scheduler, edit mode):
  1. Pick a task (e.g. "Pour Foundations"), double-click its start date in the Activity table.
  2. Enter a later date (e.g. `2026-08-03`), press Enter.
  3. Verify: the task's start jumps to that date, a pin icon appears, the Gantt bar moves, and any successor tasks shift.
  4. Reload → the change persists.
  5. Double-click the date again, clear it, Enter → the pin disappears and the task returns to its logic-driven date.

- [ ] **Step 4:** Report results.

---

## Self-Review Notes

- **Spec coverage:** SNET write path (Task 3), pure helper + tests (Task 1), engine behavior locked (Task 2), inline UI + pin + view-mode gate (Tasks 4–5), clear-via-null (Task 1/3/5), verification incl. E2E (Task 6).
- **Type consistency:** `applyOptimisticConstraint(data, activityId, date, id)`; `useSetActivityStartDate(projectId).mutate({ activityId, date })`; `WbsRow` prop `constraint?: DbActivityConstraint`; `editingField` union adds `"start"`. Names consistent across tasks. (The plan corrects one inline draft from `{ id, date }` to the real `{ activityId, date }` mutation shape — use the corrected version.)
- **Green commits:** Task 4's ActivityTable edit is committed together with Task 5's WbsRow prop addition to avoid a broken intermediate typecheck.
- **Out of scope:** other constraint types, finish constraints, hard delete + RLS migration, bulk edit.
