import { describe, it, expect } from "vitest";
import { buildNewActivity } from "./create-activity";
import type { BootstrapData } from "@/lib/schedule/types";

const calendarId = "11111111-1111-1111-1111-111111111111";
const projectId = "70000000-0000-0000-0000-000000000000";
const wbsNodeId = "90000000-0000-0000-0000-000000000000";

function makeBootstrap(overrides: Partial<BootstrapData> = {}): BootstrapData {
  return {
    project: {
      id: projectId, name: "Riverside Office Build", number: "RIV-2026",
      project_start: "2026-05-04", data_date: null, default_calendar_id: calendarId,
      critical_float_threshold: 0, comment_visibility_default: "internal",
    },
    calendars: [
      { id: calendarId, project_id: projectId, name: "Standard 5-Day", working_weekdays: [1, 2, 3, 4, 5], is_default: true },
    ],
    calendarExceptions: [],
    wbsNodes: [
      { id: wbsNodeId, project_id: projectId, parent_id: null, name: "Sitework", sort_order: 0, deleted_at: null },
    ],
    activities: [],
    dependencies: [],
    constraints: [], comments: [], history: [], lookaheads: [], lookaheadTasks: [], baselines: [], baselineActivities: [], users: {},
    ...overrides,
  };
}

describe("buildNewActivity", () => {
  it("builds a task row with the supplied id, name, duration, group, and project default calendar", () => {
    const row = buildNewActivity(makeBootstrap(), {
      id: "new-1", wbsNodeId, name: "Demob", duration: 3,
    });
    expect(row.id).toBe("new-1");
    expect(row.project_id).toBe(projectId);
    expect(row.wbs_node_id).toBe(wbsNodeId);
    expect(row.name).toBe("Demob");
    expect(row.activity_type).toBe("task");
    expect(row.original_duration).toBe(3);
    expect(row.remaining_duration).toBe(3);
    expect(row.percent_complete).toBe(0);
    expect(row.calendar_id).toBe(calendarId);
    expect(row.version).toBe(1);
    expect(row.deleted_at).toBeNull();
  });

  it("fills in engine-computed planned dates for the new row", () => {
    const row = buildNewActivity(makeBootstrap(), {
      id: "new-1", wbsNodeId, name: "Demob", duration: 3,
    });
    // With no dependencies, a 3-day task starts at the project start (Mon 2026-05-04).
    // Engine uses exclusive-end convention: finish = first non-working moment after last day,
    // so a 3-day task Mon–Wed has planned_finish 2026-05-07 (Thu).
    expect(row.planned_start).toBe("2026-05-04");
    expect(row.planned_finish).toBe("2026-05-07");
    expect(row.is_critical).toBe(true); // sole open-ended activity is critical
  });
});
