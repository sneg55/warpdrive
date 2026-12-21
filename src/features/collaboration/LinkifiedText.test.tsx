// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { LinkifiedText } from "./LinkifiedText";

afterEach(cleanup);

it("shows a mention as @name, without its id and without turning an email name into a link", () => {
  const { container } = render(
    <LinkifiedText text="ping @[jane@example.com](11111111-1111-1111-1111-111111111111) at https://example.com" />,
  );
  expect(container).toHaveTextContent("ping @jane@example.com at https://example.com");
  expect(screen.getAllByRole("link")).toHaveLength(1);
});
