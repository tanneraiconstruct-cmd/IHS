import { describe, it, expect } from "vitest";
import { roleCanEdit } from "./use-can-edit";

describe("roleCanEdit", () => {
  it("permits internal editing roles", () => {
    for (const r of ["org_admin", "project_admin", "scheduler", "project_manager", "superintendent"]) {
      expect(roleCanEdit(r)).toBe(true);
    }
  });

  it("permits trade-partner editors (scoped edit)", () => {
    expect(roleCanEdit("trade_partner_editor")).toBe(true);
  });

  it("denies viewers", () => {
    expect(roleCanEdit("internal_viewer")).toBe(false);
    expect(roleCanEdit("trade_partner_viewer")).toBe(false);
  });

  it("denies null/unknown roles", () => {
    expect(roleCanEdit(null)).toBe(false);
    expect(roleCanEdit(undefined)).toBe(false);
    expect(roleCanEdit("bogus")).toBe(false);
  });
});
