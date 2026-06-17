"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useCreateActivity } from "@/lib/state/mutations";

interface Props {
  wbsNodeId: string;
  depth: number;
  projectId: string;
}

export function AddTaskRow({ wbsNodeId, depth, projectId }: Props) {
  const create = useCreateActivity(projectId);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [duration, setDuration] = useState("1");
  const skipBlurRef = useRef(false);
  const indentPx = depth * 16;

  function reset() {
    setAdding(false);
    setName("");
    setDuration("1");
  }

  function tryCommit() {
    const trimmed = name.trim();
    if (!trimmed) {
      reset();
      return;
    }
    const n = parseInt(duration, 10);
    create.mutate({
      wbsNodeId,
      name: trimmed,
      duration: Number.isNaN(n) || n < 1 ? 1 : n,
    });
    reset();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      skipBlurRef.current = true;
      tryCommit();
    }
    if (e.key === "Escape") {
      e.preventDefault();
      skipBlurRef.current = true;
      reset();
    }
  }

  if (!adding) {
    return (
      <button
        onClick={() => setAdding(true)}
        className="flex w-full items-center gap-1 border-b border-slate-100 px-2 py-1.5 text-left text-[11px] text-slate-400 hover:bg-sky-50 hover:text-sky-600"
        style={{ paddingLeft: 8 + indentPx }}
      >
        <Plus size={12} /> Add task
      </button>
    );
  }

  return (
    <div
      className="flex w-full items-center gap-1 border-b border-slate-100 px-2 py-1.5 text-xs"
      style={{ paddingLeft: 8 + indentPx }}
      onKeyDown={onKeyDown}
      onBlur={(e) => {
        if (skipBlurRef.current) {
          skipBlurRef.current = false;
          return;
        }
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          tryCommit();
        }
      }}
    >
      <input
        autoFocus
        placeholder="Task name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="flex-1 rounded border border-sky-300 px-1 text-xs"
      />
      <input
        type="number"
        min={0}
        aria-label="Duration in days"
        value={duration}
        onChange={(e) => setDuration(e.target.value)}
        className="w-12 rounded border border-sky-300 px-1 text-right text-[10px]"
      />
    </div>
  );
}
