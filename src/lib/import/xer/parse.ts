/**
 * Minimal Primavera P6 .XER parser.
 *
 * XER is a line-oriented, tab-delimited text format:
 *   ERMHDR <version> ...        first line, file header (ignored)
 *   %T <TableName>              begins a table
 *   %F <field>\t<field>...      the table's column names
 *   %R <value>\t<value>...      one data row (zipped to the field names)
 *   %E                          end of file
 * Unknown record types are skipped. Pure: no I/O.
 */

export interface XerTable {
  fields: string[];
  rows: Record<string, string>[];
}

export interface XerDocument {
  tables: Record<string, XerTable>;
}

export function parseXer(text: string): XerDocument {
  const tables: Record<string, XerTable> = {};
  let current: XerTable | null = null;

  for (const rawLine of text.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (line === "") continue;
    const [tag, ...rest] = line.split("\t");

    switch (tag) {
      case "%T": {
        const name = rest[0];
        current = { fields: [], rows: [] };
        tables[name] = current;
        break;
      }
      case "%F": {
        if (current) current.fields = rest;
        break;
      }
      case "%R": {
        if (current) {
          const row: Record<string, string> = {};
          current.fields.forEach((f, i) => { row[f] = rest[i] ?? ""; });
          current.rows.push(row);
        }
        break;
      }
      // ERMHDR, %E, and any unknown record type are ignored.
      default:
        break;
    }
  }

  return { tables };
}
