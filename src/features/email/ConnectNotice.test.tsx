// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { ConnectNotice } from "./ConnectNotice";

afterEach(cleanup);

it("tells the user a connected mailbox's sync was not queued, naming the error id and the recovery", () => {
  render(<ConnectNotice status="sync_not_queued" />);
  expect(screen.getByRole("alert")).toHaveTextContent(/sync could not be queued/);
  expect(screen.getByRole("alert")).toHaveTextContent("E_GMAIL_032");
  expect(screen.getByRole("alert")).toHaveTextContent(
    /If no mail arrives, disconnect the mailbox and connect it again/,
  );
});

it("tells the admin a team Reconnect signed in as another Google account, naming the error id", () => {
  render(<ConnectNotice status="account_mismatch" />);
  expect(screen.getByRole("alert")).toHaveTextContent(/different Google account/);
  expect(screen.getByRole("alert")).toHaveTextContent("E_GMAIL_033");
});

it("tells the user a failed connect failed", () => {
  render(<ConnectNotice status="error" />);
  expect(screen.getByRole("alert")).toHaveTextContent(/Connecting the mailbox failed/);
});

it.each([
  undefined,
  "ok",
  "<b>spoof</b>",
  ["sync_not_queued"],
])("renders nothing for %s", (status) => {
  const { container } = render(<ConnectNotice status={status} />);
  expect(container).toBeEmptyDOMElement();
});
