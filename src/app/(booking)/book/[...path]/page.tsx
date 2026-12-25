import type { Metadata } from "next";
import type React from "react";
import { bookingTokenOf } from "@/features/scheduling/bookingAddress";
import { loadBookingPage, publicPageMetadata } from "@/features/scheduling/publicPage";
import { BookingPage } from "@/features/scheduling/ui/public/BookingPage";
import { Unavailable } from "@/features/scheduling/ui/public/Unavailable";

interface BookContext {
  params: Promise<{ path: string[] }>;
}

export async function generateMetadata({ params }: BookContext): Promise<Metadata> {
  return publicPageMetadata(await loadBookingPage(bookingTokenOf((await params).path)));
}

export default async function BookRoute({ params }: BookContext): Promise<React.ReactElement> {
  const page = await loadBookingPage(bookingTokenOf((await params).path));
  if (page.state !== "ready") return <Unavailable reason={page.state} />;
  return <BookingPage {...page.props} />;
}
