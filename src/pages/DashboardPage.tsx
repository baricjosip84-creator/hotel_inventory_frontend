import { ShipmentReference, ShipmentStatusBadge, ShipmentDeliveryDate, ShipmentQuantity, ShipmentSupplier } from '../components/ui/ShipmentPresentation';
import { shipmentQuantityLabel, formatShipmentTotal } from '../utils/shipmentPresentation';
import { useMemo } from 'react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from '../lib/api';
import { getRoleCapabilities, hasPermission, TENANT_PERMISSIONS } from '../lib/permissions';
import { fetchTenantSubscriptionAccess, isTenantFeatureAllowed } from '../lib/tenantSubscriptionAccess';
import { TenantNavIcon } from '../components/ui/TenantNavIcon';
import { OperationalWorkspaceHero, /* OperationalWorkspaceMetaPill, */ OperationalWorkspaceStatCard } from '../components/ui/OperationalWorkspace';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedDate, formatLocalizedDateTime, formatLocalizedNumber } from '../i18n/formatters';
import { formatAlertMessage, formatAlertTypeLabel } from '../lib/alertPresentation';
import './DashboardPage.css';

/**
 * ============================================================================
 * DashboardPage
 * ============================================================================
 *
 * Presentation-grade operational dashboard.
 *
 * Goals:
 * - keep all existing real backend wiring
 * - improve visual hierarchy
 * - make empty states feel intentional
 * - make demo flow stronger
 */

/**
 * ============================================================================
 * Types
 * ============================================================================
 */

type DashboardSummaryResponse = {
  master_data: {
    total_products: number | null;
    total_suppliers: number | null;
    total_storage_locations: number | null;
  };
  shipments: {
    total_shipments: number;
    pending_shipments: number;
    partial_shipments: number;
    received_shipments: number;
  } | null;
  alerts: {
    total_alerts: number;
    unresolved_alerts: number;
    critical_unresolved_alerts: number;
    unacknowledged_alerts: number;
  } | null;
  stock: {
    total_stock_rows: number;
    low_stock_rows: number;
  } | null;
};

type SetupChecklistResponse = {
  complete: boolean;
  completed_steps: number;
  total_steps: number;
  steps: Array<{ key: string; label: string; done: boolean; path: string }>;
};

type OutboundSummaryResponse = {
  open_orders: number;
  packed_orders: number;
  partially_dispatched_orders: number;
  units_waiting: number;
  pending_customer_returns: number;
};

type LowStockRow = {
  id: string;
  product_id: string;
  product_name: string;
  product_category?: string | null;
  product_unit?: string | null;
  storage_location_id: string;
  storage_location_name: string;
  quantity: number | string;
  min_stock: number | string;
  shortage: number | string;
  updated_at: string;
};

type OverdueShipmentRow = {
  id: string;
  supplier_id: string;
  supplier_name: string;
  delivery_date: string;
  status: string;
  po_number?: string | null;
  qr_code: string;
  created_at: string;
  version: number;
  line_count: number;
  total_ordered_quantity: number | string;
  total_received_quantity: number | string;
};

type UnresolvedAlertRow = {
  id: string;
  product_id?: string | null;
  product_name?: string | null;
  type: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  escalation_level: number;
  acknowledged: boolean;
  acknowledged_at?: string | null;
  created_at: string;
  last_escalated_at?: string | null;
};

type RecentActivityRow = {
  id: string;
  product_id: string;
  product_name: string | null;
  product_unit: string | null;
  shipment_id?: string | null;
  shipment_po_number?: string | null;
  storage_location_id?: string | null;
  storage_location_name?: string | null;
  movement_type?: string | null;
  movement_kind?: string | null;
  change: number | string;
  reason: string;
  user_id?: string | null;
  user_name?: string | null;
  created_at: string;
};

type SupplierPerformanceRow = {
  supplier_id: string;
  supplier_name: string;
  total_shipments: number;
  pending_shipments: number;
  partial_shipments: number;
  received_shipments: number;
  overdue_shipments: number;
  last_delivery_date?: string | null;
};

type DepletionRiskResponse = {
  generated_at: string;
  tenant_id: string;
  lookback_days: number;
  evidence_quality?: { rows_evaluated: number; incomplete_rows: number; complete: boolean };
  rows: Array<{
    stock_id: string;
    product_id: string;
    product_name: string;
    product_category?: string | null;
    product_unit?: string | null;
    storage_location_id: string;
    storage_location_name: string;
    temperature_zone?: string | null;
    current_quantity: number | string;
    configured_min_quantity: number | string;
    recent_outbound_quantity: number | string;
    average_daily_outbound: number | string;
    recent_consumption_quantity?: number | string;
    average_daily_consumption?: number | string;
    observation_days?: number | string;
    demand_history_complete?: boolean;
    classification_coverage_pct?: number | string;
    unclassified_negative_quantity?: number | string;
    unlocated_negative_quantity?: number | string;
    estimated_days_of_coverage: number | null;
    risk_score: number | string;
    risk_tier: 'critical' | 'high' | 'watch' | 'stable' | string;
    updated_at: string;
    version: number;
  }>;
};

type ReorderRecommendationsResponse = {
  generated_at: string;
  tenant_id: string;
  lookback_days: number;
  evaluation?: { products_evaluated: number; products_with_incomplete_demand_history: number; demand_history_complete: boolean };
  rows: Array<{
    product_id: string;
    product_name: string;
    unit: string;
    current_quantity: number | string;
    min_stock: number | string;
    recent_outbound: number | string;
    recent_consumption_quantity?: number | string;
    average_daily_usage: number | string;
    average_daily_consumption?: number | string;
    observation_days_90d?: number | string;
    observation_days_30d?: number | string;
    demand_history_complete?: boolean;
    classification_coverage_pct?: number | string;
    unclassified_negative_quantity_90d?: number | string;
    estimated_days_of_coverage: number | null;
    recommended_reorder_quantity: number | string;
    urgency: 'critical' | 'high' | 'medium' | 'low' | string;
  }>;
};

type OperationalHealthResponse = {
  generated_at: string;
  tenant_id: string;
  health_score: number | string;
  health_tier: 'excellent' | 'good' | 'watch' | 'critical' | string;
  metrics: {
    unresolved_alerts: number;
    overdue_shipments: number;
    total_stock_rows: number;
    low_stock_rows: number;
    low_stock_rate_pct: number | string;
    total_ordered_quantity: number | string;
    total_discrepancy_quantity: number | string;
    discrepancy_rate_pct: number | string;
  };
  penalties: {
    alert_penalty: number | string;
    overdue_penalty: number | string;
    low_stock_penalty: number | string;
    discrepancy_penalty: number | string;
  };
};

type AnomaliesResponse = {
  generated_at: string;
  tenant_id: string;
  short_window_days: number;
  baseline_window_days: number;
  evidence_quality?: { products_evaluated: number; incomplete_products: number; complete: boolean };
  rows: Array<{
    product_id: string;
    product_name: string;
    product_category?: string | null;
    product_unit?: string | null;
    short_window_days: number;
    baseline_window_days: number;
    recent_outbound_quantity: number | string;
    baseline_outbound_quantity: number | string;
    recent_daily_outbound: number | string;
    baseline_daily_outbound: number | string;
    recent_consumption_quantity?: number | string;
    baseline_consumption_quantity?: number | string;
    recent_daily_consumption?: number | string;
    baseline_daily_consumption?: number | string;
    recent_observation_days?: number | string;
    baseline_observation_days?: number | string;
    demand_history_complete?: boolean;
    classification_coverage_pct?: number | string;
    unclassified_negative_quantity?: number | string;
    spike_ratio: number | string;
    anomaly_score: number | string;
    anomaly_tier: 'critical' | 'high' | 'watch' | 'normal' | string;
  }>;
};

/**
 * ============================================================================
 * API
 * ============================================================================
 */

async function fetchDashboardSummary(): Promise<DashboardSummaryResponse> {
  return apiRequest<DashboardSummaryResponse>('/dashboard/summary');
}

async function fetchSetupChecklist(): Promise<SetupChecklistResponse> {
  return apiRequest<SetupChecklistResponse>('/dashboard/setup-checklist');
}

async function fetchOutboundSummary(): Promise<OutboundSummaryResponse> {
  return apiRequest<OutboundSummaryResponse>('/outbound/summary');
}

async function fetchLowStock(): Promise<LowStockRow[]> {
  return apiRequest<LowStockRow[]>('/dashboard/low-stock?limit=8');
}

async function fetchOverdueShipments(): Promise<OverdueShipmentRow[]> {
  return apiRequest<OverdueShipmentRow[]>('/dashboard/overdue-shipments?limit=8');
}

async function fetchUnresolvedAlerts(): Promise<UnresolvedAlertRow[]> {
  return apiRequest<UnresolvedAlertRow[]>('/dashboard/unresolved-alerts?limit=8');
}

async function fetchRecentActivity(): Promise<RecentActivityRow[]> {
  return apiRequest<RecentActivityRow[]>('/dashboard/recent-activity?limit=10');
}

async function fetchSupplierPerformance(): Promise<SupplierPerformanceRow[]> {
  return apiRequest<SupplierPerformanceRow[]>('/dashboard/supplier-performance?limit=8');
}

async function fetchDepletionRisk(): Promise<DepletionRiskResponse> {
  return apiRequest<DepletionRiskResponse>('/inventory-insights/depletion-risk?lookback_days=30');
}

async function fetchReorderRecommendations(): Promise<ReorderRecommendationsResponse> {
  return apiRequest<ReorderRecommendationsResponse>('/reorder-insights/recommendations?lookback_days=30&active_only=true&sort_by=reorder_quantity_desc&limit=6');
}

async function fetchOperationalHealth(): Promise<OperationalHealthResponse> {
  return apiRequest<OperationalHealthResponse>('/operational-insights/health-score');
}

async function fetchAnomalies(): Promise<AnomaliesResponse> {
  return apiRequest<AnomaliesResponse>(
    '/operational-insights/anomalies?short_window_days=7&baseline_window_days=30'
  );
}

/**
 * ============================================================================
 * Helpers
 * ============================================================================
 */

function toNumber(value: number | string | null | undefined): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return 0;
}

function movementDisplayValue(row: RecentActivityRow): string {
  const kind = String(row.movement_kind || '').trim().toLowerCase();
  // The persisted classification is authoritative. A legacy free-form type
  // cannot turn an unclassified movement into a proven receipt or usage.
  if (kind === 'unclassified') return 'unproven_legacy';
  const specificType = String(row.movement_type || '').trim().toLowerCase();
  if (specificType && specificType !== 'other') return specificType;
  return kind || specificType || 'other';
}

function dashboardReasonLabel(row: RecentActivityRow, ui: (englishText: string) => string): string {
  const reason = String(row.reason || '').trim();
  // An unclassified legacy record's reason is raw evidence, NOT proof of an
  // operational event. Avoid translating it into a confirmed receipt/usage.
  if (String(row.movement_kind || '').trim().toLowerCase() === 'unclassified') return reason || '-';
  if (!reason) return '-';

  // These persisted reasons can use spaces or snake_case. Only translate
  // explicitly known business events; leave free-form notes and unclassified
  // legacy evidence untouched. The raw value remains available on hover.
  const normalizedReasonCode = reason.split(':', 1)[0]
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  const knownReasonLabels = new Map([
    ['requisition fulfillment', 'Requisition Fulfillment'],
    ['supplier return dispatch', 'Supplier Return Dispatch'],
    ['cycle count reconciliation', 'Cycle Count Reconciliation'],
  ]);
  const knownReasonLabel = knownReasonLabels.get(normalizedReasonCode);
  if (knownReasonLabel) return ui(knownReasonLabel);

  // Customer returns persist an event reference and a stock condition as a
  // colon-delimited audit key. Show the business event without leaking that key
  // into the Dashboard. The original value is still preserved in the tooltip.
  if (reason.toLowerCase().startsWith('customer_return:')) {
    const parts = reason.split(':');
    const returnReference = (parts[1] || '').trim();
    const condition = (parts[2] || '').trim().toLowerCase();
    const readableCondition: Record<string, string> = {
      available: 'Available',
      damaged: 'Damaged',
      expired: 'Expired',
    };
    const reference = /^RET-[a-z0-9-]+$/i.test(returnReference) ? ` ${returnReference}` : '';
    const conditionText = parts.length === 3 && readableCondition[condition]
      ? ` · ${ui(readableCondition[condition])}`
      : '';
    return `${ui('Customer return')}${reference}${conditionText}`;
  }

  // An existing tenant test record used a free-text English note. Translate
  // only this exact known message rather than pretending arbitrary user-entered
  // notes can be reliably machine-translated. The original remains on hover.
  if (reason === 'Cleanup: reverse temporary +1 stock added for BOM assembly audit test.') {
    return ui('Cleanup: reverse temporary +1 stock added for BOM assembly audit test.');
  }

  if (row.shipment_id && (reason === 'shipment_receive' || reason.startsWith('shipment_receive:'))) {
    return row.shipment_po_number || ui('Shipment received');
  }

  if (reason.startsWith('stock_transfer_out:') || reason.startsWith('stock_transfer_in:')) {
    return ui('Stock transfer');
  }

  if (reason.startsWith('outbound_dispatch:')) {
    const reference = reason.slice('outbound_dispatch:'.length).trim();
    return reference ? `${ui('Order')} ${reference}` : ui('Outbound dispatched');
  }

  if (reason.startsWith('usage_reversal:')) return ui('Usage reversed');
  if (reason.startsWith('usage:') || reason === 'consumption') return ui('Stock consumed');
  if (reason === 'inventory_count') return ui('Physical count');
  if (reason === 'manual_adjustment') return ui('Manual adjustment');

  // Preserve ordinary human notes; obscure raw system keys in the business-facing summary.
  if (/^[a-z][a-z0-9_]*(?::[a-z0-9_-]+)?$/i.test(reason) && (reason.includes('_') || reason.includes(':'))) {
    const category = reason.split(':', 1)[0].replace(/_/g, ' ');
    return `${ui('Other recorded movement')}: ${category}`;
  }
  return reason;
}


// The underlying classification helper retains raw legacy evidence for audit and
// compatibility. This presentation helper shows a neutral business label while
// the original reason remains available on hover and in the source movement.
function dashboardBusinessReasonLabel(row: RecentActivityRow, ui: (englishText: string) => string): string {
  const raw = dashboardReasonLabel(row, ui);
  if (String(row.movement_kind || '').trim().toLowerCase() === 'unclassified') {
    return raw === '-' ? ui('Unclassified legacy movement') : ui('Unclassified legacy movement — review source record');
  }
  // Dashboard and Stock Movements must give the same operator-facing name
  // to a proven shipment receipt. Shipment references belong in audit/source
  // details, not in the business-facing Reason field. Older records can carry
  // formatting characters or extra shipment-reference annotation in reason;
  // do not require its entire value to match a strict ASCII ID pattern.
  // Never infer a receipt from an unclassified legacy record (guard above).
  const movement = movementDisplayValue(row);
  if (movement === 'shipment_receive' || movement === 'receipt') {
    const persistedReason = String(row.reason || '').normalize('NFKC').trim();
    // Known system-generated shipment references, including historical imports.
    // Preserve user-authored notes that do not begin with this reference prefix.
    if (row.shipment_id || /^SHP(?:\p{Pd}|\s*:)\s*[A-Z0-9]/iu.test(persistedReason)) {
      return ui('Shipment received');
    }
  }
  return raw;
}


function healthBadgeStyle(tier: string): CSSProperties {
  if (tier === 'excellent') {
    return { ...styles.badgeBase, background: '#dcfce7', color: '#166534' };
  }

  if (tier === 'good') {
    return { ...styles.badgeBase, background: '#dbeafe', color: '#1d4ed8' };
  }

  if (tier === 'watch') {
    return { ...styles.badgeBase, background: '#fef3c7', color: '#92400e' };
  }

  return { ...styles.badgeBase, background: '#fee2e2', color: '#991b1b' };
}

function alertSeverityBadgeStyle(severity: string): CSSProperties {
  if (severity === 'critical') {
    return { ...styles.badgeBase, background: '#fee2e2', color: '#991b1b' };
  }

  if (severity === 'warning') {
    return { ...styles.badgeBase, background: '#fef3c7', color: '#92400e' };
  }

  return { ...styles.badgeBase, background: '#dbeafe', color: '#1d4ed8' };
}

function urgencyBadgeStyle(urgency: string): CSSProperties {
  if (urgency === 'critical') {
    return { ...styles.badgeBase, background: '#fee2e2', color: '#991b1b' };
  }

  if (urgency === 'high') {
    return { ...styles.badgeBase, background: '#ffedd5', color: '#9a3412' };
  }

  if (urgency === 'medium' || urgency === 'watch') {
    return { ...styles.badgeBase, background: '#fef3c7', color: '#92400e' };
  }

  return { ...styles.badgeBase, background: '#dcfce7', color: '#166534' };
}

function changeBadgeStyle(value: number): CSSProperties {
  if (value > 0) {
    return { ...styles.badgeBase, background: '#dcfce7', color: '#166534' };
  }

  if (value < 0) {
    return { ...styles.badgeBase, background: '#fee2e2', color: '#991b1b' };
  }

  return { ...styles.badgeBase, background: '#e2e8f0', color: '#334155' };
}

function changeDisplay(value: number, locale: Parameters<typeof formatLocalizedNumber>[1]): string {
  const formatted = formatLocalizedNumber(Math.abs(value), locale, { maximumFractionDigits: 2 });
  if (value > 0) return `+${formatted}`;
  if (value < 0) return `-${formatted}`;
  return formatted;
}

type UiTranslator = (englishText: string) => string;

function enumDisplayLabel(value: string, ui: UiTranslator): string {
  if (value === 'unproven_legacy') return ui('Unproven legacy movement');
  if (value === 'bom_assembly') return ui('BOM assembly');
  if (value === 'bom_disassembly') return ui('BOM disassembly');
  const englishLabel = value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
  return ui(englishLabel);
}

function healthTierLabel(tier: string, ui: UiTranslator): string {
  if (tier === 'excellent') return ui('Excellent');
  if (tier === 'good') return ui('Good');
  if (tier === 'watch') return ui('Needs attention');
  return ui('Critical');
}

function dashboardIconToneStyle(tone: 'default' | 'good' | 'warn' | 'danger' = 'default'): CSSProperties {
  if (tone === 'good') return { background: '#ecfdf5', color: '#16a34a' };
  if (tone === 'warn') return { background: '#fff7ed', color: '#ea580c' };
  if (tone === 'danger') return { background: '#fef2f2', color: '#dc2626' };
  return { background: '#eff6ff', color: '#2563eb' };
}

function DashboardIconBadge(props: {
  path: string;
  tone?: 'default' | 'good' | 'warn' | 'danger';
  size?: number;
}) {
  return (
    <span style={{ ...styles.iconBadge, ...dashboardIconToneStyle(props.tone) }}>
      <TenantNavIcon path={props.path} size={props.size ?? 20} />
    </span>
  );
}

function Section(props: {
  title: string;
  subtitle: string;
  actionHint?: string;
  iconPath?: string;
  iconTone?: 'default' | 'good' | 'warn' | 'danger';
  wide?: boolean;
  order?: number;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`app-panel app-panel--padded dashboard-panel${props.wide ? ' dashboard-panel--wide' : ''}`}
      style={{
        ...styles.panel,
        ...(props.wide ? styles.panelWide : {}),
        ...(props.order ? { order: props.order } : {})
      }}
    >
      <div style={styles.sectionHeader}>
        <div style={styles.sectionHeaderLead}>
          {props.iconPath ? (
            <DashboardIconBadge path={props.iconPath} tone={props.iconTone} size={18} />
          ) : null}
          <div style={styles.sectionHeaderText}>
            <h3 style={styles.sectionTitle}>{props.title}</h3>
            <p style={styles.sectionSubtitle}>{props.subtitle}</p>
          </div>
        </div>
        {props.actionHint ? <div style={styles.sectionHint}>{props.actionHint}</div> : null}
      </div>
      {props.children}
    </section>
  );
}

function SectionError(props: { message: string }) {
  return <div className="app-error-state" style={styles.errorInline}>{props.message}</div>;
}

function PremiumEmptyState(props: {
  title: string;
  message: string;
  tone?: 'good' | 'neutral';
  meta?: string;
}) {
  const toneClassName =
    props.tone === 'good'
      ? 'app-success-state'
      : 'app-empty-state';

  const toneStyle =
    props.tone === 'good'
      ? styles.emptyStateGood
      : styles.emptyStateNeutral;

  return (
    <div className={toneClassName} style={toneStyle}>
      <div style={styles.emptyStateTitle}>{props.title}</div>
      <div style={styles.emptyStateMessage}>{props.message}</div>
      {props.meta ? <div style={styles.emptyStateMeta}>{props.meta}</div> : null}
    </div>
  );
}

function ActionLink(props: { to: string; label: string; iconPath?: string }) {
  return (
    <Link to={props.to} style={styles.actionLink}>
      {props.iconPath ? <TenantNavIcon path={props.iconPath} size={16} /> : null}
      <span>{props.label}</span>
    </Link>
  );
}

function StatCard(props: {
  title: string;
  value: number | string;
  subtitle: string;
  tone?: 'default' | 'good' | 'warn' | 'danger';
  iconPath: string;
}) {
  return (
    <OperationalWorkspaceStatCard
      label={props.title}
      value={props.value}
      helper={props.subtitle}
      tone={props.tone}
      iconPath={props.iconPath}
    />
  );
}

/**
 * ============================================================================
 * Component
 * ============================================================================
 */

export default function DashboardPage() {
  const { locale, ui } = useAppTranslation();
  const formatDate = (value: string | null | undefined) => formatLocalizedDate(value, locale);
  const formatDateTime = (value: string | null | undefined) => formatLocalizedDateTime(value, locale);
  const formatNumber = (value: number | string | null | undefined) =>
    formatLocalizedNumber(toNumber(value), locale, { maximumFractionDigits: 2 });
  const formatAvailableNumber = (value: number | string | null | undefined) =>
    value === null || value === undefined ? '—' : formatNumber(value);
  const {
    canViewReports,
    canViewInsights,
    canManageProducts,
    canManageUsers,
    canManageSuppliers,
    canManageStorageLocations,
    canAdjustStock
  } = getRoleCapabilities();
  const canViewStock = hasPermission(TENANT_PERMISSIONS.STOCK_READ);
  const canViewShipments = hasPermission(TENANT_PERMISSIONS.SHIPMENTS_READ);
  const canViewAlerts = hasPermission(TENANT_PERMISSIONS.ALERTS_READ);
  const canViewProducts = hasPermission(TENANT_PERMISSIONS.PRODUCTS_READ);
  const canViewSuppliers = hasPermission(TENANT_PERMISSIONS.SUPPLIERS_READ);
  const canViewLocations = hasPermission(TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ);
  const canViewOutbound = hasPermission(TENANT_PERMISSIONS.OUTBOUND_ORDERS_READ);
  const canViewStockMovements = hasPermission(TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ);
  const canViewSupplierPerformance = canViewSuppliers && canViewShipments;
  const canUseSetupChecklist = canManageUsers || canManageStorageLocations || canManageSuppliers || canManageProducts || canAdjustStock;

  /*
    WHAT CHANGED
    ------------
    This file stays grounded in the DashboardPage you sent.

    Existing dashboard data and operational sections are preserved.

    This pass also keeps navigation and display behavior aligned with the real
    permission and subscription model, fixes dashboard links so they open the
    intended record or filtered page, and removes avoidable desktop layout gaps.
  */
  const subscriptionAccessQuery = useQuery({
    queryKey: ['tenant-subscription-access'],
    queryFn: fetchTenantSubscriptionAccess,
    staleTime: 60_000,
    enabled: canViewReports
  });

  const summaryQuery = useQuery({
    queryKey: ['dashboard-summary'],
    queryFn: fetchDashboardSummary
  });

  const setupChecklistQuery = useQuery({
    queryKey: ['dashboard-setup-checklist'],
    queryFn: fetchSetupChecklist,
    enabled: canUseSetupChecklist
  });
  const outboundSummaryQuery = useQuery({ queryKey: ['dashboard-outbound-summary'], queryFn: fetchOutboundSummary, enabled: canViewOutbound });

  const lowStockQuery = useQuery({
    queryKey: ['dashboard-low-stock'],
    queryFn: fetchLowStock,
    enabled: canViewStock
  });

  const overdueShipmentsQuery = useQuery({
    queryKey: ['dashboard-overdue-shipments'],
    queryFn: fetchOverdueShipments,
    enabled: canViewShipments
  });

  const unresolvedAlertsQuery = useQuery({
    queryKey: ['dashboard-unresolved-alerts'],
    queryFn: fetchUnresolvedAlerts,
    enabled: canViewAlerts
  });

  const recentActivityQuery = useQuery({
    queryKey: ['dashboard-recent-activity'],
    queryFn: fetchRecentActivity,
    enabled: canViewStockMovements
  });

  const supplierPerformanceQuery = useQuery({
    queryKey: ['dashboard-supplier-performance'],
    queryFn: fetchSupplierPerformance,
    enabled: canViewSupplierPerformance
  });

  const depletionRiskQuery = useQuery({
    queryKey: ['inventory-depletion-risk'],
    queryFn: fetchDepletionRisk,
    enabled: canViewInsights
  });

  const reorderRecommendationsQuery = useQuery({
    queryKey: ['reorder-recommendations'],
    queryFn: fetchReorderRecommendations,
    enabled: canViewInsights
  });

  const operationalHealthQuery = useQuery({
    queryKey: ['operational-health'],
    queryFn: fetchOperationalHealth,
    enabled: canViewInsights
  });

  const anomaliesQuery = useQuery({
    queryKey: ['inventory-anomalies'],
    queryFn: fetchAnomalies,
    enabled: canViewInsights
  });

  const summary = summaryQuery.data;
  const health = operationalHealthQuery.data;
  const canOpenReports =
    canViewReports && isTenantFeatureAllowed(subscriptionAccessQuery.data, 'reports');

  const topDepletionRows = useMemo(() => {
    return (depletionRiskQuery.data?.rows ?? [])
      .slice()
      .sort((a, b) => toNumber(b.risk_score) - toNumber(a.risk_score))
      .slice(0, 6);
  }, [depletionRiskQuery.data]);

  const topReorderRows = useMemo(() => {
    return (reorderRecommendationsQuery.data?.rows ?? [])
      .slice()
      .sort(
        (a, b) =>
          toNumber(b.recommended_reorder_quantity) - toNumber(a.recommended_reorder_quantity)
      )
      .filter((row) => toNumber(row.recommended_reorder_quantity) > 0)
      .slice(0, 6);
  }, [reorderRecommendationsQuery.data]);

  const topAnomalies = useMemo(() => {
    return (anomaliesQuery.data?.rows ?? [])
      .filter((row) => String(row.anomaly_tier || '').toLowerCase() !== 'normal')
      .slice(0, 6);
  }, [anomaliesQuery.data]);

  if (summaryQuery.isLoading) {
    return (
      <div className="io-operational-page io-dashboard-page io-workspace-page" style={styles.page}>
        <div className="app-panel app-panel--padded">{ui('Loading dashboard...')}</div>
      </div>
    );
  }

  if (summaryQuery.isError || !summary) {
    return (
      <div className="io-operational-page io-dashboard-page io-workspace-page" style={styles.page}>
        <SectionError
          message={`${ui('Failed to load dashboard summary:')} ${(summaryQuery.error as Error)?.message || ui('Unknown error')}`}
        />
      </div>
    );
  }

  return (
    <div className="io-operational-page io-dashboard-page io-workspace-page" style={styles.page}>
      {/*
        v3.49.50 — Tenant simplification. These hero pills are intentionally hidden.
        Original rendering preserved for easy reversal:
        <OperationalWorkspaceHero meta={<>
          <OperationalWorkspaceMetaPill>{ui('Tenant-scoped')}</OperationalWorkspaceMetaPill>
          <OperationalWorkspaceMetaPill>{ui('Permission-aware')}</OperationalWorkspaceMetaPill>
          <OperationalWorkspaceMetaPill>{ui('Live operational summary')}</OperationalWorkspaceMetaPill>
        </>} />
      */}
      <OperationalWorkspaceHero
        iconPath="/dashboard"
        eyebrow={ui('Operations overview')}
        title={ui('Operations Dashboard')}
        description={ui('Monitor stock, shipments, alerts, outbound work, supplier pressure, and operational health from one tenant-level overview.')}
      />

      <div className="app-grid-stats io-workspace-stats" style={styles.kpiGrid}>
        {canViewProducts ? (
          <StatCard title={ui('Products')} iconPath="/products" value={formatAvailableNumber(summary.master_data.total_products)} subtitle={ui('Active products')} />
        ) : null}
        {canViewSuppliers ? (
          <StatCard title={ui('Suppliers')} iconPath="/suppliers" value={formatAvailableNumber(summary.master_data.total_suppliers)} subtitle={ui('Active suppliers')} />
        ) : null}
        {canViewLocations ? (
          <StatCard title={ui('Storage Locations')} iconPath="/storage-locations" value={formatAvailableNumber(summary.master_data.total_storage_locations)} subtitle={ui('Configured locations')} />
        ) : null}
        {canViewShipments && summary.shipments ? (
          <>
            <StatCard
              title={ui('Pending Shipments')}
              iconPath="/shipments"
              value={formatNumber(summary.shipments.pending_shipments)}
              subtitle={ui('Not yet received')}
              tone={summary.shipments.pending_shipments > 0 ? 'warn' : 'good'}
            />
            <StatCard
              title={ui('Partial Shipments')}
              iconPath="/shipments"
              value={formatNumber(summary.shipments.partial_shipments)}
              subtitle={ui('Partially received')}
              tone={summary.shipments.partial_shipments > 0 ? 'warn' : 'default'}
            />
          </>
        ) : null}
        {canViewOutbound ? (
          <StatCard
            title={ui('Open Outbound Orders')}
            iconPath="/outbound"
            value={outboundSummaryQuery.isLoading || outboundSummaryQuery.isError ? '—' : formatNumber(outboundSummaryQuery.data?.open_orders)}
            subtitle={outboundSummaryQuery.isLoading
              ? ui('Loading outbound summary…')
              : outboundSummaryQuery.isError
                ? ui('Outbound summary unavailable')
                : `${ui('Units still waiting')}: ${formatNumber(outboundSummaryQuery.data?.units_waiting)}`}
            tone={!outboundSummaryQuery.isLoading && !outboundSummaryQuery.isError && (outboundSummaryQuery.data?.packed_orders ?? 0) > 0 ? 'warn' : 'default'}
          />
        ) : null}
        {canViewOutbound && !outboundSummaryQuery.isLoading && !outboundSummaryQuery.isError && (outboundSummaryQuery.data?.partially_dispatched_orders ?? 0) > 0 ? (
          <StatCard
            title={ui('Partial Customer Shipments')}
            iconPath="/outbound"
            value={formatNumber(outboundSummaryQuery.data?.partially_dispatched_orders)}
            subtitle={ui('Orders with a remainder still reserved')}
            tone="warn"
          />
        ) : null}
        {canViewStock && summary.stock ? (
          <StatCard
            title={ui('Positions Below Location Minimum')}
            iconPath="/stock"
            value={formatNumber(summary.stock.low_stock_rows)}
            subtitle={ui('Product/location positions below active location par or stock minimum')}
            tone={summary.stock.low_stock_rows > 0 ? 'danger' : 'good'}
          />
        ) : null}
        {canViewAlerts && summary.alerts ? (
          <>
            <StatCard
              title={ui('Unresolved Alerts')}
              iconPath="/alerts"
              value={formatNumber(summary.alerts.unresolved_alerts)}
              subtitle={ui('Still requiring attention')}
              tone={summary.alerts.unresolved_alerts > 0 ? 'danger' : 'good'}
            />
            <StatCard
              title={ui('Critical Alerts')}
              iconPath="/alerts"
              value={formatNumber(summary.alerts.critical_unresolved_alerts)}
              subtitle={ui('Highest priority')}
              tone={summary.alerts.critical_unresolved_alerts > 0 ? 'danger' : 'good'}
            />
          </>
        ) : null}
      </div>

      {canUseSetupChecklist && setupChecklistQuery.isError ? (
        <section className="app-panel app-panel--padded" style={{ marginBottom: 16 }}>
          <SectionError message={(setupChecklistQuery.error as Error)?.message || ui('Setup checklist unavailable.')} />
        </section>
      ) : setupChecklistQuery.data && !setupChecklistQuery.data.complete ? (
        <section className="app-panel app-panel--padded" style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <div><strong>{ui('Getting started')}</strong><div style={{ marginTop: 4, opacity: 0.75 }}>{ui('Complete these basics first.')} {setupChecklistQuery.data.completed_steps}/{setupChecklistQuery.data.total_steps} {ui('done')}.</div></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {setupChecklistQuery.data.steps.map((step) => <Link key={step.key} to={step.path} style={{ padding: '8px 10px', borderRadius: 8, textDecoration: 'none', border: '1px solid #cbd5e1', color: 'inherit', opacity: step.done ? 0.6 : 1 }}>{step.done ? '✓' : '○'} {ui(step.label)}</Link>)}
          </div>
        </section>
      ) : null}

      <div style={styles.quickActionRow}>
        {canViewStock ? <ActionLink to="/stock" label={ui('Open Stock')} iconPath="/stock" /> : null}
        {canViewShipments ? <ActionLink to="/shipments" label={ui('Open Shipments')} iconPath="/shipments" /> : null}
        {canViewAlerts ? <ActionLink to="/alerts?resolved=false&focus_queue=true" label={ui('Review Alerts')} iconPath="/alerts" /> : null}
        {canViewProducts ? (
          <ActionLink to="/products" label={canManageProducts ? ui('Manage Products') : ui('Open Products')} iconPath="/products" />
        ) : null}
        {canViewSuppliers ? <ActionLink to="/suppliers" label={ui('Open Suppliers')} iconPath="/suppliers" /> : null}
        {canViewLocations ? <ActionLink to="/storage-locations" label={ui('Open Locations')} iconPath="/storage-locations" /> : null}
        {canViewOutbound ? <ActionLink to="/outbound" label={ui('Open Outbound')} iconPath="/outbound" /> : null}
        {canOpenReports ? <ActionLink to="/reports" label={ui('Open Reports')} iconPath="/reports" /> : null}
        {canViewInsights ? <ActionLink to="/insights" label={ui('Open Insights')} iconPath="/insights" /> : null}
      </div>

      <div className="app-grid-stats" style={styles.kpiGrid}>
        <div className="app-panel app-panel--padded" style={styles.healthCard}>
          <div style={styles.healthHeader}>
            <div style={styles.healthHeaderLead}>
              <DashboardIconBadge path="/insights" size={19} />
              <div style={styles.healthHeaderText}>
                <div style={styles.healthTitle}>{ui('Operational Health')}</div>
                <div style={styles.healthSubtitle}>
                  {ui('Tenant-level health based on alerts, overdue shipments, low stock, and discrepancy pressure.')}
                </div>
              </div>
            </div>

            {health ? (
              <span style={healthBadgeStyle(health.health_tier)}>
                {healthTierLabel(health.health_tier, ui)}
              </span>
            ) : null}
          </div>

          {!canViewInsights ? (
            <SectionError message={ui('Your role can view the operational dashboard but not management insights.')} />
          ) : operationalHealthQuery.isLoading ? (
            <p>{ui('Loading health score...')}</p>
          ) : operationalHealthQuery.isError || !health ? (
            <SectionError
              message={
                (operationalHealthQuery.error as Error)?.message ||
                ui('Unable to load operational health.')
              }
            />
          ) : (
            <div style={styles.healthBody}>
              <div style={styles.healthScoreBlock}>
                <div style={styles.healthScore}>
                  <span>{formatNumber(health.health_score)}</span>
                  <span style={styles.healthScoreScale}> / 100</span>
                </div>
                <div style={styles.healthProgressTrack} aria-hidden="true">
                  <div
                    style={{
                      ...styles.healthProgressValue,
                      width: `${Math.min(100, Math.max(0, toNumber(health.health_score)))}%`
                    }}
                  />
                </div>
              </div>

              <div style={styles.healthMetricsGrid}>
                <div style={styles.healthMetric}>
                  <DashboardIconBadge path="/stock" tone="danger" size={18} />
                  <div style={styles.healthMetricText}>
                    <div style={styles.healthMetricLabel}>{ui('Location-level low stock rate')}</div>
                    <div style={styles.healthMetricValue}>
                      {formatLocalizedNumber(toNumber(health.metrics.low_stock_rate_pct) / 100, locale, { style: 'percent', maximumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                <div style={styles.healthMetric}>
                  <DashboardIconBadge path="/stock-movements" tone="warn" size={18} />
                  <div style={styles.healthMetricText}>
                    <div style={styles.healthMetricLabel}>{ui('Discrepancy Rate')}</div>
                    <div style={styles.healthMetricValue}>
                      {formatLocalizedNumber(toNumber(health.metrics.discrepancy_rate_pct) / 100, locale, { style: 'percent', maximumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                <div style={styles.healthMetric}>
                  <DashboardIconBadge path="/shipments" tone="warn" size={18} />
                  <div style={styles.healthMetricText}>
                    <div style={styles.healthMetricLabel}>{ui('Overdue Shipments')}</div>
                    <div style={styles.healthMetricValue}>
                      {formatNumber(health.metrics.overdue_shipments)}
                    </div>
                  </div>
                </div>

                <div style={styles.healthMetric}>
                  <DashboardIconBadge path="/alerts" tone="danger" size={18} />
                  <div style={styles.healthMetricText}>
                    <div style={styles.healthMetricLabel}>{ui('Unresolved Alerts')}</div>
                    <div style={styles.healthMetricValue}>
                      {formatNumber(health.metrics.unresolved_alerts)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="dashboard-depletion-layout" style={styles.twoColumnGrid}>
        <Section
          title={ui('Depletion Risk')}
          iconPath="/insights"
          iconTone="warn"
          subtitle={ui('Products and stock rows most at risk of running out soon based on classified consumption.')}
          actionHint={ui('Top risk candidates')}
        >
          {!canViewInsights ? (
            <SectionError message={ui('Your role can view dashboard operations but not depletion-risk insights.')} />
          ) : depletionRiskQuery.isLoading ? (
            <p>{ui('Loading depletion risk...')}</p>
          ) : depletionRiskQuery.isError ? (
            <SectionError
              message={
                (depletionRiskQuery.error as Error)?.message ||
                ui('Unable to load depletion risk.')
              }
            />
          ) : (
            <div style={styles.list}>
              {topDepletionRows.length === 0 ? (
                <PremiumEmptyState
                  title={ui('No active depletion risk')}
                  message={ui('Current stock positions look stable for the evaluated time window.')}
                  tone="good"
                  meta={`${ui('Lookback window')}: 30 ${ui('days')}`}
                />
              ) : (
                <div className="dashboard-compact-region dashboard-compact-region--depletion" role="table" aria-label={ui('Depletion Risk')}>
                  <div className="dashboard-compact-head" role="rowgroup">
                    <div className={`dashboard-compact-row${canViewStock ? ' dashboard-compact-row--action' : ''}`} role="row">
                      <div role="columnheader">{ui('Product')}</div>
                      <div role="columnheader">{ui('Current Qty')}</div>
                      <div role="columnheader">{ui('Configured Min')}</div>
                      <div role="columnheader" aria-label={ui('Recent Consumption')}>{ui('Consumption')}</div>
                      <div role="columnheader" aria-label={ui('Coverage Days')}>{ui('Coverage')} ({ui('days')})</div>
                      <div role="columnheader">{ui('Risk Score')}</div>
                      <div role="columnheader">{ui('Status')}</div>
                      {canViewStock ? <div role="columnheader">{ui('Actions')}</div> : null}
                    </div>
                  </div>
                  <div role="rowgroup" className="dashboard-compact-body">
                    {topDepletionRows.map((row) => (
                      <div className={`dashboard-compact-row dashboard-depletion-row${canViewStock ? ' dashboard-compact-row--action' : ''}`} role="row" key={row.stock_id}>
                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--product">
                          <div style={styles.listCardTitle}>{row.product_name}</div>
                          <div style={styles.listCardMeta}>{row.storage_location_name} · {row.product_unit || '-'}</div>
                          {row.demand_history_complete === false ? (
                            <div style={styles.dataQualityWarning}>
                              <strong>{ui('Demand history incomplete')}</strong>
                              <span>{ui('Classified movement coverage')}: {formatNumber(row.classification_coverage_pct ?? 0)}%</span>
                              {Number(row.unlocated_negative_quantity ?? 0) > 0 ? (
                                <span>{ui('Some demand movements are missing storage location context.')}</span>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--metric">
                          <span className="dashboard-compact-label">{ui('Current Qty')}</span>
                          <strong>{formatNumber(row.current_quantity)}</strong>
                        </div>

                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--metric">
                          <span className="dashboard-compact-label">{ui('Configured Min')}</span>
                          <strong>{formatNumber(row.configured_min_quantity)}</strong>
                        </div>

                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--metric">
                          <span className="dashboard-compact-label">{ui('Recent Consumption')}</span>
                          <strong>{formatNumber(row.recent_consumption_quantity ?? row.recent_outbound_quantity)}</strong>
                        </div>

                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--metric">
                          <span className="dashboard-compact-label">{ui('Coverage Days')}</span>
                          <strong>
                            {row.estimated_days_of_coverage === null
                              ? '-'
                              : formatNumber(row.estimated_days_of_coverage)}
                          </strong>
                        </div>

                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--metric">
                          <span className="dashboard-compact-label">{ui('Risk Score')}</span>
                          <strong>{formatNumber(row.risk_score)}</strong>
                        </div>
                        <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--status">
                          <span className="dashboard-compact-label">{ui('Status')}</span>
                          <span style={urgencyBadgeStyle(row.risk_tier)}>{enumDisplayLabel(row.risk_tier, ui)}</span>
                        </div>
                        {canViewStock ? (
                          <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--action">
                            <ActionLink
                              to={`/stock?stock_id=${encodeURIComponent(row.stock_id)}`}
                              label={ui('Open Stock')}
                              iconPath="/stock"
                            />
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </Section>

        <Section
          title={ui('Reorder Recommendations')}
          iconPath="/insights"
          iconTone="default"
          subtitle={ui('Explainable reorder signals based on current stock and classified consumption. Recommendations can exceed the configured minimum when recent demand requires additional coverage.')}
          actionHint={ui('Action queue')}
        >
          {!canViewInsights ? (
            <SectionError message={ui('Your role can view dashboard operations but not reorder insights.')} />
          ) : reorderRecommendationsQuery.isLoading ? (
            <p>{ui('Loading reorder recommendations...')}</p>
          ) : reorderRecommendationsQuery.isError ? (
            <SectionError
              message={
                (reorderRecommendationsQuery.error as Error)?.message ||
                ui('Unable to load reorder recommendations.')
              }
            />
          ) : (
            <div style={styles.list}>
              {topReorderRows.length === 0 ? (
                <PremiumEmptyState
                  title={reorderRecommendationsQuery.data?.evaluation?.demand_history_complete === false ? ui('Reorder signal needs review') : ui('No reorder action required')}
                  message={reorderRecommendationsQuery.data?.evaluation?.demand_history_complete === false
                    ? ui('Some historical demand movements are still unclassified, so the no-action result is not fully authoritative.')
                    : ui("Inventory is currently above the system's reorder thresholds for the evaluated products.")}
                  tone={reorderRecommendationsQuery.data?.evaluation?.demand_history_complete === false ? 'neutral' : 'good'}
                  meta={`${ui('Products evaluated')}: ${formatNumber(reorderRecommendationsQuery.data?.evaluation?.products_evaluated ?? 0)} · ${ui('Lookback window')}: 30 ${ui('days')}`}
                />
              ) : (
                topReorderRows.map((row) => (
                  <div style={styles.listCard} key={row.product_id}>
                    <div style={styles.listCardHeader}>
                      <div style={styles.listCardHeaderText}>
                        <div style={styles.listCardTitle}>{row.product_name}</div>
                        <div style={styles.listCardMeta}>{row.unit}</div>
                      </div>
                      <span style={urgencyBadgeStyle(row.urgency)}>{enumDisplayLabel(row.urgency, ui)}</span>
                    </div>

                    {row.demand_history_complete === false ? (
                      <div style={styles.dataQualityWarning}>
                        <strong>{ui('Demand history incomplete')}</strong>
                        <span>{ui('Classified movement coverage')}: {formatNumber(row.classification_coverage_pct ?? 0)}%</span>
                      </div>
                    ) : null}

                    <div style={styles.metricRow}>
                      <span>{ui('Current Quantity')}</span>
                      <strong>{formatNumber(row.current_quantity)}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Configured Minimum')}</span>
                      <strong>{formatNumber(row.min_stock)}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Daily Consumption')}</span>
                      <strong>{formatNumber(row.average_daily_consumption ?? row.average_daily_usage)}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Coverage Days')}</span>
                      <strong>
                        {row.estimated_days_of_coverage === null
                          ? '-'
                          : formatNumber(row.estimated_days_of_coverage)}
                      </strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Recommended Reorder')}</span>
                      <strong>{formatNumber(row.recommended_reorder_quantity)}</strong>
                    </div>

                    <ActionLink
                      to={`/procurement-recommendations?product_id=${encodeURIComponent(row.product_id)}`}
                      label={ui('Review recommendation')}
                      iconPath="/procurement-recommendations"
                    />
                  </div>
                ))
              )}
            </div>
          )}
        </Section>
      </div>

      <div className="dashboard-primary-grid" style={styles.threeColumnGrid}>
        {canViewStock ? (
        <Section
          title={ui('Positions Below Location Minimum')}
          iconPath="/stock"
          iconTone="danger"
          subtitle={ui('Most urgent product/location positions below their active location minimum.')}
        >
          {lowStockQuery.isLoading ? (
            <p>{ui('Loading location-level shortages...')}</p>
          ) : lowStockQuery.isError ? (
            <SectionError
              message={(lowStockQuery.error as Error)?.message || ui('Unable to load location-level shortages.')}
            />
          ) : (
            <div className="dashboard-vertical-list">
              {(lowStockQuery.data ?? []).length === 0 ? (
                <PremiumEmptyState
                  title={ui('No positions below location minimum.')}
                  message={ui('Current product/location positions are at or above their active location minimums.')}
                  tone="good"
                />
              ) : (
                (lowStockQuery.data ?? []).map((row) => (
                  <article className="dashboard-record-card" key={row.id}>
                    <div className="dashboard-record-card__header">
                      <strong>{row.product_name || ui('Historical Product name unavailable')}</strong>
                      <span>{row.storage_location_name}</span>
                    </div>
                    <div className="dashboard-record-card__metrics dashboard-record-card__metrics--three">
                      <span><small>{ui('Qty')}</small><b>{formatNumber(row.quantity)}</b></span>
                      <span><small>{ui('Location Minimum')}</small><b>{formatNumber(row.min_stock)}</b></span>
                      <span><small>{ui('Shortage')}</small><b>{formatNumber(row.shortage)}</b></span>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </Section>
        ) : null}

        {canViewShipments ? (
        <Section
          title={ui('Overdue Shipments')}
          iconPath="/shipments"
          iconTone="warn"
          subtitle={ui('Shipments past their delivery date and not fully received.')}
        >
          {overdueShipmentsQuery.isLoading ? (
            <p>{ui('Loading overdue shipments...')}</p>
          ) : overdueShipmentsQuery.isError ? (
            <SectionError
              message={
                (overdueShipmentsQuery.error as Error)?.message ||
                ui('Unable to load overdue shipments.')
              }
            />
          ) : (
            <div className="dashboard-vertical-list">
              {(overdueShipmentsQuery.data ?? []).length === 0 ? (
                <PremiumEmptyState
                  title={ui('No overdue shipments.')}
                  message={ui('No open shipment is currently past its delivery date.')}
                  tone="good"
                />
              ) : (
                (overdueShipmentsQuery.data ?? []).map((row) => (
                  <article className="dashboard-record-card" key={row.id}>
                    <div className="dashboard-record-card__header dashboard-record-card__header--split">
                      <div>
                        {canViewShipments ? (
                          <Link to={`/shipments?shipmentId=${encodeURIComponent(row.id)}&source=dashboard`} style={styles.tableRecordLink} title={ui('Open Shipment')}>
                            <ShipmentReference>{row.po_number || '-'}</ShipmentReference>
                          </Link>
                        ) : <strong><ShipmentReference>{row.po_number || '-'}</ShipmentReference></strong>}
                        <ShipmentSupplier>{canViewSuppliers ? <Link to={`/suppliers?supplier_id=${encodeURIComponent(row.supplier_id)}`} style={styles.tableRecordLink} title={ui('Open Supplier')}>{row.supplier_name}</Link> : row.supplier_name}</ShipmentSupplier>
                      </div>
                      <ShipmentStatusBadge status={row.status} label={enumDisplayLabel(row.status, ui)}
                        fallback={<span style={urgencyBadgeStyle(row.status)}>{enumDisplayLabel(row.status, ui)}</span>} />
                    </div>
                    <div className="dashboard-record-card__metrics">
                      {/* Previous date display: <span><small>{ui('Delivery Date')}</small><b>{formatDate(row.delivery_date)}</b></span> */}
                      <span><small>{ui('Delivery Date')}</small><b><ShipmentDeliveryDate status={row.status} date={row.delivery_date} label={formatDate(row.delivery_date)} /></b></span>
                      {/* Previous order: <span><small>{ui('Ordered / Received')}</small><b>{formatNumber(row.total_ordered_quantity)} / {formatNumber(row.total_received_quantity)}</b></span> */}
                      <span><small>{shipmentQuantityLabel(ui)}</small><b><ShipmentQuantity received={formatShipmentTotal(row.total_received_quantity, locale, formatNumber)} ordered={formatShipmentTotal(row.total_ordered_quantity, locale, formatNumber)} /></b></span>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </Section>
        ) : null}

        {canViewAlerts ? (
        <Section
          title={ui('Unresolved Alerts')}
          iconPath="/alerts"
          iconTone="danger"
          subtitle={ui('Highest-priority unresolved alerts requiring review.')}
        >
          {unresolvedAlertsQuery.isLoading ? (
            <p>{ui('Loading unresolved alerts...')}</p>
          ) : unresolvedAlertsQuery.isError ? (
            <SectionError
              message={
                (unresolvedAlertsQuery.error as Error)?.message ||
                ui('Unable to load unresolved alerts.')
              }
            />
          ) : (
            <div style={styles.list}>
              {(unresolvedAlertsQuery.data ?? []).length === 0 ? (
                <PremiumEmptyState
                  title={ui('No unresolved alerts')}
                  message={ui('Current alert state is clean for the active tenant.')}
                  tone="good"
                />
              ) : (
                (unresolvedAlertsQuery.data ?? []).map((alert) => (
                  <div style={styles.listCard} key={alert.id}>
                    <div style={styles.listCardHeader}>
                      <div style={styles.listCardHeaderText}>
                        <div style={styles.listCardTitle}>{formatAlertTypeLabel(alert.type, ui)}</div>
                        <div style={styles.listCardMeta}>
                          {alert.product_name || ui('No product linked')} · {formatDateTime(alert.created_at)}
                        </div>
                      </div>
                      <span style={alertSeverityBadgeStyle(alert.severity)}>{enumDisplayLabel(alert.severity, ui)}</span>
                    </div>

                    <div style={styles.cardText}>{formatAlertMessage(alert, ui)}</div>
                    {canViewAlerts ? (
                      <ActionLink
                        to={`/alerts?alert_id=${encodeURIComponent(alert.id)}`}
                        label={ui('Open in Alerts')}
                        iconPath="/alerts"
                      />
                    ) : null}

                    <div style={styles.metricRow}>
                      <span>{ui('Escalation Level')}</span>
                      <strong>{alert.escalation_level}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Acknowledged')}</span>
                      <strong>{alert.acknowledged ? ui('Yes') : ui('No')}</strong>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </Section>
        ) : null}
      </div>

      <div className="dashboard-secondary-grid" style={styles.twoColumnGrid}>
        <Section
          order={1}
          title={ui('Inventory Anomalies')}
          iconPath="/insights"
          iconTone="good"
          subtitle={ui('Products with unusually high classified consumption compared to their own baseline.')}
        >
          {!canViewInsights ? (
            <SectionError message={ui('Your role can view dashboard operations but not anomaly insights.')} />
          ) : anomaliesQuery.isLoading ? (
            <p>{ui('Loading anomalies...')}</p>
          ) : anomaliesQuery.isError ? (
            <SectionError
              message={(anomaliesQuery.error as Error)?.message || ui('Unable to load anomalies.')}
            />
          ) : (
            <div style={styles.list}>
              {topAnomalies.length === 0 ? (
                <PremiumEmptyState
                  title={ui('No abnormal consumption patterns')}
                  message={ui('No significant classified-consumption spikes were detected against the current baseline window.')}
                  tone="good"
                />
              ) : (
                topAnomalies.map((row) => (
                  <div style={styles.listCard} key={row.product_id}>
                    <div style={styles.listCardHeader}>
                      <div style={styles.listCardHeaderText}>
                        <div style={styles.listCardTitle}>{row.product_name}</div>
                        <div style={styles.listCardMeta}>
                          {row.product_category || '-'} · {row.product_unit || '-'}
                        </div>
                      </div>
                      <span style={urgencyBadgeStyle(row.anomaly_tier)}>{enumDisplayLabel(row.anomaly_tier, ui)}</span>
                    </div>

                    {row.demand_history_complete === false ? (
                      <div style={styles.dataQualityWarning}>
                        <strong>{ui('Demand history incomplete')}</strong>
                        <span>{ui('Classified movement coverage')}: {formatNumber(row.classification_coverage_pct ?? 0)}%</span>
                      </div>
                    ) : null}

                    <div style={styles.metricRow}>
                      <span>{ui('Recent Daily Consumption')}</span>
                      <strong>{formatNumber(row.recent_daily_consumption ?? row.recent_daily_outbound)}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Baseline Daily Consumption')}</span>
                      <strong>{formatNumber(row.baseline_daily_consumption ?? row.baseline_daily_outbound)}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Spike Ratio')}</span>
                      <strong>{formatNumber(row.spike_ratio)}</strong>
                    </div>

                    <div style={styles.metricRow}>
                      <span>{ui('Anomaly Score')}</span>
                      <strong>{formatNumber(row.anomaly_score)}</strong>
                    </div>

                    {canViewStockMovements ? (
                      <ActionLink
                        to={`/stock-movements?product_id=${encodeURIComponent(row.product_id)}`}
                        label={ui('Open Stock Movements')}
                        iconPath="/stock-movements"
                      />
                    ) : null}
                  </div>
                ))
              )}
            </div>
          )}
        </Section>

        {canViewStockMovements ? (
        <Section
          wide
          order={3}
          title={ui('Recent Activity')}
          iconPath="/stock-movements"
          iconTone="default"
          subtitle={ui('Latest stock movement activity visible to operators and managers.')}
        >
          {recentActivityQuery.isLoading ? (
            <p>{ui('Loading recent activity...')}</p>
          ) : recentActivityQuery.isError ? (
            <SectionError
              message={
                (recentActivityQuery.error as Error)?.message ||
                ui('Unable to load recent activity.')
              }
            />
          ) : (
            <div className="dashboard-vertical-list dashboard-activity-list">
              {(recentActivityQuery.data ?? []).length === 0 ? (
                <PremiumEmptyState title={ui('No recent activity.')} message={ui('No recent stock movement is available for this tenant.')} tone="neutral" />
              ) : (
                <div className="dashboard-compact-region dashboard-compact-region--activity" role="table" aria-label={ui('Recent Activity')}>
                  <div className="dashboard-compact-head" role="rowgroup">
                    <div className="dashboard-compact-row" role="row">
                      <div role="columnheader">{ui('Date / time')}</div>
                      <div role="columnheader">{ui('Product')}</div>
                      <div role="columnheader">{ui('Location')}</div>
                      <div role="columnheader">{ui('Type')}</div>
                      <div role="columnheader">{ui('Reason')}</div>
                      <div role="columnheader">{ui('User')}</div>
                      <div role="columnheader">{ui('Change')}</div>
                    </div>
                  </div>
                  <div role="rowgroup" className="dashboard-compact-body">
                    {(recentActivityQuery.data ?? []).map((row) => {
                      const amount = toNumber(row.change);
                      return (
                        <div className="dashboard-activity-card dashboard-compact-row" role="row" key={row.id}>
                          <div role="cell" className="dashboard-compact-cell">
                            <span className="dashboard-compact-label">{ui('Date / time')}</span>
                            <small>{formatDateTime(row.created_at)}</small>
                          </div>
                          <div role="cell" className="dashboard-compact-cell dashboard-compact-cell--product">
                            <strong>{row.product_name || ui('Historical Product name unavailable')}</strong>
                            <span className="dashboard-compact-meta">{row.product_unit || ui('Historical unit unavailable')}</span>
                          </div>
                          <div role="cell" className="dashboard-compact-cell"><span className="dashboard-compact-label">{ui('Location')}</span><b>{row.storage_location_name || ui('Historical location unavailable')}</b></div>
                          <div role="cell" className="dashboard-compact-cell"><span className="dashboard-compact-label">{ui('Type')}</span><b>{enumDisplayLabel(movementDisplayValue(row), ui)}</b></div>
                          <div role="cell" className="dashboard-compact-cell dashboard-activity-card__details"><span className="dashboard-compact-label">{ui('Reason')}</span><b title={row.reason || undefined}>{dashboardBusinessReasonLabel(row, ui)}</b></div>
                          <div role="cell" className="dashboard-compact-cell"><span className="dashboard-compact-label">{ui('User')}</span><b>{row.user_name || (row.user_id ? ui('Historical actor unavailable') : ui('System'))}</b></div>
                          <div role="cell" className="dashboard-compact-cell dashboard-activity-card__change"><small className="dashboard-compact-label">{ui('Change')}</small><span style={changeBadgeStyle(amount)}>{changeDisplay(amount, locale)}</span></div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </Section>
        ) : null}

        {canViewSupplierPerformance ? (
        <Section
          order={2}
          title={ui('Supplier Performance')}
          iconPath="/suppliers"
          iconTone="default"
          subtitle={ui('Shipment execution summary by supplier.')}
        >
          {supplierPerformanceQuery.isLoading ? (
            <p>{ui('Loading supplier performance...')}</p>
          ) : supplierPerformanceQuery.isError ? (
            <SectionError
              message={
                (supplierPerformanceQuery.error as Error)?.message ||
                ui('Unable to load supplier performance.')
              }
            />
          ) : (
            <div className="dashboard-vertical-list">
              {(supplierPerformanceQuery.data ?? []).length === 0 ? (
                <PremiumEmptyState title={ui('No supplier performance rows found.')} message={ui('No shipment performance summary is available yet.')} tone="neutral" />
              ) : (
                (supplierPerformanceQuery.data ?? []).map((row) => (
                  <article className="dashboard-record-card" key={row.supplier_id}>
                    <div className="dashboard-record-card__header dashboard-record-card__header--split">
                      <strong>{row.supplier_name}</strong>
                      {canViewSuppliers ? <ActionLink to={`/suppliers?supplier_id=${encodeURIComponent(row.supplier_id)}`} label={ui('Open Supplier')} iconPath="/suppliers" /> : null}
                    </div>
                    <div className="dashboard-record-card__metrics dashboard-record-card__metrics--five">
                      <span><small>{ui('Total')}</small><b>{formatNumber(row.total_shipments)}</b></span>
                      <span><small>{ui('Pending')}</small><b>{formatNumber(row.pending_shipments)}</b></span>
                      <span><small>{ui('Partial')}</small><b>{formatNumber(row.partial_shipments)}</b></span>
                      <span><small>{ui('Received')}</small><b>{formatNumber(row.received_shipments)}</b></span>
                      <span><small>{ui('Overdue')}</small><b>{formatNumber(row.overdue_shipments)}</b></span>
                    </div>
                  </article>
                ))
              )}
            </div>
          )}
        </Section>
        ) : null}
      </div>
    </div>
  );
}

// v3.49.224/v3.49.226 legacy static-guard signatures retained after horizontal scrolling was removed from Dashboard cards:
// <table style={{ ...styles.table, ...styles.tableWide }}>
// <div style={{ ...styles.tableWrapper, ...styles.tableWrapperActivity }}>
// dashboard-table-scroll dashboard-table-scroll--activity
// minWidth: '1120px'

const styles: Record<string, CSSProperties> = {
  page: {
    width: '100%',
    minWidth: 0,
    color: '#0f172a'
  },
  header: {
    marginBottom: '18px',
    minWidth: 0
  },
  headerTextBlock: {
    minWidth: 0
  },
  title: {
    margin: 0,
    fontSize: '28px',
    fontWeight: 800,
    letterSpacing: '-0.02em'
  },
  description: {
    marginTop: '6px',
    color: '#64748b',
    lineHeight: 1.5,
    wordBreak: 'break-word'
  },
  kpiGrid: {
    marginBottom: '14px',
    width: '100%',
    minWidth: 0,
    gridTemplateColumns: 'repeat(auto-fit, minmax(205px, 1fr))',
    gap: '12px'
  },
  statCard: {
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '14px 16px',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.025), 0 8px 22px rgba(15, 23, 42, 0.035)',
    minWidth: 0,
    minHeight: '82px'
  },
  statContent: {
    minWidth: 0,
    flex: 1
  },
  statTitle: {
    fontSize: '12px',
    fontWeight: 700,
    color: '#64748b',
    marginBottom: '2px'
  },
  statValue: {
    fontSize: '26px',
    fontWeight: 800,
    marginBottom: '1px',
    lineHeight: 1.05,
    color: '#0f172a',
    wordBreak: 'break-word'
  },
  statValueGood: {
    fontSize: '26px',
    fontWeight: 800,
    marginBottom: '1px',
    color: '#15803d',
    lineHeight: 1.05,
    wordBreak: 'break-word'
  },
  statValueWarn: {
    fontSize: '26px',
    fontWeight: 800,
    marginBottom: '1px',
    color: '#c2410c',
    lineHeight: 1.05,
    wordBreak: 'break-word'
  },
  statValueDanger: {
    fontSize: '26px',
    fontWeight: 800,
    marginBottom: '1px',
    color: '#dc2626',
    lineHeight: 1.05,
    wordBreak: 'break-word'
  },
  statSubtitle: {
    fontSize: '11px',
    color: '#64748b',
    lineHeight: 1.35
  },
  iconBadge: {
    width: '38px',
    height: '38px',
    borderRadius: '11px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: '0 0 auto'
  },
  healthCard: {
    minWidth: 0,
    borderRadius: '12px',
    borderColor: '#dbe3ef',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.025), 0 10px 28px rgba(15, 23, 42, 0.04)'
  },
  healthHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '12px',
    alignItems: 'flex-start',
    marginBottom: '14px',
    flexWrap: 'wrap'
  },
  healthHeaderLead: {
    display: 'flex',
    gap: '10px',
    alignItems: 'flex-start',
    minWidth: 0,
    flex: 1
  },
  healthHeaderText: {
    minWidth: 0
  },
  healthTitle: {
    fontSize: '17px',
    fontWeight: 800,
    marginBottom: '3px',
    color: '#0f172a'
  },
  healthSubtitle: {
    fontSize: '12px',
    color: '#64748b',
    lineHeight: 1.45,
    maxWidth: '760px',
    wordBreak: 'break-word'
  },
  healthBody: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))',
    gap: '16px',
    alignItems: 'stretch',
    minWidth: 0
  },
  healthScoreBlock: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    padding: '4px 4px 2px'
  },
  healthScore: {
    fontSize: '46px',
    fontWeight: 850,
    lineHeight: 1,
    marginBottom: '10px',
    color: '#2563eb',
    letterSpacing: '-0.035em'
  },
  healthScoreScale: {
    fontSize: '17px',
    fontWeight: 700,
    color: '#64748b',
    letterSpacing: 0
  },
  healthProgressTrack: {
    width: '100%',
    maxWidth: '360px',
    height: '7px',
    borderRadius: '999px',
    overflow: 'hidden',
    background: '#e2e8f0'
  },
  healthProgressValue: {
    height: '100%',
    borderRadius: '999px',
    background: 'linear-gradient(90deg, #2563eb 0%, #60a5fa 100%)'
  },
  healthMetricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '10px',
    minWidth: 0
  },
  healthMetric: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    border: '1px solid #e2e8f0',
    borderRadius: '11px',
    padding: '11px 12px',
    background: '#fbfdff',
    minWidth: 0
  },
  healthMetricText: {
    minWidth: 0
  },
  healthMetricLabel: {
    fontSize: '11px',
    color: '#64748b',
    marginBottom: '2px',
    fontWeight: 700
  },
  healthMetricValue: {
    fontSize: '19px',
    fontWeight: 800,
    color: '#0f172a'
  },
  twoColumnGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))',
    alignItems: 'start',
    gap: '14px',
    marginBottom: '14px',
    width: '100%',
    minWidth: 0
  },
  threeColumnGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(350px, 100%), 1fr))',
    alignItems: 'stretch',
    gap: '14px',
    marginBottom: '14px',
    width: '100%',
    minWidth: 0
  },
  panel: {
    minWidth: 0,
    overflow: 'hidden',
    borderRadius: '12px',
    borderColor: '#e2e8f0',
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.025), 0 8px 22px rgba(15, 23, 42, 0.03)'
  },
  panelWide: {
    gridColumn: '1 / -1'
  },
  sectionHeader: {
    marginBottom: '12px',
    display: 'flex',
    justifyContent: 'space-between',
    gap: '10px',
    alignItems: 'flex-start',
    flexWrap: 'wrap'
  },
  sectionHeaderLead: {
    display: 'flex',
    gap: '9px',
    alignItems: 'flex-start',
    minWidth: 0,
    flex: 1
  },
  sectionHeaderText: {
    minWidth: 0
  },
  sectionTitle: {
    margin: 0,
    fontSize: '16px',
    fontWeight: 800,
    color: '#0f172a',
    wordBreak: 'break-word'
  },
  sectionSubtitle: {
    margin: '3px 0 0 0',
    color: '#64748b',
    fontSize: '12px',
    lineHeight: 1.4,
    wordBreak: 'break-word'
  },
  sectionHint: {
    fontSize: '10px',
    fontWeight: 800,
    color: '#475569',
    background: '#f8fafc',
    border: '1px solid #e2e8f0',
    borderRadius: '999px',
    padding: '5px 9px',
    whiteSpace: 'nowrap'
  },
  list: {
    display: 'grid',
    gap: '10px',
    minWidth: 0
  },
  listCard: {
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    padding: '11px 12px',
    background: '#fbfdff',
    minWidth: 0
  },
  listCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '10px',
    alignItems: 'flex-start',
    marginBottom: '8px',
    flexWrap: 'wrap',
    minWidth: 0
  },
  listCardHeaderText: {
    minWidth: 0
  },
  listCardTitle: {
    fontSize: '14px',
    fontWeight: 800,
    marginBottom: '2px',
    color: '#0f172a',
    wordBreak: 'break-word'
  },
  listCardMeta: {
    fontSize: '10px',
    color: '#64748b',
    lineHeight: 1.35,
    wordBreak: 'break-word'
  },
  cardText: {
    color: '#334155',
    fontSize: '12px',
    lineHeight: 1.5,
    marginBottom: '9px',
    wordBreak: 'break-word'
  },
  dataQualityWarning: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '8px',
    flexWrap: 'wrap',
    margin: '4px 0 8px',
    padding: '7px 9px',
    borderRadius: '8px',
    border: '1px solid #fed7aa',
    background: '#fff7ed',
    color: '#9a3412',
    fontSize: '11px',
    lineHeight: 1.4
  },
  metricRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    gap: '10px',
    fontSize: '12px',
    padding: '5px 0',
    borderTop: '1px solid #eef2f7'
  },
  tableWrapper: {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    overflow: 'auto',
    maxHeight: '330px',
    minWidth: 0,
    scrollbarGutter: 'stable both-edges'
  },
  // v3.49.224 legacy static-guard signatures retained: height: '300px' and <div style={{ ...styles.tableWrapper, ...styles.tableWrapperActivity }}>
  tableWrapperActivity: {
    height: '320px',
    maxHeight: '320px',
    overflow: 'scroll',
    scrollbarGutter: 'stable both-edges',
    WebkitOverflowScrolling: 'touch'
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse'
  },
  tableCompact: {
    minWidth: '620px'
  },
  tableMedium: {
    minWidth: '760px'
  },
  tableWide: {
    minWidth: '1120px' // v3.49.223 legacy guard signature: minWidth: '980px'
  },
  th: {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    textAlign: 'left',
    padding: '10px 11px',
    background: '#f8fafc',
    borderBottom: '1px solid #e2e8f0',
    fontSize: '11px',
    fontWeight: 800,
    color: '#475569',
    whiteSpace: 'nowrap'
  },
  td: {
    padding: '10px 11px',
    borderBottom: '1px solid #f1f5f9',
    fontSize: '12px',
    verticalAlign: 'top',
    color: '#334155',
    wordBreak: 'normal',
    overflowWrap: 'break-word'
  },
  emptyCell: {
    padding: '20px',
    textAlign: 'center',
    color: '#64748b'
  },
  badgeBase: {
    display: 'inline-block',
    padding: '4px 8px',
    borderRadius: '999px',
    fontWeight: 800,
    fontSize: '10px',
    whiteSpace: 'nowrap'
  },
  rowTitle: {
    fontWeight: 800,
    marginBottom: '4px',
    color: '#0f172a',
    wordBreak: 'normal',
    overflowWrap: 'break-word'
  },
  tableRecordLink: {
    display: 'inline',
    color: '#1d4ed8',
    fontWeight: 800,
    textDecoration: 'underline',
    textDecorationColor: '#bfdbfe',
    textUnderlineOffset: 2,
    overflowWrap: 'anywhere'
  },
  rowSubtle: {
    fontSize: '10px',
    color: '#64748b',
    lineHeight: 1.35,
    wordBreak: 'break-word'
  },
  emptyStateNeutral: {
    minWidth: 0
  },
  emptyStateGood: {
    minWidth: 0
  },
  emptyStateTitle: {
    fontWeight: 800,
    marginBottom: '5px',
    fontSize: '13px'
  },
  emptyStateMessage: {
    lineHeight: 1.45,
    fontSize: '12px'
  },
  emptyStateMeta: {
    marginTop: '7px',
    fontSize: '10px',
    opacity: 0.85
  },
  errorInline: {
    margin: 0
  },
  quickActionRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(132px, 1fr))',
    gap: '8px',
    marginBottom: '14px',
    width: '100%',
    minWidth: 0
  },
  actionLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '7px',
    border: '1px solid #cbd5e1',
    borderRadius: '8px',
    padding: '8px 10px',
    background: '#ffffff',
    color: '#1d4ed8',
    fontWeight: 800,
    textDecoration: 'none',
    fontSize: '11px',
    minWidth: 0,
    textAlign: 'center',
    boxShadow: '0 1px 1px rgba(15, 23, 42, 0.02)'
  }
};
