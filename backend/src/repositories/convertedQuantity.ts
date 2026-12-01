import { sql, type SQLWrapper } from "drizzle-orm";
import { compatibleUnits, standardUnits, unitKey, unitSpec } from "../lib/statistics.js";

// PostgreSQL numeric arithmetic preserves the decimal quantities stored on records.
export function convertedQuantity(unitColumn: SQLWrapper, valueColumn: SQLWrapper, target: string) {
  const targetUnit = unitKey(target);
  const targetSpec = unitSpec(targetUnit);
  if (!targetSpec) {
    return sql<
      string | null
    >`case when btrim(${unitColumn})=${targetUnit} then ${valueColumn} else null end`;
  }
  const branches = Object.entries(standardUnits)
    .filter(([sourceUnit]) => compatibleUnits(sourceUnit, targetUnit))
    .map(
      ([sourceUnit, spec]) => sql`when lower(btrim(${unitColumn}))=${sourceUnit}
      then ${valueColumn}*${spec.factor}::numeric/${targetSpec.factor}::numeric`,
    );
  return sql<string | null>`case ${sql.join(branches, sql` `)} else null end`;
}
