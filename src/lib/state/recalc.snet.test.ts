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
    constraints: [], comments: [], history: [], lookaheads: [], lookaheadTasks: [], baselines: [], baselineActivities: [], users: {},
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
