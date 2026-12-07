import { useMemo, useState } from 'react';
import { OperationalSectionHeader } from '../../components/ui/OperationalWorkspace';
import { useAppTranslation } from '../../i18n/I18nContext';
import { formatLocalizedDateTime, formatLocalizedNumber } from '../../i18n/formatters';

import { USAGE_REASON_OPTIONS } from './inventoryUsageConfig';
import { toNumber } from './inventoryUsageFormatting';
import { styles } from './inventoryUsageStyles';
import type { InventoryUsageTemplate, InventoryUsageTemplateConsumeResponse, InventoryUsageTemplateDraft, InventoryUsageTemplateUpdateDraft, InventoryUsageTemplateLine, InventoryUsageTemplateReadiness, InventoryUsageProductOption, InventoryUsageStorageLocationOption } from './inventoryUsageTypes';
import { showTenantActionError } from '../../lib/actionFeedback';

const createBlankLine = (): InventoryUsageTemplateLine => ({
  product_id: '',
  storage_location_id: '',
  quantity: '',
  consumption_reason: '',
  notes: ''
});

type Ui = (text: string) => string;

const formatUsageReasonDisplay = (reason: string | null | undefined, ui: Ui): string => {
  if (!reason) return ui('Unassigned');
  const option = USAGE_REASON_OPTIONS.find((entry) => entry.value === reason);
  return option ? ui(option.label) : reason;
};

type InventoryUsageTemplatesPanelProps = {
  productOptions: InventoryUsageProductOption[];
  storageLocations: InventoryUsageStorageLocationOption[];
  optionsLoading?: boolean;
  templates: InventoryUsageTemplate[];
  loading: boolean;
  error?: Error | null;
  creating: boolean;
  createError?: Error | null;
  updatingTemplateId?: string | null;
  updateError?: Error | null;
  archivingTemplateId?: string | null;
  archiveError?: Error | null;
  recordingTemplateId?: string | null;
  recordError?: Error | null;
  recordResult?: InventoryUsageTemplateConsumeResponse | null;
  templateReadinessById?: Record<string, InventoryUsageTemplateReadiness>;
  canManageTemplates?: boolean;
  canRecordTemplates?: boolean;
  onCreateTemplate: (draft: InventoryUsageTemplateDraft) => Promise<void>;
  onUpdateTemplate: (templateId: string, draft: InventoryUsageTemplateUpdateDraft) => Promise<void>;
  onUseTemplate: (template: InventoryUsageTemplate) => void;
  onArchiveTemplate: (template: InventoryUsageTemplate) => void;
  onRecordTemplate: (template: InventoryUsageTemplate) => void;
};

export function InventoryUsageTemplatesPanel({
  productOptions,
  storageLocations,
  optionsLoading = false,
  templates,
  loading,
  error,
  creating,
  createError,
  updatingTemplateId,
  updateError,
  archivingTemplateId,
  archiveError,
  recordingTemplateId,
  recordError,
  recordResult,
  templateReadinessById = {},
  onCreateTemplate,
  onUpdateTemplate,
  onUseTemplate,
  onArchiveTemplate,
  onRecordTemplate,
  canManageTemplates = true,
  canRecordTemplates = true
}: InventoryUsageTemplatesPanelProps) {
  const { locale, ui } = useAppTranslation();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [department, setDepartment] = useState('');
  const [eventName, setEventName] = useState('');
  const [reason, setReason] = useState('internal_use');
  const [notes, setNotes] = useState('');
  const [scheduleFrequency, setScheduleFrequency] = useState('');
  const [scheduleInterval, setScheduleInterval] = useState('1');
  const [nextRunAt, setNextRunAt] = useState('');
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [lines, setLines] = useState<InventoryUsageTemplateLine[]>([createBlankLine()]);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateVersion, setEditingTemplateVersion] = useState<number | null>(null);

  const validLineCount = useMemo(() => {
    return lines.filter((line) => line.product_id.trim() && line.storage_location_id.trim() && Number(line.quantity) > 0).length;
  }, [lines]);

  const updateLine = (index: number, field: keyof InventoryUsageTemplateLine, value: string) => {
    setLines((current) => current.map((line, lineIndex) => (
      lineIndex === index ? { ...line, [field]: value } : line
    )));
  };

  const addLine = () => setLines((current) => [...current, createBlankLine()]);

  const removeLine = (index: number) => {
    setLines((current) => current.length === 1 ? current : current.filter((_, lineIndex) => lineIndex !== index));
  };

  const resetForm = () => {
    setName('');
    setDescription('');
    setDepartment('');
    setEventName('');
    setReason('internal_use');
    setNotes('');
    setScheduleFrequency('');
    setScheduleInterval('1');
    setNextRunAt('');
    setScheduleEnabled(false);
    setLines([createBlankLine()]);
    setEditingTemplateId(null);
    setEditingTemplateVersion(null);
  };

  const loadTemplateForEdit = (template: InventoryUsageTemplate) => {
    setEditingTemplateId(template.id);
    setEditingTemplateVersion(Number(template.version || 0) || null);
    setName(template.name || '');
    setDescription(template.description || '');
    setDepartment(template.department || '');
    setEventName(template.event_name || '');
    setReason(template.consumption_reason || 'internal_use');
    setNotes(template.notes || '');
    setScheduleFrequency(template.schedule_frequency || '');
    setScheduleInterval(String(template.schedule_interval || 1));
    setNextRunAt(template.next_run_at ? String(template.next_run_at).slice(0, 16) : '');
    setScheduleEnabled(Boolean(template.schedule_is_active));
    setLines(
      template.items?.length
        ? template.items.map((item) => ({
            product_id: item.product_id || '',
            storage_location_id: item.storage_location_id || '',
            quantity: String(item.quantity ?? ''),
            consumption_reason: String(item.consumption_reason || ''),
            notes: item.notes || ''
          }))
        : [createBlankLine()]
    );
  };

  const handleCreate = async () => {
    const items = lines.filter((line) => line.product_id.trim() && line.storage_location_id.trim() && Number(line.quantity) > 0);

    if (!name.trim()) {
      showTenantActionError(ui('Template name is required.'));
      return;
    }

    if (!items.length) {
      showTenantActionError(ui('Add at least one valid template line.'));
      return;
    }

    const draft: InventoryUsageTemplateDraft = {
      name: name.trim(),
      description: description.trim() || undefined,
      department: department.trim() || undefined,
      event_name: eventName.trim() || undefined,
      consumption_reason: reason || undefined,
      notes: notes.trim() || undefined,
      schedule_frequency: scheduleFrequency || undefined,
      schedule_interval: scheduleFrequency ? Number(scheduleInterval || 1) : undefined,
      next_run_at: nextRunAt || undefined,
      schedule_is_active: Boolean(scheduleFrequency && scheduleEnabled),
      items: items.map((line) => ({
        product_id: line.product_id.trim(),
        storage_location_id: line.storage_location_id.trim(),
        quantity: Number(line.quantity),
        consumption_reason: line.consumption_reason || undefined,
        notes: line.notes.trim() || undefined
      }))
    };

    try {
      if (editingTemplateId) {
        if (!editingTemplateVersion) {
          showTenantActionError(ui('Refresh the template before editing it again.'));
          return;
        }

        await onUpdateTemplate(editingTemplateId, {
          ...draft,
          expected_version: editingTemplateVersion
        });
      } else {
        await onCreateTemplate(draft);
      }

      resetForm();
    } catch {
      // Keep every builder field intact so the user can correct and resubmit.
    }
  };

  const saving = creating || Boolean(editingTemplateId && updatingTemplateId === editingTemplateId);

  return (
    <section style={styles.card}>
      <OperationalSectionHeader
        iconPath="/automation-schedules"
        title={ui('Usage templates')}
        description={ui('Save repeatable consumption packs for recurring jobs, events, housekeeping carts, waste rounds, or maintenance kits, then load them into the bulk recorder.')}
        actions={<span style={styles.filterPill}>{formatLocalizedNumber(templates.length, locale)} {ui(templates.length === 1 ? 'template' : 'templates')}</span>}
      />

      <div style={styles.templateGrid}>
        <div data-tenant-form-surface="true" data-tenant-form-extension="true" style={styles.templateBuilderCard}>
          <h3 data-tenant-form-heading="true" style={styles.subsectionTitle}>
            {editingTemplateId ? ui('Edit reusable template') : ui('Create reusable template')}
          </h3>
          <div style={styles.filterGrid}>
            <label style={styles.fieldLabel}>
              {ui('Template name')}
              <input style={styles.input} value={name} onChange={(event) => setName(event.target.value)} placeholder={ui('Banquet setup, room turnover, maintenance kit...')} />
            </label>
            <label style={styles.fieldLabel}>
              {ui('Default reason')}
              <select style={styles.input} value={reason} onChange={(event) => setReason(event.target.value)}>
                {USAGE_REASON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{ui(option.label)}</option>
                ))}
              </select>
            </label>
            <label style={styles.fieldLabel}>
              {ui('Department / team')}
              <input style={styles.input} value={department} onChange={(event) => setDepartment(event.target.value)} placeholder={ui('Optional owner')} />
            </label>
            <label style={styles.fieldLabel}>
              {ui('Event / job')}
              <input style={styles.input} value={eventName} onChange={(event) => setEventName(event.target.value)} placeholder={ui('Optional repeatable context')} />
            </label>
            <label style={styles.fieldLabel}>
              {ui('Description')}
              <input style={styles.input} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={ui('When staff should use this template')} />
            </label>
            <label style={styles.fieldLabel}>
              {ui('Notes')}
              <input style={styles.input} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={ui('Default notes copied into usage')} />
            </label>
            <label style={styles.fieldLabel}>
              {ui('Schedule frequency')}
              <select style={styles.input} value={scheduleFrequency} onChange={(event) => setScheduleFrequency(event.target.value)}>
                <option value="">{ui('No schedule')}</option>
                <option value="daily">{ui('Daily')}</option>
                <option value="weekly">{ui('Weekly')}</option>
                <option value="monthly">{ui('Monthly')}</option>
              </select>
            </label>
            <label style={styles.fieldLabel}>
              {ui('Schedule interval')}
              <input type="number" min="1" max="365" style={styles.input} value={scheduleInterval} onChange={(event) => setScheduleInterval(event.target.value)} disabled={!scheduleFrequency} />
            </label>
            <label style={styles.fieldLabel}>
              {ui('Next run')}
              <input type="datetime-local" style={styles.input} value={nextRunAt} onChange={(event) => setNextRunAt(event.target.value)} disabled={!scheduleFrequency} />
            </label>
            <label style={styles.checkboxLabel}>
              <input type="checkbox" checked={scheduleEnabled} onChange={(event) => setScheduleEnabled(event.target.checked)} disabled={!scheduleFrequency} />
              {ui('Activate schedule')}
            </label>
          </div>

          {lines.map((line, index) => (
            <div key={index} style={styles.bulkLineGrid}>
              <label style={styles.fieldLabel}>
                {ui('Product')}
                <select style={styles.input} value={line.product_id} onChange={(event) => updateLine(index, 'product_id', event.target.value)} disabled={optionsLoading}>
                  <option value="">{ui('Select product')}</option>
                  {productOptions.map((product) => (
                    <option key={product.id} value={product.id}>{product.name}{product.unit ? ` · ${product.unit}` : ''}</option>
                  ))}
                </select>
              </label>
              <label style={styles.fieldLabel}>
                {ui('Storage location')}
                <select style={styles.input} value={line.storage_location_id} onChange={(event) => updateLine(index, 'storage_location_id', event.target.value)} disabled={optionsLoading}>
                  <option value="">{ui('Select location')}</option>
                  {storageLocations.map((location) => (
                    <option key={location.id} value={location.id}>{location.name}</option>
                  ))}
                </select>
              </label>
              <label style={styles.fieldLabel}>
                {ui('Quantity')}
                <input type="number" min="0" step="0.01" style={styles.input} value={line.quantity} onChange={(event) => updateLine(index, 'quantity', event.target.value)} placeholder="0" />
              </label>
              <label style={styles.fieldLabel}>
                {ui('Line reason')}
                <select style={styles.input} value={line.consumption_reason} onChange={(event) => updateLine(index, 'consumption_reason', event.target.value)}>
                  <option value="">{ui('Use default')}</option>
                  {USAGE_REASON_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{ui(option.label)}</option>
                  ))}
                </select>
              </label>
              <button type="button" style={styles.secondaryButton} data-tenant-workflow-action="remove" onClick={() => removeLine(index)} disabled={lines.length === 1}>{ui('Remove')}</button>
            </div>
          ))}

          <div style={styles.bulkFooter}>
            <button type="button" style={styles.secondaryButton} data-tenant-form-action="create" onClick={addLine}>{ui('Add template line')}</button>
            {editingTemplateId ? (
              <button type="button" style={styles.secondaryButton} onClick={resetForm} disabled={saving} data-tenant-form-action="cancel">
                {ui('Cancel edit')}
              </button>
            ) : null}
            <button type="button" style={styles.primaryButton} onClick={handleCreate} disabled={saving || !name.trim() || validLineCount === 0} data-tenant-form-action="save">
              {saving
                ? ui('Saving template...')
                : editingTemplateId
                  ? ui('Update usage template')
                  : ui('Save usage template')}
            </button>
          </div>
          {createError && !editingTemplateId ? <p style={styles.errorText}>{ui('Template save failed: ')}{createError.message}</p> : null}
          {updateError && editingTemplateId ? <p style={styles.errorText}>{ui('Template update failed: ')}{updateError.message}</p> : null}
          {archiveError ? <p style={styles.errorText}>{ui('Template archive failed: ')}{archiveError.message}</p> : null}
          {recordError ? <p style={styles.errorText}>{ui('Template recording failed: ')}{recordError.message}</p> : null}
          {recordResult ? <p style={styles.successText}>{recordResult.message} · {formatLocalizedNumber(toNumber(recordResult.usage_count), locale)} {ui('lines recorded.')}</p> : null}
        </div>

        <div style={styles.templateListCard}>
          <h3 style={styles.subsectionTitle}>{ui('Saved templates')}</h3>
          {loading ? (
            <p style={styles.sectionDescription}>{ui('Loading usage templates...')}</p>
          ) : error ? (
            <p style={styles.errorText}>{ui('Failed to load usage templates: ')}{error.message}</p>
          ) : !templates.length ? (
            <p style={styles.emptyState}>{ui('No templates saved yet.')}</p>
          ) : (
            <div style={styles.templateList}>
              {templates.map((template) => {
                const readiness = templateReadinessById[template.id];
                const canRecord = readiness?.summary?.can_record === true;
                const serialRequiredCount = toNumber(readiness?.summary?.serial_issue_required_count);
                const reservedStockCount = toNumber(readiness?.summary?.reserved_stock_count);
                const stockLotDesyncCount = toNumber(readiness?.summary?.stock_lot_desync_count);
                const insufficientUsableLotStockCount = toNumber(readiness?.summary?.insufficient_usable_lot_stock_count);
                const blockedCount = toNumber(readiness?.summary?.missing_stock_row_count)
                  + toNumber(readiness?.summary?.insufficient_stock_count)
                  + stockLotDesyncCount
                  + insufficientUsableLotStockCount
                  + reservedStockCount + serialRequiredCount;
                const warningCount = toNumber(readiness?.summary?.below_minimum_after_use_count);
                const evidenceAcknowledgementCount = toNumber(readiness?.summary?.evidence_acknowledgement_required_count);
                const itemCount = template.items?.length || 0;
                const plannedQuantity = template.items?.reduce((sum, item) => sum + toNumber(item.quantity), 0) || 0;

                return (
                  <div key={template.id} style={styles.templateCard}>
                    <div>
                      <strong>{template.name}</strong>
                      <p style={styles.templateMeta}>
                        {formatUsageReasonDisplay(template.consumption_reason, ui)} · {template.department || ui('No department')} · {formatLocalizedNumber(itemCount, locale)} {ui(itemCount === 1 ? 'line' : 'lines')}
                      </p>
                      {template.description ? <p style={styles.sectionDescription}>{template.description}</p> : null}
                      <small style={styles.mutedText}>
                        {formatLocalizedNumber(plannedQuantity, locale, { maximumFractionDigits: 2 })} {ui('total planned quantity')}
                      </small>
                      <div style={styles.templateMetrics}>
                        <span style={canRecord ? styles.successPill : styles.dangerPill}>
                          {!readiness ? ui('Readiness not verified') : canRecord ? ui('Stock-ready') : ui('Blocked')}
                        </span>
                        {blockedCount > 0 ? <span style={styles.dangerPill}>{formatLocalizedNumber(blockedCount, locale)} {ui('blocked lines')}</span> : null}
                        {serialRequiredCount > 0 ? <span style={styles.dangerPill}>{ui('Serial-number evidence required; use the serial-aware issue workflow.')}</span> : null}
                        {stockLotDesyncCount > 0 ? <span style={styles.dangerPill}>{formatLocalizedNumber(stockLotDesyncCount, locale)} {ui('Stock / lot mismatch')}</span> : null}
                        {insufficientUsableLotStockCount > 0 ? <span style={styles.dangerPill}>{formatLocalizedNumber(insufficientUsableLotStockCount, locale)} {ui('Not enough usable lot stock')}</span> : null}
                        {reservedStockCount > 0 ? <span style={styles.dangerPill}>{formatLocalizedNumber(reservedStockCount, locale)} {ui('use reserved stock')}</span> : null}
                        {warningCount > 0 ? <span style={styles.warningPill}>{formatLocalizedNumber(warningCount, locale)} {ui('below min after use')}</span> : null}
                        {evidenceAcknowledgementCount > 0 ? <span style={styles.warningPill}>{formatLocalizedNumber(evidenceAcknowledgementCount, locale)} {ui('evidence acknowledgements')}</span> : null}
                      </div>
                      <div style={styles.templateMetrics}>
                        <span style={styles.filterPill}>{formatLocalizedNumber(toNumber(template.use_count), locale)} {ui('runs')}</span>
                        <span style={styles.filterPill}>
                          {ui('Last used:')} {template.last_used_at ? formatLocalizedDateTime(template.last_used_at, locale) : ui('Never')}
                        </span>
                        {template.last_used_by_user_name ? (
                          <span style={styles.filterPill}>{ui('By')} {template.last_used_by_user_name}</span>
                        ) : null}
                      </div>
                    </div>
                    <div style={styles.templateActions}>
                      <button type="button" style={styles.secondaryButton} onClick={() => onUseTemplate(template)}>
                        {ui('Load into recorder')}
                      </button>
                      <button
                        type="button"
                        style={styles.primaryButton}
                        data-tenant-workflow-action="operation" onClick={() => onRecordTemplate(template)}
                        disabled={!canRecordTemplates || recordingTemplateId === template.id || !(template.items?.length) || !canRecord}
                      >
                        {recordingTemplateId === template.id ? ui('Recording...') : evidenceAcknowledgementCount > 0 ? ui('Record with acknowledgement') : ui('Record now')}
                      </button>
                      <button
                        type="button"
                        style={styles.secondaryButton}
                        onClick={() => loadTemplateForEdit(template)}
                        disabled={!canManageTemplates || Boolean(updatingTemplateId) || archivingTemplateId === template.id}
                       data-tenant-record-action="edit">
                        {updatingTemplateId === template.id ? ui('Saving...') : ui('Edit')}
                      </button>
                      <button
                        type="button"
                        style={styles.dangerButton}
                        data-tenant-workflow-action="archive" onClick={() => onArchiveTemplate(template)}
                        disabled={!canManageTemplates || archivingTemplateId === template.id}
                      >
                        {archivingTemplateId === template.id ? ui('Archiving...') : ui('Archive')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
