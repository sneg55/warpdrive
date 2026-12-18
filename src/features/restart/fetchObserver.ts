import { readHealth } from "./healthProbe";

type Fetch = typeof fetch;

function requestUrl(input: Parameters<Fetch>[0], origin: string): URL {
  if (input instanceof Request) return new URL(input.url, origin);
  return new URL(input, origin);
}

export function observeFetch(original: Fetch, origin: string, onSuspect: () => void): Fetch {
  return async (input, init) => {
    const res = await original(input, init);
    const sameOrigin = requestUrl(input, origin).origin === origin;
    if (sameOrigin && readHealth(res.status, res.headers.get("content-type")) === "restarting") {
      onSuspect();
    }
    return res;
  };
}
