import { describe, expect, it } from "bun:test";
import { render, screen } from "@testing-library/react";

import { Button } from "../button";

describe("Button", () => {
  it("renders children and preserves button props", () => {
    render(
      <Button className="action-button" type="button" disabled>
        Stake
      </Button>
    );

    const button = screen.getByRole("button", { name: "Stake" });

    expect(button).toBeDisabled();
    expect(button).toHaveClass("action-button");
    expect(button).toHaveAttribute("type", "button");
  });

  it("disables while loading and restores the enabled button afterward", () => {
    const { rerender } = render(
      <Button isLoading isLoadingText="Approving..." type="button">
        Approve
      </Button>
    );

    const button = screen.getByRole("button", { name: "Approving..." });

    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Approving...");
    expect(button.querySelector(".button-spinner")).toBeInTheDocument();

    rerender(<Button type="button">Approve</Button>);

    expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
    expect(button.querySelector(".button-spinner")).not.toBeInTheDocument();
  });
});
