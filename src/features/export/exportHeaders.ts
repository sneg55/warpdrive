export function customFieldHeaders(
  columns: readonly string[],
  fieldNames: readonly string[],
): string[] {
  const taken = new Set(columns.map((column) => column.toLowerCase()));
  return fieldNames.map((name) => {
    let header = name;
    for (let n = 1; taken.has(header.toLowerCase()); n += 1) {
      header = n === 1 ? `${name} (custom field)` : `${name} (custom field ${n})`;
    }
    taken.add(header.toLowerCase());
    return header;
  });
}
