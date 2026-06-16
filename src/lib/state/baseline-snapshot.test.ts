import { describe, it, expect } from "vitest";
import { buildBaselineActivityRows } from "./baseline-snapshot";
import type { BootstrapData, IndexedResult, DbActivity } from "@/lib/schedule/types";
import type { ScheduleResult } from "@/lib/schedule-engine";

function act(over: Partial<DbActivity> = {}): DbActivity {
  return {
    id: over.id ?? "a", project_id: "p", wbs_node_id: null, name: "A",
    activity_type: "task", original_duration: 5, remaining_duration: 5,
    calendar_id: null, actual_start: null, actual_finish: null,
    percent_complete: 0, responsible_company_id: null,
    early_start: null, early_finish: null, late_start: null, late_finish: null,
    planned_start: null, planned_finish: null, total_float: null, free_float: null,
    is_critical: false, version: 1, deleted_at: null, ...over,
  };
}

function indexed(...rows: { id: string; plannedStart: string; plannedFinish: string }[]): IndexedResult {
  const byActivity = new Map<string, ScheduleResult["activities"][number]>();
  for (const r of rows) {
    byActivity.set(r.id, {
      id: r.id, earlyStart: r.plannedStart, earlyFinish: r.plannedFinish,
      lateStart: r.plannedStart, lateFinish: r.plannedFinish,
      plannedStart: r.plannedStart, plannedFinish: r.plannedFinish,
      totalFloat: 0, freeFloat: 0, isCritical: false,
    });
  }
  return { byActivity, projectFinish: null, problems: [] };
}

function bs(activities: DbActivity[]): BootstrapData {
  return {
    project: { id: "p", name: "P", number: null, project_start: "2026-05-01",
      data_date: null, default_calendar_id: "c", critical_float_threshold: 0,
      comment_visibility_default: "internal" },
    calendars: [], calendarExceptions: [], wbsNodes: [],
    activities, dependencies: [], constraints: [], comments: [], history: [],
    lookaheads: [], lookaheadTasks: [], baselines: [], baselineActivities: [], users: {},
  };
}

describe("buildBaselineActivityRows", () => {
  it("freezes engine-computed dates for each alive task/milestone", () => {
    const rows = buildBaselineActivityRows(
      "B1",
      bs([act({ id: "a", name: "Pour", original_duration: 5, percent_complete: 20 })]),
      indexed({ id: "a", plannedStart: "2026-05-02", plannedFinish: "2026-05-08" }),
    );
    expect(rows).toEqual([{
      baseline_id: "B1", activity_id: "a", name: "Pour",
      planned_start: "2026-05-02", planned_finish: "2026-05-08",
      original_duration: 5, percent_complete: 20,
    }]);
  });

  it("excludes summary and level_of_effort activities", () => {
    const rows = buildBaselineActivityRows(
      "B1",
      bs([act({ id: "s", activity_type: "summary" }), act({ id: "l", activity_type: "level_of_effort" })]),
      indexed({ id: "s", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" },
              { id: "l", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" }),
    );
    expect(rows).toHaveLength(0);
  });

  it("excludes soft-deleted activities", () => {
    const rows = buildBaselineActivityRows(
      "B1",
      bs([act({ id: "a", deleted_at: "2026-05-01T00:00:00Z" })]),
      indexed({ id: "a", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" }),
    );
    expect(rows).toHaveLength(0);
  });

  it("falls back to cached planned dates when there is no engine result", () => {
    const rows = buildBaselineActivityRows(
      "B1",
      bs([act({ id: "a", planned_start: "2026-06-01", planned_finish: "2026-06-04" })]),
      indexed(),
    );
    expect(rows[0]).toMatchObject({
      activity_id: "a", planned_start: "2026-06-01", planned_finish: "2026-06-04",
    });
  });
});
