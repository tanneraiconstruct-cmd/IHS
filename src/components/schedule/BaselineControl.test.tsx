import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { DbBaseline } from "@/lib/schedule/types";
import { useUiStore } from "@/lib/state/ui-store";

const mutate = vi.fn();
vi.mock("@/lib/state/mutations", () => ({
  useCreateBaseline: () => ({ mutate }),
}));

import { BaselineControl } from "./BaselineControl";

function baseline(over: Partial<DbBaseline> = {}): DbBaseline {
  return {
    id: over.id ?? "B1", project_id: "p", name: "Rev 1",
    created_by: "u", created_at: "2026-06-01T00:00:00Z", ...over,
  };
}

beforeEach(() => {
  mutate.mockReset();
  useUiStore.setState({ baselineId: null });
});

describe("BaselineControl", () => {
  it("lists baselines and selecting one sets baselineId in the store", async () => {
    const user = userEvent.setup();
    render(<BaselineControl projectId="p" baselines={[baseline({ id: "B1", name: "Original" })]} />);
    await user.selectOptions(screen.getByLabelText("Baseline"), "B1");
    expect(useUiStore.getState().baselineId).toBe("B1");
  });

  it("selecting the off option clears baselineId", async () => {
    const user = userEvent.setup();
    useUiStore.setState({ baselineId: "B1" });
    render(<BaselineControl projectId="p" baselines={[baseline({ id: "B1" })]} />);
    await user.selectOptions(screen.getByLabelText("Baseline"), "");
    expect(useUiStore.getState().baselineId).toBeNull();
  });

  it("Save baseline opens the modal and submitting calls createBaseline with the typed name", async () => {
    const user = userEvent.setup();
    render(<BaselineControl projectId="p" baselines={[]} />);
    await user.click(screen.getByRole("button", { name: /Save baseline/ }));
    await user.type(screen.getByLabelText(/Name/), "Rev 2");
    await user.click(screen.getByRole("button", { name: /^Save$/ }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0][0]).toEqual({ name: "Rev 2" });
  });

  it("Save submit is disabled until a name is typed", async () => {
    const user = userEvent.setup();
    render(<BaselineControl projectId="p" baselines={[]} />);
    await user.click(screen.getByRole("button", { name: /Save baseline/ }));
    expect(screen.getByRole("button", { name: /^Save$/ })).toBeDisabled();
  });
});
