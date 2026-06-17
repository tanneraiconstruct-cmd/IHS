import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AddJobDialog } from "./AddJobDialog";

describe("AddJobDialog", () => {
  it("submits the entered fields and closes", async () => {
    const onAdd = vi.fn();
    const onClose = vi.fn();
    render(<AddJobDialog onAdd={onAdd} onClose={onClose} />);

    await userEvent.type(screen.getByLabelText(/name/i), "Harbor Bridge");
    await userEvent.type(screen.getByLabelText(/client/i), "Port Authority");
    await userEvent.type(screen.getByLabelText(/start date/i), "2026-09-01");
    await userEvent.click(screen.getByRole("button", { name: /add job/i }));

    expect(onAdd).toHaveBeenCalledWith({
      name: "Harbor Bridge",
      client: "Port Authority",
      startDate: "2026-09-01",
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("does not submit when name is empty", async () => {
    const onAdd = vi.fn();
    render(<AddJobDialog onAdd={onAdd} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /add job/i }));
    expect(onAdd).not.toHaveBeenCalled();
  });
});
