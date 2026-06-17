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
