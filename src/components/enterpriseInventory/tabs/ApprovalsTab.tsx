import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { apiRequest } from '../../../lib/api';
import type { Dispatch, FormEvent, SetStateAction } from 'react';
import { DataTable, InputField, SelectField } from '../EnterpriseInventoryShared';
import TenantDepartmentField from '../../inventory/TenantDepartmentField';
import { styles } from '../EnterpriseInventoryStyles';
import { TENANT_PERMISSIONS, hasPermission } from '../../../lib/permissions';
import { useAppTranslation } from '../../../i18n/I18nContext';
import { SidebarAttentionMarker } from '../../ui/SidebarAttentionMarker';
import { sidebarAttentionItemStyle } from '../../ui/SidebarAttentionStyles';
import { useOperationalAttentionItems } from '../../../lib/sidebarAttentionItems';
import { formatLocalizedCurrency, formatLocalizedDateTime, formatLocalizedNumber } from '../../../i18n/formatters';
import type { ApprovalRule, ApprovalRuleForm, CycleCountItem, StorageLocationOption } from '../EnterpriseInventoryTypes';

type ApprovalQueueItem = {
  entity_type: string;
  entity_id: string;
  label: string;
  detail?: string;
  cycle_count_items?: CycleCountItem[];
  status: string;
  created_at: string;
};

type SubmittedInventoryRequisition = {
  id: string;
  requisition_number: string;
  status: string;
  requesting_department: string;
  created_at: string;
};

const REQUISITION_APPROVAL_PAGE_SIZE = 20;

type CreateApprovalRuleMutation = { isPending: boolean; data?: ApprovalRule; mutate: (input: ApprovalRuleForm) => void };
type ExecuteApprovalMutation = { isPending: boolean; mutate: (input: { entity_type: string; entity_id: string; action: 'approved' | 'rejected'; comment?: string }) => void };
type ApprovalRulesQuery = { isLoading: boolean; data?: ApprovalRule[] };

type ApprovalsTabProps = {
  approvalQueue: ApprovalQueueItem[];
  approvalRuleForm: ApprovalRuleForm;
  approvalRulesQuery: ApprovalRulesQuery;
  createApprovalRuleMutation: CreateApprovalRuleMutation;
  executeApprovalMutation: ExecuteApprovalMutation;
  setApprovalRuleForm: Dispatch<SetStateAction<ApprovalRuleForm>>;
  storageLocations: StorageLocationOption[];
};

const entityTypeLabels: Record<string, string> = {
  purchase_order: 'Purchase order', supplier_invoice: 'Supplier invoice', department_requisition: 'Department requisition', cycle_count: 'Cycle count', supplier_return: 'Supplier return'
};
const statusLabels: Record<string, string> = { draft: 'Draft', submitted: 'Submitted', pending_approval: 'Pending approval', approved: 'Approved', rejected: 'Rejected' };
const roleLabels: Record<string, string> = { admin: 'Admin', manager: 'Manager', staff: 'Staff' };
const usesAmountThresholds = (entityType: string) => ['purchase_order', 'supplier_invoice', 'supplier_return'].includes(entityType);

export function ApprovalsTab({ approvalQueue, approvalRuleForm, approvalRulesQuery, createApprovalRuleMutation, executeApprovalMutation, setApprovalRuleForm, storageLocations }: ApprovalsTabProps) {
  const { locale, ui } = useAppTranslation();
  const canWriteApprovalRules = hasPermission(TENANT_PERMISSIONS.APPROVAL_RULES_WRITE);
  const canExecuteApprovals = hasPermission(TENANT_PERMISSIONS.APPROVALS_EXECUTE);
  const canReviewInventoryRequisitions = hasPermission(TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_READ)
    && hasPermission(TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_APPROVE);
  const [requisitionPage, setRequisitionPage] = useState(0);
  const navigate = useNavigate();
  const submittedRequisitionsQuery = useQuery({
    queryKey: ['inventory-requisitions', 'approval-queue-submitted', requisitionPage],
    enabled: canReviewInventoryRequisitions,
    queryFn: () => apiRequest<SubmittedInventoryRequisition[]>(
      `/inventory-requisitions?status=submitted&limit=${REQUISITION_APPROVAL_PAGE_SIZE + 1}&offset=${requisitionPage * REQUISITION_APPROVAL_PAGE_SIZE}`
    ),
    refetchOnMount: 'always'
  });
  const submittedRequisitions = (submittedRequisitionsQuery.data ?? []).slice(0, REQUISITION_APPROVAL_PAGE_SIZE);
  const hasMoreRequisitions = (submittedRequisitionsQuery.data?.length ?? 0) > REQUISITION_APPROVAL_PAGE_SIZE;
  const approvalEntityOptions = [
    { value: 'purchase_order', label: ui('Purchase order'), visible: hasPermission(TENANT_PERMISSIONS.PURCHASE_ORDERS_READ) },
    { value: 'supplier_invoice', label: ui('Supplier invoice'), visible: hasPermission(TENANT_PERMISSIONS.INVOICES_READ) },
    { value: 'department_requisition', label: ui('Department requisition'), visible: hasPermission(TENANT_PERMISSIONS.REQUISITIONS_READ) },
    { value: 'cycle_count', label: ui('Cycle count'), visible: hasPermission(TENANT_PERMISSIONS.CYCLE_COUNTS_READ) },
    { value: 'supplier_return', label: ui('Supplier return'), visible: hasPermission(TENANT_PERMISSIONS.SUPPLIER_RETURNS_READ) }
  ].filter((option) => option.visible).map(({ value, label }) => ({ value, label }));
  const selectedEntityVisible = approvalEntityOptions.some((option) => option.value === approvalRuleForm.entity_type);
  const inventoryControlAttentionItemsQuery = useOperationalAttentionItems('inventory_controls', canExecuteApprovals);
  const approvalAttentionKeys = new Set(inventoryControlAttentionItemsQuery.data?.approval_item_keys || []);
  const entitySupportsScope = ['department_requisition', 'cycle_count'].includes(approvalRuleForm.entity_type);
  const entityUsesAmount = usesAmountThresholds(approvalRuleForm.entity_type);
  const minimumAmount = Number(approvalRuleForm.min_amount);
  const maximumAmount = approvalRuleForm.max_amount === '' ? null : Number(approvalRuleForm.max_amount);
  const amountRangeValid = !entityUsesAmount || (Number.isFinite(minimumAmount) && minimumAmount >= 0 && (maximumAmount === null || (Number.isFinite(maximumAmount) && maximumAmount >= minimumAmount)));
  const currencyValid = !entityUsesAmount || /^[A-Z]{3}$/.test(approvalRuleForm.currency.trim().toUpperCase());
  const canSaveRule = canWriteApprovalRules && selectedEntityVisible && Boolean(approvalRuleForm.entity_type && approvalRuleForm.required_role) && (entityUsesAmount ? approvalRuleForm.min_amount !== '' && amountRangeValid && currencyValid : true) && !createApprovalRuleMutation.isPending;
  const newestRuleId = createApprovalRuleMutation.data?.id;
  const newRuleRow = useRef<HTMLTableRowElement>(null);
  const focusedRuleId = useRef<string | null>(null);
  const highlightedRuleIndex = newestRuleId
    ? (approvalRulesQuery.data ?? []).findIndex((rule) => rule.id === newestRuleId)
    : -1;
  useEffect(() => {
    if (!newestRuleId || highlightedRuleIndex < 0 || focusedRuleId.current === newestRuleId || !newRuleRow.current) return;
    focusedRuleId.current = newestRuleId;
    newRuleRow.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    newRuleRow.current.focus({ preventScroll: true });
  }, [newestRuleId, highlightedRuleIndex]);
  const storageLocationNames = new Map(storageLocations.map((location) => [location.id, location.name]));
  const displayLabel = (value: string, labels: Record<string, string>) => labels[value] ? ui(labels[value]) : value;
  const money = (value: number | string | null | undefined, currency: string) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? formatLocalizedCurrency(parsed, currency, locale, { maximumFractionDigits: 4 }) : '—';
  };
  const evidenceNumber = (value: number | string | null | undefined) => {
    if (value === null || value === undefined || value === '') return '—';
    const parsed = Number(value);
    return Number.isFinite(parsed) ? formatLocalizedNumber(parsed, locale, { maximumFractionDigits: 4 }) : '—';
  };

  const handleApprovalRuleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSaveRule) return;
    createApprovalRuleMutation.mutate(approvalRuleForm);
  };

  const handleApprovalAction = (item: ApprovalQueueItem, action: 'approved' | 'rejected') => {
    if (!canExecuteApprovals) return;
    if (action === 'rejected') {
      const comment = window.prompt(ui('Rejection reason'))?.trim() || '';
      if (comment.length < 3) return;
      executeApprovalMutation.mutate({ entity_type: item.entity_type, entity_id: item.entity_id, action, comment });
      return;
    }
    const prompt = ui('Approve {item}?').replace('{item}', item.label);
    if (!window.confirm(prompt)) return;
    executeApprovalMutation.mutate({ entity_type: item.entity_type, entity_id: item.entity_id, action });
  };

  return (
    <section className="inventory-controls-grid" style={styles.grid}>
      <form data-tenant-form-surface="true" data-tenant-form-extension="true" onSubmit={handleApprovalRuleSubmit} style={styles.card}>
        <h2 data-tenant-form-heading="true" style={styles.cardTitle}>{ui('Create approval rule')}</h2>
        <SelectField
          disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending}
          label={ui('Entity type')}
          value={approvalRuleForm.entity_type}
          onChange={(value) => setApprovalRuleForm((current) => ({
            ...current,
            entity_type: value,
            ...(!['department_requisition', 'cycle_count'].includes(value) ? { department: '', storage_location_id: '' } : {}),
            ...(['department_requisition', 'cycle_count'].includes(value) ? { min_amount: '0', max_amount: '' } : {})
          }))}
          options={approvalEntityOptions}
          required
        />
        {entitySupportsScope ? <>
          <TenantDepartmentField allowAll disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending} label={ui('Department')} value={approvalRuleForm.department} onChange={(value) => setApprovalRuleForm((current) => ({ ...current, department: value }))} />
          <SelectField disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending} label={ui('Storage location')} value={approvalRuleForm.storage_location_id} onChange={(value) => setApprovalRuleForm((current) => ({ ...current, storage_location_id: value }))} options={storageLocations.map((location) => ({ value: location.id, label: location.name }))} />
        </> : null}
        {entityUsesAmount ? <>
          <InputField disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending} label={ui('Minimum amount')} type="number" min="0" value={approvalRuleForm.min_amount} onChange={(value) => setApprovalRuleForm((current) => ({ ...current, min_amount: value }))} required />
          <InputField disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending} label={ui('Maximum amount')} type="number" min="0" value={approvalRuleForm.max_amount} onChange={(value) => setApprovalRuleForm((current) => ({ ...current, max_amount: value }))} />
          <InputField disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending} label={ui('Currency')} value={approvalRuleForm.currency} onChange={(value) => setApprovalRuleForm((current) => ({ ...current, currency: value.toUpperCase().slice(0, 3) }))} required />
        </> : null}
        <SelectField disabled={!canWriteApprovalRules || createApprovalRuleMutation.isPending} label={ui('Required role')} value={approvalRuleForm.required_role} onChange={(value) => setApprovalRuleForm((current) => ({ ...current, required_role: value }))} options={[{ value: 'manager', label: ui('Manager') }, { value: 'admin', label: ui('Admin') }]} required />
        {!canWriteApprovalRules ? <p style={styles.helper}>{ui('Creating approval rules requires {permission} permission.').replace('{permission}', TENANT_PERMISSIONS.APPROVAL_RULES_WRITE)}</p> : null}
        {entityUsesAmount ? <p style={styles.helper}>{ui('This rule applies tenant-wide and uses invoice/order value plus the required role.')}</p> : null}
        {entitySupportsScope ? <p style={styles.helper}>{ui('This rule uses department/location scope and role. Amount thresholds do not apply.')}</p> : null}
        {entityUsesAmount && !amountRangeValid ? <p style={styles.helper}>{ui('Maximum amount must be greater than or equal to minimum amount.')}</p> : null}
        {entityUsesAmount && !currencyValid ? <p style={styles.helper}>{ui('Currency must be a three-letter ISO code.')}</p> : null}
        <button type="submit" disabled={!canSaveRule} style={{ ...(canSaveRule ? styles.primaryButton : styles.disabledButton), marginTop: 12 }} data-tenant-form-action="save">{createApprovalRuleMutation.isPending ? ui('Saving…') : ui('Save approval rule')}</button>
      </form>

      <div style={styles.stack}>
        <section style={styles.card}>
          <h2 style={styles.cardTitle}>{ui('Approval queue')}</h2>
          {canReviewInventoryRequisitions ? <div style={{ marginBottom: 18 }}>
            <h3 style={{ ...styles.cardTitle, fontSize: 15 }}>{ui('Submitted inventory requisitions')}</h3>
            <p style={{ ...styles.helper, marginBottom: 12 }}>{ui('Inventory requisitions use their own approval workflow. Open the request to review and approve it. The rules below govern Department requisitions, not Inventory requisitions.')}</p>
            {submittedRequisitionsQuery.isPending ? <p style={styles.helper}>{ui('Loading submitted requisitions…')}</p> : null}
            {submittedRequisitionsQuery.isError ? <div style={styles.error} role="alert">
              {ui('Submitted requisitions could not be loaded. The approval queue may be incomplete.')}
              <button type="button" style={{ ...styles.secondarySmallButton, marginLeft: 8 }} onClick={() => void submittedRequisitionsQuery.refetch()}>{ui('Retry')}</button>
            </div> : null}
            {submittedRequisitionsQuery.isSuccess && submittedRequisitions.length === 0 && requisitionPage === 0 ? <p style={styles.helper}>{ui('No submitted inventory requisitions waiting for review.')}</p> : null}
            {submittedRequisitionsQuery.isSuccess && submittedRequisitions.length === 0 && requisitionPage > 0 ? <p style={styles.helper}>{ui('No further submitted requisitions. Return to the previous page.')}</p> : null}
            {submittedRequisitions.length ? <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead><tr>{['Requisition', 'Department', 'Status', 'Actions'].map((header) => <th key={header} style={styles.th}>{ui(header)}</th>)}</tr></thead>
                <tbody>{submittedRequisitions.map((item) => <tr key={item.id}>
                  <td style={styles.td}><strong>{item.requisition_number}</strong></td>
                  <td style={styles.td}>{item.requesting_department || '—'}</td>
                  <td style={styles.td}>{ui('Submitted')}</td>
                  <td style={styles.td}><button type="button" style={styles.smallButton} onClick={() => navigate(`/inventory-requisitions?requisitionId=${encodeURIComponent(item.id)}`)}>{ui('Open requisition')}</button></td>
                </tr>)}</tbody>
              </table>
            </div> : null}
            {(submittedRequisitionsQuery.isSuccess && (requisitionPage > 0 || hasMoreRequisitions)) ? <div style={{ ...styles.actions, marginTop: 10 }}>
              <button type="button" style={requisitionPage === 0 ? styles.disabledButton : styles.secondarySmallButton} disabled={requisitionPage === 0} onClick={() => setRequisitionPage((page) => Math.max(0, page - 1))}>{ui('Previous')}</button>
              <span style={styles.helper}>{ui('Page')} {formatLocalizedNumber(requisitionPage + 1, locale)}</span>
              <button type="button" style={hasMoreRequisitions ? styles.secondarySmallButton : styles.disabledButton} disabled={!hasMoreRequisitions} onClick={() => setRequisitionPage((page) => page + 1)}>{ui('Next')}</button>
            </div> : null}
          </div> : null}
          <h3 style={{ ...styles.cardTitle, fontSize: 15 }}>{ui('Other approval requests')}</h3>
          {approvalQueue.length ? <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead><tr>{['Entity', 'Status', 'Created', 'Actions'].map((header) => <th key={header} style={styles.th}>{ui(header)}</th>)}</tr></thead>
              <tbody>{approvalQueue.map((item) => {
                const causesSidebarAttention = approvalAttentionKeys.has(`${item.entity_type}:${item.entity_id}`);
                return (
                <tr
                  key={`${item.entity_type}-${item.entity_id}`}
                  style={causesSidebarAttention ? sidebarAttentionItemStyle : undefined}
                  data-sidebar-attention-item={causesSidebarAttention ? "true" : undefined}
                >
                  <td style={styles.td}>
                    <strong>{item.label}</strong>
                    {causesSidebarAttention ? <div style={{ marginTop: 6 }}><SidebarAttentionMarker label={ui('Attention required')} /></div> : null}
                    {item.detail ? <div style={styles.helper}>{item.detail}</div> : null}
                    {item.entity_type === 'cycle_count' && item.cycle_count_items?.length ? item.cycle_count_items.map((line, index) => {
                      return <div key={`${line.product_id}-${line.storage_location_id || index}`} style={{ ...styles.helper, marginTop: 4 }}>
                        {line.product_name || ui('Unknown product')} · {line.storage_location_name || ui('Unknown location')} · {ui('Expected quantity')}: {evidenceNumber(line.expected_quantity)} · {ui('Counted quantity')}: {evidenceNumber(line.counted_quantity)} · {ui('Variance')}: {evidenceNumber(line.variance_quantity)}
                      </div>;
                    }) : null}
                  </td>
                  <td style={styles.td}>{displayLabel(item.status, statusLabels)}</td>
                  <td style={styles.td}>{formatLocalizedDateTime(item.created_at, locale)}</td>
                  <td style={styles.td}><div style={styles.actions}>
                    <button type="button" data-skip-global-action-feedback="true" disabled={!canExecuteApprovals || executeApprovalMutation.isPending} title={!canExecuteApprovals ? ui('Requires {permission} permission.').replace('{permission}', TENANT_PERMISSIONS.APPROVALS_EXECUTE) : undefined} style={!canExecuteApprovals || executeApprovalMutation.isPending ? styles.disabledButton : styles.smallButton} data-tenant-workflow-action="approve" onClick={() => handleApprovalAction(item, 'approved')}>{ui('Approve')}</button>
                    <button type="button" data-skip-global-action-feedback="true" disabled={!canExecuteApprovals || executeApprovalMutation.isPending} title={!canExecuteApprovals ? ui('Requires {permission} permission.').replace('{permission}', TENANT_PERMISSIONS.APPROVALS_EXECUTE) : undefined} style={!canExecuteApprovals || executeApprovalMutation.isPending ? styles.disabledButton : styles.dangerButton} data-tenant-workflow-action="reject" onClick={() => handleApprovalAction(item, 'rejected')}>{ui('Reject')}</button>
                  </div></td>
                </tr>
                );
              })}</tbody>
            </table>
          </div> : <div>
            <p style={styles.helper}>{ui('No other approval requests are waiting.')}</p>
            {!approvalRulesQuery.isLoading && approvalRulesQuery.data?.length === 0 && canWriteApprovalRules ? (
              <p style={styles.helper}>{ui('Create an approval rule above, then submit a matching record to add it to this queue.')}</p>
            ) : null}
          </div>}
        </section>

        <section style={styles.card}>
          <h2 style={styles.cardTitle}>{ui('Approval rules')}</h2>
          <DataTable
            loading={approvalRulesQuery.isLoading}
            empty={ui('No approval rules configured yet.')}
            headers={['Entity', 'Department', 'Location', 'Min amount', 'Max amount', 'Currency', 'Required role', 'Active'].map(ui)}
            highlightedRowIndex={highlightedRuleIndex >= 0 ? highlightedRuleIndex : undefined}
            highlightedRowRef={newRuleRow}
            highlightedRowMessage={ui('Approval rule saved.')}
            rows={(approvalRulesQuery.data ?? []).map((item) => {
              const amountBased = usesAmountThresholds(item.entity_type);
              return [
                displayLabel(item.entity_type, entityTypeLabels),
                item.department || '—',
                item.storage_location_id ? storageLocationNames.get(item.storage_location_id) || ui('Unknown location') : ui('All locations'),
                amountBased ? money(item.min_amount, item.currency) : '—',
                amountBased ? (item.max_amount === null || item.max_amount === undefined ? ui('No maximum') : money(item.max_amount, item.currency)) : '—',
                amountBased ? item.currency || '—' : '—',
                displayLabel(item.required_role, roleLabels),
                item.active ? ui('Yes') : ui('No')
              ];
            })}
          />
        </section>
      </div>
    </section>
  );
}
