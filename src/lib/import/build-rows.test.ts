import { describe, it, expect } from "vitest";
import { buildImportRows } from "./build-rows";
import type { ImportModel } from "./xer/map";

const MODEL: ImportModel = {
  wbsNodes: [
    { xerId: "100", parentXerId: null, name: "Riverside" },
    { xerId: "101", parentXerId: "100", name: "Sitework" },
  ],
  activities: [
    { xerId: "200", wbsXerId: "101", name: "Mobilize", durationDays: 5, activityType: "task" },
    { xerId: "201", wbsXerId: "101", name: "Foundations", durationDays: 10, activityType: "task" },
    { xerId: "202", wbsXerId: "101", name: "Inspection", durationDays: 0, activityType: "milestone" },
  ],
  dependencies: [
    { predXerId: "200", succXerId: "201", type: "FS", lagDays: 1 },
    { predXerId: "201", succXerId: "202", type: "SS", lagDays: 0 },
  ],
};

function counter() {
  let n = 0;
  return () => `id${++n}`;
}

describe("buildImportRows", () => {
  it("remaps WBS ids and links parents", () => {
    const { wbsRows } = buildImportRows("proj", "cal", MODEL, counter());
    expect(wbsRows.map((w) => [w.id, w.name, w.parent_id])).toEqual([
      ["id1", "Riverside", null],
      ["id2", "Sitework", "id1"],
    ]);
    expect(wbsRows[0].project_id).toBe("proj");
  });

  it("returns WBS rows parent-before-child", () => {
    const reversed: ImportModel = { ...MODEL, wbsNodes: [...MODEL.wbsNodes].reverse() };
    const { wbsRows } = buildImportRows("proj", "cal", reversed, counter());
    const ids = wbsRows.map((w) => w.id);
    const parentIdx = ids.indexOf(wbsRows.find((w) => w.parent_id === null)!.id);
    const childIdx = ids.indexOf(wbsRows.find((w) => w.parent_id !== null)!.id);
    expect(parentIdx).toBeLessThan(childIdx);
  });

  it("builds activity rows linked to WBS uuid and the default calendar", () => {
    const { activityRows } = buildImportRows("proj", "cal", MODEL, counter());
    // ids: wbs 100->id1, 101->id2, then activities 200->id3, 201->id4, 202->id5
    expect(activityRows.map((a) => [a.id, a.name, a.wbs_node_id, a.original_duration, a.activity_type])).toEqual([
      ["id3", "Mobilize", "id2", 5, "task"],
      ["id4", "Foundations", "id2", 10, "task"],
      ["id5", "Inspection", "id2", 0, "milestone"],
    ]);
    expect(activityRows[0].calendar_id).toBe("cal");
    expect(activityRows[0].project_id).toBe("proj");
    expect(activityRows[0].remaining_duration).toBe(5);
  });

  it("builds dependency rows from the activity id map", () => {
    const { dependencyRows } = buildImportRows("proj", "cal", MODEL, counter());
    expect(dependencyRows.map((d) => [d.predecessor_id, d.successor_id, d.type, d.lag])).toEqual([
      ["id3", "id4", "FS", 1],
      ["id4", "id5", "SS", 0],
    ]);
  });

  it("drops dependencies whose endpoints did not map", () => {
    const model: ImportModel = {
      ...MODEL,
      dependencies: [...MODEL.dependencies, { predXerId: "200", succXerId: "999", type: "FS", lagDays: 0 }],
    };
    const { dependencyRows } = buildImportRows("proj", "cal", model, counter());
    expect(dependencyRows).toHaveLength(2);
  });
});
