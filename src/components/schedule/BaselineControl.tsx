"use client";

import { useEffect, useState } from "react";
import { Flag } from "lucide-react";
import { useUiStore } from "@/lib/state/ui-store";
import { useCreateBaseline } from "@/lib/state/mutations";
import type { DbBaseline } from "@/lib/schedule/types";

interface Props {
  projectId: string;
  baselines: DbBaseline[];
}

export function BaselineControl({ projectId, baselines }: Props) {
  const baselineId = useUiStore((s) => s.baselineId);
  const setBaselineId = useUiStore((s) => s.setBaselineId);
  const createBaseline = useCreateBaseline(projectId);
  const [saving, setSaving] = useState(false);

  function handleSave(name: string) {
    createBaseline.mutate(
      { name },
      { onSuccess: ({ baselineId: id }) => setBaselineId(id) },
    );
    setSaving(false);
  }

  return (
    <div className="flex items-center gap-1">
      <select
        aria-label="Baseline"
        value={baselineId ?? ""}
        onChange={(e) => setBaselineId(e.target.value === "" ? null : e.target.value)}
        className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600"
      >
        <option value="">Baseline: off</option>
        {baselines.map((b) => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>
      <button
        onClick={() => setSaving(true)}
        className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
      >
        <Flag size={14} />
        Save baseline
      </button>
      {saving && <SaveBaselineModal onSubmit={handleSave} onClose={() => setSaving(false)} />}
    </div>
  );
}

function SaveBaselineModal({
  onSubmit,
  onClose,
}: {
  onSubmit: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState("");

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const canSubmit = name.trim().length > 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    onSubmit(name.trim());
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 shadow-lg"
      >
        <h2 className="mb-3 text-sm font-semibold text-slate-900">Save baseline</h2>
        <label htmlFor="baseline-name" className="mb-4 block">
          <span className="mb-1 block text-xs font-medium text-slate-700">Name</span>
          <input
            id="baseline-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder="e.g. Original plan, Rev 2"
            className="w-full rounded border border-slate-300 px-2 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
          />
        </label>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </form>
    </div>
  );
}
