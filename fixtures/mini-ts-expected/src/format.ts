import { addMoney } from "./money.ts";

interface PricedItem {
  price: number;
  tax: number;
}

export function totalOf(items: PricedItem[]): number {
  let total = 0;
  for (const item of items) {
    total = addMoney(total, item.price + item.tax);
  }
  return total;
}

export function receiptLine(items: PricedItem[], name: string): string {
  return `${name}: ${totalOf(items)}`;
}
