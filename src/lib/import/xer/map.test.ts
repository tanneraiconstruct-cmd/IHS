import { describe, it, expect } from "vitest";
import { parseXer } from "./parse";
import { mapXerToImport } from "./map";

const DOC = parseXer([
  "%T\tPROJWBS",
  "%F\twbs_id\tparent_wbs_id\twbs_name",
  "%R\t100\t\tRiverside",
  "%R\t101\t100\tSitework",
  "%T\tTASK",
  "%F\ttask_id\twbs_id\ttask_name\ttask_type\ttarget_drtn_hr_cnt",
  "%R\t200\t101\tMobilize\tTT_Task\t40",
  "%R\t201\t101\tFoundations\tTT_Task\t80",
  "%R\t202\t101\tInspection\tTT_Mile\t0",
  "%T\tTASKPRED",
  "%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt",
  "%R\t300\t201\t200\tPR_FS\t8",
  "%R\t301\t202\t201\tPR_SS\t0",
  "%R\t999\t201\t888\tPR_FS\t0",
  "%E",
].join("\n"));

describe("mapXerToImport", () => {
  it("maps PROJWBS rows with parent links", () => {
    const m = mapXerToImport(DOC);
    expect(m.wbsNodes).toEqual([
      { xerId: "100", parentXerId: null, name: "Riverside" },
      { xerId: "101", parentXerId: "100", name: "Sitework" },
    ]);
  });

  it("maps TASK rows, converting hours to days and detecting milestones", () => {
    const m = mapXerToImport(DOC);
    expect(m.activities).toEqual([
      { xerId: "200", wbsXerId: "101", name: "Mobilize", durationDays: 5, activityType: "task" },
      { xerId: "201", wbsXerId: "101", name: "Foundations", durationDays: 10, activityType: "task" },
      { xerId: "202", wbsXerId: "101", name: "Inspection", durationDays: 0, activityType: "milestone" },
    ]);
  });

  it("maps TASKPRED rows for all relationship types with lag in days", () => {
    const m = mapXerToImport(DOC);
    expect(m.dependencies).toContainEqual({ predXerId: "200", succXerId: "201", type: "FS", lagDays: 1 });
    expect(m.dependencies).toContainEqual({ predXerId: "201", succXerId: "202", type: "SS", lagDays: 0 });
  });

  it("drops dependencies that reference an unknown task", () => {
    const m = mapXerToImport(DOC);
    expect(m.dependencies.some((d) => d.predXerId === "888")).toBe(false);
    expect(m.dependencies).toHaveLength(2);
  });

  it("respects a custom hours-per-day", () => {
    const m = mapXerToImport(DOC, 10);
    expect(m.activities.find((a) => a.xerId === "201")?.durationDays).toBe(8);
  });

  it("returns empty arrays when tables are absent", () => {
    const m = mapXerToImport(parseXer(""));
    expect(m).toEqual({ wbsNodes: [], activities: [], dependencies: [] });
  });
});
