// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VideoCallLinkBaseProvider } from "@/features/activities/VideoCallLinkBaseProvider";
import { VideoCallField } from "./VideoCallField";

afterEach(cleanup);

it("takes a pasted link", () => {
  const onChange = vi.fn();
  render(<VideoCallField value="" onChange={onChange} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Video call link" }), {
    target: { value: "https://meet.example.com/abc" },
  });
  expect(onChange).toHaveBeenCalledWith("https://meet.example.com/abc");
});

it("offers no generated link when the deployment has no meeting server", () => {
  render(<VideoCallField value="" onChange={vi.fn()} />);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("generates a link under the configured base", () => {
  const onChange = vi.fn();
  render(
    <VideoCallLinkBaseProvider base="https://meet.example.com">
      <VideoCallField value="" onChange={onChange} />
    </VideoCallLinkBaseProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Generate link" }));
  expect(onChange).toHaveBeenCalledWith(
    expect.stringMatching(/^https:\/\/meet\.example\.com\/[0-9a-f-]{36}$/),
  );
});

it("removes the link", () => {
  const onChange = vi.fn();
  render(<VideoCallField value="https://meet.example.com/abc" onChange={onChange} />);
  fireEvent.click(screen.getByRole("button", { name: "Remove video call link" }));
  expect(onChange).toHaveBeenCalledWith("");
});
