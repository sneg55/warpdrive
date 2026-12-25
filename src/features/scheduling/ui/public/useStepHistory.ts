"use client";
import { useEffect, useRef, useState } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/useIsomorphicLayoutEffect";

const STEP_KEY = "publicBookingStep";

function stepInHistory(): string | null {
  const state: unknown = window.history.state;
  if (typeof state !== "object" || state === null) return null;
  const step: unknown = Reflect.get(state, STEP_KEY);
  return typeof step === "string" ? step : null;
}

function writeStep(step: string | null): void {
  const state: unknown = window.history.state;
  window.history.replaceState({ ...(state as object | null), [STEP_KEY]: step }, "");
}

class StepTracker {
  private shown: string | null = null;
  private ownStepBack = false;
  private started = false;

  start = (): void => {
    window.history.scrollRestoration = "manual";
    if (!this.started) this.leave();
    this.started = true;
  };

  enter = (step: string): void => {
    this.shown = step;
    window.history.pushState({ [STEP_KEY]: step }, "");
  };

  leave = (): void => {
    this.shown = null;
    if (stepInHistory() === null) return;
    this.ownStepBack = true;
    window.history.back();
  };

  restoreAfterRouterRefresh = (): void => {
    if (this.shown !== null && stepInHistory() === null) writeStep(this.shown);
  };

  travelled = (follow: (step: string | null) => boolean): void => {
    if (this.ownStepBack) {
      this.ownStepBack = false;
      return;
    }
    const reached = stepInHistory();
    if (reached === this.shown) return;
    if (follow(reached)) this.shown = reached;
    else this.leave();
  };
}

export function useStepHistory(followTravel: (step: string | null) => boolean) {
  const [steps] = useState(() => new StepTracker());
  const follow = useRef(followTravel);
  useIsomorphicLayoutEffect(() => {
    follow.current = followTravel;
    steps.restoreAfterRouterRefresh();
  });
  useEffect(() => steps.start(), [steps]);
  useEffect(() => {
    const travelled = (): void => steps.travelled((step) => follow.current(step));
    window.addEventListener("popstate", travelled);
    return () => window.removeEventListener("popstate", travelled);
  }, [steps]);
  return { enterStep: steps.enter, leaveStep: steps.leave };
}
