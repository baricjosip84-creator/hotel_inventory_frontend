import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { selectedRecordId, withSelectedRecordId } from '../lib/recordSelectionParams';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedDateTime, formatLocalizedNumber } from '../i18n/formatters';
import type { AppLocale } from '../i18n/config';
import { ApiError, apiMutationRequest, apiRequest } from '../lib/api';
import { showTenantActionSuccess } from '../lib/actionFeedback';
import { getCurrentTenantUserId } from '../lib/auth';
import { getRoleCapabilities } from '../lib/permissions';
import type { ProductItem } from '../types/inventory';
import ProductUomSelect from '../components/inventory/ProductUomSelect';
import TenantDepartmentField from '../components/inventory/TenantDepartmentField';
import { SidebarAttentionMarker, SidebarAttentionTabDot } from '../components/ui/SidebarAttentionMarker';
import { sidebarAttentionItemStyle } from '../components/ui/SidebarAttentionStyles';
import { useOperationalAttentionItems } from '../lib/sidebarAttentionItems';
import {
  OperationalSectionHeader,
  OperationalWorkspaceHero,
  // OperationalWorkspaceMetaPill, // v3.49.107: tenant title info pills intentionally hidden.
  OperationalWorkspaceStatCard,
  OperationalWorkspaceStats,
  OperationalWorkspaceTab,
  OperationalWorkspaceTabs,
} from '../components/ui/OperationalWorkspace';


type ReservationProductOption = Pick<ProductItem, 'id' | 'name' | 'unit' | 'barcode'> & {
  is_active: boolean;
};

type StorageLocationOption = {
  id: string;
  name: string;
  temperature_zone?: string | null;
  is_active: boolean;
};

type ReservationOptionsResponse = {
  products: ReservationProductOption[];
  storage_locations: StorageLocationOption[];
  departments: string[];
};

type ReservationStatus =
  | 'draft'
  | 'active'
  | 'partially_allocated'
  | 'allocated'
  | 'partially_fulfilled'
  | 'fulfilled'
  | 'released'
  | 'expired'
  | 'cancelled'
  | string;

type InventoryReservation = {
  id: string;
  version: number | string;
  reservation_number: string;
  status: ReservationStatus;
  source_type?: string | null;
  source_id?: string | null;
  requesting_department?: string | null;
  target_department?: string | null;
  priority?: string | null;
  needed_by?: string | null;
  expires_at?: string | null;
  notes?: string | null;
  created_by_user_id?: string | null;
  line_count?: number | string;
  requested_quantity_total?: number | string;
  reserved_quantity_total?: number | string;
  fulfilled_quantity_total?: number | string;
  released_quantity_total?: number | string;
  open_reserved_quantity_total?: number | string;
  items?: ReservationItem[];
};

type ReservationItem = {
  id: string;
  product_id: string;
  product_name?: string | null;
  storage_location_id?: string | null;
  storage_location_name?: string | null;
  requested_quantity?: number | string;
  entered_quantity?: number | string | null;
  uom_code?: string | null;
  reserved_quantity?: number | string;
  fulfilled_quantity?: number | string;
  released_quantity?: number | string;
  open_reserved_quantity?: number | string;
  allocation_status?: string | null;
  allocation_strategy?: string | null;
  allocation_note?: string | null;
};


type ReservationAuditEvent = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  user_id?: string | null;
  metadata?: Record<string, unknown> | null;
  created_at?: string | null;
};

type ReservationSummary = {
  active_reservations: number;
  draft_reservations: number;
  expired_reservations: number;
  expiration_attention_count: number;
  open_reserved_quantity_total: number;
};

type ReservationSourceSummaryRow = {
  source_type: string;
  source_id?: string | null;
  requesting_department?: string | null;
  target_department?: string | null;
  reservation_count: number;
  active_reservation_count: number;
  draft_reservation_count: number;
  expiration_attention_count: number;
  requested_quantity_total: number;
  reserved_quantity_total: number;
  open_reserved_quantity_total: number;
};

type ProjectedFreeStockRow = {
  product_id: string;
  storage_location_id?: string | null;
  on_hand_quantity: number;
  reserved_quantity: number;
  projected_free_quantity: number;
};

type ReservationConflict = {
  reservation_id: string;
  reservation_number: string;
  reservation_item_id: string;
  status: string;
  priority?: string | null;
  source_type?: string | null;
  needed_by?: string | null;
  created_by_user_id?: string | null;
  product_id: string;
  product_name?: string | null;
  storage_location_id?: string | null;
  storage_location_name?: string | null;
  requested_quantity: number;
  reserved_quantity: number;
  remaining_to_allocate: number;
  open_reserved_quantity: number;
  on_hand_quantity: number;
  total_open_reserved_quantity: number;
  projected_free_quantity: number;
  conflict_quantity: number;
  conflict_reason: string;
};

type Filters = {
  status: string;
  sourceType: string;
  sourceId: string;
  requestingDepartment: string;
  targetDepartment: string;
  priority: string;
  productId: string;
  search: string;
};

type ReservationDraftLine = {
  product_id: string;
  storage_location_id: string;
  requested_quantity: string;
  uom_code: string;
  allocation_strategy: string;
  allocation_note: string;
};

type ConflictResolutionAction = 'allocate_remaining' | 'release_open' | 'cancel_reservation';

type ExpireDueReservationsResult = {
  scanned_count: number;
  expired_count: number;
  failed_count: number;
};

type ReservationDraft = {
  source_type: string;
  source_id: string;
  requesting_department: string;
  target_department: string;
  priority: string;
  needed_by: string;
  expires_at: string;
  notes: string;
  items: ReservationDraftLine[];
};

type ReservationWorkspaceSection = 'overview' | 'create' | 'queue' | 'capacity';

const pageStyles: Record<string, React.CSSProperties> = {
  page: { display: 'grid', gap: '1rem' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' },
  card: { padding: '1.25rem', background: '#fff' },
  sectionTitle: { margin: '0 0 0.5rem', fontSize: '1rem', fontWeight: 700, color: '#0f172a' },
  muted: { color: '#64748b', fontSize: '0.875rem' },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' },
  lineTable: { width: '100%', minWidth: '1120px', borderCollapse: 'collapse', fontSize: '0.875rem' },
  th: { textAlign: 'left', padding: '0.6rem', borderBottom: '1px solid #e2e8f0', color: '#475569' },
  td: { padding: '0.6rem', borderBottom: '1px solid #eef2f7', verticalAlign: 'top' },
  formGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.75rem' },
  label: { display: 'grid', gap: '0.25rem', fontSize: '0.8rem', color: '#475569', fontWeight: 600 },
  input: { width: '100%', minWidth: 0, boxSizing: 'border-box', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.6rem 0.7rem', font: 'inherit', background: '#fff', color: '#111827' },
  buttonRow: { display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' },
  pageSizeControl: { display: 'flex', gap: '0.45rem', alignItems: 'center', fontSize: '0.8rem', color: '#475569', fontWeight: 600 },
  pageSizeSelect: { width: 'auto', minWidth: '4rem' },
  button: { border: '1px solid #2563eb', borderRadius: '8px', padding: '0.6rem 0.85rem', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 700 },
  secondaryButton: { border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.6rem 0.85rem', background: '#fff', color: '#0f172a', cursor: 'pointer', fontWeight: 700 },
  dangerButton: { border: '1px solid #ef4444', borderRadius: '8px', padding: '0.6rem 0.85rem', background: '#ef4444', color: '#fff', cursor: 'pointer', fontWeight: 700 },
  pill: { display: 'inline-flex', borderRadius: '999px', padding: '0.25rem 0.6rem', background: '#eff6ff', color: '#1d4ed8', fontSize: '0.75rem', fontWeight: 700 },
  error: { border: '1px solid #fecaca', borderRadius: '12px', padding: '0.75rem', color: '#991b1b', background: '#fef2f2' },
  success: { border: '1px solid #bbf7d0', borderRadius: '12px', padding: '0.75rem', color: '#166534', background: '#f0fdf4' },
  pagination: { display: 'flex', gap: '0.5rem', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: '0.75rem' }
};

const defaultFilters: Filters = { status: '', sourceType: '', sourceId: '', requestingDepartment: '', targetDepartment: '', priority: '', productId: '', search: '' };

const emptyLine = (): ReservationDraftLine => ({
  product_id: '',
  storage_location_id: '',
  requested_quantity: '',
  uom_code: '',
  allocation_strategy: 'any_location',
  allocation_note: ''
});

const defaultDraft = (): ReservationDraft => ({
  source_type: 'manual',
  source_id: '',
  requesting_department: '',
  target_department: '',
  priority: 'normal',
  needed_by: '',
  expires_at: '',
  notes: '',
  items: [emptyLine()]
});

function toNumber(value: number | string | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatReservationNumber(value: number | string | null | undefined, locale: AppLocale): string {
  return formatLocalizedNumber(toNumber(value), locale, { maximumFractionDigits: 2 });
}

function getOpenReservedQuantity(item: ReservationItem): number {
  if (item.open_reserved_quantity !== undefined && item.open_reserved_quantity !== null) {
    return Math.max(toNumber(item.open_reserved_quantity), 0);
  }
  return Math.max(
    toNumber(item.reserved_quantity) - toNumber(item.fulfilled_quantity) - toNumber(item.released_quantity),
    0
  );
}

function formatReservationDate(value: string | null | undefined, locale: AppLocale): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return formatLocalizedDateTime(parsed, locale);
}


function formatAuditMetadata(metadata: Record<string, unknown> | null | undefined, ui: (englishText: string) => string): string {
  if (!metadata || !Object.keys(metadata).length) return '—';
  try {
    return JSON.stringify(metadata, null, 2);
  } catch {
    return ui('Metadata unavailable');
  }
}

function getReservationSourceIdForPayload(draft: ReservationDraft): string | undefined {
  if (draft.source_type === 'manual') return undefined;
  const value = draft.source_id.trim();
  return value || undefined;
}

const PROTECTED_LINKED_RESERVATION_SOURCE_TYPES = new Set(['requisition', 'procurement_inbound', 'system', 'outbound']);

function isProtectedLinkedReservationSource(sourceType?: string | null): boolean {
  return PROTECTED_LINKED_RESERVATION_SOURCE_TYPES.has(String(sourceType || '').toLowerCase());
}


function getReservationActionState(reservation: InventoryReservation) {
  const status = String(reservation.status || '').toLowerCase();
  const managedFromOutbound = String(reservation.source_type || '').toLowerCase() === 'outbound';
  const fulfillFromRequisition = String(reservation.source_type || '').toLowerCase() === 'requisition';
  const procurementInboundTracking = String(reservation.source_type || '').toLowerCase() === 'procurement_inbound';
  const requestedQuantity = toNumber(reservation.requested_quantity_total);
  const reservedQuantity = toNumber(reservation.reserved_quantity_total);
  const openReservedQuantity = toNumber(reservation.open_reserved_quantity_total);
  const remainingRequestedQuantity = Math.max(requestedQuantity - reservedQuantity, 0);

  const isDraft = status === 'draft';
  const isActive = status === 'active';
  const isPartiallyAllocated = status === 'partially_allocated';
  const isAllocated = status === 'allocated';
  const isPartiallyFulfilled = status === 'partially_fulfilled';
  const isClosed = ['fulfilled', 'released', 'expired', 'cancelled'].includes(status);

  return {
    managedFromOutbound,
    fulfillFromRequisition,
    procurementInboundTracking,
    canActivate: !managedFromOutbound && isDraft,
    canAllocate: !managedFromOutbound && !procurementInboundTracking && !isClosed && (isActive || isPartiallyAllocated) && remainingRequestedQuantity > 0,
    canFulfill: !managedFromOutbound && !fulfillFromRequisition && !procurementInboundTracking && (isAllocated || isPartiallyFulfilled) && openReservedQuantity > 0,
    canRelease: !managedFromOutbound && !isClosed && !isDraft && (openReservedQuantity > 0 || remainingRequestedQuantity > 0),
    canExpire: !managedFromOutbound && !isClosed && !isDraft && (!reservation.expires_at || new Date(String(reservation.expires_at)).getTime() <= Date.now()),
    canCancel: !managedFromOutbound && (isDraft || isActive || isPartiallyAllocated || isAllocated || isPartiallyFulfilled)
  };
}

function getErrorMessage(error: unknown, ui: (englishText: string) => string): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return ui('Unknown request failure.');
}

function buildReservationFilterParams(filters: Filters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.sourceType) params.set('source_type', filters.sourceType);
  if (filters.sourceId.trim()) params.set('source_id', filters.sourceId.trim());
  if (filters.requestingDepartment.trim()) params.set('requesting_department', filters.requestingDepartment.trim());
  if (filters.targetDepartment.trim()) params.set('target_department', filters.targetDepartment.trim());
  if (filters.priority) params.set('priority', filters.priority);
  if (filters.productId) params.set('product_id', filters.productId);
  if (filters.search.trim()) params.set('search', filters.search.trim());
  return params;
}

function buildReservationQuery(filters: Filters, limit = '100', offset = '0'): string {
  const params = buildReservationFilterParams(filters);
  params.set('limit', limit);
  params.set('offset', offset);
  return `/inventory-reservations?${params.toString()}`;
}

async function fetchReservationOptions(): Promise<ReservationOptionsResponse> {
  return apiRequest<ReservationOptionsResponse>('/inventory-reservations/options');
}

function getSelectedProductLabel(product: ReservationProductOption | undefined, ui: (englishText: string) => string): string {
  if (!product) return '';
  const unit = product.unit ? ` (${product.unit})` : '';
  const barcode = product.barcode ? ` · ${product.barcode}` : '';
  const retired = product.is_active ? '' : ` · ${ui('Retired')}`;
  return `${product.name}${unit}${barcode}${retired}`;
}

function getSelectedLocationLabel(location: StorageLocationOption | undefined, ui: (englishText: string) => string): string {
  if (!location) return '';
  const zone = location.temperature_zone ? ` · ${location.temperature_zone}` : '';
  const retired = location.is_active ? '' : ` · ${ui('Retired')}`;
  return `${location.name}${zone}${retired}`;
}

async function fetchReservations(filters: Filters, limit: number, offset: number): Promise<InventoryReservation[]> {
  return apiRequest<InventoryReservation[]>(buildReservationQuery(filters, String(limit), String(offset)));
}

function buildReservationExportPath(filters: Filters): string {
  const query = buildReservationFilterParams(filters).toString();
  return `/inventory-reservations/export.csv${query ? `?${query}` : ''}`;
}

async function downloadReservationCsv(filters: Filters): Promise<void> {
  const csv = await apiRequest<string>(buildReservationExportPath(filters), {
    headers: { Accept: 'text/csv' }
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `inventory-reservations-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

async function fetchReservationSummary(): Promise<ReservationSummary> {
  return apiRequest<ReservationSummary>('/inventory-reservations/summary');
}

async function fetchReservationSourceSummary(filters: Filters): Promise<ReservationSourceSummaryRow[]> {
  const params = new URLSearchParams();
  if (filters.sourceType) params.set('source_type', filters.sourceType);
  if (filters.sourceId.trim()) params.set('source_id', filters.sourceId.trim());
  if (filters.requestingDepartment.trim()) params.set('requesting_department', filters.requestingDepartment.trim());
  if (filters.targetDepartment.trim()) params.set('target_department', filters.targetDepartment.trim());
  const query = params.toString();
  return apiRequest<ReservationSourceSummaryRow[]>(`/inventory-reservations/source-summary${query ? `?${query}` : ''}`);
}

async function fetchProjectedFreeStock(productId: string): Promise<ProjectedFreeStockRow[]> {
  const params = new URLSearchParams({ limit: '500' });
  if (productId) params.set('product_id', productId);
  return apiRequest<ProjectedFreeStockRow[]>(`/inventory-reservations/projected-free-stock?${params.toString()}`);
}

async function fetchReservationConflicts(): Promise<ReservationConflict[]> {
  return apiRequest<ReservationConflict[]>('/inventory-reservations/conflicts?limit=50');
}

async function fetchReservationDetail(id: string): Promise<InventoryReservation> {
  return apiRequest<InventoryReservation>(`/inventory-reservations/${id}`);
}

async function fetchReservationAuditTrail(id: string): Promise<ReservationAuditEvent[]> {
  return apiRequest<ReservationAuditEvent[]>(`/inventory-reservations/${id}/audit?limit=100`);
}


function toDatetimeLocalValue(value?: string | null): string {
  if (!value) return '';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '';
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function buildDraftFromReservation(reservation: InventoryReservation): ReservationDraft {
  const items = (reservation.items || []).map((item) => ({
    product_id: item.product_id || '',
    storage_location_id: item.storage_location_id || '',
    requested_quantity: String(item.entered_quantity ?? item.requested_quantity ?? ''),
    uom_code: item.uom_code || '',
    allocation_strategy: item.allocation_strategy || (item.storage_location_id ? 'specific_location' : 'any_location'),
    allocation_note: item.allocation_note || ''
  }));

  return {
    source_type: reservation.source_type || 'manual',
    source_id: reservation.source_id || '',
    requesting_department: reservation.requesting_department || '',
    target_department: reservation.target_department || '',
    priority: reservation.priority || 'normal',
    needed_by: toDatetimeLocalValue(reservation.needed_by),
    expires_at: toDatetimeLocalValue(reservation.expires_at),
    notes: reservation.notes || '',
    items: items.length ? items : [emptyLine()]
  };
}

function getValidReservationLines(draft: ReservationDraft): ReservationDraftLine[] {
  return draft.items.filter((item) => item.product_id.trim() && item.requested_quantity.trim());
}

function buildCreatePayload(draft: ReservationDraft) {
  return {
    source_type: draft.source_type,
    source_id: getReservationSourceIdForPayload(draft),
    requesting_department: draft.requesting_department.trim() || undefined,
    target_department: draft.target_department.trim() || undefined,
    priority: draft.priority,
    needed_by: draft.needed_by || undefined,
    expires_at: draft.expires_at || undefined,
    notes: draft.notes.trim() || undefined,
    items: getValidReservationLines(draft)
      .map((item) => ({
        product_id: item.product_id.trim(),
        storage_location_id: item.storage_location_id.trim() || undefined,
        requested_quantity: Number(item.requested_quantity),
        uom_code: item.uom_code || undefined,
        allocation_strategy: item.allocation_strategy,
        allocation_note: item.allocation_note.trim() || undefined
      }))
  };
}

function formatReservationCode(value: string | null | undefined, ui: (englishText: string) => string): string {
  if (!value) return '—';
  const english = value
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
  return ui(english);
}

function isPositiveQuantity(value: string): boolean {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0;
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

function getDraftValidationMessage(draftValue: ReservationDraft): string {
  if (draftValue.source_type !== 'manual' && !draftValue.source_id.trim()) {
    return 'Enter the UUID of the linked source, or choose Manual.';
  }
  if (draftValue.source_type !== 'manual' && !isUuid(draftValue.source_id)) {
    return 'Enter a valid linked-source UUID in the form 00000000-0000-0000-0000-000000000000.';
  }

  const validLines = draftValue.items.filter((item) => item.product_id.trim() || item.requested_quantity.trim());
  if (!validLines.length) return 'Add at least one product and quantity.';

  const seen = new Set<string>();
  for (const item of validLines) {
    if (!item.product_id.trim()) return 'Select a product for every entered line.';
    if (!isPositiveQuantity(item.requested_quantity)) return 'Every entered line needs a quantity greater than zero.';
    if (item.allocation_strategy === 'specific_location' && !item.storage_location_id) {
      return 'Choose a storage location for each Specific location line.';
    }
    const normalizedLocation = item.allocation_strategy === 'specific_location' ? item.storage_location_id : 'any';
    const key = `${item.product_id}:${normalizedLocation}:${item.allocation_strategy}`;
    if (seen.has(key)) return 'The same product, location, and strategy can only appear once.';
    seen.add(key);
  }

  return '';
}

export default function InventoryReservationsPage() {
  const queryClient = useQueryClient();
  const { locale, ui } = useAppTranslation();
  const formatNumber = (value: number | string | null | undefined): string => formatReservationNumber(value, locale);
  const formatDate = (value: string | null | undefined): string => formatReservationDate(value, locale);
  const formatCode = (value: string | null | undefined): string => formatReservationCode(value, ui);
  const [searchParams, setSearchParams] = useSearchParams();
  const permissions = getRoleCapabilities();
  const currentUserId = getCurrentTenantUserId();
  const reservationAttentionItemsQuery = useOperationalAttentionItems('reservations', permissions.canExpireInventoryReservations || permissions.canAllocateInventoryReservations || permissions.canReleaseInventoryReservations || permissions.canCancelAnyInventoryReservations || permissions.canCancelOwnInventoryReservations);
  const reservationAttentionIds = reservationAttentionItemsQuery.attentionIds;
  const reservationConflictAttentionIds = useMemo(() => new Set(reservationAttentionItemsQuery.data?.conflict_reservation_ids || []), [reservationAttentionItemsQuery.data?.conflict_reservation_ids]);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const selectedReservationId = selectedRecordId(searchParams, 'reservationId', 'reservation_id');
  const [draft, setDraft] = useState<ReservationDraft>(defaultDraft);
  const [editDraft, setEditDraft] = useState<ReservationDraft | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [fulfillmentQuantities, setFulfillmentQuantities] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [localError, setLocalError] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [pageSize, setPageSize] = useState(25);
  const [offset, setOffset] = useState(0);
  const [activeWorkspaceSection, setActiveWorkspaceSection] = useState<ReservationWorkspaceSection>('overview');
  const reservationDetailRef = useRef<HTMLElement | null>(null);
  const lastFocusedReservationIdRef = useRef('');

  useEffect(() => {
    setFulfillmentQuantities({});
    setEditDraft(null);
    setActionNote('');
    setLocalError('');
  }, [selectedReservationId]);

  const draftValidationMessage = ui(getDraftValidationMessage(draft));
  const editDraftValidationMessage = editDraft ? ui(getDraftValidationMessage(editDraft)) : '';

  const handleSelectReservation = (reservationId: string) => {
    setSearchParams((current) => withSelectedRecordId(current, 'reservationId', 'reservation_id', reservationId));
  };

  const optionsQuery = useQuery({
    queryKey: ['inventory-reservations-options'],
    queryFn: fetchReservationOptions
  });

  const allProducts = useMemo(() => optionsQuery.data?.products || [], [optionsQuery.data?.products]);
  const activeProducts = useMemo(() => allProducts.filter((product) => product.is_active), [allProducts]);
  const allLocations = useMemo(() => optionsQuery.data?.storage_locations || [], [optionsQuery.data?.storage_locations]);
  const activeLocations = useMemo(() => allLocations.filter((location) => location.is_active), [allLocations]);

  const productById = useMemo(() => {
    const map = new Map<string, ReservationProductOption>();
    allProducts.forEach((product) => map.set(product.id, product));
    return map;
  }, [allProducts]);

  const locationById = useMemo(() => {
    const map = new Map<string, StorageLocationOption>();
    allLocations.forEach((location) => map.set(location.id, location));
    return map;
  }, [allLocations]);

  const reservationsQuery = useQuery({
    queryKey: ['inventory-reservations', filters, pageSize, offset],
    queryFn: () => fetchReservations(filters, pageSize + 1, offset)
  });

  const summaryQuery = useQuery({
    queryKey: ['inventory-reservations-summary'],
    queryFn: fetchReservationSummary
  });

  const sourceSummaryQuery = useQuery({
    queryKey: ['inventory-reservations-source-summary', filters.sourceType, filters.sourceId, filters.requestingDepartment, filters.targetDepartment],
    queryFn: () => fetchReservationSourceSummary(filters)
  });

  const projectedFreeStockQuery = useQuery({
    queryKey: ['inventory-reservations-projected-free-stock', filters.productId],
    queryFn: () => fetchProjectedFreeStock(filters.productId)
  });

  const conflictsQuery = useQuery({
    queryKey: ['inventory-reservation-conflicts'],
    queryFn: fetchReservationConflicts
  });

  const detailQuery = useQuery({
    queryKey: ['inventory-reservation-detail', selectedReservationId],
    queryFn: () => fetchReservationDetail(selectedReservationId),
    enabled: Boolean(selectedReservationId)
  });

  const auditTrailQuery = useQuery({
    queryKey: ['inventory-reservation-audit', selectedReservationId],
    queryFn: () => fetchReservationAuditTrail(selectedReservationId),
    enabled: Boolean(selectedReservationId)
  });

  useEffect(() => {
    if (!selectedReservationId || detailQuery.isLoading || detailQuery.data?.id !== selectedReservationId) return;
    if (lastFocusedReservationIdRef.current === selectedReservationId) return;

    // FT192: The previous effect marked this record as focused *before* its RAF.
    // When React Query committed another result and cancelled that RAF, the next
    // effect would skip the reveal forever. Mark it only after a DOM scroll.
    // An immediate jump also avoids a smooth-scroll animation being displaced by
    // summary/queue sections rendering above the selected record.
    let cancelled = false;
    const reveal = () => {
      if (cancelled || lastFocusedReservationIdRef.current === selectedReservationId) return;
      const target = reservationDetailRef.current;
      if (!target) return;
      target.scrollIntoView({ behavior: 'auto', block: 'start' });
      target.focus({ preventScroll: true });
      lastFocusedReservationIdRef.current = selectedReservationId;
    };
    const frame = window.requestAnimationFrame(reveal);
    const fallback = window.setTimeout(reveal, 120);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(fallback);
    };
  }, [detailQuery.data, detailQuery.isLoading, selectedReservationId]);

  const refreshReservationQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['inventory-reservations-options'] });
    void queryClient.invalidateQueries({ queryKey: ['tenant-department-options'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-reservations'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-reservations-summary'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-reservations-source-summary'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-reservations-projected-free-stock'] });
    void queryClient.invalidateQueries({ queryKey: ['inventory-reservation-conflicts'] });
    if (selectedReservationId) {
      void queryClient.invalidateQueries({ queryKey: ['inventory-reservation-detail', selectedReservationId] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-reservation-audit', selectedReservationId] });
    }
  };

  const updateDraftMutation = useMutation({
    mutationFn: async ({ id, version, draft: payloadDraft }: { id: string; version: number | string; draft: ReservationDraft }) => apiMutationRequest<InventoryReservation>(`/inventory-reservations/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'If-Match-Version': String(version) },
      skipMutationFeedback: true, // Page owns the exact draft-update success notification.
      body: JSON.stringify(buildCreatePayload(payloadDraft))
    }),
    onSuccess: (reservation) => {
      setLocalError('');
      setFeedback(`${ui('Updated draft')} ${reservation.reservation_number}.`);
      showTenantActionSuccess(ui('Reservation draft updated successfully.'));
      setEditDraft(null);
      handleSelectReservation(reservation.id);
      refreshReservationQueries();
    }
  });

  const createMutation = useMutation({
    mutationFn: async () => apiMutationRequest<InventoryReservation>('/inventory-reservations', {
      method: 'POST',
      skipMutationFeedback: true, // Creation is announced by the owning page.
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildCreatePayload(draft))
    }),
    onSuccess: (reservation) => {
      setLocalError('');
      setFeedback(`${ui('Created')} ${reservation.reservation_number}.`);
      showTenantActionSuccess(ui('Reservation created successfully.'));
      setDraft(defaultDraft());
      handleSelectReservation(reservation.id);
      refreshReservationQueries();
    }
  });

  const conflictResolutionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: ConflictResolutionAction }) => apiMutationRequest<InventoryReservation>(`/inventory-reservations/${id}/resolve-conflict`, {
      method: 'POST',
      skipMutationFeedback: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        allow_partial: true,
        release_unallocated: true,
        resolution_note: actionNote || 'Resolved from allocation conflict queue.'
      })
    }),
    onSuccess: (reservation) => {
      setLocalError('');
      setFeedback(`${ui('Resolved conflict for')} ${reservation.reservation_number}; ${ui('status is now')} ${formatCode(reservation.status)}.`);
      showTenantActionSuccess(ui('Reservation conflict resolved successfully.'));
      setActionNote('');
      refreshReservationQueries();
    }
  });

  const expireDueMutation = useMutation({
    mutationFn: async () => apiMutationRequest<ExpireDueReservationsResult>('/inventory-reservations/expire-due', {
      method: 'POST',
      skipMutationFeedback: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiration_note: actionNote || 'Expired from reservation workspace due-run.', limit: 100 })
    }),
    onSuccess: (result) => {
      setLocalError('');
      setFeedback(`${ui('Expired')} ${formatNumber(result.expired_count)} ${ui('due reservations; scanned')} ${formatNumber(result.scanned_count)}${result.failed_count ? `, ${ui('failed')} ${formatNumber(result.failed_count)}` : ''}.`);
      // The run may scan zero rows or contain partial failures; never label that as a generic item creation.
      showTenantActionSuccess(ui('Reservation expiration run completed.'));
      setActionNote('');
      refreshReservationQueries();
    }
  });

  const actionMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'activate' | 'allocate' | 'release' | 'cancel' | 'expire' | 'fulfill' }) => {
      const body: Record<string, unknown> = {};
      if (action === 'allocate') {
        body.allow_partial = true;
        const reservation = detailQuery.data;
        if (reservation && reservation.id === id && reservation.version != null) {
          body.expected_version = Number(reservation.version);
        }
      }
      if (action === 'release') body.release_note = actionNote || 'Released from reservation workspace.';
      if (action === 'cancel') body.cancellation_reason = actionNote || 'Cancelled from reservation workspace.';
      if (action === 'expire') body.expiration_note = actionNote || 'Expired from reservation workspace.';
      if (action === 'fulfill') body.fulfill_all_reserved = true;

      return apiMutationRequest<InventoryReservation>(`/inventory-reservations/${id}/${action}`, {
        method: 'POST',
        skipMutationFeedback: true, // Prevent generic duplicate toast; announce the applied action below.
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
    },
    onSuccess: (reservation, variables) => {
      setLocalError('');
      setFeedback(`${ui('Updated')} ${reservation.reservation_number} ${ui('to')} ${formatCode(reservation.status)}.`);
      const successByAction: Record<typeof variables.action, string> = {
        activate: 'Reservation activated successfully.',
        allocate: 'Reservation allocated successfully.',
        release: 'Remaining reservation quantity released successfully.',
        cancel: 'Reservation cancelled successfully.',
        expire: 'Reservation expired successfully.',
        fulfill: 'Reservation fulfilled successfully.'
      };
      showTenantActionSuccess(ui(successByAction[variables.action]));
      setActionNote('');
      setFulfillmentQuantities({});
      refreshReservationQueries();
    }
  });

  const fulfillSelectedMutation = useMutation({
    mutationFn: async ({ id, items }: { id: string; items: Array<{ reservation_item_id: string; quantity: number }> }) => apiMutationRequest<InventoryReservation>(`/inventory-reservations/${id}/fulfill`, {
      method: 'POST',
      skipMutationFeedback: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fulfillment_note: actionNote || 'Partially fulfilled from reservation workspace.',
        items
      })
    }),
    onSuccess: (reservation) => {
      setLocalError('');
      setFeedback(`${ui('Fulfilled selected quantities for')} ${reservation.reservation_number}; ${ui('status is now')} ${formatCode(reservation.status)}.`);
      showTenantActionSuccess(ui('Reservation fulfilled successfully.'));
      setActionNote('');
      setFulfillmentQuantities({});
      refreshReservationQueries();
    }
  });

  const reservationRows = reservationsQuery.data || [];
  const reservations = reservationRows.slice(0, pageSize);
  const selectedReservation = detailQuery.data;

  const latestError = createMutation.error || updateDraftMutation.error || actionMutation.error || fulfillSelectedMutation.error || expireDueMutation.error || conflictResolutionMutation.error || optionsQuery.error || reservationsQuery.error || summaryQuery.error || sourceSummaryQuery.error || projectedFreeStockQuery.error || conflictsQuery.error || detailQuery.error || auditTrailQuery.error;
  const selectedActionState = selectedReservation ? getReservationActionState(selectedReservation) : null;
  const selectedFulfillmentLines: Array<{ reservation_item_id: string; quantity: number }> = [];
  let selectedFulfillmentValidationMessage = '';
  for (const item of selectedReservation?.items || []) {
    const rawValue = fulfillmentQuantities[item.id]?.trim() || '';
    if (!rawValue) continue;
    const quantity = Number(rawValue);
    const openReservedQuantity = getOpenReservedQuantity(item);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      selectedFulfillmentValidationMessage = ui('Every entered fulfillment quantity must be greater than zero.');
      break;
    }
    if (quantity > openReservedQuantity) {
      selectedFulfillmentValidationMessage = `${ui('Fulfillment for')} ${item.product_name || item.product_id} ${ui('cannot exceed')} ${formatNumber(openReservedQuantity)} ${ui('open reserved units.')}`;
      break;
    }
    selectedFulfillmentLines.push({ reservation_item_id: item.id, quantity });
  }

  const handleExportCsv = async () => {
    try {
      setIsExporting(true);
      setLocalError('');
      await downloadReservationCsv(filters);
      setFeedback(ui('Reservation CSV export generated.'));
    } catch (error) {
      setLocalError(getErrorMessage(error, ui));
    } finally {
      setIsExporting(false);
    }
  };

  const updateDraftLine = (index: number, patch: Partial<ReservationDraftLine>) => {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item))
    }));
  };

  const updateEditDraftLine = (index: number, patch: Partial<ReservationDraftLine>) => {
    setEditDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item))
      };
    });
  };

  const updateFilters = (patch: Partial<Filters>) => {
    setOffset(0);
    setFilters((current) => ({ ...current, ...patch }));
  };

  const navigateWorkspaceSection = (section: ReservationWorkspaceSection, targetId: string) => {
    setActiveWorkspaceSection(section);
    window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const runLifecycleAction = (action: 'activate' | 'allocate' | 'release' | 'cancel' | 'expire' | 'fulfill') => {
    if (!selectedReservation) return;
    if (action === 'cancel' && !actionNote.trim()) {
      setLocalError(ui('Enter a cancellation reason before cancelling this reservation.'));
      return;
    }
    const labels: Record<typeof action, string> = {
      activate: ui('activate this reservation'),
      allocate: ui('allocate currently available stock'),
      release: ui("release this reservation's remaining commitment"),
      cancel: ui('cancel this reservation'),
      expire: selectedReservation.expires_at ? ui('expire this due reservation') : ui('manually expire this reservation'),
      fulfill: ui('fulfill all currently reserved quantity and reduce stock')
    };
    if (!window.confirm(`${ui('Are you sure you want to')} ${labels[action]}?`)) return;
    setLocalError('');
    actionMutation.mutate({ id: selectedReservation.id, action });
  };

  const handleFulfillSelected = () => {
    if (!selectedReservation || !selectedFulfillmentLines.length || selectedFulfillmentValidationMessage) {
      setLocalError(selectedFulfillmentValidationMessage || ui('Enter a fulfillment quantity for at least one reservation line.'));
      return;
    }
    if (!window.confirm(`${ui('Fulfill the entered quantities for')} ${selectedReservation.reservation_number} ${ui('and reduce stock now?')}`)) return;
    setLocalError('');
    fulfillSelectedMutation.mutate({ id: selectedReservation.id, items: selectedFulfillmentLines });
  };

  const visibleStart = reservations.length ? offset + 1 : 0;
  const visibleEnd = offset + reservations.length;
  const canGoNext = reservationRows.length > pageSize;

  return (
    <div className="io-operational-page io-reservations-page io-workspace-page" id="reservation-workspace-top" style={pageStyles.page}>
      <OperationalWorkspaceHero
        iconPath="/inventory-reservations"
        eyebrow={ui("Reservation operations")}
        title={ui("Stock reservations")}
        description={ui("Reserve future stock, allocate available inventory, protect commitments, and preserve a traceable lifecycle through fulfillment, release, expiration, or cancellation.")}
        meta={
          undefined /*
            v3.49.107 — Tenant simplification. Title-area info pills intentionally hidden.
            Previous rendering preserved for easy restoration:
            <>
                      <OperationalWorkspaceMetaPill>{ui("Tenant-scoped")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{ui("Stock-protected allocation")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{permissions.canCreateInventoryReservations ? ui('Reservation write access') : ui('Review-only for current role')}</OperationalWorkspaceMetaPill>
                    </>
          */
        }
        aside={
          <div style={pageStyles.buttonRow}>
            <button type="button" style={pageStyles.secondaryButton} disabled={summaryQuery.isFetching || reservationsQuery.isFetching} onClick={refreshReservationQueries}>
              {(summaryQuery.isFetching || reservationsQuery.isFetching) ? ui('Refreshing…') : ui('Refresh page')}
            </button>
          </div>
        }
      />

      <OperationalWorkspaceStats ariaLabel={ui("Reservation summary")}>
        <OperationalWorkspaceStatCard
          label={ui("Open reservations")}
          value={formatNumber(summaryQuery.data?.active_reservations)}
          helper={ui("Active commitments still moving through allocation or fulfillment")}
          iconPath="/inventory-reservations"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Drafts")}
          value={formatNumber(summaryQuery.data?.draft_reservations)}
          helper={ui("Reservation drafts not yet activated")}
          iconPath="/inventory-requisitions"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Reserved quantity")}
          value={formatNumber(summaryQuery.data?.open_reserved_quantity_total)}
          helper={ui("Open quantity currently protected from other demand")}
          tone="blue"
          iconPath="/stock"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Expiration attention")}
          value={formatNumber(summaryQuery.data?.expiration_attention_count)}
          helper={ui("Reservations due for expiration review")}
          tone={toNumber(summaryQuery.data?.expiration_attention_count) > 0 ? 'warn' : 'good'}
          iconPath="/alerts"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Expired")}
          value={formatNumber(summaryQuery.data?.expired_reservations)}
          helper={ui("Reservations already closed by expiration")}
          tone={toNumber(summaryQuery.data?.expired_reservations) > 0 ? 'neutral' : 'good'}
          iconPath="/inventory-reservations"
          loading={summaryQuery.isLoading}
        />
      </OperationalWorkspaceStats>

      <OperationalWorkspaceTabs ariaLabel={ui("Reservation work areas")} hint={ui("Jump to the part of reservation operations you want to review.")}>
        <OperationalWorkspaceTab
          active={activeWorkspaceSection === 'overview'}
          iconPath="/dashboard"
          label={ui("Overview")}
          onClick={() => navigateWorkspaceSection('overview', 'reservation-workspace-top')}
        />
        <OperationalWorkspaceTab
          active={activeWorkspaceSection === 'create'}
          iconPath="/inventory-reservations"
          label={ui("Create reservation")}
          onClick={() => navigateWorkspaceSection('create', 'reservation-create')}
        />
        <OperationalWorkspaceTab
          active={activeWorkspaceSection === 'queue'}
          iconPath="/execution-tasks"
          label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>{ui("Reservation queue")}{(reservationAttentionItemsQuery.data?.expiration_ids?.length || 0) > 0 ? <SidebarAttentionTabDot label={ui("Attention required")} /> : null}</span>}
          count={toNumber(summaryQuery.data?.active_reservations) || undefined}
          onClick={() => navigateWorkspaceSection('queue', 'reservation-queue')}
        />
        <OperationalWorkspaceTab
          active={activeWorkspaceSection === 'capacity'}
          iconPath="/insights"
          label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>{ui("Capacity & conflicts")}{(reservationAttentionItemsQuery.data?.conflict_reservation_ids?.length || 0) > 0 ? <SidebarAttentionTabDot label={ui("Attention required")} /> : null}</span>}
          count={(conflictsQuery.data || []).length || undefined}
          onClick={() => navigateWorkspaceSection('capacity', 'reservation-capacity')}
        />
      </OperationalWorkspaceTabs>

      {feedback ? <div style={pageStyles.success}>{feedback}</div> : null}
      {localError ? <div style={pageStyles.error}>{localError}</div> : latestError ? <div style={pageStyles.error}>{getErrorMessage(latestError, ui)}</div> : null}

      {permissions.canCreateInventoryReservations ? (
        <section data-tenant-form-surface="true" data-tenant-form-extension="true" className="app-panel" id="reservation-create" style={{ ...pageStyles.card, scrollMarginTop: '1rem' }}>
          <OperationalSectionHeader className="tenant-form-structured-heading"
            iconPath="/inventory-reservations"
            title={ui("Create draft reservation")}
            description={ui("Create a manual, event, department, or forecast reservation. Linked requisition and purchase-order commitments stay owned by their source workflows.")}
          />
          <div style={{ ...pageStyles.formGrid, marginTop: '1rem' }}>
            <label style={pageStyles.label}>{ui("Source type")} <select style={pageStyles.input} value={draft.source_type} onChange={(event) => setDraft({ ...draft, source_type: event.target.value, source_id: event.target.value === 'manual' ? '' : draft.source_id })}>
                <option value="manual">{ui("Manual")}</option>
                <option value="event">{ui("Event")}</option>
                <option value="department">{ui("Department")}</option>
                <option value="forecast">{ui("Forecast")}</option>
              </select>
            </label>
            <p style={{ ...pageStyles.muted, gridColumn: '1 / -1', margin: 0 }}>{ui("Requisition and purchase-order reservations are created from their source workflow so quantities and ownership stay validated.")}</p>
            {draft.source_type !== 'manual' ? (
              <label style={pageStyles.label}>{ui("Linked source ID (UUID)")} <input style={pageStyles.input} value={draft.source_id} onChange={(event) => setDraft({ ...draft, source_id: event.target.value })} placeholder={ui("Required UUID for linked source")} />
              </label>
            ) : null}
            <TenantDepartmentField label={ui("Requesting department")} value={draft.requesting_department}
              onChange={(value) => setDraft((current) => ({ ...current, requesting_department: value }))} />
            <TenantDepartmentField label={ui("Target department")} value={draft.target_department}
              onChange={(value) => setDraft((current) => ({ ...current, target_department: value }))} />
            <label style={pageStyles.label}>{ui("Priority")} <select style={pageStyles.input} value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value })}>
                <option value="low">{ui("Low")}</option>
                <option value="normal">{ui("Normal")}</option>
                <option value="high">{ui("High")}</option>
                <option value="urgent">{ui("Urgent")}</option>
              </select>
            </label>
            <label style={pageStyles.label}>{ui("Needed by")} <input type="datetime-local" style={pageStyles.input} value={draft.needed_by} onChange={(event) => setDraft({ ...draft, needed_by: event.target.value })} />
            </label>
            <label style={pageStyles.label}>{ui("Expires at")} <input type="datetime-local" style={pageStyles.input} value={draft.expires_at} onChange={(event) => setDraft({ ...draft, expires_at: event.target.value })} />
            </label>
            <label style={pageStyles.label}>{ui("Notes")} <input style={pageStyles.input} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
            </label>
          </div>

          <h3 style={{ ...pageStyles.sectionTitle, marginTop: '1rem' }}>{ui("Lines")}</h3>
          <div style={pageStyles.tableWrap}>
            <table style={pageStyles.lineTable}>
              <thead>
                <tr><th style={pageStyles.th}>{ui("Product")}</th><th style={pageStyles.th}>{ui("Storage location")}</th><th style={pageStyles.th}>{ui("Quantity")}</th><th style={pageStyles.th}>{ui("Unit")}</th><th style={pageStyles.th}>{ui("Allocation method")}</th><th style={pageStyles.th}>{ui("Line note")}</th><th style={pageStyles.th}></th></tr>
              </thead>
              <tbody>
                {draft.items.map((item, index) => (
                  <tr key={index}>
                    <td style={pageStyles.td}>
                      <select style={pageStyles.input} value={item.product_id} onChange={(event) => updateDraftLine(index, { product_id: event.target.value, uom_code: '' })}>
                        <option value="">{optionsQuery.isLoading ? ui('Loading products…') : ui('Select product')}</option>
                        {activeProducts.map((product) => (
                          <option key={product.id} value={product.id}>{getSelectedProductLabel(product, ui)}</option>
                        ))}
                      </select>
                    </td>
                    <td style={pageStyles.td}>
                      <select style={pageStyles.input} disabled={item.allocation_strategy !== 'specific_location'} value={item.storage_location_id} onChange={(event) => updateDraftLine(index, { storage_location_id: event.target.value, allocation_strategy: event.target.value ? 'specific_location' : 'any_location' })}>
                        <option value="">{optionsQuery.isLoading ? ui('Loading locations…') : item.allocation_strategy === 'specific_location' ? ui('Select location') : ui('Chosen during allocation')}</option>
                        {activeLocations.map((location) => (
                          <option key={location.id} value={location.id}>{getSelectedLocationLabel(location, ui)}</option>
                        ))}
                      </select>
                    </td>
                    <td style={pageStyles.td}><input type="number" min="0" step="0.01" style={pageStyles.input} value={item.requested_quantity} onChange={(event) => updateDraftLine(index, { requested_quantity: event.target.value })} /></td>
                    <td style={pageStyles.td}><ProductUomSelect productId={item.product_id} value={item.uom_code} purpose="issue" onChange={(value) => updateDraftLine(index, { uom_code: value })} style={pageStyles.input} ariaLabel={`${ui('Unit of measure for reservation line')} ${formatNumber(index + 1)}`} /></td>
                    <td style={pageStyles.td}>
                      <select style={pageStyles.input} value={item.allocation_strategy} onChange={(event) => updateDraftLine(index, { allocation_strategy: event.target.value, storage_location_id: event.target.value === 'specific_location' ? item.storage_location_id : '' })}>
                        <option value="specific_location">{ui("Specific location")}</option>
                        <option value="any_location">{ui("Best available location")}</option>
                        <option value="inbound">{ui("Inbound stock commitment")}</option>
                      </select>
                    </td>
                    <td style={pageStyles.td}><input style={pageStyles.input} value={item.allocation_note} onChange={(event) => updateDraftLine(index, { allocation_note: event.target.value })} /></td>
                    <td style={pageStyles.td}>
                      <button type="button" style={pageStyles.secondaryButton} data-tenant-workflow-action="remove" onClick={() => setDraft((current) => {
                        const items = current.items.filter((_, itemIndex) => itemIndex !== index);
                        return { ...current, items: items.length ? items : [emptyLine()] };
                      })}>{ui("Remove")}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ ...pageStyles.buttonRow, marginTop: '0.75rem' }}>
            <button type="button" style={pageStyles.secondaryButton} data-tenant-form-action="create" onClick={() => setDraft((current) => ({ ...current, items: [...current.items, emptyLine()] }))}>{ui("Add line")}</button>
            <button type="button" style={pageStyles.button} disabled={createMutation.isPending || Boolean(draftValidationMessage)} onClick={() => createMutation.mutate()} data-tenant-form-action="create">
              {createMutation.isPending ? ui('Creating…') : ui('Create draft reservation')}
            </button>
            {draftValidationMessage ? <span style={pageStyles.muted}>{draftValidationMessage}</span> : null}
          </div>
        </section>
      ) : (
        <section className="app-panel" id="reservation-create" style={{ ...pageStyles.card, scrollMarginTop: '1rem' }}>
          <OperationalSectionHeader
            iconPath="/inventory-reservations"
            title={ui("Create draft reservation")}
            description={ui("Your current role can review reservation commitments but cannot create or edit reservation drafts.")}
          />
          <div className="app-empty-state" style={{ marginTop: '0.85rem' }}>{ui("Creation controls are hidden for this role. Use the queue and reservation detail to review existing commitments.")}</div>
        </section>
      )}

      <section className="app-panel" id="reservation-queue" style={{ ...pageStyles.card, scrollMarginTop: '1rem' }}>
        <OperationalSectionHeader
          iconPath="/execution-tasks"
          title={ui("Reservation queue")}
          description={ui("Filter and review reservations, then open one for lifecycle, fulfillment, or audit work.")}
          actions={
            <div style={pageStyles.buttonRow}>
              <button type="button" style={pageStyles.secondaryButton} disabled={isExporting} onClick={handleExportCsv} data-tenant-file-action="true">
                {isExporting ? ui('Exporting…') : ui('Export filtered CSV')}
              </button>
              <button type="button" style={pageStyles.secondaryButton} onClick={() => { setFilters(defaultFilters); setOffset(0); }}>{ui("Clear filters")}</button>
              {permissions.canExpireInventoryReservations ? (
                <button type="button" style={pageStyles.secondaryButton} disabled={expireDueMutation.isPending || !toNumber(summaryQuery.data?.expiration_attention_count)} data-tenant-workflow-action="operation" onClick={() => {
                  if (window.confirm(ui('Expire all currently due reservations in this tenant? Open reserved quantities will be released.'))) expireDueMutation.mutate();
                }}>
                  {expireDueMutation.isPending ? ui('Expiring due…') : ui('Expire due reservations')}
                </button>
              ) : null}
            </div>
          }
        />
        <div style={{ ...pageStyles.formGrid, marginTop: '1rem' }} data-tenant-form-region="filter">
          <label style={pageStyles.label}>{ui("Status")} <select style={pageStyles.input} value={filters.status} onChange={(event) => updateFilters({ status: event.target.value })}>
              <option value="">{ui("All")}</option>
              <option value="draft">{ui("Draft")}</option>
              <option value="active">{ui("Active")}</option>
              <option value="partially_allocated">{ui("Partially allocated")}</option>
              <option value="allocated">{ui("Allocated")}</option>
              <option value="partially_fulfilled">{ui("Partially fulfilled")}</option>
              <option value="fulfilled">{ui("Fulfilled")}</option>
              <option value="released">{ui("Released")}</option>
              <option value="expired">{ui("Expired")}</option>
              <option value="cancelled">{ui("Cancelled")}</option>
            </select>
          </label>
          <label style={pageStyles.label}>{ui("Source type")} <select style={pageStyles.input} value={filters.sourceType} onChange={(event) => updateFilters({ sourceType: event.target.value })}>
              <option value="">{ui("All")}</option>
              <option value="manual">{ui("Manual")}</option>
              <option value="requisition">{ui("Requisition")}</option>
              <option value="event">{ui("Event")}</option>
              <option value="department">{ui("Department")}</option>
              <option value="procurement_inbound">{ui("Procurement inbound")}</option>
              <option value="forecast">{ui("Forecast")}</option>
              <option value="system">{ui("System")}</option>
              <option value="outbound">{ui("Outbound customer order")}</option>
            </select>
          </label>
          <label style={pageStyles.label}>{ui("Source ID (full or partial)")} <input style={pageStyles.input} value={filters.sourceId} onChange={(event) => updateFilters({ sourceId: event.target.value })} />
          </label>
          <label style={pageStyles.label}>{ui("Requesting department")} <input style={pageStyles.input} value={filters.requestingDepartment} onChange={(event) => updateFilters({ requestingDepartment: event.target.value })} />
          </label>
          <label style={pageStyles.label}>{ui("Target department")} <input style={pageStyles.input} value={filters.targetDepartment} onChange={(event) => updateFilters({ targetDepartment: event.target.value })} />
          </label>
          <label style={pageStyles.label}>{ui("Priority")} <select style={pageStyles.input} value={filters.priority} onChange={(event) => updateFilters({ priority: event.target.value })}>
              <option value="">{ui("All")}</option>
              <option value="low">{ui("Low")}</option>
              <option value="normal">{ui("Normal")}</option>
              <option value="high">{ui("High")}</option>
              <option value="urgent">{ui("Urgent")}</option>
            </select>
          </label>
          <label style={pageStyles.label}>{ui("Product")} <select style={pageStyles.input} value={filters.productId} onChange={(event) => updateFilters({ productId: event.target.value })}>
              <option value="">{ui("All products")}</option>
              {allProducts.map((product) => <option key={product.id} value={product.id}>{getSelectedProductLabel(product, ui)}</option>)}
            </select>
          </label>
          <label style={pageStyles.label}>{ui("Search")} <input style={pageStyles.input} value={filters.search} onChange={(event) => updateFilters({ search: event.target.value })} placeholder={ui("Number, source ID, department, note, product, barcode, or location")} />
          </label>
        </div>


        <div style={{ ...pageStyles.tableWrap, marginTop: '0.75rem' }}>
          <table style={pageStyles.table}>
            <thead>
              <tr><th style={pageStyles.th}>{ui("Reservation")}</th><th style={pageStyles.th}>{ui("Status")}</th><th style={pageStyles.th}>{ui("Source")}</th><th style={pageStyles.th}>{ui("Priority")}</th><th style={pageStyles.th}>{ui("Needed")}</th><th style={pageStyles.th}>{ui("Open reserved")}</th><th style={pageStyles.th}></th></tr>
            </thead>
            <tbody>
              {reservations.map((reservation) => {
                const causesSidebarAttention = reservationAttentionIds.has(reservation.id);
                return (
                <tr
                  key={reservation.id}
                  style={causesSidebarAttention ? sidebarAttentionItemStyle : undefined}
                  data-sidebar-attention-item={causesSidebarAttention ? "true" : undefined}
                >
                  <td style={pageStyles.td}><strong>{reservation.reservation_number}</strong>{causesSidebarAttention ? <div style={{ marginTop: 6 }}><SidebarAttentionMarker label={ui('Attention required')} /></div> : null}<br /><span style={pageStyles.muted}>{reservation.requesting_department || ui('No department')}</span></td>
                  <td style={pageStyles.td}><span style={pageStyles.pill}>{formatCode(reservation.status)}</span></td>
                  <td style={pageStyles.td}>{formatCode(reservation.source_type)}{reservation.source_id ? <><br /><span style={pageStyles.muted}>{reservation.source_id}</span></> : null}</td>
                  <td style={pageStyles.td}>{formatCode(reservation.priority || 'normal')}</td>
                  <td style={pageStyles.td}>{formatDate(reservation.needed_by)}</td>
                  <td style={pageStyles.td}>{formatNumber(reservation.open_reserved_quantity_total)}</td>
                  <td style={pageStyles.td}><button type="button" style={pageStyles.secondaryButton} onClick={() => handleSelectReservation(reservation.id)}>{ui("Open")}</button></td>
                </tr>
                );
              })}
              {!reservations.length ? <tr><td style={pageStyles.td} colSpan={7}>{reservationsQuery.isLoading ? ui('Loading reservations…') : ui('No reservations match these filters.')}</td></tr> : null}
            </tbody>
          </table>
        </div>
        <div style={pageStyles.pagination}>
          <span style={pageStyles.muted}>{ui('Showing')} {formatNumber(visibleStart)}–{formatNumber(visibleEnd)}</span>
          <div style={pageStyles.buttonRow}>
            <label style={pageStyles.pageSizeControl}>
              <span>{ui("Rows per page")}</span>
              <select style={{ ...pageStyles.input, ...pageStyles.pageSizeSelect }} value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setOffset(0); }}>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
            <button type="button" style={pageStyles.secondaryButton} disabled={offset === 0 || reservationsQuery.isFetching} onClick={() => setOffset(Math.max(0, offset - pageSize))}>{ui("Previous")}</button>
            <button type="button" style={pageStyles.secondaryButton} disabled={!canGoNext || reservationsQuery.isFetching} onClick={() => setOffset(offset + pageSize)}>{ui("Next")}</button>
          </div>
        </div>
      </section>

      <section
        ref={reservationDetailRef}
        className="app-panel"
        id="reservation-detail"
        tabIndex={-1}
        aria-label={ui("Reservation detail")}
        style={{
          ...pageStyles.card,
          scrollMarginTop: '104px',
          // FT192: Put an explicitly selected record first in the workspace.
          // This makes the linked record visible even if the browser/layout
          // suppresses scroll or other sections above it finish loading late.
          // The ordinary unselected Reservations page retains its old layout.
          ...(selectedReservationId ? { order: -1 } : {})
        }}
      >
        <OperationalSectionHeader
          iconPath="/inventory-reservations"
          title={ui("Reservation detail")}
          description={ui("Inspect reservation lines, protected quantity, lifecycle actions, fulfillment readiness, and audit history.")}
        />
        {!selectedReservationId ? <div className="app-empty-state" style={{ marginTop: '1rem' }}>{ui("Open a reservation from the queue to inspect its lines and available lifecycle actions.")}</div> : null}
        {selectedReservation ? (
          <div style={pageStyles.page}>
            <div style={pageStyles.buttonRow}>
              <strong>{selectedReservation.reservation_number}</strong>
              <span style={pageStyles.pill}>{formatCode(selectedReservation.status)}</span>
              <span style={pageStyles.muted}>{ui('Open reserved:')} {formatNumber(selectedReservation.open_reserved_quantity_total)}</span>
              {permissions.canCreateInventoryReservations && !isProtectedLinkedReservationSource(selectedReservation.source_type) && (permissions.canCancelAnyInventoryReservations || (currentUserId && selectedReservation.created_by_user_id === currentUserId)) && selectedReservation.status === 'draft' && !editDraft ? (
                <button type="button" style={pageStyles.secondaryButton} onClick={() => setEditDraft(buildDraftFromReservation(selectedReservation))} data-tenant-record-action="edit">{ui("Edit draft")}</button>
              ) : null}
            </div>
            <div style={pageStyles.formGrid}>
              <div><span style={pageStyles.muted}>{ui("Source")}</span><br /><strong>{formatCode(selectedReservation.source_type)}</strong>{selectedReservation.source_id ? <><br /><span style={pageStyles.muted}>{selectedReservation.source_id}</span></> : null}</div>
              <div><span style={pageStyles.muted}>{ui("Requesting department")}</span><br /><strong>{selectedReservation.requesting_department || ui('Unassigned')}</strong></div>
              <div><span style={pageStyles.muted}>{ui("Target department")}</span><br /><strong>{selectedReservation.target_department || ui('Unassigned')}</strong></div>
              <div><span style={pageStyles.muted}>{ui("Priority")}</span><br /><strong>{formatCode(selectedReservation.priority || 'normal')}</strong></div>
              <div><span style={pageStyles.muted}>{ui("Needed by")}</span><br /><strong>{formatDate(selectedReservation.needed_by)}</strong></div>
              <div><span style={pageStyles.muted}>{ui("Expires at")}</span><br /><strong>{formatDate(selectedReservation.expires_at)}</strong></div>
              <div style={{ gridColumn: '1 / -1' }}><span style={pageStyles.muted}>{ui("Notes")}</span><br /><span>{selectedReservation.notes || ui('No notes recorded.')}</span></div>
            </div>
            {selectedReservation.source_type === 'requisition' ? (
              <p style={pageStyles.muted}>{ui("Fulfill this linked demand from the Requisitions page. Allocation and release stay here; fulfillment is recorded from the requisition so both records remain synchronized.")}</p>
            ) : null}
            {selectedReservation.source_type === 'procurement_inbound' ? (
              <p style={pageStyles.muted}>{ui("This is a tracking-only inbound commitment from a purchase order. Receive stock through Shipments; current on-hand stock cannot be allocated or fulfilled from this reservation.")}</p>
            ) : null}
            {selectedReservation.source_type !== 'outbound' ? <label style={pageStyles.label}>{ui("Lifecycle note")} <input style={pageStyles.input} value={actionNote} onChange={(event) => setActionNote(event.target.value)} placeholder={ui("Required for cancellation; optional context for release, expiration, or fulfillment")} />
            </label> : null}
            {(() => {
              const actionState = selectedActionState;
              if (!actionState) return null;
              const hasVisibleAction =
                (permissions.canAllocateInventoryReservations && actionState.canActivate) ||
                (permissions.canAllocateInventoryReservations && actionState.canAllocate) ||
                (permissions.canFulfillInventoryReservations && actionState.canFulfill) ||
                (permissions.canReleaseInventoryReservations && actionState.canRelease) ||
                (permissions.canExpireInventoryReservations && actionState.canExpire) ||
                ((permissions.canCancelAnyInventoryReservations || (permissions.canCancelOwnInventoryReservations && currentUserId && selectedReservation?.created_by_user_id === currentUserId)) && actionState.canCancel);

              if (!hasVisibleAction) {
                return <p style={pageStyles.muted}>{actionState.managedFromOutbound ? ui('This stock reservation belongs to a customer order. Manage it from Outbound.') : ui('No lifecycle actions are currently available for this reservation.')}</p>;
              }

              return (
                <div style={pageStyles.buttonRow}>
                  {permissions.canAllocateInventoryReservations && actionState.canActivate ? <button type="button" style={pageStyles.button} disabled={actionMutation.isPending || fulfillSelectedMutation.isPending} data-tenant-workflow-action="operation" onClick={() => runLifecycleAction('activate')}>{ui("Activate")}</button> : null}
                  {permissions.canAllocateInventoryReservations && actionState.canAllocate ? <button type="button" style={pageStyles.button} disabled={actionMutation.isPending || fulfillSelectedMutation.isPending} data-tenant-workflow-action="operation" onClick={() => runLifecycleAction('allocate')}>{ui("Allocate")}</button> : null}
                  {permissions.canFulfillInventoryReservations && actionState.canFulfill ? <button type="button" style={pageStyles.button} disabled={actionMutation.isPending || fulfillSelectedMutation.isPending} data-tenant-workflow-action="receive" onClick={() => runLifecycleAction('fulfill')}>{ui("Fulfill all reserved")}</button> : null}
                  {permissions.canReleaseInventoryReservations && actionState.canRelease ? <button type="button" style={pageStyles.secondaryButton} disabled={actionMutation.isPending || fulfillSelectedMutation.isPending} data-tenant-workflow-action="transfer" onClick={() => runLifecycleAction('release')}>{ui("Release remaining")}</button> : null}
                  {permissions.canExpireInventoryReservations && actionState.canExpire ? <button type="button" style={pageStyles.secondaryButton} disabled={actionMutation.isPending || fulfillSelectedMutation.isPending} data-tenant-workflow-action="operation" onClick={() => runLifecycleAction('expire')}>{selectedReservation.expires_at ? ui('Expire due reservation') : ui('Expire manually')}</button> : null}
                  {(permissions.canCancelAnyInventoryReservations || (permissions.canCancelOwnInventoryReservations && currentUserId && selectedReservation?.created_by_user_id === currentUserId)) && actionState.canCancel ? <button type="button" style={pageStyles.dangerButton} disabled={actionMutation.isPending || fulfillSelectedMutation.isPending || !actionNote.trim()} data-tenant-workflow-action="business-cancel" onClick={() => runLifecycleAction('cancel')}>{ui("Cancel")}</button> : null}
                </div>
              );
            })()}
            {selectedReservation.expires_at && new Date(selectedReservation.expires_at).getTime() > Date.now() && !['fulfilled', 'released', 'expired', 'cancelled'].includes(String(selectedReservation.status)) ? (
              <p style={pageStyles.muted}>{ui('This reservation cannot be expired manually until')} {formatDate(selectedReservation.expires_at)}.</p>
            ) : null}
            {editDraft && selectedReservation.status === 'draft' && (permissions.canCancelAnyInventoryReservations || (currentUserId && selectedReservation.created_by_user_id === currentUserId)) ? (
              <div data-tenant-form-surface="true" data-tenant-form-extension="true" style={pageStyles.card}>
                <h3 data-tenant-form-heading="true" style={pageStyles.sectionTitle}>{ui("Edit draft reservation")}</h3>
                <div style={pageStyles.formGrid}>
                  <label style={pageStyles.label}>{ui("Source type")} <select style={pageStyles.input} value={editDraft.source_type} onChange={(event) => setEditDraft({ ...editDraft, source_type: event.target.value, source_id: event.target.value === 'manual' ? '' : editDraft.source_id })}>
                      <option value="manual">{ui("Manual")}</option>
                      <option value="event">{ui("Event")}</option>
                      <option value="department">{ui("Department")}</option>
                      <option value="forecast">{ui("Forecast")}</option>
                    </select>
                  </label>
                  {editDraft.source_type !== 'manual' ? (
                    <label style={pageStyles.label}>{ui("Linked source ID (UUID)")} <input style={pageStyles.input} value={editDraft.source_id} onChange={(event) => setEditDraft({ ...editDraft, source_id: event.target.value })} placeholder={ui("Required UUID for linked source")} />
                    </label>
                  ) : null}
                  <TenantDepartmentField label={ui("Requesting department")} value={editDraft.requesting_department}
                    onChange={(value) => setEditDraft((current) => current ? ({ ...current, requesting_department: value }) : current)} />
                  <TenantDepartmentField label={ui("Target department")} value={editDraft.target_department}
                    onChange={(value) => setEditDraft((current) => current ? ({ ...current, target_department: value }) : current)} />
                  <label style={pageStyles.label}>{ui("Priority")} <select style={pageStyles.input} value={editDraft.priority} onChange={(event) => setEditDraft({ ...editDraft, priority: event.target.value })}>
                      <option value="low">{ui("Low")}</option>
                      <option value="normal">{ui("Normal")}</option>
                      <option value="high">{ui("High")}</option>
                      <option value="urgent">{ui("Urgent")}</option>
                    </select>
                  </label>
                  <label style={pageStyles.label}>{ui("Needed by")} <input type="datetime-local" style={pageStyles.input} value={editDraft.needed_by} onChange={(event) => setEditDraft({ ...editDraft, needed_by: event.target.value })} />
                  </label>
                  <label style={pageStyles.label}>{ui("Expires at")} <input type="datetime-local" style={pageStyles.input} value={editDraft.expires_at} onChange={(event) => setEditDraft({ ...editDraft, expires_at: event.target.value })} />
                  </label>
                  <label style={pageStyles.label}>{ui("Notes")} <input style={pageStyles.input} value={editDraft.notes} onChange={(event) => setEditDraft({ ...editDraft, notes: event.target.value })} />
                  </label>
                </div>
                <div style={{ ...pageStyles.tableWrap, marginTop: '0.75rem' }}>
                  <table style={pageStyles.lineTable}>
                    <thead><tr><th style={pageStyles.th}>{ui("Product")}</th><th style={pageStyles.th}>{ui("Storage location")}</th><th style={pageStyles.th}>{ui("Quantity")}</th><th style={pageStyles.th}>{ui("Unit")}</th><th style={pageStyles.th}>{ui("Allocation method")}</th><th style={pageStyles.th}>{ui("Line note")}</th><th style={pageStyles.th}></th></tr></thead>
                    <tbody>
                      {editDraft.items.map((item, index) => (
                        <tr key={index}>
                          <td style={pageStyles.td}>
                            <select style={pageStyles.input} value={item.product_id} onChange={(event) => updateEditDraftLine(index, { product_id: event.target.value, uom_code: '' })}>
                              <option value="">{optionsQuery.isLoading ? ui('Loading products…') : ui('Select product')}</option>
                              {allProducts.map((product) => (
                                <option key={product.id} value={product.id} disabled={!product.is_active && product.id !== item.product_id}>{getSelectedProductLabel(product, ui)}</option>
                              ))}
                            </select>
                            {item.product_id && !productById.has(item.product_id) ? <p style={pageStyles.muted}>{ui('Current product ID:')} {item.product_id}</p> : null}
                          </td>
                          <td style={pageStyles.td}>
                            <select style={pageStyles.input} disabled={item.allocation_strategy !== 'specific_location'} value={item.storage_location_id} onChange={(event) => updateEditDraftLine(index, { storage_location_id: event.target.value, allocation_strategy: event.target.value ? 'specific_location' : 'any_location' })}>
                              <option value="">{optionsQuery.isLoading ? ui('Loading locations…') : item.allocation_strategy === 'specific_location' ? ui('Select location') : ui('Chosen during allocation')}</option>
                              {allLocations.map((location) => (
                                <option key={location.id} value={location.id} disabled={!location.is_active && location.id !== item.storage_location_id}>{getSelectedLocationLabel(location, ui)}</option>
                              ))}
                            </select>
                            {item.storage_location_id && !locationById.has(item.storage_location_id) ? <p style={pageStyles.muted}>{ui('Current location ID:')} {item.storage_location_id}</p> : null}
                          </td>
                          <td style={pageStyles.td}><input type="number" min="0" step="0.01" style={pageStyles.input} value={item.requested_quantity} onChange={(event) => updateEditDraftLine(index, { requested_quantity: event.target.value })} /></td>
                          <td style={pageStyles.td}><ProductUomSelect productId={item.product_id} value={item.uom_code} purpose="issue" onChange={(value) => updateEditDraftLine(index, { uom_code: value })} style={pageStyles.input} ariaLabel={`${ui('Unit of measure for reservation edit line')} ${formatNumber(index + 1)}`} /></td>
                          <td style={pageStyles.td}>
                            <select style={pageStyles.input} value={item.allocation_strategy} onChange={(event) => updateEditDraftLine(index, { allocation_strategy: event.target.value, storage_location_id: event.target.value === 'specific_location' ? item.storage_location_id : '' })}>
                              <option value="specific_location">{ui("Specific location")}</option>
                              <option value="any_location">{ui("Best available location")}</option>
                              <option value="inbound">{ui("Inbound stock commitment")}</option>
                            </select>
                          </td>
                          <td style={pageStyles.td}><input style={pageStyles.input} value={item.allocation_note} onChange={(event) => updateEditDraftLine(index, { allocation_note: event.target.value })} /></td>
                          <td style={pageStyles.td}><button type="button" style={pageStyles.secondaryButton} data-tenant-workflow-action="remove" onClick={() => setEditDraft((current) => {
                            if (!current) return current;
                            const items = current.items.filter((_, itemIndex) => itemIndex !== index);
                            return { ...current, items: items.length ? items : [emptyLine()] };
                          })}>{ui("Remove")}</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ ...pageStyles.buttonRow, marginTop: '0.75rem' }}>
                  <button type="button" style={pageStyles.secondaryButton} data-tenant-form-action="create" onClick={() => setEditDraft((current) => current ? { ...current, items: [...current.items, emptyLine()] } : current)}>{ui("Add line")}</button>
                  <button type="button" style={pageStyles.button} disabled={updateDraftMutation.isPending || Boolean(editDraftValidationMessage)} onClick={() => updateDraftMutation.mutate({ id: selectedReservation.id, version: selectedReservation.version, draft: editDraft })} data-tenant-form-action="save">
                    {updateDraftMutation.isPending ? ui('Saving…') : ui('Save draft changes')}
                  </button>
                  {editDraftValidationMessage ? <span style={pageStyles.muted}>{editDraftValidationMessage}</span> : null}
                  <button type="button" style={pageStyles.secondaryButton} onClick={() => setEditDraft(null)} data-tenant-form-action="cancel">{ui("Cancel edit")}</button>
                </div>
              </div>
            ) : null}

            <div style={pageStyles.tableWrap}>
              <table style={pageStyles.table}>
                <thead><tr><th style={pageStyles.th}>{ui("Product")}</th><th style={pageStyles.th}>{ui("Location")}</th><th style={pageStyles.th}>{ui("Requested")}</th><th style={pageStyles.th}>{ui("Reserved")}</th><th style={pageStyles.th}>{ui("Open reserved")}</th><th style={pageStyles.th}>{ui("Fulfilled")}</th><th style={pageStyles.th}>{ui("Released")}</th><th style={pageStyles.th}>{ui("Status")}</th>{permissions.canFulfillInventoryReservations && selectedActionState?.canFulfill ? <th style={pageStyles.th}>{ui("Fulfill now")}</th> : null}</tr></thead>
                <tbody>
                  {(selectedReservation.items || []).map((item) => {
                    const openReservedQuantity = getOpenReservedQuantity(item);
                    return (
                      <tr key={item.id}>
                        <td style={pageStyles.td}>{item.product_name || item.product_id}</td>
                        <td style={pageStyles.td}>{item.storage_location_name || item.storage_location_id || '—'}</td>
                        <td style={pageStyles.td}>{formatNumber(item.requested_quantity)}</td>
                        <td style={pageStyles.td}>{formatNumber(item.reserved_quantity)}</td>
                        <td style={pageStyles.td}>{formatNumber(openReservedQuantity)}</td>
                        <td style={pageStyles.td}>{formatNumber(item.fulfilled_quantity)}</td>
                        <td style={pageStyles.td}>{formatNumber(item.released_quantity)}</td>
                        <td style={pageStyles.td}>{formatCode(item.allocation_status || 'pending')}</td>
                        {permissions.canFulfillInventoryReservations && selectedActionState?.canFulfill ? (
                          <td style={pageStyles.td}>
                            <input
                              aria-label={`${ui('Fulfill quantity for')} ${item.product_name || item.product_id}`}
                              type="number"
                              min="0"
                              max={openReservedQuantity}
                              step="0.01"
                              style={pageStyles.input}
                              disabled={openReservedQuantity <= 0 || fulfillSelectedMutation.isPending}
                              value={fulfillmentQuantities[item.id] || ''}
                              onChange={(event) => setFulfillmentQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
                              placeholder={openReservedQuantity > 0 ? `${ui('Max')} ${formatNumber(openReservedQuantity)}` : ui('None open')}
                            />
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {permissions.canFulfillInventoryReservations && selectedActionState?.canFulfill ? (
              <div style={{ ...pageStyles.buttonRow, marginTop: '0.75rem' }}>
                <button type="button" style={pageStyles.button} disabled={fulfillSelectedMutation.isPending || !selectedFulfillmentLines.length || Boolean(selectedFulfillmentValidationMessage)} data-tenant-workflow-action="receive" onClick={handleFulfillSelected}>
                  {fulfillSelectedMutation.isPending ? ui('Fulfilling…') : ui('Fulfill entered quantities')}
                </button>
                <span style={pageStyles.muted}>{selectedFulfillmentValidationMessage || ui('Enter one or more line quantities to perform a partial fulfillment. Stock is reduced immediately.')}</span>
              </div>
            ) : null}
            <div style={{ marginTop: '1rem' }}>
              <h3 style={pageStyles.sectionTitle}>{ui("Reservation audit trail")}</h3>
              <div style={pageStyles.tableWrap}>
                <table style={pageStyles.table}>
                  <thead><tr><th style={pageStyles.th}>{ui("Time")}</th><th style={pageStyles.th}>{ui("Action")}</th><th style={pageStyles.th}>{ui("User")}</th><th style={pageStyles.th}>{ui("Metadata")}</th></tr></thead>
                  <tbody>
                    {(auditTrailQuery.data || []).map((event) => (
                      <tr key={event.id}>
                        <td style={pageStyles.td}>{formatDate(event.created_at)}</td>
                        <td style={pageStyles.td}><span style={pageStyles.pill}>{formatCode(event.action)}</span></td>
                        <td style={pageStyles.td}>{event.user_id || ui('System/support')}</td>
                        <td style={pageStyles.td}><details><summary>{ui("View details")}</summary><code style={{ display: 'block', marginTop: '0.5rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{formatAuditMetadata(event.metadata, ui)}</code></details></td>
                      </tr>
                    ))}
                    {!auditTrailQuery.data?.length ? <tr><td style={pageStyles.td} colSpan={4}>{auditTrailQuery.isLoading ? ui('Loading audit trail…') : ui('No reservation audit events found.')}</td></tr> : null}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : selectedReservationId && detailQuery.isLoading ? <p>{ui("Loading reservation detail…")}</p> : null}
      </section>


      <section className="app-panel" id="reservation-capacity" style={{ ...pageStyles.card, scrollMarginTop: '1rem' }}>
        <OperationalSectionHeader
          iconPath="/insights"
          title={ui("Source / department reservation demand")}
          description={ui("Groups reservation demand by source type, source ID, requesting department, and target department so commitments are visible before conflicts appear.")}
        />
        <div style={{ ...pageStyles.tableWrap, marginTop: '1rem' }}>
          <table style={pageStyles.table}>
            <thead><tr><th style={pageStyles.th}>{ui("Source")}</th><th style={pageStyles.th}>{ui("Requesting → Target")}</th><th style={pageStyles.th}>{ui("Reservations")}</th><th style={pageStyles.th}>{ui("Active")}</th><th style={pageStyles.th}>{ui("Draft")}</th><th style={pageStyles.th}>{ui("Expiration attention")}</th><th style={pageStyles.th}>{ui("Requested")}</th><th style={pageStyles.th}>{ui("Open reserved")}</th></tr></thead>
            <tbody>
              {(sourceSummaryQuery.data || []).map((row) => (
                <tr key={`${row.source_type}-${row.source_id || 'none'}-${row.requesting_department || 'none'}-${row.target_department || 'none'}`}>
                  <td style={pageStyles.td}><strong>{formatCode(row.source_type)}</strong>{row.source_id ? <><br /><span style={pageStyles.muted}>{row.source_id}</span></> : null}</td>
                  <td style={pageStyles.td}>{row.requesting_department || ui('Unassigned')} → {row.target_department || ui('Unassigned')}</td>
                  <td style={pageStyles.td}>{formatNumber(row.reservation_count)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.active_reservation_count)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.draft_reservation_count)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.expiration_attention_count)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.requested_quantity_total)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.open_reserved_quantity_total)}</td>
                </tr>
              ))}
              {!sourceSummaryQuery.data?.length ? <tr><td style={pageStyles.td} colSpan={8}>{sourceSummaryQuery.isLoading ? ui('Loading source demand…') : ui('No source demand rows yet.')}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="app-panel" style={pageStyles.card}>
        <OperationalSectionHeader
          iconPath="/alerts"
          title={ui("Allocation conflict queue")}
          description={ui("Active reservation lines where remaining demand or open reservations exceed projected free stock.")}
        />
        <div style={{ ...pageStyles.tableWrap, marginTop: '1rem' }}>
          <table style={pageStyles.table}>
            <thead><tr><th style={pageStyles.th}>{ui("Reservation")}</th><th style={pageStyles.th}>{ui("Product")}</th><th style={pageStyles.th}>{ui("Location")}</th><th style={pageStyles.th}>{ui("Reason")}</th><th style={pageStyles.th}>{ui("Remaining")}</th><th style={pageStyles.th}>{ui("Projected free")}</th><th style={pageStyles.th}>{ui("Conflict qty")}</th><th style={pageStyles.th}></th></tr></thead>
            <tbody>
              {(conflictsQuery.data || []).map((row) => {
                const causesSidebarAttention = reservationConflictAttentionIds.has(row.reservation_id);
                return (
                <tr
                  key={row.reservation_item_id}
                  style={causesSidebarAttention ? sidebarAttentionItemStyle : undefined}
                  data-sidebar-attention-item={causesSidebarAttention ? "true" : undefined}
                >
                  <td style={pageStyles.td}><strong>{row.reservation_number}</strong>{causesSidebarAttention ? <div style={{ marginTop: 6 }}><SidebarAttentionMarker label={ui('Attention required')} /></div> : null}<br /><span style={pageStyles.muted}>{formatCode(row.priority || 'normal')} · {formatCode(row.status)}</span></td>
                  <td style={pageStyles.td}>{row.product_name || row.product_id}</td>
                  <td style={pageStyles.td}>{row.storage_location_name || row.storage_location_id || ui('Any location')}</td>
                  <td style={pageStyles.td}><span style={pageStyles.pill}>{formatCode(row.conflict_reason)}</span></td>
                  <td style={pageStyles.td}>{formatNumber(row.remaining_to_allocate)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.projected_free_quantity)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.conflict_quantity)}</td>
                  <td style={pageStyles.td}>
                    <div style={pageStyles.buttonRow}>
                      <button type="button" style={pageStyles.secondaryButton} onClick={() => handleSelectReservation(row.reservation_id)}>{ui("Open")}</button>
                      {row.source_type !== 'outbound' && row.source_type !== 'procurement_inbound' && permissions.canAllocateInventoryReservations ? <button type="button" style={pageStyles.button} disabled={conflictResolutionMutation.isPending} data-tenant-workflow-action="transfer" onClick={() => { if (window.confirm(`${ui('Allocate currently available stock to')} ${row.reservation_number}?`)) conflictResolutionMutation.mutate({ id: row.reservation_id, action: 'allocate_remaining' }); }}>{ui("Allocate")}</button> : null}
                      {row.source_type !== 'outbound' && permissions.canReleaseInventoryReservations ? <button type="button" style={pageStyles.secondaryButton} disabled={conflictResolutionMutation.isPending} data-tenant-workflow-action="transfer" onClick={() => { if (window.confirm(`${ui('Release the open protected quantity for')} ${row.reservation_number}?`)) conflictResolutionMutation.mutate({ id: row.reservation_id, action: 'release_open' }); }}>{ui("Release")}</button> : null}
                      {row.source_type !== 'outbound' && (permissions.canCancelAnyInventoryReservations || (permissions.canCancelOwnInventoryReservations && currentUserId && row.created_by_user_id === currentUserId)) ? <button type="button" style={pageStyles.dangerButton} disabled={conflictResolutionMutation.isPending} data-tenant-workflow-action="business-cancel" onClick={() => { if (window.confirm(`${ui('Cancel')} ${row.reservation_number} ${ui('to resolve this conflict?')}`)) conflictResolutionMutation.mutate({ id: row.reservation_id, action: 'cancel_reservation' }); }}>{ui("Cancel")}</button> : null}
                    </div>
                  </td>
                </tr>
                );
              })}
              {!conflictsQuery.data?.length ? <tr><td style={pageStyles.td} colSpan={8}>{conflictsQuery.isLoading ? ui('Loading conflicts…') : ui('No allocation conflicts detected.')}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      <section className="app-panel" style={pageStyles.card}>
        <OperationalSectionHeader
          iconPath="/stock"
          title={ui("Projected free stock")}
          description={ui("Current stock minus open reserved quantity. Showing up to 500 stock positions; use the queue Product filter to narrow this table.")}
        />
        <div style={{ ...pageStyles.tableWrap, marginTop: '1rem' }}>
          <table style={pageStyles.table}>
            <thead><tr><th style={pageStyles.th}>{ui("Product")}</th><th style={pageStyles.th}>{ui("Location")}</th><th style={pageStyles.th}>{ui("On hand")}</th><th style={pageStyles.th}>{ui("Reserved")}</th><th style={pageStyles.th}>{ui("Projected free")}</th></tr></thead>
            <tbody>
              {(projectedFreeStockQuery.data || []).slice(0, 50).map((row) => (
                <tr key={`${row.product_id}-${row.storage_location_id || 'none'}`}>
                  <td style={pageStyles.td}>{productById.get(row.product_id)?.name || row.product_id}</td>
                  <td style={pageStyles.td}>{row.storage_location_id ? locationById.get(row.storage_location_id)?.name || row.storage_location_id : '—'}</td>
                  <td style={pageStyles.td}>{formatNumber(row.on_hand_quantity)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.reserved_quantity)}</td>
                  <td style={pageStyles.td}>{formatNumber(row.projected_free_quantity)}</td>
                </tr>
              ))}
              {!projectedFreeStockQuery.data?.length ? <tr><td style={pageStyles.td} colSpan={5}>{projectedFreeStockQuery.isLoading ? ui('Loading projected free stock…') : ui('No projected free stock rows yet.')}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
