import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { apiRequest, ApiError } from '../lib/api';
import { scrollToFormSection } from '../lib/scrollToForm';
import { supplierDirectorySearchParams, supplierDirectoryShowAllParams } from '../lib/supplierDirectoryUrl';
import { getCurrentAccessRoleLabel, getRoleCapabilities, hasPermission, TENANT_PERMISSIONS } from '../lib/permissions';
import type { SupplierItem } from '../types/inventory';
import { InventoryCsvImportPanel } from '../components/imports/InventoryCsvImportPanel';
import { TenantNavIcon } from '../components/ui/TenantNavIcon';
import { OperationalWorkspaceHero, /* OperationalWorkspaceMetaPill, */ OperationalWorkspaceStatCard } from '../components/ui/OperationalWorkspace';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedDate, formatLocalizedNumber } from '../i18n/formatters';

type SupplierRefreshTarget = 'suppliers' | 'performance' | 'delivery';
type SupplierRefreshFeedback = { state: 'success' | 'error'; text: string };

type SupplierFormState = {
  name: string;
  email: string;
  contact_info: string;
  address: string;
  phone: string;
  tax_id: string;
};

type SupplierSlaBreachesResponse = {
  rows?: SupplierSlaBreachItem[];
  total?: number;
  notes?: string[];
};

type SupplierSlaBreachItem = {
  supplier_id?: string;
  supplier_name?: string;
  late_shipments?: number | string | null;
  earliest_missed_delivery?: string | null;
  latest_missed_delivery?: string | null;
  shipment_id?: string;
  shipment_number?: string;
  status?: string;
  expected_delivery_date?: string | null;
  received_date?: string | null;
  days_late?: number | string | null;
  breach_type?: string;
  severity?: string;
  [key: string]: unknown;
};

type SupplierPerformanceMetrics = {
  total_shipments?: number | string | null;
  pending_shipments?: number | string | null;
  received_shipments?: number | string | null;
  partial_shipments?: number | string | null;
  last_delivery_date?: string | null;
  [key: string]: unknown;
};

type SupplierPerformanceResponse = {
  supplier?: Pick<SupplierItem, 'id' | 'name'>;
  supplier_id?: string;
  supplier_name?: string;
  metrics?: SupplierPerformanceMetrics;
  notes?: string[];
  [key: string]: unknown;
};

async function fetchSuppliers(search = ''): Promise<SupplierItem[]> {
  const params = new URLSearchParams();

  if (search.trim()) {
    params.set('search', search.trim());
  }

  const suffix = params.toString() ? `?${params.toString()}` : '';
  return apiRequest<SupplierItem[]>(`/suppliers${suffix}`);
}

async function fetchSupplierSlaBreaches(): Promise<SupplierSlaBreachesResponse> {
  return apiRequest<SupplierSlaBreachesResponse>('/suppliers/sla-breaches');
}

async function fetchSupplierPerformance(supplierId: string): Promise<SupplierPerformanceResponse> {
  return apiRequest<SupplierPerformanceResponse>(`/suppliers/${supplierId}/performance`);
}

async function createSupplier(input: SupplierFormState): Promise<SupplierItem> {
  return apiRequest<SupplierItem>('/suppliers', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name.trim(),
      email: input.email.trim() || null,
      contact_info: input.contact_info.trim() || null,
      address: input.address.trim() || null,
      phone: input.phone.trim() || null,
      tax_id: input.tax_id.trim() || null
    })
  });
}

async function updateSupplier(input: {
  id: string;
  version: number;
  values: SupplierFormState;
}): Promise<SupplierItem> {
  return apiRequest<SupplierItem>(`/suppliers/${input.id}`, {
    method: 'PATCH',
    headers: { 'If-Match-Version': String(input.version) },
    body: JSON.stringify({
      name: input.values.name.trim(),
      email: input.values.email.trim() || null,
      contact_info: input.values.contact_info.trim() || null,
      address: input.values.address.trim() || null,
      phone: input.values.phone.trim() || null,
      tax_id: input.values.tax_id.trim() || null
    })
  });
}

async function deleteSupplier(input: Pick<SupplierItem, 'id' | 'version'>): Promise<void> {
  await apiRequest(`/suppliers/${input.id}`, {
    method: 'DELETE',
    headers: { 'If-Match-Version': String(input.version) }
  });
}

function emptyForm(): SupplierFormState {
  return {
    name: '',
    email: '',
    contact_info: '',
    address: '',
    phone: '',
    tax_id: ''
  };
}

function formatDateOnly(value: string | null | undefined, locale: Parameters<typeof formatLocalizedDate>[1]): string {
  if (!value) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (match) {
    const [, year, month, day] = match;
    return formatLocalizedDate(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))), locale, { timeZone: 'UTC', dateStyle: 'medium' });
  }
  return formatLocalizedDate(value, locale);
}

function toMetricNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeBreaches(response: SupplierSlaBreachesResponse | undefined): SupplierSlaBreachItem[] {
  if (!response) return [];
  if (Array.isArray(response)) return response as SupplierSlaBreachItem[];
  if (Array.isArray(response.rows)) return response.rows;
  return [];
}

function getSlaBreachLateShipmentCount(breach: SupplierSlaBreachItem): number {
  const aggregateValue = breach.late_shipments;

  if (typeof aggregateValue === 'number' && Number.isFinite(aggregateValue)) {
    return aggregateValue;
  }

  if (typeof aggregateValue === 'string') {
    const parsed = Number(aggregateValue);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  const rowLevelDaysLate = breach.days_late;

  if (rowLevelDaysLate !== undefined && rowLevelDaysLate !== null && rowLevelDaysLate !== '') {
    return 1;
  }

  return 0;
}

function formatSlaBreachLateShipments(breach: SupplierSlaBreachItem, locale: Parameters<typeof formatLocalizedNumber>[1]): string {
  const value = breach.late_shipments;

  if (value !== undefined && value !== null && value !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? formatLocalizedNumber(parsed, locale) : String(value);
  }

  if (breach.shipment_id || breach.shipment_number) {
    return '1';
  }

  return '-';
}

function getSlaBreachEarliestMissedDelivery(breach: SupplierSlaBreachItem): string | null | undefined {
  return breach.earliest_missed_delivery || breach.expected_delivery_date;
}

function getSlaBreachLatestMissedDelivery(breach: SupplierSlaBreachItem): string | null | undefined {
  return breach.latest_missed_delivery || breach.received_date || breach.expected_delivery_date;
}

function getPerformanceTitle(
  performance: SupplierPerformanceResponse | undefined,
  fallback: SupplierItem | null | undefined,
  fallbackTitle: string
): string {
  if (fallback?.name) return fallback.name;
  if (!performance) return fallbackTitle;

  if (typeof performance.supplier_name === 'string') return performance.supplier_name;
  if (performance.supplier?.name) return performance.supplier.name;

  return fallback?.name || fallbackTitle;
}

function getSupplierSearchRank(supplier: SupplierItem, normalizedSearch: string): number {
  if (!normalizedSearch) return 0;

  const name = supplier.name.toLocaleLowerCase();
  const email = (supplier.email || '').toLocaleLowerCase();
  const contactInfo = (supplier.contact_info || '').toLocaleLowerCase();
  const address = (supplier.address || '').toLocaleLowerCase();
  const phone = (supplier.phone || '').toLocaleLowerCase();
  const taxId = (supplier.tax_id || '').toLocaleLowerCase();

  if (name.startsWith(normalizedSearch)) return 0;
  if (name.includes(normalizedSearch)) return 1;
  if (email.startsWith(normalizedSearch)) return 2;
  if (email.includes(normalizedSearch)) return 3;
  if (contactInfo.includes(normalizedSearch)) return 4;
  if (address.includes(normalizedSearch)) return 5;
  if (phone.includes(normalizedSearch)) return 6;
  if (taxId.includes(normalizedSearch)) return 7;
  return Number.POSITIVE_INFINITY;
}

function StatCard(props: {
  title: string;
  value: number | string;
  subtitle: string;
  tone?: 'default' | 'good' | 'warn' | 'bad';
}) {
  const { locale } = useAppTranslation();
  const displayValue = typeof props.value === 'number' ? formatLocalizedNumber(props.value, locale) : props.value;
  return <OperationalWorkspaceStatCard label={props.title} value={displayValue} helper={props.subtitle} tone={props.tone} />;
}

export default function SuppliersPage() {
  const { locale, ui } = useAppTranslation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSupplierId = searchParams.get('supplier_id')?.trim() || '';

  const { canManageSuppliers } = getRoleCapabilities();
  const canViewShipmentPerformance = hasPermission(TENANT_PERMISSIONS.SHIPMENTS_READ);
  const accessRoleLabel = getCurrentAccessRoleLabel();

  const [search, setSearch] = useState(() => searchParams.get('search')?.trim() || '');
  const lastSyncedSearchParamsRef = useRef(searchParams.toString());
  const [editingSupplier, setEditingSupplier] = useState<SupplierItem | null>(null);
  const [selectedPerformanceSupplier, setSelectedPerformanceSupplier] = useState<SupplierItem | null>(null);
  const [form, setForm] = useState<SupplierFormState>(emptyForm());
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [archiveMessage, setArchiveMessage] = useState<string | null>(null);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [refreshFeedback, setRefreshFeedback] = useState<Partial<Record<SupplierRefreshTarget, SupplierRefreshFeedback>>>({});

  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => fetchSuppliers()
  });

  const slaBreachesQuery = useQuery({
    queryKey: ['supplier-sla-breaches'],
    queryFn: fetchSupplierSlaBreaches,
    enabled: canViewShipmentPerformance
  });

  const supplierPerformanceQuery = useQuery({
    queryKey: ['supplier-performance', selectedPerformanceSupplier?.id],
    queryFn: () => fetchSupplierPerformance(selectedPerformanceSupplier?.id || ''),
    enabled: canViewShipmentPerformance && Boolean(selectedPerformanceSupplier?.id)
  });

  // Explicit button-triggered refresh feedback; background query polling is silent.
  const refreshSupplierSection = async (target: SupplierRefreshTarget): Promise<void> => {
    if ((target === 'suppliers' && suppliersQuery.isFetching)
      || (target === 'performance' && (supplierPerformanceQuery.isFetching || !selectedPerformanceSupplier))
      || (target === 'delivery' && slaBreachesQuery.isFetching)) return;

    setRefreshFeedback((current) => ({ ...current, [target]: undefined }));
    const result = target === 'suppliers'
      ? await suppliersQuery.refetch()
      : target === 'performance'
        ? await supplierPerformanceQuery.refetch()
        : await slaBreachesQuery.refetch();

    const success = {
      suppliers: 'Supplier list refreshed successfully.',
      performance: 'Supplier performance refreshed successfully.',
      delivery: 'Delivery status refreshed successfully.'
    } as const;
    const failure = {
      suppliers: 'Could not refresh supplier list.',
      performance: 'Could not refresh supplier performance.',
      delivery: 'Could not refresh delivery status.'
    } as const;
    setRefreshFeedback((current) => ({
      ...current,
      [target]: { state: result.isError ? 'error' : 'success', text: ui(result.isError ? failure[target] : success[target]) }
    }));
  };

  const renderRefreshFeedback = (target: SupplierRefreshTarget) => {
    const feedback = refreshFeedback[target];
    return feedback ? (
      <div
        role={feedback.state === 'error' ? 'alert' : 'status'}
        aria-live={feedback.state === 'error' ? 'assertive' : 'polite'}
        className={feedback.state === 'error' ? 'app-error-state' : 'app-success-state'}
        style={styles.refreshFeedback}
      >
        {feedback.text}
      </div>
    ) : null;
  };

  const createMutation = useMutation({
    mutationFn: createSupplier,
    onSuccess: async () => {
      setEditingSupplier(null);
      setForm(emptyForm());
      setFormError(null);
      setFormMessage(ui("Supplier created successfully."));
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      await queryClient.invalidateQueries({ queryKey: ['suppliers-available'] });
      await queryClient.invalidateQueries({ queryKey: ['supplier-sla-breaches'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: (error) => {
      const message = error instanceof ApiError ? error.message : ui('Failed to create supplier.');
      setFormError(message);
      setFormMessage(null);
    }
  });

  const updateMutation = useMutation({
    mutationFn: updateSupplier,
    onSuccess: async (updatedSupplier) => {
      setEditingSupplier(null);
      setForm(emptyForm());
      setFormError(null);
      setFormMessage(ui("Supplier updated successfully."));
      setSelectedPerformanceSupplier((current) =>
        current?.id === updatedSupplier.id ? updatedSupplier : current
      );
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      await queryClient.invalidateQueries({ queryKey: ['suppliers-available'] });
      await queryClient.invalidateQueries({ queryKey: ['supplier-sla-breaches'] });
      await queryClient.invalidateQueries({ queryKey: ['supplier-performance'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: async (error) => {
      if (error instanceof ApiError && (
        error.status === 404
        || error.code === 'VERSION_CONFLICT'
        || error.code === 'STALE_VERSION'
        || error.code === 'CONCURRENT_MODIFICATION'
      )) {
        await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
        await queryClient.invalidateQueries({ queryKey: ['suppliers-available'] });
      }
      const message = error instanceof ApiError ? error.message : ui('Failed to update supplier.');
      setFormError(message);
      setFormMessage(null);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: deleteSupplier,
    onSuccess: async (_data, archivedSupplier) => {
      const archivedSupplierWasBeingEdited = editingSupplier?.id === archivedSupplier.id;
      if (archivedSupplierWasBeingEdited) {
        setEditingSupplier(null);
        setForm(emptyForm());
        setFormError(null);
        setFormMessage(null);
      }
      setArchiveError(null);
      setArchiveMessage(ui("Supplier archived successfully."));
      setSelectedPerformanceSupplier((current) =>
        current?.id === archivedSupplier.id ? null : current
      );
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      await queryClient.invalidateQueries({ queryKey: ['suppliers-available'] });
      await queryClient.invalidateQueries({ queryKey: ['supplier-sla-breaches'] });
      await queryClient.invalidateQueries({ queryKey: ['supplier-performance'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
    onError: async (error) => {
      if (error instanceof ApiError && (
        error.status === 404
        || error.code === 'VERSION_CONFLICT'
        || error.code === 'STALE_VERSION'
        || error.code === 'CONCURRENT_MODIFICATION'
      )) {
        await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
        await queryClient.invalidateQueries({ queryKey: ['suppliers-available'] });
      }
      const message = error instanceof ApiError ? error.message : ui('Failed to archive supplier.');
      setArchiveError(message);
      setArchiveMessage(null);
    }
  });

  useEffect(() => {
    setRefreshFeedback((current) => ({ ...current, performance: undefined }));
  }, [selectedPerformanceSupplier?.id]);

  const suppliers = useMemo(() => suppliersQuery.data ?? [], [suppliersQuery.data]);
  const slaBreaches = useMemo(() => normalizeBreaches(slaBreachesQuery.data), [slaBreachesQuery.data]);

  const filteredSuppliers = useMemo(() => {
    if (requestedSupplierId) return suppliers.filter((supplier) => supplier.id === requestedSupplierId);
    const normalizedSearch = search.trim().toLocaleLowerCase();
    if (!normalizedSearch) return suppliers;

    return suppliers
      .map((supplier) => ({
        supplier,
        rank: getSupplierSearchRank(supplier, normalizedSearch)
      }))
      .filter((entry) => Number.isFinite(entry.rank))
      .sort((left, right) => left.rank - right.rank || left.supplier.name.localeCompare(right.supplier.name))
      .map((entry) => entry.supplier);
  }, [requestedSupplierId, search, suppliers]);

  const summary = useMemo(() => {
    const withEmail = suppliers.filter(
      (supplier) => Boolean(supplier.email && supplier.email.trim())
    ).length;
    const withContact = suppliers.filter((supplier) =>
      Boolean(
        (supplier.contact_info && supplier.contact_info.trim()) ||
        (supplier.phone && supplier.phone.trim())
      )
    ).length;

    const lateShipments = slaBreaches.reduce(
      (total, breach) => total + getSlaBreachLateShipmentCount(breach),
      0
    );

    return {
      total: suppliers.length,
      withEmail,
      withContact,
      slaBreachSuppliers: slaBreaches.length,
      slaBreaches: lateShipments
    };
  }, [suppliers, slaBreaches]);

  const supplierById = useMemo(
    () => new Map(suppliers.map((supplier) => [supplier.id, supplier])),
    [suppliers]
  );

  const requestedSupplier = requestedSupplierId ? supplierById.get(requestedSupplierId) ?? null : null;

  // A supplier deep link is a temporary selection, not a permanent search lock.
  // Typing in the search field must remove that selection before applying the query.
  const changeSupplierSearch = (nextValue: string) => {
    setSearch(nextValue);
    if (!requestedSupplierId) return;
    const nextParams = supplierDirectorySearchParams(searchParams, nextValue);
    // Keep the URL synchronizer from treating this intentional change as stale input.
    lastSyncedSearchParamsRef.current = nextParams.toString();
    setSearchParams(nextParams, { replace: true });
  };

  const clearRequestedSupplier = () => {
    const nextParams = supplierDirectoryShowAllParams(searchParams);
    setSearch('');
    lastSyncedSearchParamsRef.current = nextParams.toString();
    setSearchParams(nextParams, { replace: true });
  };

  const slaBreachBySupplierId = useMemo(() => {
    const map = new Map<string, SupplierSlaBreachItem>();
    slaBreaches.forEach((breach) => {
      if (breach.supplier_id) map.set(breach.supplier_id, breach);
    });
    return map;
  }, [slaBreaches]);

  const selectedSupplierSlaBreach = useMemo(
    () => slaBreaches.find((breach) => breach.supplier_id === selectedPerformanceSupplier?.id),
    [selectedPerformanceSupplier?.id, slaBreaches]
  );

  const performanceMetrics = supplierPerformanceQuery.data?.metrics;
  const performanceSummary = useMemo(() => ({
    total: toMetricNumber(performanceMetrics?.total_shipments),
    received: toMetricNumber(performanceMetrics?.received_shipments),
    pending: toMetricNumber(performanceMetrics?.pending_shipments),
    partial: toMetricNumber(performanceMetrics?.partial_shipments),
    lateOpen: selectedSupplierSlaBreach ? getSlaBreachLateShipmentCount(selectedSupplierSlaBreach) : 0,
    latestScheduledDelivery: formatDateOnly(performanceMetrics?.last_delivery_date, locale)
  }), [locale, performanceMetrics, selectedSupplierSlaBreach]);

  useEffect(() => {
    const currentSearchParams = searchParams.toString();

    if (currentSearchParams !== lastSyncedSearchParamsRef.current) {
      setSearch(searchParams.get('search')?.trim() || '');
      lastSyncedSearchParamsRef.current = currentSearchParams;
      return;
    }

    const nextSearchParams = new URLSearchParams(searchParams);
    const normalizedSearch = search.trim();

    if (normalizedSearch) {
      nextSearchParams.set('search', normalizedSearch);
    } else {
      nextSearchParams.delete('search');
    }

    const nextSearchParamsString = nextSearchParams.toString();
    if (nextSearchParamsString !== currentSearchParams) {
      lastSyncedSearchParamsRef.current = nextSearchParamsString;
      setSearchParams(nextSearchParams, { replace: true });
    }
  }, [search, searchParams, setSearchParams]);

  useEffect(() => {
    if (selectedPerformanceSupplier?.id) {
      scrollToFormSection('supplier-performance-panel');
    }
  }, [selectedPerformanceSupplier?.id]);

  useEffect(() => {
    if (!selectedPerformanceSupplier || suppliersQuery.isLoading || suppliersQuery.isError) return;

    const currentSupplier = supplierById.get(selectedPerformanceSupplier.id);
    if (!currentSupplier) {
      setSelectedPerformanceSupplier(null);
      return;
    }

    if (currentSupplier !== selectedPerformanceSupplier) {
      setSelectedPerformanceSupplier(currentSupplier);
    }
  }, [selectedPerformanceSupplier, supplierById, suppliersQuery.isError, suppliersQuery.isLoading]);

  useEffect(() => {
    if (!editingSupplier || suppliersQuery.isLoading || suppliersQuery.isError) return;

    const currentSupplier = supplierById.get(editingSupplier.id);
    if (!currentSupplier) {
      setEditingSupplier(null);
      setForm(emptyForm());
      setFormMessage(null);
      setFormError(ui('This supplier is no longer available. The edit form was closed to prevent saving stale data.'));
      return;
    }

    if (currentSupplier.version !== editingSupplier.version) {
      setEditingSupplier(null);
      setForm(emptyForm());
      setFormMessage(null);
      setFormError(ui('This supplier changed while you were editing it. Reopen the supplier and review the latest values before saving.'));
    }
  }, [editingSupplier, supplierById, suppliersQuery.isError, suppliersQuery.isLoading, ui]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setFormMessage(null);

    if (!canManageSuppliers) {
      setFormError(
        ui("Your current role is read-only for supplier master data because it does not have suppliers.write permission.")
      );
      return;
    }

    if (!form.name.trim()) {
      setFormError(ui("Supplier name is required."));
      return;
    }

    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setFormError(ui("Supplier email must be a valid email address."));
      return;
    }

    if (editingSupplier) {
      updateMutation.mutate({
        id: editingSupplier.id,
        version: editingSupplier.version,
        values: form
      });
      return;
    }

    createMutation.mutate(form);
  };

  const handleStartCreate = () => {
    if (!canManageSuppliers) {
      setFormError(ui("Your current role cannot create suppliers."));
      setFormMessage(null);
      return;
    }

    setEditingSupplier(null);
    setForm(emptyForm());
    setFormError(null);
    setFormMessage(null);
    scrollToFormSection('supplier-form-panel');
  };

  const handleStartEdit = (supplier: SupplierItem) => {
    if (!canManageSuppliers) {
      setFormError(ui("Your current role cannot edit suppliers."));
      setFormMessage(null);
      return;
    }

    setEditingSupplier(supplier);
    setFormMessage(null);
    setFormError(null);
    setForm({
      name: supplier.name,
      email: supplier.email || '',
      contact_info: supplier.contact_info || '',
      address: supplier.address || '',
      phone: supplier.phone || '',
      tax_id: supplier.tax_id || ''
    });
    scrollToFormSection('supplier-form-panel');
  };

  const handleCancelEdit = () => {
    setEditingSupplier(null);
    setForm(emptyForm());
    setFormMessage(null);
    setFormError(null);
  };

  const handleDelete = (supplier: SupplierItem) => {
    if (!canManageSuppliers) {
      setFormError(ui("Your current role cannot archive suppliers."));
      setFormMessage(null);
      return;
    }

    const confirmed = window.confirm(
      `${ui('Archive supplier')} "${supplier.name}"? ${ui('Archive is allowed only after active product assignments, open shipments, active purchase orders, and active supplier catalog items are resolved. Historical received shipments and completed records remain available.')}`
    );
    if (!confirmed) {
      return;
    }

    setArchiveError(null);
    setArchiveMessage(null);
    deleteMutation.mutate({ id: supplier.id, version: supplier.version });
  };

  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const inputDisabled = isSubmitting || !canManageSuppliers;
  const supplierWord = ui(summary.slaBreachSuppliers === 1 ? 'supplier' : 'suppliers');

  return (
    <div className="io-operational-page io-suppliers-page io-workspace-page" style={styles.page}>
      <OperationalWorkspaceHero
        iconPath="/suppliers"
        eyebrow={ui("Supplier operations")}
        title={ui("Supplier workspace")}
        description={canViewShipmentPerformance
          ? ui("Keep supplier contact details accurate, review delivery performance, and follow up late shipments from one tenant-scoped workspace.")
          : ui("Keep supplier contact details accurate from one tenant-scoped workspace. Shipment delivery performance requires shipments.read permission.")}
        meta={
          undefined /*
            v3.49.107 — Tenant simplification. Title-area info pills intentionally hidden.
            Previous rendering preserved for easy restoration:
            <>
                      <OperationalWorkspaceMetaPill>{ui("Tenant-scoped")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{canManageSuppliers ? ui("Supplier write access") : ui("Supplier read-only")}</OperationalWorkspaceMetaPill>
                    </>
          */
        }
        aside={canManageSuppliers ? (
          <button type="button" className="app-button app-button--primary" onClick={handleStartCreate} data-tenant-form-action="create">{ui("Add supplier")}</button>
        ) : undefined}
      />

      <div className="app-grid-stats io-workspace-stats" style={styles.statsGrid}>
        <StatCard
          title={ui("Suppliers")}
          value={suppliersQuery.isLoading || suppliersQuery.isError ? '—' : summary.total}
          subtitle={ui("Active supplier records available to tenant workflows")}
        />
        <StatCard
          title={ui("Email Ready")}
          value={suppliersQuery.isLoading || suppliersQuery.isError ? '—' : summary.withEmail}
          subtitle={ui("Suppliers with an email address for purchasing communication")}
          tone={suppliersQuery.isLoading || suppliersQuery.isError || summary.total === 0 ? 'default' : summary.withEmail === summary.total ? 'good' : 'warn'}
        />
        <StatCard
          title={ui("Contact Ready")}
          value={suppliersQuery.isLoading || suppliersQuery.isError ? '—' : summary.withContact}
          subtitle={ui("Suppliers with a phone number or contact notes")}
          tone={suppliersQuery.isLoading || suppliersQuery.isError || summary.total === 0 ? 'default' : summary.withContact === summary.total ? 'good' : 'warn'}
        />
        <StatCard
          title={ui("Late Shipments")}
          value={!canViewShipmentPerformance || slaBreachesQuery.isLoading || slaBreachesQuery.isError ? '—' : summary.slaBreaches}
          subtitle={!canViewShipmentPerformance ? ui('Shipment performance unavailable for your current permissions') : slaBreachesQuery.isError ? ui("Delivery status could not be loaded") : slaBreachesQuery.isLoading ? ui("Checking pending and partially received shipments") : `${summary.slaBreachSuppliers} ${supplierWord} ${ui('need delivery follow-up')}`}
          tone={!canViewShipmentPerformance || slaBreachesQuery.isLoading || slaBreachesQuery.isError || suppliersQuery.isLoading || suppliersQuery.isError || summary.total === 0 ? 'default' : summary.slaBreaches > 0 ? 'bad' : 'good'}
        />
      </div>

      {!canManageSuppliers ? (
        <div className="app-warning-state" style={styles.warningBox}>
          {ui("Current access role:")} {ui(accessRoleLabel)}{canViewShipmentPerformance
            ? ui(". You can review supplier details, delivery status, and performance. Creating, editing, archiving, and bulk importing suppliers requires suppliers.write permission.")
            : ui(". You can review supplier master details. Shipment delivery status and performance require shipments.read permission. Creating, editing, archiving, and bulk importing suppliers requires suppliers.write permission.")}
        </div>
      ) : null}

      <section className="app-panel app-panel--padded" style={styles.panel}>
        <div style={styles.sectionHeader}>
          <div className="io-section-heading-with-icon">
            <span className="io-section-heading-icon"><TenantNavIcon path="/suppliers" size={17} /></span>
            <div className="io-section-heading-copy">
              <h3 style={styles.panelTitle}>{ui("Supplier List")}</h3>
              <p style={styles.panelSubtitle}>
                {ui("Search and review supplier records used by inventory, purchasing, shipment, email, SLA, and performance workflows.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            style={suppliersQuery.isFetching ? styles.disabledButton : styles.secondaryButton}
            onClick={() => void refreshSupplierSection('suppliers')}
            disabled={suppliersQuery.isFetching}
          >
            {suppliersQuery.isFetching ? ui('Refreshing...') : ui("Refresh Suppliers")}
          </button>
        </div>
        {renderRefreshFeedback('suppliers')}

        <div className="app-grid-toolbar" style={styles.toolbarGrid}>
          <div style={styles.searchField}>
            <label htmlFor="supplier-search" style={styles.label}>{ui("Search suppliers")}</label>
            <div style={styles.searchRow}>
              <input
                id="supplier-search"
                type="search"
                placeholder={ui("Supplier name, email, address, phone, tax ID, or contact info")}
                value={search}
                onChange={(event) => changeSupplierSearch(event.target.value)}
                style={styles.searchInput}
                autoComplete="off"
              />
              <button
                type="button"
                style={!search ? styles.disabledButton : styles.secondaryButton}
                onClick={() => changeSupplierSearch('')}
                disabled={!search}
              >
                {ui("Clear Search")}
              </button>
            </div>
          </div>
        </div>

        {!suppliersQuery.isLoading && !suppliersQuery.isError ? (
          <>
            <div style={styles.resultCount}>
              {requestedSupplierId
                ? `${formatLocalizedNumber(filteredSuppliers.length, locale)} ${ui('of')} ${formatLocalizedNumber(suppliers.length, locale)} ${ui('suppliers shown.')}`
                : search.trim()
                  ? `${formatLocalizedNumber(filteredSuppliers.length, locale)} ${ui('of')} ${formatLocalizedNumber(suppliers.length, locale)} ${ui('suppliers match.')}`
                  : `${formatLocalizedNumber(suppliers.length, locale)} ${ui('suppliers shown.')}`}
            </div>
            {requestedSupplierId ? (
              <div className={requestedSupplier ? 'app-info-state' : 'app-warning-state'} style={styles.messageBox}>
                <div>
                  <strong>{requestedSupplier ? requestedSupplier.name : ui('Selected supplier unavailable')}</strong>
                  <div style={styles.rowSubtle}>
                    {requestedSupplier
                      ? `${ui('Dashboard supplier context')} · ${formatLocalizedNumber(filteredSuppliers.length, locale)} ${ui('of')} ${formatLocalizedNumber(suppliers.length, locale)}`
                      : ui('The linked supplier is not available in the current tenant view.')}
                  </div>
                </div>
                <button type="button" style={styles.secondaryButton} onClick={clearRequestedSupplier}>
                  {ui('Show all suppliers')}
                </button>
              </div>
            ) : null}
          </>
        ) : null}

        {archiveError ? <div className="app-error-state" style={styles.errorBox}>{archiveError}</div> : null}
        {archiveMessage ? <div className="app-success-state" style={styles.successBox}>{archiveMessage}</div> : null}

        {suppliersQuery.isLoading ? <div className="app-empty-state">{ui("Loading suppliers...")}</div> : null}

        {suppliersQuery.isError ? (
          <div className="app-error-state" style={styles.errorBox}>
            {ui("Failed to load suppliers:")} {(suppliersQuery.error as Error).message || ui("Unknown error")}
          </div>
        ) : null}

        {!suppliersQuery.isLoading && !suppliersQuery.isError ? (
          <div style={styles.tableWrapper}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>{ui("Name")}</th>
                  <th style={styles.th}>{ui("Contact")}</th>
                  <th style={styles.th}>{ui("Communication")}</th>
                  <th style={styles.th}>{ui("Address / Tax")}</th>
                  <th style={styles.th}>{ui("Delivery")}</th>
                  <th style={styles.th}>{ui("Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredSuppliers.length === 0 ? (
                  <tr>
                    <td style={styles.emptyCell} colSpan={6}>
                      {requestedSupplierId
                        ? ui('The linked supplier is not available in the current tenant view.')
                        : search.trim()
                          ? ui("No suppliers match the current search.")
                          : ui("No suppliers have been created yet.")}
                    </td>
                  </tr>
                ) : (
                  filteredSuppliers.map((supplier) => (
                    <tr key={supplier.id}>
                      <td style={styles.td}>
                        <div style={styles.rowTitle}>{supplier.name}</div>
                        <div style={styles.rowSubtle}>{ui("Active supplier")}</div>
                      </td>
                      <td style={styles.td}>
                        {supplier.contact_info || <span style={styles.missingValue}>{ui("No contact notes")}</span>}
                      </td>
                      <td style={styles.td}>
                        <div>
                          {supplier.email ? (
                            <a href={`mailto:${supplier.email}`} style={styles.emailValue}>{supplier.email}</a>
                          ) : (
                            <span style={styles.missingValue}>{ui("No email")}</span>
                          )}
                        </div>
                        <div style={styles.rowSubtle}>{supplier.phone || ui("No phone")}</div>
                      </td>
                      <td style={styles.td}>
                        <div>{supplier.address || <span style={styles.missingValue}>{ui("No address")}</span>}</div>
                        <div style={styles.rowSubtle}>{supplier.tax_id ? `${ui('Tax/VAT:')} ${supplier.tax_id}` : ui("No Tax/VAT ID")}</div>
                      </td>
                      <td style={styles.td}>
                        {!canViewShipmentPerformance ? (
                          <span style={styles.badgeNeutral}>{ui('Unavailable')}</span>
                        ) : slaBreachesQuery.isLoading ? (
                          <span style={styles.badgeNeutral}>{ui("Checking…")}</span>
                        ) : slaBreachesQuery.isError ? (
                          <span style={styles.badgeNeutral}>{ui("Unavailable")}</span>
                        ) : slaBreachBySupplierId.has(supplier.id) ? (
                          <span style={styles.badgeDeleted}>
                            {formatSlaBreachLateShipments(slaBreachBySupplierId.get(supplier.id) as SupplierSlaBreachItem, locale)} {ui("late")}
                          </span>
                        ) : (
                          <span style={styles.badgeNeutral}>{ui("No overdue shipments.")}</span>
                        )}
                      </td>
                      <td style={styles.td}>
                        <div className="app-actions" style={styles.actionGroup}>
                          {canViewShipmentPerformance ? (
                            <button
                              type="button"
                              style={styles.secondaryButton}
                              onClick={() => setSelectedPerformanceSupplier(supplier)}
                            >
                              {ui("View performance")}
                            </button>
                          ) : null}

                          {canManageSuppliers ? (
                            <>
                              <button
                                type="button"
                                style={styles.secondaryButton}
                                onClick={() => handleStartEdit(supplier)}
                               data-tenant-record-action="edit">
                                {ui("Edit")}
                              </button>

                              <button
                                type="button"
                                style={styles.dangerButton}
                                data-tenant-workflow-action="archive" onClick={() => handleDelete(supplier)}
                                disabled={deleteMutation.isPending}
                              >
                                {deleteMutation.isPending ? ui('Archiving...') : ui('Archive')}
                              </button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>


      {canManageSuppliers ? (
      <InventoryCsvImportPanel
          importType="suppliers"
          title={ui("Bulk Supplier Import")}
          description={ui("Validate supplier master-data rows before committing them. Supplier names already used by current or archived supplier records are rejected instead of overwritten.")}
          templateColumns={['name', 'email', 'contact_info', 'phone', 'address', 'tax_id']}
          templateExample={{ name: 'Metro Wholesale', email: 'orders@example.com', contact_info: 'Account 12345', phone: '+385 51 555 010', address: 'Industrijska 10, Rijeka, Croatia', tax_id: 'HR12345678901' }}
          canImport={canManageSuppliers}
          disabledReason={ui("Suppliers write permission is required for bulk supplier import.")}
          onCommitted={async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
              queryClient.invalidateQueries({ queryKey: ['suppliers-available'] }),
              queryClient.invalidateQueries({ queryKey: ['supplier-sla-breaches'] }),
              queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] })
            ]);
          }}
        />
      ) : null}

      {canManageSuppliers ? (
      <section data-tenant-form-surface="true" data-tenant-form-extension="true" id="supplier-form-panel" className="app-panel app-panel--padded" style={styles.panel}>
        <div data-tenant-form-structured-heading="icon" className="io-section-heading-with-icon">
          <span className="io-section-heading-icon"><TenantNavIcon path="/suppliers" size={17} /></span>
          <div className="io-section-heading-copy"><h3 style={styles.panelTitle}>{editingSupplier ? ui("Edit Supplier") : ui("Create Supplier")}</h3></div>
        </div>
          <p style={styles.panelSubtitle}>
            {canManageSuppliers
              ? ui("Maintain supplier master records used across products, purchasing, shipments, receiving, and supplier communication.")
              : ui("This form remains visible for context, but all fields and supplier write actions are disabled for your current role.")}
          </p>
  
          {formError ? <div className="app-error-state" style={styles.errorBox}>{formError}</div> : null}
          {formMessage ? <div className="app-success-state" style={styles.successBox}>{formMessage}</div> : null}
  
          <form onSubmit={handleSubmit} style={styles.formGrid}>
            <div>
              <label htmlFor="supplier-name" style={styles.label}>{ui("Supplier Name")}</label>
              <input
                id="supplier-name"
                style={inputDisabled ? styles.disabledInput : styles.input}
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder={ui("Example: Metro Wholesale")}
                maxLength={255}
                disabled={inputDisabled}
                required
              />
            </div>
  
            <div>
              <label htmlFor="supplier-email" style={styles.label}>{ui("Email")}</label>
              <input
                id="supplier-email"
                style={inputDisabled ? styles.disabledInput : styles.input}
                type="email"
                value={form.email}
                onChange={(event) =>
                  setForm((current) => ({ ...current, email: event.target.value }))
                }
                placeholder={ui("orders@supplier.com")}
                maxLength={255}
                disabled={inputDisabled}
              />
            </div>
  
            <div>
              <label htmlFor="supplier-contact-info" style={styles.label}>{ui("Contact Info")}</label>
              <input
                id="supplier-contact-info"
                style={inputDisabled ? styles.disabledInput : styles.input}
                value={form.contact_info}
                onChange={(event) =>
                  setForm((current) => ({ ...current, contact_info: event.target.value }))
                }
                placeholder={ui("Account rep, account number, delivery notes")}
                maxLength={1000}
                disabled={inputDisabled}
              />
            </div>
  
            <div>
              <label htmlFor="supplier-phone" style={styles.label}>{ui("Phone")}</label>
              <input id="supplier-phone" style={inputDisabled ? styles.disabledInput : styles.input} value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder={ui("Supplier phone")} maxLength={100} disabled={inputDisabled} />
            </div>
  
            <div>
              <label htmlFor="supplier-tax-id" style={styles.label}>{ui("Tax / VAT ID")}</label>
              <input id="supplier-tax-id" style={inputDisabled ? styles.disabledInput : styles.input} value={form.tax_id} onChange={(event) => setForm((current) => ({ ...current, tax_id: event.target.value }))} placeholder={ui("Optional")} maxLength={100} disabled={inputDisabled} />
            </div>
  
            <div style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="supplier-address" style={styles.label}>{ui("Supplier Address")}</label>
              <textarea id="supplier-address" style={{ ...(inputDisabled ? styles.disabledInput : styles.input), minHeight: 78, resize: 'vertical' }} value={form.address} onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))} placeholder={ui("Street, postal code, city, country")} maxLength={2000} disabled={inputDisabled} />
            </div>
  
            <div className="app-actions" style={styles.formActions}>
              <button
                type="submit"
                style={inputDisabled ? styles.disabledButton : styles.primaryButton}
                disabled={inputDisabled}
                title={!canManageSuppliers ? ui("Suppliers write permission required") : undefined}
               data-tenant-form-action={editingSupplier ? "save" : "create"}>
                {isSubmitting
                  ? editingSupplier
                    ? ui('Updating...')
                    : ui('Creating...')
                  : editingSupplier
                    ? ui("Update Supplier")
                    : ui("Create Supplier")}
              </button>
  
              {editingSupplier ? (
                <button type="button" style={isSubmitting ? styles.disabledButton : styles.secondaryButton} onClick={handleCancelEdit} disabled={isSubmitting} data-tenant-form-action="cancel">
                  {ui("Cancel")}
                </button>
              ) : null}
            </div>
          </form>
        </section>
      ) : null}

      {canViewShipmentPerformance && selectedPerformanceSupplier ? (
        <section id="supplier-performance-panel" className="app-panel app-panel--padded" style={styles.panel}>
          <div style={styles.performanceHeader}>
            <div className="io-section-heading-with-icon">
              <span className="io-section-heading-icon"><TenantNavIcon path="/insights" size={17} /></span>
              <div className="io-section-heading-copy">
                <h3 style={styles.panelTitle}>
                  {ui("Supplier Performance:")} {getPerformanceTitle(supplierPerformanceQuery.data, selectedPerformanceSupplier, ui('Supplier Performance'))}
                </h3>
                <p style={styles.panelSubtitle}>
                  {ui("Read-only shipment activity for this supplier. These figures do not change supplier, shipment, stock, or receiving records.")}
                </p>
              </div>
            </div>
            <div className="app-actions" style={styles.actionGroup}>
              <button
                type="button"
                style={supplierPerformanceQuery.isFetching ? styles.disabledButton : styles.secondaryButton}
                onClick={() => void refreshSupplierSection('performance')}
                disabled={supplierPerformanceQuery.isFetching}
              >
                {supplierPerformanceQuery.isFetching ? ui('Refreshing...') : ui("Refresh Performance")}
              </button>
              <button type="button" style={styles.secondaryButton} onClick={() => setSelectedPerformanceSupplier(null)}>
                {ui("Close")}
              </button>
            </div>
          </div>
          {renderRefreshFeedback('performance')}

          <div style={styles.supplierIdentityGrid}>
            <div style={styles.identityItem}>
              <span style={styles.identityLabel}>{ui("Email")}</span>
              <span style={styles.identityValue}>{selectedPerformanceSupplier.email || ui("Not recorded")}</span>
            </div>
            <div style={styles.identityItem}>
              <span style={styles.identityLabel}>{ui("Contact info")}</span>
              <span style={styles.identityValue}>{selectedPerformanceSupplier.contact_info || ui("Not recorded")}</span>
            </div>
            <div style={styles.identityItem}><span style={styles.identityLabel}>{ui("Address")}</span><span style={styles.identityValue}>{selectedPerformanceSupplier.address || ui("Not recorded")}</span></div>
            <div style={styles.identityItem}><span style={styles.identityLabel}>{ui("Phone")}</span><span style={styles.identityValue}>{selectedPerformanceSupplier.phone || ui("Not recorded")}</span></div>
            <div style={styles.identityItem}><span style={styles.identityLabel}>{ui("Tax / VAT ID")}</span><span style={styles.identityValue}>{selectedPerformanceSupplier.tax_id || ui("Not recorded")}</span></div>
          </div>

          {supplierPerformanceQuery.isLoading ? (
            <div className="app-empty-state">{ui("Loading supplier performance...")}</div>
          ) : null}

          {supplierPerformanceQuery.isError && !supplierPerformanceQuery.data ? (
            <div className="app-error-state" style={styles.errorBox}>
              {ui("Failed to load supplier performance:")} {(supplierPerformanceQuery.error as Error).message || ui("Unknown error")}
            </div>
          ) : null}

          {supplierPerformanceQuery.isError && supplierPerformanceQuery.data ? (
            <div className="app-warning-state" style={styles.warningBox}>
              {ui("Showing the last successful supplier performance because the refresh failed.")} {(supplierPerformanceQuery.error as Error).message || ui("Unknown error")}
            </div>
          ) : null}

          {supplierPerformanceQuery.data ? (
            <>
              <div className="app-grid-stats" style={styles.performanceStatsGrid}>
                <StatCard
                  title={ui("Total Shipments")}
                  value={performanceSummary.total}
                  subtitle={ui("All non-archived shipment records for this supplier")}
                />
                <StatCard
                  title={ui("Received")}
                  value={performanceSummary.received}
                  subtitle={ui("Shipments fully received")}
                  tone={performanceSummary.total === 0 ? 'default' : 'good'}
                />
                <StatCard
                  title={ui("Pending")}
                  value={performanceSummary.pending}
                  subtitle={ui("Shipments not yet received")}
                  tone={performanceSummary.total === 0 ? 'default' : performanceSummary.pending > 0 ? 'warn' : 'good'}
                />
                <StatCard
                  title={ui("Partially Received")}
                  value={performanceSummary.partial}
                  subtitle={ui("Shipments still awaiting remaining items")}
                  tone={performanceSummary.total === 0 ? 'default' : performanceSummary.partial > 0 ? 'warn' : 'good'}
                />
                <StatCard
                  title={ui("Late Open")}
                  value={slaBreachesQuery.isLoading || slaBreachesQuery.isError ? '—' : performanceSummary.lateOpen}
                  subtitle={slaBreachesQuery.isError ? ui("Delivery status could not be loaded") : slaBreachesQuery.isLoading ? ui("Checking pending and partially received shipments") : ui("Past-due pending or partial shipments")}
                  tone={slaBreachesQuery.isLoading || slaBreachesQuery.isError || performanceSummary.total === 0 ? 'default' : performanceSummary.lateOpen > 0 ? 'bad' : 'good'}
                />
                <StatCard
                  title={ui("Latest Scheduled Delivery")}
                  value={performanceSummary.latestScheduledDelivery}
                  subtitle={ui("Latest delivery date recorded on a non-archived shipment")}
                />
              </div>

              {performanceSummary.total === 0 ? (
                <div className="app-empty-state" style={styles.performanceEmpty}>
                  {ui("No shipments are linked to this supplier yet. Performance figures will appear after the supplier is used on a shipment.")}
                </div>
              ) : null}
            </>
          ) : null}

          {supplierPerformanceQuery.data?.notes?.map((note) => (
            <div key={note} style={styles.note}>{note}</div>
          ))}
        </section>
      ) : null}

      {canViewShipmentPerformance ? (
      <section className="app-panel app-panel--padded" style={styles.panel}>
        <div style={styles.sectionHeader}>
          <div className="io-section-heading-with-icon">
            <span className="io-section-heading-icon"><TenantNavIcon path="/alerts" size={17} /></span>
            <div className="io-section-heading-copy">
              <h3 style={styles.panelTitle}>{ui("Delivery Follow-up")}</h3>
              <p style={styles.panelSubtitle}>
                {ui("Late pending or partially received shipments grouped by supplier. Review these first when a delivery has missed its expected date.")}
              </p>
            </div>
          </div>
          <button
            type="button"
            style={slaBreachesQuery.isFetching ? styles.disabledButton : styles.secondaryButton}
            onClick={() => void refreshSupplierSection('delivery')}
            disabled={slaBreachesQuery.isFetching}
          >
            {slaBreachesQuery.isFetching ? ui('Refreshing...') : ui("Refresh delivery status")}
          </button>
        </div>
        {renderRefreshFeedback('delivery')}

        {slaBreachesQuery.isLoading ? (
          <div className="app-empty-state">{ui("Loading supplier SLA breaches...")}</div>
        ) : null}

        {slaBreachesQuery.isError ? (
          <div className="app-error-state" style={styles.errorBox}>
            {ui("Failed to load supplier SLA breaches:")} {(slaBreachesQuery.error as Error).message || ui("Unknown error")}
          </div>
        ) : null}

        {!slaBreachesQuery.isLoading && !slaBreachesQuery.isError ? (
          <div style={styles.tableWrapper}>
            <table style={styles.slaTable}>
              <thead>
                <tr>
                  <th style={styles.th}>{ui("Supplier")}</th>
                  <th style={styles.th}>{ui("Late Shipments")}</th>
                  <th style={styles.th}>{ui("Earliest Overdue Date")}</th>
                  <th style={styles.th}>{ui("Latest Overdue Date")}</th>
                  <th style={styles.th}>{ui("Action")}</th>
                </tr>
              </thead>
              <tbody>
                {slaBreaches.length === 0 ? (
                  <tr>
                    <td style={styles.emptyCell} colSpan={5}>
                      {ui("No late pending or partially received supplier shipments were found.")}
                    </td>
                  </tr>
                ) : (
                  slaBreaches.map((breach, index) => (
                    <tr key={`${breach.supplier_id || 'supplier'}-${breach.shipment_id || index}`}>
                      <td style={styles.td}>
                        <div style={styles.rowTitle}>{breach.supplier_name || ui("Supplier unavailable")}</div>
                        <div style={styles.rowSubtle}>{ui("Delivery follow-up required")}</div>
                      </td>
                      <td style={styles.td}>
                        <span style={styles.badgeDeleted}>{formatSlaBreachLateShipments(breach, locale)}</span>
                      </td>
                      <td style={styles.td}>{formatDateOnly(getSlaBreachEarliestMissedDelivery(breach), locale)}</td>
                      <td style={styles.td}>{formatDateOnly(getSlaBreachLatestMissedDelivery(breach), locale)}</td>
                      <td style={styles.td}>
                        {breach.supplier_id && supplierById.has(breach.supplier_id) ? (
                          <button
                            type="button"
                            style={styles.secondaryButton}
                            onClick={() => setSelectedPerformanceSupplier(supplierById.get(breach.supplier_id as string) || null)}
                          >
                            {ui("View performance")}
                          </button>
                        ) : (
                          <span style={styles.missingValue}>{ui("Unavailable")}</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {!slaBreachesQuery.isError ? slaBreachesQuery.data?.notes?.map((note) => (
          <div key={note} style={styles.note}>{note}</div>
        )) : null}
      </section>
      ) : (
        <section className="app-panel app-panel--padded" style={styles.panel}>
          <div className="io-section-heading-with-icon">
            <span className="io-section-heading-icon"><TenantNavIcon path="/alerts" size={17} /></span>
            <div className="io-section-heading-copy">
              <h3 style={styles.panelTitle}>{ui("Delivery Follow-up")}</h3>
              <p style={styles.panelSubtitle}>{ui("Shipment delivery status and performance are unavailable because your role does not have shipments.read permission.")}</p>
            </div>
          </div>
          <div className="app-empty-state">{ui("Shipment performance unavailable for your current permissions")}</div>
        </section>
      )}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    width: '100%',
    minWidth: 0
  },
  statsGrid: {
    marginBottom: '20px',
    minWidth: 0
  },
  statCard: {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '14px',
    padding: '18px',
    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
    minWidth: 0
  },
  statTitle: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#64748b',
    marginBottom: '10px'
  },
  statValue: {
    fontSize: '32px',
    fontWeight: 700,
    marginBottom: '8px',
    wordBreak: 'break-word'
  },
  statValueGood: {
    fontSize: '32px',
    fontWeight: 700,
    marginBottom: '8px',
    color: '#166534',
    wordBreak: 'break-word'
  },
  statValueWarn: {
    fontSize: '32px',
    fontWeight: 700,
    marginBottom: '8px',
    color: '#92400e',
    wordBreak: 'break-word'
  },
  statValueBad: {
    fontSize: '32px',
    fontWeight: 700,
    marginBottom: '8px',
    color: '#991b1b',
    wordBreak: 'break-word'
  },
  statSubtitle: {
    fontSize: '13px',
    color: '#64748b',
    lineHeight: 1.4
  },
  panel: {
    marginBottom: '20px',
    minWidth: 0,
    overflow: 'hidden'
  },
  panelTitle: {
    marginTop: 0,
    marginBottom: '8px',
    fontSize: '20px',
    fontWeight: 700,
    wordBreak: 'break-word'
  },
  panelSubtitle: {
    marginTop: 0,
    marginBottom: '16px',
    color: '#64748b',
    lineHeight: 1.5,
    wordBreak: 'break-word'
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '16px',
    flexWrap: 'wrap'
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    gap: '14px',
    alignItems: 'end',
    minWidth: 0
  },
  label: {
    display: 'block',
    marginBottom: '8px',
    fontSize: '14px',
    fontWeight: 600
  },
  input: {
    width: '100%',
    minWidth: 0,
    padding: '12px 14px',
    borderRadius: '10px',
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    outline: 'none',
    boxSizing: 'border-box'
  },
  disabledInput: {
    width: '100%',
    minWidth: 0,
    padding: '12px 14px',
    borderRadius: '10px',
    border: '1px solid #cbd5e1',
    background: '#f1f5f9',
    color: '#64748b',
    outline: 'none',
    boxSizing: 'border-box',
    cursor: 'not-allowed'
  },
  formActions: {
    minWidth: 0
  },
  primaryButton: {
    border: 'none',
    borderRadius: '10px',
    padding: '12px 16px',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 600,
    cursor: 'pointer'
  },
  disabledButton: {
    padding: '10px 14px',
    borderRadius: '10px',
    border: '1px solid #cbd5e1',
    background: '#e2e8f0',
    color: '#64748b',
    cursor: 'not-allowed'
  },
  secondaryButton: {
    border: '1px solid #cbd5e1',
    borderRadius: '10px',
    padding: '10px 14px',
    background: '#ffffff',
    color: '#0f172a',
    fontWeight: 600,
    cursor: 'pointer'
  },
  dangerButton: {
    border: '1px solid #fecaca',
    borderRadius: '10px',
    padding: '10px 14px',
    background: '#fef2f2',
    color: '#b91c1c',
    fontWeight: 600,
    cursor: 'pointer'
  },
  toolbarGrid: {
    marginBottom: '8px',
    minWidth: 0
  },
  searchField: {
    minWidth: 0
  },
  searchRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap'
  },
  searchInput: {
    flex: '1 1 360px',
    minWidth: 0,
    padding: '12px 14px',
    borderRadius: '10px',
    border: '1px solid #cbd5e1',
    outline: 'none',
    fontSize: '14px',
    background: '#ffffff',
    boxSizing: 'border-box'
  },
  resultCount: {
    marginBottom: '12px',
    color: '#64748b',
    fontSize: '13px'
  },
  messageBox: {
    marginBottom: '14px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap'
  },
  tableWrapper: {
    background: '#ffffff',
    border: '1px solid #e2e8f0',
    borderRadius: '14px',
    overflow: 'hidden',
    overflowX: 'auto',
    minWidth: 0
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    minWidth: '920px'
  },
  slaTable: {
    width: '100%',
    borderCollapse: 'collapse',
    minWidth: '720px'
  },
  th: {
    textAlign: 'left',
    padding: '14px',
    background: '#f8fafc',
    borderBottom: '1px solid #e2e8f0',
    fontSize: '13px',
    color: '#64748b'
  },
  td: {
    padding: '14px',
    borderBottom: '1px solid #f1f5f9',
    fontSize: '14px',
    verticalAlign: 'top',
    wordBreak: 'break-word'
  },
  emptyCell: {
    padding: '24px',
    textAlign: 'center',
    color: '#64748b'
  },
  rowTitle: {
    fontWeight: 700,
    marginBottom: '6px',
    wordBreak: 'break-word'
  },
  rowSubtle: {
    fontSize: '12px',
    color: '#64748b',
    lineHeight: 1.4,
    wordBreak: 'break-all'
  },
  emailValue: {
    color: '#1d4ed8',
    fontFamily: 'monospace',
    fontSize: '13px',
    wordBreak: 'break-all',
    textDecoration: 'none'
  },
  missingValue: {
    color: '#94a3b8',
    fontStyle: 'italic'
  },
  badgeActive: {
    display: 'inline-block',
    padding: '6px 10px',
    borderRadius: '999px',
    background: '#f0fdf4',
    color: '#166534',
    fontWeight: 700,
    fontSize: '12px'
  },
  badgeDeleted: {
    display: 'inline-block',
    padding: '6px 10px',
    borderRadius: '999px',
    background: '#fee2e2',
    color: '#991b1b',
    fontWeight: 700,
    fontSize: '12px'
  },
  actionGroup: {
    minWidth: 0
  },
  errorBox: {
    marginBottom: '14px'
  },
  workspaceBanner: {
    marginBottom: '20px',
    borderLeft: '4px solid #2563eb',
    background: 'linear-gradient(90deg, #eff6ff 0%, #ffffff 48%)'
  },
  workspaceBannerContent: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '18px',
    flexWrap: 'wrap'
  },
  eyebrow: {
    color: '#2563eb',
    fontSize: '11px',
    fontWeight: 800,
    letterSpacing: '0.12em',
    marginBottom: '6px'
  },
  workspaceTitle: {
    margin: 0,
    fontSize: '20px',
    fontWeight: 750
  },
  workspaceText: {
    margin: '7px 0 0',
    color: '#475569',
    lineHeight: 1.5,
    maxWidth: '760px'
  },
  badgeNeutral: {
    display: 'inline-block',
    padding: '6px 10px',
    borderRadius: '999px',
    background: '#f1f5f9',
    color: '#475569',
    fontWeight: 700,
    fontSize: '12px'
  },
  refreshFeedback: {
    marginTop: '8px',
    marginBottom: '12px',
    fontSize: '13px'
  },
  warningBox: {
    marginBottom: '16px'
  },
  successBox: {
    marginBottom: '14px'
  },
  note: {
    marginTop: '12px',
    color: '#64748b',
    fontSize: '13px',
    lineHeight: 1.4
  },
  performanceHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '16px',
    alignItems: 'flex-start',
    flexWrap: 'wrap'
  },
  supplierIdentityGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '12px',
    marginBottom: '16px'
  },
  identityItem: {
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '12px 14px',
    background: '#f8fafc',
    minWidth: 0
  },
  identityLabel: {
    display: 'block',
    color: '#64748b',
    fontSize: '12px',
    marginBottom: '4px'
  },
  identityValue: {
    display: 'block',
    fontWeight: 600,
    wordBreak: 'break-word'
  },
  performanceStatsGrid: {
    marginBottom: '16px',
    minWidth: 0
  },
  performanceEmpty: {
    marginTop: '4px'
  }
};
