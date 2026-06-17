import { describe, it, expect } from "vitest";
import { computeVariance } from "./variance";
import type { IndexedResult, DbBaselineActivity } from "@/lib/schedule/types";
import type { ScheduleResult } from "@/lib/schedule-engine";

function indexed(...rows: { id: string; plannedStart: string; plannedFinish: string }[]): IndexedResult {
  const byActivity = new Map<string, ScheduleResult["activities"][number]>();
  for (const r of rows) {
    byActivity.set(r.id, {
      id: r.id,
      earlyStart: r.plannedStart, earlyFinish: r.plannedFinish,
      lateStart: r.plannedStart, lateFinish: r.plannedFinish,
      plannedStart: r.plannedStart, plannedFinish: r.plannedFinish,
      totalFloat: 0, freeFloat: 0, isCritical: false,
    });
  }
  return { byActivity, projectFinish: null, problems: [] };
}

function base(over: Partial<DbBaselineActivity> = {}): DbBaselineActivity {
  return {
    id: "b", baseline_id: "B", activity_id: "a", name: "A",
    planned_start: "2026-05-01", planned_finish: "2026-05-05",
    original_duration: 5, percent_complete: 0, ...over,
  };
}

describe("computeVariance", () => {
  it("reports positive variance when an activity slips later", () => {
    const v = computeVariance(
      indexed({ id: "a", plannedStart: "2026-05-04", plannedFinish: "2026-05-09" }),
      [base({ activity_id: "a", planned_start: "2026-05-01", planned_finish: "2026-05-05" })],
    );
    expect(v.get("a")).toEqual({ startVarianceDays: 3, finishVarianceDays: 4, isNew: false });
  });

  it("reports negative variance when an activity is pulled earlier", () => {
    const v = computeVariance(
      indexed({ id: "a", plannedStart: "2026-04-28", plannedFinish: "2026-05-03" }),
      [base({ activity_id: "a", planned_start: "2026-05-01", planned_finish: "2026-05-05" })],
    );
    expect(v.get("a")).toEqual({ startVarianceDays: -3, finishVarianceDays: -2, isNew: false });
  });

  it("reports zero variance when dates match the baseline exactly", () => {
    const v = computeVariance(
      indexed({ id: "a", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" }),
      [base({ activity_id: "a" })],
    );
    expect(v.get("a")).toEqual({ startVarianceDays: 0, finishVarianceDays: 0, isNew: false });
  });

  it("flags an activity absent from the baseline as new with zero variance", () => {
    const v = computeVariance(
      indexed({ id: "a", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" }),
      [],
    );
    expect(v.get("a")).toEqual({ startVarianceDays: 0, finishVarianceDays: 0, isNew: true });
  });

  it("ignores baseline rows whose activity no longer exists in the result", () => {
    const v = computeVariance(
      indexed({ id: "a", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" }),
      [base({ activity_id: "a" }), base({ id: "gone", activity_id: "deleted" })],
    );
    expect(v.has("deleted")).toBe(false);
    expect(v.size).toBe(1);
  });

  it("skips baseline rows with null dates (treats current activity as new)", () => {
    const v = computeVariance(
      indexed({ id: "a", plannedStart: "2026-05-01", plannedFinish: "2026-05-05" }),
      [base({ activity_id: "a", planned_start: null, planned_finish: null })],
    );
    expect(v.get("a")).toEqual({ startVarianceDays: 0, finishVarianceDays: 0, isNew: true });
  });
});
