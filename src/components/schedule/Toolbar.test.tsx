import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { Toolbar } from "./Toolbar";

describe("Toolbar Edit Mode gating", () => {
  it("shows the Edit mode button when canEdit is true", () => {
    render(<Toolbar projectName="P" problems={[]} canEdit />);
    expect(screen.getByRole("button", { name: /Edit mode/ })).toBeInTheDocument();
  });

  it("hides the Edit mode button when canEdit is false", () => {
    render(<Toolbar projectName="P" problems={[]} canEdit={false} />);
    expect(screen.queryByRole("button", { name: /Edit mode/ })).not.toBeInTheDocument();
  });
});
