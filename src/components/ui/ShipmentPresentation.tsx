import type { CSSProperties, ReactNode } from 'react';
import type { AppLocale } from '../../i18n/config';
import { formatLocalizedNumber } from '../../i18n/formatters';

// Tenant inbound shipment presentation only. Do not use for PO, outbound,
// integrity severity, generic task status or supplier aggregate records.
const receiptStyles = {
  pending: { background: '#93C5FD', color: '#1E3A8A', icon: 'clock' },
  partial: { background: '#FCD34D', color: '#78350F', icon: 'partial' },
  received: { background: '#86EFAC', color: '#14532D', icon: 'check' },
} as const;

type ReceiptStatus = keyof typeof receiptStyles;
type IconName = 'clock' | 'partial' | 'check' | 'calendar' | 'package';

function isReceiptStatus(status: string | null | undefined): status is ReceiptStatus {
  return status === 'pending' || status === 'partial' || status === 'received';
}

const inlineStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%',
  minWidth: 0, verticalAlign: 'middle', lineHeight: 1.35,
};

function ShipmentIcon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="14" height="14"
      style={{ flex: '0 0 14px', display: 'block' }} fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {name === 'clock' ? <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></> : null}
      {name === 'partial' ? <circle cx="12" cy="12" r="9" strokeDasharray="3 3"/> : null}
      {name === 'check' ? <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></> : null}
      {name === 'calendar' ? <><rect x="3" y="4" width="16" height="16" rx="2"/><path d="M7 2v4m8-4v4M3 9h16"/><circle cx="18" cy="17" r="5" fill="white"/><path d="M18 14v3l2 1"/></> : null}
      {name === 'package' ? <><path d="m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/></> : null}
    </svg>
  );
}

export function ShipmentStatusBadge({ status, label, fallback }: {
  status: string | null | undefined; label: string; fallback: ReactNode;
}) {
  // Preserve the caller's original representation for legacy/unrecognized states.
  if (!isReceiptStatus(status)) return <>{fallback}</>;
  const { background, color, icon } = receiptStyles[status];
  return <span data-shipment-receipt-status={status} style={{ ...inlineStyle, background, color,
    borderRadius: 8, padding: '4px 8px', fontSize: 12, fontWeight: 700,
    overflowWrap: 'normal', wordBreak: 'normal', flexShrink: 1, whiteSpace: 'normal' }}>
    <ShipmentIcon name={icon}/><span style={{ color: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', minWidth: 0, overflowWrap: 'anywhere' }}>{label}</span>
  </span>;
}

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

export function ShipmentDeliveryDate({ status, date, label }: {
  status: string | null | undefined; date: string | null | undefined; label: string;
}) {
  if (!isShipmentDeliveryOverdue(status, date)) return <>{label}</>;
  return <span data-shipment-overdue-date="true" style={{ ...inlineStyle, color: '#B91C1C', fontWeight: 700 }}>
    <ShipmentIcon name="calendar"/>{label}
  </span>;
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

export function ShipmentQuantity({ received, ordered }: { received: string; ordered: string }) {
  return <span data-shipment-quantity="received-ordered" style={{ ...inlineStyle, color: '#0F172A',
    fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
    <ShipmentIcon name="package"/><span style={{ color: 'inherit', fontSize: 'inherit', minWidth: 0, overflowWrap: 'anywhere' }}>{received} / {ordered}</span>
  </span>;
}

// Presentation only: inherit the host's existing link or non-link color.
export function ShipmentReference({ children }: { children: ReactNode }) {
  return <span data-shipment-reference="true" style={{ color: 'inherit', fontSize: 13, fontWeight: 800, overflowWrap: 'anywhere' }}>{children}</span>;
}
