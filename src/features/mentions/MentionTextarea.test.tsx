// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeAll, expect, it, vi } from "vitest";

const users = [
  { id: "11111111-1111-1111-1111-111111111111", name: "Ada Lovelace", avatarUrl: null },
  { id: "22222222-2222-2222-2222-222222222222", name: "Grace Hopper", avatarUrl: null },
  { id: "33333333-3333-3333-3333-333333333333", name: "Alan Turing", avatarUrl: null },
];
vi.mock("@/lib/trpc-client", () => ({
  trpc: { identity: { assignableUsers: { useQuery: () => ({ data: users }) } } },
}));

import { MentionTextarea } from "./MentionTextarea";

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  global.ResizeObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
});
afterEach(cleanup);

function setup(initial = "") {
  const seen = { body: initial };
  function Harness() {
    const [body, setBody] = useState(initial);
    seen.body = body;
    return <MentionTextarea aria-label="Note" value={body} onValueChange={setBody} />;
  }
  render(<Harness />);
  return { seen, user: userEvent.setup(), box: screen.getByLabelText<HTMLTextAreaElement>("Note") };
}
const optionNames = () =>
  screen.queryAllByRole("option").map((o) => o.lastElementChild?.textContent);

it("lists users on @, narrows as the name is typed, and inserts the picked one", async () => {
  const { seen, user, box } = setup();
  await user.type(box, "ask @");
  expect(optionNames()).toEqual(["Ada Lovelace", "Alan Turing", "Grace Hopper"]);
  await user.keyboard("gr");
  expect(optionNames()).toEqual(["Grace Hopper"]);
  await user.click(screen.getByRole("option", { name: "Grace Hopper" }));
  expect(box).toHaveValue("ask @Grace Hopper ");
  expect(box).toHaveFocus();
  await user.keyboard("please");
  expect(seen.body).toBe("ask @[Grace Hopper](22222222-2222-2222-2222-222222222222) please");
  expect(optionNames()).toEqual([]);
});

it("picks with the arrow keys and Enter without adding a line break", async () => {
  const { seen, user, box } = setup();
  await user.type(box, "@a{ArrowDown}");
  const active = screen.getByRole("option", { selected: true });
  expect(active).toHaveTextContent("Alan Turing");
  expect(box).toHaveAttribute("aria-activedescendant", active.id);
  await user.keyboard("{Enter}");
  expect(seen.body).toBe("@[Alan Turing](33333333-3333-3333-3333-333333333333) ");
});

it("closes on Escape and keeps what was typed, then Enter adds a line break again", async () => {
  const { seen, user, box } = setup();
  await user.type(box, "@ad{Escape}");
  expect(optionNames()).toEqual([]);
  await user.keyboard("{Enter}");
  expect(seen.body).toBe("@ad\n");
});

it("shows an existing mention by name when a saved body is edited", () => {
  const { box } = setup("hi @[Ada Lovelace](11111111-1111-1111-1111-111111111111)");
  expect(box).toHaveValue("hi @Ada Lovelace");
});

it("leaves the text alone on Shift+Tab and closes when the box loses focus", async () => {
  const { seen, user, box } = setup();
  await user.type(box, "@ad");
  await user.keyboard("{Shift>}{Tab}{/Shift}");
  expect(seen.body).toBe("@ad");
  expect(box).not.toHaveFocus();
  expect(optionNames()).toEqual([]);
});
