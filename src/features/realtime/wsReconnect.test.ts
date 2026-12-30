import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REALTIME_RECONNECT_DELAYS_MS } from "@/constants/realtimeReconnect";
import { type WsFrame, WsMultiplexer } from "./wsMultiplexer";

class FakeSocket {
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number }) => void) | null = null;
  readonly sent: { kind: string; channel?: string }[] = [];
  send(text: string): void {
    this.sent.push(JSON.parse(text) as { kind: string; channel?: string });
  }
  close(): void {
    this.onclose?.({ code: 1000 });
  }
  signIn(): void {
    this.onopen?.();
    this.onmessage?.({ data: JSON.stringify({ kind: "auth_ok" }) });
  }
  drop(code = 1006): void {
    this.onclose?.({ code });
  }
}

const LONGEST_WAIT_MS = Math.max(...REALTIME_RECONNECT_DELAYS_MS);

function setup() {
  const sockets: FakeSocket[] = [];
  const mintTicket = vi.fn(() => Promise.resolve("ticket"));
  const mux = new WsMultiplexer("ws://x", mintTicket, () => {
    const socket = new FakeSocket();
    sockets.push(socket);
    return socket as unknown as WebSocket;
  });
  const latest = (): FakeSocket => {
    const socket = sockets.at(-1);
    if (socket === undefined) throw new Error("no socket yet");
    return socket;
  };
  return { mux, sockets, mintTicket, latest };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("a dropped realtime connection", () => {
  it("comes back by itself and listens to the same channels again", async () => {
    const { mux, sockets, latest } = setup();
    mux.subscribe("pipeline:p1", vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    latest().signIn();
    latest().drop();
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS);
    expect(sockets).toHaveLength(2);
    latest().signIn();
    expect(latest().sent).toContainEqual({ kind: "subscribe", channel: "pipeline:p1" });
  });

  it("refreshes the page's data once back, since changes in between were missed", async () => {
    const { mux, latest } = setup();
    const board = vi.fn();
    mux.subscribe("pipeline:p1", board);
    await vi.advanceTimersByTimeAsync(0);
    latest().signIn();
    expect(board).not.toHaveBeenCalled();
    latest().drop();
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS);
    board.mockClear();
    latest().signIn();
    expect(board).toHaveBeenCalledExactlyOnceWith({ kind: "reconnect" } satisfies WsFrame);
  });

  it("waits longer after each failure, so a struggling server is not flooded", async () => {
    const { mux, sockets, latest } = setup();
    mux.subscribe("pipeline:p1", vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    for (const delay of REALTIME_RECONNECT_DELAYS_MS) {
      const before = sockets.length;
      latest().drop();
      await vi.advanceTimersByTimeAsync(delay / 2 - 1);
      expect(sockets).toHaveLength(before);
      await vi.advanceTimersByTimeAsync(delay / 2 + 1);
      expect(sockets).toHaveLength(before + 1);
    }
  });

  it("tries again when it cannot get a ticket, as during a network outage", async () => {
    const { mux, sockets, mintTicket } = setup();
    mintTicket.mockRejectedValueOnce(new Error("offline"));
    mux.subscribe("pipeline:p1", vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    expect(sockets).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS);
    expect(sockets).toHaveLength(1);
  });

  it("stays closed when the server says the session is over", async () => {
    const { mux, sockets, latest } = setup();
    mux.subscribe("pipeline:p1", vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    latest().drop(4401);
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS * 2);
    expect(sockets).toHaveLength(1);
  });

  it("is not reopened once nothing on the page listens", async () => {
    const { mux, sockets, latest } = setup();
    const off = mux.subscribe("pipeline:p1", vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    latest().signIn();
    latest().drop();
    off();
    await vi.advanceTimersByTimeAsync(LONGEST_WAIT_MS * 2);
    expect(sockets).toHaveLength(1);
  });
});
