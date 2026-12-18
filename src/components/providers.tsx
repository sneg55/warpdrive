"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { type ReactNode, useState } from "react";
import superjson from "superjson";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RestartOverlay } from "@/features/restart/RestartOverlay";
import { makeQueryClient } from "@/lib/queryClient";
import { trpc } from "@/lib/trpc-client";

export function Providers({ children }: { children: ReactNode }): ReactNode {
  const [queryClient] = useState(() => makeQueryClient());
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })],
    }),
  );
  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider delayDuration={300}>
          {children}
          <RestartOverlay />
        </TooltipProvider>
      </QueryClientProvider>
    </trpc.Provider>
  );
}
