import type { AppLocale } from '../i18n/config';
import { formatLocalizedNumber } from '../i18n/formatters';

// Visual emphasis only: same local-calendar comparison as the existing shipment
// overview. Do not modify the business overdue counter, receiving guards or API.
// Unknown/cancelled/received states never get a new overdue indicator.
export function isShipmentDeliveryOverdue(status: string | null | undefined, date: string | null | undefined, now = new Date()): boolean {
  if ((status !== 'pending' && status !== 'partial') || !date) return false;
  const day = date.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const delivery = new Date(`${day}T00:00:00`);
  if (!Number.isFinite(delivery.getTime()) || !Number.isFinite(now.getTime())) return false;
  // Date can normalize an impossible day (e.g. February 30); don't flag it.
  const [year, month, dayOfMonth] = day.split('-').map(Number);
  if (delivery.getFullYear() !== year || delivery.getMonth() + 1 !== month || delivery.getDate() !== dayOfMonth) return false;
  const today = new Date(now.getTime());
  today.setHours(0, 0, 0, 0);
  return delivery < today;
}

export function shipmentQuantityLabel(ui: (english: string) => string): string {
  // Existing translations, in the approved order. No new translation keys.
  return `${ui('Received')} / ${ui('Ordered')}`;
}

export function formatShipmentTotal(value: number | string | null | undefined, locale: AppLocale, fallback: (value: number | string | null | undefined) => string): string {
  // Preserve existing page fallbacks. For real quantities use the precision already
  // supported by shipment detail, rather than silently rounding in the PO table.
  if (value == null || (typeof value === 'string' && !value.trim())) return fallback(value);
  const number = Number(value);
  return Number.isFinite(number) ? formatLocalizedNumber(number, locale, { maximumFractionDigits: 10 }) : fallback(value);
}

