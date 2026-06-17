"use client";

import { useState, useSyncExternalStore } from "react";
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
