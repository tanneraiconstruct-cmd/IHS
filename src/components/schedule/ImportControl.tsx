"use client";

import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import type { BootstrapData } from "@/lib/schedule/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { parseXer } from "@/lib/import/xer/parse";
import { mapXerToImport, type ImportModel } from "@/lib/import/xer/map";
import { importSchedule } from "@/lib/import/import-schedule";
import { toast } from "@/lib/state/toasts";

interface Props {
  projectId: string;
}

interface Preview {
  fileName: string;
  model: ImportModel;
}

export function ImportControl({ projectId }: Props) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file) return;
    try {
      const text = await file.text();
      const model = mapXerToImport(parseXer(text));
      if (model.activities.length === 0) {
        toast.error("No activities found in that .xer file.");
        return;
      }
      setPreview({ fileName: file.name, model });
    } catch {
      toast.error("Couldn't read that file as a Primavera .xer export.");
    }
  }

  async function confirm() {
    if (!preview) return;
    const data = qc.getQueryData<BootstrapData>(["schedule", projectId]);
    if (!data) return;
    setBusy(true);
    try {
      const rows = await importSchedule(
        projectId, data.project.default_calendar_id, preview.model, createSupabaseBrowserClient(),
      );
      // Patch the cache immediately (realtime will also stream these in).
      qc.setQueryData(["schedule", projectId], (prev: BootstrapData | undefined) => {
        if (!prev) return prev;
        return {
          ...prev,
          wbsNodes: [...prev.wbsNodes, ...rows.wbsRows],
          activities: [...prev.activities, ...rows.activityRows],
          dependencies: [...prev.dependencies, ...rows.dependencyRows],
        };
      });
      toast.info(
        `Imported ${rows.activityRows.length} activities, ${rows.dependencyRows.length} relationships.`,
      );
      setPreview(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <input
        ref={fileRef}
        type="file"
        accept=".xer"
        onChange={onFile}
        className="hidden"
        data-testid="xer-file-input"
      />
      <button
        onClick={() => fileRef.current?.click()}
        className="flex items-center gap-1 rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
      >
        <Upload size={14} />
        Import .xer
      </button>

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setPreview(null); }}
        >
          <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-5 shadow-lg">
            <h2 className="mb-2 text-sm font-semibold text-slate-900">Import schedule</h2>
            <p className="mb-3 text-xs text-slate-600">
              <span className="font-medium">{preview.fileName}</span> contains{" "}
              {preview.model.activities.length} activities, {preview.model.wbsNodes.length} WBS nodes,
              and {preview.model.dependencies.length} relationships. These will be{" "}
              <span className="font-medium">appended</span> to this project.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setPreview(null)}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirm}
                disabled={busy}
                className="rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {busy ? "Importing…" : "Import"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
