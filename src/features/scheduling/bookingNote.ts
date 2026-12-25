import type { BookingAnswer } from "@/constants/scheduling";
import { escapeHtml } from "@/features/email/plainText";

const LINE_BREAK = /\r\n|\r|\n/g;

const inline = (text: string) => escapeHtml(text).replace(LINE_BREAK, "<br>");

export function bookingNote(a: { name: string; email: string; answers: BookingAnswer[] }): string {
  const who = `<p>${inline(a.name)}<br>${inline(a.email)}</p>`;
  const answered = a.answers.map(({ label, value }) => `<p>${inline(label)}: ${inline(value)}</p>`);
  return [who, ...answered].join("");
}
