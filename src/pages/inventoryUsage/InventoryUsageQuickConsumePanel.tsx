import { useEffect, useMemo, useState } from 'react';
import { useAppTranslation } from '../../i18n/I18nContext';
import { formatLocalizedDate, formatLocalizedNumber } from '../../i18n/formatters';
import { OperationalSectionHeader } from '../../components/ui/OperationalWorkspace';
import { USAGE_REASON_OPTIONS } from './inventoryUsageConfig';
import { styles } from './inventoryUsageStyles';
import { InventoryUsageCameraScanner } from './InventoryUsageCameraScanner';
import type { InventoryUsageBarcodeRequest, InventoryUsageBarcodePreviewResponse, InventoryUsageBarcodeResponse, InventoryUsageStorageLocationOption } from './inventoryUsageTypes';


type BarcodePolicyErrorDetails = {
  storage_location_id?: string | null;
  storage_location_name?: string | null;
  current_quantity?: number | string | null;
  available_lot_quantity?: number | string | null;
  usable_lot_quantity?: number | string | null;
  operational_quantity?: number | string | null;
  reserved_quantity?: number | string | null;
  resulting_quantity?: number | string | null;
  resulting_usable_lot_quantity?: number | string | null;
  resulting_available_quantity?: number | string | null;
  minimum_quantity?: number | string | null;
  blocking_reasons?: string[];
  acknowledgement_required_reasons?: string[];
  critical_alert_count?: number | string | null;
  critical_alerts?: Array<{
    id?: string;
    type?: string | null;
    message?: string | null;
  }>;
  period_closure?: {
    id?: string;
    period_start?: string | null;
    period_end?: string | null;
    closed_at?: string | null;
  } | null;
};

type RecentBarcodeUsageScan = {
  barcode: string;
  productLabel: string;
  storage_location_id: string;
  locationLabel?: string | null;
  package_count?: number | string | null;
  consumption_reason?: string;
  department?: string | null;
  event_name?: string | null;
  last_recorded_at: string;
};

const RECENT_BARCODE_SCANS_STORAGE_KEY = 'inventoryUsage.recentBarcodeScans';
const QUICK_CONSUME_DEFAULTS_STORAGE_KEY = 'inventoryUsage.quickConsumeDefaults';
const RECENT_BARCODE_SCANS_LIMIT = 8;



const getApiErrorDetails = (error?: Error | null): BarcodePolicyErrorDetails | null => {
  const maybeApiError = error as (Error & { details?: unknown }) | null | undefined;
  const details = maybeApiError?.details;

  if (!details || typeof details !== 'object' || Array.isArray(details)) {
    return null;
  }

  return details as BarcodePolicyErrorDetails;
};

const getApiErrorCode = (error?: Error | null): string | undefined => {
  const maybeApiError = error as (Error & { code?: string }) | null | undefined;
  return maybeApiError?.code;
};

const createClientScanId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (token) => {
    const random = Math.floor(Math.random() * 16);
    const value = token === 'x' ? random : ((random & 0x3) | 0x8);
    return value.toString(16);
  });
};

const formatBarcodeTraceability = (match: InventoryUsageBarcodeResponse['barcode_match'] | undefined, ui: (text: string) => string, locale: Parameters<typeof formatLocalizedDate>[1]): string => {
  if (!match?.matched_label_barcode) return '';
  return [
    match.lot_number ? `${ui('Lot')} ${match.lot_number}` : '',
    match.batch_number ? `${ui('Batch')} ${match.batch_number}` : '',
    match.expiry_date ? `${ui('Expiry')} ${formatLocalizedDate(match.expiry_date, locale)}` : ''
  ].filter(Boolean).join(' · ');
};

const formatPolicyReason = (reason: string, ui: (text: string) => string) => {
  switch (reason) {
    case 'missing_stock_row':
      return ui('No stock row exists at the selected location');
    case 'insufficient_stock':
      return ui('The scan would make stock negative');
    case 'stock_lot_desync':
      return ui('Aggregate stock and available lot balances do not reconcile');
    case 'insufficient_usable_lot_stock':
      return ui('There is not enough non-expired available lot stock');
    case 'reserved_stock':
      return ui('The scan would use stock reserved for active commitments');
    case 'critical_alert':
      return ui('A critical unresolved alert blocks consumption');
    case 'closed_period':
      return ui('The selected usage timestamp is inside a closed period');
    case 'stock_risk':
      return ui('Stock-impact acknowledgement is required');
    case 'missing_evidence':
      return ui('Evidence metadata or missing-evidence acknowledgement is required');
    default:
      return reason.replace(/_/g, ' ');
  }
};

const readRecentBarcodeScans = (): RecentBarcodeUsageScan[] => {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(RECENT_BARCODE_SCANS_STORAGE_KEY);

    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter((item) => item?.barcode) : [];
  } catch {
    return [];
  }
};

const writeRecentBarcodeScans = (scans: RecentBarcodeUsageScan[]) => {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(RECENT_BARCODE_SCANS_STORAGE_KEY, JSON.stringify(scans.slice(0, RECENT_BARCODE_SCANS_LIMIT)));
  } catch {
    // Recent scan history is a convenience cache; recording usage must not depend on browser storage.
  }
};


type QuickConsumeShiftDefaults = {
  enabled?: boolean;
  storage_location_id?: string;
  consumption_reason?: string;
  department?: string;
  event_name?: string;
};

const readQuickConsumeShiftDefaults = (): QuickConsumeShiftDefaults => {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(QUICK_CONSUME_DEFAULTS_STORAGE_KEY);

    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw);

    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const writeQuickConsumeShiftDefaults = (defaults: QuickConsumeShiftDefaults) => {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    if (!defaults.enabled) {
      window.localStorage.removeItem(QUICK_CONSUME_DEFAULTS_STORAGE_KEY);
      return;
    }

    window.localStorage.setItem(QUICK_CONSUME_DEFAULTS_STORAGE_KEY, JSON.stringify(defaults));
  } catch {
    // Shift defaults are a convenience cache; barcode usage recording must not depend on browser storage.
  }
};

type InventoryUsageQuickConsumePanelProps = {
  canRecord: boolean;
  previewing?: boolean;
  previewError?: Error | null;
  previewResult?: InventoryUsageBarcodePreviewResponse | null;
  recording: boolean;
  error?: Error | null;
  result?: InventoryUsageBarcodeResponse | null;
  completionMessage?: string;
  evidenceLinking?: boolean;
  evidenceError?: Error | null;
  evidenceResult?: { id?: string; original_filename?: string } | null;
  storageLocations: InventoryUsageStorageLocationOption[];
  storageLocationsLoading: boolean;
  storageLocationsError?: Error | null;
  onPreviewBarcodeUsage?: (payload: InventoryUsageBarcodeRequest) => void;
  onRecordBarcodeUsage: (payload: InventoryUsageBarcodeRequest) => Promise<InventoryUsageBarcodeResponse>;
};

const defaultDraft: InventoryUsageBarcodeRequest = {
  barcode: '',
  storage_location_id: '',
  package_count: 1,
  serial_numbers: [],
  consumption_reason: 'internal_use',
  department: '',
  event_name: '',
  notes: '',
  evidence_original_filename: '',
  evidence_stored_filename: '',
  evidence_mime_type: '',
  evidence_file_size_bytes: '',
  evidence_storage_path: ''
};


const buildInitialDraft = (): InventoryUsageBarcodeRequest => {
  const defaults = readQuickConsumeShiftDefaults();

  if (!defaults.enabled) {
    return defaultDraft;
  }

  return {
    ...defaultDraft,
    storage_location_id: defaults.storage_location_id || '',
    consumption_reason: defaults.consumption_reason || defaultDraft.consumption_reason,
    department: defaults.department || '',
    event_name: defaults.event_name || ''
  };
};

export function InventoryUsageQuickConsumePanel({
  canRecord,
  previewing = false,
  previewError,
  previewResult,
  recording,
  error,
  result,
  completionMessage = '',
  evidenceLinking = false,
  evidenceError,
  evidenceResult,
  storageLocations,
  storageLocationsLoading,
  storageLocationsError,
  onPreviewBarcodeUsage,
  onRecordBarcodeUsage
}: InventoryUsageQuickConsumePanelProps) {
  const { locale, ui } = useAppTranslation();
  const formatNumber = (value: number | string | null | undefined, maximumFractionDigits = 4) => {
    if (value === null || value === undefined || value === "") return "—";
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return String(value);
    return formatLocalizedNumber(numeric, locale, { maximumFractionDigits });
  };
  const [draft, setDraft] = useState<InventoryUsageBarcodeRequest>(buildInitialDraft);
  const [successMessage, setSuccessMessage] = useState(completionMessage);
  const [completionError, setCompletionError] = useState('');
  const [recentScans, setRecentScans] = useState<RecentBarcodeUsageScan[]>(readRecentBarcodeScans);
  const [riskAcknowledged, setRiskAcknowledged] = useState(false);
  const [missingEvidenceAcknowledged, setMissingEvidenceAcknowledged] = useState(false);
  const [shiftDefaultsEnabled, setShiftDefaultsEnabled] = useState(() => Boolean(readQuickConsumeShiftDefaults().enabled));
  const [clientScanId, setClientScanId] = useState(createClientScanId);
  const isClientScanIdConflict = getApiErrorCode(error) === 'CLIENT_SCAN_ID_CONFLICT';
  const barcodePolicyErrorDetails = getApiErrorDetails(error);

  const packageCount = useMemo(() => {
    const parsed = Number(draft.package_count || 0);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [draft.package_count]);

  const activeLocations = useMemo(() => {
    return storageLocations
      .filter((location) => !location.deleted_at)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [storageLocations]);


  useEffect(() => {
    writeQuickConsumeShiftDefaults({
      enabled: shiftDefaultsEnabled,
      storage_location_id: draft.storage_location_id || '',
      consumption_reason: draft.consumption_reason || 'internal_use',
      department: draft.department || '',
      event_name: draft.event_name || ''
    });
  }, [draft.consumption_reason, draft.department, draft.event_name, draft.storage_location_id, shiftDefaultsEnabled]);

  useEffect(() => {
    if (!result?.barcode_match?.barcode || !result.stock?.storage_location_id) {
      return;
    }

    const location = storageLocations.find((item) => item.id === result.stock?.storage_location_id);
    const productLabel = result.barcode_match.product_name || result.barcode_match.product_id;
    const nextScan: RecentBarcodeUsageScan = {
      barcode: result.barcode_match.barcode,
      productLabel,
      storage_location_id: result.stock.storage_location_id,
      locationLabel: location?.name || null,
      package_count: result.barcode_match.package_count || 1,
      consumption_reason: result.usage?.consumption_reason || draft.consumption_reason || 'internal_use',
      department: result.usage?.department || draft.department || null,
      event_name: result.usage?.event_name || draft.event_name || null,
      last_recorded_at: new Date().toISOString()
    };

    setRecentScans((current) => {
      const deduped = current.filter((item) => !(item.barcode.toLowerCase() === nextScan.barcode.toLowerCase() && item.storage_location_id === nextScan.storage_location_id));
      const updated = [nextScan, ...deduped].slice(0, RECENT_BARCODE_SCANS_LIMIT);
      writeRecentBarcodeScans(updated);
      return updated;
    });
  }, [draft.consumption_reason, draft.department, draft.event_name, result, storageLocations]);

  const requiresEvidencePrompt = ['damage', 'waste'].includes(draft.consumption_reason || '');
  const hasEvidenceMetadata = Boolean(draft.evidence_original_filename?.trim() && draft.evidence_stored_filename?.trim());

  const draftConsumedAt = draft.consumed_at || '';
  const previewConsumedAt = previewResult?.preview?.usage_timestamp
    ? previewResult.preview.usage_timestamp.slice(0, 16)
    : '';
  const consumedAtStillMatchesPreview = draftConsumedAt
    ? previewConsumedAt === draftConsumedAt
    : Boolean(previewResult?.preview?.usage_timestamp);
  const previewReasonStillMatchesDraft = previewResult?.preview?.consumption_reason
    ? previewResult.preview.consumption_reason === (draft.consumption_reason || 'internal_use')
    : true;
  const previewEvidenceStillMatchesDraft = previewResult?.preview?.has_evidence_metadata === undefined
    ? true
    : Boolean(previewResult.preview.has_evidence_metadata) === hasEvidenceMetadata;
  const draftSerialNumbers = (draft.serial_numbers || []).map((value) => value.trim()).filter(Boolean);
  const previewSerialsStillMatchDraft = JSON.stringify(previewResult?.preview?.serial_numbers || []) === JSON.stringify(draftSerialNumbers);

  const previewMatchesDraft = Boolean(
    previewResult?.barcode_match?.barcode
      && previewResult.preview?.storage_location_id
      && previewResult.barcode_match.barcode.toLowerCase() === draft.barcode.trim().toLowerCase()
      && previewResult.preview.storage_location_id === draft.storage_location_id
      && Number(previewResult.preview.package_count || 1) === packageCount
      && consumedAtStillMatchesPreview
      && previewReasonStillMatchesDraft
      && previewEvidenceStillMatchesDraft
      && previewSerialsStillMatchDraft
  );
  const requiresFreshPreview = Boolean(onPreviewBarcodeUsage);
  const hasStalePreview = Boolean(previewResult?.preview && !previewMatchesDraft);

  const requiresMissingEvidenceAcknowledgement = requiresEvidencePrompt && !hasEvidenceMetadata;
  const previewBlockingReasons = previewMatchesDraft ? (previewResult?.preview?.blocking_reasons || []) : [];
  const previewAcknowledgementReasons = previewMatchesDraft ? (previewResult?.preview?.acknowledgement_required_reasons || []) : [];

  const criticalAlertBlocksSubmit = previewBlockingReasons.includes('critical_alert');
  const closedPeriodBlocksSubmit = previewBlockingReasons.includes('closed_period');

  const missingStockRowBlocksSubmit = Boolean(
    previewBlockingReasons.includes('missing_stock_row')
      || (previewMatchesDraft && previewResult?.preview?.has_stock_row === false)
  );

  const insufficientStockBlocksSubmit = previewBlockingReasons.includes('insufficient_stock');
  const stockLotDesyncBlocksSubmit = previewBlockingReasons.includes('stock_lot_desync');
  const insufficientUsableLotStockBlocksSubmit = previewBlockingReasons.includes('insufficient_usable_lot_stock');
  const reservedStockBlocksSubmit = previewBlockingReasons.includes('reserved_stock');
  const policyBlocksSubmit = previewBlockingReasons.length > 0;

  const activePreviewRisk = previewAcknowledgementReasons.includes('stock_risk');
  const previewRequiresEvidenceAcknowledgement = previewAcknowledgementReasons.includes('missing_evidence');

  const canPreview = canRecord
    && draft.barcode.trim().length > 0
    && draft.storage_location_id.trim().length > 0
    && packageCount > 0
    && !previewing
    && !recording;

  const canSubmit = canRecord
    && draft.barcode.trim().length > 0
    && draft.storage_location_id.trim().length > 0
    && packageCount > 0
    && !recording
    && (!requiresFreshPreview || previewMatchesDraft)
    && !policyBlocksSubmit
    && (!activePreviewRisk || riskAcknowledged)
    && (!requiresMissingEvidenceAcknowledgement || missingEvidenceAcknowledged)
    && (!previewRequiresEvidenceAcknowledgement || missingEvidenceAcknowledged);

  const missingPreviewRequirements = [
    draft.barcode.trim().length === 0 ? ui('scan, paste, or enter a barcode') : '',
    draft.storage_location_id.trim().length === 0 ? ui('select a stock location') : '',
    packageCount <= 0 ? ui('enter a scan quantity greater than zero') : ''
  ].filter(Boolean);

  const actionGuidance = (() => {
    if (!canRecord) {
      return ui('Recording permission is required before previewing or consuming stock.');
    }

    if (missingPreviewRequirements.length > 0) {
      return `Required before preview: ${missingPreviewRequirements.join(', ')}.`;
    }

    if (previewing) {
      return ui('Stock-impact preview is running. Wait for it to finish.');
    }

    if (recording) {
      return ui('Quick consume is being recorded. Wait for it to finish.');
    }

    if (requiresFreshPreview && !previewMatchesDraft) {
      return hasStalePreview
        ? ui('The draft changed after the last preview. Preview stock impact again before quick consume.')
        : ui('Preview stock impact first. Quick consume remains disabled until this exact draft passes preview.');
    }

    if (criticalAlertBlocksSubmit) {
      return ui('Quick consume is blocked by an unresolved critical alert.');
    }

    if (closedPeriodBlocksSubmit) {
      return ui('Quick consume is blocked because the selected usage time is inside a closed period.');
    }

    if (missingStockRowBlocksSubmit) {
      return ui('Quick consume is blocked because no stock row exists at the selected location.');
    }

    if (insufficientStockBlocksSubmit) {
      return ui('Quick consume is blocked because the requested quantity exceeds available stock.');
    }

    if (stockLotDesyncBlocksSubmit) {
      return ui('Quick consume is blocked because aggregate stock and available lot balances do not reconcile.');
    }

    if (insufficientUsableLotStockBlocksSubmit) {
      return ui('Quick consume is blocked because there is not enough non-expired available lot stock.');
    }

    if (reservedStockBlocksSubmit) {
      return ui('Quick consume is blocked because the requested quantity would use stock reserved for active commitments.');
    }

    if ((activePreviewRisk && !riskAcknowledged) || (previewRequiresEvidenceAcknowledgement && !missingEvidenceAcknowledged) || (requiresMissingEvidenceAcknowledgement && !missingEvidenceAcknowledged)) {
      return ui('Complete the required acknowledgement before quick consume.');
    }

    if (canSubmit) {
      return ui('Preview is current. Quick consume is ready.');
    }

    return ui('Complete the required fields and preview this draft before quick consume.');
  })();

  const updateDraft = (patch: Partial<InventoryUsageBarcodeRequest>) => {
    setSuccessMessage('');
    setCompletionError('');
    setDraft((current) => ({ ...current, ...patch }));
    setRiskAcknowledged(false);
    setMissingEvidenceAcknowledged(false);
  };

  const updateRiskAcknowledgement = (checked: boolean) => {
    setSuccessMessage('');
    setCompletionError('');
    setRiskAcknowledged(checked);
  };

  const updateMissingEvidenceAcknowledgement = (checked: boolean) => {
    setSuccessMessage('');
    setCompletionError('');
    setMissingEvidenceAcknowledged(checked);
  };

  const buildPayload = (): InventoryUsageBarcodeRequest => ({
    barcode: draft.barcode.trim(),
    storage_location_id: draft.storage_location_id.trim(),
    package_count: packageCount,
    serial_numbers: draftSerialNumbers.length ? draftSerialNumbers : undefined,
    consumption_reason: draft.consumption_reason || undefined,
    department: draft.department?.trim() || undefined,
    event_name: draft.event_name?.trim() || undefined,
    notes: draft.notes?.trim() || undefined,
    consumed_at: draft.consumed_at || undefined,
    client_scan_id: clientScanId,
    stock_risk_acknowledged: activePreviewRisk && riskAcknowledged ? true : undefined,
    missing_evidence_acknowledged: (requiresMissingEvidenceAcknowledgement || previewRequiresEvidenceAcknowledgement) && missingEvidenceAcknowledged ? true : undefined,
    evidence_original_filename: draft.evidence_original_filename?.trim() || undefined,
    evidence_stored_filename: draft.evidence_stored_filename?.trim() || undefined,
    evidence_mime_type: draft.evidence_mime_type?.trim() || undefined,
    evidence_file_size_bytes: draft.evidence_file_size_bytes || undefined,
    evidence_storage_path: draft.evidence_storage_path?.trim() || undefined
  });

  const handlePreview = () => {
    if (!canPreview || !onPreviewBarcodeUsage) {
      return;
    }

    onPreviewBarcodeUsage(buildPayload());
  };

  const handleSubmit = async () => {
    if (!canSubmit) {
      return;
    }

    const payload = buildPayload();
    setSuccessMessage('');
    setCompletionError('');

    try {
      // The parent owns confirmed completion. On success it increments the panel
      // key, which remounts this entire workflow and guarantees that the barcode,
      // camera state, quantity, notes, evidence metadata, preview, and scan id are
      // reset together. This avoids child-state races after a committed mutation.
      await onRecordBarcodeUsage(payload);
    } catch (caughtError) {
      const message = caughtError instanceof Error
        ? caughtError.message
        : ui('Unexpected error while recording quick consume.');
      setCompletionError(`${ui('Quick consume failed: ')}${message}`);
    }
  };

  const handleScannerEnter = () => {
    if (canSubmit) {
      handleSubmit();
      return;
    }

    if (requiresFreshPreview && canPreview) {
      handlePreview();
    }
  };

  const handleReuseRecentScan = (scan: RecentBarcodeUsageScan) => {
    setClientScanId(createClientScanId());
    updateDraft({
      barcode: scan.barcode,
      storage_location_id: scan.storage_location_id,
      package_count: scan.package_count || 1,
      consumption_reason: scan.consumption_reason || draft.consumption_reason || 'internal_use',
      department: scan.department || draft.department || '',
      event_name: scan.event_name || draft.event_name || ''
    });
  };

  const handleClearRecentScans = () => {
    setRecentScans([]);
    writeRecentBarcodeScans([]);
  };

  const handleStartNewScanAfterConflict = () => {
    setClientScanId(createClientScanId());
    setRiskAcknowledged(false);
    setMissingEvidenceAcknowledged(false);
  };

  return (
    <section style={styles.card} data-tenant-form-region="titled">
      <OperationalSectionHeader
        iconPath="/scanner"
        title={ui("Barcode quick consume")}
        description={ui("Scan a product, package, or inventory-label barcode with this device camera, or paste/type its value. Package barcode quantity means packages; product and inventory-label quantity means base units.")}
        actions={
          <span style={canRecord ? styles.successPill : styles.warningPill}>
            {canRecord ? ui('Ready to record') : ui('Record permission required')}
          </span>
        } className="tenant-form-region-shared-heading"
      />

      <div style={styles.filterGrid}>
        <label style={styles.fieldLabel}>
          {ui("Barcode")}<input
            style={styles.input}
            value={draft.barcode}
            onChange={(event) => updateDraft({ barcode: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                handleScannerEnter();
              }
            }}
            placeholder={ui("Paste or enter barcode value")}
            autoComplete="off"
            disabled={recording}
          />
        </label>

        <InventoryUsageCameraScanner
          disabled={!canRecord || recording}
          onDecoded={(barcode) => updateDraft({ barcode })}
        />

        <label style={styles.fieldLabel}>
          {ui("Stock location")}<select
            style={styles.input}
            value={draft.storage_location_id}
            onChange={(event) => updateDraft({ storage_location_id: event.target.value })}
            disabled={recording || storageLocationsLoading || activeLocations.length === 0}
          >
            <option value="">{storageLocationsLoading ? ui('Loading locations...') : ui('Select location')}</option>
            {activeLocations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}{location.temperature_zone ? ` · ${location.temperature_zone}` : ''}
              </option>
            ))}
          </select>
        </label>

        <label style={styles.fieldLabel}>
          {ui("Scan quantity")}<input
            type="number"
            min="0.0001"
            step="0.0001"
            style={styles.input}
            value={draft.package_count ?? 1}
            onChange={(event) => updateDraft({ package_count: event.target.value })}
            disabled={recording}
          />
        </label>

        <label style={styles.fieldLabel}>
          {ui("Serial numbers")}<textarea
            style={{ ...styles.input, minHeight: 82, resize: 'vertical' }}
            value={(draft.serial_numbers || []).join('\n')}
            onChange={(event) => updateDraft({
              serial_numbers: event.target.value.split(/[\n,]+/).map((value) => value.trim()).filter(Boolean)
            })}
            placeholder={ui("One serial per unit; required only for products configured to require serials")}
            disabled={recording}
          />
        </label>

        <label style={styles.fieldLabel}>
          {ui("Reason")}<select
            style={styles.input}
            value={draft.consumption_reason || 'internal_use'}
            onChange={(event) => updateDraft({ consumption_reason: event.target.value })}
            disabled={recording}
          >
            {USAGE_REASON_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </label>

        <label style={styles.fieldLabel}>
          {ui("Department / team")}<input
            style={styles.input}
            value={draft.department || ''}
            onChange={(event) => updateDraft({ department: event.target.value })}
            placeholder={ui("Housekeeping, kitchen, maintenance...")}
            disabled={recording}
          />
        </label>

        <label style={styles.fieldLabel}>
          {ui("Event / job")}<input
            style={styles.input}
            value={draft.event_name || ''}
            onChange={(event) => updateDraft({ event_name: event.target.value })}
            placeholder={ui("Optional event or work order")}
            disabled={recording}
          />
        </label>

        <label style={styles.fieldLabel}>
          {ui("Consumed at")}<input
            type="datetime-local"
            style={styles.input}
            value={draft.consumed_at || ''}
            onChange={(event) => updateDraft({ consumed_at: event.target.value })}
            disabled={recording}
          />
        </label>
      </div>

      <div style={styles.importPanel}>
        <div style={styles.sectionHeader}>
          <div>
            <h3 style={styles.subsectionTitle}>{ui("Shift-floor defaults")}</h3>
            <p style={styles.sectionDescription}>
              {ui("Keep the selected location, reason, department, and event between scans for mobile or scanner-heavy workflows. Barcode, quantity, notes, and evidence fields still reset after each successful consume.")}</p>
          </div>
          <span style={shiftDefaultsEnabled ? styles.successPill : styles.warningPill}>{shiftDefaultsEnabled ? ui('Defaults saved') : ui('One-off scan')}</span>
        </div>
        <div style={styles.bulkFooter}>
          <label style={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={shiftDefaultsEnabled}
              onChange={(event) => setShiftDefaultsEnabled(event.target.checked)}
            />
            {ui("Reuse these shift defaults for the next barcode scans on this device.")}</label>
          <button
            type="button"
            style={styles.secondaryButton}
            onClick={() => {
              setShiftDefaultsEnabled(false);
              writeQuickConsumeShiftDefaults({ enabled: false });
            }}
          >
            {ui("Clear saved defaults")}</button>
        </div>
      </div>

      <div style={styles.importPanel}>
        <div style={styles.sectionHeader}>
          <div>
            <h3 style={styles.subsectionTitle}>{ui("Advanced evidence link")}</h3>
            <p style={styles.sectionDescription}>
              {ui("Optional advanced fields for linking a file that has already been stored elsewhere. This panel does not upload a file.")}{requiresEvidencePrompt ? ` ${ui("Damage and waste scans should include evidence whenever possible.")}` : ""}
            </p>
          </div>
          <span style={requiresEvidencePrompt ? styles.warningPill : styles.successPill}>{requiresEvidencePrompt ? ui("Evidence recommended") : ui("Optional")}</span>
        </div>
        <div style={styles.filterGrid}>
          <label style={styles.fieldLabel}>
            {ui("Original filename")}<input
              style={styles.input}
              value={draft.evidence_original_filename || ''}
              onChange={(event) => updateDraft({ evidence_original_filename: event.target.value })}
              placeholder={"damage-photo.jpg"}
              disabled={recording}
            />
          </label>
          <label style={styles.fieldLabel}>
            {ui("Stored filename")}<input
              style={styles.input}
              value={draft.evidence_stored_filename || ''}
              onChange={(event) => updateDraft({ evidence_stored_filename: event.target.value })}
              placeholder={"tenant/uploads/damage-photo.jpg"}
              disabled={recording}
            />
          </label>
          <label style={styles.fieldLabel}>
            {ui("MIME type")}<input
              style={styles.input}
              value={draft.evidence_mime_type || ''}
              onChange={(event) => updateDraft({ evidence_mime_type: event.target.value })}
              placeholder={"image/jpeg"}
              disabled={recording}
            />
          </label>
          <label style={styles.fieldLabel}>
            {ui("File size bytes")}<input
              type="number"
              min="0"
              step="1"
              style={styles.input}
              value={draft.evidence_file_size_bytes || ''}
              onChange={(event) => updateDraft({ evidence_file_size_bytes: event.target.value })}
              placeholder={ui("Optional")}
              disabled={recording}
            />
          </label>
          <label style={styles.fieldLabel}>
            {ui("Storage path")}<input
              style={styles.input}
              value={draft.evidence_storage_path || ''}
              onChange={(event) => updateDraft({ evidence_storage_path: event.target.value })}
              placeholder={ui("Optional object storage path or URL")}
              disabled={recording}
            />
          </label>
        </div>
      </div>

      <div style={styles.importPanel}>
        <label style={styles.fieldLabel}>
          {ui("Notes")}<textarea
            style={styles.textarea}
            rows={3}
            value={draft.notes || ''}
            onChange={(event) => updateDraft({ notes: event.target.value })}
            placeholder={ui("Optional notes for governance, damage/waste detail, or shift context")}
            disabled={recording}
          />
        </label>

        {requiresMissingEvidenceAcknowledgement ? (
          <label style={styles.checkboxLabel}>
            <input
              type="checkbox"
              checked={missingEvidenceAcknowledged}
              onChange={(event) => updateMissingEvidenceAcknowledgement(event.target.checked)}
              disabled={recording}
            />
            {ui("Record this damage/waste scan without evidence attachment metadata.")}</label>
        ) : hasEvidenceMetadata ? (
          <p style={styles.successText}>{ui("Evidence metadata will be linked to the usage log after recording.")}</p>
        ) : null}

        <div style={styles.bulkFooter}>
          <p style={styles.sectionDescription}>
            {ui("Preview before recording. The preview checks the selected location, available unreserved stock, critical alerts, closed periods, reason, and evidence requirements. A successful record creates the usage log and its linked stock movement.")}</p>
          {requiresFreshPreview && !previewMatchesDraft ? (
            <p style={styles.warningText}>{ui("Preview the current scan before recording so stock, alert, period, reason, and evidence controls are checked against this exact draft.")}</p>
          ) : draftConsumedAt === '' && previewMatchesDraft ? (
            <p style={styles.sectionDescription}>{ui("Preview checked the current server-side usage timestamp because no manual consumed-at value is set.")}</p>
          ) : null}
          <p style={canSubmit ? styles.successText : styles.warningText}>{actionGuidance}</p>
          {successMessage ? (
            <div role="status" aria-live="polite" style={styles.successBanner}>
              {successMessage}
            </div>
          ) : null}
          {onPreviewBarcodeUsage ? (
            <button
              type="button"
              data-skip-global-action-feedback="true"
              style={{
                ...styles.secondaryButton,
                ...(!canPreview ? styles.disabledButton : {})
              }}
              onClick={handlePreview}
              disabled={!canPreview}
              aria-disabled={!canPreview}
              title={!canPreview ? actionGuidance : ui("Preview stock impact for this draft")}
            >
              {previewing ? ui("Previewing...") : ui("Preview stock impact")}
            </button>
          ) : null}
          <button
            type="button"
            data-skip-global-action-feedback="true"
            style={{
              ...styles.primaryButton,
              ...(!canSubmit ? styles.disabledButton : {})
            }}
            data-tenant-workflow-action="operation" onClick={handleSubmit}
            disabled={!canSubmit}
            aria-disabled={!canSubmit}
            title={!canSubmit ? actionGuidance : ui("Record this barcode quick consume")}
          >
            {recording ? ui('Recording...') : ui('Quick consume')}
          </button>
        </div>
        {completionError ? (
          <div role="alert" style={styles.errorText}>
            {completionError}
          </div>
        ) : error ? (
          <div role="alert" style={styles.errorText}>
            {ui("Quick consume failed: ")}{error.message}
          </div>
        ) : null}
      </div>



      {recentScans.length > 0 ? (
        <div style={styles.importPanel}>
          <div style={styles.sectionHeader}>
            <div>
              <h3 style={styles.subsectionTitle}>{ui("Recent barcode scans")}</h3>
              <p style={styles.sectionDescription}>{ui("Reuse common scan/location combinations for fast shift-floor consumption without retyping metadata.")}</p>
            </div>
            <button type="button" style={styles.secondaryButton} onClick={handleClearRecentScans}>{ui("Clear recent")}</button>
          </div>
          <div style={styles.breakdownList}>
            {recentScans.map((scan) => (
              <div key={`${scan.barcode}-${scan.storage_location_id}`} style={styles.breakdownRowStacked}>
                <div>
                  <strong>{scan.productLabel}</strong>
                  <p style={styles.sectionDescription}>
                    {ui("Barcode ")}{scan.barcode} · {scan.locationLabel || scan.storage_location_id}
                    {scan.department ? ` · ${scan.department}` : ''}
                    {scan.event_name ? ` · ${scan.event_name}` : ''}
                  </p>
                </div>
                <button type="button" style={styles.secondaryButton} onClick={() => handleReuseRecentScan(scan)}>
                  {ui("Reuse")}</button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {previewError ? <p style={styles.errorText}>{ui("Barcode preview failed: ")}{previewError.message}</p> : null}
      {previewResult?.preview ? (
        <div style={styles.importPanel}>
          <strong>{previewResult.barcode_match?.product_name || previewResult.barcode_match?.product_id}</strong>
          <p style={styles.sectionDescription}>
            {previewResult.barcode_match?.matched_label_barcode
              ? ui("Inventory label · ")
              : previewResult.barcode_match?.package_name
                ? `${previewResult.barcode_match.package_name} · `
                : ''}
            {formatNumber(previewResult.preview.package_count)} {previewResult.barcode_match?.matched_label_barcode ? ui('label(s)') : ui('package(s)')} = {formatNumber(previewResult.preview.quantity_to_consume)} {previewResult.barcode_match?.product_unit || ui('units')}.
            {formatBarcodeTraceability(previewResult.barcode_match, ui, locale) ? ` ${formatBarcodeTraceability(previewResult.barcode_match, ui, locale)}.` : ''}
            {previewResult.preview.storage_location_name ? ` ${ui("Location:")} ${previewResult.preview.storage_location_name}.` : ""}
            {ui("Current stock ")}{formatNumber(previewResult.preview.current_quantity)} {ui("→ projected ")}{formatNumber(previewResult.preview.resulting_quantity)}.
            {previewResult.preview.usable_lot_quantity !== undefined ? ` ${ui("Usable non-expired lot stock")}: ${formatNumber(previewResult.preview.usable_lot_quantity)}.` : ''}
          </p>
          {missingStockRowBlocksSubmit ? (
            <p style={styles.errorText}>{ui("No stock row exists for this product at ")}{previewResult.preview.storage_location_name || ui('the selected location')}{ui(". Create or receive stock at this location before recording barcode quick consume.")}</p>
          ) : null}
          {insufficientStockBlocksSubmit ? (
            <p style={styles.errorText}>{ui("This scan would make stock negative at the selected location. Receive stock, reduce package count, or choose another location before recording.")}</p>
          ) : null}
          {stockLotDesyncBlocksSubmit ? (
            <p style={styles.errorText}>{ui("Aggregate stock and available lot balances do not reconcile at this location. Reconcile Stock before recording barcode quick consume.")}</p>
          ) : null}
          {insufficientUsableLotStockBlocksSubmit ? (
            <p style={styles.errorText}>{ui("The aggregate quantity includes stock that is not usable for issue, such as expired lots. There is not enough non-expired available lot stock for this scan.")}</p>
          ) : null}
          {hasStalePreview ? (
            <p style={styles.warningText}>{ui("Preview is stale because barcode, location, package count, consumed-at timestamp, reason, or evidence metadata changed. Preview again before recording.")}</p>
          ) : draftConsumedAt === '' && previewMatchesDraft ? (
            <p style={styles.sectionDescription}>{ui("No consumed-at override is set; this preview used the current server-side usage timestamp.")}</p>
          ) : null}
          {previewResult.preview.blocked_by_critical_alert ? (
            <div style={styles.errorText}>
              <p style={{ margin: 0 }}>
                {ui("A critical unresolved alert currently blocks consumption for this product or tenant. Resolve the alert before recording.")}{previewResult.preview.critical_alert_count ? ` ${formatNumber(previewResult.preview.critical_alert_count, 0)} ${ui("blocking alert(s) found.")}` : ""}
              </p>
              {(previewResult.preview.critical_alerts || []).length > 0 ? (
                <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem' }}>
                  {(previewResult.preview.critical_alerts || []).slice(0, 3).map((alert) => (
                    <li key={alert.id || `${alert.type}-${alert.message}`}>
                      <strong>{alert.type || ui('Critical alert')}</strong>{alert.message ? ` — ${alert.message}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
          {previewResult.preview.blocked_by_closed_period ? (
            <p style={styles.errorText}>{ui("The selected usage timestamp is inside a closed usage period. Reopen the period or choose a different timestamp before recording.")}</p>
          ) : null}
          {previewResult.preview.blocked_by_reserved_stock ? (
            <p style={styles.errorText}>
              {ui("This scan is blocked because it would use stock reserved for active commitments. Release or reallocate the reservation, or consume a smaller quantity.")}</p>
          ) : null}
          {previewResult.preview.will_deplete && !previewResult.preview.blocked_by_insufficient_stock && !previewResult.preview.blocked_by_reserved_stock ? (
            <p style={styles.warningText}>{ui("This scan will deplete the selected location.")}</p>
          ) : previewResult.preview.will_go_below_minimum ? (
            <p style={styles.warningText}>{ui("This scan will leave stock below the configured minimum.")}</p>
          ) : previewResult.preview.has_sufficient_unreserved_stock && !previewResult.preview.blocked_by_critical_alert && !previewResult.preview.blocked_by_closed_period ? (
            <p style={styles.successText}>{ui("Stock is available for this quick-consume scan.")}</p>
          ) : null}
          {previewResult.preview.requires_evidence_or_acknowledgement ? (
            <p style={styles.warningText}>{ui("Backend policy requires evidence metadata or a missing-evidence acknowledgement for this reason before recording.")}</p>
          ) : null}
          {(previewResult.preview.blocking_reasons || []).length > 0 ? (
            <div style={styles.errorText}>
              <p style={{ margin: 0 }}>{ui("Backend policy hard-blocks this scan for:")}</p>
              <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem' }}>
                {(previewResult.preview.blocking_reasons || []).map((reason) => (
                  <li key={reason}>{formatPolicyReason(reason, ui)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {(previewResult.preview.acknowledgement_required_reasons || []).length > 0 ? (
            <div style={styles.warningText}>
              <p style={{ margin: 0 }}>{ui("Backend policy requires acknowledgement for:")}</p>
              <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem' }}>
                {(previewResult.preview.acknowledgement_required_reasons || []).map((reason) => (
                  <li key={reason}>{formatPolicyReason(reason, ui)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {previewResult.preview.can_record_without_acknowledgement ? (
            <p style={styles.successText}>{ui("Backend preview confirms this scan can be recorded without additional acknowledgements.")}</p>
          ) : previewResult.preview.recordable_after_acknowledgement ? (
            <p style={styles.warningText}>{ui("Backend preview confirms this scan can be recorded after the required acknowledgement(s) are completed.")}</p>
          ) : null}
          {activePreviewRisk ? (
            <label style={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={riskAcknowledged}
                onChange={(event) => updateRiskAcknowledgement(event.target.checked)}
              />
              {ui("I reviewed this stock-impact warning and still want to record the quick consume.")}</label>
          ) : null}
        </div>
      ) : null}
      {storageLocationsError ? <p style={styles.errorText}>{ui("Could not load storage locations: ")}{storageLocationsError.message}</p> : null}
      {!storageLocationsLoading && activeLocations.length === 0 ? (
        <p style={styles.warningText}>{ui("Create an active storage location before using barcode quick consume.")}</p>
      ) : null}
      {barcodePolicyErrorDetails ? (
        <div style={styles.importPanel}>
          <h3 style={styles.subsectionTitle}>{ui("Backend policy response")}</h3>
          <p style={styles.sectionDescription}>
            {ui("The server returned safe policy details for this failed quick-consume attempt")}{barcodePolicyErrorDetails.storage_location_name ? ` ${ui("at")} ${barcodePolicyErrorDetails.storage_location_name}` : ""}.
            {barcodePolicyErrorDetails.current_quantity !== undefined || barcodePolicyErrorDetails.resulting_quantity !== undefined ? `${ui(" Stock ")}${formatNumber(barcodePolicyErrorDetails.current_quantity)} → ${formatNumber(barcodePolicyErrorDetails.resulting_quantity)}.` : ''}
          </p>
          {(barcodePolicyErrorDetails.blocking_reasons || []).length > 0 ? (
            <div style={styles.errorText}>
              <p style={{ margin: 0 }}>{ui("Blocked by:")}</p>
              <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem' }}>
                {(barcodePolicyErrorDetails.blocking_reasons || []).map((reason) => (
                  <li key={reason}>{formatPolicyReason(reason, ui)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {(barcodePolicyErrorDetails.acknowledgement_required_reasons || []).length > 0 ? (
            <div style={styles.warningText}>
              <p style={{ margin: 0 }}>{ui("Acknowledgement required:")}</p>
              <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem' }}>
                {(barcodePolicyErrorDetails.acknowledgement_required_reasons || []).map((reason) => (
                  <li key={reason}>{formatPolicyReason(reason, ui)}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {(barcodePolicyErrorDetails.critical_alerts || []).length > 0 ? (
            <div style={styles.errorText}>
              <p style={{ margin: 0 }}>{ui("Critical alert details:")}</p>
              <ul style={{ margin: '0.5rem 0 0', paddingLeft: '1.2rem' }}>
                {(barcodePolicyErrorDetails.critical_alerts || []).slice(0, 3).map((alert) => (
                  <li key={alert.id || `${alert.type}-${alert.message}`}>
                    <strong>{alert.type || ui('Critical alert')}</strong>{alert.message ? ` — ${alert.message}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {isClientScanIdConflict ? (
        <div style={styles.importPanel}>
          <p style={styles.warningText}>
            {ui("This device scan id already belongs to a different recorded barcode usage. Start a new scan id before retrying this draft.")}</p>
          <button type="button" style={styles.secondaryButton} onClick={handleStartNewScanAfterConflict}>
            {ui("Start new scan id")}</button>
        </div>
      ) : null}
      {evidenceError ? <p style={styles.errorText}>{ui("Usage was recorded, but evidence linking failed: ")}{evidenceError.message}</p> : null}
      {evidenceLinking ? <p style={styles.sectionDescription}>{ui("Linking evidence attachment...")}</p> : null}
      {evidenceResult?.id ? <p style={styles.successText}>{ui("Evidence linked: ")}{evidenceResult.original_filename || evidenceResult.id}</p> : null}
    </section>
  );
}
