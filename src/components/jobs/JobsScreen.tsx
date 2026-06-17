"use client";

import { useState, useSyncExternalStore } from "react";
import { clsx } from "clsx";
import { Plus } from "lucide-react";
import {
  addJob,
  getJobsServerSnapshot,
  getJobsSnapshot,
  isOpen,
  subscribeJobs,
  type NewJobInput,
} from "@/lib/jobs/store";
import { JobsList } from "./JobsList";
import { AddJobDialog } from "./AddJobDialog";

const FILTERS = [
  { key: true, label: "Open" },
  { key: false, label: "All" },
] as const;

export function JobsScreen() {
  const jobs = useSyncExternalStore(
    subscribeJobs,
    getJobsSnapshot,
    getJobsServerSnapshot,
  );
  const [openOnly, setOpenOnly] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);

  function handleAdd(input: NewJobInput) {
    addJob(input);
  }

  const visible = openOnly ? jobs.filter(isOpen) : jobs;

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
        <div className="text-sm font-semibold text-slate-900">Jobs</div>
        <button
          onClick={() => setDialogOpen(true)}
          className="flex items-center gap-1.5 rounded-md bg-sky-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-sky-700"
        >
          <Plus size={14} />
          Add Job
        </button>
      </header>

      <div className="mx-auto max-w-3xl px-4 py-6">
        <nav className="mb-3 inline-flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
          {FILTERS.map(({ key, label }) => (
            <button
              key={String(key)}
              onClick={() => setOpenOnly(key)}
              className={clsx(
                "rounded-md px-3 py-1 transition",
                openOnly === key
                  ? "bg-white text-sky-700 shadow-sm"
                  : "text-slate-500 hover:text-slate-800",
              )}
              aria-pressed={openOnly === key}
            >
              {label}
            </button>
          ))}
        </nav>

        <JobsList jobs={visible} />
      </div>

      {dialogOpen && (
        <AddJobDialog onAdd={handleAdd} onClose={() => setDialogOpen(false)} />
      )}
    </main>
  );
}
