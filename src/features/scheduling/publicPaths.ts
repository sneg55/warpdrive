import { BOOKING_PAGE_PREFIX, MANAGE_PAGE_PREFIX } from "@/constants/scheduling";

export function isPublicBookingPath(pathname: string): boolean {
  return pathname.startsWith(BOOKING_PAGE_PREFIX) || pathname.startsWith(MANAGE_PAGE_PREFIX);
}
