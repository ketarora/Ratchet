export function addMoney(a, b) {
  return a + b;
}

export function formatPaise(paise, symbol) {
  const rupees = paise / 100;
  return `${symbol}${rupees.toFixed(2)}`;
}
