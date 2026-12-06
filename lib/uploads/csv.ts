/**
 * Minimal RFC 4180 CSV parser with no dependencies.
 *
 * - Handles quoted fields, escaped quotes (`""`), embedded commas and newlines.
 * - Accepts LF, CRLF and CR line endings and strips a leading UTF-8 BOM.
 * - A trailing newline does not create an extra row. Blank lines in the middle of
 *   the file are kept as `[""]` so callers can preserve line numbering.
 * - Throws on an unterminated quoted field.
 */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let dirty = false;
  let i = 0;

  while (i < src.length) {
    const ch = src[i];

    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          inQuotes = false;
          i += 1;
        }
      } else {
        field += ch;
        i += 1;
      }
      continue;
    }

    if (ch === '"' && field === "") {
      inQuotes = true;
      dirty = true;
      i += 1;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      dirty = true;
      i += 1;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      dirty = false;
      i += ch === "\r" && src[i + 1] === "\n" ? 2 : 1;
    } else {
      field += ch;
      dirty = true;
      i += 1;
    }
  }

  if (inQuotes) throw new Error("Unterminated quoted field in CSV.");
  if (dirty) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

export type CsvRecord = {
  /** 1-based line number in the file (header is line 1). */
  rowNumber: number;
  values: Record<string, string>;
};

export type CsvRecords = {
  headerErrors: string[];
  records: CsvRecord[];
};

/**
 * Maps rows to records keyed by header name. Header names are trimmed and lower-cased,
 * every required header must be present, extra columns are ignored, and fully blank
 * rows are skipped.
 */
export function csvToRecords(rows: readonly string[][], requiredHeaders: readonly string[]): CsvRecords {
  const [headerRow, ...body] = rows;
  if (!headerRow) return { headerErrors: ["The file is empty."], records: [] };

  const header = headerRow.map((cell) => cell.trim().toLowerCase());
  const missing = requiredHeaders.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    return {
      headerErrors: [
        `Missing required column(s): ${missing.join(", ")}. Expected header: ${requiredHeaders.join(",")}.`,
      ],
      records: [],
    };
  }

  const records: CsvRecord[] = [];
  body.forEach((cells, index) => {
    if (cells.every((cell) => cell.trim() === "")) return;
    const values: Record<string, string> = {};
    for (const name of requiredHeaders) {
      values[name] = (cells[header.indexOf(name)] ?? "").trim();
    }
    records.push({ rowNumber: index + 2, values });
  });
  return { headerErrors: [], records };
}
