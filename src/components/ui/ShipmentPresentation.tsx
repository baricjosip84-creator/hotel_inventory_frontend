import type { CSSProperties, ReactNode } from 'react';
import { isShipmentDeliveryOverdue } from '../../utils/shipmentPresentation';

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
    overflowWrap: 'normal', wordBreak: 'normal', flexShrink: 0, whiteSpace: 'nowrap' }}>
    <ShipmentIcon name={icon}/><span style={{ color: 'inherit', fontSize: 'inherit', lineHeight: 'inherit', minWidth: 0, flexShrink: 0, whiteSpace: 'nowrap', wordBreak: 'normal', overflowWrap: 'normal' }}>{label}</span>
  </span>;
}

export function ShipmentDeliveryDate({ status, date, label }: {
  status: string | null | undefined; date: string | null | undefined; label: string;
}) {
  if (!isShipmentDeliveryOverdue(status, date)) return <>{label}</>;
  return <span data-shipment-overdue-date="true" style={{ ...inlineStyle, color: '#B91C1C', fontWeight: 700 }}>
    <ShipmentIcon name="calendar"/>{label}
  </span>;
}

export function ShipmentQuantity({ received, ordered }: { received: string; ordered: string }) {
  return <span data-shipment-quantity="received-ordered" style={{ ...inlineStyle, color: '#0F172A',
    fontSize: 12, fontWeight: 700, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
    <ShipmentIcon name="package"/><span style={{ color: 'inherit', fontSize: 'inherit', minWidth: 0, overflowWrap: 'anywhere' }}>{received} / {ordered}</span>
  </span>;
}

// Presentation only: inherit the host's existing link or non-link color.
export function ShipmentReference({ children }: { children: ReactNode }) {
  return <span data-shipment-reference="true" style={{ color: 'inherit', fontSize: 16, fontWeight: 800, lineHeight: 1.35, wordBreak: 'normal', overflowWrap: 'anywhere' }}>{children}</span>;
}

// Presentation only: keep the existing supplier link, label and retired marker.
export function ShipmentSupplier({ children }: { children: ReactNode }) {
  return <span data-shipment-supplier="true" style={{ color: 'inherit', fontSize: 14, fontWeight: 600, lineHeight: 1.35, wordBreak: 'normal', overflowWrap: 'anywhere' }}>{children}</span>;
}
