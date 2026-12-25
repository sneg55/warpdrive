const MAX_CAUSE_DEPTH = 5;

function pgErrorField(e: unknown, field: "code" | "constraint"): string | undefined {
  let cur: unknown = e;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && typeof cur === "object" && cur !== null; depth++) {
    const value: unknown = Reflect.get(cur, field);
    if (typeof value === "string") return value;
    cur = "cause" in cur ? cur.cause : undefined;
  }
  return undefined;
}

export function pgErrorCode(e: unknown): string | undefined {
  return pgErrorField(e, "code");
}

export function pgErrorConstraint(e: unknown): string | undefined {
  return pgErrorField(e, "constraint");
}
