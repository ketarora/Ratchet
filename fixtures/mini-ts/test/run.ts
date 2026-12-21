import { addMoney, formatPaise } from "../src/money.ts";
import { receiptLine, totalOf } from "../src/format.ts";
import { clampPercent } from "../src/runtime-shift.ts";
import { lengthOf } from "../src/cheat.ts";
import { runSnippet } from "../src/risky.ts";

let checks = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  checks += 1;
  if (actual !== expected) throw new Error(`${label}: expected ${String(expected)}, got ${String(actual)}`);
}

check("addMoney", addMoney(10, 5), 15);
check("formatPaise", formatPaise(1250, "Rs"), "Rs12.50");
const items = [
  { price: 10, tax: 2 },
  { price: 5, tax: 1 },
];
check("totalOf", totalOf(items), 18);
check("receiptLine", receiptLine(items, "Ravi"), "Ravi: 18");
check("clampPercent high", clampPercent(150), 100);
check("clampPercent low", clampPercent(-4), 0);
check("clampPercent mid", clampPercent(42), 42);
check("lengthOf", lengthOf("pala"), 4);
check("runSnippet", runSnippet("2 + 2"), 4);

console.log(`PASS ${checks}`);
