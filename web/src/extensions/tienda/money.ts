const MONEY = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const NUMBER = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
const DATE = new Intl.DateTimeFormat('es-CO', {
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatMoney(value: number): string {
  return `$ ${MONEY.format(Number.isFinite(value) ? value : 0)}`;
}

export function formatNumber(value: number): string {
  return NUMBER.format(Number.isFinite(value) ? value : 0);
}

export function formatDate(epochMillis: number): string {
  return DATE.format(new Date(epochMillis));
}
