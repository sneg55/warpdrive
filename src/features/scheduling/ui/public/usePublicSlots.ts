"use client";
import { useQuery } from "@tanstack/react-query";
import { fetchSlots } from "./publicApi";

export const PUBLIC_SLOTS_KEY = "public-booking-slots";
const REUSE_MONTH_MS = 60_000;

interface SlotsQuery {
  basePath: string;
  range: { from: string; to: string } | null;
  enabled: boolean;
}

export function usePublicSlots({ basePath, range, enabled }: SlotsQuery) {
  const { from, to } = range ?? { from: "", to: "" };
  return useQuery({
    queryKey: [PUBLIC_SLOTS_KEY, basePath, from, to],
    queryFn: ({ signal }) => fetchSlots(basePath, { from, to }, signal),
    enabled: enabled && range !== null,
    staleTime: (query) => (query.state.data?.ok === true ? REUSE_MONTH_MS : 0),
    retry: false,
    refetchOnReconnect: false,
    networkMode: "always",
  });
}
