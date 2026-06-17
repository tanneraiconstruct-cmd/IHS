import { beforeEach, describe, expect, it } from "vitest";
import { addJob, isOpen, listJobs, SEED_JOBS, MOCK_PROJECT_ID } from "./store";

beforeEach(() => {
  window.localStorage.clear();
});

describe("listJobs", () => {
  it("seeds localStorage with SEED_JOBS on first load", () => {
    expect(window.localStorage.getItem("ihs.jobs")).toBeNull();
    const jobs = listJobs();
    expect(jobs).toEqual(SEED_JOBS);
    expect(window.localStorage.getItem("ihs.jobs")).not.toBeNull();
  });

  it("includes the dev-mock project so it opens the working schedule", () => {
    expect(listJobs().some((j) => j.id === MOCK_PROJECT_ID)).toBe(true);
  });

  it("returns persisted jobs without re-seeding", () => {
    listJobs();
    addJob({ name: "Job A", client: "Acme", startDate: "2026-07-01" });
    const jobs = listJobs();
    expect(jobs).toHaveLength(SEED_JOBS.length + 1);
  });
});

describe("addJob", () => {
  it("appends a job with a generated id and planning status", () => {
    listJobs();
    const job = addJob({ name: "New Tower", client: "Beta", startDate: "2026-08-01" });
    expect(job.id).toMatch(/[0-9a-f-]{36}/);
    expect(job.status).toBe("planning");
    expect(listJobs()).toContainEqual(job);
  });
});

describe("isOpen", () => {
  it("treats planning/active/on_hold as open", () => {
    expect(isOpen({ id: "1", name: "x", client: "c", startDate: "2026-01-01", status: "active" })).toBe(true);
    expect(isOpen({ id: "2", name: "y", client: "c", startDate: "2026-01-01", status: "complete" })).toBe(false);
    expect(isOpen({ id: "3", name: "z", client: "c", startDate: "2026-01-01", status: "archived" })).toBe(false);
  });
});
