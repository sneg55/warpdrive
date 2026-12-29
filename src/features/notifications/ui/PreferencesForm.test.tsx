// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NotificationType } from "@/constants/notificationTypes";
import { NOTIFICATION_TYPES } from "@/constants/notificationTypes";
import { STRINGS } from "@/constants/strings";

const installedKinds = vi.hoisted((): string[] => []);
vi.mock("@/extensions/shared/notificationKinds", () => ({
  extensionNotificationKinds: installedKinds,
}));

import { PreferencesForm } from "./PreferencesForm";

afterEach(() => {
  cleanup();
  installedKinds.length = 0;
});

const { columnInApp, columnEmail, typeLabels } = STRINGS.notifications.preferences;
const CORE_TYPES = NOTIFICATION_TYPES.filter((type) => type !== "extension");

type Prefs = Record<NotificationType, { inApp: boolean; email: boolean }>;

const allFalse: Prefs = Object.fromEntries(
  NOTIFICATION_TYPES.map((t) => [t, { inApp: false, email: false }]),
) as Prefs;

const allTrue: Prefs = Object.fromEntries(
  NOTIFICATION_TYPES.map((t) => [t, { inApp: true, email: true }]),
) as Prefs;

describe("PreferencesForm", () => {
  it("renders a toggle row for every core notification type", () => {
    render(<PreferencesForm prefs={allFalse} onChange={() => {}} />);
    expect(screen.getAllByTestId("pref-row")).toHaveLength(CORE_TYPES.length);
  });

  it("adds one row for all extension notifications once an extension declares a kind", () => {
    installedKinds.push("parcel_delivered", "parcel_lost");
    render(<PreferencesForm prefs={allFalse} onChange={() => {}} />);
    expect(screen.getAllByTestId("pref-row")).toHaveLength(CORE_TYPES.length + 1);
    expect(screen.getAllByText(typeLabels.extension)).toHaveLength(1);
  });

  it("renders an in-app and email switch per row, each with its accessible name", () => {
    render(<PreferencesForm prefs={allFalse} onChange={() => {}} />);
    expect(screen.getAllByRole("switch", { name: columnInApp })).toHaveLength(CORE_TYPES.length);
    expect(screen.getAllByRole("switch", { name: columnEmail })).toHaveLength(CORE_TYPES.length);
  });

  it("reflects the checked state through aria-checked", () => {
    render(<PreferencesForm prefs={allTrue} onChange={() => {}} />);
    expect(screen.getAllByRole("switch", { name: columnInApp })[0]!).toHaveAttribute(
      "aria-checked",
      "true",
    );
    cleanup();
    render(<PreferencesForm prefs={allFalse} onChange={() => {}} />);
    expect(screen.getAllByRole("switch", { name: columnInApp })[0]!).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("calls onChange with flipped inApp value when the in-app switch is toggled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PreferencesForm prefs={allFalse} onChange={onChange} />);
    const inAppToggles = screen.getAllByRole("switch", { name: columnInApp });
    await user.click(inAppToggles[0]!);
    expect(onChange).toHaveBeenCalledWith("mention", { inApp: true, email: false });
  });

  it("toggles the switch when its visible label text is clicked (label association)", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PreferencesForm prefs={allFalse} onChange={onChange} />);
    const inAppLabels = screen.getAllByText(columnInApp);
    await user.click(inAppLabels[0]!);
    expect(onChange).toHaveBeenCalledWith("mention", { inApp: true, email: false });
  });

  it("calls onChange with flipped email value when the email switch is toggled", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PreferencesForm prefs={allTrue} onChange={onChange} />);
    const emailToggles = screen.getAllByRole("switch", { name: columnEmail });
    await user.click(emailToggles[0]!);
    expect(onChange).toHaveBeenCalledWith("mention", { inApp: true, email: false });
  });
});
