import { ShipmentReference, ShipmentStatusBadge, ShipmentDeliveryDate, ShipmentQuantity, ShipmentSupplier } from '../components/ui/ShipmentPresentation';
import { shipmentQuantityLabel, formatShipmentTotal } from '../utils/shipmentPresentation';
import { quantitySubtract, receiptBaseQuantity } from '../utils/inventoryQuantity';
import { resolveShipmentForHandoff } from '../utils/resolveShipmentForHandoff';
import { formatCurrencyAmount, getActiveTenantCurrency, normalizeCurrencyCode } from '../lib/tenantCurrency';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedCurrency, formatLocalizedDate, formatLocalizedNumber } from '../i18n/formatters';
import { getCurrentTenantSessionId } from '../lib/auth';
import { apiRequest, ApiError } from '../lib/api';
import { showTenantActionError, showTenantActionSuccess } from '../lib/actionFeedback';
import { fetchTenantSubscriptionAccess, getTenantFeatureEntitlement } from '../lib/tenantSubscriptionAccess';
import { getCurrentAccessRoleLabel, getRoleCapabilities } from '../lib/permissions';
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
  OperationalWorkspaceTabs
} from '../components/ui/OperationalWorkspace';

/**
 * ============================================================================
 * ShipmentsPage
 * ============================================================================
 *
 * Production-oriented shipment UI for:
 * - creating shipments
 * - selecting and reviewing shipments
 * - adding shipment items
 * - receiving shipment items line-by-line
 * - partial receiving
 * - finalizing fully received shipments
 * - finalizing partially received shipments only when shortages have saved reasons
 * - auto-selecting a shipment when scanner redirects with ?shipmentId=
 * - highlighting and preparing a shipment item when product barcode scan returns
 * - auto-receiving one unit from scanner when a safe storage location is known
 */

type ShipmentSummary = {
  id: string;
  supplier_id: string;
  supplier_name?: string;
  supplier_retired?: boolean;
  delivery_date: string;
  status: 'pending' | 'partial' | 'received' | string;
  qr_code: string;
  po_number?: string | null;
  purchase_order_id?: string | null;
  linked_purchase_order_number?: string | null;
  linked_purchase_order_status?: string | null;
  version: number;
  line_count?: number;
  total_ordered_quantity?: number | string;
  total_received_quantity?: number | string;
};

type ShipmentItem = {
  id: string;
  shipment_id: string;
  product_id: string;
  product_name?: string;
  base_uom?: string | null;
  uom_conversions?: { uom_code: string; factor_to_base: number | string }[];
  product_retired?: boolean;
  quantity: number | string;
  received_quantity?: number | string;
  discrepancy?: number | string;
  discrepancy_reason?: string | null;
  storage_location_id?: string | null;
  storage_location_name?: string | null;
  storage_location_retired?: boolean;
  expiry_date?: string | null;
  lot_number?: string | null;
  batch_number?: string | null;
  manufactured_at?: string | null;
  shortage_quantity?: number | string | null;
  overage_quantity?: number | string | null;
  damaged_quantity?: number | string | null;
  rejected_quantity?: number | string | null;
  quarantine_quantity?: number | string | null;
  unit_cost?: number | string | null;
  unit_cost_currency?: string | null;
  version?: number;
};

type SupplierOption = {
  id: string;
  name: string;
};

type ProductOption = {
  id: string;
  name: string;
  supplier_id?: string | null;
  supplier_name?: string | null;
  barcode?: string | null;
  eligible_supplier_ids?: string[];
};

type StorageLocationOption = {
  id: string;
  name: string;
};

type PurchaseOrderOption = {
  id: string;
  supplier_id: string;
  supplier_name?: string;
  po_number: string;
  status: string;
  expected_delivery_date?: string | null;
  ordered_quantity?: number | string;
  received_quantity?: number | string;
  remaining_quantity?: number | string;
  open_linked_shipment_count?: number | string;
  can_create_shipment?: boolean;
  items?: Array<{
    product_id: string;
    quantity: number | string;
  }>;
};

type ShipmentOptions = {
  suppliers: SupplierOption[];
  products: ProductOption[];
  storage_locations: StorageLocationOption[];
  approved_purchase_orders: PurchaseOrderOption[];
};

type ShipmentFormState = {
  supplier_id: string;
  delivery_date: string;
  po_number: string;
  purchase_order_id: string;
};

type ItemFormState = {
  product_id: string;
  quantity: string;
  unit_cost: string;
  storage_location_id: string;
  lot_number: string;
  batch_number: string;
  expiry_date: string;
  manufactured_at: string;
};

type ReceiveDraft = {
  quantity_received: string;
  uom_code: string;
  serial_numbers: string;
  storage_location_id: string;
  lot_number: string;
  batch_number: string;
  expiry_date: string;
  manufactured_at: string;
  shortage_quantity: string;
  overage_quantity: string;
  damaged_quantity: string;
  rejected_quantity: string;
  quarantine_quantity: string;
  discrepancy_reason: string;
  receiving_note: string;
};

type ReceiveShipmentLineItemPayload = {
  product_id: string;
  quantity_received?: number;
  uom_code?: string;
  serial_numbers?: string[];
  package_id?: string;
  package_count_received?: number;
  storage_location_id: string;
  lot_number?: string | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  manufactured_at?: string | null;
  shortage_quantity?: number;
  overage_quantity?: number;
  damaged_quantity?: number;
  rejected_quantity?: number;
  quarantine_quantity?: number;
  discrepancy_reason?: string | null;
  receiving_note?: string | null;
};

type ReceiveShipmentResponse = {
  message: string;
  status: string;
  purchase_order_id?: string | null;
  linked_purchase_order_receiving_summary?: {
    id: string;
    po_number: string;
    receiving_status: string;
    receiving_percent: number;
    ordered_quantity: number;
    received_quantity: number;
    remaining_quantity: number;
    open_linked_shipment_count: number;
  } | null;
};

type FinalizeShipmentResponse = {
  message: string;
  status: string;
  finalized_with_discrepancies?: boolean;
  total_lines?: number;
  incomplete_line_count?: number;
};

type SendShipmentToSupplierResponse = {
  message?: string;
  shipment_id?: string;
  po_number?: string | null;
  supplier_email?: string | null;
  recipient_email?: string | null;
  pdf_filename?: string;
  qr_filename?: string;
  delivery_method?: string;
  sandbox_capture?: boolean;
  attachments?: Array<{
    filename?: string | null;
    content_type?: string | null;
  }>;
};

type SupplierEmailPreview = {
  recipient_email: string;
  subject: string;
  message?: string | null;
  qr_image_data_uri?: string | null;
  document: {
    document_title: string;
    shipment_id: string;
    linked_purchase_order_id?: string | null;
    po_number?: string | null;
    issue_date?: string | null;
    expected_delivery_date?: string | null;
    delivery_address?: string | null;
    payment_terms?: string | null;
    approved_by?: string | null;
    currency?: string | null;
    show_pricing?: boolean;
    pricing_complete?: boolean | null;
    subtotal?: number | null;
    qr_code: string;
    qr_purpose: string;
    pdf_filename: string;
    buyer: { name: string; address?: string | null; email?: string | null; phone?: string | null; tax_id?: string | null };
    supplier: { name: string; address?: string | null; email?: string | null; phone?: string | null; tax_id?: string | null };
    items: Array<{
      product_id: string;
      product_name: string;
      supplier_sku?: string | null;
      quantity: number | string;
      unit: string;
      unit_price?: number | null;
      line_total?: number | null;
    }>;
  };
};

type ShipmentWorkspaceSection = 'overview' | 'shipments' | 'create' | 'receiving' | 'advanced';

type PendingAutoReceive = {
  itemId: string;
  scannedBarcode: string | null;
  packageId: string | null;
  packageName: string | null;
  packageBarcode: string | null;
  unitsPerPackage: number | null;
  remainingPackagesEstimate: number | null;
  canReceiveOneFullPackage: boolean | null;
  matchSource: string | null;
  barcodeLabelId: string | null;
  labelBarcode: string | null;
  labelLot: string | null;
  labelBatch: string | null;
  labelExpiry: string | null;
  requiresLotTracking: boolean;
  requiresExpiryDate: boolean;
  requiresSerialOnReceipt: boolean;
};

async function fetchShipments(): Promise<ShipmentSummary[]> {
  return apiRequest<ShipmentSummary[]>('/shipments');
}

type ShipmentDetailResponse = {
  shipment: ShipmentSummary;
  summary?: {
    line_count?: number | string;
    total_ordered_quantity?: number | string;
    total_received_quantity?: number | string;
  };
};

async function fetchShipmentById(shipmentId: string): Promise<ShipmentSummary> {
  const payload = await apiRequest<ShipmentDetailResponse>(`/shipments/${shipmentId}`);
  return {
    ...payload.shipment,
    line_count: payload.summary?.line_count === undefined ? payload.shipment.line_count : Number(payload.summary.line_count),
    total_ordered_quantity: payload.summary?.total_ordered_quantity ?? payload.shipment.total_ordered_quantity,
    total_received_quantity: payload.summary?.total_received_quantity ?? payload.shipment.total_received_quantity
  };
}

async function fetchShipmentOptions(): Promise<ShipmentOptions> {
  return apiRequest<ShipmentOptions>('/shipments/options');
}

async function fetchShipmentItems(shipmentId: string): Promise<ShipmentItem[]> {
  return apiRequest<ShipmentItem[]>(`/shipment-items/${shipmentId}`);
}

async function createShipment(input: ShipmentFormState): Promise<ShipmentSummary> {
  return apiRequest<ShipmentSummary>('/shipments', {
    method: 'POST',
    body: JSON.stringify({
      supplier_id: input.supplier_id,
      delivery_date: input.delivery_date,
      po_number: input.po_number.trim() || null,
      purchase_order_id: input.purchase_order_id || null
    })
  });
}

async function updateShipment(input: {
  shipmentId: string;
  version: number;
  form: ShipmentFormState;
}): Promise<ShipmentSummary> {
  return apiRequest<ShipmentSummary>(`/shipments/${input.shipmentId}`, {
    method: 'PATCH',
    headers: {
      'If-Match-Version': String(input.version)
    },
    body: JSON.stringify({
      supplier_id: input.form.supplier_id,
      delivery_date: input.form.delivery_date,
      po_number: input.form.po_number.trim() || null,
      purchase_order_id: input.form.purchase_order_id || null
    })
  });
}

async function deleteShipment(input: {
  shipmentId: string;
  version: number;
}): Promise<{ message?: string }> {
  return apiRequest<{ message?: string }>(`/shipments/${input.shipmentId}`, {
    method: 'DELETE',
    headers: {
      'If-Match-Version': String(input.version)
    }
  });
}

async function addShipmentItem(input: {
  shipment_id: string;
  product_id: string;
  quantity: number;
  unit_cost?: number | null;
  storage_location_id?: string | null;
  lot_number?: string | null;
  batch_number?: string | null;
  expiry_date?: string | null;
  manufactured_at?: string | null;
}): Promise<ShipmentItem> {
  return apiRequest<ShipmentItem>('/shipment-items', {
    method: 'POST',
    body: JSON.stringify({
      shipment_id: input.shipment_id,
      product_id: input.product_id,
      quantity: input.quantity,
      unit_cost: input.unit_cost ?? null,
      storage_location_id: input.storage_location_id || null,
      lot_number: input.lot_number || null,
      batch_number: input.batch_number || null,
      expiry_date: input.expiry_date || null,
      manufactured_at: input.manufactured_at || null
    })
  });
}

async function updateShipmentItem(input: {
  itemId: string;
  version: number;
  quantity: number;
}): Promise<ShipmentItem> {
  return apiRequest<ShipmentItem>(`/shipment-items/${input.itemId}`, {
    method: 'PATCH',
    headers: {
      'If-Match-Version': String(input.version)
    },
    body: JSON.stringify({
      quantity: input.quantity
    })
  });
}

async function deleteShipmentItem(input: {
  itemId: string;
  version: number;
}): Promise<{ message?: string }> {
  return apiRequest<{ message?: string }>(`/shipment-items/${input.itemId}`, {
    method: 'DELETE',
    headers: {
      'If-Match-Version': String(input.version)
    }
  });
}

async function recordReceivingDiscrepancy(input: {
  itemId: string;
  version: number;
  discrepancyReason: string;
}): Promise<ShipmentItem> {
  return apiRequest<ShipmentItem>(`/shipment-items/${input.itemId}/receiving-discrepancy`, {
    method: 'PATCH',
    headers: {
      'If-Match-Version': String(input.version)
    },
    body: JSON.stringify({
      discrepancy_reason: input.discrepancyReason
    }),
    skipMutationFeedback: true
  });
}

async function autoReorderShipments(): Promise<{ message?: string; shipments?: ShipmentSummary[]; created_shipments?: ShipmentSummary[] }> {
  return apiRequest<{ message?: string; shipments?: ShipmentSummary[]; created_shipments?: ShipmentSummary[] }>('/shipments/auto-reorder', {
    method: 'POST',
    body: JSON.stringify({})
  });
}

async function receiveShipmentLine(input: {
  shipmentId: string;
  version: number;
  item: ReceiveShipmentLineItemPayload;
}): Promise<ReceiveShipmentResponse> {
  return apiRequest<ReceiveShipmentResponse>(`/shipments/${input.shipmentId}/receive`, {
    method: 'POST',
    headers: {
      'If-Match-Version': String(input.version)
    },
    body: JSON.stringify({
      items: [input.item]
    }),
    skipMutationFeedback: true
  });
}

async function finalizeShipment(input: {
  shipmentId: string;
  version: number;
}): Promise<FinalizeShipmentResponse> {
  return apiRequest<FinalizeShipmentResponse>(`/shipments/${input.shipmentId}/finalize`, {
    method: 'POST',
    headers: {
      'If-Match-Version': String(input.version)
    },
    body: JSON.stringify({}),
    skipMutationFeedback: true
  });
}

async function previewShipmentSupplierEmail(input: {
  shipmentId: string;
  recipientEmail?: string;
  message?: string;
}): Promise<SupplierEmailPreview> {
  return apiRequest<SupplierEmailPreview>(`/shipments/${input.shipmentId}/supplier-email-preview`, {
    method: 'POST',
    body: JSON.stringify({
      recipient_email: input.recipientEmail?.trim() || null,
      message: input.message?.trim() || null
    })
  });
}

async function sendShipmentToSupplier(input: {
  shipmentId: string;
  recipientEmail: string;
  message?: string;
}): Promise<SendShipmentToSupplierResponse> {
  return apiRequest<SendShipmentToSupplierResponse>(
    `/shipments/${input.shipmentId}/send-to-supplier`,
    {
      method: 'POST',
      body: JSON.stringify({
        recipient_email: input.recipientEmail.trim(),
        message: input.message?.trim() || null,
        confirmed: true
      })
    }
  );
}

function toNumber(value: number | string | null | undefined): number {
  if (typeof value === 'number') return value;
  if (typeof value === 'string' && value.trim() !== '') return Number(value);
  return 0;
}

function formatCurrency(value: number | string | null | undefined, currency?: string | null): string {
  return formatCurrencyAmount(value, currency, 4);
}

function clampPercentage(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function emptyShipmentForm(): ShipmentFormState {
  return {
    supplier_id: '',
    delivery_date: '',
    po_number: '',
    purchase_order_id: ''
  };
}

function emptyItemForm(): ItemFormState {
  return {
    product_id: '',
    quantity: '1',
    unit_cost: '',
    storage_location_id: '',
    lot_number: '',
    batch_number: '',
    expiry_date: '',
    manufactured_at: ''
  };
}

function makeDefaultReceiveDraft(item: ShipmentItem): ReceiveDraft {
  const ordered = toNumber(item.quantity);
  const received = toNumber(item.received_quantity);
  const remaining = Math.max(quantitySubtract(ordered, received), 0);

  return {
    quantity_received: remaining > 0 ? String(remaining) : '0',
    uom_code: '',
    serial_numbers: '',
    storage_location_id: item.storage_location_id || '',
    lot_number: item.lot_number || '',
    batch_number: item.batch_number || '',
    expiry_date: item.expiry_date ? String(item.expiry_date).slice(0, 10) : '',
    manufactured_at: item.manufactured_at ? String(item.manufactured_at).slice(0, 10) : '',
    shortage_quantity: '0',
    overage_quantity: '0',
    damaged_quantity: '0',
    rejected_quantity: '0',
    quarantine_quantity: '0',
    discrepancy_reason: item.discrepancy_reason || '',
    receiving_note: ''
  };
}

function formatShipmentStatus(status: string | null | undefined): string {
  if (!status) return '-';

  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function statusBadgeStyle(status: string): CSSProperties {
  if (status === 'received') {
    return {
      ...styles.badgeBase,
      background: '#dcfce7',
      color: '#166534'
    };
  }

  if (status === 'partial') {
    return {
      ...styles.badgeBase,
      background: '#fef3c7',
      color: '#92400e'
    };
  }

  return {
    ...styles.badgeBase,
    background: '#dbeafe',
    color: '#1d4ed8'
  };
}

function useIsMobile(breakpoint = 1024): boolean {
  const [isMobile, setIsMobile] = useState(() => window.innerWidth <= breakpoint);

  useEffect(() => {
    const handler = () => setIsMobile(window.innerWidth <= breakpoint);
    window.addEventListener('resize', handler);
    return () => window.removeEventListener('resize', handler);
  }, [breakpoint]);

  return isMobile;
}

export default function ShipmentsPage() {
  const queryClient = useQueryClient();
  const { locale, ui } = useAppTranslation();

  const {
    canManageShipments,
    canManageShipmentItems,
    canViewShipmentItems,
    canSendShipments,
    canReceiveShipments,
    canFinalizeShipments,
    canAutoReorderShipments,
    canViewPurchaseOrders
  } = getRoleCapabilities();
  const shipmentAttentionItemsQuery = useOperationalAttentionItems('shipments', canReceiveShipments || canFinalizeShipments);
  const shipmentAttentionIds = shipmentAttentionItemsQuery.attentionIds;
  const accessRoleLabel = getCurrentAccessRoleLabel();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const agentHandoff = searchParams.getAll('source').includes('stock-agent');
  const purchaseOrderHandoffShipmentId = !agentHandoff && searchParams.get('source') === 'purchase-order'
    ? (searchParams.get('shipmentId') || '')
    : '';
  const dashboardHandoffShipmentId = !agentHandoff && searchParams.get('source') === 'dashboard'
    ? (searchParams.get('shipmentId') || '')
    : '';
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const isMobile = useIsMobile();

  const formatShipmentDate = (value: string | null | undefined): string => {
    if (!value) return '-';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return formatLocalizedDate(date, locale);
  };

  const formatShipmentNumber = (
    value: number | string | null | undefined,
    maximumFractionDigits = 2
  ): string =>
    formatLocalizedNumber(toNumber(value), locale, { maximumFractionDigits });

  const shipmentStatusLabel = (status: string | null | undefined): string => {
    if (!status) return '-';
    if (status === 'pending') return ui('Pending');
    if (status === 'partial') return ui('Partial');
    if (status === 'received') return ui('Received');
    return formatShipmentStatus(status);
  };

  const formatShipmentQuantity = (value: number | string | null | undefined): string =>
    formatLocalizedNumber(toNumber(value), locale, { maximumFractionDigits: 10 });

  const formatShipmentCurrency = (value: number | string | null | undefined, currency?: string | null): string => {
    if (value === null || value === undefined || value === '') return '-';
    const amount = Number(value);
    if (!Number.isFinite(amount)) return String(value);
    try {
      return formatLocalizedCurrency(amount, normalizeCurrencyCode(currency || getActiveTenantCurrency()), locale, { maximumFractionDigits: 4 });
    } catch {
      return formatCurrency(value, currency);
    }
  };

  const [workspaceSection, setWorkspaceSection] = useState<ShipmentWorkspaceSection>('overview');
  const [selectedShipmentId, setSelectedShipmentId] = useState('');
  const [highlightedItemId, setHighlightedItemId] = useState('');
  const [shipmentSearch, setShipmentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [shipmentPageSize, setShipmentPageSize] = useState(25);
  const [shipmentPage, setShipmentPage] = useState(1);
  const [selectedScannerLocationId, setSelectedScannerLocationId] = useState('');

  const [shipmentForm, setShipmentForm] = useState<ShipmentFormState>(emptyShipmentForm());
  const [itemForm, setItemForm] = useState<ItemFormState>(emptyItemForm());
  const [editingShipment, setEditingShipment] = useState(false);
  const [editShipmentForm, setEditShipmentForm] = useState<ShipmentFormState>(emptyShipmentForm());
  const [itemEditDrafts, setItemEditDrafts] = useState<Record<string, string>>({});
  const [receiveDrafts, setReceiveDrafts] = useState<Record<string, ReceiveDraft>>({});
  const [pendingAutoReceive, setPendingAutoReceive] = useState<PendingAutoReceive | null>(null);
  const autoReceiveAttemptKeyRef = useRef<string>('');
  const purchaseOrderHandoffRef = useRef<string>('');
  const dashboardHandoffRef = useRef<string>('');

  const focusShipmentDetail = useCallback((behavior: ScrollBehavior = 'smooth') => {
    window.requestAnimationFrame(() => {
      const detail = document.getElementById('shipments-detail');
      if (!detail) return;
      detail.scrollIntoView({ behavior, block: 'start' });
      detail.focus({ preventScroll: true });
    });
  }, []);

  const [pageMessage, setPageMessage] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [supplierEmailPreview, setSupplierEmailPreview] = useState<SupplierEmailPreview | null>(null);
  const [supplierEmailRecipient, setSupplierEmailRecipient] = useState('');
  const [supplierEmailMessage, setSupplierEmailMessage] = useState('');

  const shipmentsQuery = useQuery({
    queryKey: ['shipments'],
    queryFn: fetchShipments
  });

  const shipmentOptionsQuery = useQuery({
    queryKey: ['shipments', 'options'],
    queryFn: fetchShipmentOptions
  });

  const subscriptionAccessQuery = useQuery({
    queryKey: ['tenant-subscription-access', 'shipments-purchase-orders'],
    queryFn: fetchTenantSubscriptionAccess,
    enabled: canViewPurchaseOrders
  });
  const purchaseOrdersEntitlement = getTenantFeatureEntitlement(subscriptionAccessQuery.data, 'purchase_orders');
  const purchaseOrdersEntitled = purchaseOrdersEntitlement ? purchaseOrdersEntitlement.allowed : true;
  const purchaseOrdersFeatureReady = Boolean(subscriptionAccessQuery.data) && purchaseOrdersEntitled;

  const shipmentItemsQuery = useQuery({
    queryKey: ['shipment-items', selectedShipmentId],
    queryFn: () => fetchShipmentItems(selectedShipmentId),
    enabled: Boolean(selectedShipmentId) && canViewShipmentItems
  });

  const createShipmentMutation = useMutation({
    mutationFn: createShipment,
    onSuccess: async (shipment) => {
      setShipmentForm(emptyShipmentForm());
      setSelectedShipmentId(shipment.id);
      setReceiveDrafts({});
      setHighlightedItemId('');
      setPendingAutoReceive(null);
      setSelectedScannerLocationId('');
      autoReceiveAttemptKeyRef.current = '';
      setPageError(null);
      setPageMessage(null);

      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setPageError(error.message);
      } else {
        setPageError(ui('Failed to create shipment.'));
      }
      setPageMessage(null);
    }
  });

  const addShipmentItemMutation = useMutation({
    mutationFn: addShipmentItem,
    onSuccess: async () => {
      setItemForm(emptyItemForm());
      setPageError(null);
      setPageMessage(null);

      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.refetchQueries({ queryKey: ['shipment-items', selectedShipmentId] });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setPageError(error.message);
      } else {
        setPageError(ui('Failed to add shipment item.'));
      }
      setPageMessage(null);
    }
  });

  const updateShipmentMutation = useMutation({
    mutationFn: updateShipment,
    onSuccess: async (shipment) => {
      setEditingShipment(false);
      setPageError(null);
      setPageMessage(ui('Shipment updated successfully.'));
      setSelectedShipmentId(shipment.id);
      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (error) => {
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to update shipment.'));
    }
  });

  const deleteShipmentMutation = useMutation({
    mutationFn: deleteShipment,
    onSuccess: async (result) => {
      setSelectedShipmentId('');
      setReceiveDrafts({});
      setItemEditDrafts({});
      setEditingShipment(false);
      setHighlightedItemId('');
      setPendingAutoReceive(null);
      autoReceiveAttemptKeyRef.current = '';
      setPageError(null);
      setPageMessage(result.message || ui('Shipment deleted successfully.'));
      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (error) => {
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to delete shipment.'));
    }
  });

  const updateShipmentItemMutation = useMutation({
    mutationFn: updateShipmentItem,
    onSuccess: async () => {
      setPageError(null);
      setPageMessage(ui('Shipment item updated successfully.'));
      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.refetchQueries({ queryKey: ['shipment-items', selectedShipmentId] });
    },
    onError: (error) => {
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to update shipment item.'));
    }
  });

  const deleteShipmentItemMutation = useMutation({
    mutationFn: deleteShipmentItem,
    onSuccess: async (result) => {
      setPageError(null);
      setPageMessage(result.message || ui('Shipment item deleted successfully.'));
      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.refetchQueries({ queryKey: ['shipment-items', selectedShipmentId] });
    },
    onError: (error) => {
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to delete shipment item.'));
    }
  });

  const recordReceivingDiscrepancyMutation = useMutation({
    mutationFn: recordReceivingDiscrepancy,
    onSuccess: async () => {
      setPageError(null);
      setPageMessage(ui('Shortage reason saved. This incomplete line can now be finalized as a documented discrepancy.'));
      await queryClient.refetchQueries({ queryKey: ['shipment-items', selectedShipmentId] });
      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      // Shipment lifecycle changes can affect sidebar, tab, and record attention.
      // Refresh the server-derived signals; do not hide warnings by status alone.
      await queryClient.invalidateQueries({ queryKey: ['tenant-sidebar', 'operational-navigation-attention'] });
    },
    onError: (error) => {
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to save shortage reason.'));
    }
  });

  const autoReorderShipmentMutation = useMutation({
    mutationFn: autoReorderShipments,
    onSuccess: async (result) => {
      const createdCount = result.created_shipments?.length ?? result.shipments?.length ?? 0;
      setPageError(null);
      setPageMessage(result.message || ui('Auto reorder completed. {count} shipment(s) created.').replace('{count}', formatShipmentNumber(createdCount, 0)));
      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-low-stock'] });
    },
    onError: (error) => {
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to run shipment auto reorder.'));
    }
  });

  const receiveShipmentMutation = useMutation({
    mutationFn: receiveShipmentLine,
    onSuccess: async (data, variables) => {
      setPageError(null);

      const matchedItem = shipmentItems.find((item) => item.shipment_id === variables.shipmentId && item.product_id === variables.item.product_id);
      const quantityLabel = variables.item.package_count_received
        ? ui('{count} package(s)').replace('{count}', formatShipmentQuantity(variables.item.package_count_received))
        : formatShipmentQuantity(variables.item.quantity_received ?? 0);
      const productLabel = matchedItem?.product_name || matchedItem?.product_id || variables.item.product_id;

      const poSummary = data.linked_purchase_order_receiving_summary;
      const poProgressLabel = poSummary
        ? ` ${ui('PO progress: {received} / {ordered} received.')
            .replace('{received}', formatShipmentQuantity(poSummary.received_quantity))
            .replace('{ordered}', formatShipmentQuantity(poSummary.ordered_quantity))}`
        : '';

      // FT165-UX-01: Receiving takes place far below the inline page banner.
      // Preserve the banner for history, but also show the existing fixed-position
      // tenant success toast at the moment the backend confirms the receipt.
      // The receive request opts out of generic API mutation feedback, so this
      // operation-specific message does not produce a duplicate toast.
      const receiptMessage = ui('✔ {product} +{quantity} received into stock.{poProgress}')
        .replace('{product}', productLabel)
        .replace('{quantity}', quantityLabel)
        .replace('{poProgress}', poProgressLabel);
      setPageMessage(receiptMessage);
      showTenantActionSuccess(receiptMessage);

      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      // Shipment lifecycle changes can affect sidebar, tab, and record attention.
      // Refresh the server-derived signals; do not hide warnings by status alone.
      await queryClient.invalidateQueries({ queryKey: ['tenant-sidebar', 'operational-navigation-attention'] });
      await queryClient.refetchQueries({ queryKey: ['shipment-items', variables.shipmentId] });
      if (matchedItem) setReceiveDrafts((current) => {
        const next = { ...current };
        delete next[matchedItem.id];
        return next;
      });

      const linkedPurchaseOrderId = data.purchase_order_id || selectedShipment?.purchase_order_id;
      if (linkedPurchaseOrderId) {
        await queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
        await queryClient.invalidateQueries({ queryKey: ['purchase-order', linkedPurchaseOrderId] });
      }

      await queryClient.invalidateQueries({ queryKey: ['stock'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (error) => {
      const receiveErrorMessage = error instanceof ApiError
        ? error.message
        : ui('Failed to receive shipment item.');
      setPageError(receiveErrorMessage);
      showTenantActionError(receiveErrorMessage);
      setPageMessage(null);
    }
  });

  const finalizeShipmentMutation = useMutation({
    mutationFn: finalizeShipment,
    onSuccess: async (data) => {
      setPageError(null);
      setPageMessage(
        data.finalized_with_discrepancies
          ? ui('✔ Shipment finalized with {count} documented receiving discrepancy line(s).')
              .replace('{count}', formatShipmentNumber(data.incomplete_line_count ?? 0, 0))
          : ui('✔ Shipment finalized and locked for receiving.')
      );

      await queryClient.refetchQueries({ queryKey: ['shipments'] });
      // Shipment lifecycle changes can affect sidebar, tab, and record attention.
      // Refresh the server-derived signals; do not hide warnings by status alone.
      await queryClient.invalidateQueries({ queryKey: ['tenant-sidebar', 'operational-navigation-attention'] });
      await queryClient.refetchQueries({ queryKey: ['shipment-items', selectedShipmentId] });

      if (selectedShipment?.purchase_order_id) {
        await queryClient.invalidateQueries({ queryKey: ['purchase-orders'] });
        await queryClient.invalidateQueries({ queryKey: ['purchase-order', selectedShipment.purchase_order_id] });
      }

      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['alerts'] });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        setPageError(error.message);
      } else {
        setPageError(ui('Failed to finalize shipment.'));
      }
      setPageMessage(null);
    }
  });

  const previewShipmentSupplierEmailMutation = useMutation({
    mutationFn: previewShipmentSupplierEmail,
    onSuccess: (preview) => {
      setSupplierEmailPreview(preview);
      setSupplierEmailRecipient(preview.recipient_email || '');
      setSupplierEmailMessage(preview.message || '');
      setPageError(null);
      setPageMessage(null);
    },
    onError: (error) => {
      setSupplierEmailPreview(null);
      setPageMessage(null);
      setPageError(error instanceof ApiError ? error.message : ui('Failed to prepare supplier email preview.'));
    }
  });

  const sendShipmentToSupplierMutation = useMutation({
    mutationFn: sendShipmentToSupplier,
    onSuccess: async (data) => {
      const recipientEmail = data.recipient_email || data.supplier_email || ui('supplier');
      const poLabel = data.po_number ? ui(' for PO {po}').replace('{po}', data.po_number) : '';
      const attachmentNames =
        data.attachments
          ?.map((attachment) => attachment.filename)
          .filter((filename): filename is string => Boolean(filename)) ?? [];

      const attachmentLabel = attachmentNames.length > 0
        ? ui(' Attachments: {attachments}.').replace('{attachments}', attachmentNames.join(', '))
        : ui(' QR information was included by the backend when available.');
      const fallbackMessage = data.sandbox_capture
        ? ui('✔ Purchase order test email{poLabel} captured in Mailtrap Sandbox for {recipient}.{attachmentLabel}')
            .replace('{poLabel}', poLabel)
            .replace('{recipient}', recipientEmail)
            .replace('{attachmentLabel}', attachmentLabel)
        : ui('✔ Purchase order{poLabel} emailed to {recipient}.{attachmentLabel}')
            .replace('{poLabel}', poLabel)
            .replace('{recipient}', recipientEmail)
            .replace('{attachmentLabel}', attachmentLabel);

      setPageError(null);
      setPageMessage(data.message || fallbackMessage);
      setSupplierEmailPreview(null);
      setSupplierEmailRecipient('');
      setSupplierEmailMessage('');

      await queryClient.refetchQueries({ queryKey: ['shipments'] });
    },
    onError: (error) => {
      if (error instanceof ApiError) {
        if (error.code === 'EMAIL_NOT_CONFIGURED') {
          setPageError(ui('Supplier email is not configured on this server. The shipment was not changed; continue receiving/finalizing manually or configure backend email settings before using supplier email.'));
        } else {
          setPageError(error.message);
        }
      } else {
        setPageError(ui('Failed to email shipment to supplier.'));
      }
      setPageMessage(null);
    }
  });

  const shipments = useMemo(() => shipmentsQuery.data ?? [], [shipmentsQuery.data]);
  const shipmentSummary = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return shipments.reduce(
      (summary, shipment) => {
        summary.total += 1;
        if (shipment.status === 'pending') summary.pending += 1;
        if (shipment.status === 'partial') summary.partial += 1;
        if (shipment.status === 'received') summary.received += 1;

        if (shipment.status !== 'received' && shipment.delivery_date) {
          const deliveryDate = new Date(`${shipment.delivery_date.slice(0, 10)}T00:00:00`);
          if (!Number.isNaN(deliveryDate.getTime()) && deliveryDate < today) {
            summary.overdue += 1;
          }
        }

        return summary;
      },
      { total: 0, pending: 0, partial: 0, received: 0, overdue: 0 }
    );
  }, [shipments]);
  const shipmentItems = useMemo(() => shipmentItemsQuery.data ?? [], [shipmentItemsQuery.data]);
  const suppliers = useMemo(
    () => shipmentOptionsQuery.data?.suppliers ?? [],
    [shipmentOptionsQuery.data]
  );
  const products = useMemo(
    () => shipmentOptionsQuery.data?.products ?? [],
    [shipmentOptionsQuery.data]
  );
  const storageLocations = useMemo(
    () => shipmentOptionsQuery.data?.storage_locations ?? [],
    [shipmentOptionsQuery.data]
  );
  const approvedPurchaseOrders = useMemo(
    () => purchaseOrdersFeatureReady ? shipmentOptionsQuery.data?.approved_purchase_orders ?? [] : [],
    [purchaseOrdersFeatureReady, shipmentOptionsQuery.data]
  );
  const linkablePurchaseOrders = useMemo(() => {
    if (!shipmentForm.supplier_id) return [];
    return approvedPurchaseOrders.filter((order) => order.supplier_id === shipmentForm.supplier_id && order.can_create_shipment !== false);
  }, [approvedPurchaseOrders, shipmentForm.supplier_id]);
  const editLinkablePurchaseOrders = useMemo(() => {
    if (!editShipmentForm.supplier_id) return [];
    return approvedPurchaseOrders.filter((order) =>
      order.supplier_id === editShipmentForm.supplier_id &&
      (order.can_create_shipment !== false || order.id === editShipmentForm.purchase_order_id)
    );
  }, [approvedPurchaseOrders, editShipmentForm.purchase_order_id, editShipmentForm.supplier_id]);

  const selectedShipment =
    shipments.find((shipment) => shipment.id === selectedShipmentId) ?? null;
  const selectedShipmentIsPending = selectedShipment?.status === 'pending';

  useEffect(() => {
    if (!selectedShipment) {
      setEditingShipment(false);
      setEditShipmentForm(emptyShipmentForm());
      return;
    }

    setEditShipmentForm({
      supplier_id: selectedShipment.supplier_id || '',
      delivery_date: selectedShipment.delivery_date ? selectedShipment.delivery_date.slice(0, 10) : '',
      po_number: selectedShipment.po_number || '',
      purchase_order_id: selectedShipment.purchase_order_id || ''
    });
    setEditingShipment(false);
  }, [selectedShipment]);

  useEffect(() => {
    setItemEditDrafts(
      Object.fromEntries(shipmentItems.map((item) => [item.id, String(toNumber(item.quantity) || '')]))
    );
  }, [shipmentItems]);

  const shipmentProductOptions = useMemo(() => {
    const allProducts = products;

    if (!selectedShipment) {
      return allProducts;
    }

    const linkedPurchaseOrder = approvedPurchaseOrders.find(
      (order) => order.id === selectedShipment.purchase_order_id
    );
    const linkedProductIds = linkedPurchaseOrder
      ? new Set((linkedPurchaseOrder.items ?? []).map((item) => item.product_id))
      : null;

    return allProducts.filter((product) => {
      if (linkedProductIds) {
        return linkedProductIds.has(product.id);
      }

      if (product.eligible_supplier_ids) {
        return product.eligible_supplier_ids.includes(selectedShipment.supplier_id);
      }

      return !product.supplier_id || product.supplier_id === selectedShipment.supplier_id;
    });
  }, [approvedPurchaseOrders, products, selectedShipment]);

  const selectedShipmentOrderedTotal = shipmentItems.reduce(
    (sum, item) => sum + toNumber(item.quantity),
    0
  );
  const selectedShipmentReceivedTotal = shipmentItems.reduce(
    (sum, item) => sum + toNumber(item.received_quantity),
    0
  );
  const selectedShipmentRemainingTotal = Math.max(
    selectedShipmentOrderedTotal - selectedShipmentReceivedTotal,
    0
  );
  const selectedShipmentProgress = clampPercentage(
    selectedShipmentOrderedTotal > 0
      ? (selectedShipmentReceivedTotal / selectedShipmentOrderedTotal) * 100
      : 0
  );

  const incompleteShipmentLines = shipmentItems.filter((item) => {
    const ordered = toNumber(item.quantity);
    const received = toNumber(item.received_quantity);
    return received < ordered;
  });

  const incompleteShipmentLinesWithoutReason = incompleteShipmentLines.filter((item) => {
    const persistedReason = typeof item.discrepancy_reason === 'string'
      ? item.discrepancy_reason.trim()
      : '';

    return !persistedReason;
  });

  const canFinalizeSelectedShipment =
    Boolean(selectedShipment) &&
    selectedShipment?.status !== 'received' &&
    shipmentItems.length > 0 &&
    incompleteShipmentLinesWithoutReason.length === 0;

  const finalizeReadinessMessage =
    !selectedShipment
      ? ui('Select a shipment first.')
      : !canViewShipmentItems
        ? ui('Shipment item read permission is required to review finalization readiness.')
      : selectedShipment.status === 'received'
        ? ui('Shipment already finalized.')
        : shipmentItems.length === 0
          ? ui('Add shipment items before finalizing.')
          : incompleteShipmentLinesWithoutReason.length > 0
            ? ui('{count} incomplete line(s) need a saved discrepancy reason before finalization.')
                .replace('{count}', formatShipmentNumber(incompleteShipmentLinesWithoutReason.length, 0))
            : incompleteShipmentLines.length > 0
              ? ui('{count} incomplete line(s) have documented shortage reasons and can be finalized as discrepancies.')
                  .replace('{count}', formatShipmentNumber(incompleteShipmentLines.length, 0))
              : ui('All lines are fully received and ready to finalize.');

  const selectedScannerLocationName =
    storageLocations.find((location) => location.id === selectedScannerLocationId)?.name ?? '';
  const hasStorageLocations = storageLocations.length > 0;
  const hasShipmentItems = shipmentItems.length > 0;
  const hasRemainingQuantity = selectedShipmentRemainingTotal > 0;
  const scannerReceivingBlockedReason =
    !canReceiveShipments
      ? ui('Shipment receive permission is required.')
      : !selectedShipment
        ? ui('Select a shipment first.')
        : selectedShipment.status === 'received'
          ? ui('This shipment is already finalized.')
          : !hasShipmentItems
            ? ui('Add at least one shipment item before scanning.')
            : !hasRemainingQuantity
              ? ui('All shipment items are already fully received.')
              : !selectedScannerLocationId
                ? ui('Select a default scan location first.')
                : null;
  const scannerReceivingReady = scannerReceivingBlockedReason === null;
  const shipmentWorkflowSteps = [
    {
      label: ui('1. Select Shipment'),
      detail: selectedShipment ? ui('Shipment selected and ready for receiving.') : ui('Choose the inbound shipment you want to process.'),
      complete: Boolean(selectedShipment)
    },
    {
      label: ui('2. Set Scan Location'),
      detail: selectedScannerLocationId
        ? ui('Scanning into {location}.').replace('{location}', selectedScannerLocationName)
        : hasStorageLocations
          ? ui('Choose the default storage location before scanning.')
          : ui('Create a storage location before receiving or scanning.'),
      complete: Boolean(selectedScannerLocationId)
    },
    {
      label: ui('3. Receive Items'),
      detail: !canViewShipmentItems
        ? ui('Shipment item details are hidden for this role.')
        : shipmentItemsQuery.isError
          ? ui('Shipment lines could not be loaded. Refresh the page before receiving or finalizing.')
          : hasShipmentItems
            ? hasRemainingQuantity
              ? ui('Receive lines manually or through the receiving barcode scanner.')
              : ui('All current shipment lines are fully received.')
            : ui('Add shipment items before receiving inventory.'),
      complete: canViewShipmentItems && !shipmentItemsQuery.isError && hasShipmentItems && !hasRemainingQuantity
    },
    {
      label: ui('4. Finalize Shipment'),
      detail: finalizeReadinessMessage,
      complete: selectedShipment?.status === 'received'
    }
  ];

  const filteredShipments = useMemo(() => {
    const search = shipmentSearch.trim().toLowerCase();

    const statusPriority: Record<string, number> = {
      partial: 0,
      pending: 1,
      received: 2
    };

    return shipments
      .filter((shipment) => {
        const matchesStatus = statusFilter ? shipment.status === statusFilter : true;

        const haystack = [
          shipment.id,
          shipment.po_number,
          shipment.linked_purchase_order_number,
          shipment.purchase_order_id,
          shipment.qr_code,
          shipment.supplier_name,
          shipment.supplier_id,
          shipment.status,
          shipment.delivery_date
        ]
          .map((value) => String(value ?? '').toLowerCase())
          .join(' ');

        const matchesSearch = search ? haystack.includes(search) : true;

        return matchesStatus && matchesSearch;
      })
      .sort((left, right) =>
        (statusPriority[left.status] ?? 99) - (statusPriority[right.status] ?? 99)
      );
  }, [shipments, shipmentSearch, statusFilter]);

  const shipmentPageCount = Math.max(1, Math.ceil(filteredShipments.length / shipmentPageSize));
  const safeShipmentPage = Math.min(shipmentPage, shipmentPageCount);
  const pagedShipments = useMemo(() => {
    const start = (safeShipmentPage - 1) * shipmentPageSize;
    return filteredShipments.slice(start, start + shipmentPageSize);
  }, [filteredShipments, safeShipmentPage, shipmentPageSize]);

  useEffect(() => {
    setShipmentPage(1);
  }, [shipmentSearch, statusFilter, shipmentPageSize]);

  useEffect(() => {
    if (shipmentPage > shipmentPageCount) {
      setShipmentPage(shipmentPageCount);
    }
  }, [shipmentPage, shipmentPageCount]);

  // Private history and local results open an exact read-only source.
  // Never feed an assistant link (even a malformed one) to scanner logic.
  useEffect(() => {
    if (!agentHandoff) return;
    let cancelled = false;
    const session = getCurrentTenantSessionId();
    const shipmentId = searchParams.get('shipmentId') ?? '';
    const lineId = searchParams.get('agentLineId') ?? '';
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    const current = () => !cancelled && session === getCurrentTenantSessionId();
    setPendingAutoReceive(null);
    setSelectedScannerLocationId('');
    autoReceiveAttemptKeyRef.current = '';
    setPageMessage(null);
    setPageError(null);
    setSelectedShipmentId('');
    setHighlightedItemId('');
    const openSource = async () => {
      try {
        if (!session || !canViewShipmentItems || !uuid.test(shipmentId) || !uuid.test(lineId)) throw new Error();
        const [shipment, items] = await Promise.all([fetchShipmentById(shipmentId), fetchShipmentItems(shipmentId)]);
        if (!current()) return;
        if (shipment.id !== shipmentId || !Array.isArray(items) ||
          items.some(item => item.shipment_id !== shipmentId) || items.filter(item => item.id === lineId).length !== 1) throw new Error();
        queryClient.setQueryData<ShipmentSummary[]>(['shipments'], list =>
          [shipment, ...(list ?? []).filter(item => item.id !== shipmentId)]);
        queryClient.setQueryData(['shipment-items', shipmentId], items);
        setWorkspaceSection('receiving');
        setReceiveDrafts({});
        setSelectedShipmentId(shipmentId);
        // The scanner highlight also pre-fills a receiving draft. Only focus the source here.
        // Consume all handoff fields together. No residual scanner parameters.
        setSearchParams({}, { replace: true });
        window.requestAnimationFrame(() => {
          if (getCurrentTenantSessionId() !== session) return;
          const item = document.getElementById('shipment-line-' + lineId);
          (item ?? document.getElementById('shipments-detail'))?.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      } catch {
        if (current()) setPageError(uiRef.current('Failed to open shipment.'));
      }
    };
    void openSource();
    return () => { cancelled = true; };
  }, [agentHandoff, searchParams, canViewShipmentItems, queryClient, setSearchParams]);

  useEffect(() => {
    if (!purchaseOrderHandoffShipmentId) {
      return;
    }

    if (purchaseOrderHandoffRef.current === purchaseOrderHandoffShipmentId) {
      return;
    }

    purchaseOrderHandoffRef.current = purchaseOrderHandoffShipmentId;
    setWorkspaceSection('receiving');
    setPageError(null);
    setPageMessage(null);
    window.requestAnimationFrame(() => {
      document.getElementById('shipments-detail')?.scrollIntoView({ behavior: 'auto', block: 'start' });
    });

    // v3.49.117: A PO-created shipment must open by its own id. Do not depend on
    // the possibly stale shipment-list cache, and do not route it through scanner
    // handoff logic.
    let cancelled = false;

    const openPurchaseOrderShipment = async () => {
      try {
        const shipment = await fetchShipmentById(purchaseOrderHandoffShipmentId);
        if (cancelled) return;

        queryClient.setQueryData<ShipmentSummary[]>(['shipments'], (current) => {
          const existing = current ?? [];
          const withoutCurrent = existing.filter((item) => item.id !== shipment.id);
          return [shipment, ...withoutCurrent];
        });

        setSelectedShipmentId(shipment.id);
        setReceiveDrafts({});
        setHighlightedItemId('');
        setPendingAutoReceive(null);
        setSelectedScannerLocationId('');
        autoReceiveAttemptKeyRef.current = '';

        const nextParams = new URLSearchParams(window.location.search);
        nextParams.delete('shipmentId');
        nextParams.delete('source');
        setSearchParams(nextParams, { replace: true });

        window.requestAnimationFrame(() => {
          document.getElementById('shipments-detail')?.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      } catch (error) {
        if (cancelled) return;
        purchaseOrderHandoffRef.current = '';
        setPageError(error instanceof ApiError ? error.message : uiRef.current('Failed to open shipment.'));
      }
    };

    void openPurchaseOrderShipment();

    return () => {
      cancelled = true;
    };
  }, [purchaseOrderHandoffShipmentId, queryClient, setSearchParams]);

  useEffect(() => {
    if (!dashboardHandoffShipmentId) return;
    if (dashboardHandoffRef.current === dashboardHandoffShipmentId) return;

    dashboardHandoffRef.current = dashboardHandoffShipmentId;
    setWorkspaceSection('receiving');
    setPageError(null);
    setPageMessage(null);

    let cancelled = false;

    const openDashboardShipment = async () => {
      try {
        const shipment = await fetchShipmentById(dashboardHandoffShipmentId);
        if (cancelled) return;

        queryClient.setQueryData<ShipmentSummary[]>(['shipments'], (current) => {
          const existing = current ?? [];
          const withoutCurrent = existing.filter((item) => item.id !== shipment.id);
          return [shipment, ...withoutCurrent];
        });

        setSelectedShipmentId(shipment.id);
        setReceiveDrafts({});
        setHighlightedItemId('');
        setPendingAutoReceive(null);
        setSelectedScannerLocationId('');
        autoReceiveAttemptKeyRef.current = '';
        setPageMessage(uiRef.current('Shipment opened from Dashboard.'));

        const nextParams = new URLSearchParams(window.location.search);
        nextParams.delete('shipmentId');
        nextParams.delete('source');
        setSearchParams(nextParams, { replace: true });

        window.requestAnimationFrame(() => {
          document.getElementById('shipments-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      } catch (error) {
        if (cancelled) return;
        dashboardHandoffRef.current = '';
        setPageError(error instanceof ApiError ? error.message : uiRef.current('Failed to open shipment.'));
      }
    };

    void openDashboardShipment();
    return () => { cancelled = true; };
  }, [dashboardHandoffShipmentId, queryClient, setSearchParams]);


  // A scanner QR can reference a valid shipment missing from the registry list
  // (for example, after an archive/filter change or a failed list request).
  // Open it by its own id, like PO and Dashboard handoffs, without receiving stock.
  useEffect(() => {
    const shipmentId = searchParams.get('shipmentId');
    const source = searchParams.get('source');
    if (agentHandoff || !shipmentId || source === 'purchase-order' || source === 'dashboard') return;
    if (shipments.some((shipment) => shipment.id === shipmentId)) return;
    // Let the ordinary registry request complete first to avoid an extra read.
    if (shipmentsQuery.isPending) return;

    let cancelled = false;
    void resolveShipmentForHandoff(shipmentId, shipments, fetchShipmentById)
      .then(({ shipment }) => {
        if (cancelled) return;
        queryClient.setQueryData<ShipmentSummary[]>(['shipments'], (current) => {
          if (current?.some((item) => item.id === shipment.id)) return current;
          return [shipment, ...(current ?? [])];
        });
        // The existing scanner handoff effect below now selects the resolved
        // shipment and processes scanner fields exactly once.
      })
      .catch((error) => {
        if (cancelled) return;
        setPageMessage(null);
        setPageError(error instanceof ApiError ? error.message : uiRef.current('Failed to open shipment.'));
      });
    return () => { cancelled = true; };
  }, [agentHandoff, shipments, shipmentsQuery.isPending, searchParams, queryClient]);

  useEffect(() => {
    const shipmentIdFromQuery = searchParams.get('shipmentId');

    // Purchase-order and Dashboard handoffs have their own source-aware direct-open paths above.
    // This effect is reserved for scanner/barcode navigation only.
    if (agentHandoff || searchParams.get('source') === 'purchase-order' || searchParams.get('source') === 'dashboard') {
      return;
    }

    if (!shipmentIdFromQuery) {
      return;
    }

    const matchedShipment = shipments.find((shipment) => shipment.id === shipmentIdFromQuery);

    // The separate direct-read effect resolves shipments omitted by the list.
    // Do not consume scan parameters or report a false "not found" until it ends.
    if (!matchedShipment) return;

    setWorkspaceSection('receiving');
    setSelectedShipmentId(matchedShipment.id);
    setReceiveDrafts({});
    setPageError(null);

    const itemIdFromQuery = searchParams.get('itemId');
    const scannedBarcode = searchParams.get('scannedBarcode');
    const locationIdFromQuery = searchParams.get('locationId');
    const packageIdFromQuery = searchParams.get('packageId');
    const packageNameFromQuery = searchParams.get('packageName');
    const packageBarcodeFromQuery = searchParams.get('packageBarcode');
    const unitsPerPackageFromQuery = searchParams.get('unitsPerPackage');
    const remainingPackagesEstimateFromQuery = searchParams.get('remainingPackagesEstimate');
    const canReceiveOneFullPackageFromQuery = searchParams.get('canReceiveOneFullPackage');
    const matchSourceFromQuery = searchParams.get('matchSource');
    const barcodeLabelIdFromQuery = searchParams.get('barcodeLabelId');
    const labelBarcodeFromQuery = searchParams.get('labelBarcode');
    const labelLotFromQuery = searchParams.get('labelLot');
    const labelBatchFromQuery = searchParams.get('labelBatch');
    const labelExpiryFromQuery = searchParams.get('labelExpiry');
    const requiresLotTrackingFromQuery = searchParams.get('requiresLotTracking') === 'true';
    const requiresExpiryDateFromQuery = searchParams.get('requiresExpiryDate') === 'true';
    const requiresSerialOnReceiptFromQuery = searchParams.get('requiresSerialOnReceipt') === 'true';
    const parsedUnitsPerPackage = unitsPerPackageFromQuery ? Number(unitsPerPackageFromQuery) : null;
    const parsedRemainingPackagesEstimate = remainingPackagesEstimateFromQuery
      ? Number(remainingPackagesEstimateFromQuery)
      : null;

    if (locationIdFromQuery) {
      setSelectedScannerLocationId(locationIdFromQuery);
    } else if (itemIdFromQuery || scannedBarcode) {
      setSelectedScannerLocationId('');
    }

    if (itemIdFromQuery) {
      setHighlightedItemId(itemIdFromQuery);
      autoReceiveAttemptKeyRef.current = '';

      if (!locationIdFromQuery) {
        setPendingAutoReceive(null);
        const labelTraceability = [
          labelLotFromQuery ? `${ui('Lot')} ${labelLotFromQuery}` : '',
          labelBatchFromQuery ? `${ui('Batch')} ${labelBatchFromQuery}` : '',
          labelExpiryFromQuery ? `${ui('Expires')} ${formatLocalizedDate(new Date(labelExpiryFromQuery), locale)}` : ''
        ].filter(Boolean).join(' · ');
        setPageMessage(
          scannedBarcode
            ? barcodeLabelIdFromQuery
              ? ui('Inventory label {barcode} matched{traceability}. Select a default scan location before receiving.').replace('{barcode}', labelBarcodeFromQuery || scannedBarcode).replace('{traceability}', labelTraceability ? ` · ${labelTraceability}` : '')
              : ui('Product barcode {barcode} matched inside selected shipment. Select a default scan location before receiving.').replace('{barcode}', scannedBarcode)
            : ui('Shipment item matched from scanner. Select a default scan location before receiving.')
        );
      } else {
        setPendingAutoReceive({
          itemId: itemIdFromQuery,
          scannedBarcode,
          packageId: packageIdFromQuery,
          packageName: packageNameFromQuery,
          packageBarcode: packageBarcodeFromQuery,
          unitsPerPackage: Number.isFinite(parsedUnitsPerPackage) ? parsedUnitsPerPackage : null,
          remainingPackagesEstimate: Number.isFinite(parsedRemainingPackagesEstimate)
            ? parsedRemainingPackagesEstimate
            : null,
          canReceiveOneFullPackage:
            canReceiveOneFullPackageFromQuery === null
              ? null
              : canReceiveOneFullPackageFromQuery === 'true',
          matchSource: matchSourceFromQuery,
          barcodeLabelId: barcodeLabelIdFromQuery,
          labelBarcode: labelBarcodeFromQuery,
          labelLot: labelLotFromQuery,
          labelBatch: labelBatchFromQuery,
          labelExpiry: labelExpiryFromQuery,
          requiresLotTracking: requiresLotTrackingFromQuery,
          requiresExpiryDate: requiresExpiryDateFromQuery,
          requiresSerialOnReceipt: requiresSerialOnReceiptFromQuery
        });

        const labelTraceability = [
          labelLotFromQuery ? `${ui('Lot')} ${labelLotFromQuery}` : '',
          labelBatchFromQuery ? `${ui('Batch')} ${labelBatchFromQuery}` : '',
          labelExpiryFromQuery ? `${ui('Expires')} ${formatLocalizedDate(new Date(labelExpiryFromQuery), locale)}` : ''
        ].filter(Boolean).join(' · ');

        setPageMessage(
          scannedBarcode
            ? barcodeLabelIdFromQuery
              ? ui('Inventory label {barcode} matched inside selected shipment{traceability}.').replace('{barcode}', labelBarcodeFromQuery || scannedBarcode).replace('{traceability}', labelTraceability ? ` · ${labelTraceability}` : '')
              : packageNameFromQuery && unitsPerPackageFromQuery
                ? ui('Package barcode {barcode} matched: {package} ({units} units/package).').replace('{barcode}', scannedBarcode).replace('{package}', packageNameFromQuery).replace('{units}', formatLocalizedNumber(Number(unitsPerPackageFromQuery), locale, { maximumFractionDigits: 4 }))
                : ui('Product barcode {barcode} matched inside selected shipment.').replace('{barcode}', scannedBarcode)
            : ui('Shipment item matched from scanner.')
        );
      }
    } else {
      setHighlightedItemId('');
      setPendingAutoReceive(null);
      autoReceiveAttemptKeyRef.current = '';
      setPageMessage(ui('Shipment opened from scanner.'));
    }

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('shipmentId');
    nextParams.delete('itemId');
    nextParams.delete('scannedBarcode');
    nextParams.delete('locationId');
    nextParams.delete('packageId');
    nextParams.delete('packageName');
    nextParams.delete('packageBarcode');
    nextParams.delete('unitsPerPackage');
    nextParams.delete('remainingPackagesEstimate');
    nextParams.delete('canReceiveOneFullPackage');
    nextParams.delete('matchSource');
    nextParams.delete('barcodeLabelId');
    nextParams.delete('labelBarcode');
    nextParams.delete('labelLot');
    nextParams.delete('labelBatch');
    nextParams.delete('labelExpiry');
    nextParams.delete('requiresLotTracking');
    nextParams.delete('requiresExpiryDate');
    nextParams.delete('requiresSerialOnReceipt');
    setSearchParams(nextParams, { replace: true });
    focusShipmentDetail('smooth');
  }, [agentHandoff, shipments, searchParams, setSearchParams, locale, ui, focusShipmentDetail]);

  useEffect(() => {
    if (!highlightedItemId || shipmentItems.length === 0) {
      return;
    }

    const matchedItem = shipmentItems.find((item) => item.id === highlightedItemId);

    if (!matchedItem) {
      return;
    }

    const ordered = toNumber(matchedItem.quantity);
    const received = toNumber(matchedItem.received_quantity);
    const remaining = Math.max(quantitySubtract(ordered, received), 0);

    setReceiveDrafts((current) => {
      const existing = current[matchedItem.id] ?? makeDefaultReceiveDraft(matchedItem);

      return {
        ...current,
        [matchedItem.id]: {
          ...existing,
          quantity_received: remaining > 0 ? existing.quantity_received || '1' : existing.quantity_received
        }
      };
    });
  }, [highlightedItemId, shipmentItems]);

  useEffect(() => {
    if (!selectedScannerLocationId || shipmentItems.length === 0) {
      return;
    }

    setReceiveDrafts((current) => {
      let changed = false;
      const next = { ...current };

      shipmentItems.forEach((item) => {
        const ordered = toNumber(item.quantity);
        const received = toNumber(item.received_quantity);
        const remaining = Math.max(quantitySubtract(ordered, received), 0);

        if (remaining <= 0) {
          return;
        }

        const existing = next[item.id] ?? makeDefaultReceiveDraft(item);

        if (!existing.storage_location_id) {
          next[item.id] = {
            ...existing,
            storage_location_id: selectedScannerLocationId
          };
          changed = true;
        }
      });

      return changed ? next : current;
    });
  }, [selectedScannerLocationId, shipmentItems]);

  const getReceiveDraft = useCallback((item: ShipmentItem): ReceiveDraft => {
    const draft = receiveDrafts[item.id] ?? makeDefaultReceiveDraft(item);

    if (!draft.storage_location_id && selectedScannerLocationId) {
      return {
        ...draft,
        storage_location_id: selectedScannerLocationId
      };
    }

    return draft;
  }, [receiveDrafts, selectedScannerLocationId]);

  useEffect(() => {
    if (agentHandoff || !pendingAutoReceive) {
      return;
    }

    if (!selectedShipment) {
      return;
    }

    if (selectedShipment.status === 'received') {
      setPendingAutoReceive(null);
      autoReceiveAttemptKeyRef.current = '';
      return;
    }

    if (shipmentItems.length === 0) {
      return;
    }

    if (receiveShipmentMutation.isPending) {
      return;
    }

    const matchedItem = shipmentItems.find((item) => item.id === pendingAutoReceive.itemId);

    if (!matchedItem) {
      setPendingAutoReceive(null);
      autoReceiveAttemptKeyRef.current = '';
      return;
    }

    const attemptKey = [
      selectedShipment.id,
      matchedItem.id,
      pendingAutoReceive.scannedBarcode || '',
      pendingAutoReceive.packageId || '',
      pendingAutoReceive.barcodeLabelId || '',
      String(pendingAutoReceive.unitsPerPackage ?? '')
    ].join(':');

    if (autoReceiveAttemptKeyRef.current === attemptKey) {
      return;
    }

    const ordered = toNumber(matchedItem.quantity);
    const received = toNumber(matchedItem.received_quantity);
    const remaining = Math.max(quantitySubtract(ordered, received), 0);

    if (remaining <= 0) {
      autoReceiveAttemptKeyRef.current = attemptKey;
      setPendingAutoReceive(null);
      setPageMessage(ui('Scanned item is already fully received.'));
      return;
    }

    const draft = getReceiveDraft(matchedItem);

    const safeStorageLocationId =
      draft.storage_location_id ||
      selectedScannerLocationId ||
      matchedItem.storage_location_id ||
      (storageLocations.length === 1 ? storageLocations[0].id : '');

    if (!safeStorageLocationId) {
      autoReceiveAttemptKeyRef.current = attemptKey;
      setPendingAutoReceive(null);
      setPageMessage(
        ui('Product matched. Quantity was set to 1, but auto receive stopped because you must choose a storage location first.')
      );
      return;
    }

    const packageUnits = pendingAutoReceive.unitsPerPackage;
    const shouldReceiveByPackage = Boolean(pendingAutoReceive.packageId && packageUnits && packageUnits > 0);
    const baseQuantityToReceive = shouldReceiveByPackage ? Number(packageUnits) : remaining >= 1 ? 1 : remaining;

    if (shouldReceiveByPackage && baseQuantityToReceive > remaining) {
      autoReceiveAttemptKeyRef.current = attemptKey;
      setPendingAutoReceive(null);
      setPageError(
        ui('{package} contains {packageUnits} base units, but only {remaining} remain on this shipment line.').replace('{package}', pendingAutoReceive.packageName || ui('Scanned package')).replace('{packageUnits}', formatLocalizedNumber(baseQuantityToReceive, locale, { maximumFractionDigits: 10 })).replace('{remaining}', formatLocalizedNumber(remaining, locale, { maximumFractionDigits: 10 }))
      );
      setPageMessage(null);
      return;
    }

    const effectiveLotNumber = pendingAutoReceive.labelLot || draft.lot_number || matchedItem.lot_number || '';
    const effectiveBatchNumber = pendingAutoReceive.labelBatch || draft.batch_number || matchedItem.batch_number || '';
    const effectiveExpiryDate = pendingAutoReceive.labelExpiry
      ? String(pendingAutoReceive.labelExpiry).slice(0, 10)
      : draft.expiry_date || (matchedItem.expiry_date ? String(matchedItem.expiry_date).slice(0, 10) : '');

    const prefilledDraft: ReceiveDraft = {
      ...draft,
      quantity_received: String(baseQuantityToReceive),
      storage_location_id: safeStorageLocationId,
      lot_number: effectiveLotNumber,
      batch_number: effectiveBatchNumber,
      expiry_date: effectiveExpiryDate
    };

    setReceiveDrafts((current) => ({
      ...current,
      [matchedItem.id]: prefilledDraft
    }));

    const missingTrackingDetails: string[] = [];
    if (pendingAutoReceive.requiresSerialOnReceipt) {
      missingTrackingDetails.push(ui('serial number(s)'));
    }
    if (pendingAutoReceive.requiresLotTracking && !effectiveLotNumber && !effectiveBatchNumber) {
      missingTrackingDetails.push(ui('lot or batch'));
    }
    if (pendingAutoReceive.requiresExpiryDate && !effectiveExpiryDate) {
      missingTrackingDetails.push(ui('expiry date'));
    }

    autoReceiveAttemptKeyRef.current = attemptKey;
    setPendingAutoReceive(null);
    setPageError(null);

    if (missingTrackingDetails.length > 0) {
      setHighlightedItemId(matchedItem.id);
      setPageMessage(
        ui('Barcode matched and receiving details were prefilled. Enter the required {details} below, then click Receive.').replace('{details}', missingTrackingDetails.join(', '))
      );
      return;
    }

    setPageMessage(
      shouldReceiveByPackage
        ? ui('{package} matched. Auto receiving 1 package ({quantity} base units)...').replace('{package}', pendingAutoReceive.packageName || ui('Scanned package')).replace('{quantity}', formatLocalizedNumber(baseQuantityToReceive, locale, { maximumFractionDigits: 10 }))
        : pendingAutoReceive.barcodeLabelId
          ? ui('Inventory label {barcode} matched. Auto receiving {quantity} unit(s)...').replace('{barcode}', pendingAutoReceive.labelBarcode || pendingAutoReceive.scannedBarcode || '').replace('{quantity}', formatLocalizedNumber(baseQuantityToReceive, locale, { maximumFractionDigits: 10 }))
          : pendingAutoReceive.scannedBarcode
            ? ui('Barcode {barcode} matched. Auto receiving {quantity} unit(s)...').replace('{barcode}', pendingAutoReceive.scannedBarcode).replace('{quantity}', formatLocalizedNumber(baseQuantityToReceive, locale, { maximumFractionDigits: 10 }))
            : ui('Scanner matched item. Auto receiving {quantity} unit(s)...').replace('{quantity}', formatLocalizedNumber(baseQuantityToReceive, locale, { maximumFractionDigits: 10 }))
    );

    receiveShipmentMutation.mutate({
      shipmentId: selectedShipment.id,
      version: selectedShipment.version,
      item: shouldReceiveByPackage && pendingAutoReceive.packageId
        ? {
            product_id: matchedItem.product_id,
            package_id: pendingAutoReceive.packageId,
            package_count_received: 1,
            storage_location_id: safeStorageLocationId,
            lot_number: effectiveLotNumber || null,
            batch_number: effectiveBatchNumber || null,
            expiry_date: effectiveExpiryDate || null,
            manufactured_at: prefilledDraft.manufactured_at || null,
            discrepancy_reason: prefilledDraft.discrepancy_reason.trim() || null,
            receiving_note: prefilledDraft.receiving_note.trim() || null
          }
        : {
            product_id: matchedItem.product_id,
            quantity_received: baseQuantityToReceive,
            storage_location_id: safeStorageLocationId,
            lot_number: effectiveLotNumber || null,
            batch_number: effectiveBatchNumber || null,
            expiry_date: effectiveExpiryDate || null,
            manufactured_at: prefilledDraft.manufactured_at || null,
            discrepancy_reason: prefilledDraft.discrepancy_reason.trim() || null,
            receiving_note: prefilledDraft.receiving_note.trim() || null
          }
    });
  }, [
    agentHandoff,
    pendingAutoReceive,
    selectedShipment,
    shipmentItems,
    storageLocations,
    selectedScannerLocationId,
    receiveShipmentMutation,
    receiveDrafts,
    getReceiveDraft,
    locale,
    ui
  ]);

  const updateReceiveDraft = (
    itemId: string,
    updater: (current: ReceiveDraft) => ReceiveDraft
  ) => {
    setReceiveDrafts((current) => {
      const matchedItem = shipmentItems.find((item) => item.id === itemId);

      if (!matchedItem) {
        return current;
      }

      const base = current[itemId] ?? makeDefaultReceiveDraft(matchedItem);

      return {
        ...current,
        [itemId]: updater(base)
      };
    });
  };

  const handleAutoReorderShipments = () => {
    if (!canAutoReorderShipments) {
      setPageError(ui('Your current role cannot run shipment auto reorder.'));
      return;
    }

    const confirmed = window.confirm(ui('Run auto reorder now? This may create shipments from current reorder rules.'));
    if (!confirmed) return;

    setPageError(null);
    setPageMessage(null);
    autoReorderShipmentMutation.mutate();
  };

  const handleUpdateShipment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canManageShipments) {
      setPageError(ui('Your current role cannot update shipments.'));
      return;
    }

    if (!selectedShipment) {
      setPageError(ui('Select a shipment first.'));
      return;
    }

    if (selectedShipment.status !== 'pending') {
      setPageError(ui('Shipment headers can only be edited while the shipment is pending.'));
      return;
    }

    setPageError(null);
    setPageMessage(null);
    updateShipmentMutation.mutate({
      shipmentId: selectedShipment.id,
      version: selectedShipment.version,
      form: editShipmentForm
    });
  };

  const handleDeleteShipment = () => {
    if (!canManageShipments) {
      setPageError(ui('Your current role cannot delete shipments.'));
      return;
    }

    if (!selectedShipment) {
      setPageError(ui('Select a shipment first.'));
      return;
    }

    if (selectedShipment.status !== 'pending') {
      setPageError(ui('Only pending shipments can be deleted.'));
      return;
    }

    const confirmed = window.confirm(ui('Delete this shipment? This uses the current shipment version and cannot be undone.'));
    if (!confirmed) return;

    setPageError(null);
    setPageMessage(null);
    deleteShipmentMutation.mutate({
      shipmentId: selectedShipment.id,
      version: selectedShipment.version
    });
  };

  const updateItemEditDraft = (itemId: string, value: string) => {
    setItemEditDrafts((current) => ({
      ...current,
      [itemId]: value
    }));
  };

  const handleUpdateShipmentItem = (item: ShipmentItem) => {
    if (!canManageShipmentItems) {
      setPageError(ui('Your current role cannot update shipment items.'));
      return;
    }

    if (!selectedShipmentIsPending) {
      setPageError(ui('Shipment lines can only be changed while the shipment is pending.'));
      return;
    }

    if (item.version === undefined || item.version === null) {
      setPageError(ui('Cannot update this shipment item because the backend did not return a version. Refresh and try again.'));
      return;
    }

    const quantity = Number(itemEditDrafts[item.id]);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setPageError(ui('Shipment item quantity must be greater than zero.'));
      return;
    }

    setPageError(null);
    setPageMessage(null);
    updateShipmentItemMutation.mutate({
      itemId: item.id,
      version: item.version,
      quantity
    });
  };

  const handleDeleteShipmentItem = (item: ShipmentItem) => {
    if (!canManageShipmentItems) {
      setPageError(ui('Your current role cannot delete shipment items.'));
      return;
    }

    if (!selectedShipmentIsPending) {
      setPageError(ui('Shipment lines can only be deleted while the shipment is pending.'));
      return;
    }

    if (item.version === undefined || item.version === null) {
      setPageError(ui('Cannot delete this shipment item because the backend did not return a version. Refresh and try again.'));
      return;
    }

    const confirmed = window.confirm(ui('Delete this shipment item? This uses the current item version and cannot be undone.'));
    if (!confirmed) return;

    setPageError(null);
    setPageMessage(null);
    deleteShipmentItemMutation.mutate({
      itemId: item.id,
      version: item.version
    });
  };

  const handleSaveShortageReason = (item: ShipmentItem) => {
    if (!canReceiveShipments) {
      setPageError(ui('Shipment receive permission is required to document a receiving shortage.'));
      return;
    }

    if (selectedShipment?.status === 'received') {
      setPageError(ui('This shipment is already finalized.'));
      return;
    }

    if (item.version === undefined || item.version === null) {
      setPageError(ui('Cannot save the shortage reason because the item version is missing. Refresh and try again.'));
      return;
    }

    const reason = getReceiveDraft(item).discrepancy_reason.trim();
    if (!reason) {
      setPageError(ui('Enter a shortage reason before saving it.'));
      return;
    }

    setPageError(null);
    setPageMessage(null);
    recordReceivingDiscrepancyMutation.mutate({
      itemId: item.id,
      version: item.version,
      discrepancyReason: reason
    });
  };

  const canSubmitCreateShipment =
    canManageShipments &&
    Boolean(shipmentForm.supplier_id) &&
    Boolean(shipmentForm.delivery_date) &&
    !createShipmentMutation.isPending;

  const parsedShipmentItemQuantity = Number(itemForm.quantity);
  const parsedShipmentItemUnitCost =
    itemForm.unit_cost.trim() === '' ? null : Number(itemForm.unit_cost);
  const canSubmitShipmentItem =
    canManageShipmentItems &&
    selectedShipmentIsPending &&
    Boolean(selectedShipmentId) &&
    Boolean(itemForm.product_id) &&
    Number.isFinite(parsedShipmentItemQuantity) &&
    parsedShipmentItemQuantity > 0 &&
    (parsedShipmentItemUnitCost === null ||
      (Number.isFinite(parsedShipmentItemUnitCost) && parsedShipmentItemUnitCost >= 0)) &&
    !addShipmentItemMutation.isPending;

  const handleCreateShipment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPageError(null);
    setPageMessage(null);

    if (!canManageShipments) {
      setPageError(ui('Your current role cannot create shipments.'));
      return;
    }

    if (!shipmentForm.supplier_id || !shipmentForm.delivery_date) {
      setPageError(ui('Select a supplier and delivery date before creating a shipment.'));
      return;
    }

    createShipmentMutation.mutate(shipmentForm);
  };

  const handleAddShipmentItem = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!canManageShipmentItems) {
      setPageError(ui('Your current role cannot add shipment items. Shipment item writes are restricted by the existing backend permission.'));
      return;
    }
    setPageError(null);
    setPageMessage(null);

    if (!selectedShipmentId || !selectedShipment) {
      setPageError(ui('Select a shipment first.'));
      return;
    }

    if (!selectedShipmentIsPending) {
      setPageError(ui('Shipment items can only be added while the shipment is pending.'));
      return;
    }

    if (!itemForm.product_id) {
      setPageError(ui('Select a product before adding a shipment item.'));
      return;
    }

    const quantity = Number(itemForm.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setPageError(ui('Shipment item quantity must be greater than zero.'));
      return;
    }

    const selectedProduct = products.find(
      (product) => product.id === itemForm.product_id
    );

    if (!selectedProduct) {
      setPageError(ui('The selected product is no longer available. Refresh the page and choose it again.'));
      return;
    }

    if (!shipmentProductOptions.some((product) => product.id === selectedProduct.id)) {
      setPageError(
        ui('Product is not supplied by the selected shipment supplier. Choose a Product supplied by this supplier, or use the linked Purchase Order.')
      );
      return;
    }

    const parsedUnitCost = itemForm.unit_cost.trim() === '' ? null : Number(itemForm.unit_cost);

    if (parsedUnitCost !== null && (!Number.isFinite(parsedUnitCost) || parsedUnitCost < 0)) {
      setPageError(ui('Unit cost must be a valid non-negative number, or left blank.'));
      return;
    }

    addShipmentItemMutation.mutate({
      shipment_id: selectedShipmentId,
      product_id: itemForm.product_id,
      quantity,
      unit_cost: parsedUnitCost,
      storage_location_id: itemForm.storage_location_id || null,
      lot_number: itemForm.lot_number.trim() || null,
      batch_number: itemForm.batch_number.trim() || null,
      expiry_date: itemForm.expiry_date || null,
      manufactured_at: itemForm.manufactured_at || null
    });
  };

  const handleReceiveLine = (item: ShipmentItem) => {
    const clickedAt = new Date().toLocaleTimeString();
    const selectedLocation =
      selectedScannerLocationId ||
      item.storage_location_id ||
      (storageLocations.length === 1 ? storageLocations[0].id : '');
    const draft = getReceiveDraft(item);
    const safeStorageLocationId = draft.storage_location_id || selectedLocation;
    const ordered = toNumber(item.quantity);
    const received = toNumber(item.received_quantity);
    const remaining = Math.max(quantitySubtract(ordered, received), 0);
    const draftQuantity = Number(draft.quantity_received || 0);
    const quantityReceived = draftQuantity;
    const baseQuantity = receiptBaseQuantity(quantityReceived, draft.uom_code, item.base_uom, item.uom_conversions);
    const damagedQuantity = Math.max(Number(draft.damaged_quantity || 0), 0);
    const rejectedQuantity = Math.max(Number(draft.rejected_quantity || 0), 0);
    const quarantineQuantity = Math.max(Number(draft.quarantine_quantity || 0), 0);
    const hasPhysicalReceipt = quantityReceived > 0 || damagedQuantity > 0 || rejectedQuantity > 0 || quarantineQuantity > 0;

    setPageError(null);
    setPageMessage(ui('Receive click detected at {time}. Preparing backend request...').replace('{time}', clickedAt));

    if (!canReceiveShipments) {
      setPageError(ui('Receive click detected, but your current role cannot receive shipments. Log in as tenant admin or manager.'));
      setPageMessage(null);
      return;
    }

    if (!selectedShipment) {
      setPageError(ui('Receive click detected, but no shipment is selected. Select the shipment again and retry.'));
      setPageMessage(null);
      return;
    }

    if (remaining <= 0) {
      setPageError(ui('Receive click detected, but this shipment line is already fully received.'));
      setPageMessage(null);
      return;
    }

    if (!Number.isFinite(baseQuantity) || baseQuantity < 0 || baseQuantity > remaining || !hasPhysicalReceipt) {
      setPageError(ui('Enter a usable, damaged, rejected, or quarantine quantity before receiving this line.'));
      setPageMessage(null);
      return;
    }

    if (!safeStorageLocationId) {
      setPageError(ui('Receive click detected, but no storage location is available. Select a scan location, then retry.'));
      setPageMessage(null);
      return;
    }

    setReceiveDrafts((current) => ({
      ...current,
      [item.id]: {
        ...(current[item.id] ?? makeDefaultReceiveDraft(item)),
        ...draft,
        quantity_received: String(quantityReceived),
        storage_location_id: safeStorageLocationId
      }
    }));

    setPageMessage(ui('Sending receive request for {quantity} unit(s) of {product}...').replace('{quantity}', formatShipmentQuantity(quantityReceived)).replace('{product}', item.product_name || item.product_id));

    receiveShipmentMutation.mutate({
      shipmentId: selectedShipment.id,
      version: selectedShipment.version,
      item: {
        product_id: item.product_id,
        quantity_received: quantityReceived,
        uom_code: draft.uom_code.trim() || undefined,
        serial_numbers: draft.serial_numbers.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean),
        storage_location_id: safeStorageLocationId,
        lot_number: draft.lot_number.trim() || null,
        batch_number: draft.batch_number.trim() || null,
        expiry_date: draft.expiry_date || null,
        manufactured_at: draft.manufactured_at || null,
        shortage_quantity: Math.max(Number(draft.shortage_quantity || 0), 0),
        overage_quantity: Math.max(Number(draft.overage_quantity || 0), 0),
        damaged_quantity: damagedQuantity,
        rejected_quantity: rejectedQuantity,
        quarantine_quantity: quarantineQuantity,
        discrepancy_reason: draft.discrepancy_reason.trim() || null,
        receiving_note: draft.receiving_note.trim() || null
      }
    });
  };

  const handleFinalizeShipment = () => {
    if (!canFinalizeShipments) {
      setPageError(ui('Your current role does not have the shipments.finalize permission required to finalize shipments.'));
      return;
    }

    setPageError(null);
    setPageMessage(null);

    if (!selectedShipment) {
      setPageError(ui('Select a shipment first.'));
      return;
    }

    if (shipmentItems.length === 0) {
      setPageError(ui('Add shipment items before finalizing.'));
      return;
    }

    if (selectedShipment.status === 'received') {
      setPageError(ui('Shipment is already finalized.'));
      return;
    }

    if (incompleteShipmentLinesWithoutReason.length > 0) {
      setPageError(
        ui('{count} incomplete line(s) still need a saved discrepancy reason before finalization. Enter a shortage reason on each incomplete line and use Save shortage reason; receiving additional stock is not required.')
          .replace('{count}', formatShipmentNumber(incompleteShipmentLinesWithoutReason.length, 0))
      );
      return;
    }

    const confirmed = window.confirm(
      incompleteShipmentLines.length > 0
        ? ui('Finalize shipment with {count} documented shortage/discrepancy line(s)? This will lock the shipment as received.')
            .replace('{count}', formatShipmentNumber(incompleteShipmentLines.length, 0))
        : ui('Finalize this fully received shipment? This will lock receiving.')
    );

    if (!confirmed) {
      return;
    }

    finalizeShipmentMutation.mutate({
      shipmentId: selectedShipment.id,
      version: selectedShipment.version
    });
  };

  const handleSendShipmentToSupplier = () => {
    if (!canSendShipments) {
      setPageError(ui('Your current role does not have the shipments.send permission required to email suppliers.'));
      return;
    }

    setPageError(null);
    setPageMessage(null);

    if (!selectedShipment) {
      setPageError(ui('Select a shipment first.'));
      return;
    }

    if (shipmentItems.length === 0) {
      setPageError(ui('Add at least one shipment item before preparing the supplier Purchase Order / Receiving Reference.'));
      return;
    }

    previewShipmentSupplierEmailMutation.mutate({ shipmentId: selectedShipment.id });
  };

  const handleConfirmSupplierEmailSend = () => {
    if (!selectedShipment || !supplierEmailPreview) return;
    const recipient = supplierEmailRecipient.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      setPageError(ui('Enter a valid supplier email address before sending.'));
      return;
    }

    setPageError(null);
    sendShipmentToSupplierMutation.mutate({
      shipmentId: selectedShipment.id,
      recipientEmail: recipient,
      message: supplierEmailMessage
    });
  };

  const closeSupplierEmailPreview = () => {
    if (sendShipmentToSupplierMutation.isPending) return;
    setSupplierEmailPreview(null);
    setSupplierEmailRecipient('');
    setSupplierEmailMessage('');
  };

  const selectShipment = (shipmentId: string) => {
    setWorkspaceSection('receiving');
    setSelectedShipmentId(shipmentId);
    setReceiveDrafts({});
    setHighlightedItemId('');
    setPendingAutoReceive(null);
    setSelectedScannerLocationId('');
    autoReceiveAttemptKeyRef.current = '';
    setPageError(null);
    setPageMessage(null);
    focusShipmentDetail('smooth');
  };

  const openProductScanner = () => {
    if (!canReceiveShipments) {
      setPageError(ui('Shipment receive permission is required before opening the receiving barcode scanner.'));
      return;
    }

    if (!selectedShipmentId) {
      setPageError(ui('Select a shipment before opening product scanner.'));
      return;
    }

    if (selectedShipment?.status === 'received') {
      setPageError(ui('This shipment is already finalized. Barcode receiving is closed.'));
      return;
    }

    if (!hasShipmentItems) {
      setPageError(ui('Add at least one shipment item before opening the receiving barcode scanner.'));
      return;
    }

    if (!hasRemainingQuantity) {
      setPageError(ui('All shipment items are already fully received. There is nothing left to scan into stock.'));
      return;
    }

    if (!selectedScannerLocationId) {
      setPageError(ui('Select a default storage location before opening product scanner.'));
      return;
    }

    const scannerParams = new URLSearchParams();
    scannerParams.set('mode', 'product');
    scannerParams.set('shipmentId', selectedShipmentId);
    scannerParams.set('locationId', selectedScannerLocationId);

    navigate(`/scanner?${scannerParams.toString()}`);
  };

  const jumpToWorkspaceSection = (section: ShipmentWorkspaceSection, elementId: string) => {
    setWorkspaceSection(section);
    window.requestAnimationFrame(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const handleRefreshPage = async () => {
    setPageError(null);
    setPageMessage(null);
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ['shipments'] }),
      queryClient.refetchQueries({ queryKey: ['shipments', 'options'] }),
      canViewPurchaseOrders
        ? queryClient.refetchQueries({ queryKey: ['tenant-subscription-access', 'shipments-purchase-orders'] })
        : Promise.resolve(),
      selectedShipmentId && canViewShipmentItems
        ? queryClient.refetchQueries({ queryKey: ['shipment-items', selectedShipmentId] })
        : Promise.resolve()
    ]);
    setPageMessage(ui('Shipment data refreshed.'));
  };

  return (
    <div className="io-operational-page io-workspace-page io-shipments-page">
      <div id="shipments-overview">
        <OperationalWorkspaceHero
          iconPath="/shipments"
          eyebrow={ui('Procurement')}
          title={ui('Inbound shipments')}
          description={ui('Receive supplier deliveries into inventory, keep partial receipts visible, document shortages, and finalize only when the shipment record is complete.')}
          meta={
            undefined /*
              v3.49.107 — Tenant simplification. Title-area info pills intentionally hidden.
              Previous rendering preserved for easy restoration:
                          <>
                            <OperationalWorkspaceMetaPill>{ui('Tenant-scoped')}</OperationalWorkspaceMetaPill>
                            <OperationalWorkspaceMetaPill>{ui('Receiving updates stock')}</OperationalWorkspaceMetaPill>
                            <OperationalWorkspaceMetaPill>{ui('Purchase-order aware')}</OperationalWorkspaceMetaPill>
                          </>
                        
            */
          }
          aside={
            <button
              type="button"
              style={styles.secondaryButton}
              onClick={handleRefreshPage}
              disabled={shipmentsQuery.isFetching || shipmentOptionsQuery.isFetching}
            >
              {shipmentsQuery.isFetching || shipmentOptionsQuery.isFetching ? ui('Refreshing...') : ui('Refresh')}
            </button>
          }
        />
      </div>

      <OperationalWorkspaceStats ariaLabel={ui('Shipment receiving summary')}>
        <OperationalWorkspaceStatCard
          label={ui('Total shipments')}
          value={formatShipmentNumber(shipmentSummary.total, 0)}
          helper={ui('Current tenant shipment records')}
          tone="neutral"
          iconPath="/shipments"
          loading={shipmentsQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui('Awaiting receiving')}
          value={formatShipmentNumber(shipmentSummary.pending, 0)}
          helper={ui('Created but not yet received')}
          tone={shipmentSummary.pending ? 'warn' : 'good'}
          iconPath="/alerts"
          loading={shipmentsQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui('Partially received')}
          value={formatShipmentNumber(shipmentSummary.partial, 0)}
          helper={ui('Still waiting for remaining quantity')}
          tone={shipmentSummary.partial ? 'warn' : 'good'}
          iconPath="/shipments"
          loading={shipmentsQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui('Completed')}
          value={formatShipmentNumber(shipmentSummary.received, 0)}
          helper={ui('Finalized receiving records')}
          tone="good"
          iconPath="/shipments"
          loading={shipmentsQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui('Overdue')}
          value={formatShipmentNumber(shipmentSummary.overdue, 0)}
          helper={ui('Open shipments past delivery date')}
          tone={shipmentSummary.overdue ? 'danger' : 'good'}
          iconPath="/alerts"
          loading={shipmentsQuery.isLoading}
        />
      </OperationalWorkspaceStats>

      <OperationalWorkspaceTabs ariaLabel={ui('Shipment work areas')} hint={ui('Jump to the part of the receiving workflow you need.')}>
        <OperationalWorkspaceTab
          active={workspaceSection === 'overview'}
          iconPath="/dashboard"
          label={ui('Overview')}
          onClick={() => jumpToWorkspaceSection('overview', 'shipments-overview')}
        />
        <OperationalWorkspaceTab
          active={workspaceSection === 'shipments'}
          iconPath="/shipments"
          label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>{ui('Shipment list')}{shipmentAttentionItemsQuery.data?.requires_attention ? <SidebarAttentionTabDot label={ui('Attention required')} /> : null}</span>}
          count={filteredShipments.length}
          onClick={() => jumpToWorkspaceSection('shipments', 'shipments-list')}
        />
        <OperationalWorkspaceTab
          active={workspaceSection === 'create'}
          iconPath="/purchase-orders"
          label={ui('Create shipment')}
          onClick={() => jumpToWorkspaceSection('create', 'shipments-create')}
        />
        <OperationalWorkspaceTab
          active={workspaceSection === 'receiving'}
          iconPath="/scanner"
          label={ui('Receive & finalize')}
          count={selectedShipment ? 1 : undefined}
          onClick={() => jumpToWorkspaceSection('receiving', 'shipments-detail')}
        />
        {canAutoReorderShipments ? (
          <OperationalWorkspaceTab
            active={workspaceSection === 'advanced'}
            iconPath="/admin-system"
            label={ui('Advanced')}
            onClick={() => jumpToWorkspaceSection('advanced', 'shipments-advanced')}
          />
        ) : null}
      </OperationalWorkspaceTabs>

      <section style={styles.workflowGuide} aria-label={ui('How Shipments work')}>
        <div style={styles.workflowGuideIntro}>
          <strong>{ui('How Shipments work')}</strong>
          <span>{ui('Use this page when supplier goods arrive.')}</span>
        </div>
        <div style={{ ...styles.workflowGuideSteps, gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))' }}>
          {[
            [ui('1. Open the delivery'), ui('Open the shipment linked to the Purchase Order.')],
            [ui('2. Confirm what arrived'), ui('Choose the receiving location and record the delivered quantity.')],
            [ui('3. Finalize'), ui('Finalize when this delivery record is complete.')]
          ].map(([title, text]) => <div key={title} style={styles.workflowGuideStep}><strong>{title}</strong><span>{text}</span></div>)}
        </div>
        <div style={styles.workflowGuideNote}>
          <strong>{ui('Purchase Order vs Shipment')}</strong>
          <span>{ui('Purchase Order = what you ordered. Shipment = what arrived from that order.')}</span>
        </div>
      </section>

      {pageError ? <div style={styles.errorBox}>{pageError}</div> : null}
      {pageMessage ? <div style={styles.successBox}>{pageMessage}</div> : null}

      {shipmentsQuery.isError ? (
        <div style={styles.errorBox}>
          {ui('Shipment list could not be loaded. {detail}').replace(
            '{detail}',
            shipmentsQuery.error instanceof ApiError ? shipmentsQuery.error.message : ui('Refresh the page and try again.')
          )}
        </div>
      ) : null}

      {shipmentOptionsQuery.isError ? (
        <div style={styles.warningBox}>
          {ui('Some shipment form choices could not be loaded. The shipment list remains available, but creating shipments, adding lines, or choosing receiving locations may be unavailable until the options refresh succeeds.')}
        </div>
      ) : null}

      {canViewPurchaseOrders && subscriptionAccessQuery.isError ? (
        <div style={styles.warningBox}>
          {ui('Purchase Order linking is temporarily unavailable because feature access could not be verified. Shipments can still be managed without a linked Purchase Order when your permissions allow it.')}
        </div>
      ) : null}

      {!canManageShipments || !canManageShipmentItems || !canFinalizeShipments ? (
        <div style={styles.warningBox}>
          {ui('Current access role: {role}.').replace('{role}', accessRoleLabel)}{' '}
          {[
            !canManageShipments ? ui('This role cannot create or edit shipment headers.') : null,
            !canManageShipmentItems ? ui('This role cannot change ordered shipment lines.') : null,
            !canFinalizeShipments ? ui('This role cannot finalize shipments.') : null,
            canReceiveShipments
              ? ui('Receiving is available.')
              : ui('This role cannot receive stock from shipments.')
          ].filter(Boolean).join(' ')}
        </div>
      ) : null}

      {!canViewShipmentItems ? (
        <div style={styles.warningBox}>
          {ui('Shipment item read permission is not available for this role. Shipment headers can still be reviewed, but line-level receiving progress and item details are hidden.')}
        </div>
      ) : null}

      <div style={styles.twoColumnGrid}>
        <div id="shipments-list" style={styles.panel}>
          <div style={styles.sectionHeaderWrap}>
            <OperationalSectionHeader
              iconPath="/shipments"
              title={ui('Shipment List')}
              description={ui('Find an inbound shipment, review its receiving state, and open it for line receiving or finalization.')}
            />
          </div>

          <div
            style={{
              ...styles.filterGrid,
              gridTemplateColumns: isMobile ? '1fr' : '1fr 180px'
            }} data-tenant-form-region="filter"
          >
            <input
              style={styles.input}
              type="text"
              placeholder={ui('Search by shipment reference, linked PO, supplier, shipment ID, status...')}
              value={shipmentSearch}
              onChange={(event) => setShipmentSearch(event.target.value)}
              maxLength={255}
            />

            <select
              style={styles.input}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="">{ui('All statuses')}</option>
              <option value="pending">{ui('Pending')}</option>
              <option value="partial">{ui('Partial')}</option>
              <option value="received">{ui('Received')}</option>
            </select>
          </div>

          <div
            style={{
              ...styles.shipmentList
            }}
          >
            {shipmentsQuery.isLoading ? (
              <p style={styles.emptyState}>{ui('Loading shipments...')}</p>
            ) : filteredShipments.length === 0 ? (
              <p style={styles.emptyState}>{ui('No shipments match the current filter.')}</p>
            ) : (
              pagedShipments.map((shipment) => {
                const isSelected = shipment.id === selectedShipmentId;
                const ordered = toNumber(shipment.total_ordered_quantity);
                const received = toNumber(shipment.total_received_quantity);
                const causesSidebarAttention = shipmentAttentionIds.has(shipment.id);

                return (
                  <button
                    key={shipment.id}
                    type="button"
                    onClick={() => selectShipment(shipment.id)}
                    style={{
                      ...styles.shipmentCard,
                      ...(isSelected ? styles.shipmentCardSelected : {}),
                      ...(causesSidebarAttention ? sidebarAttentionItemStyle : {})
                    }}
                    data-sidebar-attention-item={causesSidebarAttention ? "true" : undefined}
                  >
                    <div
                      style={{
                        ...styles.shipmentCardTop,
                        flexDirection: isMobile ? 'column' : 'row',
                        alignItems: isMobile ? 'flex-start' : 'flex-start'
                      }}
                    >
                      <div style={styles.shipmentCardTitleBlock}>
                        <div style={styles.shipmentCardTitle}>
                          <ShipmentReference>{shipment.po_number || ui('No shipment reference')}</ShipmentReference>
                        </div>
                        {causesSidebarAttention ? <div style={{ marginTop: 6 }}><SidebarAttentionMarker label={ui('Attention required')} /></div> : null}
                        <div style={styles.shipmentCardSubtle}>
                          {ui('Reference: {reference}').replace('{reference}', `${shipment.id.slice(0, 8)}…`)}
                        </div>
                      </div>

                      <ShipmentStatusBadge status={shipment.status} label={shipmentStatusLabel(shipment.status)}
                        fallback={<span style={statusBadgeStyle(shipment.status)}>{shipmentStatusLabel(shipment.status)}</span>} />
                    </div>

                    <div style={styles.shipmentCardMeta}>
                      <div>
                        <ShipmentSupplier><strong>{ui('Supplier:')}</strong> {shipment.supplier_name || shipment.supplier_id}
                        {shipment.supplier_retired ? ` ${ui('(retired)')}` : ''}</ShipmentSupplier>
                      </div>
                      <div>
                        <strong>{ui('Linked PO:')}</strong> {shipment.linked_purchase_order_number || '-'}
                      </div>
                      <div>
                        {/* Previous display: <strong>{ui('Delivery:')}</strong> {formatShipmentDate(shipment.delivery_date)} */}
                        <strong>{ui('Delivery Date')}:</strong> <ShipmentDeliveryDate status={shipment.status} date={shipment.delivery_date} label={formatShipmentDate(shipment.delivery_date)} />
                      </div>
                      <div>
                        <strong>{ui('Lines:')}</strong> {formatShipmentNumber(shipment.line_count ?? 0, 0)}
                      </div>
                      {/* Previous separate fields retained for reference.
                      <div>
                        <strong>{ui('Ordered:')}</strong> {formatShipmentNumber(ordered)}
                      </div>
                      <div>
                        <strong>{ui('Received:')}</strong> {formatShipmentNumber(received)}
                      </div>
                      */}
                      <div>
                        <strong>{shipmentQuantityLabel(ui)}:</strong> <ShipmentQuantity received={formatShipmentTotal(received, locale, formatShipmentNumber)} ordered={formatShipmentTotal(ordered, locale, formatShipmentNumber)} />
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {filteredShipments.length > 0 ? (
            <div style={styles.paginationRow}>
              <div style={styles.paginationMetaRow}>
                <span style={styles.paginationSummary}>
                  {ui('Showing {start}–{end} of {count}')
                    .replace('{start}', formatShipmentNumber((safeShipmentPage - 1) * shipmentPageSize + 1, 0))
                    .replace('{end}', formatShipmentNumber(Math.min(safeShipmentPage * shipmentPageSize, filteredShipments.length), 0))
                    .replace('{count}', formatShipmentNumber(filteredShipments.length, 0))}
                </span>
                <select
                  style={styles.compactSelect}
                  value={shipmentPageSize}
                  onChange={(event) => { setShipmentPage(1); setShipmentPageSize(Number(event.target.value)); }}
                  aria-label={ui('Shipments per page')}
                >
                  <option value={25}>{ui('{count} / page').replace('{count}', formatShipmentNumber(25, 0))}</option>
                  <option value={50}>{ui('{count} / page').replace('{count}', formatShipmentNumber(50, 0))}</option>
                  <option value={100}>{ui('{count} / page').replace('{count}', formatShipmentNumber(100, 0))}</option>
                </select>
              </div>
              <div style={styles.paginationControls}>
                <button
                  type="button"
                  style={{
                    ...styles.secondaryButton,
                    ...styles.paginationButton,
                    ...(safeShipmentPage <= 1 ? styles.secondaryButtonDisabled : {})
                  }}
                  onClick={() => setShipmentPage((page) => Math.max(1, page - 1))}
                  disabled={safeShipmentPage <= 1}
                >
                  {ui('Previous')}
                </button>
                <span style={styles.paginationPageLabel}>
                  {ui('Page {page} of {pages}')
                    .replace('{page}', formatShipmentNumber(safeShipmentPage, 0))
                    .replace('{pages}', formatShipmentNumber(shipmentPageCount, 0))}
                </span>
                <button
                  type="button"
                  style={{
                    ...styles.secondaryButton,
                    ...styles.paginationButton,
                    ...(safeShipmentPage >= shipmentPageCount ? styles.secondaryButtonDisabled : {})
                  }}
                  onClick={() => setShipmentPage((page) => Math.min(shipmentPageCount, page + 1))}
                  disabled={safeShipmentPage >= shipmentPageCount}
                >
                  {ui('Next')}
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <section data-tenant-form-surface="true" data-tenant-form-extension="true" id="shipments-create" style={styles.panel}>
          <div data-tenant-form-structured-heading="icon" style={styles.sectionHeaderWrap}>
            <OperationalSectionHeader
              iconPath="/shipments"
              title={ui('Create shipment')}
              description={ui('Create the inbound record first. Supplier, expected delivery, and optional purchase-order linkage can be set before receiving begins.')}
            />
          </div>

          {!canManageShipments ? (
            <div style={styles.readOnlyNotice}>
              {ui('This role can review shipments but cannot create or edit shipment headers.')}
            </div>
          ) : (
          <form
            onSubmit={handleCreateShipment}
            style={styles.formGrid}
            data-skip-global-action-feedback="true"
          >
            <div>
              <label style={styles.label}>{ui('Supplier')}</label>
              <select
                style={styles.input}
                value={shipmentForm.supplier_id}
                onChange={(event) =>
                  setShipmentForm((current) => ({
                    ...current,
                    supplier_id: event.target.value,
                    purchase_order_id: ''
                  }))
                }
                required
              >
                <option value="">{ui('Select supplier')}</option>
                {suppliers.map((supplier) => (
                  <option key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={styles.label}>{ui('Delivery Date')}</label>
              <input
                style={styles.input}
                type="date"
                value={shipmentForm.delivery_date}
                onChange={(event) =>
                  setShipmentForm((current) => ({
                    ...current,
                    delivery_date: event.target.value
                  }))
                }
                required
              />
            </div>

            <div>
              <label style={styles.label}>{ui('Shipment reference')}</label>
              <input
                style={styles.input}
                type="text"
                value={shipmentForm.po_number}
                onChange={(event) =>
                  setShipmentForm((current) => ({
                    ...current,
                    po_number: event.target.value
                  }))
                }
                placeholder={ui('Optional unique shipment reference')}
                maxLength={100}
              />
              <p style={styles.fieldHelp}>{ui('Leave empty to generate a unique shipment reference automatically. Do not enter the Purchase Order number here.')}</p>
            </div>

            {purchaseOrdersFeatureReady ? (
            <div>
              <div style={styles.fieldLabelRow}>
                <label style={styles.labelInline}>{ui('Linked Purchase Order')}</label>
                <span
                  style={styles.infoBadge}
                  role="note"
                  tabIndex={0}
                  aria-label={ui('Only approved Purchase Orders with remaining quantity and no other open shipment are available here. Linking does not change stock.')}
                  title={ui('Only approved Purchase Orders with remaining quantity and no other open shipment are available. Linking does not change stock.')}
                >
                  i
                </span>
              </div>
              <select
                style={styles.input}
                value={shipmentForm.purchase_order_id}
                onChange={(event) => {
                  const purchaseOrderId = event.target.value;
                  const selectedOrder = approvedPurchaseOrders.find((order) => order.id === purchaseOrderId);

                  setShipmentForm((current) => ({
                    ...current,
                    purchase_order_id: purchaseOrderId,
                    supplier_id: selectedOrder?.supplier_id || current.supplier_id
                  }));
                }}
              >
                <option value="">{ui('No linked PO yet')}</option>
                {shipmentForm.supplier_id && linkablePurchaseOrders.length === 0 ? <option value="__none__" disabled>{ui('No eligible Purchase Orders for this supplier')}</option> : null}
                {linkablePurchaseOrders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.po_number} · {order.supplier_name || order.supplier_id}
                    {order.expected_delivery_date ? ` · ${formatShipmentDate(order.expected_delivery_date)}` : ''}
                  </option>
                ))}
              </select>
              <p style={styles.fieldHelp}>{ui('Only approved Purchase Orders with remaining quantity and no other open shipment are shown. If one is missing, open its existing shipment or finish that shipment first.')}</p>
            </div>
            ) : null}

            <div style={styles.formActionRow}>
              <span style={styles.actionLabelSpacer} aria-hidden="true">{ui('Action')}</span>
              <button
                type="submit"
                style={{
                  ...styles.primaryButton,
                  ...(!canSubmitCreateShipment ? styles.primaryButtonDisabled : {})
                }}
                disabled={!canSubmitCreateShipment}
                title={
                  !canManageShipments
                    ? ui('Shipments write permission required')
                    : !shipmentForm.supplier_id || !shipmentForm.delivery_date
                      ? ui('Select a supplier and delivery date first')
                      : undefined
                }
               data-tenant-form-action="create">
                {createShipmentMutation.isPending ? ui('Creating...') : ui('Create Shipment')}
              </button>
              {!shipmentForm.supplier_id || !shipmentForm.delivery_date ? (
                <p style={styles.formActionHint}>
                  {ui('Select a supplier and delivery date before creating a shipment.')}
                </p>
              ) : null}
            </div>
          </form>
          )}
        </section>

        <div
          id="shipments-detail"
          tabIndex={-1}
          aria-label={ui('Selected Shipment')}
          style={{ ...styles.panel, scrollMarginTop: 104 }}
        >
          <div style={styles.sectionHeaderWrap}>
            <OperationalSectionHeader
              iconPath="/scanner"
              title={ui('Selected Shipment')}
              description={selectedShipment?.purchase_order_id
                ? ui('This shipment came from a purchase order. Receive the goods here.')
                : ui('Add shipment lines, receive stock into locations, document shortages, and finalize the shipment.')}
            />
          </div>

          {!selectedShipment ? (
            <div style={styles.guidedEmptyState}>
              <div style={styles.guidedEmptyStateTitle}>{ui('Select a shipment to continue')}</div>
              <div style={styles.guidedEmptyStateText}>
                {ui('Use the shipment list to open one pending or partial shipment. Operators can then choose a scan location, receive line items, and finalize the shipment.')}
              </div>
              <div style={styles.workflowGuideGrid}>
                {shipmentWorkflowSteps.map((step) => (
                  <article
                    key={step.label}
                    style={step.complete ? styles.workflowStepCardComplete : styles.workflowStepCard}
                  >
                    <div style={styles.workflowStepLabel}>{step.label}</div>
                    <div style={styles.workflowStepText}>{step.detail}</div>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <>
              {selectedShipment.purchase_order_id ? (
                <div style={{ ...styles.readOnlyNotice, marginBottom: 14 }}>
                  {ui('From PO {po}. Receive the goods below. The PO updates automatically as quantities are received.')
                    .replace('{po}', selectedShipment.linked_purchase_order_number || selectedShipment.purchase_order_id)}
                </div>
              ) : null}

              <div style={styles.workflowGuideGrid}>
                {shipmentWorkflowSteps.map((step) => (
                  <article
                    key={step.label}
                    style={step.complete ? styles.workflowStepCardComplete : styles.workflowStepCard}
                  >
                    <div style={styles.workflowStepLabel}>{step.label}</div>
                    <div style={styles.workflowStepText}>{step.detail}</div>
                  </article>
                ))}
              </div>

              <div style={styles.selectedShipmentBox}>
                <div
                  style={{
                    ...styles.selectedShipmentGrid,
                    gridTemplateColumns: isMobile
                      ? '1fr'
                      : 'repeat(auto-fit, minmax(180px, 1fr))'
                  }}
                >
                  <div>
                    <strong>{ui('Status')}</strong>
                    <div><ShipmentStatusBadge status={selectedShipment.status} label={shipmentStatusLabel(selectedShipment.status)} fallback={formatShipmentStatus(selectedShipment.status)} /></div>
                  </div>
                  <div>
                    <strong>{ui('Supplier')}</strong>
                    <div style={{ wordBreak: 'break-word' }}>
                      <ShipmentSupplier>{selectedShipment.supplier_name || selectedShipment.supplier_id}
                      {selectedShipment.supplier_retired ? ` (${ui('Retired')})` : ''}</ShipmentSupplier>
                    </div>
                  </div>
                  <div>
                    <strong>{ui('Delivery Date')}</strong>
                    {/* Previous display: <div>{formatShipmentDate(selectedShipment.delivery_date)}</div> */}
                    <div><ShipmentDeliveryDate status={selectedShipment.status} date={selectedShipment.delivery_date} label={formatShipmentDate(selectedShipment.delivery_date)} /></div>
                  </div>
                  <div>
                    <strong>{ui('Shipment reference')}</strong>
                    <div style={{ wordBreak: 'break-all' }}><ShipmentReference>{selectedShipment.po_number || '-'}</ShipmentReference></div>
                  </div>
                  <div>
                    <strong>{ui('Linked Purchase Order')}</strong>
                    <div style={{ wordBreak: 'break-all' }}>
                      {selectedShipment.linked_purchase_order_number || selectedShipment.purchase_order_id || '-'}
                    </div>
                    {selectedShipment.purchase_order_id && purchaseOrdersFeatureReady ? (
                      <>
                        <button
                          type="button"
                          style={{ ...styles.secondaryButton, marginTop: 8 }}
                          onClick={() => navigate(`/purchase-orders?purchaseOrderId=${encodeURIComponent(selectedShipment.purchase_order_id as string)}`)}
                        >
                          {ui('Open PO')}
                        </button>
                        <div style={{ marginTop: 8, color: '#64748b', fontSize: '0.85rem', lineHeight: 1.4 }}>
                          {ui('The PO updates automatically when items are received here.')}
                        </div>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              <details style={{ ...styles.advancedPanel, marginTop: 14, marginBottom: 0 }}>
                <summary style={styles.advancedSummary}>{ui('Advanced shipment details')}</summary>
                <p style={styles.panelSubtitle}>
                  {ui('Internal reference, record version, and QR payload are kept here for support, scanner troubleshooting, or detailed audit work.')}
                </p>
                <div
                  style={{
                    ...styles.selectedShipmentGrid,
                    gridTemplateColumns: isMobile ? '1fr' : 'repeat(3, minmax(0, 1fr))'
                  }}
                >
                  <div>
                    <strong>{ui('Shipment reference')}</strong>
                    <div style={{ wordBreak: 'break-all' }}>{selectedShipment.id}</div>
                  </div>
                  <div>
                    <strong>{ui('Record version')}</strong>
                    <div>{formatShipmentNumber(selectedShipment.version, 0)}</div>
                  </div>
                  <div>
                    <strong>{ui('QR payload')}</strong>
                    <div style={{ wordBreak: 'break-all' }}>{selectedShipment.qr_code}</div>
                  </div>
                </div>
              </details>

              {canManageShipments && selectedShipmentIsPending ? (
                <div style={styles.selectedActionRow}>
                  <button
                    type="button"
                    style={styles.secondaryButton}
                    onClick={() => setEditingShipment((current) => !current)}
                    disabled={updateShipmentMutation.isPending || deleteShipmentMutation.isPending}
                   data-tenant-record-action={editingShipment ? undefined : "edit"} data-tenant-form-action={editingShipment ? "cancel" : undefined}>
                    {editingShipment ? ui('Cancel Edit') : ui('Edit Shipment')}
                  </button>
                  <button
                    type="button"
                    style={styles.dangerButton}
                    data-tenant-workflow-action="delete" onClick={handleDeleteShipment}
                    disabled={deleteShipmentMutation.isPending}
                  >
                    {deleteShipmentMutation.isPending ? ui('Deleting...') : ui('Delete Shipment')}
                  </button>
                </div>
              ) : canManageShipments ? (
                <div style={styles.readOnlyNotice}>
                  {ui('Shipment header and line structure are locked after receiving starts. Receiving and finalization remain available according to your permissions.')}
                </div>
              ) : null}

              {editingShipment ? (
                <form onSubmit={handleUpdateShipment} style={styles.formGrid} data-tenant-form-region="embedded">
                  <div>
                    <label style={styles.label}>{ui('Supplier')}</label>
                    <select
                      style={styles.input}
                      value={editShipmentForm.supplier_id}
                      onChange={(event) =>
                        setEditShipmentForm((current) => ({
                          ...current,
                          supplier_id: event.target.value,
                          purchase_order_id: ''
                        }))
                      }
                      required
                    >
                      <option value="">{ui('Select supplier')}</option>
                      {suppliers.map((supplier) => (
                        <option key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={styles.label}>{ui('Delivery Date')}</label>
                    <input
                      style={styles.input}
                      type="date"
                      value={editShipmentForm.delivery_date}
                      onChange={(event) =>
                        setEditShipmentForm((current) => ({
                          ...current,
                          delivery_date: event.target.value
                        }))
                      }
                      required
                    />
                  </div>

                  <div>
                    <label style={styles.label}>{ui('Shipment reference')}</label>
                    <input
                      style={styles.input}
                      type="text"
                      value={editShipmentForm.po_number}
                      onChange={(event) =>
                        setEditShipmentForm((current) => ({
                          ...current,
                          po_number: event.target.value
                        }))
                      }
                      placeholder={ui('Optional unique shipment reference')}
                      maxLength={100}
                    />
                  </div>

                  {purchaseOrdersFeatureReady ? (
                    <div>
                      <label style={styles.label}>{ui('Linked Purchase Order')}</label>
                      <select
                        style={styles.input}
                        value={editShipmentForm.purchase_order_id}
                        onChange={(event) => {
                          const purchaseOrderId = event.target.value;
                          const selectedOrder = approvedPurchaseOrders.find((order) => order.id === purchaseOrderId);
                          setEditShipmentForm((current) => ({
                            ...current,
                            purchase_order_id: purchaseOrderId,
                            supplier_id: selectedOrder?.supplier_id || current.supplier_id
                          }));
                        }}
                      >
                        <option value="">{ui('No linked PO')}</option>
                        {editLinkablePurchaseOrders.map((order) => (
                          <option key={order.id} value={order.id}>
                            {order.po_number} · {order.supplier_name || order.supplier_id}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  <div style={styles.formActionRow}>
                    <button
                      type="submit"
                      style={styles.primaryButton}
                      disabled={updateShipmentMutation.isPending}
                     data-tenant-form-action="save">
                      {updateShipmentMutation.isPending ? ui('Saving...') : ui('Save Shipment')}
                    </button>
                  </div>
                </form>
              ) : null}

              <div
                style={{
                  ...styles.scannerReadinessSection,
                  gridTemplateColumns: isMobile ? '1fr' : '1.2fr 1fr'
                }}
              >
                <div style={styles.readinessCard}>
                  <div style={styles.readinessHeaderRow}>
                    <div>
                      <h4 style={styles.sectionTitle}>{ui('Receiving Progress')}</h4>
                      <div style={styles.inlineHint}>
                        {ui('Keep operators oriented while partially receiving the shipment.')}
                      </div>
                    </div>
                    <span style={canFinalizeSelectedShipment ? styles.progressBadgeComplete : styles.progressBadgePending}>
                      {canFinalizeSelectedShipment ? ui('Ready to finalize') : ui('{percent}% received').replace('{percent}', formatShipmentNumber(Math.round(selectedShipmentProgress), 0))}
                    </span>
                  </div>

                  <div style={styles.progressSummaryRow}>
                    {/* Previous separate totals; preserve values and the remaining metric.
                    <div style={styles.progressMetricBox}>
                      <strong>{ui('Received')}</strong>
                      <div>{formatShipmentQuantity(selectedShipmentReceivedTotal)}</div>
                    </div>
                    <div style={styles.progressMetricBox}>
                      <strong>{ui('Ordered')}</strong>
                      <div>{formatShipmentQuantity(selectedShipmentOrderedTotal)}</div>
                    </div>
                    */}
                    <div style={{ ...styles.progressMetricBox, gridColumn: 'span 2', minWidth: 0 }}>
                      <strong>{shipmentQuantityLabel(ui)}</strong>
                      <div><ShipmentQuantity received={formatShipmentQuantity(selectedShipmentReceivedTotal)} ordered={formatShipmentQuantity(selectedShipmentOrderedTotal)} /></div>
                    </div>
                    <div style={styles.progressMetricBox}>
                      <strong>{ui('Remaining')}</strong>
                      <div>{formatShipmentQuantity(selectedShipmentRemainingTotal)}</div>
                    </div>
                  </div>

                  <div style={styles.progressBarTrack} aria-label={ui('Shipment receive progress')}>
                    <div
                      style={{
                        ...styles.progressBarFill,
                        width: `${selectedShipmentProgress}%`
                      }}
                    />
                  </div>

                  <div style={canFinalizeSelectedShipment ? styles.finalizeReadyBanner : styles.finalizeBlockedBanner}>
                    {finalizeReadinessMessage}
                  </div>
                </div>

                <div style={styles.readinessCard}>
                  <div style={styles.readinessHeaderRow}>
                    <div>
                      <h4 style={styles.sectionTitle}>{ui('Scanner Readiness')}</h4>
                      <div style={styles.inlineHint}>
                        {ui('Make scan destination explicit before operators open the scanner.')}
                      </div>
                    </div>
                    <span style={scannerReceivingReady ? styles.readinessStatusReady : styles.readinessStatusBlocked}>
                      {scannerReceivingReady
                        ? ui('Ready to scan')
                        : !canReceiveShipments
                          ? ui('Receive permission required')
                          : selectedShipment?.status === 'received' || !hasRemainingQuantity
                            ? ui('Receiving closed')
                            : !hasShipmentItems
                              ? ui('Items required')
                              : ui('Location required')}
                    </span>
                  </div>

                  <label style={styles.label}>
                    {ui('Default receiving location')}
                    <div style={styles.inlineHint}>{ui('Required for barcode scanning and auto-receive')}</div>
                  </label>

                  <select
                    style={styles.input}
                    value={selectedScannerLocationId}
                    onChange={(event) => setSelectedScannerLocationId(event.target.value)}
                    disabled={!canReceiveShipments}
                    title={!canReceiveShipments ? ui('Shipment receive permission is required') : undefined}
                  >
                    <option value="">{ui('Select location')}</option>
                    {storageLocations.map((location) => (
                      <option key={location.id} value={location.id}>
                        {location.name}
                      </option>
                    ))}
                  </select>

                  {!canReceiveShipments ? (
                    <div style={styles.scanWarningBanner}>
                      {ui('The current role can review shipments but cannot receive stock. Shipment receive permission is required for barcode receiving.')}
                    </div>
                  ) : !hasStorageLocations ? (
                    <div style={styles.scanWarningBanner}>
                      {ui('No storage locations are available for this tenant. Create a storage location before scanning or receiving inventory.')}
                    </div>
                  ) : selectedShipment?.status === 'received' ? (
                    <div style={styles.scanWarningBanner}>
                      {ui('This shipment is finalized. Barcode receiving is closed.')}
                    </div>
                  ) : !hasShipmentItems ? (
                    <div style={styles.scanWarningBanner}>
                      {ui('Add at least one shipment item before barcode receiving.')}
                    </div>
                  ) : !hasRemainingQuantity ? (
                    <div style={styles.scanReadyBanner}>
                      {ui('All shipment items are already fully received.')}
                    </div>
                  ) : selectedScannerLocationId ? (
                    <div style={styles.scanReadyBanner}>
                      {ui('Scanning into:')} <strong>{selectedScannerLocationName}</strong>
                    </div>
                  ) : (
                    <div style={styles.scanWarningBanner}>
                      {ui('Default receiving location required before scanning.')}
                    </div>
                  )}
                </div>
              </div>

              <div style={styles.sectionDivider} />

              <h4 style={styles.sectionTitle}>{ui('Add Shipment Item')}</h4>
              {!canManageShipmentItems ? (
                <div style={styles.readOnlyNotice}>
                  {ui('This role can review shipment lines but cannot add or change ordered shipment items.')}
                </div>
              ) : !selectedShipmentIsPending ? (
                <div style={styles.readOnlyNotice}>
                  {ui('Ordered shipment lines are locked because receiving has already started. Continue with receiving and discrepancy documentation below.')}
                </div>
              ) : (
              <form
                onSubmit={handleAddShipmentItem}
                style={styles.formGrid}
                data-skip-global-action-feedback="true" data-tenant-form-region="embedded"
              >
                <div>
                  <label style={styles.label}>{ui('Product')}</label>
                  <select
                    style={styles.input}
                    value={itemForm.product_id}
                    onChange={(event) =>
                      setItemForm((current) => ({
                        ...current,
                        product_id: event.target.value
                      }))
                    }
                    required
                  >
                    <option value="">{ui('Select product')}</option>
                    {shipmentProductOptions.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name}
                        {product.barcode ? ` · ${product.barcode}` : ''}
                      </option>
                    ))}
                  </select>
                  {selectedShipment ? (
                    <div style={styles.inlineHint}>
                      {selectedShipment.purchase_order_id
                        ? ui('List is limited to Products on the linked Purchase Order.')
                        : ui('List is limited to Products currently supplied by this shipment supplier.')}
                    </div>
                  ) : null}
                </div>

                <div>
                  <label style={styles.label}>{ui('Quantity')}</label>
                  <input
                    style={styles.input}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={itemForm.quantity}
                    onChange={(event) =>
                      setItemForm((current) => ({
                        ...current,
                        quantity: event.target.value
                      }))
                    }
                    required
                  />
                </div>

                <div>
                  <label style={styles.label}>{ui('Unit Cost')}</label>
                  <input
                    style={styles.input}
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemForm.unit_cost}
                    onChange={(event) =>
                      setItemForm((current) => ({
                        ...current,
                        unit_cost: event.target.value
                      }))
                    }
                    placeholder={ui('Optional cost per unit')}
                  />
                  <div style={styles.inlineHint}>
                    {ui('Used by inventory valuation reports after receiving.')}
                  </div>
                </div>

                <div>
                  <label style={styles.label}>{ui('Planned Storage Location')}</label>
                  <select style={styles.input} value={itemForm.storage_location_id} onChange={(event) => setItemForm((current) => ({ ...current, storage_location_id: event.target.value }))}>
                    <option value="">{ui('Set when receiving')}</option>
                    {storageLocations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={styles.label}>{ui('Lot Number')}</label>
                  <input style={styles.input} value={itemForm.lot_number} onChange={(event) => setItemForm((current) => ({ ...current, lot_number: event.target.value }))} placeholder={ui('Optional; can be confirmed at receipt')} />
                </div>
                <div>
                  <label style={styles.label}>{ui('Batch Number')}</label>
                  <input style={styles.input} value={itemForm.batch_number} onChange={(event) => setItemForm((current) => ({ ...current, batch_number: event.target.value }))} placeholder={ui('Optional; can be confirmed at receipt')} />
                </div>
                <div>
                  <label style={styles.label}>{ui('Manufactured Date')}</label>
                  <input style={styles.input} type="date" value={itemForm.manufactured_at} onChange={(event) => setItemForm((current) => ({ ...current, manufactured_at: event.target.value }))} />
                </div>
                <div>
                  <label style={styles.label}>{ui('Expiry Date')}</label>
                  <input style={styles.input} type="date" value={itemForm.expiry_date} onChange={(event) => setItemForm((current) => ({ ...current, expiry_date: event.target.value }))} />
                </div>

                <div style={styles.formActionRow}>
                  <button
                    type="submit"
                    style={{
                      ...styles.primaryButton,
                      ...(!canSubmitShipmentItem ? styles.primaryButtonDisabled : {})
                    }}
                    disabled={!canSubmitShipmentItem}
                    data-tenant-form-action="create" title={
                      !canManageShipmentItems
                        ? ui('Shipment item write permission required')
                        : !itemForm.product_id
                          ? ui('Select a product before adding the shipment item')
                          : undefined
                    }
                  >
                    {addShipmentItemMutation.isPending ? ui('Adding...') : ui('Add Shipment Item')}
                  </button>
                  {!itemForm.product_id ? (
                    <div style={styles.inlineHint}>{ui('Select a product before adding a shipment item.')}</div>
                  ) : null}
                </div>
              </form>
              )}

              <div style={styles.sectionDivider} />

              <div
                style={{
                  ...styles.itemsHeaderRow,
                  flexDirection: isMobile ? 'column' : 'row',
                  alignItems: isMobile ? 'stretch' : 'flex-start'
                }}
              >
                <div style={styles.itemsHeaderContent}>
                  <h4 style={styles.sectionTitle}>{ui('Shipment Items')}</h4>

                  <div style={styles.defaultLocationSummary}>
                    <strong>{ui('Default receiving location:')}</strong>{' '}
                    {selectedScannerLocationId ? selectedScannerLocationName : ui('Not selected')}
                    <div style={styles.inlineHint}>
                      {selectedScannerLocationId
                        ? ui('Scanner is ready and will receive matched items into this location.')
                        : ui('Barcode scanning stays disabled until a scan destination is chosen above.')}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    ...styles.shipmentItemActionRow,
                    flexDirection: isMobile ? 'column' : 'row',
                    alignItems: isMobile ? 'stretch' : 'flex-start',
                    justifyContent: isMobile ? 'stretch' : 'flex-end',
                    width: isMobile ? '100%' : undefined
                  }}
                >
                  <button
                    type="button"
                    style={{
                      ...styles.scannerButton,
                      width: isMobile ? '100%' : undefined,
                      ...(scannerReceivingReady ? {} : styles.scannerButtonDisabled)
                    }}
                    onClick={openProductScanner}
                    data-skip-global-action-feedback="true"
                    disabled={!scannerReceivingReady}
                    title={scannerReceivingBlockedReason || ui('Open receiving barcode scanner')}
                  >
                    {ui('Scan Barcode')}
                  </button>

                  {!selectedShipment.purchase_order_id ? (
                    <div
                      style={{
                        ...styles.emailSupplierActionBlock,
                        width: isMobile ? '100%' : undefined
                      }}
                    >
                      <button
                        type="button"
                        style={{
                          ...styles.emailSupplierButton,
                          width: '100%',
                          ...(!canSendShipments || shipmentItems.length === 0
                            ? styles.emailSupplierButtonDisabled
                            : {})
                        }}
                        onClick={handleSendShipmentToSupplier}
                        disabled={
                          previewShipmentSupplierEmailMutation.isPending ||
                          sendShipmentToSupplierMutation.isPending ||
                          !canSendShipments ||
                          shipmentItems.length === 0
                        }
                        title={
                          !canSendShipments
                            ? ui('Shipments send permission required')
                            : shipmentItems.length === 0
                              ? ui('Add at least one shipment item before emailing the supplier')
                              : ui('Open a supplier email preview. Nothing is sent until you confirm in the preview.')
                        }
                      >
                        {previewShipmentSupplierEmailMutation.isPending
                          ? ui('Preparing Preview...')
                          : ui('Preview & Send Supplier Shipment Request')}
                      </button>

                      <div style={styles.emailSupplierHint}>
                        {ui('Opens a confirmation preview first. The Receiving QR identifies this shipment on arrival.')}
                      </div>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    style={{
                      ...styles.finalizeButton,
                      width: isMobile ? '100%' : undefined,
                      ...(!canFinalizeShipments || !canFinalizeSelectedShipment ? styles.finalizeButtonDisabled : {})
                    }}
                    data-tenant-workflow-action="receive" onClick={handleFinalizeShipment}
                    disabled={
                      finalizeShipmentMutation.isPending ||
                      selectedShipment.status === 'received' ||
                      !canFinalizeShipments ||
                      !canFinalizeSelectedShipment
                    }
                    title={!canFinalizeShipments ? ui('Shipments finalize permission required') : finalizeReadinessMessage}
                  >
                    {finalizeShipmentMutation.isPending ? ui('Finalizing...') : ui('Finalize Shipment')}
                  </button>
                </div>
              </div>

              {incompleteShipmentLinesWithoutReason.length > 0 ? (
                <div style={styles.finalizeBlockedBanner}>
                  {ui('Finalization blocked: {count} incomplete line(s) do not have a saved discrepancy reason.')
                    .replace('{count}', formatShipmentNumber(incompleteShipmentLinesWithoutReason.length, 0))}
                </div>
              ) : null}

              {!canViewShipmentItems ? (
                <div style={styles.readOnlyNotice}>
                  {ui('Shipment item details are not available to this role. No line-level data has been loaded.')}
                </div>
              ) : shipmentItemsQuery.isError ? (
                <div style={styles.errorBox}>
                  {ui('Shipment items could not be loaded.')} {shipmentItemsQuery.error instanceof ApiError ? shipmentItemsQuery.error.message : ui('Refresh the selected shipment and try again.')}
                </div>
              ) : shipmentItemsQuery.isLoading ? (
                <p style={styles.emptyState}>{ui('Loading shipment items...')}</p>
              ) : shipmentItems.length === 0 ? (
                <p style={styles.emptyState}>{ui('No shipment items yet.')}</p>
              ) : (
                <div style={styles.mobileItemCardList}>
                  {shipmentItems.map((item) => {
                    const ordered = toNumber(item.quantity);
                    const received = toNumber(item.received_quantity);
                    const remaining = Math.max(quantitySubtract(ordered, received), 0);
                    const draft = getReceiveDraft(item);
                    const isHighlighted = item.id === highlightedItemId;
                    const hasSavedShortageReason = Boolean(item.discrepancy_reason?.trim());
                    const effectiveReceiveLocationId =
                      draft.storage_location_id ||
                      selectedScannerLocationId ||
                      item.storage_location_id ||
                      (storageLocations.length === 1 ? storageLocations[0].id : '');
                    const parsedReceiveQuantity = receiptBaseQuantity(Number(draft.quantity_received || 0), draft.uom_code, item.base_uom, item.uom_conversions);
                    // A planned full receipt does not need a shortage reason. Preserve the
                    // separate, optional zero-delivery shortage-recording action below.
                    const draftLeavesShortage =
                      !Number.isFinite(parsedReceiveQuantity) ||
                      parsedReceiveQuantity < remaining ||
                      Number(draft.shortage_quantity || 0) > 0;
                    const exceptionalReceiveQuantity =
                      Math.max(Number(draft.damaged_quantity || 0), 0) +
                      Math.max(Number(draft.rejected_quantity || 0), 0) +
                      Math.max(Number(draft.quarantine_quantity || 0), 0);
                    const receiveQuantityIsValid =
                      Number.isFinite(parsedReceiveQuantity) &&
                      parsedReceiveQuantity >= 0 &&
                      parsedReceiveQuantity <= remaining &&
                      (parsedReceiveQuantity > 0 || exceptionalReceiveQuantity > 0);
                    const canSubmitReceiveLine =
                      canReceiveShipments &&
                      remaining > 0 &&
                      selectedShipment.status !== 'received' &&
                      Boolean(effectiveReceiveLocationId) &&
                      receiveQuantityIsValid &&
                      !receiveShipmentMutation.isPending;
                    const receiveLineDisabledReason = !canReceiveShipments
                      ? ui('Shipments receive permission required.')
                      : remaining <= 0
                        ? ui('This line is already fully received.')
                        : selectedShipment.status === 'received'
                          ? ui('This shipment is already received.')
                          : !effectiveReceiveLocationId
                            ? ui('Select a storage location before receiving this line.')
                            : !receiveQuantityIsValid
                              ? ui('Enter usable quantity up to {quantity}, or record damaged, rejected, or quarantine quantity.').replace('{quantity}', formatLocalizedNumber(remaining, locale, { maximumFractionDigits: 10 }))
                              : null;

                    return (
                      <div
                        key={item.id}
                        id={'shipment-line-' + item.id}
                        style={{
                          ...styles.mobileItemCard,
                          ...(isHighlighted ? styles.mobileItemCardHighlighted : {})
                        }}
                      >
                        <div style={styles.mobileItemCardHeader}>
                          <div style={styles.mobileItemCardTitle}>
                            {item.product_name || item.product_id}
                            {item.product_retired ? ` (${ui('Retired')})` : ''}
                          </div>
                          <div style={styles.mobileBadgeRow}>
                            {isHighlighted ? (
                              <span style={styles.mobileScannedBadge}>{ui('Scanned Match')}</span>
                            ) : null}

                            <span
                              style={
                                remaining <= 0 ? styles.mobileDoneBadge : styles.mobilePendingBadge
                              }
                            >
                              {remaining <= 0 ? ui('Received') : ui('{quantity} remaining').replace('{quantity}', formatLocalizedNumber(remaining, locale, { maximumFractionDigits: 10 }))}
                            </span>

                            {remaining > 0 && hasSavedShortageReason ? (
                              <span style={styles.mobileDiscrepancyBadge}>{ui('Reason saved')}</span>
                            ) : null}
                          </div>
                        </div>

                        <div style={styles.mobileItemMetaGrid}>
                          <div>
                            <strong>{ui('Ordered')}</strong>
                            <div>{formatShipmentQuantity(ordered)}</div>
                          </div>
                          <div>
                            <strong>{ui('Received')}</strong>
                            <div>{formatShipmentQuantity(received)}</div>
                          </div>
                          <div>
                            <strong>{ui('Remaining')}</strong>
                            <div>{formatLocalizedNumber(remaining, locale, { maximumFractionDigits: 10 })}</div>
                          </div>
                          <div>
                            <strong>{ui('Unit Cost')}</strong>
                            <div>{item.unit_cost === null || item.unit_cost === undefined || item.unit_cost === '' ? '-' : formatShipmentCurrency(item.unit_cost, item.unit_cost_currency)}</div>
                          </div>
                          <div>
                            <strong>{ui('Recorded Location')}</strong>
                            <div style={{ wordBreak: 'break-word' }}>
                              {item.storage_location_name || item.storage_location_id || '-'}
                              {item.storage_location_retired ? ` (${ui('Retired')})` : ''}
                            </div>
                          </div>
                          <div>
                            <strong>{ui('Lot / Batch')}</strong>
                            <div>{[item.lot_number ? `${ui('Lot')} ${item.lot_number}` : '', item.batch_number ? `${ui('Batch')} ${item.batch_number}` : ''].filter(Boolean).join(' · ') || '-'}</div>
                          </div>
                          <div>
                            <strong>{ui('Expiry')}</strong>
                            <div>{item.expiry_date ? formatShipmentDate(item.expiry_date) : '-'}</div>
                          </div>
                          <div>
                            <strong>{ui('Receiving Exceptions')}</strong>
                            <div>{ui('Short {shortage} · Over {overage} · Damaged {damaged} · Rejected {rejected} · Quarantine {quarantine}').replace('{shortage}', formatShipmentQuantity(item.shortage_quantity)).replace('{overage}', formatShipmentQuantity(item.overage_quantity)).replace('{damaged}', formatShipmentQuantity(item.damaged_quantity)).replace('{rejected}', formatShipmentQuantity(item.rejected_quantity)).replace('{quarantine}', formatShipmentQuantity(item.quarantine_quantity))}</div>
                          </div>
                        </div>

                        {canManageShipmentItems && selectedShipmentIsPending ? (
                          <div style={styles.itemManagementPanel} data-tenant-form-region="titled">
                            <div style={styles.itemManagementHeading}>
                              <div style={styles.itemManagementTitle} data-tenant-form-region-heading="plain">{ui('Edit ordered quantity')}</div>
                              <div style={styles.fieldHint}>{ui('Changes the shipment line only; it does not receive stock.')}</div>
                            </div>
                            <div style={styles.itemManagementInputBlock}>
                              <label style={styles.label}>{ui('Ordered Quantity')}</label>
                              <input
                                style={styles.input}
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={itemEditDrafts[item.id] ?? String(ordered)}
                                onChange={(event) => updateItemEditDraft(item.id, event.target.value)}
                              />
                            </div>
                            <div style={styles.itemManagementActions}>
                              <button
                                type="button"
                                style={styles.secondaryButton}
                                onClick={() => handleUpdateShipmentItem(item)}
                                disabled={updateShipmentItemMutation.isPending}
                               data-tenant-form-action="save">
                                {updateShipmentItemMutation.isPending ? ui('Saving...') : ui('Save ordered quantity')}
                              </button>
                              <button
                                type="button"
                                style={styles.dangerButton}
                                data-tenant-workflow-action="delete" onClick={() => handleDeleteShipmentItem(item)}
                                disabled={deleteShipmentItemMutation.isPending}
                              >
                                {deleteShipmentItemMutation.isPending ? ui('Deleting...') : ui('Remove shipment line')}
                              </button>
                            </div>
                          </div>
                        ) : null}

                        {remaining > 0 && item.discrepancy_reason ? (
                          <div style={styles.savedReasonBox}>
                            {ui('Saved discrepancy reason:')} {item.discrepancy_reason}
                          </div>
                        ) : null}

                        <div style={styles.receiveLinePanel} data-tenant-form-region="titled">
                          <div style={styles.receiveLinePanelTitle} data-tenant-form-region-heading="plain">{ui('Receive this line')}</div>
                          <div style={styles.receiveLineGrid}>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Storage Location')}</label>
                              <select
                                style={styles.input}
                                value={draft.storage_location_id}
                                onChange={(event) =>
                                  updateReceiveDraft(item.id, (current) => ({
                                    ...current,
                                    storage_location_id: event.target.value
                                  }))
                                }
                              >
                                <option value="">{ui('Select location')}</option>
                                {storageLocations.map((location) => (
                                  <option key={location.id} value={location.id}>
                                    {location.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Usable Quantity Received')}</label>
                              <input
                                style={styles.input}
                                type="number"
                                min="0"
                                step="0.0001"
                                value={draft.quantity_received}
                                onChange={(event) =>
                                  updateReceiveDraft(item.id, (current) => ({
                                    ...current,
                                    quantity_received: event.target.value
                                  }))
                                }
                              />
                            </div>

                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Unit of Measure')}</label>
                              <input
                                style={styles.input}
                                value={draft.uom_code}
                                placeholder={ui('Leave blank for base unit; e.g. CASE')}
                                onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, uom_code: event.target.value }))}
                              />
                              <div style={styles.fieldHelp}>{Number.isFinite(parsedReceiveQuantity) ? `${formatShipmentQuantity(parsedReceiveQuantity)} ${item.base_uom || ''} / ${formatShipmentQuantity(remaining)} ${item.base_uom || ''}` : ui('Unit is not configured for this product.')}</div>
                            </div>

                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Serial Numbers')}</label>
                              <textarea
                                style={{ ...styles.input, minHeight: 72, resize: 'vertical' }}
                                value={draft.serial_numbers}
                                placeholder={ui('One serial per received unit when serial tracking requires it')}
                                onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, serial_numbers: event.target.value }))}
                              />
                            </div>

                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Lot Number')}</label>
                              <input style={styles.input} value={draft.lot_number} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, lot_number: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Batch Number')}</label>
                              <input style={styles.input} value={draft.batch_number} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, batch_number: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Manufactured Date')}</label>
                              <input style={styles.input} type="date" value={draft.manufactured_at} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, manufactured_at: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Expiry Date')}</label>
                              <input style={styles.input} type="date" value={draft.expiry_date} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, expiry_date: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Shortage Quantity')}</label>
                              <input style={styles.input} type="number" min="0" step="0.0001" value={draft.shortage_quantity} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, shortage_quantity: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Overage Quantity')}</label>
                              <input style={styles.input} type="number" min="0" step="0.0001" value={draft.overage_quantity} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, overage_quantity: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Damaged Quantity')}</label>
                              <input style={styles.input} type="number" min="0" step="0.0001" value={draft.damaged_quantity} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, damaged_quantity: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Rejected Quantity')}</label>
                              <input style={styles.input} type="number" min="0" step="0.0001" value={draft.rejected_quantity} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, rejected_quantity: event.target.value }))} />
                            </div>
                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Quarantine Quantity')}</label>
                              <input style={styles.input} type="number" min="0" step="0.0001" value={draft.quarantine_quantity} onChange={(event) => updateReceiveDraft(item.id, (current) => ({ ...current, quarantine_quantity: event.target.value }))} />
                            </div>

                            <div style={styles.receiveLineFieldWide}>
                              <label style={styles.label}>{ui('Discrepancy Reason')}</label>
                              <div style={styles.shortageReasonRow}>
                                <input
                                  style={{ ...styles.input, ...styles.shortageReasonInput }}
                                  type="text"
                                  placeholder={ui('Required only if this line remains short')}
                                  value={draft.discrepancy_reason}
                                  maxLength={1000}
                                  onChange={(event) =>
                                    updateReceiveDraft(item.id, (current) => ({
                                      ...current,
                                      discrepancy_reason: event.target.value
                                    }))
                                  }
                                />
                                {remaining > 0 && selectedShipment.status !== 'received' && canReceiveShipments ? (
                                  <button
                                    type="button"
                                    data-skip-global-action-feedback="true"
                                    style={{
                                      ...styles.secondaryButton,
                                      ...((recordReceivingDiscrepancyMutation.isPending || !draft.discrepancy_reason.trim())
                                        ? styles.secondaryButtonDisabled
                                        : {})
                                    }}
                                    onClick={() => handleSaveShortageReason(item)}
                                    disabled={
                                      recordReceivingDiscrepancyMutation.isPending ||
                                      !draft.discrepancy_reason.trim()
                                    }
                                    title={
                                      !draft.discrepancy_reason.trim()
                                        ? draftLeavesShortage
                                          ? ui('Enter a discrepancy reason first.')
                                          : ui('Required only if this line remains short')
                                        : ui('Save a shortage reason without receiving stock. Use this when the supplier delivered zero or the line will remain short.')
                                    }
                                   data-tenant-form-action="save">
                                    {recordReceivingDiscrepancyMutation.isPending ? ui('Saving reason...') : ui('Save shortage reason')}
                                  </button>
                                ) : null}
                              </div>
                              {remaining > 0 && canReceiveShipments && selectedShipment.status !== 'received' && draftLeavesShortage ? (
                                <div style={styles.inlineHint}>
                                  {!draft.discrepancy_reason.trim()
                                    ? ui('Enter a discrepancy reason first.')
                                    : ui('If no units arrived, enter the shortage reason and save it without receiving stock.')}
                                </div>
                              ) : null}
                            </div>

                            <div style={styles.receiveLineField}>
                              <label style={styles.label}>{ui('Receiving Note')}</label>
                              <input
                                style={styles.input}
                                type="text"
                                placeholder={ui('Optional receiving note')}
                                value={draft.receiving_note}
                                maxLength={4000}
                                onChange={(event) =>
                                  updateReceiveDraft(item.id, (current) => ({
                                    ...current,
                                    receiving_note: event.target.value
                                  }))
                                }
                              />
                            </div>

                            <div style={styles.receiveLineActionBlock}>
                              <button
                                type="button"
                                data-skip-global-action-feedback="true"
                                style={{
                                  ...styles.mobileReceiveButton,
                                  ...(!canSubmitReceiveLine ? styles.mobileReceiveButtonDisabled : {})
                                }}
                                data-tenant-workflow-action="receive" onClick={() => handleReceiveLine(item)}
                                disabled={!canSubmitReceiveLine}
                                title={receiveLineDisabledReason || ui('Receive this shipment line into stock.')}
                              >
                                {receiveShipmentMutation.isPending ? ui('Receiving...') : ui('Receive Item')}
                              </button>
                              {receiveLineDisabledReason ? (
                                <div style={styles.inlineHint}>{receiveLineDisabledReason}</div>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

              )}
            </>
          )}
        </div>
      </div>

      {canAutoReorderShipments ? (
        <section id="shipments-advanced" style={styles.panel}>
          <div style={styles.sectionHeaderWrap}>
            <OperationalSectionHeader
              iconPath="/admin-system"
              title={ui('Advanced shipment controls')}
              description={ui('Less common legacy actions stay separated from the normal receiving workflow.')}
            />
          </div>
          <details style={{ ...styles.advancedPanel, marginBottom: 0 }}>
            <summary style={styles.advancedSummary}>{ui('Legacy direct reorder')}</summary>
            <p style={styles.panelSubtitle}>
              {ui('This older shortcut creates pending shipments directly from low-stock rules. Use Procurement Recommendations or Replenishment Planning for normal governed purchasing.')}
            </p>
            <button
              type="button"
              style={styles.secondaryButton}
              data-tenant-workflow-action="operation" onClick={handleAutoReorderShipments}
              disabled={autoReorderShipmentMutation.isPending}
            >
              {autoReorderShipmentMutation.isPending ? ui('Running direct reorder...') : ui('Run direct reorder')}
            </button>
          </details>
        </section>
      ) : null}

      {supplierEmailPreview ? (
        <div style={styles.emailPreviewOverlay} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeSupplierEmailPreview(); }}>
          <section style={styles.emailPreviewModal} role="dialog" aria-modal="true" aria-labelledby="supplier-email-preview-title" data-tenant-form-region="dialog">
            <div style={styles.emailPreviewHeader}>
              <div>
                <h3 id="supplier-email-preview-title" style={styles.emailPreviewTitle} data-tenant-form-region-heading="plain">{ui('Supplier Email Preview')}</h3>
                <div style={styles.inlineHint}>{ui('Review the recipient, message, {documentTitle}, and Receiving QR. Nothing has been sent yet.').replace('{documentTitle}', supplierEmailPreview.document.document_title)}</div>
              </div>
              <button type="button" style={styles.secondaryButton} onClick={closeSupplierEmailPreview} disabled={sendShipmentToSupplierMutation.isPending}>{ui('Close')}</button>
            </div>

            <div style={styles.emailPreviewFields}>
              <label style={styles.field}>
                <span style={styles.label}>{ui('To')}</span>
                <input type="email" style={styles.input} value={supplierEmailRecipient} onChange={(event) => setSupplierEmailRecipient(event.target.value)} disabled={sendShipmentToSupplierMutation.isPending} />
              </label>
              <label style={styles.field}>
                <span style={styles.label}>{ui('Subject')}</span>
                <input style={{ ...styles.input, background: '#f9fafb' }} value={supplierEmailPreview.subject} readOnly />
              </label>
              <label style={{ ...styles.field, gridColumn: '1 / -1' }}>
                <span style={styles.label}>{ui('Optional email message')}</span>
                <textarea style={{ ...styles.input, minHeight: 78, resize: 'vertical' }} value={supplierEmailMessage} onChange={(event) => setSupplierEmailMessage(event.target.value)} maxLength={4000} disabled={sendShipmentToSupplierMutation.isPending} placeholder={ui('Optional message to supplier')} />
              </label>
            </div>

            <div style={styles.documentPreview}>
              <div style={styles.documentPreviewHeader}>
                <div>
                  <div style={styles.documentTitle}>{supplierEmailPreview.document.document_title}</div>
                  <div style={styles.inlineHint}>
                    {supplierEmailPreview.document.linked_purchase_order_id ? ui('PO / Reference') : ui('Shipment reference')}: {supplierEmailPreview.document.po_number || supplierEmailPreview.document.shipment_id}
                  </div>
                </div>
                {supplierEmailPreview.qr_image_data_uri ? (
                  <img src={supplierEmailPreview.qr_image_data_uri} alt={ui('Receiving QR code')} style={styles.previewQr} />
                ) : null}
              </div>

              <div style={styles.documentPartyGrid}>
                <div style={styles.documentPartyCard}>
                  <strong>{ui('Buyer / Delivery To')}</strong>
                  <span>{supplierEmailPreview.document.buyer.name}</span>
                  <span>{supplierEmailPreview.document.buyer.address || ui('Business address not recorded')}</span>
                  <span>{supplierEmailPreview.document.buyer.email || ui('Business email not recorded')}</span>
                  <span>{supplierEmailPreview.document.buyer.phone || ui('Business phone not recorded')}</span>
                  {supplierEmailPreview.document.buyer.tax_id ? <span>{ui('Tax / VAT ID:')} {supplierEmailPreview.document.buyer.tax_id}</span> : null}
                </div>
                <div style={styles.documentPartyCard}>
                  <strong>{ui('Supplier')}</strong>
                  <span>{supplierEmailPreview.document.supplier.name}</span>
                  <span>{supplierEmailPreview.document.supplier.address || ui('Supplier address not recorded')}</span>
                  <span>{supplierEmailPreview.document.supplier.email || supplierEmailRecipient}</span>
                  <span>{supplierEmailPreview.document.supplier.phone || ui('Supplier phone not recorded')}</span>
                  {supplierEmailPreview.document.supplier.tax_id ? <span>{ui('Tax / VAT ID:')} {supplierEmailPreview.document.supplier.tax_id}</span> : null}
                </div>
              </div>

              <div style={styles.documentMetaGrid}>
                <span><strong>{ui('Issue:')}</strong> {formatShipmentDate(supplierEmailPreview.document.issue_date)}</span>
                <span><strong>{ui('Expected delivery:')}</strong> {formatShipmentDate(supplierEmailPreview.document.expected_delivery_date)}</span>
                <span><strong>{ui('Delivery address:')}</strong> {supplierEmailPreview.document.delivery_address || ui('Not specified')}</span>
                {supplierEmailPreview.document.show_pricing ? (
                  <>
                    <span><strong>{ui('Payment terms:')}</strong> {supplierEmailPreview.document.payment_terms || ui('Not specified')}</span>
                    <span><strong>{ui('Approved by:')}</strong> {supplierEmailPreview.document.approved_by || ui('Not specified')}</span>
                    <span><strong>{ui('Currency:')}</strong> {supplierEmailPreview.document.currency || ui('Not specified')}</span>
                  </>
                ) : null}
              </div>
                            <div style={styles.tableWrapper}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>{ui('SKU')}</th>
                      <th style={styles.th}>{ui('Product')}</th>
                      <th style={styles.th}>{ui('Qty')}</th>
                      <th style={styles.th}>{ui('UoM')}</th>
                      {supplierEmailPreview.document.show_pricing ? <th style={styles.th}>{ui('Unit price')}</th> : null}
                      {supplierEmailPreview.document.show_pricing ? <th style={styles.th}>{ui('Line total')}</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {supplierEmailPreview.document.items.map((item) => (
                      <tr key={item.product_id}>
                        <td style={styles.td}>{item.supplier_sku || ui('Not specified')}</td>
                        <td style={styles.td}>{item.product_name}</td>
                        <td style={styles.td}>{formatShipmentQuantity(item.quantity)}</td>
                        <td style={styles.td}>{item.unit || ui('Not specified')}</td>
                        {supplierEmailPreview.document.show_pricing ? (
                          <td style={styles.td}>{item.unit_price == null ? ui('Not specified') : formatShipmentCurrency(item.unit_price, supplierEmailPreview.document.currency)}</td>
                        ) : null}
                        {supplierEmailPreview.document.show_pricing ? (
                          <td style={styles.td}>{item.line_total == null ? ui('Not specified') : formatShipmentCurrency(item.line_total, supplierEmailPreview.document.currency)}</td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {supplierEmailPreview.document.show_pricing ? (
                <div style={styles.documentTotal}>
                  <strong>{ui('Order subtotal:')}</strong> {supplierEmailPreview.document.subtotal == null ? ui('Not specified') : formatShipmentCurrency(supplierEmailPreview.document.subtotal, supplierEmailPreview.document.currency)}
                </div>
              ) : null}
              {supplierEmailPreview.document.show_pricing && supplierEmailPreview.document.pricing_complete === false ? (
                <div style={styles.emailPreviewWarning}>{ui('One or more lines do not have a recorded unit price. The document shows “Not specified” rather than inventing a value.')}</div>
              ) : null}
              <div style={styles.qrPurposeBox}>
                <strong>{ui('Receiving QR Code')}</strong>
                <span>{supplierEmailPreview.document.qr_code}</span>
                <span>{supplierEmailPreview.document.qr_purpose}</span>
              </div>
              <div style={styles.attachmentLine}>{ui('PDF attachment:')} <strong>{supplierEmailPreview.document.pdf_filename}</strong></div>
            </div>

            <div style={styles.emailConfirmationBox}>
              {ui('This email and attached {documentTitle} will be sent to {recipient}.').replace('{documentTitle}', supplierEmailPreview.document.document_title).replace('{recipient}', supplierEmailRecipient || ui('the entered recipient'))}
            </div>
            <div style={styles.emailPreviewActions}>
              <button type="button" style={styles.secondaryButton} onClick={closeSupplierEmailPreview} disabled={sendShipmentToSupplierMutation.isPending} data-tenant-form-action="cancel">{ui('Cancel')}</button>
              <button type="button" style={styles.emailSupplierButton} onClick={handleConfirmSupplierEmailSend} disabled={sendShipmentToSupplierMutation.isPending || !supplierEmailRecipient.trim()}>
                {sendShipmentToSupplierMutation.isPending ? ui('Sending...') : ui('Confirm & Send Email')}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  emailPreviewOverlay: { position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(15, 23, 42, 0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 },
  emailPreviewModal: { width: 'min(1080px, 96vw)', maxHeight: '92vh', overflowY: 'auto', background: '#ffffff', borderRadius: 14, border: '1px solid #e2e8f0', boxShadow: '0 24px 70px rgba(15,23,42,0.28)', padding: 22, display: 'grid', gap: 18 },
  emailPreviewHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 },
  emailPreviewTitle: { margin: 0, fontSize: 22 },
  emailPreviewFields: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 },
  documentPreview: { border: '1px solid #d1d5db', borderRadius: 12, padding: 18, display: 'grid', gap: 15, background: '#ffffff' },
  documentPreviewHeader: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 18 },
  documentTitle: { fontSize: 20, fontWeight: 800 },
  previewQr: { width: 128, height: 128, objectFit: 'contain', border: '1px solid #e5e7eb', padding: 5, background: '#fff' },
  documentPartyGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12 },
  documentPartyCard: { border: '1px solid #e5e7eb', borderRadius: 10, padding: 12, display: 'grid', gap: 4, whiteSpace: 'pre-line' },
  documentMetaGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8, fontSize: 13 },
  documentNotes: { padding: 10, background: '#f8fafc', borderRadius: 8, whiteSpace: 'pre-wrap' },
  documentTotal: { textAlign: 'right', fontSize: 16 },
  emailPreviewWarning: { padding: 10, borderRadius: 8, background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a' },
  qrPurposeBox: { display: 'grid', gap: 5, padding: 12, borderRadius: 10, background: '#f8fafc', border: '1px solid #e2e8f0', wordBreak: 'break-word' },
  attachmentLine: { fontSize: 13, color: '#475569' },
  emailConfirmationBox: { padding: 12, borderRadius: 10, background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a' },
  emailPreviewActions: { display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' },
  header: {
    marginBottom: 20,
    display: 'flex',
    justifyContent: 'space-between',
    gap: 16,
    alignItems: 'flex-start',
    flexWrap: 'wrap'
  },
  selectedActionRow: {
    display: 'flex',
    gap: 10,
    flexWrap: 'wrap',
    marginTop: 12,
    marginBottom: 16
  },
  inlineButtonRow: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 8
  },
  tableActionStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    marginTop: 8,
    minWidth: 130
  },
  title: {
    margin: 0,
    fontSize: 28,
    fontWeight: 700,
    color: '#0f172a',
    letterSpacing: '-0.02em'
  },
  description: {
    marginTop: 8,
    color: '#64748b',
    lineHeight: 1.6,
    maxWidth: 860
  },
  workflowGuide: {
    display: 'grid', gap: 12, padding: 16, border: '1px solid #bfdbfe', borderRadius: 12,
    background: '#f8fbff', marginBottom: 0
  },
  workflowGuideIntro: { display: 'grid', gap: 4, color: '#0f172a' },
  workflowGuideSteps: { display: 'grid', gap: 8 },
  workflowGuideStep: { display: 'grid', gap: 4, padding: 10, border: '1px solid #dbeafe', borderRadius: 10, background: '#ffffff', fontSize: 12, lineHeight: 1.5, color: '#64748b' },
  workflowGuideNote: { display: 'grid', gap: 4, padding: '10px 12px', borderRadius: 10, background: '#eff6ff', fontSize: 12, lineHeight: 1.5, color: '#475569' },
  fieldHelp: { margin: '6px 2px 0', color: '#64748b', fontSize: 12, lineHeight: 1.45 },
  panel: {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 20,
    boxShadow: '0 1px 2px rgba(15,23,42,0.03), 0 8px 24px rgba(15,23,42,0.03)',
    marginBottom: 0,
    minWidth: 0
  },
  advancedPanel: {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: 10,
    padding: '12px 14px',
    marginBottom: 20
  },
  advancedSummary: {
    cursor: 'pointer',
    fontWeight: 700,
    color: '#374151'
  },
  readOnlyNotice: {
    border: '1px solid #cbd5e1',
    borderRadius: 10,
    background: '#f8fafc',
    color: '#475569',
    padding: '12px 14px',
    lineHeight: 1.5
  },
  panelTitle: {
    margin: 0,
    fontSize: 18,
    fontWeight: 700,
    color: '#0f172a'
  },
  panelSubtitle: {
    marginTop: 6,
    color: '#64748b',
    fontSize: 14,
    lineHeight: 1.5
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: 16,
    alignItems: 'start'
  },
  formActionRow: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    minWidth: 0
  },
  actionLabelSpacer: {
    display: 'block',
    marginBottom: 8,
    fontSize: 14,
    fontWeight: 600,
    visibility: 'hidden'
  },
  formActionHint: {
    fontSize: 12,
    color: '#64748b',
    lineHeight: 1.45,
    margin: '8px 2px 0',
    maxWidth: 240
  },
  fieldLabelRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8
  },
  labelInline: {
    fontSize: 14,
    fontWeight: 600,
    color: '#374151'
  },
  infoBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 18,
    height: 18,
    borderRadius: 999,
    border: '1px solid #cbd5e1',
    background: '#f8fafc',
    color: '#475569',
    fontSize: 11,
    fontWeight: 800,
    lineHeight: 1,
    cursor: 'help',
    userSelect: 'none'
  },
  label: {
    display: 'block',
    marginBottom: 8,
    fontSize: 14,
    fontWeight: 600,
    color: '#374151'
  },
  input: {
    width: '100%',
    boxSizing: 'border-box',
    border: '1px solid #cbd5e1',
    borderRadius: 10,
    padding: '10px 12px',
    fontSize: 14,
    background: '#ffffff',
    minWidth: 0
  },
  inputCompact: {
    width: '100%',
    boxSizing: 'border-box',
    border: '1px solid #d1d5db',
    borderRadius: 8,
    padding: '8px 10px',
    fontSize: 13,
    background: '#ffffff',
    minWidth: 120
  },
  primaryButton: {
    border: 'none',
    borderRadius: 8,
    padding: '12px 16px',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 700,
    cursor: 'pointer',
    width: '100%'
  },
  primaryButtonDisabled: {
    background: '#9ca3af',
    cursor: 'not-allowed'
  },
  secondaryButton: {
    border: '1px solid #cbd5e1',
    borderRadius: 8,
    padding: '10px 14px',
    background: '#ffffff',
    color: '#111827',
    fontWeight: 700,
    cursor: 'pointer'
  },
  secondaryButtonDisabled: {
    opacity: 0.55,
    cursor: 'not-allowed'
  },
  dangerButton: {
    border: '1px solid #fecaca',
    borderRadius: 8,
    padding: '10px 14px',
    background: '#ffffff',
    color: '#dc2626',
    fontWeight: 700,
    cursor: 'pointer'
  },
  finalizeButtonDisabled: {
    background: '#94a3b8',
    cursor: 'not-allowed'
  },
  finalizeButton: {
    border: 'none',
    borderRadius: 8,
    padding: '12px 16px',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 700,
    cursor: 'pointer',
    minWidth: 150,
    whiteSpace: 'normal',
    lineHeight: 1.25
  },
  scannerButton: {
    border: 'none',
    borderRadius: 8,
    padding: '12px 16px',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 700,
    cursor: 'pointer',
    minWidth: 170,
    whiteSpace: 'normal',
    lineHeight: 1.25
  },
  scannerButtonDisabled: {
    opacity: 0.5,
    cursor: 'not-allowed'
  },
  emailSupplierButton: {
    border: '1px solid #bfdbfe',
    borderRadius: 8,
    padding: '12px 16px',
    background: '#ffffff',
    color: '#1d4ed8',
    fontWeight: 700,
    cursor: 'pointer',
    whiteSpace: 'normal',
    lineHeight: 1.25
  },
  emailSupplierButtonDisabled: {
    opacity: 0.5,
    cursor: 'not-allowed'
  },
  emailSupplierActionBlock: {
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    flex: '1 1 230px',
    maxWidth: 280,
    minWidth: 220
  },
  emailSupplierHint: {
    fontSize: 12,
    color: '#64748b',
    lineHeight: 1.4
  },
  errorBox: {
    marginBottom: 16,
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: '#991b1b',
    borderRadius: 12,
    padding: '12px 14px'
  },
  warningBox: {
    marginBottom: '16px',
    padding: '12px 14px',
    borderRadius: '10px',
    background: '#fff7ed',
    border: '1px solid #fdba74',
    color: '#9a3412'
  },
  successBox: {
    marginBottom: 16,
    background: '#ecfdf5',
    border: '1px solid #a7f3d0',
    color: '#065f46',
    borderRadius: 12,
    padding: '12px 14px'
  },
  twoColumnGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr',
    gap: 16,
    alignItems: 'start'
  },
  shipmentListHeader: {
    marginBottom: 16
  },
  sectionHeaderWrap: {
    marginBottom: 16
  },
  filterGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 180px',
    gap: 12,
    marginBottom: 16
  },
  shipmentList: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
    gap: 12,
    overflowY: 'visible',
    minWidth: 0
  },
  paginationRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    marginTop: 16,
    paddingTop: 14,
    borderTop: '1px solid #e5e7eb'
  },
  paginationMetaRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8
  },
  paginationSummary: {
    fontSize: 12,
    color: '#6b7280',
    lineHeight: 1.4
  },
  paginationControls: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
    alignItems: 'center',
    gap: 10
  },
  paginationButton: {
    width: '100%',
    minWidth: 0
  },
  paginationPageLabel: {
    fontSize: 12,
    color: '#6b7280',
    lineHeight: 1.4,
    whiteSpace: 'nowrap',
    textAlign: 'center'
  },
  compactSelect: {
    border: '1px solid #d1d5db',
    borderRadius: 10,
    padding: '9px 10px',
    background: '#ffffff',
    color: '#111827'
  },
  shipmentCard: {
    // Grid rows stretch the button to the tallest card; keep its content top-aligned.
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
    textAlign: 'left',
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 14,
    background: '#ffffff',
    cursor: 'pointer',
    width: '100%'
  },
  shipmentCardSelected: {
    border: '1px solid #2563eb',
    boxShadow: '0 0 0 2px rgba(37, 99, 235, 0.12)'
  },
  shipmentCardTop: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 12,
    alignItems: 'flex-start',
    marginBottom: 10
  },
  shipmentCardTitleBlock: {
    minWidth: 0
  },
  shipmentCardTitle: {
    fontWeight: 800,
    color: '#111827',
    marginBottom: 4,
    wordBreak: 'break-word'
  },
  shipmentCardSubtle: {
    color: '#6b7280',
    fontSize: 12,
    wordBreak: 'break-all'
  },
  shipmentCardMeta: {
    display: 'grid',
    gap: 6,
    color: '#374151',
    fontSize: 13
  },
  badgeBase: {
    display: 'inline-flex',
    alignItems: 'center',
    borderRadius: 999,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 700
  },
  selectedShipmentBox: {
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 16,
    background: '#f8fafc',
    minWidth: 0,
    marginTop: 16
  },
  selectedShipmentGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: 16,
    color: '#111827',
    minWidth: 0
  },
  sectionDivider: {
    height: 1,
    background: '#e2e8f0',
    margin: '20px 0'
  },
  sectionTitle: {
    margin: '0 0 14px',
    fontSize: 16,
    fontWeight: 700,
    color: '#0f172a'
  },
  itemsHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: 16,
    alignItems: 'flex-start',
    flexWrap: 'wrap',
    marginBottom: 14
  },
  itemsHeaderContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    minWidth: 'min(280px, 100%)',
    flex: '1 1 320px'
  },
  shipmentItemActionRow: {
    display: 'flex',
    gap: 10,
    flexWrap: 'wrap',
    flex: '2 1 420px'
  },
  fieldHint: {
    fontSize: 12,
    color: '#64748b',
    lineHeight: 1.5,
    margin: '6px 0 0'
  },
  inlineHint: {
    fontSize: 12,
    color: '#6b7280',
    fontWeight: 400,
    marginTop: 4
  },
  itemTableWrapper: {
    overflowX: 'auto',
    WebkitOverflowScrolling: 'touch'
  },
  itemTable: {
    width: '100%',
    borderCollapse: 'collapse',
    minWidth: 980
  },
  th: {
    textAlign: 'left',
    padding: '12px 10px',
    borderBottom: '1px solid #e2e8f0',
    color: '#475569',
    fontSize: 12,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    background: '#f9fafb'
  },
  td: {
    padding: '12px 10px',
    borderBottom: '1px solid #f1f5f9',
    verticalAlign: 'top',
    color: '#111827',
    fontSize: 14
  },
  highlightedTableRow: {
    background: '#eff6ff'
  },
  desktopScannedBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    padding: '4px 8px',
    fontSize: 11,
    fontWeight: 700,
    background: '#dbeafe',
    color: '#1d4ed8'
  },
  desktopDiscrepancyBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    padding: '4px 8px',
    fontSize: 11,
    fontWeight: 700,
    background: '#fef3c7',
    color: '#92400e'
  },
  mobileItemCardList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14
  },
  mobileItemCard: {
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 14,
    background: '#ffffff'
  },
  mobileItemCardHighlighted: {
    border: '1px solid #60a5fa',
    boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.12)',
    background: '#f8fbff'
  },
  mobileItemCardHeader: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
    marginBottom: 14
  },
  mobileItemCardTitle: {
    fontSize: 16,
    fontWeight: 800,
    color: '#111827',
    wordBreak: 'break-word'
  },
  mobileBadgeRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8
  },
  mobileItemMetaGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
    gap: 12,
    marginBottom: 14,
    color: '#374151',
    fontSize: 13
  },
  mobileFieldGroup: {
    marginBottom: 12
  },
  itemManagementPanel: {
    display: 'flex',
    gap: 12,
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    border: '1px solid #e5e7eb',
    borderRadius: 12,
    padding: 12,
    background: '#f8fafc',
    marginBottom: 14
  },
  itemManagementHeading: {
    flex: '1 1 100%',
    minWidth: 0
  },
  itemManagementTitle: {
    fontWeight: 800,
    color: '#334155',
    marginBottom: 2
  },
  itemManagementInputBlock: {
    flex: '1 1 180px',
    minWidth: 0
  },
  itemManagementActions: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap'
  },
  receiveLinePanel: {
    border: '1px solid #dbeafe',
    borderRadius: 12,
    padding: 12,
    background: '#eff6ff',
    marginTop: 12
  },
  receiveLinePanelTitle: {
    fontWeight: 800,
    color: '#1e3a8a',
    marginBottom: 10
  },
  receiveLineGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: 12,
    alignItems: 'end'
  },
  receiveLineField: {
    minWidth: 0
  },
  receiveLineFieldWide: {
    minWidth: 0,
    gridColumn: '1 / -1'
  },
  shortageReasonRow: {
    display: 'flex',
    alignItems: 'stretch',
    gap: 8,
    flexWrap: 'wrap'
  },
  shortageReasonInput: {
    flex: '1 1 280px',
    width: 'auto',
    minWidth: 'min(280px, 100%)'
  },
  receiveLineActionBlock: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 8,
    minWidth: 0
  },
  mobilePendingBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 700,
    background: '#fef3c7',
    color: '#92400e'
  },
  mobileDoneBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 700,
    background: '#dcfce7',
    color: '#166534'
  },
  mobileScannedBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 700,
    background: '#dbeafe',
    color: '#1d4ed8'
  },
  mobileDiscrepancyBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: 999,
    padding: '6px 10px',
    fontSize: 12,
    fontWeight: 700,
    background: '#fef3c7',
    color: '#92400e'
  },
  mobileReceiveButton: {
    width: '100%',
    border: 'none',
    borderRadius: 10,
    padding: '12px 16px',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 700,
    cursor: 'pointer',
    marginTop: 6
  },
  mobileReceiveButtonDisabled: {
    background: '#9ca3af',
    cursor: 'not-allowed'
  },
  emptyState: {
    color: '#6b7280',
    margin: 0
  },
  guidedEmptyState: {
    display: 'grid',
    gap: 14,
    border: '1px dashed #cbd5e1',
    borderRadius: 18,
    background: '#f8fafc',
    padding: 18
  },
  guidedEmptyStateTitle: {
    fontSize: '1rem',
    fontWeight: 800,
    color: '#0f172a'
  },
  guidedEmptyStateText: {
    color: '#475569',
    lineHeight: 1.6
  },
  workflowGuideGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: 12,
    marginBottom: 16
  },
  workflowStepCard: {
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    background: '#ffffff',
    padding: 14,
    display: 'grid',
    gap: 8
  },
  workflowStepCardComplete: {
    border: '1px solid #bbf7d0',
    borderRadius: 12,
    background: '#f0fdf4',
    padding: 14,
    display: 'grid',
    gap: 8
  },
  workflowStepLabel: {
    fontSize: '0.86rem',
    fontWeight: 800,
    color: '#0f172a'
  },
  workflowStepText: {
    color: '#475569',
    lineHeight: 1.5,
    fontSize: '0.92rem'
  },
  scannerReadinessSection: {
    display: 'grid',
    gap: 16,
    marginTop: 16
  },
  readinessCard: {
    border: '1px solid #e2e8f0',
    borderRadius: 12,
    padding: 16,
    background: '#ffffff'
  },
  readinessHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 14
  },
  progressBadgeComplete: {
    display: 'inline-flex',
    borderRadius: 999,
    padding: '6px 10px',
    background: '#dcfce7',
    color: '#166534',
    fontWeight: 800,
    fontSize: 12
  },
  progressBadgePending: {
    display: 'inline-flex',
    borderRadius: 999,
    padding: '6px 10px',
    background: '#fef3c7',
    color: '#92400e',
    fontWeight: 800,
    fontSize: 12
  },
  progressSummaryRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 10,
    marginBottom: 12
  },
  progressMetricBox: {
    border: '1px solid #e2e8f0',
    borderRadius: 10,
    padding: 10,
    background: '#f8fafc'
  },
  progressBarTrack: {
    height: 10,
    borderRadius: 999,
    background: '#e5e7eb',
    overflow: 'hidden'
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 999,
    background: '#2563eb'
  },
  readinessStatusReady: {
    display: 'inline-flex',
    borderRadius: 999,
    padding: '6px 10px',
    background: '#dcfce7',
    color: '#166534',
    fontWeight: 800,
    fontSize: 12
  },
  readinessStatusBlocked: {
    display: 'inline-flex',
    borderRadius: 999,
    padding: '6px 10px',
    background: '#fee2e2',
    color: '#991b1b',
    fontWeight: 800,
    fontSize: 12
  },
  scanWarningBanner: {
    marginTop: 10,
    border: '1px solid #fed7aa',
    borderRadius: 12,
    padding: '10px 12px',
    background: '#fff7ed',
    color: '#9a3412',
    fontSize: 13
  },
  scanReadyBanner: {
    marginTop: 10,
    border: '1px solid #bbf7d0',
    borderRadius: 12,
    padding: '10px 12px',
    background: '#f0fdf4',
    color: '#166534',
    fontSize: 13
  },
  finalizeReadyBanner: {
    marginTop: 12,
    border: '1px solid #bbf7d0',
    borderRadius: 12,
    padding: '10px 12px',
    background: '#f0fdf4',
    color: '#166534',
    fontSize: 13,
    lineHeight: 1.5
  },
  finalizeBlockedBanner: {
    marginTop: 12,
    marginBottom: 12,
    border: '1px solid #fed7aa',
    borderRadius: 12,
    padding: '10px 12px',
    background: '#fff7ed',
    color: '#9a3412',
    fontSize: 13,
    lineHeight: 1.5
  },
  defaultLocationSummary: {
    border: '1px solid #e5e7eb',
    borderRadius: 12,
    padding: '10px 12px',
    background: '#f9fafb',
    color: '#374151',
    fontSize: 13,
    lineHeight: 1.45,
    wordBreak: 'normal'
  },
  savedReasonText: {
    marginTop: 6,
    fontSize: 12,
    color: '#92400e',
    lineHeight: 1.4
  },
  savedReasonBox: {
    border: '1px solid #fde68a',
    borderRadius: 12,
    background: '#fffbeb',
    color: '#92400e',
    padding: '10px 12px',
    fontSize: 13,
    lineHeight: 1.4,
    marginBottom: 12
  }
};
