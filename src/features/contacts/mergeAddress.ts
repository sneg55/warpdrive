type StoredAddress = Record<string, unknown>;

const COORDINATES = ["lat", "lng"] as const;

export function mergeAddress(stored: StoredAddress | null, sent: StoredAddress): StoredAddress {
  if (stored === null) return sent;
  const merged = { ...stored, ...sent };
  const placeChanged = Object.entries(sent).some(([part, value]) => stored[part] !== value);
  if (!placeChanged) return merged;
  for (const coordinate of COORDINATES) {
    if (sent[coordinate] === undefined) delete merged[coordinate];
  }
  return merged;
}
