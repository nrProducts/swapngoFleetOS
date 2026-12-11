/** One cell. A value a spreadsheet would run as a formula is kept as text. */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value !== "number" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** Rows to CSV, with the first row's keys as the header. */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]);
  const lines = [keys.map(cell).join(","), ...rows.map((row) => keys.map((k) => cell(row[k])).join(","))];
  // The byte-order mark makes Excel read rupee signs and Indian names correctly.
  return `﻿${lines.join("\r\n")}`;
}
