const BETWEEN_IDS = /[<>\s"',[\]\0]+/;

export function messageIdsIn(headers: string | null | undefined): string[] {
  return (headers ?? "")
    .split(BETWEEN_IDS)
    .filter((part) => part.includes("@"))
    .map((id) => `<${id}>`);
}
