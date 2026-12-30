// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LABEL_COLOR_CLASSES } from "@/constants/labelColors";
import { LabelChip } from "./LabelChip";

afterEach(cleanup);

describe("LabelChip", () => {
  it("draws a pale bordered pill in the label's catalog colour", () => {
    render(<LabelChip name="Hot" classes={LABEL_COLOR_CLASSES.red} />);
    const classes = screen.getByText("Hot").className.split(" ");
    expect(classes).toEqual(
      expect.arrayContaining(["rounded-full", "border", "px-2", "py-0.5", "text-xs"]),
    );
    expect(classes).toEqual(expect.arrayContaining(LABEL_COLOR_CLASSES.red.split(" ")));
    expect(classes).not.toContain("text-white");
  });
});
