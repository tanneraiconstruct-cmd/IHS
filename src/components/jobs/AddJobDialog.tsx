"use client";

import { useState, type FormEvent } from "react";
import type { NewJobInput } from "@/lib/jobs/store";

interface AddJobDialogProps {
  onAdd: (input: NewJobInput) => void;
  onClose: () => void;
}

const FIELD_CLASS =
  "w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-500 focus:ring-1 focus:ring-sky-500";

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-job-title"
        className="w-full max-w-sm space-y-4 rounded-lg border border-slate-200 bg-white p-6 shadow-xl"
      >
        <h2 id="add-job-title" className="text-base font-semibold text-slate-900">
          Add Job
        </h2>

        <div className="space-y-1">
          <label htmlFor="job-name" className="block text-xs font-medium text-slate-600">
            Name
          </label>
          <input
            id="job-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="job-client" className="block text-xs font-medium text-slate-600">
            Client
          </label>
          <input
            id="job-client"
            value={client}
            onChange={(e) => setClient(e.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="job-start" className="block text-xs font-medium text-slate-600">
            Start date
          </label>
          <input
            id="job-start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={FIELD_CLASS}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-md bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-sky-700"
          >
            Add Job
          </button>
        </div>
      </form>
    </div>
  );
}
