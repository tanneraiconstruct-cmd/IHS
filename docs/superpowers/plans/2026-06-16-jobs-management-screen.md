# Jobs Management Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a home screen that lists all jobs (open by default) and lets the user add new jobs, persisted in localStorage so it works in the dev-mock preview.

**Architecture:** A browser-only `src/lib/jobs` store backed by localStorage (seeded on first load), and `src/components/jobs` client components for the list + add dialog. `src/app/page.tsx` switches from a redirect to rendering the jobs screen. Rows link to `/projects/[id]`.

**Tech Stack:** Next 16 (App Router), React 19, Tailwind v4, `clsx`, `lucide-react`, Vitest + Testing Library (jsdom).

---

## File Structure

- Create `src/lib/jobs/types.ts` — `Job` / `JobStatus` types.
- Create `src/lib/jobs/store.ts` — localStorage store: seed, list, add, open-filter.
- Create `src/lib/jobs/store.test.ts` — store unit tests.
- Create `src/components/jobs/JobStatusBadge.tsx` — status pill.
- Create `src/components/jobs/JobsList.tsx` — clickable rows.
- Create `src/components/jobs/AddJobDialog.tsx` — minimal add form.
- Create `src/components/jobs/AddJobDialog.test.tsx` — dialog component test.
- Create `src/components/jobs/JobsScreen.tsx` — header, toggle, list, dialog wiring.
- Modify `src/app/page.tsx` — render `<JobsScreen />` instead of redirecting.

---

### Task 1: Job types

**Files:**
- Create: `src/lib/jobs/types.ts`

- [ ] **Step 1: Write the types**

```typescript
/** Mirrors the Postgres `project_status` enum. */
export type JobStatus =
  | "planning"
  | "active"
  | "on_hold"
  | "complete"
  | "archived";

export interface Job {
  id: string;
  name: string;
  client: string;
  /** ISO date, `yyyy-mm-dd`. */
  startDate: string;
  status: JobStatus;
}
```

- [ ] **Step 2: Verify it typechecks**

Run: `npm run typecheck`
Expected: PASS (no errors).

- [ ] **Step 3: Commit**

```bash
git add src/lib/jobs/types.ts
git commit -m "feat: add Job types"
```

---

### Task 2: Jobs store (TDD)

**Files:**
- Create: `src/lib/jobs/store.ts`
- Test: `src/lib/jobs/store.test.ts`

The store is browser-only. `listJobs()` seeds localStorage on first load. `addJob()` appends with a generated UUID and `status: "planning"`. `isOpen()` powers the open-filter.

- [ ] **Step 1: Write the failing tests**

```typescript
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/jobs/store.test.ts`
Expected: FAIL — cannot resolve `./store`.

- [ ] **Step 3: Write the store**

```typescript
import type { Job, JobStatus } from "./types";

const STORAGE_KEY = "ihs.jobs";

/** The hardcoded dev-mock project id; rendering `/projects/[this]` shows the mock schedule. */
export const MOCK_PROJECT_ID = "70000000-0000-0000-0000-000000000000";

export const SEED_JOBS: Job[] = [
  {
    id: MOCK_PROJECT_ID,
    name: "Riverside Medical Office — Shell & Core",
    client: "Riverside Health Partners",
    startDate: "2026-06-01",
    status: "active",
  },
  {
    id: "80000000-0000-0000-0000-000000000001",
    name: "Eastgate Distribution Center",
    client: "Eastgate Logistics",
    startDate: "2026-07-15",
    status: "planning",
  },
  {
    id: "80000000-0000-0000-0000-000000000002",
    name: "Hillcrest Elementary Renovation",
    client: "Unified School District",
    startDate: "2025-09-01",
    status: "complete",
  },
];

export const OPEN_STATUSES: JobStatus[] = ["planning", "active", "on_hold"];

export function isOpen(job: Job): boolean {
  return OPEN_STATUSES.includes(job.status);
}

function read(): Job[] | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Job[];
  } catch {
    return null;
  }
}

function write(jobs: Job[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
}

export function listJobs(): Job[] {
  const existing = read();
  if (existing) return existing;
  write(SEED_JOBS);
  return SEED_JOBS;
}

export interface NewJobInput {
  name: string;
  client: string;
  startDate: string;
}

export function addJob(input: NewJobInput): Job {
  const job: Job = {
    id: crypto.randomUUID(),
    name: input.name,
    client: input.client,
    startDate: input.startDate,
    status: "planning",
  };
  write([...listJobs(), job]);
  return job;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- src/lib/jobs/store.test.ts`
Expected: PASS (all tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/store.ts src/lib/jobs/store.test.ts
git commit -m "feat: add localStorage jobs store"
```

---

### Task 3: Status badge

**Files:**
- Create: `src/components/jobs/JobStatusBadge.tsx`

- [ ] **Step 1: Write the component**

```tsx
import { clsx } from "clsx";
import type { JobStatus } from "@/lib/jobs/types";

const LABELS: Record<JobStatus, string> = {
  planning: "Planning",
  active: "Active",
  on_hold: "On hold",
  complete: "Complete",
  archived: "Archived",
};

const STYLES: Record<JobStatus, string> = {
  planning: "bg-blue-100 text-blue-800",
  active: "bg-green-100 text-green-800",
  on_hold: "bg-amber-100 text-amber-800",
  complete: "bg-gray-200 text-gray-700",
  archived: "bg-gray-200 text-gray-500",
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <span
      className={clsx(
        "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
        STYLES[status],
      )}
    >
      {LABELS[status]}
    </span>
  );
}
```

- [ ] **Step 2: Verify it typechecks**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/jobs/JobStatusBadge.tsx
git commit -m "feat: add JobStatusBadge"
```

---

### Task 4: Jobs list

**Files:**
- Create: `src/components/jobs/JobsList.tsx`

Renders clickable rows linking to `/projects/[id]`. Pure presentational — receives jobs as a prop.

- [ ] **Step 1: Write the component**

```tsx
import Link from "next/link";
import type { Job } from "@/lib/jobs/types";
import { JobStatusBadge } from "./JobStatusBadge";

export function JobsList({ jobs }: { jobs: Job[] }) {
  if (jobs.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-gray-500">
        No jobs to show.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200 bg-white">
      {jobs.map((job) => (
        <li key={job.id}>
          <Link
            href={`/projects/${job.id}`}
            className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-gray-50"
          >
            <div className="min-w-0">
              <p className="truncate font-medium text-gray-900">{job.name}</p>
              <p className="truncate text-sm text-gray-500">{job.client}</p>
            </div>
            <div className="flex shrink-0 items-center gap-4">
              <span className="text-sm text-gray-500">{job.startDate}</span>
              <JobStatusBadge status={job.status} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
```

- [ ] **Step 2: Verify it typechecks**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/jobs/JobsList.tsx
git commit -m "feat: add JobsList"
```

---

### Task 5: Add-job dialog (TDD)

**Files:**
- Create: `src/components/jobs/AddJobDialog.tsx`
- Test: `src/components/jobs/AddJobDialog.test.tsx`

A modal form with Name (required), Client, Start date. Calls `onAdd(input)` then `onClose()` on submit. Name-required is enforced by the native `required` attribute; submit is blocked when empty.

- [ ] **Step 1: Write the failing test**

```tsx
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddJobDialog } from "./AddJobDialog";

describe("AddJobDialog", () => {
  it("submits the entered fields and closes", async () => {
    const onAdd = vi.fn();
    const onClose = vi.fn();
    render(<AddJobDialog onAdd={onAdd} onClose={onClose} />);

    await userEvent.type(screen.getByLabelText(/name/i), "Harbor Bridge");
    await userEvent.type(screen.getByLabelText(/client/i), "Port Authority");
    await userEvent.type(screen.getByLabelText(/start date/i), "2026-09-01");
    await userEvent.click(screen.getByRole("button", { name: /add job/i }));

    expect(onAdd).toHaveBeenCalledWith({
      name: "Harbor Bridge",
      client: "Port Authority",
      startDate: "2026-09-01",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("does not submit when name is empty", async () => {
    const onAdd = vi.fn();
    render(<AddJobDialog onAdd={onAdd} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /add job/i }));
    expect(onAdd).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/components/jobs/AddJobDialog.test.tsx`
Expected: FAIL — cannot resolve `./AddJobDialog`.

- [ ] **Step 3: Write the component**

```tsx
"use client";

import { useState, type FormEvent } from "react";
import type { NewJobInput } from "@/lib/jobs/store";

interface AddJobDialogProps {
  onAdd: (input: NewJobInput) => void;
  onClose: () => void;
}

export function AddJobDialog({ onAdd, onClose }: AddJobDialogProps) {
  const [name, setName] = useState("");
  const [client, setClient] = useState("");
  const [startDate, setStartDate] = useState("");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({ name: name.trim(), client: client.trim(), startDate });
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-lg bg-white p-6 shadow-xl"
      >
        <h2 className="text-lg font-semibold text-gray-900">Add Job</h2>

        <div className="space-y-1">
          <label htmlFor="job-name" className="block text-sm font-medium text-gray-700">
            Name
          </label>
          <input
            id="job-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="job-client" className="block text-sm font-medium text-gray-700">
            Client
          </label>
          <input
            id="job-client"
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="job-start" className="block text-sm font-medium text-gray-700">
            Start date
          </label>
          <input
            id="job-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Add Job
          </button>
        </div>
      </form>
    </div>
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/components/jobs/AddJobDialog.test.tsx`
Expected: PASS.

> Note: the `required` attribute blocks native submit when name is empty, so `onAdd` is not called — the second test passes. The `!name.trim()` guard covers whitespace-only input.

- [ ] **Step 5: Commit**

```bash
git add src/components/jobs/AddJobDialog.tsx src/components/jobs/AddJobDialog.test.tsx
git commit -m "feat: add AddJobDialog"
```

---

### Task 6: Jobs screen

**Files:**
- Create: `src/components/jobs/JobsScreen.tsx`

Client component that owns state: loads jobs from the store after mount (hydration-safe), holds the open-filter toggle and the dialog open state, and wires `addJob`.

- [ ] **Step 1: Write the component**

```tsx
"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { Job } from "@/lib/jobs/types";
import { addJob, isOpen, listJobs, type NewJobInput } from "@/lib/jobs/store";
import { JobsList } from "./JobsList";
import { AddJobDialog } from "./AddJobDialog";

export function JobsScreen() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [openOnly, setOpenOnly] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    setJobs(listJobs());
  }, []);

  function handleAdd(input: NewJobInput) {
    addJob(input);
    setJobs(listJobs());
  }

  const visible = openOnly ? jobs.filter(isOpen) : jobs;

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-900">Jobs</h1>
        <button
          onClick={() => setDialogOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Add Job
        </button>
      </div>

      <label className="mb-3 flex items-center gap-2 text-sm text-gray-600">
        <input
          type="checkbox"
          checked={openOnly}
          onChange={(e) => setOpenOnly(e.target.checked)}
        />
        Open jobs only
      </label>

      <JobsList jobs={visible} />

      {dialogOpen && (
        <AddJobDialog onAdd={handleAdd} onClose={() => setDialogOpen(false)} />
      )}
    </main>
  );
}
```

- [ ] **Step 2: Verify it typechecks**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/components/jobs/JobsScreen.tsx
git commit -m "feat: add JobsScreen"
```

---

### Task 7: Make the jobs screen the home page

**Files:**
- Modify: `src/app/page.tsx`

Replace the redirect with the jobs screen.

- [ ] **Step 1: Replace the file contents**

```tsx
import { JobsScreen } from "@/components/jobs/JobsScreen";

export default function Home() {
  return <JobsScreen />;
}
```

- [ ] **Step 2: Verify typecheck, lint, and full test suite pass**

Run: `npm run typecheck && npm run lint && npm test`
Expected: PASS (all three).

- [ ] **Step 3: Manually verify in the dev-mock preview**

Run: `NEXT_PUBLIC_DEV_MOCK=1 npm run dev`
Then visit `http://localhost:3000/`:
- The jobs list shows the two open seed jobs (Riverside, Eastgate); the completed Hillcrest job is hidden until "Open jobs only" is unchecked.
- "Add Job" opens the dialog; submitting a job adds it to the list and persists across reload.
- Clicking "Riverside Medical Office" opens `/projects/70000000-…` and renders the mock schedule.

- [ ] **Step 4: Commit**

```bash
git add src/app/page.tsx
git commit -m "feat: make jobs screen the home page"
```

---

## Self-Review Notes

- **Spec coverage:** data layer (Tasks 1-2), routing (Task 7), UI components — JobsScreen/JobsList/AddJobDialog (Tasks 4-6) plus status badge (Task 3), hydration via post-mount `useEffect` (Task 6), testing — store + dialog (Tasks 2, 5). All spec sections covered.
- **Type consistency:** `NewJobInput`, `Job`, `JobStatus`, `addJob`, `listJobs`, `isOpen`, `SEED_JOBS`, `MOCK_PROJECT_ID` are defined in Tasks 1-2 and used consistently in later tasks.
- **Out of scope confirmed:** no edit/delete, no number/address fields, no Supabase impl.
