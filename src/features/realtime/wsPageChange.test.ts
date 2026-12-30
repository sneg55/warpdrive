import { expect, it, vi } from "vitest";
import { WsMultiplexer } from "./wsMultiplexer";

interface SentFrame {
  kind: string;
  channel?: string;
}

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  readonly sent: SentFrame[] = [];
  private isOpen = false;
  send(text: string): void {
    if (!this.isOpen) throw new Error("Still in CONNECTING state");
    this.sent.push(JSON.parse(text) as SentFrame);
  }
  close(): void {
    this.isOpen = false;
  }
  signIn(): void {
    this.isOpen = true;
    this.onopen?.();
    this.onmessage?.({ data: JSON.stringify({ kind: "auth_ok" }) });
  }
}

interface PendingTicket {
  resolve: (ticket: string) => void;
  reject: (reason: Error) => void;
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function changePageWhileConnecting() {
  const sockets: FakeSocket[] = [];
  const tickets: PendingTicket[] = [];
  const mux = new WsMultiplexer(
    "ws://x",
    () => new Promise<string>((resolve, reject) => tickets.push({ resolve, reject })),
    () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  );
  const leaveFirstPage = mux.subscribe("pipeline:p1", vi.fn());
  leaveFirstPage();
  mux.subscribe("deal:d1", vi.fn());
  return { mux, sockets, tickets };
}

it("opens one connection when the page changes before the first one is ready", async () => {
  const { sockets, tickets } = changePageWhileConnecting();
  for (const ticket of tickets) ticket.resolve("ticket");
  await settle();
  expect(sockets).toHaveLength(1);
  sockets[0]?.signIn();
  expect(sockets[0]?.sent).toContainEqual({ kind: "subscribe", channel: "deal:d1" });
});

it("ignores a failed ticket that belonged to the page already left", async () => {
  const { mux, sockets, tickets } = changePageWhileConnecting();
  tickets[0]?.reject(new Error("aborted"));
  await settle();
  mux.subscribe("deal:d2", vi.fn());
  expect(tickets).toHaveLength(2);
  tickets[1]?.resolve("ticket");
  await settle();
  expect(sockets).toHaveLength(1);
});
