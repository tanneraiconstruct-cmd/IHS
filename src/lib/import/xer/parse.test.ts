import { describe, it, expect } from "vitest";
import { parseXer } from "./parse";

const SAMPLE = [
  "ERMHDR\t19.12\t2026-06-15\tProject\tadmin\tIHS\t\tUSD",
  "%T\tPROJWBS",
  "%F\twbs_id\tparent_wbs_id\twbs_name",
  "%R\t100\t\tRiverside",
  "%R\t101\t100\tSitework",
  "%T\tTASK",
  "%F\ttask_id\twbs_id\ttask_name\ttask_type\ttarget_drtn_hr_cnt",
  "%R\t200\t101\tMobilize\tTT_Task\t40",
  "%R\t201\t101\tFoundations\tTT_Task\t80",
  "%T\tTASKPRED",
  "%F\ttask_pred_id\ttask_id\tpred_task_id\tpred_type\tlag_hr_cnt",
  "%R\t300\t201\t200\tPR_FS\t0",
  "%E",
].join("\r\n");

describe("parseXer", () => {
  it("parses tables, zipping field names to row values", () => {
    const doc = parseXer(SAMPLE);
    expect(Object.keys(doc.tables).sort()).toEqual(["PROJWBS", "TASK", "TASKPRED"]);
    expect(doc.tables.TASK.fields).toEqual([
      "task_id", "wbs_id", "task_name", "task_type", "target_drtn_hr_cnt",
    ]);
    expect(doc.tables.TASK.rows).toHaveLength(2);
    expect(doc.tables.TASK.rows[0]).toEqual({
      task_id: "200", wbs_id: "101", task_name: "Mobilize",
      task_type: "TT_Task", target_drtn_hr_cnt: "40",
    });
  });

  it("ignores the ERMHDR header and the %E terminator", () => {
    const doc = parseXer(SAMPLE);
    expect(doc.tables.ERMHDR).toBeUndefined();
    expect(doc.tables.TASKPRED.rows[0].pred_type).toBe("PR_FS");
  });

  it("ignores unknown record types", () => {
    const doc = parseXer("%X\tjunk\n%T\tTASK\n%F\ttask_id\n%R\t1\n%E");
    expect(doc.tables.TASK.rows).toEqual([{ task_id: "1" }]);
  });

  it("handles an empty / header-only file", () => {
    expect(parseXer("").tables).toEqual({});
    expect(parseXer("ERMHDR\t19.12\n%E").tables).toEqual({});
  });

  it("tolerates a row with fewer values than fields (missing -> empty string)", () => {
    const doc = parseXer("%T\tTASK\n%F\ta\tb\tc\n%R\tx\ty\n");
    expect(doc.tables.TASK.rows[0]).toEqual({ a: "x", b: "y", c: "" });
  });
});
