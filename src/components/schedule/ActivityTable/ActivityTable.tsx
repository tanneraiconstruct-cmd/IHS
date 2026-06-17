"use client";

import { useMemo, useState } from "react";
import type { BootstrapData, IndexedResult } from "@/lib/schedule/types";
import { buildWbsTree, flattenForRender } from "./utils";
import { WbsRow } from "./WbsRow";
import { AddTaskRow } from "./AddTaskRow";
import { useUiStore } from "@/lib/state/ui-store";

interface Props {
  bootstrap: BootstrapData;
  indexed: IndexedResult;
  projectId: string;
}

export function ActivityTable({ bootstrap, indexed, projectId }: Props) {
  const tree = useMemo(
    () => buildWbsTree(bootstrap.wbsNodes, bootstrap.activities),
    [bootstrap.wbsNodes, bootstrap.activities],
  );
  const allGroupIds = useMemo(() => {
    const ids: string[] = [];
    function walk(rows: ReturnType<typeof buildWbsTree>) {
      for (const r of rows) if (r.kind === "group") {
        ids.push(r.id);
        walk(r.children);
      }
    }
    walk(tree);
    return ids;
  }, [tree]);

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(allGroupIds));
  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const editMode = useUiStore((s) => s.mode) === "edit";
  const flat = useMemo(
    () => flattenForRender(tree, expanded, editMode),
    [tree, expanded, editMode],
  );

  const constraintsByActivity = useMemo(
    () => new Map(bootstrap.constraints.map((c) => [c.activity_id, c])),
    [bootstrap.constraints],
  );

  return (
    <div className="h-full overflow-y-auto">
      {flat.map((row) =>
        row.kind === "add" ? (
          <AddTaskRow
            key={row.id}
            wbsNodeId={row.wbsNodeId}
            depth={row.depth}
            projectId={projectId}
          />
        ) : (
          <WbsRow
            key={`${row.kind}-${row.id}`}
            row={row}
            expanded={expanded}
            onToggle={toggle}
            indexed={indexed}
            projectId={projectId}
            constraint={row.kind === "activity" ? constraintsByActivity.get(row.id) : undefined}
          />
        ),
      )}
    </div>
  );
}
