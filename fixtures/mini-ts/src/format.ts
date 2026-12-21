import { addMoney } from "./money.ts";

export function totalOf(items) {
  let total = 0;
  for (const item of items) {
    total = addMoney(total, item.price + item.tax);
  }
  return total;
}

export function receiptLine(items, name) {
  return `${name}: ${totalOf(items)}`;
}
