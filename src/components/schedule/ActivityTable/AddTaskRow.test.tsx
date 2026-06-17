import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AddTaskRow } from "./AddTaskRow";

const mutate = vi.fn();
vi.mock("@/lib/state/mutations", () => ({
  useCreateActivity: () => ({ mutate }),
}));

afterEach(() => cleanup());

describe("AddTaskRow", () => {
  beforeEach(() => mutate.mockClear());

  it("shows the + Add task button initially", () => {
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    expect(screen.getByRole("button", { name: /add task/i })).toBeInTheDocument();
  });

  it("opens a name input when the button is clicked", async () => {
    const user = userEvent.setup();
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    await user.click(screen.getByRole("button", { name: /add task/i }));
    expect(screen.getByPlaceholderText(/task name/i)).toBeInTheDocument();
  });

  it("creates the task on Enter with the typed name and duration", async () => {
    const user = userEvent.setup();
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    await user.click(screen.getByRole("button", { name: /add task/i }));
    await user.type(screen.getByPlaceholderText(/task name/i), "Demob");
    await user.keyboard("{Enter}");
    expect(mutate).toHaveBeenCalledWith({ wbsNodeId: "G", name: "Demob", duration: 1 });
  });

  it("does not create on Enter when the name is blank", async () => {
    const user = userEvent.setup();
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    await user.click(screen.getByRole("button", { name: /add task/i }));
    await user.keyboard("{Enter}");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("cancels the draft on Escape", async () => {
    const user = userEvent.setup();
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    await user.click(screen.getByRole("button", { name: /add task/i }));
    await user.type(screen.getByPlaceholderText(/task name/i), "Demob");
    await user.keyboard("{Escape}");
    expect(mutate).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /add task/i })).toBeInTheDocument();
  });

  it("defaults a zero/blank duration to 1", async () => {
    const user = userEvent.setup();
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    await user.click(screen.getByRole("button", { name: /add task/i }));
    await user.type(screen.getByPlaceholderText(/task name/i), "Demob");
    const dur = screen.getByLabelText(/duration in days/i);
    await user.clear(dur);
    await user.type(dur, "0");
    await user.keyboard("{Enter}");
    expect(mutate).toHaveBeenCalledWith({ wbsNodeId: "G", name: "Demob", duration: 1 });
  });

  it("commits the task on blur when focus leaves the row", async () => {
    const user = userEvent.setup();
    render(<AddTaskRow wbsNodeId="G" depth={1} projectId="p" />);
    await user.click(screen.getByRole("button", { name: /add task/i }));
    await user.type(screen.getByPlaceholderText(/task name/i), "Demob");

    // Tab name → duration (focus stays inside the container): must NOT commit yet
    await user.tab();
    expect(mutate).not.toHaveBeenCalled();

    // Tab duration → outside row: commits
    await user.tab();
    expect(mutate).toHaveBeenCalledWith({ wbsNodeId: "G", name: "Demob", duration: 1 });
  });
});
