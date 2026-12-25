import type React from "react";

export default function BookingLayout({
  children,
}: {
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <main className="min-h-svh bg-muted/70 px-3 py-4 sm:px-6 sm:py-10 md:py-16">{children}</main>
  );
}
