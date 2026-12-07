import { csvSpreadsheetCell } from '../../lib/spreadsheetCsv';
import { useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import { ApiError } from '../../lib/api';
import { useAppTranslation } from '../../i18n/I18nContext';
import { formatLocalizedNumber } from '../../i18n/formatters';
import {
  buildTemplateCsv,
  commitInventoryImport,
  parseCsv,
  previewInventoryImport
} from './inventoryCsvImport';
import type {
  InventoryImportBatch,
  InventoryImportType
} from './inventoryCsvImport';

type InventoryCsvImportPanelProps = {
  importType: InventoryImportType;
  title: string;
  description: string;
  templateColumns: string[];
  templateExample?: Record<string, string>;
  canImport: boolean;
  disabledReason?: string;
  onCommitted?: (batch: InventoryImportBatch) => Promise<void> | void;
  onInteraction?: () => void;
};

const panel: CSSProperties = { border: '1px solid var(--border-color, #d9dde5)', borderRadius: 12, padding: 16, marginTop: 16 };
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginTop: 12 };
const button: CSSProperties = { padding: '8px 12px', borderRadius: 8, border: '1px solid #aab2c0', cursor: 'pointer', background: 'transparent' };
const primaryButton: CSSProperties = { ...button, fontWeight: 700 };
const disabledButton: CSSProperties = { ...button, opacity: 0.55, cursor: 'not-allowed' };
const errorBox: CSSProperties = { marginTop: 12, padding: 10, border: '1px solid currentColor', borderRadius: 8 };
const feedbackBox: CSSProperties = { marginTop: 12, padding: 10, border: '1px solid currentColor', borderRadius: 8 };
const tableWrapper: CSSProperties = { overflowX: 'auto', marginTop: 12 };
const table: CSSProperties = { width: '100%', borderCollapse: 'collapse', fontSize: 13 };
const cell: CSSProperties = { padding: '7px 8px', borderBottom: '1px solid #d9dde5', textAlign: 'left', verticalAlign: 'top' };

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : error instanceof Error ? error.message : fallback;
}

export function InventoryCsvImportPanel({
  importType,
  title,
  description,
  templateColumns,
  templateExample,
  canImport,
  disabledReason,
  onCommitted,
  onInteraction
}: InventoryCsvImportPanelProps) {
  const { locale, ui } = useAppTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Array<Record<string, string>>>([]);
  const [batch, setBatch] = useState<InventoryImportBatch | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<'info' | 'success' | 'warning'>('info');
  const [busy, setBusy] = useState(false);

  const resetPreview = () => {
    setBatch(null);
    setError(null);
    setMessage(null);
    setMessageTone('info');
  };

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    onInteraction?.();
    resetPreview();
    const selected = event.target.files?.[0] || null;
    setFile(selected);
    setRows([]);
    if (!selected) return;

    if (!selected.name.toLocaleLowerCase().endsWith('.csv')) {
      setError(ui("Choose a CSV file."));
      return;
    }

    try {
      const parsed = parseCsv(await selected.text());
      if (parsed.length > 2000) throw new Error(ui('CSV cannot contain more than 2,000 data rows.'));
      setRows(parsed);
      setMessageTone('info');
      setMessage(`${formatLocalizedNumber(parsed.length, locale)} ${parsed.length === 1 ? ui('row loaded. Validate before committing.') : ui('rows loaded. Validate before committing.')}`);
    } catch (parseError) {
      setError(getErrorMessage(parseError, ui('Failed to read CSV.')));
    }
  };

  const validateCsv = async () => {
    if (!file || rows.length === 0 || !canImport) return;
    onInteraction?.();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const preview = await previewInventoryImport({ importType, sourceFilename: file.name, rows });
      setBatch(preview);
      setMessageTone(preview.status === 'validated' ? 'success' : 'warning');
      setMessage(
        preview.status === 'validated'
          ? `${ui('Validation passed for all')} ${formatLocalizedNumber(preview.row_count, locale)} ${ui('rows. No inventory data has changed yet.')}`
          : `${ui('Validation found')} ${formatLocalizedNumber(preview.invalid_row_count, locale)} ${preview.invalid_row_count === 1 ? ui('invalid row. Fix the CSV and validate again.') : ui('invalid rows. Fix the CSV and validate again.')}`
      );
    } catch (validationError) {
      setError(getErrorMessage(validationError, ui('Import validation failed.')));
    } finally {
      setBusy(false);
    }
  };

  const commitCsv = async () => {
    if (!batch || batch.status !== 'validated' || !canImport) return;
    onInteraction?.();
    if (!window.confirm(`${ui('Commit')} ${formatLocalizedNumber(batch.row_count, locale)} ${ui('validated')} ${title.toLocaleLowerCase()} ${batch.row_count === 1 ? ui('row? This will change tenant data.') : ui('rows? This will change tenant data.')}`)) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const committed = await commitInventoryImport(batch);
      setBatch(committed);
      setMessageTone('success');
      setMessage(ui("Import committed successfully."));
      await onCommitted?.(committed);
    } catch (commitError) {
      setError(getErrorMessage(commitError, ui('Import commit failed. Validate the current CSV again before retrying.')));
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    onInteraction?.();
    const blob = new Blob([buildTemplateCsv(templateColumns, templateExample)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${importType}-import-template.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const downloadValidationErrors = () => {
    if (!batch?.validation_errors?.length) return;
    const columns = ['row_number', 'field', 'code', 'message'];
    const lines = [columns.join(',')];
    const escape = (value: unknown) => csvSpreadsheetCell(value);
    for (const item of batch.validation_errors) {
      lines.push([item.row_number ?? '', item.field ?? '', item.code, item.message].map(escape).join(','));
    }
    const blob = new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${importType}-validation-errors.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const startOver = () => {
    onInteraction?.();
    setFile(null);
    setRows([]);
    setBatch(null);
    setError(null);
    setMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validationErrors = batch?.validation_errors || [];

  return (
    <section style={panel} aria-label={title} data-tenant-form-region="titled">
      <h3 style={{ margin: 0 }} data-tenant-form-region-heading="plain">{title}</h3>
      <p style={{ margin: '6px 0 0' }}>{description}</p>
      <p style={{ margin: '6px 0 0', fontSize: 13 }}>
        {ui("Template columns:")} {templateColumns.join(', ')}{ui(". Maximum 2,000 data rows per import.")}
      </p>
      {!canImport ? <div style={errorBox}>{disabledReason || ui("Your current role cannot perform this import.")}</div> : null}

      <div style={row}>
        <button type="button" style={button} onClick={downloadTemplate} data-tenant-file-action="true">{ui("Download CSV Template")}</button>
        {/* Keep the native CSV chooser and File object; replace only its inconsistent visual chrome. */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFile}
          disabled={!canImport || busy || batch?.status === 'committed'}
          tabIndex={-1}
          aria-hidden="true"
          style={{ display: 'none' }}
        />
        <button
          type="button"
          data-skip-global-action-feedback="true"
          style={!canImport || busy || batch?.status === 'committed' ? disabledButton : button}
          disabled={!canImport || busy || batch?.status === 'committed'}
          onClick={() => fileInputRef.current?.click()}
        >
          {ui('Choose file')}
        </button>
        <span role="status" aria-live="polite" title={file?.name || undefined} style={{ maxWidth: 300, overflowWrap: 'anywhere' }}>
          {file ? file.name : ui('No file selected')}
        </span>
        <button
          type="button"
          style={!canImport || busy || rows.length === 0 ? disabledButton : primaryButton}
          disabled={!canImport || busy || rows.length === 0 || batch?.status === 'committed'}
          onClick={validateCsv}
        >
          {busy ? ui('Working...') : ui("Validate CSV")}
        </button>
        <button
          type="button"
          style={!canImport || busy || batch?.status !== 'validated' ? disabledButton : primaryButton}
          disabled={!canImport || busy || batch?.status !== 'validated'}
          data-tenant-workflow-action="operation" onClick={commitCsv}
        >
          {ui("Commit Validated Import")}
        </button>
        {validationErrors.length ? <button type="button" style={button} onClick={downloadValidationErrors} disabled={busy} data-tenant-file-action="true">{ui("Download Validation Errors")}</button> : null}
        {(file || batch) ? <button type="button" style={button} onClick={startOver} disabled={busy}>{ui("Start Over")}</button> : null}
      </div>

      {message ? (
        <div
          className={messageTone === 'success' ? 'app-success-state' : messageTone === 'warning' ? 'app-warning-state' : 'app-info-state'}
          style={feedbackBox}
          role="status"
        >
          {message}
        </div>
      ) : null}
      {error ? <div style={errorBox}>{error}</div> : null}

      {batch ? (
        <div style={{ marginTop: 12, fontSize: 13 }}>
          <strong>{ui("Status:")}</strong> {ui(batch.status.charAt(0).toUpperCase() + batch.status.slice(1))} · <strong>{ui("Rows:")}</strong> {formatLocalizedNumber(batch.row_count, locale)} · <strong>{ui("Valid:")}</strong> {formatLocalizedNumber(batch.valid_row_count, locale)} · <strong>{ui("Invalid:")}</strong> {formatLocalizedNumber(batch.invalid_row_count, locale)} · <strong>{ui("Batch version:")}</strong> {ui("v")}{batch.version}
        </div>
      ) : null}

      {importType === 'opening_stock' && batch?.status === 'validated' ? (
        <div style={{ ...tableWrapper, maxHeight: 320, overflowY: 'auto' }}>
          <strong>{ui('Reviewed opening stock')}</strong>
          <table style={table}>
            <thead><tr>{['CSV row', 'SKU', 'Product', 'Storage location', 'Quantity', 'Base unit', 'Lot number', 'Batch number', 'Expiry date'].map(label => <th key={label} style={cell}>{ui(label)}</th>)}</tr></thead>
            <tbody>{batch.normalized_rows.map((reviewed, index) => (
              <tr key={String(reviewed.row_number ?? index)}>
                {['row_number', 'product_sku', 'product_name', 'storage_location', 'quantity', 'product_unit', 'lot_number', 'batch_number', 'expiry_date'].map(field => <td key={field} style={cell}>{String(reviewed[field] ?? '-')}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : null}

      {validationErrors.length ? (
        <div style={tableWrapper}>
          <table style={table}>
            <thead>
              <tr><th style={cell}>{ui("CSV row")}</th><th style={cell}>{ui("Field")}</th><th style={cell}>{ui("Problem")}</th></tr>
            </thead>
            <tbody>
              {validationErrors.slice(0, 100).map((item, index) => (
                <tr key={`${item.row_number ?? 'batch'}-${item.code}-${index}`}>
                  <td style={cell}>{item.row_number ?? ui("Entire import")}</td>
                  <td style={cell}>{item.field || '-'}</td>
                  <td style={cell}>{item.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {validationErrors.length > 100 ? <p>{ui("Showing the first 100 validation problems.")}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
