import type { Table } from './types.ts';

export interface SchemaTable extends Table {
  /** The property name on the Prisma client. */
  client: string;
}

/** The models in a Prisma schema. Read as text, since only names and lines are needed. */
export function parseSchema(file: string, text: string): SchemaTable[] {
  const tables: SchemaTable[] = [];
  text.split('\n').forEach((line, i) => {
    const match = /^\s*model\s+([A-Za-z]\w*)\s*\{/.exec(line);
    if (match) tables.push({ id: `table:${match[1]}`, name: match[1]!, client: match[1]![0]!.toLowerCase() + match[1]!.slice(1), file, line: i + 1 });
  });
  return tables;
}
