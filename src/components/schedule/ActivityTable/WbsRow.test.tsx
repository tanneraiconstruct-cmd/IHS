import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { WbsRow } from "./WbsRow";
import type { ActivityRow } from "./utils";
import type { DbActivity, DbActivityConstraint, IndexedResult } from "@/lib/schedule/types";

const setStartDate = vi.fn();
vi.mock("@/lib/state/mutations", () => ({
  useSaveActivity: () => ({ mutate: vi.fn() }),
  useSetActivityStartDate: () => ({ mutate: setStartDate }),
}));

const editState = { mode: "edit" as "edit" | "view" };
vi.mock("@/lib/state/ui-store", () => ({
  useUiStore: (sel: (s: { mode: string; selectedActivityId: string | null; select: () => void }) => unknown) =>
    sel({ mode: editState.mode, selectedActivityId: null, select: () => {} }),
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
    // fireEvent.change is used because userEvent.type on type="date" is unreliable in jsdom
    fireEvent.change(input, { target: { value: "2026-08-03" } });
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
    fireEvent.change(input, { target: { value: "" } });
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
