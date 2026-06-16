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
    lookaheads: [], lookaheadTasks: [], baselines: [], baselineActivities: [], users: {},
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
