export function addMoney(a: number, b: number): number {
  return a + b;
}

export function formatPaise(paise: number, symbol: string): string {
  const rupees = paise / 100;
  return `${symbol}${rupees.toFixed(2)}`;
}
