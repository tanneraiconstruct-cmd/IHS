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
  emit();
  return job;
}

// --- React external-store binding (hydration-safe reads via useSyncExternalStore) ---

const EMPTY: Job[] = [];
let snapshot: Job[] | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  snapshot = null; // invalidate; re-read on next getSnapshot
  for (const listener of listeners) listener();
}

export function subscribeJobs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Cached so React sees a stable reference between renders until `emit()` fires. */
export function getJobsSnapshot(): Job[] {
  if (snapshot === null) snapshot = listJobs();
  return snapshot;
}

/** Server render has no localStorage; matches the client's first render. */
export function getJobsServerSnapshot(): Job[] {
  return EMPTY;
}
