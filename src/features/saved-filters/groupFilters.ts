interface Groupable {
  favorite: boolean;
  builtin?: boolean;
}

function starredFirst<T extends Groupable>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => Number(b.favorite) - Number(a.favorite));
}

export function groupFilters<T extends Groupable>(
  items: readonly T[],
): { builtins: T[]; own: T[] } {
  return {
    builtins: starredFirst(items.filter((i) => i.builtin === true)),
    own: starredFirst(items.filter((i) => i.builtin !== true)),
  };
}
