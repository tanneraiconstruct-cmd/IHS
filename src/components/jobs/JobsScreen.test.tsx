import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { JobsScreen } from "./JobsScreen";

beforeEach(() => {
  window.localStorage.clear();
});

describe("JobsScreen", () => {
  it("shows the seeded open jobs on load", () => {
    render(<JobsScreen />);
    expect(screen.getByText("Riverside Medical Office — Shell & Core")).toBeInTheDocument();
    expect(screen.getByText("Eastgate Distribution Center")).toBeInTheDocument();
    // Completed job is hidden under the default "Open" filter.
    expect(screen.queryByText("Hillcrest Elementary Renovation")).not.toBeInTheDocument();
  });

  it("adds a job and immediately populates it in the list", async () => {
    render(<JobsScreen />);

    await userEvent.click(screen.getByRole("button", { name: /add job/i }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(/name/i), "Northside Pump Station");
    await userEvent.type(within(dialog).getByLabelText(/client/i), "City Water Authority");
    await userEvent.type(within(dialog).getByLabelText(/start date/i), "2026-10-01");
    await userEvent.click(within(dialog).getByRole("button", { name: /add job/i }));

    // Dialog closes and the new job appears in the list.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const row = screen.getByText("Northside Pump Station");
    expect(row).toBeInTheDocument();
    expect(screen.getByText("City Water Authority")).toBeInTheDocument();
    expect(screen.getByText("2026-10-01")).toBeInTheDocument();
    // New jobs default to "planning", which is an open status, so it links to its schedule.
    expect(row.closest("a")).toHaveAttribute("href", expect.stringContaining("/projects/"));
  });

  it("persists an added job across a remount", async () => {
    const { unmount } = render(<JobsScreen />);
    await userEvent.click(screen.getByRole("button", { name: /add job/i }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(/name/i), "Persisted Job");
    await userEvent.click(within(dialog).getByRole("button", { name: /add job/i }));
    expect(screen.getByText("Persisted Job")).toBeInTheDocument();

    unmount();
    render(<JobsScreen />);
    expect(screen.getByText("Persisted Job")).toBeInTheDocument();
  });
});
