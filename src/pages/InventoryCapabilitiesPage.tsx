import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiRequest } from '../lib/api';
import { showTenantActionSuccess, showTenantActionError } from '../lib/actionFeedback';
import { suggestCustomFieldKey, isValidCustomFieldKey } from '../lib/customFieldKey';
import { verifyCustomFieldReadback } from '../lib/customFieldValueReadback';
import { getStorageLocationMutationErrorMessage } from '../lib/storageLocationMutationError';
import { readAdvancedInventoryRouteState, updateAdvancedInventoryRouteParams, type AdvancedInventoryTab } from '../lib/advancedInventoryRouteState';
import { hasPermission, TENANT_PERMISSIONS } from '../lib/permissions';
import { OperationalWorkspaceHero, /* OperationalWorkspaceMetaPill, */ OperationalWorkspaceStatCard, OperationalWorkspaceStatus, OperationalWorkspaceTab, OperationalWorkspaceTabs } from '../components/ui/OperationalWorkspace';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedCurrency, formatLocalizedDateTime, formatLocalizedNumber } from '../i18n/formatters';
import './InventoryCapabilitiesPage.css';

type TabKey = AdvancedInventoryTab;

type Product = { id: string; sku: string; name: string; unit: string; barcode?: string | null; parent_product_id?: string | null };
type Location = { id: string; name: string; parent_location_id?: string | null; location_type?: string; location_code?: string | null; path?: string; depth?: number; is_pickable?: boolean; stock_position_count?: number | string | null; version?: number | string };
type Shipment = { id: string; po_number?: string | null; status?: string; qr_code?: string | null };
type SupplierRef = { id: string; name: string; email?: string | null };
type PurchaseOrderRef = { id: string; po_number?: string | null; status?: string };
type Overview = { counts?: Record<string, number>; priorities?: string[] };
type ApiClient = { id: string; name: string; description?: string | null; key_prefix: string; scopes: string[]; status: string; expires_at?: string | null; allowed_ips?: string[]; version: number; last_used_at?: string | null; created_at?: string; created_by_user_id?: string | null; created_by_user_name?: string | null };
type WebhookEventCatalog = { items: Array<{ event_type: string; group: string; label: string }> };
type Connection = { id: string; system_name: string; system_type: string; base_url?: string | null; direction: string; status: string; credential_reference?: string | null; version: number };
type WebhookSubscription = { id: string; subscription_key: string; display_name: string; event_types: string[]; destination_reference: string; signing_secret_prefix?: string | null; status: string; version: number; created_at?: string; updated_at?: string };
type PagedResponse<T> = { items: T[]; has_more: boolean; next_cursor: string | null };
type WebhookDelivery = { id: string; subscription_id: string; subscription_name?: string | null; event_type: string; event_status: string; attempt_count: number; response_status?: number | null; error_message?: string | null; created_at: string; completed_at?: string | null };
type TrackingSettings = { serial_tracking_enabled: boolean; serial_uniqueness_scope: 'product' | 'tenant'; require_serial_on_receipt: boolean; require_serial_on_issue: boolean; version: number };
type SerialRecord = { id: string; serial_number: string; status: string; operational_status?: string | null; product_name: string; product_sku: string; storage_location_name?: string | null; inventory_lot_id?: string | null; lot_number?: string | null; batch_number?: string | null; updated_at?: string };
type SerialRegistrationLot = { id: string; product_id: string; storage_location_id: string; quantity: number | string; condition: string; operational_status?: string | null; lot_number?: string | null; batch_number?: string | null; expiry_date?: string | null };
type UomRow = { id: string; uom_code: string; uom_name?: string | null; factor_to_base: number | string; rounding_scale: number; purchase_uom: boolean; issue_uom: boolean; barcode?: string | null; version: number };
type UomResponse = { base_uom: string; conversions: UomRow[] };
type CustomDefinition = { id: string; entity_type: string; field_key: string; label: string; data_type: string; is_required: boolean; options: string[]; is_active: boolean; sort_order: number; version: number };
type CustomValueRow = Omit<CustomDefinition, 'id' | 'entity_type' | 'is_active' | 'sort_order' | 'version'> & { definition_id: string; definition_version: number; value_version: number; value: unknown; updated_at?: string | null };
type LandedAllocation = { shipment_item_id: string; product_id: string; product_name: string; sku?: string | null; product_unit?: string | null; received_quantity: number; base_unit_cost: number; allocated_extra_cost: number; landed_unit_cost: number };
type LandedPreview = { shipment: { id: string; status?: string; po_number?: string | null }; currency: string; allocation_method: string; total_extra_cost: number; preview_fingerprint: string; allocations: LandedAllocation[] };
type LandedHistory = { id: string; shipment_id: string; po_number?: string | null; allocation_method: string; currency: string; total_extra_cost: number | string; finalized_at?: string; allocations?: LandedAllocation[] };
type Variant = { id: string; parent_product_id: string; parent_product_name: string; sku: string; variant_sku?: string; name: string; barcode?: string | null; variant_attributes?: Record<string, unknown>; current_stock_quantity?: number | string };
type BomComponent = { id?: string; component_product_id?: string; product_id?: string; component_name?: string; component_sku?: string; quantity: number | string; waste_percent?: number | string };
type Bom = { id: string; product_id: string; product_name: string; product_sku: string; name: string; output_quantity: number | string; is_active: boolean; components: BomComponent[] };
type BomStockRow = { product_id: string; product_name?: string | null; product_unit?: string | null; storage_location_id?: string | null; quantity: number | string; reserved_quantity?: number | string | null; projected_free_quantity?: number | string | null };
type BomLocationReadiness = { blocked: boolean; lines: string[] };

const TABS: Array<{ key: TabKey; label: string; countKey: string; metricLabel: string; iconPath: string }> = [
  { key: 'integrations', label: 'APIs & integrations', countKey: 'api_clients', metricLabel: 'Active API keys', iconPath: '/system-context' },
  { key: 'serials', label: 'Serial tracking', countKey: 'active_serials', metricLabel: 'Active serial identities', iconPath: '/scanner' },
  { key: 'uom', label: 'Units of measure', countKey: 'uom_conversions', metricLabel: 'Saved conversions', iconPath: '/stock' },
  { key: 'custom-fields', label: 'Custom fields', countKey: 'custom_fields', metricLabel: 'Active field definitions', iconPath: '/tenant-settings' },
  { key: 'landed-cost', label: 'Landed cost', countKey: 'landed_cost_documents', metricLabel: 'Finalized cost records', iconPath: '/reports' },
  { key: 'variants', label: 'Variants', countKey: 'variants', metricLabel: 'Variant products', iconPath: '/products' },
  { key: 'hierarchy', label: 'Location hierarchy', countKey: 'hierarchical_locations', metricLabel: 'Nested locations', iconPath: '/storage-locations' },
  { key: 'bom', label: 'BOM & assemblies', countKey: 'active_boms', metricLabel: 'Active BOMs', iconPath: '/inventory-capabilities' },
  { key: 'mobile', label: 'Offline task mode', countKey: 'mobile_sync_batches', metricLabel: 'Offline sync batches', iconPath: '/mobile-execution' }
];

const panelStyle: CSSProperties = { display: 'grid', gap: 18 };
const formGridStyle: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'end' };
const tableWrapStyle: CSSProperties = { overflowX: 'auto', borderRadius: 12 };
const badgeStyle: CSSProperties = { display: 'inline-flex', padding: '5px 10px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', fontSize: 12, fontWeight: 800 };

const ADVANCED_INVENTORY_ERROR_MESSAGES: Record<string, string> = {
  VERSION_REQUIRED: 'Refresh this configuration before saving so its current version can be reviewed.',
  VERSION_INVALID: 'Refresh this configuration before saving so its current version can be reviewed.',
  VERSION_CONFLICT: 'This configuration changed after you opened it. Refresh and review the latest values before saving again.',
  PRODUCT_NOT_FOUND: 'The selected product is no longer available.',
  STORAGE_NOT_FOUND: 'The selected storage location is no longer available.',
  API_CLIENT_NAME_REQUIRED: 'Enter a name for the API client.',
  API_CLIENT_SCOPE_REQUIRED: 'Select at least one API permission.',
  API_CLIENT_SCOPE_DELEGATION_FORBIDDEN: 'You can grant only API permissions available to your current role.',
  API_CLIENT_ALREADY_EXISTS: 'An API client with this name already exists.',
  API_CLIENT_NOT_FOUND: 'This API client is no longer active or available.',
  CONNECTION_SYSTEM_REQUIRED: 'Enter a system name for the connection.',
  SERIAL_TRACKING_ACTIVE_IDENTITIES: 'Serial tracking cannot be disabled while serial identities still exist for this product.',
  SERIAL_TENANT_UNIQUENESS_CONFLICT: 'Existing serial identities conflict with tenant-wide uniqueness.',
  SERIAL_CURSOR_INVALID: 'The serial registry page is no longer valid. Reload the registry.',
  SERIAL_NUMBER_REQUIRED: 'Enter a serial number.',
  SERIAL_TRACKING_DISABLED: 'Enable serial tracking for this product first.',
  SERIAL_MANUAL_STATUS_FORBIDDEN: 'Manual serial registration can create only available serials.',
  INVENTORY_LOT_NOT_FOUND: 'The selected inventory lot is no longer available.',
  SERIAL_LOT_CONTEXT_MISMATCH: 'The selected lot no longer matches this product and location.',
  SERIAL_LOT_NOT_AVAILABLE: 'Manual serial registration requires an available inventory lot.',
  SERIAL_LOT_EXPIRED: 'A serial cannot be registered against expired inventory.',
  SERIAL_LOT_QUANTITY_NOT_WHOLE: 'A serial-tracked inventory lot must contain a positive whole-number quantity.',
  SERIAL_LOT_FULLY_IDENTIFIED: 'This lot already has serial identities for its full physical quantity.',
  SERIAL_ALREADY_EXISTS: 'This serial number already exists for the product.',
  SERIAL_NOT_FOUND: 'The selected serial identity is no longer available.',
  UOM_CODE_REQUIRED: 'Enter a unit-of-measure code.',
  UOM_BASE_UNIT_CONFLICT: 'The product base unit is already represented and cannot be saved as a conversion.',
  UOM_BARCODE_CONFLICT: 'This unit of measure or barcode is already configured.',
  UOM_NOT_FOUND: 'The selected unit-of-measure conversion is no longer available.',
  QUANTITY_INVALID: 'Enter a valid quantity.',
  UOM_CONVERSION_NOT_FOUND: 'One of the selected units of measure is not configured for this product.',
  CUSTOM_FIELD_ENTITY_INVALID: 'This type of record does not support custom fields.',
  CUSTOM_FIELD_TYPE_INVALID: 'Select a supported custom-field type.',
  CUSTOM_FIELD_REQUIRED: 'Enter both a field key and a label.',
  CUSTOM_FIELD_REQUIRED_DATA_MISSING: 'This field cannot become required while existing records are missing a value.',
  CUSTOM_FIELD_ENTITY_NOT_FOUND: 'The selected record for custom fields is no longer available.',
  CUSTOM_FIELD_NOT_FOUND: 'One of the custom fields is no longer configured.',
  INVALID_IDENTIFIER: 'One of the supplied values is invalid.',
  INVALID_NUMBER: 'One of the supplied values is invalid.',
  LANDED_COST_CHARGES_REQUIRED: 'Add at least one landed-cost charge.',
  LANDED_COST_TOTAL_INVALID: 'The total landed cost must be greater than zero.',
  SHIPMENT_NOT_FOUND: 'The selected shipment is no longer available.',
  LANDED_COST_CURRENCY_REQUIRED: 'A valid three-letter inventory currency is required.',
  LANDED_COST_CURRENCY_CONVERSION_REQUIRED: 'Landed cost must use the tenant inventory currency.',
  LANDED_COST_NO_ITEMS: 'This shipment has no items available for landed-cost allocation.',
  LANDED_COST_BASE_COST_MISSING: 'Every shipment item needs a unit cost before landed cost can be finalized.',
  LANDED_COST_PREVIEW_STALE: 'The landed-cost preview changed. Review the latest allocation before finalizing.',
  LANDED_COST_SHIPMENT_NOT_RECEIVED: 'Landed cost can be finalized only after the shipment is fully received.',
  LANDED_COST_ALREADY_FINALIZED: 'This shipment already has finalized landed cost.',
  VARIANT_PARENT_INVALID: 'A variant cannot be used as the parent of another variant.',
  VARIANT_REQUIRED_FIELDS: 'Enter both a variant SKU and variant name.',
  LOCATION_HIERARCHY_CYCLE: 'A location cannot be its own parent.',
  LOCATION_TYPE_INVALID: 'Select a supported location type.',
  WAREHOUSE_PARENT_NOT_ALLOWED: 'A warehouse must stay at the top level of the location hierarchy.',
  LOCATION_PARENT_MUST_BE_CONTAINER: 'The selected parent location cannot contain child locations.',
  LOCATION_HIERARCHY_ORDER_INVALID: 'The hierarchy must move from broader to more specific location levels.',
  LOCATION_LEAF_HAS_CHILDREN: 'A bin or storage-level location cannot contain child locations.',
  BOM_COMPONENTS_REQUIRED: 'Add at least one BOM component.',
  BOM_COMPONENT_DUPLICATE: 'A product can appear only once in a BOM.',
  BOM_SELF_REFERENCE: 'A product cannot be its own BOM component.',
  BOM_NOT_FOUND: 'The selected active BOM is no longer available.',
  BOM_PRODUCT_ARCHIVED: 'BOM execution is blocked because its output product or a component is archived.',
  BOM_SERIAL_MAPPING_REQUIRED: 'Serial-tracked BOM execution requires an exact serial-aware assembly workflow.',
  BOM_USER_REQUIRED: 'BOM execution requires a tenant user account.',
  MOBILE_SYNC_REQUIRED: 'Device, request and operation information is required for offline synchronization.',
  MOBILE_SYNC_USER_REQUIRED: 'Offline synchronization requires a tenant user account.',
  WEBHOOK_CURSOR_INVALID: 'The webhook page is no longer valid. Reload the webhook registry.',
  WEBHOOK_EVENTS_REQUIRED: 'Select at least one webhook event.',
  WEBHOOK_EVENT_INVALID: 'One or more webhook event names are invalid.',
  WEBHOOK_KEY_REQUIRED: 'Enter a webhook key.',
  WEBHOOK_URL_INVALID: 'Enter a valid webhook destination URL.',
  WEBHOOK_SECRET_UNAVAILABLE: 'Rotate the webhook signing secret before delivery can run.',
  WEBHOOK_NAME_REQUIRED: 'Enter a webhook name.',
  WEBHOOK_KEY_CONFLICT: 'A webhook with this key already exists.',
  WEBHOOK_NOT_FOUND: 'The selected webhook is no longer available.',
  WEBHOOK_DESTINATION_BLOCKED: 'Private or local webhook destinations are not allowed.',
  WEBHOOK_DISABLED: 'This webhook is not configured for delivery.'
};

function messageFrom(error: unknown, fallback: string, ui?: (text: string) => string): string {
  if (error instanceof ApiError) {
    if (error.code === 'CUSTOM_FIELD_VALUE_REQUIRED') {
      const suffix = ' is required';
      const label = error.message.endsWith(suffix) ? error.message.slice(0, -suffix.length) : '';
      return label && ui ? `${label} — ${ui('A value is required.')}` : (ui ? ui('A value is required.') : 'A value is required.');
    }
    if (error.code === 'CUSTOM_FIELD_VALUE_INVALID') {
      const suffixes = [' must be a number', ' must be yes or no', ' must be a valid date', ' must use a configured option'];
      const suffix = suffixes.find((candidate) => error.message.endsWith(candidate));
      const label = suffix ? error.message.slice(0, -suffix.length) : '';
      return label && ui ? `${label} — ${ui('The value is not valid for this field.')}` : (ui ? ui('The value is not valid for this field.') : 'The value is not valid for this field.');
    }
    const knownMessage = error.code ? ADVANCED_INVENTORY_ERROR_MESSAGES[error.code] : undefined;
    if (knownMessage) return ui ? ui(knownMessage) : knownMessage;
    return error.message;
  }
  return fallback;
}

function formatDate(value: string | null | undefined, locale: Parameters<typeof formatLocalizedDateTime>[1]): string {
  return formatLocalizedDateTime(value, locale);
}

function formatReadableText(value: string | null | undefined): string {
  if (!value) return '—';
  return value
    .split(/[_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}


const CANONICAL_DISPLAY_LABELS: Record<string, string> = {
  active: 'Active',
  available: 'Available',
  reserved: 'Reserved',
  issued: 'Issued',
  damaged: 'Damaged',
  quarantine: 'Quarantine',
  retired: 'Retired',
  configured: 'Configured',
  disabled: 'Disabled',
  pending: 'Pending',
  queued: 'Queued',
  blocked: 'Blocked',
  delivered: 'Delivered',
  failed: 'Failed',
  received: 'Received',
  custom: 'Custom',
  erp: 'ERP',
  accounting: 'Accounting',
  ecommerce: 'E-commerce',
  wms: 'WMS',
  bidirectional: 'Both directions',
  inbound: 'Into inventory app',
  outbound: 'Out of inventory app',
  boolean: 'Yes/No',
  select: 'Select list',
  number: 'Number',
  date: 'Date',
  text: 'Text',
  value: 'By item value',
  quantity: 'By quantity',
  equal: 'Equal per line',
  warehouse: 'Warehouse',
  zone: 'Zone',
  aisle: 'Aisle',
  rack: 'Rack',
  shelf: 'Shelf',
  bin: 'Bin',
  storage: 'Storage'
};

function displayCanonicalLabel(value: string | null | undefined, ui: (text: string) => string): string {
  if (!value) return '—';
  return ui(CANONICAL_DISPLAY_LABELS[value] ?? formatReadableText(value));
}

type VariantAttributeRow = { id: number; key: string; value: string };

// Validate before sending a structured JSONB attributes object. Silent omission of
// incomplete rows or overwriting duplicate names would lose user-entered data.
function variantAttributeIssue(rows: readonly VariantAttributeRow[]): string | null {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = row.key.trim();
    if (!key) return 'Enter a name for each attribute.';
    if (!row.value.trim()) return 'Enter a value for each attribute.';
    const normalized = key.toLowerCase();
    if (normalized === '__proto__' || normalized === 'constructor' || normalized === 'prototype') {
      return 'Use a different attribute name.';
    }
    if (seen.has(normalized)) return 'Attribute names must be unique.';
    seen.add(normalized);
  }
  return null;
}

function structuredVariantAttributes(rows: readonly VariantAttributeRow[]): Record<string, string> {
  const attributes: Record<string, string> = Object.create(null);
  for (const row of rows) attributes[row.key.trim()] = row.value.trim();
  return attributes;
}

function asNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function EmptyTableRow({ colSpan, message }: { colSpan: number; message: string }) {
  return <tr><td className="capability-empty-cell" colSpan={colSpan}>{message}</td></tr>;
}

export default function InventoryCapabilitiesPage() {
  const { ui } = useAppTranslation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeState = readAdvancedInventoryRouteState(searchParams);

  const canReadProducts = hasPermission(TENANT_PERMISSIONS.PRODUCTS_READ);
  const canWriteProducts = hasPermission(TENANT_PERMISSIONS.PRODUCTS_WRITE);
  const canReadSuppliers = hasPermission(TENANT_PERMISSIONS.SUPPLIERS_READ);
  const canWriteSuppliers = hasPermission(TENANT_PERMISSIONS.SUPPLIERS_WRITE);
  const canReadLocations = hasPermission(TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ);
  const canWriteLocations = hasPermission(TENANT_PERMISSIONS.STORAGE_LOCATIONS_WRITE);
  const canReadShipments = hasPermission(TENANT_PERMISSIONS.SHIPMENTS_READ);
  const canWriteShipments = hasPermission(TENANT_PERMISSIONS.SHIPMENTS_WRITE);
  const canReadPurchaseOrders = hasPermission(TENANT_PERMISSIONS.PURCHASE_ORDERS_READ);
  const canWritePurchaseOrders = hasPermission(TENANT_PERMISSIONS.PURCHASE_ORDERS_UPDATE);
  const canReadIntegrations = hasPermission(TENANT_PERMISSIONS.ENTERPRISE_INTEGRATIONS_READ);
  const canGovernIntegrations = hasPermission(TENANT_PERMISSIONS.ENTERPRISE_INTEGRATIONS_GOVERN);
  const canAdjustStock = hasPermission(TENANT_PERMISSIONS.STOCK_ADJUST);
  const canReadStock = hasPermission(TENANT_PERMISSIONS.STOCK_READ);
  const canUseMobileExecution = hasPermission(TENANT_PERMISSIONS.OPERATIONAL_ACTION_CENTER_READ)
    && hasPermission(TENANT_PERMISSIONS.EXECUTION_TASKS_READ);
  const canOpenScanner = hasPermission(TENANT_PERMISSIONS.SHIPMENTS_READ);

  const visibleTabs = useMemo(() => TABS.filter((item) => {
    if (item.key === 'integrations') return canReadIntegrations;
    if (item.key === 'serials' || item.key === 'uom' || item.key === 'variants' || item.key === 'bom') return canReadProducts;
    if (item.key === 'custom-fields') return canReadProducts || canReadSuppliers || canReadLocations || canReadShipments || canReadPurchaseOrders;
    if (item.key === 'landed-cost') return canReadProducts && canReadShipments;
    if (item.key === 'hierarchy') return canReadLocations;
    if (item.key === 'mobile') return canUseMobileExecution;
    return false;
  }), [canReadIntegrations, canReadLocations, canReadProducts, canReadPurchaseOrders, canReadShipments, canReadSuppliers, canUseMobileExecution]);

  // Permission changes can invalidate a bookmarked capability. Never mount a
  // forbidden panel just because its tab was named in the incoming URL.
  const tab: TabKey = visibleTabs.some((item) => item.key === routeState.tab)
    ? routeState.tab : (visibleTabs[0]?.key || 'serials');
  useEffect(() => {
    if (tab === routeState.tab) return;
    setSearchParams((current) => updateAdvancedInventoryRouteParams(current, { type: 'tab', tab }), { replace: true });
  }, [tab, routeState.tab, setSearchParams]);
  const selectTab = (nextTab: TabKey) => {
    setSearchParams((current) => updateAdvancedInventoryRouteParams(current, { type: 'tab', tab: nextTab }));
  };
  const selectUomProduct = (productId: string) => {
    setSearchParams((current) => updateAdvancedInventoryRouteParams(current, { type: 'uom-product', productId }));
  };

  const needsProducts = ['serials', 'uom', 'custom-fields', 'variants', 'bom'].includes(tab);
  const needsLocations = ['serials', 'custom-fields', 'bom'].includes(tab);
  const needsCustomFieldReferences = tab === 'custom-fields';

  const overviewQuery = useQuery({ queryKey: ['inventory-capabilities-overview'], queryFn: () => apiRequest<Overview>('/inventory-capabilities/overview') });
  const productsQuery = useQuery({ queryKey: ['inventory-capabilities-products'], enabled: canReadProducts && needsProducts, queryFn: () => apiRequest<Product[]>('/products') });
  const locationsQuery = useQuery({ queryKey: ['inventory-capabilities-locations'], enabled: canReadLocations && needsLocations, queryFn: () => apiRequest<Location[]>('/storage-locations') });
  const shipmentsQuery = useQuery({ queryKey: ['inventory-capabilities-shipments'], enabled: canReadShipments && (tab === 'landed-cost' || needsCustomFieldReferences), queryFn: () => apiRequest<Shipment[]>('/shipments') });
  const suppliersQuery = useQuery({ queryKey: ['inventory-capabilities-suppliers'], enabled: canReadSuppliers && needsCustomFieldReferences, queryFn: () => apiRequest<SupplierRef[]>('/suppliers') });
  const purchaseOrdersQuery = useQuery({ queryKey: ['inventory-capabilities-purchase-orders'], enabled: canReadPurchaseOrders && needsCustomFieldReferences, queryFn: () => apiRequest<PurchaseOrderRef[]>('/purchase-orders') });

  const supportingReferenceQueries = [
    canReadProducts && needsProducts ? productsQuery : null,
    canReadLocations && needsLocations ? locationsQuery : null,
    canReadShipments && (tab === 'landed-cost' || needsCustomFieldReferences) ? shipmentsQuery : null,
    canReadSuppliers && needsCustomFieldReferences ? suppliersQuery : null,
    canReadPurchaseOrders && needsCustomFieldReferences ? purchaseOrdersQuery : null
  ].filter(Boolean) as Array<{ isLoading: boolean; isError: boolean }>;
  const supportingReferencesLoading = supportingReferenceQueries.some((query) => query.isLoading);
  const supportingReferencesError = supportingReferenceQueries.some((query) => query.isError);
  const supportingReferencesReady = !supportingReferencesLoading && !supportingReferencesError;

  const counts = overviewQuery.data?.counts || {};

  return (
    <div className="io-operational-page io-advanced-inventory-page io-workspace-page" style={{ ...panelStyle, color: '#0f172a' }}>
      <OperationalWorkspaceHero
        iconPath="/inventory-capabilities"
        eyebrow={ui("Advanced inventory")}
        title={ui("Advanced inventory workspace")}
        description={ui("Optional controls for advanced inventory workflows. Use only the capabilities your operation needs; sections you cannot access are hidden automatically.")}
        meta={
          undefined /*
            v3.49.107 — Tenant simplification. Title-area info pills intentionally hidden.
            Previous rendering preserved for easy restoration:
            <>
                      <OperationalWorkspaceMetaPill>{ui("Tenant-scoped")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{ui("Permission-aware")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{ui("Configure only what you use")}</OperationalWorkspaceMetaPill>
                    </>
          */
        }
        aside={<OperationalWorkspaceStatus value={visibleTabs.length} label={ui("capability areas available to this role")} />}
      />

      <div className="card-grid capability-summary-grid io-workspace-stats" aria-label={ui("Advanced inventory capability summary")}>
        {visibleTabs.map((item) => (
          <OperationalWorkspaceStatCard
            key={item.key}
            label={ui(item.label)}
            value={overviewQuery.isLoading || !Object.prototype.hasOwnProperty.call(counts, item.countKey) ? '—' : String(counts[item.countKey] ?? 0)}
            helper={ui(item.metricLabel)}
          />
        ))}
      </div>

      <OperationalWorkspaceTabs ariaLabel={ui("Advanced inventory sections")} hint={ui("Select a capability area to configure or review.")}>
        {visibleTabs.map((item) => (
          <OperationalWorkspaceTab
            key={item.key}
            active={tab === item.key}
            iconPath={item.iconPath}
            label={ui(item.label)}
            onClick={() => selectTab(item.key)}
            data-global-action-feedback-scope="navigation"
          />
        ))}
      </OperationalWorkspaceTabs>

      {supportingReferencesLoading ? <div className="card"><div className="muted">{ui("Loading supporting reference data…")}</div></div> : null}
      {supportingReferencesError ? <div className="card"><div className="form-error">{ui("Supporting reference data is unavailable. Try again before configuring this area.")}</div></div> : null}

      {tab === 'integrations' && canReadIntegrations && <IntegrationsPanel canWrite={canGovernIntegrations} />}
      {tab === 'serials' && supportingReferencesReady && <SerialsPanel products={productsQuery.data || []} locations={locationsQuery.data || []} canWriteTracking={canWriteProducts} canReadStock={canReadStock} canRegisterSerial={canWriteProducts && canReadStock && canAdjustStock && canReadLocations} />}
      {tab === 'uom' && supportingReferencesReady && <UomPanel products={productsQuery.data || []} canWrite={canWriteProducts} routeProductId={routeState.uomProductId} onRouteProductChange={selectUomProduct} />}
      {tab === 'custom-fields' && supportingReferencesReady && <CustomFieldsPanel
        products={productsQuery.data || []}
        suppliers={suppliersQuery.data || []}
        locations={locationsQuery.data || []}
        shipments={shipmentsQuery.data || []}
        purchaseOrders={purchaseOrdersQuery.data || []}
        readPermissions={{ product: canReadProducts, supplier: canReadSuppliers, storage_location: canReadLocations, shipment: canReadShipments, purchase_order: canReadPurchaseOrders }}
        writePermissions={{ product: canWriteProducts, supplier: canWriteSuppliers, storage_location: canWriteLocations, shipment: canWriteShipments, purchase_order: canWritePurchaseOrders }}
      />}
      {tab === 'landed-cost' && canReadProducts && canReadShipments && supportingReferencesReady && <LandedCostPanel shipments={shipmentsQuery.data || []} canWrite={canWriteProducts} />}
      {tab === 'variants' && supportingReferencesReady && <VariantsPanel products={productsQuery.data || []} canWrite={canWriteProducts && canReadSuppliers} canReadStock={canReadStock} canWriteProducts={canWriteProducts} canReadSuppliers={canReadSuppliers} onChanged={() => queryClient.invalidateQueries({ queryKey: ['inventory-capabilities-products'] })} />}
      {tab === 'hierarchy' && canReadLocations && <HierarchyPanel canWrite={canWriteLocations} canReadStock={canReadStock} />}
      {tab === 'bom' && supportingReferencesReady && <BomPanel products={productsQuery.data || []} locations={locationsQuery.data || []} canWrite={canWriteProducts} canExecute={canAdjustStock && canReadLocations && canReadStock} />}
      {tab === 'mobile' && canUseMobileExecution && <MobilePanel canOpenScanner={canOpenScanner} />}
    </div>
  );
}

const API_SCOPE_OPTIONS = [
  { value: 'products:read', label: 'Read products', requiredPermissions: [TENANT_PERMISSIONS.PRODUCTS_READ] },
  { value: 'products:write', label: 'Manage products', requiredPermissions: [TENANT_PERMISSIONS.PRODUCTS_WRITE] },
  { value: 'stock:read', label: 'Read stock', requiredPermissions: [TENANT_PERMISSIONS.STOCK_READ] },
  { value: 'suppliers:read', label: 'Read suppliers', requiredPermissions: [TENANT_PERMISSIONS.SUPPLIERS_READ] },
  { value: 'suppliers:write', label: 'Manage suppliers', requiredPermissions: [TENANT_PERMISSIONS.SUPPLIERS_WRITE] },
  { value: 'purchase_orders:read', label: 'Read purchase orders', requiredPermissions: [TENANT_PERMISSIONS.PURCHASE_ORDERS_READ] },
  { value: 'purchase_orders:write', label: 'Create purchase orders', requiredPermissions: [TENANT_PERMISSIONS.PURCHASE_ORDERS_CREATE] },
  { value: 'purchase_orders:update', label: 'Update purchase order drafts', requiredPermissions: [TENANT_PERMISSIONS.PURCHASE_ORDERS_UPDATE] },
  { value: 'purchase_orders:submit', label: 'Submit purchase order drafts', requiredPermissions: [TENANT_PERMISSIONS.PURCHASE_ORDERS_SUBMIT] },
  { value: 'purchase_orders:cancel', label: 'Cancel purchase orders', requiredPermissions: [TENANT_PERMISSIONS.PURCHASE_ORDERS_CANCEL] },
  { value: 'shipments:read', label: 'Read shipments', requiredPermissions: [TENANT_PERMISSIONS.SHIPMENTS_READ] },
  { value: 'shipments:write', label: 'Create shipments', requiredPermissions: [TENANT_PERMISSIONS.SHIPMENTS_WRITE] },
  { value: 'shipments:update', label: 'Update shipment drafts', requiredPermissions: [TENANT_PERMISSIONS.SHIPMENTS_WRITE] },
  { value: 'shipment_items:write', label: 'Manage shipment items', requiredPermissions: [TENANT_PERMISSIONS.SHIPMENT_ITEMS_WRITE] },
  { value: 'customers:read', label: 'Read customers', requiredPermissions: [TENANT_PERMISSIONS.CUSTOMERS_READ] },
  { value: 'customers:write', label: 'Manage customers', requiredPermissions: [TENANT_PERMISSIONS.CUSTOMERS_WRITE] },
  { value: 'locations:read', label: 'Read storage locations', requiredPermissions: [TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'locations:write', label: 'Manage storage locations', requiredPermissions: [TENANT_PERMISSIONS.STORAGE_LOCATIONS_WRITE] },
  { value: 'stock_movements:read', label: 'Read stock movements', requiredPermissions: [TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ] },
  { value: 'outbound_orders:read', label: 'Read outbound orders', requiredPermissions: [TENANT_PERMISSIONS.OUTBOUND_ORDERS_READ] },
  { value: 'outbound_orders:write', label: 'Manage outbound order drafts', requiredPermissions: [TENANT_PERMISSIONS.OUTBOUND_ORDERS_CREATE, TENANT_PERMISSIONS.OUTBOUND_ORDERS_UPDATE, TENANT_PERMISSIONS.OUTBOUND_ORDERS_CANCEL] },
  { value: 'customer_returns:read', label: 'Read customer returns', requiredPermissions: [TENANT_PERMISSIONS.CUSTOMER_RETURNS_READ] },
  { value: 'customer_returns:write', label: 'Manage customer return drafts', requiredPermissions: [TENANT_PERMISSIONS.CUSTOMER_RETURNS_CREATE, TENANT_PERMISSIONS.CUSTOMER_RETURNS_CANCEL] },
  { value: 'stock_transfers:read', label: 'Read stock transfers', requiredPermissions: [TENANT_PERMISSIONS.STOCK_TRANSFERS_READ] },
  { value: 'stock_transfers:write', label: 'Create stock transfer drafts', requiredPermissions: [TENANT_PERMISSIONS.STOCK_TRANSFERS_CREATE, TENANT_PERMISSIONS.STOCK_READ, TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'stock_transfers:update', label: 'Update stock transfer drafts', requiredPermissions: [TENANT_PERMISSIONS.STOCK_TRANSFERS_UPDATE, TENANT_PERMISSIONS.STOCK_READ, TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'stock_transfers:cancel', label: 'Cancel stock transfers', requiredPermissions: [TENANT_PERMISSIONS.STOCK_TRANSFERS_CANCEL] },
  { value: 'reservations:read', label: 'Read reservations', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_RESERVATIONS_READ] },
  { value: 'reservations:write', label: 'Create reservation drafts', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_RESERVATIONS_CREATE, TENANT_PERMISSIONS.STOCK_READ, TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'reservations:update', label: 'Update reservation drafts', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_RESERVATIONS_CREATE, TENANT_PERMISSIONS.INVENTORY_RESERVATIONS_CANCEL_ANY, TENANT_PERMISSIONS.STOCK_READ, TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'reservations:cancel', label: 'Cancel reservations', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_RESERVATIONS_CANCEL_ANY] },
  { value: 'requisitions:read', label: 'Read requisitions', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_READ] },
  { value: 'requisitions:write', label: 'Create requisition drafts', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_CREATE, TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'requisitions:update', label: 'Update requisition drafts', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_CREATE, TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_CANCEL_ANY, TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STORAGE_LOCATIONS_READ] },
  { value: 'requisitions:submit', label: 'Submit requisition drafts', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_SUBMIT, TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_CANCEL_ANY] },
  { value: 'requisitions:cancel', label: 'Cancel requisitions', requiredPermissions: [TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_CANCEL_ANY] },
  { value: 'serials:read', label: 'Read serial numbers', requiredPermissions: [TENANT_PERMISSIONS.PRODUCTS_READ, TENANT_PERMISSIONS.STOCK_READ] },
  { value: 'alerts:read', label: 'Read alerts', requiredPermissions: [TENANT_PERMISSIONS.ALERTS_READ] },
  { value: 'reports:read', label: 'Read reports', requiredPermissions: [TENANT_PERMISSIONS.REPORTS_READ] },
  { value: 'attachments:read', label: 'Read attachments', requiredPermissions: [TENANT_PERMISSIONS.ATTACHMENTS_READ] },
  { value: 'attachments:write', label: 'Manage attachments', requiredPermissions: [TENANT_PERMISSIONS.ATTACHMENTS_READ, TENANT_PERMISSIONS.ATTACHMENTS_WRITE] },
  { value: 'outbound_documents:read', label: 'Read outbound documents', requiredPermissions: [] },
  { value: 'events:write', label: 'Submit integration events', requiredPermissions: [TENANT_PERMISSIONS.ENTERPRISE_INTEGRATIONS_GOVERN] }
] as const;
const API_SCOPE_LABELS = Object.fromEntries(API_SCOPE_OPTIONS.map((scope) => [scope.value, scope.label])) as Record<string, string>;
const toLocalDateTimeInput = (value?: string | null) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
};
const toApiExpiry = (value: string) => value ? new Date(value).toISOString() : null;

function IntegrationsPanel({ canWrite }: { canWrite: boolean }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [apiScopes, setApiScopes] = useState<string[]>([]);
  const [apiExpiresAt, setApiExpiresAt] = useState('');
  const [apiAllowedIps, setApiAllowedIps] = useState('');
  const [editingApiClient, setEditingApiClient] = useState<ApiClient | null>(null);
  const [revealedKey, setRevealedKey] = useState<{ value: string; clientId: string } | null>(null);
  const [apiClientMessage, setApiClientMessage] = useState<string | null>(null);
  const [connectionMessage, setConnectionMessage] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [webhookActionError, setWebhookActionError] = useState<string | null>(null);
  const [systemName, setSystemName] = useState('');
  const [systemType, setSystemType] = useState('custom');
  const [baseUrl, setBaseUrl] = useState('');
  const [direction, setDirection] = useState('bidirectional');
  const [credentialReference, setCredentialReference] = useState('');
  const [editingConnection, setEditingConnection] = useState<Connection | null>(null);
  const [webhookName, setWebhookName] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvents, setWebhookEvents] = useState<string[]>([]);
  const [revealedWebhookSecret, setRevealedWebhookSecret] = useState<string | null>(null);
  const [webhookMessage, setWebhookMessage] = useState<string | null>(null);
  const [webhookRows, setWebhookRows] = useState<WebhookSubscription[]>([]);
  const [webhookNextCursor, setWebhookNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const grantableApiScopes = API_SCOPE_OPTIONS.filter((scope) => scope.requiredPermissions.every((permission) => hasPermission(permission)));

  const clients = useQuery({ queryKey: ['inventory-api-clients'], queryFn: () => apiRequest<ApiClient[]>('/inventory-capabilities/api-clients') });
  const connections = useQuery({ queryKey: ['inventory-external-connections'], queryFn: () => apiRequest<Connection[]>('/inventory-capabilities/connections') });
  const webhookEventCatalog = useQuery({ queryKey: ['inventory-webhook-events'], queryFn: () => apiRequest<WebhookEventCatalog>('/inventory-capabilities/webhook-events') });
  const webhookEventLabels = new Map((webhookEventCatalog.data?.items || []).map((item) => [item.event_type, item.event_type === '*' ? ui("All listed events") : `${ui(item.group)} — ${ui(item.label)}`]));
  const displayWebhookEvent = (eventType: string) => webhookEventLabels.get(eventType) || eventType;
  const webhooks = useQuery({ queryKey: ['inventory-webhooks'], queryFn: () => apiRequest<PagedResponse<WebhookSubscription>>('/inventory-capabilities/webhooks?paged=true&limit=100') });
  useEffect(() => { if (webhooks.data) { setWebhookRows(webhooks.data.items); setWebhookNextCursor(webhooks.data.next_cursor); } }, [webhooks.data]);
  const deliveries = useQuery({ queryKey: ['inventory-webhook-deliveries'], queryFn: () => apiRequest<WebhookDelivery[]>('/inventory-capabilities/webhook-deliveries?limit=25') });
  const createClient = useMutation({
    onMutate: () => setApiClientMessage(null),
    mutationFn: () => apiRequest<ApiClient & { api_key: string }>('/inventory-capabilities/api-clients', { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({ name, description, scopes: apiScopes, expires_at: toApiExpiry(apiExpiresAt), allowed_ips: apiAllowedIps.split(',').map((value) => value.trim()).filter(Boolean) }) }),
    onSuccess: (data) => { setApiClientMessage(ui("API key created. Copy it now; it cannot be shown again.")); setRevealedKey({ value: data.api_key, clientId: data.id }); setName(''); setDescription(''); setApiScopes([]); setApiExpiresAt(''); setApiAllowedIps(''); setError(null); void qc.invalidateQueries({ queryKey: ['inventory-api-clients'] }); },
    onError: (err) => setError(messageFrom(err, ui("Unable to create API client."), ui))
  });
  const clearApiClientForm = () => { setEditingApiClient(null); setName(''); setDescription(''); setApiScopes([]); setApiExpiresAt(''); setApiAllowedIps(''); };
  const editApiClient = (client: ApiClient) => { setApiClientMessage(null); setEditingApiClient(client); setName(client.name); setDescription(client.description || ''); setApiScopes(client.scopes || []); setApiExpiresAt(toLocalDateTimeInput(client.expires_at)); setApiAllowedIps((client.allowed_ips || []).join(', ')); setError(null); };
  const updateClient = useMutation({
    onMutate: () => setApiClientMessage(null),
    mutationFn: () => apiRequest<ApiClient>(`/inventory-capabilities/api-clients/${editingApiClient!.id}`, { method: 'PATCH', skipMutationFeedback: true, body: JSON.stringify({ description, scopes: apiScopes, expires_at: toApiExpiry(apiExpiresAt), allowed_ips: apiAllowedIps.split(',').map((value) => value.trim()).filter(Boolean) }), version: editingApiClient!.version }),
    onSuccess: () => { clearApiClientForm(); setApiClientMessage(ui("API key settings saved.")); setError(null); void qc.invalidateQueries({ queryKey: ['inventory-api-clients'] }); },
    onError: (err) => setError(messageFrom(err, ui("Unable to update API client."), ui))
  });
  const rotateClient = useMutation({
    onMutate: () => setApiClientMessage(null),
    mutationFn: (client: ApiClient) => apiRequest<ApiClient & { api_key: string }>(`/inventory-capabilities/api-clients/${client.id}/rotate`, { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({}), version: client.version }),
    onSuccess: (data) => { setApiClientMessage(ui("API key rotated. Copy the replacement now; the previous key is no longer valid.")); setRevealedKey({ value: data.api_key, clientId: data.id }); setError(null); void qc.invalidateQueries({ queryKey: ['inventory-api-clients'] }); },
    onError: (err) => setError(messageFrom(err, ui("Unable to rotate API key."), ui))
  });
  const revokeClient = useMutation({
    onMutate: () => setApiClientMessage(null),
    mutationFn: (client: ApiClient) => apiRequest(`/inventory-capabilities/api-clients/${client.id}/revoke`, { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({ reason: 'Revoked from tenant Integrations page' }), version: client.version }),
    onSuccess: (_data, client) => { if (revealedKey?.clientId === client.id) setRevealedKey(null); clearApiClientForm(); setApiClientMessage(ui("API key revoked. Systems using that key can no longer authenticate.")); setError(null); void qc.invalidateQueries({ queryKey: ['inventory-api-clients'] }); },
    onError: (err) => setError(messageFrom(err, ui("Unable to revoke API key."), ui))
  });
  const clearConnectionForm = () => { setEditingConnection(null); setSystemName(''); setSystemType('custom'); setBaseUrl(''); setDirection('bidirectional'); setCredentialReference(''); };
  const editConnection = (row: Connection) => { setConnectionError(null); setConnectionMessage(null); setEditingConnection(row); setSystemName(row.system_name); setSystemType(row.system_type || 'custom'); setBaseUrl(row.base_url || ''); setDirection(row.direction || 'bidirectional'); setCredentialReference(row.credential_reference || ''); setError(null); };
  const saveConnection = useMutation({
    onMutate: () => { setConnectionMessage(null); setConnectionError(null); },
    mutationFn: (wasEditing: boolean) => apiRequest('/inventory-capabilities/connections', { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({ system_name: systemName, system_type: systemType, base_url: baseUrl || null, direction, credential_reference: credentialReference || null, expected_version: wasEditing ? editingConnection!.version : 0 }) }),
    onSuccess: (_data, wasEditing) => { clearConnectionForm(); setConnectionMessage(ui(wasEditing ? "Connection changes saved." : "Connection registered.")); setConnectionError(null); setError(null); void qc.invalidateQueries({ queryKey: ['inventory-external-connections'] }); },
    onError: (err) => setConnectionError(messageFrom(err, ui("Unable to save connection."), ui))
  });
  const changeConnectionStatus = useMutation({
    onMutate: () => { setConnectionMessage(null); setConnectionError(null); },
    mutationFn: ({ row, status }: { row: Connection; status: 'configured' | 'disabled' }) => apiRequest('/inventory-capabilities/connections', {
      method: 'POST',
      skipMutationFeedback: true,
      body: JSON.stringify({
        system_name: row.system_name,
        system_type: row.system_type || 'custom',
        base_url: row.base_url || null,
        direction: row.direction || 'bidirectional',
        credential_reference: row.credential_reference || null,
        status,
        expected_version: row.version
      })
    }),
    onSuccess: (_data, { row, status }) => {
      if (editingConnection?.id === row.id) clearConnectionForm();
      setConnectionMessage(ui(status === 'disabled' ? "Connection disabled." : "Connection enabled."));
      setConnectionError(null);
      setError(null);
      void qc.invalidateQueries({ queryKey: ['inventory-external-connections'] });
      void qc.invalidateQueries({ queryKey: ['inventory-capabilities-overview'] });
    },
    onError: (err) => setConnectionError(messageFrom(err, ui("Unable to update connection status."), ui))
  });
  const createWebhook = useMutation({
    onMutate: () => { setWebhookMessage(null); setWebhookActionError(null); setRevealedWebhookSecret(null); },
    mutationFn: () => apiRequest<WebhookSubscription & { signing_secret: string }>('/inventory-capabilities/webhooks', {
      method: 'POST',
      skipMutationFeedback: true,
      body: JSON.stringify({
        display_name: webhookName,
        destination_url: webhookUrl,
        event_types: webhookEvents
      })
    }),
    onSuccess: (data) => {
      setRevealedWebhookSecret(data.signing_secret);
      setWebhookName('');
      setWebhookUrl('');
      setWebhookEvents([]);
      const message = ui("Webhook created. Events will be queued automatically from the inventory audit trail.");
      setWebhookMessage(message); showTenantActionSuccess(message);
      setWebhookActionError(null); setError(null);
      void qc.invalidateQueries({ queryKey: ['inventory-webhooks'] });
    },
    onError: (err) => {
      const message = messageFrom(err, ui("Unable to create webhook."), ui);
      setWebhookActionError(message);
      showTenantActionError(message);
    }
  });
  const changeWebhookStatus = useMutation({
    onMutate: () => { setWebhookMessage(null); setWebhookActionError(null); },
    mutationFn: ({ row, status }: { row: WebhookSubscription; status: 'configured' | 'disabled' }) => apiRequest(`/inventory-capabilities/webhooks/${row.id}`, { method: 'PATCH', skipMutationFeedback: true, body: JSON.stringify({ status }), version: row.version }),
    onSuccess: (_data, { status }) => {
      const message = ui(status === 'disabled' ? "Webhook disabled." : "Webhook enabled.");
      setWebhookMessage(message); showTenantActionSuccess(message);
      setWebhookActionError(null); setError(null);
      void qc.invalidateQueries({ queryKey: ['inventory-webhooks'] });
    },
    onError: (err) => {
      const message = messageFrom(err, ui("Unable to update webhook."), ui);
      setWebhookActionError(message); showTenantActionError(message);
    }
  });
  const rotateWebhook = useMutation({
    onMutate: () => { setWebhookMessage(null); setWebhookActionError(null); },
    mutationFn: (row: WebhookSubscription) => apiRequest<WebhookSubscription & { signing_secret: string }>(`/inventory-capabilities/webhooks/${row.id}/rotate-secret`, { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({}), version: row.version }),
    onSuccess: (data) => {
      setRevealedWebhookSecret(data.signing_secret);
      const message = ui("Webhook secret rotated. Copy the new secret now.");
      setWebhookMessage(message); showTenantActionSuccess(message);
      setWebhookActionError(null); setError(null);
      void qc.invalidateQueries({ queryKey: ['inventory-webhooks'] });
    },
    onError: (err) => {
      const message = messageFrom(err, ui("Unable to rotate webhook secret."), ui);
      setWebhookActionError(message); showTenantActionError(message);
    }
  });
  const loadMoreWebhooks = useMutation({
    mutationFn: (cursor: string) => apiRequest<PagedResponse<WebhookSubscription>>(`/inventory-capabilities/webhooks?paged=true&limit=100&cursor=${encodeURIComponent(cursor)}`),
    onSuccess: (page) => {
      setWebhookRows((current) => {
        const byId = new Map(current.map((row) => [row.id, row]));
        page.items.forEach((row) => byId.set(row.id, row));
        return Array.from(byId.values());
      });
      setWebhookNextCursor(page.next_cursor);
      setWebhookActionError(null); setError(null);
    },
    onError: (err) => setWebhookActionError(messageFrom(err, ui("Unable to load more webhooks."), ui))
  });
  const testWebhook = useMutation({
    onMutate: () => { setWebhookMessage(null); setWebhookActionError(null); },
    mutationFn: (id: string) => apiRequest<{ delivery_id: string; queued: boolean }>(`/inventory-capabilities/webhooks/${id}/test`, { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({}) }),
    onSuccess: () => {
      const message = ui("Test webhook queued. Delivery status will appear below.");
      setWebhookMessage(message); showTenantActionSuccess(message);
      setWebhookActionError(null); setError(null);
      setTimeout(() => void qc.invalidateQueries({ queryKey: ['inventory-webhook-deliveries'] }), 750);
    },
    onError: (err) => {
      const message = messageFrom(err, ui("Unable to queue webhook test."), ui);
      setWebhookActionError(message); showTenantActionError(message);
    }
  });

  return (
    <section className="section" style={panelStyle}>
      <div className="section__title">{ui("APIs & integrations")}</div>
      <div className="card">
        <div className="card__label">{ui("Public API")}</div>
        <h3>{ui("Let another system talk to this inventory app")}</h3>
        <p className="card__subtext">{ui("Create an API key and give it to the company or developer connecting another system. The public base path is")} <strong>/api/public/v1</strong>.</p>
        {revealedKey ? (
          <div className="form-success"><strong>{ui("Copy this key now. It is only shown once:")}</strong><br /><code style={{ wordBreak: 'break-all' }}>{revealedKey.value}</code></div>
        ) : null}
        {error ? <div className="form-error">{error}</div> : null}
        {apiClientMessage ? <div className="form-success">{apiClientMessage}</div> : null}
        <form onSubmit={(e) => { e.preventDefault(); if (editingApiClient) updateClient.mutate(); else createClient.mutate(); }} style={formGridStyle} data-tenant-form-region="embedded">
          <label>{ui("Connection name")}<input value={name} onChange={(e) => setName(e.target.value)} placeholder={ui("Company ERP")} disabled={!canWrite || Boolean(editingApiClient)} /></label>
          <label>{ui("Description")}<input value={description} onChange={(e) => setDescription(e.target.value)} placeholder={ui("Used by head-office integration")} disabled={!canWrite} /></label>
          <label>{ui("Expiry date and time")}<input type="datetime-local" value={apiExpiresAt} onChange={(e) => setApiExpiresAt(e.target.value)} disabled={!canWrite} /></label>
          <label>{ui("Allowed IP addresses")}<input value={apiAllowedIps} onChange={(e) => setApiAllowedIps(e.target.value)} placeholder="203.0.113.10, 2001:db8::10" disabled={!canWrite} /></label>
          <fieldset style={{ gridColumn: '1 / -1', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, background: '#f8fafc' }} disabled={!canWrite}>
            <legend>{ui("API permissions")}</legend>
            <p className="card__subtext">{ui("Select only the API permissions this connection genuinely needs. You can grant only permissions available to your current role.")}</p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>{grantableApiScopes.map((scope) => <label key={scope.value} style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={apiScopes.includes(scope.value)} onChange={(event) => setApiScopes((current) => event.target.checked ? Array.from(new Set([...current, scope.value])) : current.filter((value) => value !== scope.value))} />{ui(scope.label)}</label>)}</div>
            {apiScopes.length === 0 ? <p className="card__subtext" style={{ marginTop: 10 }}>{ui("Select at least one API permission.")}</p> : null}
          </fieldset>
          <div style={{ alignSelf: 'end', display: 'flex', gap: 8 }}><button className="button" disabled={!canWrite || !name.trim() || apiScopes.length === 0 || createClient.isPending || updateClient.isPending} data-tenant-form-action={editingApiClient ? "save" : "create"}>{editingApiClient ? ui("Save changes") : ui("Create API key")}</button>{editingApiClient ? <button className="button button--secondary" type="button" onClick={clearApiClientForm} disabled={updateClient.isPending} data-tenant-form-action="cancel">{ui("Cancel")}</button> : null}</div>
        </form>
        <div style={tableWrapStyle}>
          <table><thead><tr><th>{ui("Name")}</th><th>{ui("Prefix")}</th><th>{ui("Scopes")}</th><th>{ui("Expires")}</th><th>{ui("Allowed IP addresses")}</th><th>{ui("Created by")}</th><th>{ui("Last used")}</th><th>{ui("Status")}</th><th>{ui("Actions")}</th></tr></thead><tbody>
            {!clients.isLoading && !clients.isError && !(clients.data || []).length ? <EmptyTableRow colSpan={9} message={ui("No API keys have been created yet.")} /> : null}{(clients.data || []).map((client) => <tr key={client.id}><td>{client.name}</td><td>{client.key_prefix}</td><td>{client.scopes?.map((scope) => API_SCOPE_LABELS[scope] ? ui(API_SCOPE_LABELS[scope]) : ui("Unknown API permission")).join(', ')}</td><td>{client.expires_at ? formatDate(client.expires_at, locale) : ui("Never")}</td><td>{(client.allowed_ips || []).length ? (client.allowed_ips || []).join(', ') : '—'}</td><td>{client.created_by_user_name || '—'}</td><td>{formatDate(client.last_used_at, locale)}</td><td>{client.status === 'active' && client.expires_at && new Date(client.expires_at).getTime() <= Date.now() ? ui("Expired") : displayCanonicalLabel(client.status, ui)}</td><td>{client.status === 'active' && canWrite ? <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="button button--secondary" type="button" disabled={updateClient.isPending || rotateClient.isPending || revokeClient.isPending} onClick={() => editApiClient(client)} data-tenant-record-action="edit">{ui("Edit")}</button><button className="button button--secondary" type="button" disabled={updateClient.isPending || rotateClient.isPending || revokeClient.isPending} onClick={() => { if (window.confirm(`${ui('Rotate secret')} ${client.name}?`)) rotateClient.mutate(client); }}>{ui("Rotate secret")}</button><button className="button button--secondary" type="button" disabled={updateClient.isPending || rotateClient.isPending || revokeClient.isPending} onClick={() => { if (window.confirm(`${ui('Revoke API key')} ${client.name}? ${ui('Systems using it will stop working immediately.')}`)) revokeClient.mutate(client); }}>{revokeClient.isPending ? ui("Revoking…") : ui("Revoke")}</button></div> : null}</td></tr>)}
          </tbody></table>
        </div>
        {clients.isLoading ? <div className="muted">{ui("Loading API clients…")}</div> : null}
        {clients.isError ? <div className="form-error">{messageFrom(clients.error, ui("Unable to load API clients."), ui)}</div> : null}
      </div>

      <div className="card">
        <div className="card__label">{ui("Automatic outbound notifications")}</div>
        <h3>{ui("Webhooks")}</h3>
        <p className="card__subtext">{ui("Another system can give this app an HTTPS address. Choose which inventory events it should receive. “All listed events” means every event shown in this picker, not internal audit activity.")}</p>
        <form onSubmit={(e) => { e.preventDefault(); createWebhook.mutate(); }} style={formGridStyle} data-tenant-form-region="embedded">
          <label>{ui("Name")}<input value={webhookName} onChange={(e) => setWebhookName(e.target.value)} placeholder={ui("Head office events")} disabled={!canWrite} /></label>
          <label>{ui("HTTPS destination")}<input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="https://example.com/inventory-webhook" disabled={!canWrite} /></label>
          <fieldset style={{ gridColumn: '1 / -1', border: '1px solid #e2e8f0', borderRadius: 12, padding: 14, background: '#f8fafc' }} disabled={!canWrite || webhookEventCatalog.isLoading || webhookEventCatalog.isError}><legend>{ui("Events")}</legend><div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', maxHeight: 220, overflowY: 'auto' }}>{(webhookEventCatalog.data?.items || []).map(({ event_type, group, label }) => <label key={event_type} title={event_type} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={webhookEvents.includes(event_type)} onChange={(event) => setWebhookEvents((current) => event.target.checked ? (event_type === '*' ? ['*'] : Array.from(new Set(current.filter((value) => value !== '*').concat(event_type)))) : current.filter((value) => value !== event_type))} />{event_type === '*' ? ui("All listed events") : <span><strong>{ui(group)}</strong> — {ui(label)}</span>}</label>)}</div></fieldset>
          <div style={{ alignSelf: 'end' }}><button className="button" disabled={!canWrite || !webhooks.isSuccess || !webhookEventCatalog.isSuccess || !webhookName.trim() || !webhookUrl.trim() || webhookEvents.length === 0 || createWebhook.isPending || loadMoreWebhooks.isPending || changeWebhookStatus.isPending || rotateWebhook.isPending} data-tenant-form-action="create">{ui("Create webhook")}</button></div>
        </form>
        {webhookMessage ? <div className="form-success" role="status">{webhookMessage}</div> : null}
        {webhookActionError ? <div className="form-error" role="alert">{webhookActionError}</div> : null}
        {revealedWebhookSecret ? <div className="form-success"><strong>{ui("Copy this signing secret now. It is only shown once:")}</strong><br /><code style={{ wordBreak: 'break-all' }}>{revealedWebhookSecret}</code></div> : null}
        {webhookEventCatalog.isError ? <div className="form-error">{ui("Unable to load webhook event choices.")}</div> : null}
        <div style={tableWrapStyle}><table><thead><tr><th>{ui("Name")}</th><th>{ui("Destination")}</th><th>{ui("Events")}</th><th>{ui("Status")}</th><th>{ui("Actions")}</th></tr></thead><tbody>
          {!webhooks.isLoading && !webhooks.isError && !webhookRows.length ? <EmptyTableRow colSpan={5} message={ui("No webhooks are configured yet.")} /> : null}{webhookRows.map((row) => <tr key={row.id}><td>{row.display_name}</td><td style={{ maxWidth: 320, wordBreak: 'break-all' }}>{row.destination_reference}</td><td>{row.event_types.map(displayWebhookEvent).join(', ')}</td><td>{displayCanonicalLabel(row.status, ui)}</td><td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{canWrite ? <><button className="button button--secondary" type="button" disabled={testWebhook.isPending || rotateWebhook.isPending || changeWebhookStatus.isPending || loadMoreWebhooks.isPending || createWebhook.isPending} onClick={() => testWebhook.mutate(row.id)}>{testWebhook.isPending ? ui("Testing…") : ui("Test")}</button><button className="button button--secondary" type="button" disabled={testWebhook.isPending || rotateWebhook.isPending || changeWebhookStatus.isPending || loadMoreWebhooks.isPending || createWebhook.isPending} onClick={() => rotateWebhook.mutate(row)}>{rotateWebhook.isPending ? ui("Rotating…") : ui("Rotate secret")}</button><button className="button button--secondary" type="button" disabled={testWebhook.isPending || rotateWebhook.isPending || changeWebhookStatus.isPending || loadMoreWebhooks.isPending || createWebhook.isPending} onClick={() => changeWebhookStatus.mutate({ row, status: row.status === 'configured' ? 'disabled' : 'configured' })}>{changeWebhookStatus.isPending ? ui("Saving…") : row.status === 'configured' ? ui("Disable") : ui("Enable")}</button></> : null}</div></td></tr>)}
        </tbody></table></div>
        {webhooks.isLoading ? <div className="muted">{ui("Loading webhooks…")}</div> : null}
        {webhooks.isError ? <div className="form-error">{messageFrom(webhooks.error, ui("Unable to load webhooks."), ui)}</div> : null}
        {webhookNextCursor ? <button className="button button--secondary" type="button" disabled={loadMoreWebhooks.isPending || createWebhook.isPending || testWebhook.isPending || changeWebhookStatus.isPending || rotateWebhook.isPending} onClick={() => loadMoreWebhooks.mutate(webhookNextCursor)}>{loadMoreWebhooks.isPending ? ui("Loading…") : ui("Load more")}</button> : null}
        <h4>{ui("Recent delivery attempts")}</h4>
        <div style={tableWrapStyle}><table><thead><tr><th>{ui("Webhook")}</th><th>{ui("Event")}</th><th>{ui("Status")}</th><th>{ui("Attempts")}</th><th>{ui("HTTP")}</th><th>{ui("Created")}</th></tr></thead><tbody>
          {!deliveries.isLoading && !deliveries.isError && !(deliveries.data || []).length ? <EmptyTableRow colSpan={6} message={ui("No webhook delivery attempts yet.")} /> : null}{(deliveries.data || []).map((row) => <tr key={row.id}><td>{row.subscription_name || ui("Webhook unavailable")}</td><td>{displayWebhookEvent(row.event_type)}</td><td>{displayCanonicalLabel(row.event_status, ui)}</td><td>{formatLocalizedNumber(row.attempt_count, locale)}</td><td>{row.response_status == null ? '—' : formatLocalizedNumber(row.response_status, locale)}</td><td>{formatDate(row.created_at, locale)}</td></tr>)}
        </tbody></table></div>
        {deliveries.isLoading ? <div className="muted">{ui("Loading recent webhook delivery attempts…")}</div> : null}
        {deliveries.isError ? <div className="form-error">{messageFrom(deliveries.error, ui("Unable to load recent webhook delivery attempts."), ui)}</div> : null}
      </div>

      <div className="card">
        <div className="card__label">{ui("Known external systems")}</div>
        <h3>{editingConnection ? ui("Edit connection") : ui("Connection registry")}</h3>
        <p className="card__subtext">{ui("Record an ERP, accounting, e-commerce, WMS, or custom system your company uses. Saving this entry documents the connection details; it does not start synchronization by itself.")}</p>
        {connectionMessage ? <div className="form-success">{connectionMessage}</div> : null}
        {connectionError ? <div className="form-error">{connectionError}</div> : null}
        <form onSubmit={(e) => { e.preventDefault(); saveConnection.mutate(Boolean(editingConnection)); }} style={formGridStyle} data-tenant-form-region="embedded">
          <label>{ui("System name")}<input value={systemName} onChange={(e) => setSystemName(e.target.value)} placeholder={ui("SAP Business One")} disabled={!canWrite || Boolean(editingConnection)} /></label>
          <label>{ui("Type")}<select value={systemType} onChange={(e) => setSystemType(e.target.value)} disabled={!canWrite}><option value="custom">{ui("Custom")}</option><option value="erp">{ui("ERP")}</option><option value="accounting">{ui("Accounting")}</option><option value="ecommerce">{ui("E-commerce")}</option><option value="wms">{ui("WMS")}</option></select></label>
          <label>{ui("Base URL")}<input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://..." disabled={!canWrite} /></label>
          <label>{ui("Direction")}<select value={direction} onChange={(e) => setDirection(e.target.value)} disabled={!canWrite}><option value="bidirectional">{ui("Both directions")}</option><option value="inbound">{ui("Into inventory app")}</option><option value="outbound">{ui("Out of inventory app")}</option></select></label>
          <label>{ui("Credential reference (not a password)")}<input value={credentialReference} onChange={(e) => setCredentialReference(e.target.value)} placeholder={ui("Secret-manager reference")} disabled={!canWrite} /></label>
          <div style={{ alignSelf: 'end', display: 'flex', gap: 8 }}><button className="button" disabled={!canWrite || !systemName.trim() || connections.isLoading || connections.isError || saveConnection.isPending} data-tenant-form-action="save">{saveConnection.isPending ? ui("Saving…") : editingConnection ? ui("Save changes") : ui("Save connection")}</button>{editingConnection ? <button className="button button--secondary" type="button" disabled={saveConnection.isPending} onClick={clearConnectionForm} data-tenant-form-action="cancel">{ui("Cancel")}</button> : null}</div>
        </form>
        <div style={tableWrapStyle}><table><thead><tr><th>{ui("System")}</th><th>{ui("Type")}</th><th>{ui("Direction")}</th><th>{ui("Status")}</th><th>{ui("Action")}</th></tr></thead><tbody>{!connections.isLoading && !connections.isError && !(connections.data || []).length ? <EmptyTableRow colSpan={5} message={ui("No external systems are recorded yet.")} /> : null}{(connections.data || []).map((row) => <tr key={row.id}><td>{row.system_name}</td><td>{displayCanonicalLabel(row.system_type, ui)}</td><td>{displayCanonicalLabel(row.direction, ui)}</td><td>{displayCanonicalLabel(row.status, ui)}</td><td>{canWrite ? <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="button button--secondary" type="button" disabled={saveConnection.isPending || changeConnectionStatus.isPending} onClick={() => editConnection(row)} data-tenant-record-action="edit">{ui("Edit")}</button><button className="button button--secondary" type="button" disabled={saveConnection.isPending || changeConnectionStatus.isPending} onClick={() => changeConnectionStatus.mutate({ row, status: row.status === 'disabled' ? 'configured' : 'disabled' })}>{row.status === 'disabled' ? ui("Enable") : ui("Disable")}</button></div> : '—'}</td></tr>)}</tbody></table></div>
        {connections.isLoading ? <div className="muted">{ui("Loading external systems…")}</div> : null}
        {connections.isError ? <div className="form-error">{messageFrom(connections.error, ui("Unable to load external systems."), ui)}</div> : null}
      </div>
    </section>
  );
}

// Use a readable product name first in workflows where legacy, long SKUs
// would otherwise hide the selected product. Other selectors retain their order.
function productOptionLabel(product: Product, nameFirst: boolean): string {
  const name = (product.name || '').trim();
  const sku = (product.sku || '').trim();
  if (!name || !sku) return name || sku;
  return nameFirst ? `${name} — ${sku}` : `${sku} — ${name}`;
}

function ProductSelect({ products, value, onChange, label = 'Product', nameFirst = false }: { products: Product[]; value: string; onChange: (id: string) => void; label?: string; nameFirst?: boolean }) {
  const { ui } = useAppTranslation();
  return <label>{ui(label)}<select value={value} onChange={(e) => onChange(e.target.value)}><option value="">{ui("Select…")}</option>{products.map((p) => <option key={p.id} value={p.id}>{productOptionLabel(p, nameFirst)}</option>)}</select></label>;
}

function SerialsPanel({ products, locations, canWriteTracking, canReadStock, canRegisterSerial }: { products: Product[]; locations: Location[]; canWriteTracking: boolean; canReadStock: boolean; canRegisterSerial: boolean }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [productId, setProductId] = useState('');
  const [settings, setSettings] = useState<TrackingSettings>({ serial_tracking_enabled: false, serial_uniqueness_scope: 'product', require_serial_on_receipt: false, require_serial_on_issue: false, version: 0 });
  const [serialNumber, setSerialNumber] = useState('');
  const [serialSearch, setSerialSearch] = useState('');
  const [serialRows, setSerialRows] = useState<SerialRecord[]>([]);
  const [serialNextCursor, setSerialNextCursor] = useState<string | null>(null);
  const [locationId, setLocationId] = useState('');
  const [inventoryLotId, setInventoryLotId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const settingsQuery = useQuery({ queryKey: ['tracking-settings', productId], enabled: Boolean(productId), queryFn: () => apiRequest<TrackingSettings>(`/inventory-capabilities/products/${productId}/tracking`) });
  useEffect(() => { if (settingsQuery.data) setSettings(settingsQuery.data); }, [settingsQuery.data]);
  const serialQueryIdentity = `${productId}|${serialSearch.trim()}`;
  const serialsQuery = useQuery({
    queryKey: ['inventory-serials', productId, serialSearch.trim()],
    enabled: canReadStock,
    queryFn: () => {
      const params = new URLSearchParams({ paged: 'true', limit: '100' });
      if (productId) params.set('product_id', productId);
      if (serialSearch.trim()) params.set('search', serialSearch.trim());
      return apiRequest<PagedResponse<SerialRecord>>(`/inventory-capabilities/serials?${params.toString()}`);
    }
  });
  useEffect(() => {
    if (!serialsQuery.data) return;
    setSerialRows(serialsQuery.data.items);
    setSerialNextCursor(serialsQuery.data.next_cursor);
  }, [serialsQuery.data]);
  const loadMoreSerials = useMutation({
    mutationFn: ({ cursor, identity }: { cursor: string; identity: string }) => {
      const [selectedProduct, search] = identity.split('|');
      const params = new URLSearchParams({ paged: 'true', limit: '100', cursor });
      if (selectedProduct) params.set('product_id', selectedProduct);
      if (search) params.set('search', search);
      return apiRequest<PagedResponse<SerialRecord>>(`/inventory-capabilities/serials?${params.toString()}`);
    },
    onSuccess: (page, variables) => {
      if (variables.identity !== serialQueryIdentity) return;
      setSerialRows((current) => {
        const byId = new Map(current.map((row) => [row.id, row]));
        page.items.forEach((row) => byId.set(row.id, row));
        return Array.from(byId.values());
      });
      setSerialNextCursor(page.next_cursor);
    },
    onError: (err, variables) => { if (variables.identity === serialQueryIdentity) setError(messageFrom(err, ui("Unable to load more serials."), ui)); }
  });
  const lotsQuery = useQuery({
    queryKey: ['serial-registration-lots', productId, locationId],
    enabled: Boolean(canReadStock && productId && locationId && settings.serial_tracking_enabled),
    queryFn: () => apiRequest<SerialRegistrationLot[]>(`/stock/lots?product_id=${encodeURIComponent(productId)}&storage_location_id=${encodeURIComponent(locationId)}&condition=available`)
  });
  const eligibleRegistrationLots = (lotsQuery.data || []).filter((lot) => lot.operational_status !== 'expired');
  const saveSettings = useMutation({ mutationFn: () => apiRequest(`/inventory-capabilities/products/${productId}/tracking`, { method: 'PUT', body: JSON.stringify({ ...settings, expected_version: settings.version }) }), onSuccess: () => { setError(null); void qc.invalidateQueries({ queryKey: ['tracking-settings', productId] }); }, onError: (e) => setError(messageFrom(e, ui("Unable to save tracking settings."), ui)) });
  const addSerial = useMutation({
    mutationFn: () => apiRequest('/inventory-capabilities/serials', { method: 'POST', body: JSON.stringify({ product_id: productId, serial_number: serialNumber, storage_location_id: locationId, inventory_lot_id: inventoryLotId, status: 'available' }) }),
    onSuccess: () => { setSerialNumber(''); setError(null); void Promise.all([qc.invalidateQueries({ queryKey: ['inventory-serials'] }), qc.invalidateQueries({ queryKey: ['serial-registration-lots'] })]); },
    onError: (e) => setError(messageFrom(e, ui("Unable to register serial against existing stock."), ui))
  });

  const changeProduct = (value: string) => {
    setProductId(value);
    setSettings({ serial_tracking_enabled: false, serial_uniqueness_scope: 'product', require_serial_on_receipt: false, require_serial_on_issue: false, version: 0 });
    setSerialRows([]); setSerialNextCursor(null);
    setLocationId('');
    setInventoryLotId('');
    setError(null);
  };
  const changeLocation = (value: string) => {
    setLocationId(value);
    setInventoryLotId('');
  };
  const lotLabel = (lot: SerialRegistrationLot) => {
    const identity = [lot.lot_number ? `${ui('Lot')} ${lot.lot_number}` : null, lot.batch_number ? `${ui('Batch')} ${lot.batch_number}` : null].filter(Boolean).join(' · ') || ui("Unnumbered lot");
    return `${identity} — ${formatLocalizedNumber(Number(lot.quantity), locale)} ${ui('on hand')}`;
  };
  const trackingSettingsReady = Boolean(productId && settingsQuery.isSuccess);

  return <section className="section" style={panelStyle}><div className="section__title">{ui("Serial-number tracking")}</div>
    <div className="card"><div style={formGridStyle} data-tenant-form-region="embedded"><ProductSelect products={products} value={productId} onChange={changeProduct} />
      <label><input type="checkbox" checked={settings.serial_tracking_enabled} onChange={(e) => setSettings({ ...settings, serial_tracking_enabled: e.target.checked, require_serial_on_receipt: e.target.checked ? settings.require_serial_on_receipt : false, require_serial_on_issue: e.target.checked ? settings.require_serial_on_issue : false })} disabled={!canWriteTracking || !trackingSettingsReady} /> {ui("Enable serial tracking")}</label>
      <label>{ui("Uniqueness")}<select value={settings.serial_uniqueness_scope} onChange={(e) => setSettings({ ...settings, serial_uniqueness_scope: e.target.value as 'product' | 'tenant' })} disabled={!canWriteTracking || !trackingSettingsReady || !settings.serial_tracking_enabled}><option value="product">{ui("Unique within product")}</option><option value="tenant">{ui("Unique across tenant")}</option></select></label>
      <label><input type="checkbox" checked={settings.require_serial_on_receipt} onChange={(e) => setSettings({ ...settings, require_serial_on_receipt: e.target.checked })} disabled={!canWriteTracking || !trackingSettingsReady || !settings.serial_tracking_enabled} /> {ui("Require on receipt")}</label>
      <label><input type="checkbox" checked={settings.require_serial_on_issue} onChange={(e) => setSettings({ ...settings, require_serial_on_issue: e.target.checked })} disabled={!canWriteTracking || !trackingSettingsReady || !settings.serial_tracking_enabled} /> {ui("Require on issue")}</label>
      <div style={{ alignSelf: 'end' }}><button className="button" type="button" disabled={!canWriteTracking || !trackingSettingsReady || saveSettings.isPending} onClick={() => saveSettings.mutate()} data-tenant-form-action="save">{saveSettings.isPending ? ui("Saving…") : ui("Save tracking")}</button></div>
    </div><p className="card__subtext capability-help">{ui("Receipt and issue requirements apply only while serial tracking is enabled.")}</p>{productId && settingsQuery.isLoading ? <div className="muted">{ui("Loading tracking settings…")}</div> : null}{productId && settingsQuery.isError ? <div className="form-error">{messageFrom(settingsQuery.error, ui("Unable to load tracking settings."), ui)}</div> : null}{error ? <div className="form-error">{error}</div> : null}</div>
    <div data-tenant-form-surface="true" data-tenant-form-extension="true" className="card"><h3 data-tenant-form-heading="true">{ui("Register serial for existing stock")}</h3><p className="muted">{ui("This assigns a serial identity to an item that is already on hand. Choose the exact location and inventory lot. Reservation, issue, damage, quarantine and return states are changed only by their real inventory workflows.")}</p>{!canReadStock ? <div className="form-error">{ui("Stock read permission is required to view serial inventory.")}</div> : null}{canReadStock && !canRegisterSerial ? <div className="form-error">{ui("Product write, storage-location read, stock read and stock adjust permissions are required to register a serial against existing inventory.")}</div> : null}<form onSubmit={(e) => { e.preventDefault(); addSerial.mutate(); }} style={formGridStyle}>
      <input value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} placeholder={ui("Serial number")} disabled={!canRegisterSerial} />
      <select value={locationId} onChange={(e) => changeLocation(e.target.value)} disabled={!canRegisterSerial || !productId}><option value="">{ui("Select stock location…")}</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
      <select value={inventoryLotId} onChange={(e) => setInventoryLotId(e.target.value)} disabled={!canRegisterSerial || !locationId || !lotsQuery.isSuccess}><option value="">{ui("Select inventory lot…")}</option>{eligibleRegistrationLots.map((lot) => <option key={lot.id} value={lot.id}>{lotLabel(lot)}</option>)}</select>
      <button className="button" data-tenant-form-action="create" disabled={!canRegisterSerial || !trackingSettingsReady || !productId || !serialNumber.trim() || !locationId || !inventoryLotId || !lotsQuery.isSuccess || !settings.serial_tracking_enabled || addSerial.isPending}>{addSerial.isPending ? ui("Registering…") : ui("Register serial")}</button>
    </form>{lotsQuery.isLoading ? <div className="muted">{ui("Loading eligible inventory lots…")}</div> : null}{lotsQuery.isError ? <div className="form-error">{messageFrom(lotsQuery.error, ui("Unable to load eligible inventory lots."), ui)}</div> : null}{canReadStock && locationId && lotsQuery.isSuccess && !eligibleRegistrationLots.length ? <div className="muted">{ui("No available on-hand lot exists at this location. Receive or count stock first; serial registration never creates quantity.")}</div> : null}</div>
    {canReadStock ? <div className="card" style={tableWrapStyle}><label>{ui("Search serial registry")}<input value={serialSearch} onChange={(e) => { setSerialSearch(e.target.value); setSerialRows([]); setSerialNextCursor(null); }} placeholder={ui("Serial number, product name or SKU")} /></label>{serialsQuery.isLoading ? <div className="muted">{ui("Loading serial registry…")}</div> : null}{serialsQuery.isError ? <div className="form-error">{messageFrom(serialsQuery.error, ui("Unable to load serial registry."), ui)}</div> : null}<table><thead><tr><th>{ui("Serial")}</th><th>{ui("Product")}</th><th>{ui("Status")}</th><th>{ui("Location")}</th><th>{ui("Lot / batch")}</th><th>{ui("Updated")}</th></tr></thead><tbody>{!serialsQuery.isLoading && !serialsQuery.isError && !serialRows.length ? <EmptyTableRow colSpan={6} message={ui("No serial identities match the current filters.")} /> : null}{serialRows.map((serial) => <tr key={serial.id}><td>{serial.serial_number}</td><td>{serial.product_sku} — {serial.product_name}</td><td>{displayCanonicalLabel(serial.operational_status || serial.status, ui)}</td><td>{serial.storage_location_name || ui("Location unavailable")}</td><td>{[serial.lot_number ? `${ui('Lot')} ${serial.lot_number}` : null, serial.batch_number ? `${ui('Batch')} ${serial.batch_number}` : null].filter(Boolean).join(' · ') || '—'}</td><td>{formatDate(serial.updated_at, locale)}</td></tr>)}</tbody></table>{serialNextCursor ? <button className="button button--secondary" type="button" disabled={loadMoreSerials.isPending} onClick={() => loadMoreSerials.mutate({ cursor: serialNextCursor, identity: serialQueryIdentity })}>{loadMoreSerials.isPending ? ui("Loading…") : ui("Load more")}</button> : null}</div> : null}
  </section>;
}

function UomPanel({ products, canWrite, routeProductId, onRouteProductChange }: { products: Product[]; canWrite: boolean; routeProductId: string; onRouteProductChange: (id: string) => void }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [productId, setProductId] = useState(routeProductId);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [factor, setFactor] = useState('');
  const [purchase, setPurchase] = useState(false);
  const [issue, setIssue] = useState(false);
  const [editingUom, setEditingUom] = useState<UomRow | null>(null);
  const [convertQty, setConvertQty] = useState('1');
  const [fromUom, setFromUom] = useState('');
  const [toUom, setToUom] = useState('');
  const [converted, setConverted] = useState<string | null>(null);
  // A conversion result belongs only to the exact product and inputs that requested it.
  const conversionRequestSeqRef = useRef(0);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['uom', productId], enabled: Boolean(productId), queryFn: () => apiRequest<UomResponse>(`/inventory-capabilities/products/${productId}/uom`) });
  const clearUomForm = () => { setEditingUom(null); setCode(''); setName(''); setFactor(''); setPurchase(false); setIssue(false); };
  const editUom = (row: UomRow) => { setEditingUom(row); setCode(row.uom_code); setName(row.uom_name || ''); setFactor(String(row.factor_to_base)); setPurchase(Boolean(row.purchase_uom)); setIssue(Boolean(row.issue_uom)); setError(null); };
  // Keep each write bound to the product selected when it was submitted, even if
  // the user moves to another product before the server responds.
  const activeUomProductRef = useRef(productId);
  // A -> B -> A is a new editing session even when the product ID matches.
  const uomSelectionEpochRef = useRef(0);
  const save = useMutation({
    mutationFn: ({ targetProductId, payload }: { targetProductId: string; targetSelectionEpoch?: number; payload: { uom_code: string; uom_name: string | null; factor_to_base: number; purchase_uom: boolean; issue_uom: boolean; rounding_scale?: number; barcode?: string | null; expected_version: number } }) =>
      apiRequest(`/inventory-capabilities/products/${targetProductId}/uom`, { method: 'POST', body: JSON.stringify(payload), skipMutationFeedback: true }),
    onSuccess: async (_data, { targetProductId, targetSelectionEpoch, payload }) => {
      // The original tenant audit recorded CASE=24 appearing to save but never
      // appearing in the product's saved-unit list, even after a full reload.
      // Do not discard the user's form merely because the POST returned 2xx:
      // read the saved conversion back from the authoritative GET endpoint.
      try {
        const verified = await apiRequest<UomResponse>(`/inventory-capabilities/products/${targetProductId}/uom`);
        const savedRow = verified.conversions.find((row) => row.uom_code.toUpperCase() === payload.uom_code.trim().toUpperCase());
        const savedFactor = Number(savedRow?.factor_to_base);
        // NUMERIC has no fixed scale in the database: a fixed absolute epsilon can
        // falsely verify tiny unit factors. Compare relative error instead.
        const factorMatches = savedRow && Number.isFinite(savedFactor) && savedFactor > 0 &&
          Number.isFinite(payload.factor_to_base) && payload.factor_to_base > 0 &&
          Math.abs(savedFactor - payload.factor_to_base) <=
            Math.max(Math.abs(savedFactor), Math.abs(payload.factor_to_base)) * 1e-12;
        const expectedRowVersion = payload.expected_version > 0 ? payload.expected_version + 1 : 1;
        const versionMatches = savedRow && Number(savedRow.version) === expectedRowVersion;
        const nameMatches = savedRow && (savedRow.uom_name || '').trim() === (payload.uom_name || '').trim();
        const roundingMatches = savedRow && (payload.rounding_scale === undefined || Number(savedRow.rounding_scale) === payload.rounding_scale);
        const barcodeMatches = savedRow && (payload.barcode === undefined || (savedRow.barcode || '').trim() === (payload.barcode || '').trim());
        if (!factorMatches || !versionMatches || !nameMatches || !roundingMatches || !barcodeMatches || Boolean(savedRow.purchase_uom) !== payload.purchase_uom || Boolean(savedRow.issue_uom) !== payload.issue_uom) {
          void qc.invalidateQueries({ queryKey: ['uom', targetProductId] });
          // Inventory workflow UoM selectors keep a separate 60s cache.
          // Invalidate it for uncertain saves or deletion of a conversion.
          void qc.invalidateQueries({ queryKey: ['product-uom-options', targetProductId] });
          if (activeUomProductRef.current === targetProductId && (targetSelectionEpoch === undefined || uomSelectionEpochRef.current === targetSelectionEpoch)) {
            const warning = ui("The save was acknowledged, but the conversion was not found on reload. Check the saved list before trying again.");
            setError(warning); showTenantActionError(warning);
          }
          return;
        }
        qc.setQueryData(['uom', targetProductId], verified);
        // Make the verified CASE (and any other conversion) visible immediately
        // in purchase-order, transfer, reservation and outbound selectors.
        qc.setQueryData(['product-uom-options', targetProductId], verified);
        if (activeUomProductRef.current !== targetProductId) return;
        if (targetSelectionEpoch !== undefined && uomSelectionEpochRef.current !== targetSelectionEpoch) return;
        clearUomForm(); setConverted(null); conversionRequestSeqRef.current += 1; setError(null);
        showTenantActionSuccess(ui(payload.expected_version > 0 ? "Unit conversion updated successfully." : "Unit conversion saved successfully."));
      } catch {
        void qc.invalidateQueries({ queryKey: ['uom', targetProductId] });
        // Inventory workflow UoM selectors keep a separate 60s cache.
        // Invalidate it for uncertain saves or deletion of a conversion.
        void qc.invalidateQueries({ queryKey: ['product-uom-options', targetProductId] });
        if (activeUomProductRef.current === targetProductId && (targetSelectionEpoch === undefined || uomSelectionEpochRef.current === targetSelectionEpoch)) {
          const warning = ui("The save was acknowledged, but the conversion could not be checked. Refresh the saved list before trying again.");
          setError(warning); showTenantActionError(warning);
        }
      }
    },
    onError: (e, { targetProductId, targetSelectionEpoch }) => {
      if (activeUomProductRef.current === targetProductId) {
        if (targetSelectionEpoch !== undefined && uomSelectionEpochRef.current !== targetSelectionEpoch) return;
        const message = messageFrom(e, ui("Unable to save UoM."), ui);
        setError(message); showTenantActionError(message);
      }
    }
  });
  const remove = useMutation({
    mutationFn: ({ row }: { targetProductId: string; targetSelectionEpoch?: number; row: UomRow }) => apiRequest(`/inventory-capabilities/uom/${row.id}`, { method: 'DELETE', version: row.version }),
    onSuccess: (_data, { targetProductId, targetSelectionEpoch }) => {
      void qc.invalidateQueries({ queryKey: ['uom', targetProductId] });
      // Inventory workflow UoM selectors keep a separate 60s cache.
      // Invalidate it for uncertain saves or deletion of a conversion.
      void qc.invalidateQueries({ queryKey: ['product-uom-options', targetProductId] });
      if (activeUomProductRef.current !== targetProductId) return;
      if (targetSelectionEpoch !== undefined && uomSelectionEpochRef.current !== targetSelectionEpoch) return;
      if (editingUom) clearUomForm();
      setConverted(null); conversionRequestSeqRef.current += 1; setError(null);
    },
    onError: (e, { targetProductId, targetSelectionEpoch }) => {
      if (activeUomProductRef.current === targetProductId && (targetSelectionEpoch === undefined || uomSelectionEpochRef.current === targetSelectionEpoch)) setError(messageFrom(e, ui("Unable to delete UoM conversion."), ui));
    }
  });
  const convert = useMutation({
    // Conversion only calculates a result; it does not create a product or alter stock.
    // Suppress the generic POST mutation toast (the result is displayed inline).
    mutationFn: () => apiRequest<{ converted_quantity: number }>(`/inventory-capabilities/products/${productId}/uom/convert`, { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({ from_uom: fromUom, to_uom: toUom, quantity: Number(convertQty) }) }),
    // onMutate runs for each attempt; rapid clicks must not let an older response win.
    onMutate: () => ({ requestSeq: ++conversionRequestSeqRef.current }),
    onSuccess: (data, _variables, context) => {
      if (context?.requestSeq !== conversionRequestSeqRef.current) return;
      setConverted(String(data.converted_quantity));
      setError(null);
      // This is a read-only calculation, not a product creation. The shared
      // POST toast is suppressed; show the user the actual conversion instead.
      showTenantActionSuccess(`${ui("Conversion calculated:")} ${convertQty} ${fromUom} = ${data.converted_quantity} ${toUom}`);
    },
    onError: (e, _variables, context) => {
      if (context?.requestSeq !== conversionRequestSeqRef.current) return;
      setError(messageFrom(e, ui("Unable to convert quantity."), ui));
    }
  });
  const units = useMemo(() => productId && query.data ? [query.data.base_uom, ...query.data.conversions.map((r) => r.uom_code)] : [], [productId, query.data]);
  useEffect(() => { if (units.length && !fromUom) { setFromUom(units[0]); setToUom(units[1] || units[0]); } }, [units, fromUom]);
  const changeProduct = (id: string) => { uomSelectionEpochRef.current += 1; activeUomProductRef.current = id; conversionRequestSeqRef.current += 1; setProductId(id); clearUomForm(); setFromUom(''); setToUom(''); setConverted(null); setError(null); };
  // Back/Forward and bookmarked links select the product through the same reset
  // path as the picker, preventing stale save callbacks or conversion results.
  useEffect(() => {
    if (activeUomProductRef.current !== routeProductId) changeProduct(routeProductId);
  }, [routeProductId]);
  return <section className="section" style={panelStyle}><div className="section__title">{ui("Units of measure")}</div>
    <div className="card"><div className="capability-help" aria-label={ui("How units of measure work")}>
      <p>{ui("Inventory is counted in the base unit (for example, pcs). Add a different unit only when the same product is bought or issued in packs.")}</p>
      <p>{ui("Example: enter CASE as the code, Case as the name and 24 as units in the base unit. This means 1 CASE = 24 pcs. Do not add the base unit again.")}</p>
      <p>{ui("Purchasing unit means this pack size can be used when buying from suppliers. Issue/selling unit means your team can use it when issuing or selling stock.")}</p>
    </div><div style={formGridStyle} data-tenant-form-region="embedded"><ProductSelect products={products} value={productId} onChange={(id) => { changeProduct(id); onRouteProductChange(id); }} /><label>{ui("UoM code")}<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CASE" disabled={!canWrite || Boolean(editingUom) || save.isPending} /></label><label>{ui("Name")}<input value={name} onChange={(e) => setName(e.target.value)} placeholder={ui("Case")} disabled={!canWrite || save.isPending} /></label><label>{ui("Units in base unit")}<input type="number" step="any" min="0.000001" value={factor} onChange={(e) => setFactor(e.target.value)} placeholder="24" disabled={!canWrite || save.isPending} /></label><label><input type="checkbox" checked={purchase} onChange={(e) => setPurchase(e.target.checked)} disabled={!canWrite || save.isPending} /> {ui("Purchasing unit")}</label><label><input type="checkbox" checked={issue} onChange={(e) => setIssue(e.target.checked)} disabled={!canWrite || save.isPending} /> {ui("Issue/selling unit")}</label><div style={{ display: 'flex', gap: 8 }}><button className="button" type="button" disabled={!canWrite || !productId || query.isLoading || query.isError || !code.trim() || asNumber(factor) <= 0 || save.isPending} onClick={() => save.mutate({ targetProductId: productId, targetSelectionEpoch: uomSelectionEpochRef.current, payload: { uom_code: code, uom_name: name || null, factor_to_base: Number(factor), purchase_uom: purchase, issue_uom: issue, rounding_scale: editingUom?.rounding_scale, barcode: editingUom?.barcode, expected_version: editingUom?.version ?? 0 } })} data-tenant-form-action="save">{save.isPending ? ui("Saving…") : editingUom ? ui("Save changes") : ui("Save conversion")}</button>{editingUom ? <button className="button button--secondary" type="button" disabled={save.isPending} onClick={clearUomForm} data-tenant-form-action="cancel">{ui("Cancel")}</button> : null}</div></div>{error ? <div className="form-error">{error}</div> : null}</div>
    <div data-tenant-form-surface="true" data-tenant-form-extension="true" data-tenant-form-heading-mode="plain" className="card"><h3>{ui("Conversion test")}</h3><p className="card__subtext capability-help">{ui("Check quantities without changing stock. Example: 2 CASE = 48 pcs, and 48 pcs = 2 CASE.")}</p><div style={formGridStyle}><label>{ui("Quantity")}<input type="number" step="any" value={convertQty} onChange={(e) => { setConvertQty(e.target.value); setConverted(null); conversionRequestSeqRef.current += 1; }} /></label><label>{ui("From unit")}<select value={fromUom} onChange={(e) => { setFromUom(e.target.value); setConverted(null); conversionRequestSeqRef.current += 1; }}>{units.map((u) => <option key={u}>{u}</option>)}</select></label><label>{ui("To unit")}<select value={toUom} onChange={(e) => { setToUom(e.target.value); setConverted(null); conversionRequestSeqRef.current += 1; }}>{units.map((u) => <option key={u}>{u}</option>)}</select></label><button className="button" type="button" disabled={!productId || !fromUom || !toUom || convert.isPending} onClick={() => convert.mutate()}>{convert.isPending ? ui("Converting…") : ui("Convert")}</button>{converted !== null ? <strong className="capability-result" role="status" aria-live="polite">{ui("Result:")} {converted} {toUom}</strong> : null}</div></div>
    <div className="card" style={tableWrapStyle}>{productId && query.isLoading ? <div className="muted">{ui("Loading units of measure…")}</div> : null}{productId && query.isError ? <div className="form-error">{messageFrom(query.error, ui("Unable to load units of measure."), ui)}</div> : null}<table><thead><tr><th>{ui("Unit")}</th><th>{ui("Factor to base")}</th><th>{ui("Purchase")}</th><th>{ui("Issue")}</th><th>{ui("Action")}</th></tr></thead><tbody>{productId ? <tr><td>{query.data?.base_uom || '—'} <span className="capability-base-badge">{ui("Base")}</span></td><td>1</td><td>—</td><td>—</td><td>—</td></tr> : <EmptyTableRow colSpan={5} message={ui("Select a product to view its units of measure.")} />}{(query.data?.conversions || []).map((row) => <tr key={row.id}><td>{row.uom_code} {row.uom_name ? `— ${row.uom_name}` : ''}</td><td>{formatLocalizedNumber(Number(row.factor_to_base), locale)}</td><td>{row.purchase_uom ? ui("Yes") : ui("No")}</td><td>{row.issue_uom ? ui("Yes") : ui("No")}</td><td>{canWrite ? <div style={{ display: 'flex', gap: 6 }}><button className="button button--secondary" type="button" disabled={save.isPending || remove.isPending} onClick={() => editUom(row)} data-tenant-record-action="edit">{ui("Edit")}</button><button className="button button--secondary" type="button" disabled={save.isPending || remove.isPending} data-tenant-workflow-action="delete" onClick={() => { if (window.confirm(`${ui('Delete')} ${row.uom_code} ${ui('conversion? Existing inventory quantities are not changed.')}`)) remove.mutate({ targetProductId: productId, targetSelectionEpoch: uomSelectionEpochRef.current, row }); }}>{ui("Delete")}</button></div> : '—'}</td></tr>)}</tbody></table></div>
  </section>;
}

function CustomFieldsPanel({
  products,
  suppliers,
  locations,
  shipments,
  purchaseOrders,
  readPermissions,
  writePermissions
}: {
  products: Product[];
  suppliers: SupplierRef[];
  locations: Location[];
  shipments: Shipment[];
  purchaseOrders: PurchaseOrderRef[];
  readPermissions: Record<'product' | 'supplier' | 'storage_location' | 'shipment' | 'purchase_order', boolean>;
  writePermissions: Record<'product' | 'supplier' | 'storage_location' | 'shipment' | 'purchase_order', boolean>;
}) {
  const { ui } = useAppTranslation();
  type EntityType = keyof typeof writePermissions;
  const qc = useQueryClient();
  const [entityType, setEntityType] = useState<EntityType>('product');
  const [fieldKey, setFieldKey] = useState('');
  const [customizeFieldKey, setCustomizeFieldKey] = useState(false);
  const [label, setLabel] = useState('');
  const [dataType, setDataType] = useState('text');
  const [options, setOptions] = useState('');
  const [required, setRequired] = useState(false);
  const [editingDefinition, setEditingDefinition] = useState<CustomDefinition | null>(null);
  const [entityId, setEntityId] = useState('');
  // Track the selected custom-field target synchronously across pending value writes.
  const activeCustomValueTargetRef = useRef<{ entityType: EntityType; entityId: string }>({ entityType: 'product', entityId: '' });
  // An automatic React Query refresh must not silently replace user edits.
  const customFieldDraftDirtyRef = useRef(false);
  // Re-selecting the same record starts a new editing session. A late write from
  // a previous session may update its cache but must not clear the current draft.
  const customFieldSelectionEpochRef = useRef(0);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [valueVersions, setValueVersions] = useState<Record<string, number>>({});
  const [definitionVersions, setDefinitionVersions] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [valueSaveError, setValueSaveError] = useState<string | null>(null);

  const entityConfigs: Record<EntityType, { label: string; plural: string; rows: Array<{ id: string; label: string }> }> = {
    // Keep the product name legible before long legacy SKUs in the Custom Fields assignment picker.
    product: { label: ui("Product"), plural: 'products', rows: products.map((row) => ({ id: row.id, label: productOptionLabel(row, true) })) },
    supplier: { label: ui("Supplier"), plural: 'suppliers', rows: suppliers.map((row) => ({ id: row.id, label: row.name })) },
    storage_location: { label: ui("Storage location"), plural: 'storage locations', rows: locations.map((row) => ({ id: row.id, label: row.path || row.name })) },
    shipment: { label: ui("Shipment"), plural: 'shipments', rows: shipments.map((row) => ({ id: row.id, label: row.po_number || row.qr_code || ui("Reference unavailable") })) },
    purchase_order: { label: ui("Purchase order"), plural: 'purchase orders', rows: purchaseOrders.map((row) => ({ id: row.id, label: row.po_number || ui("Reference unavailable") })) }
  };
  const canReadProductFields = readPermissions.product;
  const canReadSupplierFields = readPermissions.supplier;
  const canReadLocationFields = readPermissions.storage_location;
  const canReadShipmentFields = readPermissions.shipment;
  const canReadPurchaseOrderFields = readPermissions.purchase_order;
  const readableEntityTypes = useMemo<EntityType[]>(() => [
    ...(canReadProductFields ? ['product' as EntityType] : []),
    ...(canReadSupplierFields ? ['supplier' as EntityType] : []),
    ...(canReadLocationFields ? ['storage_location' as EntityType] : []),
    ...(canReadShipmentFields ? ['shipment' as EntityType] : []),
    ...(canReadPurchaseOrderFields ? ['purchase_order' as EntityType] : [])
  ], [canReadLocationFields, canReadProductFields, canReadPurchaseOrderFields, canReadShipmentFields, canReadSupplierFields]);
  const config = entityConfigs[entityType];
  const canRead = readPermissions[entityType];
  const canWrite = canRead && writePermissions[entityType];

  const definitions = useQuery({
    queryKey: ['custom-field-definitions', entityType],
    enabled: canRead,
    queryFn: () => apiRequest<CustomDefinition[]>(`/inventory-capabilities/custom-fields?entity_type=${entityType}`)
  });
  const entityValues = useQuery({
    queryKey: ['custom-field-values', entityType, entityId],
    enabled: Boolean(canRead && entityId),
    queryFn: () => apiRequest<CustomValueRow[]>(`/inventory-capabilities/custom-fields/${entityType}/${entityId}`)
  });
  const suggestedFieldKey = suggestCustomFieldKey(label, (definitions.data || []).map((row) => row.field_key));
  const effectiveFieldKey = editingDefinition ? editingDefinition.field_key : customizeFieldKey ? fieldKey.trim() : suggestedFieldKey;
  const fieldKeyReady = isValidCustomFieldKey(effectiveFieldKey);


  useEffect(() => {
    if (!canRead) {
      customFieldSelectionEpochRef.current += 1;
      const nextType = readableEntityTypes[0] || 'product';
      activeCustomValueTargetRef.current = { entityType: nextType, entityId: '' };
      setEntityType(nextType);
      return;
    }
    customFieldSelectionEpochRef.current += 1;
    activeCustomValueTargetRef.current = { entityType, entityId: '' };
    customFieldDraftDirtyRef.current = false;
    setEntityId('');
    setValues({});
    setValueVersions({});
    setDefinitionVersions({});
    setEditingDefinition(null);
    setCustomizeFieldKey(false);
    setFieldKey(''); setLabel(''); setDataType('text'); setOptions(''); setRequired(false);
    setError(null);
    setValueSaveError(null);
  }, [canRead, entityType, readableEntityTypes]);

  useEffect(() => {
    // Focus/reconnect/revalidation can refetch this record while its fields are being edited.
    // Keep the operator's unsaved text until an explicit record change or verified save.
    if (!entityValues.data || customFieldDraftDirtyRef.current) return;
    const next: Record<string, string | boolean> = {};
    const nextValueVersions: Record<string, number> = {};
    const nextDefinitionVersions: Record<string, number> = {};
    entityValues.data.forEach((row) => {
      next[row.field_key] = row.value === null || row.value === undefined
        ? ''
        : row.data_type === 'boolean'
          ? row.value === true
          : String(row.value);
      nextValueVersions[row.field_key] = Number(row.value_version || 0);
      nextDefinitionVersions[row.field_key] = Number(row.definition_version);
    });
    setValues(next);
    setValueVersions(nextValueVersions);
    setDefinitionVersions(nextDefinitionVersions);
  }, [entityValues.data]);

  const clearDefinitionForm = () => { setEditingDefinition(null); setCustomizeFieldKey(false); setFieldKey(''); setLabel(''); setDataType('text'); setOptions(''); setRequired(false); };
  const editDefinition = (row: CustomDefinition) => { setEditingDefinition(row); setCustomizeFieldKey(false); setFieldKey(row.field_key); setLabel(row.label); setDataType(row.data_type); setOptions((row.options || []).join(', ')); setRequired(Boolean(row.is_required)); setError(null); };

  const changeEntityType = (nextEntityType: EntityType) => {
    customFieldSelectionEpochRef.current += 1;
    activeCustomValueTargetRef.current = { entityType: nextEntityType, entityId: '' };
    customFieldDraftDirtyRef.current = false;
    setEntityType(nextEntityType);
  };

  const changeEntityId = (nextEntityId: string) => {
    customFieldSelectionEpochRef.current += 1;
    activeCustomValueTargetRef.current = { entityType, entityId: nextEntityId };
    customFieldDraftDirtyRef.current = false;
    setEntityId(nextEntityId);
    setValues({});
    setValueVersions({});
    setDefinitionVersions({});
    setError(null);
    setValueSaveError(null);
  };

  const saveDefinition = useMutation({
    mutationFn: () => apiRequest('/inventory-capabilities/custom-fields', {
      method: 'POST',
      body: JSON.stringify({
        entity_type: entityType,
        field_key: effectiveFieldKey,
        label,
        data_type: dataType,
        is_required: required,
        options: options.split(',').map((value) => value.trim()).filter(Boolean),
        is_active: editingDefinition?.is_active,
        sort_order: editingDefinition?.sort_order,
        expected_version: editingDefinition?.version ?? 0
      })
    }),
    onSuccess: () => {
      clearDefinitionForm();
      setError(null);
      void qc.invalidateQueries({ queryKey: ['custom-field-definitions', entityType] });
      if (entityId) void qc.invalidateQueries({ queryKey: ['custom-field-values', entityType, entityId] });
    },
    onError: (errorValue) => setError(messageFrom(errorValue, ui("Unable to save custom field."), ui))
  });

  const toggleDefinition = useMutation({
    mutationFn: (row: CustomDefinition) => apiRequest('/inventory-capabilities/custom-fields', {
      method: 'POST',
      body: JSON.stringify({
        entity_type: row.entity_type,
        field_key: row.field_key,
        label: row.label,
        data_type: row.data_type,
        is_required: row.is_required,
        options: row.options || [],
        is_active: !row.is_active,
        sort_order: row.sort_order,
        expected_version: row.version
      })
    }),
    onSuccess: (_data, row) => {
      if (editingDefinition?.id === row.id) clearDefinitionForm();
      setError(null);
      void qc.invalidateQueries({ queryKey: ['custom-field-definitions', entityType] });
      if (entityId) void qc.invalidateQueries({ queryKey: ['custom-field-values', entityType, entityId] });
    },
    onError: (errorValue) => setError(messageFrom(errorValue, ui("Unable to change custom field status."), ui))
  });

  const saveValues = useMutation({
    mutationFn: async ({ targetEntityType, targetEntityId, payload }: { targetEntityType: EntityType; targetEntityId: string; targetSelectionEpoch: number; payload: { values: typeof values; value_versions: typeof valueVersions; definition_versions: typeof definitionVersions } }) => {
      const endpoint = `/inventory-capabilities/custom-fields/${targetEntityType}/${targetEntityId}`;
      await apiRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify(payload),
        // The write is not yet confirmed to be readable; do not show a green PUT toast.
        skipMutationFeedback: true
      });
      try {
        const readback = await apiRequest<CustomValueRow[]>(endpoint);
        if (!verifyCustomFieldReadback(payload.values, readback)) throw new Error('CUSTOM_FIELD_READBACK_MISMATCH');
        return { verifiedRows: readback };
      } catch {
        // A successful PUT followed by failed readback has an UNKNOWN persistence
        // outcome. Never tell the operator to resubmit blindly: duplicates/versions
        // may have changed already.
        throw new Error('CUSTOM_FIELD_READBACK_UNVERIFIED');
      }
    },
    onSuccess: ({ verifiedRows }, { targetEntityType, targetEntityId, targetSelectionEpoch }) => {
      if (activeCustomValueTargetRef.current.entityType === targetEntityType && activeCustomValueTargetRef.current.entityId === targetEntityId && customFieldSelectionEpochRef.current === targetSelectionEpoch) {
        // Fields stay disabled during this write. Once the server values are verified,
        // allow the cached readback to refresh value/definition versions for the next save.
        customFieldDraftDirtyRef.current = false;
      }
      qc.setQueryData(['custom-field-values', targetEntityType, targetEntityId], verifiedRows);
      if (activeCustomValueTargetRef.current.entityType === targetEntityType && activeCustomValueTargetRef.current.entityId === targetEntityId && customFieldSelectionEpochRef.current === targetSelectionEpoch) {
        setValueSaveError(null);
        showTenantActionSuccess(ui('Custom field values saved and verified.'));
      }
    },
    onError: (errorValue, { targetEntityType, targetEntityId, targetSelectionEpoch }) => {
      // Preserve the operator's unsaved input on uncertain write/readback failures.
      // Automatic query invalidation here could overwrite the form with old data.
      if (activeCustomValueTargetRef.current.entityType === targetEntityType && activeCustomValueTargetRef.current.entityId === targetEntityId && customFieldSelectionEpochRef.current === targetSelectionEpoch) {
        const verificationUnknown = errorValue instanceof Error && errorValue.message === 'CUSTOM_FIELD_READBACK_UNVERIFIED';
        const message = verificationUnknown
          ? ui('The save was accepted, but its values could not be verified. Refresh before retrying.')
          : messageFrom(errorValue, ui('Unable to save custom values.'), ui);
        setValueSaveError(message);
        // This failure belongs to the VALUE editor, never the field-definition form.
        // The PUT uses skipMutationFeedback, so show a single actionable error toast.
        showTenantActionError(message);
      }
    }
  });

  return (
    <section className="section capability-custom-fields" style={panelStyle}>
      <div className="capability-custom-fields-toolbar">
      <div className="section__title">{ui("Custom fields")}</div>
      <div className="card capability-custom-fields-entity">
        <label>
          {ui("Entity type")}
          <select value={entityType} onChange={(event) => changeEntityType(event.target.value as EntityType)}>
            {readableEntityTypes.map((key) => <option key={key} value={key}>{entityConfigs[key].label}</option>)}
          </select>
        </label>
      </div>
      </div>
      <div data-tenant-form-surface="true" data-tenant-form-extension="true" className="card">
        <h3 data-tenant-form-heading="true">{editingDefinition ? ui("Edit custom field") : ui("Create custom field")}</h3>
        <div className="capability-custom-field-grid" style={formGridStyle}>
          <div className="capability-custom-field-main-row">
          <label>{ui("Field name")}<input value={label} onChange={(event) => setLabel(event.target.value)} placeholder={ui("Country of origin")} /></label>
          <label>{ui("Type")}<select value={dataType} onChange={(event) => setDataType(event.target.value)}><option value="text">{ui("Text")}</option><option value="number">{ui("Number")}</option><option value="boolean">{ui("Yes/No")}</option><option value="date">{ui("Date")}</option><option value="select">{ui("Select list")}</option></select></label>
          <label><input type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} /> {ui("Required")}</label>
          </div>
          {dataType === 'select' ? <label>{ui("Options")}<input value={options} onChange={(event) => setOptions(event.target.value)} placeholder={ui("Croatia, Italy, Germany")} /></label> : null}
          <div className="capability-note capability-custom-field-key" style={{ alignSelf: 'center' }}>
            <span>{ui("Internal key (generated automatically):")} <code>{effectiveFieldKey || '—'}</code></span>
            {!editingDefinition ? <button className="button button--secondary" type="button" style={{ marginLeft: 8 }} onClick={() => {
              if (customizeFieldKey) { setCustomizeFieldKey(false); setFieldKey(''); }
              else { setFieldKey(suggestedFieldKey); setCustomizeFieldKey(true); }
            }} data-tenant-record-action={customizeFieldKey ? undefined : "edit"}>{customizeFieldKey ? ui("Use generated key") : ui("Edit technical key")}</button> : null}
          </div>
          {customizeFieldKey && !editingDefinition ? <label>{ui("Technical field key")}<input value={fieldKey} onChange={(event) => setFieldKey(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 80))} maxLength={80} placeholder="country_of_origin" />
            <span className="card__subtext">{ui("Advanced: letters, numbers and underscores only. Existing keys cannot be renamed.")}</span>
          </label> : null}
          {!editingDefinition && label.trim() && !fieldKeyReady ? <div className="capability-note">{ui("Enter a technical key to save this field.")}</div> : null}
          <div className="capability-custom-field-actions" style={{ display: 'flex', gap: 8 }}><button className="button" type="button" disabled={!canWrite || definitions.isLoading || definitions.isError || !fieldKeyReady || !label.trim() || (dataType === 'select' && !options.split(',').some((value) => value.trim())) || saveDefinition.isPending} onClick={() => saveDefinition.mutate()} data-tenant-form-action="save">{saveDefinition.isPending ? ui("Saving…") : editingDefinition ? ui("Save changes") : ui("Save field")}</button>{editingDefinition ? <button className="button button--secondary" type="button" disabled={saveDefinition.isPending} onClick={clearDefinitionForm} data-tenant-form-action="cancel">{ui("Cancel")}</button> : null}</div>
        </div>
        {dataType === 'select' && !options.split(',').some((value) => value.trim()) ? <div className="capability-note">{ui("A select-list field needs at least one option.")}</div> : null}
        {!canWrite ? <div className="card__subtext">{ui("You have read access to these fields but not permission to change this entity type.")}</div> : null}
        {error ? <div className="form-error">{error}</div> : null}
      </div>
      <div data-tenant-form-surface="true" data-tenant-form-extension="true" className="card">
        <h3 data-tenant-form-heading="true">{ui("Use fields on")} {ui(config.plural)}</h3>
        <label>
          {ui(config.label)}
          <select value={entityId} onChange={(event) => changeEntityId(event.target.value)}>
            <option value="">{ui("Select…")}</option>
            {config.rows.map((row) => <option key={row.id} value={row.id}>{row.label}</option>)}
          </select>
        </label>
        {entityId && entityValues.isLoading ? <div className="muted">{ui("Loading custom values…")}</div> : null}
        {entityId && entityValues.isError ? <div className="form-error">{messageFrom(entityValues.error, ui("Unable to load custom values."), ui)}</div> : null}
        {entityId && !entityValues.isLoading && !entityValues.isError && entityValues.data?.length === 0 ? <div className="muted">{ui("No active custom fields are configured for this entity type.")}</div> : null}
        {(entityValues.data || []).map((row) => (
          <label key={row.definition_id} style={{ display: 'block', marginTop: 12 }}>
            {row.label}{row.is_required ? ' *' : ''}
            {row.data_type === 'boolean'
              ? <input type="checkbox" disabled={saveValues.isPending} checked={values[row.field_key] === true} onChange={(event) => { customFieldDraftDirtyRef.current = true; setValues({ ...values, [row.field_key]: event.target.checked }); }} />
              : row.data_type === 'select'
                ? <select disabled={saveValues.isPending} value={String(values[row.field_key] || '')} onChange={(event) => { customFieldDraftDirtyRef.current = true; setValues({ ...values, [row.field_key]: event.target.value }); }}><option value="">{ui("Select…")}</option>{(row.options || []).map((option) => <option key={option}>{option}</option>)}</select>
                : <input disabled={saveValues.isPending} type={row.data_type === 'number' ? 'number' : row.data_type === 'date' ? 'date' : 'text'} value={String(values[row.field_key] || '')} onChange={(event) => { customFieldDraftDirtyRef.current = true; setValues({ ...values, [row.field_key]: event.target.value }); }} />}
          </label>
        ))}
        <button className="button" style={{ marginTop: 14 }} type="button" disabled={!canWrite || !entityId || entityValues.isLoading || entityValues.isError || !entityValues.data || saveValues.isPending} onClick={() => { setValueSaveError(null); saveValues.mutate({ targetEntityType: entityType, targetEntityId: entityId, targetSelectionEpoch: customFieldSelectionEpochRef.current, payload: { values: { ...values }, value_versions: { ...valueVersions }, definition_versions: { ...definitionVersions } } }); }} data-tenant-form-action="save">{saveValues.isPending ? ui("Saving…") : ui("Save custom fields")}</button>
        {valueSaveError ? <div className="form-error" role="alert" style={{ marginTop: 12 }}>{ui("Custom field values were not confirmed as saved.")} {valueSaveError}</div> : null}
      </div>
      <div className="card" style={tableWrapStyle}>
        {definitions.isLoading ? <div className="muted">{ui("Loading custom field definitions…")}</div> : null}{definitions.isError ? <div className="form-error">{messageFrom(definitions.error, ui("Unable to load custom field definitions."), ui)}</div> : null}<table><thead><tr><th>{ui("Key")}</th><th>{ui("Label")}</th><th>{ui("Type")}</th><th>{ui("Required")}</th><th>{ui("Status")}</th><th>{ui("Action")}</th></tr></thead><tbody>{!definitions.isLoading && !definitions.isError && !(definitions.data || []).length ? <EmptyTableRow colSpan={6} message={ui("No custom fields are configured for this entity type.")} /> : null}{(definitions.data || []).map((definition) => <tr key={definition.id}><td>{definition.field_key}</td><td>{definition.label}</td><td>{displayCanonicalLabel(definition.data_type, ui)}</td><td>{definition.is_required ? ui("Yes") : ui("No")}</td><td>{definition.is_active ? ui("Active") : ui("Inactive")}</td><td>{canWrite ? <div className="capability-action-row"><button className="button button--secondary" type="button" disabled={saveDefinition.isPending || toggleDefinition.isPending} onClick={() => editDefinition(definition)} data-tenant-record-action="edit">{ui("Edit")}</button><button className="button button--secondary" type="button" disabled={saveDefinition.isPending || toggleDefinition.isPending} onClick={() => toggleDefinition.mutate(definition)}>{definition.is_active ? ui("Deactivate") : ui("Activate")}</button></div> : '—'}</td></tr>)}</tbody></table>
      </div>
    </section>
  );
}

function LandedCostPanel({ shipments, canWrite }: { shipments: Shipment[]; canWrite: boolean }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [shipmentId, setShipmentId] = useState('');
  const [method, setMethod] = useState('value');
  const [freight, setFreight] = useState('');
  const [customs, setCustoms] = useState('');
  const [insurance, setInsurance] = useState('');
  const [preview, setPreview] = useState<LandedPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const history = useQuery({ queryKey: ['landed-cost-history'], queryFn: () => apiRequest<LandedHistory[]>('/inventory-capabilities/landed-costs') });
  const body = () => ({ shipment_id: shipmentId, allocation_method: method, charges: [
    { component_type: 'freight', amount: asNumber(freight) }, { component_type: 'customs', amount: asNumber(customs) }, { component_type: 'insurance', amount: asNumber(insurance) }
  ].filter((row) => row.amount > 0) });
  const previewMutation = useMutation({ mutationFn: () => apiRequest<LandedPreview>('/inventory-capabilities/landed-costs/preview', { method: 'POST', body: JSON.stringify(body()) }), onSuccess: (data) => { setPreview(data); setError(null); }, onError: (e) => setError(messageFrom(e, ui("Unable to preview landed cost."), ui)) });
  const finalizeMutation = useMutation({ mutationFn: () => apiRequest('/inventory-capabilities/landed-costs/finalize', { method: 'POST', body: JSON.stringify({ ...body(), preview_fingerprint: preview?.preview_fingerprint }) }), onSuccess: () => { setPreview(null); setFreight(''); setCustoms(''); setInsurance(''); setError(null); void qc.invalidateQueries({ queryKey: ['landed-cost-history'] }); void qc.invalidateQueries({ queryKey: ['inventory-capabilities-products'] }); }, onError: (e) => setError(messageFrom(e, ui("Unable to finalize landed cost."), ui)) });
  const total = asNumber(freight) + asNumber(customs) + asNumber(insurance);
  const selectedShipment = shipments.find((shipment) => shipment.id === shipmentId);
  const changePreviewInput = (change: () => void) => { change(); setPreview(null); setError(null); };
  return <section className="section" style={panelStyle}><div className="section__title">{ui("Landed-cost allocation")}</div>
    <div data-tenant-form-surface="true" data-tenant-form-extension="true" className="card"><h3 data-tenant-form-heading="true">{ui("Add freight, customs and insurance to received inventory cost")}</h3><p className="card__subtext capability-help">{ui("Preview shows how the current values will be allocated. Finalization is available only for a fully received shipment and permanently updates the affected lot unit costs.")}</p><div style={formGridStyle}><label>{ui("Shipment")}<select value={shipmentId} onChange={(e) => changePreviewInput(() => setShipmentId(e.target.value))}><option value="">{ui("Select…")}</option>{shipments.map((s) => <option key={s.id} value={s.id}>{s.po_number || s.qr_code || ui("Shipment reference unavailable")} — {displayCanonicalLabel(s.status, ui)}</option>)}</select></label><label>{ui("Allocation")}<select value={method} onChange={(e) => changePreviewInput(() => setMethod(e.target.value))}><option value="value">{ui("By item value")}</option><option value="quantity">{ui("By quantity")}</option><option value="equal">{ui("Equal per line")}</option></select></label><label>{ui("Freight")}<input type="number" min="0" step="0.01" value={freight} onChange={(e) => changePreviewInput(() => setFreight(e.target.value))} /></label><label>{ui("Customs")}<input type="number" min="0" step="0.01" value={customs} onChange={(e) => changePreviewInput(() => setCustoms(e.target.value))} /></label><label>{ui("Insurance")}<input type="number" min="0" step="0.01" value={insurance} onChange={(e) => changePreviewInput(() => setInsurance(e.target.value))} /></label><div className="capability-cost-actions"><strong>{ui("Extra cost:")} {formatLocalizedNumber(total, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong><div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}><button className="button button--secondary" type="button" disabled={!shipmentId || total <= 0 || previewMutation.isPending || finalizeMutation.isPending} onClick={() => previewMutation.mutate()}>{previewMutation.isPending ? ui("Previewing…") : ui("Preview")}</button><button className="button capability-cost-finalize" type="button" aria-describedby={shipmentId && selectedShipment?.status !== 'received' ? "landed-cost-finalization-guard" : undefined} disabled={!canWrite || !shipmentId || selectedShipment?.status !== 'received' || total <= 0 || !preview || previewMutation.isPending || finalizeMutation.isPending} data-tenant-workflow-action="operation" onClick={() => finalizeMutation.mutate()}>{finalizeMutation.isPending ? ui("Finalizing…") : selectedShipment && selectedShipment.status !== 'received' ? `${ui("Finalize cost")} — ${ui("Locked")}` : ui("Finalize cost")}</button></div></div></div>{shipmentId && selectedShipment?.status !== 'received' ? <div id="landed-cost-finalization-guard" className="capability-note" role="status">{ui("You can preview this shipment, but finalization stays locked until its status is Received.")}</div> : null}{error ? <div className="form-error">{error}</div> : null}</div>
    {preview ? <div className="card" style={tableWrapStyle}><h3>{ui("Allocation preview —")} {formatLocalizedCurrency(preview.total_extra_cost, preview.currency, locale)}</h3><table><thead><tr><th>{ui("Product")}</th><th>{ui("Qty")}</th><th>{ui("Base unit cost")}</th><th>{ui("Extra allocated")}</th><th>{ui("Landed unit cost")}</th></tr></thead><tbody>{preview.allocations.map((a) => <tr key={a.shipment_item_id}><td>{a.product_name}</td><td>{formatLocalizedNumber(a.received_quantity, locale)}</td><td>{formatLocalizedCurrency(a.base_unit_cost, preview.currency, locale)}</td><td>{formatLocalizedCurrency(a.allocated_extra_cost, preview.currency, locale)}</td><td><strong>{formatLocalizedCurrency(a.landed_unit_cost, preview.currency, locale)}</strong></td></tr>)}</tbody></table></div> : null}
    <div className="card" style={tableWrapStyle}><h3>{ui("Finalized landed costs")}</h3>{history.isLoading ? <div className="muted">{ui("Loading finalized landed costs…")}</div> : null}{history.isError ? <div className="form-error">{messageFrom(history.error, ui("Unable to load finalized landed costs."), ui)}</div> : null}<table><thead><tr><th>{ui("PO")}</th><th>{ui("Method")}</th><th>{ui("Extra cost")}</th><th>{ui("Finalized")}</th></tr></thead><tbody>{!history.isLoading && !history.isError && !(history.data || []).length ? <EmptyTableRow colSpan={4} message={ui("No landed costs have been finalized yet.")} /> : null}{(history.data || []).map((row) => <tr key={row.id}><td>{row.po_number || ui("Historical PO reference unavailable")}</td><td>{displayCanonicalLabel(row.allocation_method, ui)}</td><td>{formatLocalizedCurrency(Number(row.total_extra_cost), row.currency, locale)}</td><td>{formatDate(row.finalized_at, locale)}</td></tr>)}</tbody></table></div>
  </section>;
}

// A human-readable variant name can propose a SKU without requiring staff to
// invent a technical identifier. The backend still enforces tenant-wide SKU uniqueness.
function suggestVariantSku(parentSku: string, variantName: string, usedSkus: readonly string[]): string {
  const slug = (value: string, maxLength: number) => value.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
  if (!variantName.trim()) return '';
  const parentPart = slug(parentSku, 28) || 'PRODUCT';
  const variantPart = slug(variantName, 22) || 'VARIANT';
  const base = `${parentPart}-${variantPart}`;
  const taken = new Set(usedSkus.map((value) => value.trim().toUpperCase()));
  if (!taken.has(base)) return base;
  for (let suffix = 2; suffix <= 9999; suffix += 1) {
    const suggestion = `${base}-${suffix}`;
    if (!taken.has(suggestion)) return suggestion;
  }
  return '';
}

function VariantsPanel({ products, canWrite, canReadStock, canWriteProducts, canReadSuppliers, onChanged }: { products: Product[]; canWrite: boolean; canReadStock: boolean; canWriteProducts: boolean; canReadSuppliers: boolean; onChanged: () => void }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [parentId, setParentId] = useState('');
  const [sku, setSku] = useState('');
  const [editSku, setEditSku] = useState(false);
  const [name, setName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [attributeRows, setAttributeRows] = useState<VariantAttributeRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const variants = useQuery({ queryKey: ['product-variants'], queryFn: () => apiRequest<Variant[]>('/inventory-capabilities/variants') });
  const parents = products.filter((p) => !p.parent_product_id);
  const parent = parents.find((p) => p.id === parentId);
  const suggestedSku = suggestVariantSku(parent?.sku || '', name, [
    ...products.map((product) => product.sku),
    ...(variants.data ?? []).map((variant) => variant.sku),
  ]);
  const effectiveSku = editSku ? sku.trim() : suggestedSku;
  const attributeIssue = variantAttributeIssue(attributeRows);
  const create = useMutation({
    mutationFn: () => apiRequest(`/inventory-capabilities/products/${parentId}/variants`, { method: 'POST', body: JSON.stringify({ sku: effectiveSku, name, barcode: barcode || null, attributes: structuredVariantAttributes(attributeRows) }) }),
    onSuccess: () => {
      setSku(''); setEditSku(false); setName(''); setBarcode(''); setAttributeRows([]); setError(null);
      void qc.invalidateQueries({ queryKey: ['product-variants'] });
      void qc.invalidateQueries({ queryKey: ['inventory-capabilities-overview'] });
      onChanged();
    },
    onError: (e) => setError(messageFrom(e, ui('Unable to create variant.'), ui)),
  });
  const changeParent = (id: string) => { setParentId(id); setEditSku(false); setSku(''); setError(null); };
  const addAttribute = () => setAttributeRows((rows) => [
    ...rows, { id: Math.max(0, ...rows.map((row) => row.id)) + 1, key: '', value: '' },
  ]);
  const updateAttribute = (id: number, field: 'key' | 'value', value: string) => {
    setAttributeRows((rows) => rows.map((row) => row.id === id ? { ...row, [field]: value } : row));
  };
  const removeAttribute = (id: number) => setAttributeRows((rows) => rows.filter((row) => row.id !== id));
  return <section className="section" style={panelStyle}>
    <div className="card" data-tenant-form-surface="true">
      <div className="section__title" data-tenant-form-heading="true">{ui('Product variants')}</div>
      <p className="card__subtext">{ui('A variant is created as a real product underneath a parent. That means existing stock, barcodes, shipments and movements can use it immediately.')}</p>
      {canWriteProducts && !canReadSuppliers ? <div className="form-error">{ui('Supplier read access is required to create a variant because supplier settings can be inherited from its parent product.')}</div> : null}
      <form onSubmit={(e) => { e.preventDefault(); if (canWrite && parentId && name.trim() && effectiveSku && !attributeIssue && !create.isPending) create.mutate(); }} className="capability-variant-form">
        {/* The shared formGridStyle aligns cells at the bottom; the SKU preview needs its own row. */}
        <div className="capability-variant-fields">
          <ProductSelect products={parents} value={parentId} onChange={changeParent} label={ui('Parent product')} nameFirst />
          <label>{ui('Variant name')}<input value={name} onChange={(e) => setName(e.target.value)} placeholder={ui('T-shirt / Red / M')} /></label>
          <label>{ui('Barcode')}<input value={barcode} onChange={(e) => setBarcode(e.target.value)} /></label>
        </div>
        <div className="capability-variant-sku">
          <span className="capability-variant-sku-label" style={{ fontWeight: 700 }}>{ui('Variant SKU')}</span>
          {editSku
            ? <label>{ui('Custom variant SKU')}<input value={sku} onChange={(e) => setSku(e.target.value)} autoComplete="off" /></label>
            : <output className="capability-variant-sku-value" aria-live="polite" style={{ overflowWrap: 'anywhere', fontWeight: 700 }}>{suggestedSku || ui('Enter a variant name to generate a SKU.')}</output>}
          <button type="button" className="button button--secondary" disabled={!canWrite || create.isPending} onClick={() => { if (editSku) { setEditSku(false); setSku(''); } else { setSku(suggestedSku); setEditSku(true); } }} data-tenant-record-action={editSku ? undefined : "edit"}>
            {editSku ? ui('Use suggested SKU') : ui('Edit SKU')}
          </button>
          <small className="muted capability-variant-sku-help">{ui('The SKU is suggested from the parent and variant name. You can edit it if needed; duplicates are checked when saving.')}</small>
        </div>
        <div className="capability-variant-attributes">
          <div>
            <strong>{ui('Variant attributes (optional)')}</strong>
            <p className="card__subtext">{ui('Add details such as Color = Red or Size = Large. You can leave attributes empty.')}</p>
          </div>
          {attributeRows.map((row, index) => <div key={row.id} className="capability-variant-attribute-row">
            <label>{ui('Attribute name')}<input value={row.key} onChange={(e) => updateAttribute(row.id, 'key', e.target.value)} placeholder={ui('Color')} disabled={!canWrite || create.isPending} /></label>
            <label>{ui('Attribute value')}<input value={row.value} onChange={(e) => updateAttribute(row.id, 'value', e.target.value)} placeholder={ui('Red')} disabled={!canWrite || create.isPending} /></label>
            <button type="button" className="button button--secondary" disabled={!canWrite || create.isPending} aria-label={`${ui('Remove attribute')} ${index + 1}`} data-tenant-workflow-action="remove" onClick={() => removeAttribute(row.id)}>{ui('Remove attribute')}</button>
          </div>)}
          {attributeIssue ? <div className="form-error" role="alert">{ui(attributeIssue)}</div> : null}
        </div>
        <div className="capability-action-row capability-variant-actions">
          <button type="button" className="button button--secondary" disabled={!canWrite || create.isPending} data-tenant-form-action="create" onClick={addAttribute}>{ui('Add attribute')}</button>
          <button className="button" disabled={!canWrite || !parentId || !effectiveSku || !name.trim() || Boolean(attributeIssue) || create.isPending} data-tenant-form-action="create">{create.isPending ? ui('Creating…') : ui('Create variant')}</button>
        </div>
      </form>
      {error ? <div className="form-error">{error}</div> : null}
    </div>
    <div className="card" style={tableWrapStyle}>
      {variants.isLoading ? <div className="muted">{ui('Loading product variants…')}</div> : null}
      {variants.isError ? <div className="form-error">{messageFrom(variants.error, ui('Unable to load product variants.'), ui)}</div> : null}
      <table><thead><tr><th>{ui('Parent')}</th><th>{ui('SKU')}</th><th>{ui('Variant')}</th><th>{ui('Attributes')}</th><th>{ui('Stock')}</th></tr></thead><tbody>
        {!variants.isLoading && !variants.isError && !(variants.data || []).length ? <EmptyTableRow colSpan={5} message={ui('No product variants have been created yet.')} /> : null}
        {(variants.data || []).map((v) => <tr key={v.id}><td>{v.parent_product_name}</td><td>{v.sku}</td><td>{v.name}</td><td>{Object.entries(v.variant_attributes || {}).map(([k,val]) => `${k}: ${String(val)}`).join(', ') || '-'}</td><td>{canReadStock && v.current_stock_quantity !== null && v.current_stock_quantity !== undefined ? formatLocalizedNumber(Number(v.current_stock_quantity), locale) : ui('Unavailable')}</td></tr>)}
      </tbody></table>
    </div>
  </section>;
}

const HIERARCHY_TYPE_RANK: Record<string, number> = { warehouse: 0, zone: 1, aisle: 2, rack: 3, shelf: 4, bin: 5 };

function isEligibleHierarchyParent(candidate: Location, childType: string): boolean {
  const parentType = candidate.location_type || 'storage';
  if (childType === 'warehouse') return false;
  if (parentType === 'bin' || parentType === 'storage') return false;
  if (childType === 'storage') return true;
  const childRank = HIERARCHY_TYPE_RANK[childType];
  const parentRank = HIERARCHY_TYPE_RANK[parentType];
  return Number.isInteger(childRank) && Number.isInteger(parentRank) && childRank > parentRank;
}

function HierarchyPanel({ canWrite, canReadStock }: { canWrite: boolean; canReadStock: boolean }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [locationId, setLocationId] = useState('');
  const [parentId, setParentId] = useState('');
  const [type, setType] = useState('storage');
  const [code, setCode] = useState('');
  const [pickable, setPickable] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hierarchy = useQuery({ queryKey: ['location-hierarchy'], queryFn: () => apiRequest<Location[]>('/inventory-capabilities/location-hierarchy') });
  const locations = useMemo(() => hierarchy.data || [], [hierarchy.data]);
  const selected = locations.find((l) => l.id === locationId);
  const hierarchyReady = !hierarchy.isLoading && !hierarchy.isError;
  const eligibleParents = useMemo(
    () => locations.filter((location) => location.id !== locationId && isEligibleHierarchyParent(location, type)),
    [locations, locationId, type]
  );
  const selectedParent = parentId ? locations.find((location) => location.id === parentId) : undefined;
  const selectedParentIsEligible = !parentId || eligibleParents.some((location) => location.id === parentId);
  const save = useMutation({ mutationFn: () => apiRequest(`/inventory-capabilities/location-hierarchy/${locationId}`, { method: 'PATCH', headers: selected?.version === undefined ? undefined : { 'If-Match-Version': String(selected.version) }, body: JSON.stringify({ parent_location_id: parentId || null, location_type: type, location_code: code || null, is_pickable: pickable }) }), onSuccess: () => { setError(null); void qc.invalidateQueries({ queryKey: ['location-hierarchy'] }); void qc.invalidateQueries({ queryKey: ['inventory-capabilities-locations'] }); void qc.invalidateQueries({ queryKey: ['storage-locations'] }); void qc.invalidateQueries({ queryKey: ['enterprise-storage-locations'] }); void qc.invalidateQueries({ queryKey: ['stock-transfer-options'] }); void qc.invalidateQueries({ queryKey: ['enterprise-stock-transfer-options'] }); }, onError: (e) => setError(getStorageLocationMutationErrorMessage(e, ui("Unable to save hierarchy."), ui)) });
  useEffect(() => { if (selected) { setParentId(selected.parent_location_id || ''); setType(selected.location_type || 'storage'); setCode(selected.location_code || ''); setPickable(selected.is_pickable !== false); } }, [selected]);
  useEffect(() => { if (hierarchy.isError) { setLocationId(''); setParentId(''); } }, [hierarchy.isError]);
  return <section className="section" style={panelStyle}><div className="section__title">{ui("Location hierarchy")}</div>
    <div className="card"><p className="card__subtext capability-help">{ui("Organize existing storage locations into warehouse, zone, aisle, rack, shelf, bin, or storage levels. Changing this structure does not move stock; it changes only how locations are organized and whether they are pickable.")}</p>
      {hierarchy.isLoading ? <div className="app-empty-state">{ui("Loading location hierarchy...")}</div> : null}
      {hierarchy.isError ? <div className="app-error-state">{ui("Location hierarchy is unavailable because the location structure could not be loaded.")}</div> : null}
      <div style={formGridStyle} data-tenant-form-region="embedded"><label>{ui("Location")}<select value={locationId} onChange={(e) => setLocationId(e.target.value)} disabled={!hierarchyReady}><option value="">{ui("Select…")}</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>{ui("Parent")}<select aria-describedby="hierarchy-parent-guidance" value={parentId} onChange={(e) => setParentId(e.target.value)} disabled={!hierarchyReady || !locationId}><option value="">{ui("Top level")}</option>{eligibleParents.map((l) => <option key={l.id} value={l.id}>{l.name} — {displayCanonicalLabel(l.location_type || 'storage', ui)}</option>)}{parentId && !selectedParentIsEligible && selectedParent ? <option value={selectedParent.id} disabled>{selectedParent.name} — {ui("Current parent is not eligible for this type")}</option> : null}</select></label><label>{ui("Type")}<select value={type} onChange={(e) => setType(e.target.value)} disabled={!hierarchyReady || !locationId}><option value="warehouse">{ui("Warehouse")}</option><option value="zone">{ui("Zone")}</option><option value="aisle">{ui("Aisle")}</option><option value="rack">{ui("Rack")}</option><option value="shelf">{ui("Shelf")}</option><option value="bin">{ui("Bin")}</option><option value="storage">{ui("Storage")}</option></select></label><label>{ui("Code")}<input value={code} onChange={(e) => setCode(e.target.value)} placeholder="WH1-A03-R02-B04" disabled={!hierarchyReady || !locationId} /></label><label><input type="checkbox" checked={pickable} onChange={(e) => setPickable(e.target.checked)} disabled={!hierarchyReady || !locationId} /> {ui("Pickable location")}</label><button className="button" type="button" disabled={!canWrite || !locationId || !selected || !hierarchyReady || !selectedParentIsEligible || save.isPending} onClick={() => save.mutate()} data-tenant-form-action="save">{save.isPending ? ui("Saving…") : ui("Save hierarchy")}</button></div><p id="hierarchy-parent-guidance" className="muted capability-hierarchy-parent-guidance">{type === 'warehouse' ? ui("Warehouses must stay at the top level.") : ui("Only locations that can contain the selected type are shown. Bins and legacy storage locations cannot be parents.")}</p>{parentId && !selectedParentIsEligible ? <div className="form-error">{ui("The current parent cannot contain the selected location type. Choose an eligible parent or Top level before saving.")}</div> : null}{error ? <div className="form-error">{error}</div> : null}</div>
    <div className="card" style={tableWrapStyle}><table><thead><tr><th>{ui("Path")}</th><th>{ui("Type")}</th><th>{ui("Code")}</th>{canReadStock ? <th>{ui("Stock positions")}</th> : null}<th>{ui("Pickable")}</th></tr></thead><tbody>{hierarchyReady && locations.length === 0 ? <EmptyTableRow colSpan={canReadStock ? 5 : 4} message={ui("No storage locations are available to organize.")} /> : null}{locations.map((l) => <tr key={l.id}><td style={{ paddingLeft: 14 + Number(l.depth || 0) * 14 }}>{l.path || l.name}</td><td>{displayCanonicalLabel(l.location_type, ui)}</td><td>{l.location_code || '—'}</td>{canReadStock ? <td>{l.stock_position_count === null || l.stock_position_count === undefined ? ui('Unavailable') : formatLocalizedNumber(Number(l.stock_position_count), locale)}</td> : null}<td>{l.is_pickable ? ui("Yes") : ui("No")}</td></tr>)}</tbody></table></div>
  </section>;
}

function BomPanel({ products, locations, canWrite, canExecute }: { products: Product[]; locations: Location[]; canWrite: boolean; canExecute: boolean }) {
  const { locale, ui } = useAppTranslation();
  const qc = useQueryClient();
  const [outputProductId, setOutputProductId] = useState('');
  const [name, setName] = useState(() => ui('Default BOM'));
  const [outputQty, setOutputQty] = useState('1');
  const [components, setComponents] = useState<Array<{ product_id: string; quantity: string; waste_percent: string }>>([{ product_id: '', quantity: '1', waste_percent: '0' }]);
  const [executeBomId, setExecuteBomId] = useState('');
  const [executeLocationId, setExecuteLocationId] = useState('');
  const [executeQty, setExecuteQty] = useState('1');
  const [direction, setDirection] = useState('assemble');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const boms = useQuery({ queryKey: ['inventory-boms'], queryFn: () => apiRequest<Bom[]>('/inventory-capabilities/boms') });
  const stockReadiness = useQuery({ queryKey: ['inventory-bom-stock-readiness'], enabled: canExecute, queryFn: () => apiRequest<BomStockRow[]>('/stock') });
  const bomsReady = !boms.isLoading && !boms.isError;
  const selectedExecutionBom = (boms.data || []).find((row) => row.id === executeBomId) || null;
  const requestedExecutionQty = asNumber(executeQty);
  const readinessByLocation = useMemo(() => {
    const result = new Map<string, BomLocationReadiness>();
    if (!selectedExecutionBom || requestedExecutionQty <= 0 || !stockReadiness.isSuccess || stockReadiness.isFetching) return result;
    const ratio = requestedExecutionQty / Number(selectedExecutionBom.output_quantity || 1);
    const stockRows = stockReadiness.data || [];
    const freeQuantityFor = (productId: string, locationId: string) => {
      const row = stockRows.find((item) => item.product_id === productId && item.storage_location_id === locationId);
      if (!row) return 0;
      if (row.projected_free_quantity !== null && row.projected_free_quantity !== undefined) return Number(row.projected_free_quantity);
      return Number(row.quantity || 0) - Number(row.reserved_quantity || 0);
    };
    for (const location of locations) {
      const lines: string[] = [];
      if (direction === 'assemble') {
        for (const component of selectedExecutionBom.components) {
          const productId = component.component_product_id || component.product_id || '';
          if (!productId) continue;
          const required = Number(component.quantity || 0) * ratio * (1 + Number(component.waste_percent || 0) / 100);
          const available = freeQuantityFor(productId, location.id);
          if (available + 0.0000001 < required) {
            const product = products.find((row) => row.id === productId);
            const name = component.component_name || product?.name || component.component_sku || productId;
            lines.push(`${name}: ${formatLocalizedNumber(available, locale)} ${ui('available')} / ${formatLocalizedNumber(required, locale)} ${ui('Required')}`);
          }
        }
      } else {
        const available = freeQuantityFor(selectedExecutionBom.product_id, location.id);
        if (available + 0.0000001 < requestedExecutionQty) {
          lines.push(`${selectedExecutionBom.product_name}: ${formatLocalizedNumber(available, locale)} ${ui('available')} / ${formatLocalizedNumber(requestedExecutionQty, locale)} ${ui('Required')}`);
        }
      }
      result.set(location.id, { blocked: lines.length > 0, lines });
    }
    return result;
  }, [direction, locations, locale, products, requestedExecutionQty, selectedExecutionBom, stockReadiness.data, stockReadiness.isSuccess, ui]);
  const selectedLocationReadiness = executeLocationId ? readinessByLocation.get(executeLocationId) || null : null;
  const selectedComponents = components.filter((component) => component.product_id);
  const componentIds = selectedComponents.map((component) => component.product_id);
  const componentsValid = selectedComponents.length > 0
    && componentIds.length === new Set(componentIds).size
    && selectedComponents.every((component) => asNumber(component.quantity) > 0 && asNumber(component.waste_percent || '0') >= 0 && asNumber(component.waste_percent || '0') <= 100);
  const create = useMutation({ mutationFn: () => apiRequest('/inventory-capabilities/boms', { method: 'POST', skipMutationFeedback: true, body: JSON.stringify({ product_id: outputProductId, name, output_quantity: Number(outputQty), components: selectedComponents.map((c) => ({ product_id: c.product_id, quantity: Number(c.quantity), waste_percent: Number(c.waste_percent || 0) })) }) }), onSuccess: () => { setMessage(ui("BOM created successfully.")); setError(null); void qc.invalidateQueries({ queryKey: ['inventory-boms'] }); }, onError: (e) => { setMessage(null); setError(messageFrom(e, ui("Unable to create BOM."), ui)); } });
  // Capture the confirmed operation once: changing the form during the POST must
  // not change the executed direction or the settlement feedback.
  type BomExecutionRequest = { bomId: string; direction: 'assemble' | 'disassemble'; locationId: string; quantity: number };
  const execute = useMutation({
    mutationFn: (request: BomExecutionRequest) => apiRequest(`/inventory-capabilities/boms/${request.bomId}/execute`, {
      method: 'POST', skipMutationFeedback: true, body: JSON.stringify({ direction: request.direction, storage_location_id: request.locationId, output_quantity: request.quantity, reservation_shortfall_acknowledged: false })
    }),
    onSuccess: (_result, request) => {
      setMessage(`${request.direction === 'assemble' ? ui('Assembly') : ui('Disassembly')} ${ui('completed and stock movements recorded.')}`);
      setError(null);
      // Assembly consumes components and produces output; disassembly reverses
      // both. Product-reference refresh alone cannot refresh the /stock snapshot.
      void qc.invalidateQueries({ queryKey: ['inventory-bom-stock-readiness'] });
      void qc.invalidateQueries({ queryKey: ['inventory-capabilities-products'] });
    },
    onError: (e) => { setMessage(null); setError(messageFrom(e, ui("Unable to execute BOM."), ui)); }
  });
  const requestExecution = () => {
    const bom = selectedExecutionBom;
    const location = locations.find((row) => row.id === executeLocationId);
    const action = direction === 'assemble' ? ui("Assemble") : ui("Disassemble");
    if (!bom || !location || stockReadiness.isFetching || selectedLocationReadiness?.blocked) return;
    const request: BomExecutionRequest = { bomId: bom.id, direction: direction === 'disassemble' ? 'disassemble' : 'assemble', locationId: location.id, quantity: Number(executeQty) };
    if (window.confirm(`${action} ${formatLocalizedNumber(request.quantity, locale)} ${bom.product_name} ${ui('at')} ${location.name}? ${ui('This will post audited stock movements immediately.')}`)) execute.mutate(request);
  };
  return <section className="section" style={panelStyle}><div className="section__title">{ui("BOM, kits, assembly and disassembly")}</div>
    <div className="card" data-tenant-form-surface="true"><h3 data-tenant-form-heading="true">{ui("Create BOM")}</h3><p className="card__subtext capability-help">{ui("Define which component quantities make one finished product or kit. Components must be unique and quantities must be greater than zero.")}</p><div style={formGridStyle}><ProductSelect products={products} value={outputProductId} onChange={setOutputProductId} label={ui("Finished product / kit")} /><label>{ui("BOM name")}<input value={name} onChange={(e) => setName(e.target.value)} /></label><label>{ui("Output quantity")}<input type="number" min="0.000001" step="any" value={outputQty} onChange={(e) => setOutputQty(e.target.value)} /></label></div><h4>{ui("Components")}</h4>{components.map((component, index) => <div key={index} className="capability-component-row" style={{ ...formGridStyle, marginBottom: 8 }}><ProductSelect products={products.filter((p) => p.id !== outputProductId)} value={component.product_id} onChange={(id) => setComponents((rows) => rows.map((r,i) => i === index ? { ...r, product_id: id } : r))} label={`${ui('Component')} ${formatLocalizedNumber(index + 1, locale)}`} /><label>{ui("Quantity")}<input type="number" step="any" min="0.000001" value={component.quantity} onChange={(e) => setComponents((rows) => rows.map((r,i) => i === index ? { ...r, quantity: e.target.value } : r))} /></label><label>{ui("Waste %")}<input type="number" step="any" min="0" max="100" value={component.waste_percent} onChange={(e) => setComponents((rows) => rows.map((r,i) => i === index ? { ...r, waste_percent: e.target.value } : r))} /></label>{components.length > 1 ? <button className="button button--secondary" type="button" data-tenant-workflow-action="remove" onClick={() => setComponents((rows) => rows.filter((_,i) => i !== index))}>{ui("Remove")}</button> : null}</div>)}<div className="capability-action-row"><button className="button button--secondary" type="button" data-tenant-form-action="create" onClick={() => setComponents((rows) => [...rows, { product_id: '', quantity: '1', waste_percent: '0' }])}>{ui("Add component")}</button><button className="button" type="button" disabled={!canWrite || !outputProductId || !name.trim() || asNumber(outputQty) <= 0 || !componentsValid || create.isPending || execute.isPending} onClick={() => create.mutate()} data-tenant-form-action="create">{create.isPending ? ui("Creating…") : ui("Create BOM")}</button></div>{selectedComponents.length > 0 && !componentsValid ? <div className="capability-note">{ui("Check for duplicate components, zero quantities, or waste percentages outside 0–100%.")}</div> : null}</div>
    <div className="card" data-tenant-form-surface="true"><h3 data-tenant-form-heading="true">{ui("Assemble / disassemble")}</h3><p className="card__subtext capability-help">{ui("This is a stock-changing action. The app validates permissions, available stock, reservations, lot integrity, and serial-tracking rules before posting movements.")}</p><div style={formGridStyle}><label>{ui("BOM")}<select value={executeBomId} disabled={!bomsReady} onChange={(e) => setExecuteBomId(e.target.value)}><option value="">{ui("Select…")}</option>{(boms.data || []).map((b) => <option key={b.id} value={b.id}>{b.product_sku} — {b.name}</option>)}</select></label><label>{ui("Location")}<select value={executeLocationId} onChange={(e) => setExecuteLocationId(e.target.value)}><option value="">{ui("Select…")}</option>{locations.map((l) => { const readiness = readinessByLocation.get(l.id); return <option key={l.id} value={l.id}>{l.name}{readiness ? ` — ${readiness.blocked ? ui('Insufficient stock') : ui('Stock check passed')}` : ''}</option>; })}</select></label><label>{ui("Action")}<select value={direction} onChange={(e) => setDirection(e.target.value)}><option value="assemble">{ui("Assemble")}</option><option value="disassemble">{ui("Disassemble")}</option></select></label><label>{ui("Finished quantity")}<input type="number" min="0.000001" step="any" value={executeQty} onChange={(e) => setExecuteQty(e.target.value)} /></label><button className="button" type="button" disabled={!canExecute || !bomsReady || !executeBomId || !executeLocationId || asNumber(executeQty) <= 0 || stockReadiness.isLoading || stockReadiness.isFetching || Boolean(selectedLocationReadiness?.blocked) || create.isPending || execute.isPending} data-tenant-workflow-action="assemble" onClick={requestExecution}>{execute.isPending ? (direction === 'assemble' ? ui("Assembling…") : ui("Disassembling…")) : direction === 'assemble' ? ui("Assemble stock") : ui("Disassemble stock")}</button></div>{executeBomId && requestedExecutionQty > 0 && stockReadiness.isFetching ? <div className="muted">{ui("Checking current unreserved stock before execution…")}</div> : null}{executeBomId && requestedExecutionQty > 0 && stockReadiness.isError ? <div className="capability-note">{ui("Current stock availability could not be prechecked here. The server will still validate stock before any movement is posted.")}</div> : null}{selectedLocationReadiness?.blocked ? <div className="form-error" role="alert"><strong>{ui("This location cannot currently support the selected operation.")}</strong><ul>{selectedLocationReadiness.lines.map((line) => <li key={line}>{line}</li>)}</ul><div>{ui("Choose another location or correct the stock position before confirming a stock-changing action.")}</div></div> : null}{selectedLocationReadiness && !selectedLocationReadiness.blocked ? <div className="capability-note">{ui("Stock check passed for this location based on current unreserved stock. The server will still enforce lot, serial, reservation and other inventory safeguards when you submit.")}</div> : null}{message ? <div className="form-success">{message}</div> : null}{error ? <div className="form-error">{error}</div> : null}</div>
    <div className="card" style={tableWrapStyle}>{boms.isLoading ? <div className="muted">{ui("Loading active BOMs…")}</div> : null}{boms.isError ? <div className="form-error">{messageFrom(boms.error, ui("Unable to load active BOMs."), ui)}</div> : null}<table><thead><tr><th>{ui("Output")}</th><th>{ui("BOM")}</th><th>{ui("Output qty")}</th><th>{ui("Components")}</th></tr></thead><tbody>{bomsReady && !(boms.data || []).length ? <EmptyTableRow colSpan={4} message={ui("No active BOMs have been created yet.")} /> : null}{(boms.data || []).map((b) => <tr key={b.id}><td>{b.product_sku} — {b.product_name}</td><td>{b.name}</td><td>{formatLocalizedNumber(Number(b.output_quantity), locale)}</td><td>{b.components.map((c) => `${c.component_sku || ''} ${c.component_name || ''} × ${formatLocalizedNumber(Number(c.quantity), locale)}`).join('; ')}</td></tr>)}</tbody></table></div>
  </section>;
}

function MobilePanel({ canOpenScanner }: { canOpenScanner: boolean }) {
  const { ui } = useAppTranslation();
  return <section className="section" style={panelStyle}>
    <div className="section__title">{ui("Offline mobile task execution")}</div>
    <div className="card">
      <div className="card__label">{ui("Operational mobile mode")}</div>
      <h3>{ui("Mobile Execution keeps a local task snapshot and queues supported task actions while offline.")}</h3>
      <p className="card__subtext capability-help">{ui("Operators can start, complete, block, or unblock execution tasks while disconnected. When connectivity returns, queued actions are replayed through the normal task permissions and audit trail. Stock-changing work such as receiving, transfers, counts, and dispatch still requires connectivity so the app does not create conflicting offline inventory ledgers.")}</p>
      <div className="capability-action-row">
        <Link className="button" to="/mobile-execution">{ui("Open Mobile Execution")}</Link>
        {canOpenScanner ? <Link className="button button--secondary" to="/scanner">{ui("Open scanner")}</Link> : null}
      </div>
    </div>
    <div className="card">
      <div className="card__label">{ui("Installable web app foundation")}</div>
      <p className="card__subtext">{ui("On supported phones and tablets, the app can be installed from the browser for quicker access to the mobile workflow.")}</p>
      <span style={badgeStyle}>{ui("Offline queue + server replay")}</span>
    </div>
  </section>;
}
