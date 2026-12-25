"use client";
import { type RefObject, useEffect, useRef } from "react";

export function useFocusOnIncrease<T extends HTMLElement>(count: number): RefObject<T | null> {
  const ref = useRef<T>(null);
  const highest = useRef(count);
  useEffect(() => {
    if (count <= highest.current) return;
    highest.current = count;
    ref.current?.focus();
  }, [count]);
  return ref;
}
