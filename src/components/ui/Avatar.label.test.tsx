// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { Avatar } from "./Avatar";

afterEach(cleanup);

it("takes a spoken label that differs from the name it draws", () => {
  render(<Avatar name="Ada King" label="owner: Ada King" />);
  expect(screen.getByRole("img", { name: "owner: Ada King" })).toHaveTextContent("AK");
});

it("uses the same label for a photo", () => {
  render(<Avatar name="Ada King" label="owner: Ada King" src="/a.png" />);
  expect(screen.getByRole("img", { name: "owner: Ada King" })).toHaveAttribute("src", "/a.png");
});
