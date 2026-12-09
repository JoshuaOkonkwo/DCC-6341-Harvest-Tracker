import { describe, expect, it } from "vitest";
import { positiveAmountField } from "../../src/lib/fieldRules.js";
import { LIMIT_MESSAGES, LIMITS } from "../../src/lib/limits.js";

describe("positiveAmountField", () => {
  it("takes amounts up to the limit", () => {
    expect(positiveAmountField.parse(String(LIMITS.amount))).toBe(String(LIMITS.amount));
    expect(positiveAmountField.parse("2.5")).toBe("2.5");
  });

  it("refuses amounts over the limit", () => {
    const result = positiveAmountField.safeParse(`${LIMITS.amount}.5`);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(LIMIT_MESSAGES.amount);
  });
});
