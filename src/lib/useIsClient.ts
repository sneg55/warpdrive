"use client";
import { useSyncExternalStore } from "react";

const subscribeNoop = (): (() => void) => () => {};

export function useIsClient(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}
