"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import type { BootstrapData } from "@/lib/schedule/types";
import { useProjectChannel } from "@/lib/realtime/use-project-channel";
import { runRecalc } from "@/lib/state/recalc";
import { useUiStore } from "@/lib/state/ui-store";
import { useCanEdit } from "@/lib/state/use-can-edit";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { ActivityTable } from "./ActivityTable/ActivityTable";
import { GanttChart } from "./Gantt/GanttChart";
import { CalendarView, monthStartIso } from "./Calendar/CalendarView";
import { ListView } from "./List/ListView";
import { LookaheadView } from "./Lookahead/LookaheadView";
import { PresenceBar } from "./PresenceBar";
import { BaselineControl } from "./BaselineControl";
import { ImportControl } from "./ImportControl";
import { SidePanel } from "./SidePanel/SidePanel";
import { Toolbar } from "./Toolbar";
import { Toasts } from "./Toasts";
import { EditModeBanner } from "./EditModeBanner";

interface Props {
  projectId: string;
  bootstrap: BootstrapData;
}

export function ScheduleApp({ projectId, bootstrap: bootstrapProp }: Props) {
  const qc = useQueryClient();
  // Seed the cache once per projectId. After this, mutations are the source of truth.
  useEffect(() => {
    qc.setQueryData(["schedule", projectId], bootstrapProp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, projectId]);

  // Subscribe to cache updates from mutations. queryFn is never invoked (cache is seeded by the effect above; staleTime: Infinity blocks refetch).
  const { data: bootstrap = bootstrapProp } = useQuery<BootstrapData>({
    queryKey: ["schedule", projectId],
    queryFn: () => bootstrapProp,
    initialData: bootstrapProp,
    staleTime: Infinity,
  });

  useProjectChannel(projectId);

  const [currentUserId, setCurrentUserId] = useState<string>("");
  useEffect(() => {
    const sb = createSupabaseBrowserClient();
    void sb.auth.getUser().then(({ data: { user } }) => {
      if (user) setCurrentUserId(user.id);
    });
  }, []);

  const view = useUiStore((s) => s.view);
  const mode = useUiStore((s) => s.mode);
  const canEdit = useCanEdit(projectId);

  const dateAnchor = useUiStore((s) => s.dateAnchor);
  const setDateAnchor = useUiStore((s) => s.setDateAnchor);

  useEffect(() => {
    if (dateAnchor === "") {
      setDateAnchor(monthStartIso(bootstrap.project.project_start));
    }
  }, [dateAnchor, setDateAnchor, bootstrap.project.project_start]);

  const indexed = useMemo(() => runRecalc(bootstrap), [bootstrap]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    const sb = createSupabaseBrowserClient();
    sb.from("companies").select("id, name").then((res) => {
      if (!res.error && res.data) setCompanies(res.data);
    });
  }, []);

  return (
    <div className={clsx("flex h-screen flex-col bg-white", mode === "edit" && "edit-mode")}>
      <Toolbar
        projectName={bootstrap.project.name}
        problems={indexed.problems}
        canEdit={canEdit}
        right={
          <>
            {canEdit && <ImportControl projectId={projectId} />}
            <BaselineControl projectId={projectId} baselines={bootstrap.baselines} />
            <PresenceBar currentUserId={currentUserId} />
          </>
        }
      />
      <EditModeBanner projectId={projectId} />
      <div className="flex flex-1 overflow-hidden">
        <aside className="w-[320px] shrink-0 border-r border-slate-200 bg-slate-50 overflow-hidden">
          <ActivityTable bootstrap={bootstrap} indexed={indexed} projectId={projectId} />
        </aside>
        <main className="flex-1 overflow-hidden">
          {view === "gantt" && <GanttChart bootstrap={bootstrap} indexed={indexed} projectId={projectId} />}
          {view === "list" && <ListView bootstrap={bootstrap} indexed={indexed} />}
          {view === "calendar" && <CalendarView bootstrap={bootstrap} indexed={indexed} />}
          {view === "lookahead" && <LookaheadView bootstrap={bootstrap} indexed={indexed} projectId={projectId} companies={companies} />}
        </main>
        <aside className="w-[340px] shrink-0 border-l border-slate-200 bg-slate-50">
          <SidePanel bootstrap={bootstrap} projectId={projectId} />
        </aside>
      </div>
      <Toasts />
    </div>
  );
}
