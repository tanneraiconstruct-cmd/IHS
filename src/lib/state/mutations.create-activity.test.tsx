import { describe, it, expect, afterEach } from "vitest";
import type { ReactNode } from "react";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCreateActivity } from "./mutations";
import type { BootstrapData } from "@/lib/schedule/types";

const calendarId = "11111111-1111-1111-1111-111111111111";
const projectId = "70000000-0000-0000-0000-000000000000";
const wbsNodeId = "90000000-0000-0000-0000-000000000000";

function makeBootstrap(): BootstrapData {
  return {
    project: {
      id: projectId, name: "Riverside Office Build", number: "RIV-2026",
      project_start: "2026-05-04", data_date: null, default_calendar_id: calendarId,
      critical_float_threshold: 0, comment_visibility_default: "internal",
    },
    calendars: [
      { id: calendarId, project_id: projectId, name: "Standard 5-Day", working_weekdays: [1, 2, 3, 4, 5], is_default: true },
    ],
    calendarExceptions: [],
    wbsNodes: [
      { id: wbsNodeId, project_id: projectId, parent_id: null, name: "Sitework", sort_order: 0, deleted_at: null },
    ],
    activities: [],
    dependencies: [],
    constraints: [], comments: [], history: [], lookaheads: [], lookaheadTasks: [], baselines: [], baselineActivities: [], users: {},
  };
}

afterEach(() => {
  delete process.env.NEXT_PUBLIC_DEV_MOCK;
});

describe("useCreateActivity in dev-mock", () => {
  it("inserts the new task into the schedule cache without a backend or session", async () => {
    process.env.NEXT_PUBLIC_DEV_MOCK = "1";
    const qc = new QueryClient();
    qc.setQueryData(["schedule", projectId], makeBootstrap());

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useCreateActivity(projectId), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ wbsNodeId, name: "Demob", duration: 3 });
    });

    const cache = qc.getQueryData<BootstrapData>(["schedule", projectId])!;
    const added = cache.activities.find((a) => a.name === "Demob");
    expect(added).toBeDefined();
    // The engine fills planned dates so the new row renders like any other task.
    expect(added?.planned_start).toBe("2026-05-04");
    expect(added?.activity_type).toBe("task");
  });
});
