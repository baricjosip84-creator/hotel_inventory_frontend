import { ShipmentReference } from '../components/ui/ShipmentPresentation';
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, FormEvent } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, ApiError } from '../lib/api';
import { TENANT_PERMISSIONS, hasPermission } from '../lib/permissions';
import { TenantNavIcon } from '../components/ui/TenantNavIcon';
import { OperationalSectionHeader, OperationalWorkspaceHero /* OperationalWorkspaceMetaPill */ } from '../components/ui/OperationalWorkspace';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedDate, formatLocalizedNumber } from '../i18n/formatters';

/**
 * SUCCESS FEEDBACK (beep + vibration)
 *
 * WHY THIS EXISTS
 * ----------------------------------------------------------------------------
 * Gives immediate operator feedback after a successful scan:
 * - short vibration on supported mobile devices
 * - short beep using Web Audio API
 */
const playSuccessFeedback = () => {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(120);
    }

    const audioWindow = window as Window & {
      webkitAudioContext?: typeof AudioContext;
    };
    const AudioContextClass = window.AudioContext || audioWindow.webkitAudioContext;

    const audioCtx = new AudioContextClass();
    const oscillator = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, audioCtx.currentTime);
    gainNode.gain.setValueAtTime(0.2, audioCtx.currentTime);

    oscillator.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    oscillator.start();
    oscillator.stop(audioCtx.currentTime + 0.15);

    /**
     * Close audio context shortly after beep to avoid piling up contexts
     * over many scans.
     */
    window.setTimeout(() => {
      void audioCtx.close().catch(() => {
        // Ignore close errors.
      });
    }, 250);
  } catch {
    // Ignore feedback errors.
  }
};

/**
 * PRODUCTION SCANNER
 *
 * SUPPORTED MODES
 * ---------------
 * 1. Shipment mode
 *    - scan shipment QR
 *    - resolve shipment
 *    - open shipments page with shipment preselected
 *
 * 2. Product mode
 *    - requires shipmentId
 *    - accepts locationId when launched from shipments page
 *    - scan product barcode
 *    - resolve matching shipment item inside the selected shipment
 *    - return to shipments page with shipment + matched item selected
 *
 * THIS VERSION ADDS
 * -----------------
 * - stronger 1D barcode support
 * - larger/wider barcode scan region
 * - manual code entry fallback
 * - image upload decode fallback
 * - success beep + vibration feedback
 *
 * COMPATIBILITY
 * -------------
 * This version avoids newer html5-qrcode options that may not exist in your
 * installed package version.
 */

type ShipmentLookupResponse = {
  id: string;
  status: string;
};

type ScannerShipmentContext = {
  id: string;
  status: string;
  version: number;
  po_number?: string | null;
  qr_code?: string | null;
};

type ScannerShipmentOptions = {
  storage_locations?: Array<{ id: string; name: string }>;
};

type ProductBarcodeLookupResponse = {
  shipment_item_id: string;
  shipment_id: string;
  product_id: string;
  quantity: number | string;
  received_quantity: number | string;
  remaining_quantity: number | string;
  storage_location_id?: string | null;
  discrepancy?: number | string;
  discrepancy_reason?: string | null;
  product_name?: string;
  barcode: string;
  product?: {
    id: string;
    name: string;
    barcode?: string | null;
    requires_lot_tracking?: boolean;
    requires_expiry_date?: boolean;
  };
  serial_tracking?: {
    enabled: boolean;
    require_on_receipt: boolean;
  };
  match_source?: 'label' | 'package' | 'product';
  package?: {
    id: string;
    package_name: string;
    barcode: string;
    units_per_package: number | string;
    is_default: boolean;
  } | null;
  label?: {
    id: string;
    barcode_value: string;
    lot_number?: string | null;
    batch_number?: string | null;
    expiry_date?: string | null;
  } | null;
  calculated?: {
    remaining_quantity: number | string;
    remaining_packages_estimate: number | string;
    can_receive_one_full_package: boolean;
  };
};

type TaskBarcodeVerifyResponse = {
  verified: boolean;
  task_id: string;
  task_code?: string | null;
  task_type?: string | null;
  source_type?: string | null;
  source_id?: string | null;
  source_route?: string | null;
  product_id: string;
  product_name?: string | null;
  product_unit?: string | null;
  package_id?: string | null;
  package_name?: string | null;
  units_per_package?: number | null;
  match_source?: string | null;
  barcode_label_id?: string | null;
};

type ScannerMode = 'shipment' | 'product' | 'task';

const MAX_SCANNED_CODE_LENGTH = 512;
const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;

function scannerResolutionError(error: unknown, mode: ScannerMode): string {
  if (error instanceof ApiError) {
    if (error.code === 'SHIPMENT_NOT_FOUND') {
      return 'No shipment matches this QR code.';
    }

    if (error.code === 'SHIPMENT_PRODUCT_NOT_FOUND') {
      return 'This barcode does not match an active item in the selected shipment.';
    }

    if (error.code === 'SHIPMENT_RECEIVING_CLOSED') {
      return 'This shipment is already finalized. Barcode receiving is closed.';
    }

    if (error.code === 'SCANNER_BARCODE_AMBIGUOUS') {
      return 'This barcode is assigned to more than one active product. Correct the duplicate barcode assignments before scanning.';
    }

    if (error.code === 'SCANNER_SHIPMENT_ITEM_AMBIGUOUS') {
      return 'This barcode matches more than one active line for the same product in this shipment. Select the shipment item manually.';
    }

    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (mode === 'task') return 'The barcode could not be verified against the selected execution task.';
  return mode === 'product'
    ? 'The barcode could not be resolved in the selected shipment.'
    : 'The shipment QR code could not be resolved.';
}

function cameraStartError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  const message = error instanceof Error ? error.message.toLowerCase() : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || message.includes('permission')) {
    return 'Camera permission was denied. Allow camera access in the browser, or use manual entry or image upload.';
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No usable camera was found on this device. Use manual entry or image upload.';
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'The camera is busy or unavailable. Close other camera applications and try again.';
  }

  if (name === 'OverconstrainedError') {
    return 'The requested rear camera is unavailable. The scanner could not open another suitable camera.';
  }

  return 'The camera could not be started. Check browser permission, HTTPS, and whether another application is using the camera.';
}

function shouldRetryWithSoftCameraConstraint(error: unknown): boolean {
  const name = error instanceof DOMException ? error.name : '';

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    name === 'NotReadableError' ||
    name === 'TrackStartError'
  ) {
    return false;
  }

  // Exact rear-camera selection varies by browser/device. For every other
  // start failure, try once more with the softer environment preference.
  return true;
}

function modeLabel(mode: ScannerMode): string {
  if (mode === 'product') return 'Receiving Barcode Scanner';
  if (mode === 'task') return 'Execution Task Scanner';
  return 'Shipment QR Scanner';
}

function modeDescription(mode: ScannerMode): string {
  if (mode === 'product') return 'Scan a product, package, or inventory label barcode for the currently selected shipment.';
  if (mode === 'task') return 'Scan a product, package, or inventory label to verify that it belongs to the selected execution task.';
  return 'Scan a shipment QR code to open that shipment directly.';
}

function canOpenExecutionTaskSource(verification: TaskBarcodeVerifyResponse): boolean {
  const requiredPermission = {
    reservation: TENANT_PERMISSIONS.INVENTORY_RESERVATIONS_READ,
    requisition: TENANT_PERMISSIONS.INVENTORY_REQUISITIONS_READ,
    purchase_order: TENANT_PERMISSIONS.PURCHASE_ORDERS_READ,
    shipment: TENANT_PERMISSIONS.SHIPMENTS_READ,
    transfer: TENANT_PERMISSIONS.STOCK_TRANSFERS_READ,
    cycle_count: TENANT_PERMISSIONS.CYCLE_COUNTS_READ,
    replenishment: TENANT_PERMISSIONS.PAR_LEVELS_READ,
    execution_request: TENANT_PERMISSIONS.EXECUTION_REQUESTS_VIEW
  }[String(verification.source_type || '')];

  return requiredPermission
    ? hasPermission(requiredPermission)
    : hasPermission(TENANT_PERMISSIONS.EXECUTION_TASKS_READ);
}

function executionTaskSourceUrl(verification: TaskBarcodeVerifyResponse): string | null {
  if (!canOpenExecutionTaskSource(verification)) return null;

  const route = verification.source_route || '/execution-tasks';
  const sourceId = verification.source_id;
  const params = new URLSearchParams();

  if (verification.source_type === 'cycle_count') params.set('tab', 'cycle-counts');
  else if (verification.source_type === 'replenishment') params.set('tab', 'par-levels');

  if (sourceId) {
    if (verification.source_type === 'shipment') params.set('shipmentId', sourceId);
    else if (verification.source_type === 'purchase_order') params.set('purchaseOrderId', sourceId);
    else if (verification.source_type === 'reservation') params.set('reservationId', sourceId);
    else if (verification.source_type === 'requisition') params.set('requisitionId', sourceId);
    else if (verification.source_type === 'transfer') params.set('transfer_id', sourceId);
    else if (verification.source_type === 'execution_request') params.set('request_id', sourceId);
  }

  return params.size ? `${route}?${params.toString()}` : route;
}

function getFormatsToSupport(mode: ScannerMode): Html5QrcodeSupportedFormats[] {
  if (mode === 'product' || mode === 'task') {
    return [
      Html5QrcodeSupportedFormats.CODE_128,
      Html5QrcodeSupportedFormats.CODE_39,
      Html5QrcodeSupportedFormats.CODE_93,
      Html5QrcodeSupportedFormats.EAN_13,
      Html5QrcodeSupportedFormats.EAN_8,
      Html5QrcodeSupportedFormats.UPC_A,
      Html5QrcodeSupportedFormats.UPC_E,
      Html5QrcodeSupportedFormats.ITF,
      Html5QrcodeSupportedFormats.CODABAR,
      Html5QrcodeSupportedFormats.QR_CODE
    ];
  }

  return [Html5QrcodeSupportedFormats.QR_CODE];
}

export default function ScannerPage() {
  const { locale, ui } = useAppTranslation();
  /*
    REVIEWED SCANNER WORKSPACE
    --------------------------
    The page supports shipment QR lookup and shipment-context barcode receiving.
    It keeps live-camera, manual-entry, image-decode, and navigation contracts,
    while adding production guardrails for permissions, required receiving context,
    duplicate decode suppression, secure-camera readiness, upload size/type checks,
    handheld scanner Enter submission, and success feedback only after a code resolves.
  */
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanInFlightRef = useRef(false);
  const cameraDecodeLockRef = useRef(false);

  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  const requestedMode = searchParams.get('mode');
  const mode = (requestedMode === 'product' || requestedMode === 'task' ? requestedMode : 'shipment') as ScannerMode;
  const shipmentId = searchParams.get('shipmentId') || '';
  const locationId = searchParams.get('locationId') || '';
  const executionTaskId = searchParams.get('executionTaskId') || '';
  const canReceiveShipments = hasPermission(TENANT_PERMISSIONS.SHIPMENTS_RECEIVE);
  const canVerifyExecutionTasks = hasPermission(TENANT_PERMISSIONS.EXECUTION_TASKS_UPDATE) && hasPermission(TENANT_PERMISSIONS.PRODUCTS_READ);
  const isShipmentVerificationMode = mode === 'shipment' && Boolean(shipmentId);
  const shipmentContextQuery = useQuery({
    queryKey: ['scanner-shipment-context', shipmentId],
    enabled: Boolean(shipmentId),
    queryFn: async () => {
      const payload = await apiRequest<{ shipment: ScannerShipmentContext }>(`/shipments/${encodeURIComponent(shipmentId)}`);
      return payload.shipment;
    }
  });
  const shipmentOptionsQuery = useQuery({
    queryKey: ['scanner-shipment-options'],
    enabled: mode === 'product' && Boolean(shipmentId) && Boolean(locationId) && canReceiveShipments,
    queryFn: () => apiRequest<ScannerShipmentOptions>('/shipments/options')
  });
  const verifiedLocation = shipmentOptionsQuery.data?.storage_locations?.find((location) => location.id === locationId) || null;
  const productContextLoading = mode === 'product'
    && canReceiveShipments
    && Boolean(shipmentId)
    && Boolean(locationId)
    && (shipmentContextQuery.isLoading || shipmentOptionsQuery.isLoading);
  const shipmentVerificationLoading = isShipmentVerificationMode && shipmentContextQuery.isLoading;
  const productModeUnavailableReason = mode !== 'product'
    ? null
    : !canReceiveShipments
      ? ui('Shipment receive permission is required for the receiving barcode scanner.')
      : !shipmentId
        ? ui('Select a shipment before opening the receiving barcode scanner.')
        : !locationId
          ? ui('Select a default storage location before opening the receiving barcode scanner.')
          : shipmentContextQuery.isError
            ? ui('The selected shipment could not be verified. Return to Shipments and choose it again.')
            : shipmentOptionsQuery.isError
              ? ui('The selected storage location could not be verified. Return to Shipments and choose it again.')
              : shipmentContextQuery.data?.status === 'received'
                ? ui('This shipment is already finalized. Barcode receiving is closed.')
                : shipmentOptionsQuery.isSuccess && !verifiedLocation
                  ? ui('The selected storage location is no longer available. Return to Shipments and choose another location.')
                  : null;
  const taskModeUnavailableReason = mode !== 'task'
    ? null
    : !canVerifyExecutionTasks
      ? ui('Execution-task update and Product read permissions are required for task barcode verification.')
      : !executionTaskId
        ? ui('Open the scanner from a Mobile Execution task so the task can be verified.')
        : null;
  const taskModeReady = mode !== 'task' || (canVerifyExecutionTasks && Boolean(executionTaskId));

  const shipmentVerificationUnavailableReason = !isShipmentVerificationMode
    ? null
    : shipmentContextQuery.isError
      ? ui('The shipment selected for verification could not be loaded. Return to the source task and try again.')
      : null;
  const productContextReady = mode !== 'product' || (
    canReceiveShipments
    && Boolean(shipmentId)
    && Boolean(locationId)
    && shipmentContextQuery.isSuccess
    && shipmentOptionsQuery.isSuccess
    && shipmentContextQuery.data?.status !== 'received'
    && Boolean(verifiedLocation)
  );
  const shipmentVerificationReady = !isShipmentVerificationMode || shipmentContextQuery.isSuccess;
  const secureCameraContext = typeof window === 'undefined' ? true : window.isSecureContext;
  const cameraApiAvailable = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  const liveCameraUnavailableReason = !secureCameraContext
    ? ui('Live camera scanning requires HTTPS. Manual entry and image upload remain available.')
    : !cameraApiAvailable
      ? ui('This browser does not provide camera access. Manual entry and image upload remain available.')
      : null;

  const [isRunning, setIsRunning] = useState(false);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [resolvedShipmentId, setResolvedShipmentId] = useState<string | null>(null);
  const [resolvedShipmentItemId, setResolvedShipmentItemId] = useState<string | null>(null);
  const [resolvedProductName, setResolvedProductName] = useState<string | null>(null);
  const [resolvedPackageName, setResolvedPackageName] = useState<string | null>(null);
  const [resolvedUnitsPerPackage, setResolvedUnitsPerPackage] = useState<string | null>(null);
  const [resolvedLabel, setResolvedLabel] = useState<ProductBarcodeLookupResponse['label']>(null);
  const [isResolving, setIsResolving] = useState(false);
  const [isReceivingScan, setIsReceivingScan] = useState(false);
  const [sessionScanCount, setSessionScanCount] = useState(0);
  const [sessionPackageCount, setSessionPackageCount] = useState(0);
  const [sessionUnitCount, setSessionUnitCount] = useState(0);
  const [lastReceivedMessage, setLastReceivedMessage] = useState<string | null>(null);
  const [taskVerification, setTaskVerification] = useState<TaskBarcodeVerifyResponse | null>(null);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const scannerInputDisabled = isResolving || isReceivingScan || isDecodingImage || !productContextReady || !shipmentVerificationReady || !taskModeReady;
  const liveScannerDisabled = isRunning || isStartingCamera || scannerInputDisabled || Boolean(liveCameraUnavailableReason);
  const manualSubmitDisabled = scannerInputDisabled || !manualCode.trim();

  const stopScanner = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // Ignore stop errors if the scanner is already stopped.
      }

      try {
        await scannerRef.current.clear();
      } catch {
        // Ignore clear errors during cleanup.
      }

      scannerRef.current = null;
    }

    setIsRunning(false);
  };

  const resolveShipmentCode = async (decodedText: string) => {
    const shipment = await apiRequest<ShipmentLookupResponse>(
      `/shipments/qr/${encodeURIComponent(decodedText)}`
    );

    if (isShipmentVerificationMode && shipment.id !== shipmentId) {
      throw new Error('This QR code belongs to a different shipment than the one selected for verification.');
    }

    setResolvedShipmentId(shipment.id);
    playSuccessFeedback();
    navigate(`/shipments?shipmentId=${encodeURIComponent(shipment.id)}`);
  };

  const resolveProductBarcode = async (decodedText: string) => {
    if (!shipmentId) {
      throw new Error('No shipment selected for barcode receiving.');
    }

    const match = await apiRequest<ProductBarcodeLookupResponse>(
      `/shipments/${encodeURIComponent(shipmentId)}/barcode/${encodeURIComponent(decodedText)}`
    );

    setResolvedShipmentId(match.shipment_id);
    setResolvedShipmentItemId(match.shipment_item_id);
    setResolvedProductName(match.product?.name || match.product_name || null);
    setResolvedPackageName(match.package?.package_name || null);
    setResolvedUnitsPerPackage(
      match.package?.units_per_package !== undefined
        ? String(match.package.units_per_package)
        : null
    );
    setResolvedLabel(match.label || null);

    const params = new URLSearchParams();
    params.set('shipmentId', match.shipment_id);
    params.set('itemId', match.shipment_item_id);
    params.set('scannedBarcode', decodedText);

    if (match.match_source) params.set('matchSource', match.match_source);
    if (match.label?.id) {
      params.set('barcodeLabelId', match.label.id);
      params.set('labelBarcode', match.label.barcode_value);
      if (match.label.lot_number) params.set('labelLot', match.label.lot_number);
      if (match.label.batch_number) params.set('labelBatch', match.label.batch_number);
      if (match.label.expiry_date) params.set('labelExpiry', match.label.expiry_date);
    }
    if (match.package?.id) {
      params.set('packageId', match.package.id);
      params.set('packageName', match.package.package_name);
      params.set('packageBarcode', match.package.barcode);
      params.set('unitsPerPackage', String(match.package.units_per_package));
    }
    if (match.calculated) {
      params.set('remainingPackagesEstimate', String(match.calculated.remaining_packages_estimate));
      params.set('canReceiveOneFullPackage', String(match.calculated.can_receive_one_full_package));
    }
    if (match.product?.requires_lot_tracking) params.set('requiresLotTracking', 'true');
    if (match.product?.requires_expiry_date) params.set('requiresExpiryDate', 'true');
    if (match.serial_tracking?.require_on_receipt) params.set('requiresSerialOnReceipt', 'true');
    params.set('locationId', locationId);

    const effectiveLotNumber = match.label?.lot_number || '';
    const effectiveBatchNumber = match.label?.batch_number || '';
    const effectiveExpiryDate = match.label?.expiry_date ? String(match.label.expiry_date).slice(0, 10) : '';
    const needsDetailedReceiving = Boolean(
      match.serial_tracking?.require_on_receipt ||
      (match.product?.requires_lot_tracking && !effectiveLotNumber && !effectiveBatchNumber) ||
      (match.product?.requires_expiry_date && !effectiveExpiryDate)
    );

    if (needsDetailedReceiving) {
      playSuccessFeedback();
      navigate(`/shipments?${params.toString()}`);
      return;
    }

    const currentVersion = Number(shipmentContextQuery.data?.version);
    if (!Number.isFinite(currentVersion) || currentVersion < 0) {
      throw new Error('The selected shipment version could not be verified. Refresh the scanner from Shipments and try again.');
    }

    const remaining = Number(match.remaining_quantity ?? match.calculated?.remaining_quantity ?? 0);
    if (!Number.isFinite(remaining) || remaining <= 0) {
      throw new Error(ui('Scanned item is already fully received.'));
    }

    const packageUnits = match.package?.id ? Number(match.package.units_per_package) : null;
    const receiveByPackage = Boolean(match.package?.id && packageUnits && Number.isFinite(packageUnits) && packageUnits > 0);
    const quantityToReceive = receiveByPackage ? Number(packageUnits) : remaining >= 1 ? 1 : remaining;

    if (receiveByPackage && quantityToReceive > remaining) {
      throw new Error(
        ui('{package} contains {packageUnits} base units, but only {remaining} remain on this shipment line.')
          .replace('{package}', match.package?.package_name || ui('Scanned package'))
          .replace('{packageUnits}', formatLocalizedNumber(quantityToReceive, locale, { maximumFractionDigits: 2 }))
          .replace('{remaining}', formatLocalizedNumber(remaining, locale, { maximumFractionDigits: 2 }))
      );
    }

    setIsReceivingScan(true);
    try {
      await apiRequest(`/shipments/${encodeURIComponent(match.shipment_id)}/receive`, {
        method: 'POST',
        headers: { 'If-Match-Version': String(currentVersion) },
        body: JSON.stringify({
          items: [
            receiveByPackage && match.package?.id
              ? {
                  product_id: match.product_id,
                  package_id: match.package.id,
                  package_count_received: 1,
                  storage_location_id: locationId,
                  lot_number: effectiveLotNumber || null,
                  batch_number: effectiveBatchNumber || null,
                  expiry_date: effectiveExpiryDate || null
                }
              : {
                  product_id: match.product_id,
                  quantity_received: quantityToReceive,
                  storage_location_id: locationId,
                  lot_number: effectiveLotNumber || null,
                  batch_number: effectiveBatchNumber || null,
                  expiry_date: effectiveExpiryDate || null
                }
          ]
        }),
        skipMutationFeedback: true
      });

      setSessionScanCount((count) => count + 1);
      if (receiveByPackage) setSessionPackageCount((count) => count + 1);
      setSessionUnitCount((count) => count + quantityToReceive);
      setManualCode('');
      setLastReceivedMessage(
        receiveByPackage
          ? ui('Package received: 1 package ({quantity} base units). Ready for the next scan.')
              .replace('{quantity}', formatLocalizedNumber(quantityToReceive, locale, { maximumFractionDigits: 2 }))
          : ui('Received {quantity} unit(s). Ready for the next scan.')
              .replace('{quantity}', formatLocalizedNumber(quantityToReceive, locale, { maximumFractionDigits: 2 }))
      );
      playSuccessFeedback();

      await shipmentContextQuery.refetch();
      await queryClient.invalidateQueries({ queryKey: ['shipments'] });
      await queryClient.invalidateQueries({ queryKey: ['shipment-items', match.shipment_id] });
      await queryClient.invalidateQueries({ queryKey: ['stock'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      await queryClient.invalidateQueries({ queryKey: ['alerts'] });
    } finally {
      setIsReceivingScan(false);
    }
  };

  const resolveExecutionTaskBarcode = async (decodedText: string) => {
    if (!executionTaskId) throw new Error(ui('No execution task was selected for barcode verification.'));
    const verified = await apiRequest<TaskBarcodeVerifyResponse>(
      `/execution-tasks/${encodeURIComponent(executionTaskId)}/mobile-scan-verify`,
      { method: 'POST', body: JSON.stringify({ barcode: decodedText }), skipMutationFeedback: true }
    );
    setTaskVerification(verified);
    setSessionScanCount((count) => count + 1);
    setResolvedProductName(verified.product_name || null);
    setResolvedPackageName(verified.package_name || null);
    setResolvedUnitsPerPackage(verified.units_per_package ? String(verified.units_per_package) : null);
    setManualCode('');
    setLastReceivedMessage(ui('Task item verified. Complete the real source workflow before completing the execution task.'));
    playSuccessFeedback();
  };

  const resolveDecodedValue = async (decodedText: string) => {
    if (scanInFlightRef.current) {
      return;
    }

    const cleanValue = decodedText.trim();

    if (!cleanValue) {
      setError(ui('The scanned code is empty. Try again or enter the code manually.'));
      return;
    }

    if (cleanValue.length > MAX_SCANNED_CODE_LENGTH) {
      setError(`${ui('The scanned code is longer than the supported')} ${formatLocalizedNumber(MAX_SCANNED_CODE_LENGTH, locale)} ${ui('characters.')}`);
      return;
    }

    scanInFlightRef.current = true;
    setResult(cleanValue);
    setResolvedShipmentId(null);
    setResolvedShipmentItemId(null);
    setResolvedProductName(null);
    setResolvedPackageName(null);
    setResolvedUnitsPerPackage(null);
    setResolvedLabel(null);
    setTaskVerification(null);
    setLastReceivedMessage(null);
    setError(null);
    setIsResolving(true);

    try {
      if (mode === 'product') {
        await resolveProductBarcode(cleanValue);
      } else if (mode === 'task') {
        await resolveExecutionTaskBarcode(cleanValue);
      } else {
        await resolveShipmentCode(cleanValue);
      }
    } catch (err) {
      setError(ui(scannerResolutionError(err, mode)));
    } finally {
      scanInFlightRef.current = false;
      setIsResolving(false);
    }
  };

  const handleResolvedScan = async (decodedText: string) => {
    if (cameraDecodeLockRef.current) {
      return;
    }

    cameraDecodeLockRef.current = true;

    try {
      /*
        Stop the camera immediately after a successful decode so the same code
        is not processed repeatedly.
      */
      await stopScanner();
      await resolveDecodedValue(decodedText);
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message);
      } else {
        setError(ui('Failed to process scanned code.'));
      }
    } finally {
      cameraDecodeLockRef.current = false;
    }
  };

  const startScanner = async () => {
    setError(null);

    if (productModeUnavailableReason) {
      setError(productModeUnavailableReason);
      return;
    }
    if (taskModeUnavailableReason) {
      setError(taskModeUnavailableReason);
      return;
    }

    if (liveCameraUnavailableReason) {
      setError(liveCameraUnavailableReason);
      return;
    }
    setResult(null);
    setResolvedShipmentId(null);
    setResolvedShipmentItemId(null);
    setResolvedProductName(null);
    setResolvedPackageName(null);
    setResolvedUnitsPerPackage(null);
    setResolvedLabel(null);
    setTaskVerification(null);
    setIsStartingCamera(true);

    const availableWidth = typeof window === 'undefined'
      ? 420
      : Math.max(240, window.innerWidth - 72);
    const productScanWidth = Math.max(220, Math.min(360, availableWidth));
    const shipmentScanSize = Math.max(200, Math.min(280, availableWidth));
    const scanConfig = mode === 'product' || mode === 'task'
      ? {
          fps: 15,
          aspectRatio: 1.7777778,
          qrbox: {
            width: productScanWidth,
            height: Math.max(110, Math.round(productScanWidth * 0.44))
          },
          disableFlip: false
        }
      : {
          fps: 10,
          qrbox: shipmentScanSize,
          disableFlip: false
        };

    try {
      await stopScanner();

      const scanner = new Html5Qrcode('scanner-container', {
        formatsToSupport: getFormatsToSupport(mode),
        verbose: false
      });

      scannerRef.current = scanner;

      await scanner.start(
        {
          facingMode: { exact: 'environment' }
        },
        scanConfig,
        (decodedText) => {
          if (!scanInFlightRef.current) {
            void handleResolvedScan(decodedText);
          }
        },
        () => {}
      );

      setIsRunning(true);
    } catch (initialError) {
      if (!shouldRetryWithSoftCameraConstraint(initialError)) {
        await stopScanner();
        setError(ui(cameraStartError(initialError)));
        setIsStartingCamera(false);
        return;
      }

      /*
        Some devices reject exact rear-camera mode.
        Fall back to a softer camera request.
      */
      try {
        await stopScanner();

        const fallbackScanner = new Html5Qrcode('scanner-container', {
          formatsToSupport: getFormatsToSupport(mode),
          verbose: false
        });

        scannerRef.current = fallbackScanner;

        await fallbackScanner.start(
          { facingMode: 'environment' },
          scanConfig,
          (decodedText) => {
            if (!scanInFlightRef.current) {
              void handleResolvedScan(decodedText);
            }
          },
          () => {}
        );

        setIsRunning(true);
      } catch (err) {
        await stopScanner();
        setError(ui(cameraStartError(err)));
      }
    } finally {
      setIsStartingCamera(false);
    }
  };

  const handleManualSubmit = async () => {
    const trimmed = manualCode.trim();

    if (productModeUnavailableReason) {
      setError(productModeUnavailableReason);
      return;
    }

    if (!trimmed) {
      setError(ui('Enter a code first.'));
      return;
    }

    await stopScanner();
    await resolveDecodedValue(trimmed);
  };

  const handleChooseImage = () => {
    if (productModeUnavailableReason) {
      setError(productModeUnavailableReason);
      return;
    }

    fileInputRef.current?.click();
  };

  const handleImageFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file) {
      return;
    }

    if (!file.type.startsWith('image/')) {
      setError(ui('Choose an image file containing a QR code or barcode.'));
      event.target.value = '';
      return;
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_UPLOAD_BYTES) {
      setError(ui('Choose an image smaller than 10 MB.'));
      event.target.value = '';
      return;
    }

    setError(null);
    setIsDecodingImage(true);
    let imageScanner: Html5Qrcode | null = null;

    try {
      await stopScanner();

      imageScanner = new Html5Qrcode('scanner-container', {
        formatsToSupport: getFormatsToSupport(mode),
        verbose: false
      });

      const decodedText = await imageScanner.scanFile(file, true);
      await resolveDecodedValue(decodedText);
    } catch {
      setError(ui('No supported code could be decoded from this image. Try a sharper image or enter the value manually.'));
    } finally {
      if (imageScanner) {
        try {
          await imageScanner.clear();
        } catch {
          // Ignore cleanup errors for the temporary image scanner.
        }
      }

      setIsDecodingImage(false);
      event.target.value = '';
    }
  };

  useEffect(() => {
    return () => {
      void stopScanner();
    };
  }, []);

  return (
    <div className="io-operational-page io-scanner-page io-workspace-page" style={styles.page}>
      <OperationalWorkspaceHero
        iconPath="/scanner"
        eyebrow={ui("Scanning")}
        title={ui(modeLabel(mode))}
        description={ui(modeDescription(mode))}
        meta={
          undefined /*
            v3.49.107 — Tenant simplification. Title-area info pills intentionally hidden.
            Previous rendering preserved for easy restoration:
            <>
                      <OperationalWorkspaceMetaPill>{mode === 'product' ? ui("Receiving mode") : ui("Shipment mode")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{liveCameraUnavailableReason ? ui("Camera unavailable") : ui("Camera ready")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{ui("Manual and image fallback")}</OperationalWorkspaceMetaPill>
                    </>
          */
        }
      />

      <section className="app-panel app-panel--padded" style={styles.heroPanel}>
        <OperationalSectionHeader
          iconPath="/scanner"
          title={ui("Scan controls")}
          description={mode === 'product' ? ui("Scan a product or package barcode inside the selected shipment receiving context.") : mode === 'task' ? ui("Verify the physical Product or package against the selected execution task before doing the real source-workflow action.") : ui("Scan a shipment QR code to open the matching shipment without changing stock.")}
        />

        {mode === 'product' ? (
          <div style={styles.contextPanel}>
            <div style={styles.contextGrid}>
              <div style={shipmentId && !shipmentContextQuery.isError ? styles.contextCard : styles.contextCardWarn}>
                <div style={styles.contextLabel}>{ui("Selected shipment")}</div>
                <div style={styles.contextValue}>
                  {!shipmentId
                    ? ui("No shipment selected")
                    : shipmentContextQuery.isLoading
                      ? ui("Loading selected shipment…")
                      : shipmentContextQuery.isError
                        ? ui("Shipment unavailable")
                        : <ShipmentReference>{shipmentContextQuery.data?.po_number || shipmentContextQuery.data?.qr_code || ui("Reference unavailable")}</ShipmentReference>}
                </div>
              </div>

              <div style={locationId && verifiedLocation ? styles.contextCard : styles.contextCardWarn}>
                <div style={styles.contextLabel}>{ui("Default scan location")}</div>
                <div style={styles.contextValue}>
                  {!locationId
                    ? ui("No default location selected")
                    : shipmentOptionsQuery.isLoading
                      ? ui("Loading selected storage location…")
                      : verifiedLocation?.name || ui("Location unavailable")}
                </div>
              </div>

              <div style={styles.contextCard}>
                <div style={styles.contextLabel}>{ui("Return path")}</div>
                <button
                  type="button"
                  onClick={() => navigate(shipmentId ? `/shipments?shipmentId=${encodeURIComponent(shipmentId)}` : '/shipments')}
                  style={styles.inlineButton}
                >
                  {shipmentId ? ui("Open selected shipment") : ui("Open shipments")}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {mode === 'task' && !taskModeUnavailableReason ? (
          <div style={styles.contextPanel}>
            <div style={styles.contextGrid}>
              <div style={styles.contextCard}>
                <div style={styles.contextLabel}>{ui('Execution task')}</div>
                <div style={styles.contextValue}>{executionTaskId}</div>
              </div>
              <div style={styles.contextCard}>
                <div style={styles.contextLabel}>{ui('Verification boundary')}</div>
                <div style={styles.contextValue}>{ui('Scanning verifies the item belongs to this task. It does not perform the stock movement or source-workflow action.')}</div>
              </div>
              <div style={styles.contextCard}>
                <div style={styles.contextLabel}>{ui('Return path')}</div>
                <button type="button" onClick={() => navigate('/mobile-execution')} style={styles.inlineButton}>{ui('Back to Mobile Execution')}</button>
              </div>
            </div>
          </div>
        ) : null}

        {mode === 'task' && taskModeUnavailableReason ? (
          <div className="form-error">{taskModeUnavailableReason}</div>
        ) : null}
        {mode === 'product' && productContextLoading ? (
          <div className="app-warning-state" style={styles.infoBanner}>{ui("Loading and verifying the selected receiving context…")}</div>
        ) : null}

        {mode === 'product' && productModeUnavailableReason ? (
          <div className="app-warning-state" style={styles.infoBanner}>
            {productModeUnavailableReason} {ui("Open the scanner from the Shipments page to preserve the selected shipment and destination.")}
          </div>
        ) : null}

        {isShipmentVerificationMode ? (
          <div className={shipmentVerificationUnavailableReason ? "app-error-state" : "app-warning-state"} style={styles.infoBanner}>
            {shipmentVerificationLoading
              ? ui("Loading the shipment selected for verification…")
              : shipmentVerificationUnavailableReason
                ? shipmentVerificationUnavailableReason
                : `${ui("Verification target:")} ${shipmentContextQuery.data?.po_number || shipmentContextQuery.data?.qr_code || ui("Reference unavailable")}. ${ui("A different shipment QR code will be rejected.")}`}
          </div>
        ) : null}

        <div style={styles.statusStrip}>
          <div style={styles.statusItem}>
            <span style={styles.statusLabel}>{ui("Mode")}</span>
            <strong>{mode === 'product' ? ui("Receiving barcode") : mode === 'task' ? ui("Execution task barcode verification") : ui("Shipment QR lookup")}</strong>
          </div>
          <div style={styles.statusItem}>
            <span style={styles.statusLabel}>{ui("Camera")}</span>
            <strong style={liveCameraUnavailableReason ? styles.statusWarnText : styles.statusSuccessText}>
              {liveCameraUnavailableReason ? ui("Unavailable") : ui("Ready")}
            </strong>
          </div>
          <div style={styles.statusItem}>
            <span style={styles.statusLabel}>{ui("Fallback")}</span>
            <strong>{ui("Manual entry or image")}</strong>
          </div>
        </div>

        {mode === 'product' ? (
          <div style={styles.sessionPanel}>
            <div style={styles.sessionHeading}>{ui("Receiving session")}</div>
            <div style={styles.sessionGrid}>
              <div style={styles.sessionMetric}>
                <span style={styles.statusLabel}>{ui("Scans received")}</span>
                <strong>{formatLocalizedNumber(sessionScanCount, locale)}</strong>
              </div>
              <div style={styles.sessionMetric}>
                <span style={styles.statusLabel}>{ui("Packages received")}</span>
                <strong>{formatLocalizedNumber(sessionPackageCount, locale)}</strong>
              </div>
              <div style={styles.sessionMetric}>
                <span style={styles.statusLabel}>{ui("Units received")}</span>
                <strong>{formatLocalizedNumber(sessionUnitCount, locale, { maximumFractionDigits: 2 })}</strong>
              </div>
            </div>
            {lastReceivedMessage ? <div className="app-success-state" style={styles.sessionMessage}>{lastReceivedMessage}</div> : null}
          </div>
        ) : null}

        {mode === 'task' && taskVerification && lastReceivedMessage ? (
          <div className="app-success-state" role="status" style={styles.sessionMessage}>{lastReceivedMessage}</div>
        ) : null}

        <div style={mode === 'product' ? styles.operationNoticeWarn : styles.operationNoticeInfo}>
          {mode === 'product'
            ? ui("Simple product and package scans are received in this scanner session. Items that need serial, lot/batch, or expiry details open the shipment form so those controls are not bypassed.")
            : mode === 'task'
              ? ui("Task verification records that the scanned Product belongs to the selected execution task. The actual Transfer, Count, Reservation, Requisition, Replenishment, or Receiving workflow must still be completed in its source page.")
              : isShipmentVerificationMode
                ? ui("Verification mode only opens the selected shipment when its QR code matches. It does not change stock.")
                : ui("Shipment QR lookup only opens the matching shipment. It does not change stock.")}
        </div>

        {mode === 'shipment' ? (
          <div style={styles.receivingHint}>
            <div>
              <strong>{ui("Receiving products by barcode?")}</strong>
              <div style={styles.receivingHintText}>{ui("Open a shipment, choose the receiving location, then use its Scan Barcode action.")}</div>
            </div>
            <button type="button" onClick={() => navigate('/shipments')} style={styles.secondaryButton}>
              {ui("Open Shipments")}
            </button>
          </div>
        ) : null}

        <details style={styles.helpDetails}>
          <summary style={styles.helpSummary}>{ui("Scanning help")}</summary>
          <div style={styles.helpBody}>
            {mode === 'product' || mode === 'task' ? (
              <>
                <div>{ui("Hold the barcode horizontally inside the wide scan area and avoid glare.")}</div>
                <div>{ui("Move slightly farther back if a 1D barcode will not focus.")}</div>
              </>
            ) : (
              <div>{ui("Center the shipment QR code inside the square scan area.")}</div>
            )}
            <div>{ui("If live scan fails, use manual entry or image upload below.")}</div>
            <div>{ui("Live camera scanning requires HTTPS and browser camera permission.")}</div>
          </div>
        </details>

        <div className="app-actions" style={styles.actionGrid}>
          <button
            onClick={() => void startScanner()}
            disabled={liveScannerDisabled}
            title={productModeUnavailableReason || taskModeUnavailableReason || liveCameraUnavailableReason || undefined}
            style={{
              ...styles.primaryButton,
              ...(liveScannerDisabled ? styles.disabledButton : {})
            }}
          >
            {isStartingCamera ? ui("Starting Camera...") : isRunning ? ui("Scanner Running") : sessionScanCount > 0 && (mode === 'product' || mode === 'task') ? ui("Scan Next Item") : ui("Start Camera Scanner")}
          </button>

          <button
            onClick={() => void stopScanner()}
            disabled={!isRunning}
            style={{
              ...styles.secondaryButton,
              ...(!isRunning ? styles.disabledButton : {})
            }}
          >
            {ui("Stop Camera Scanner")}
          </button>

          {mode === 'product' ? (
            <button
              type="button"
              onClick={() => {
                void stopScanner();
                navigate(`/shipments?shipmentId=${encodeURIComponent(shipmentId)}`);
              }}
              style={styles.secondaryButton}
            >
              {ui("Finish receiving")}
            </button>
          ) : null}
        </div>

        {error ? (
          <div className="app-error-state" style={styles.errorBanner}>
            <strong>{ui("Error:")}</strong> {error}
          </div>
        ) : null}

        {isResolving ? (
          <div className="app-warning-state" style={styles.infoBanner}>
            {mode === 'product'
              ? ui("Resolving barcode in selected shipment...")
              : mode === 'task'
                ? ui('Verifying barcode against the selected execution task...')
                : ui("Resolving shipment from scanned QR code...")}
          </div>
        ) : null}

        {isReceivingScan ? (
          <div className="app-warning-state" style={styles.infoBanner}>{ui("Receiving scanned item...")}</div>
        ) : null}

        {isDecodingImage ? (
          <div className="app-warning-state" style={styles.infoBanner}>{ui("Decoding image...")}</div>
        ) : null}

        <div style={styles.scannerShell}>
          <div style={styles.scannerStatus}>
            {isStartingCamera
              ? ui("Requesting camera access...")
              : isRunning
                ? ui("Camera is active. Hold one code inside the highlighted scan area.")
                : ui("Camera preview appears here after Start Camera Scanner.")}
          </div>
          <div
            id="scanner-container"
            style={{
              ...styles.scannerContainer,
              ...((mode === 'product' || mode === 'task') ? styles.scannerContainerWide : styles.scannerContainerSquare)
            }}
          />
        </div>
      </section>

      <section className="app-panel app-panel--padded" style={styles.panel} data-tenant-form-region="titled">
        <div style={styles.panelHeader}>
          <div className="io-section-heading-with-icon" style={styles.panelHeaderText}>
            <span className="io-section-heading-icon" data-tenant-form-region-icon="true"><TenantNavIcon path="/scanner" size={17} /></span>
            <div className="io-section-heading-copy">
              <h3 style={styles.panelTitle} data-tenant-form-region-heading="icon">{ui("Manual Entry or Image")}</h3>
              <p style={styles.panelSubtitle}>
                {ui("Use a typed/scanned code or upload an image when the live camera is not practical.")}
              </p>
            </div>
          </div>
        </div>

        <form
          style={styles.formGrid}
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            void handleManualSubmit();
          }}
        >
          <div style={styles.formField}>
            <label htmlFor="manual-code-input" style={styles.label}>
              {ui("Enter code manually")}
            </label>
            <input
              id="manual-code-input"
              type="text"
              value={manualCode}
              maxLength={MAX_SCANNED_CODE_LENGTH}
              autoComplete="off"
              spellCheck={false}
              enterKeyHint="go"
              onChange={(event) => setManualCode(event.target.value)}
              placeholder={mode === 'product' || mode === 'task' ? ui("Enter product, package, or inventory-label barcode") : ui("Enter shipment QR text")}
              disabled={scannerInputDisabled}
              title={productModeUnavailableReason || taskModeUnavailableReason || undefined}
              style={{
                ...styles.input,
                ...(scannerInputDisabled ? styles.disabledInput : {})
              }}
            />
            <div style={styles.fieldHelper}>
              {ui("Type or paste the exact value. A USB or Bluetooth handheld scanner can enter the code here and submit with Enter.")}
            </div>
          </div>

          <div className="app-actions" style={styles.formActions}>
            <button
              type="submit"
              data-skip-global-action-feedback="true"
              disabled={manualSubmitDisabled}
              title={
                productModeUnavailableReason || taskModeUnavailableReason
                  ? (productModeUnavailableReason || taskModeUnavailableReason || undefined)
                  : !manualCode.trim()
                    ? ui("Enter a barcode first")
                    : undefined
              }
              style={{
                ...styles.primaryButton,
                ...(manualSubmitDisabled ? styles.disabledButton : {})
              }}
            >
              {ui("Submit Manual Code")}
            </button>

            <button
              type="button"
              data-skip-global-action-feedback="true"
              onClick={handleChooseImage}
              disabled={scannerInputDisabled}
              title={productModeUnavailableReason || taskModeUnavailableReason || undefined}
              style={{
                ...styles.secondaryButton,
                ...(scannerInputDisabled ? styles.disabledButton : {})
              }}
            >
              {ui("Upload Image")}
            </button>
          </div>
          <div style={styles.fieldHelper}>{ui("Image upload is decoded only in this browser. Maximum file size: 10 MB.")}</div>
        </form>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(event) => {
            void handleImageFileChange(event);
          }}
        />
      </section>

      {result || resolvedShipmentId || resolvedShipmentItemId || resolvedProductName || resolvedPackageName || resolvedLabel ? (
        <section className="app-panel app-panel--padded" style={styles.panel}>
          <div style={styles.panelHeader}>
            <div className="io-section-heading-with-icon" style={styles.panelHeaderText}>
              <span className="io-section-heading-icon"><TenantNavIcon path="/scanner" size={17} /></span>
              <div className="io-section-heading-copy">
                <h3 style={styles.panelTitle}>{ui("Latest Scan Result")}</h3>
                <p style={styles.panelSubtitle}>
                  {ui("The last decoded value remains visible when resolution fails, so the operator can verify or correct it.")}
                </p>
              </div>
            </div>
          </div>

          <div style={styles.resultGrid}>
            {result ? (
              <div style={styles.resultCard}>
                <div style={styles.resultLabel}>{ui("Decoded value")}</div>
                <div style={styles.resultValue}>{result}</div>
              </div>
            ) : null}

            {resolvedShipmentId ? (
              <div style={styles.resultCardSuccess}>
                <div style={styles.resultLabel}>{ui("Shipment match")}</div>
                <div style={styles.resultValue}>{ui("Shipment matched successfully")}</div>
              </div>
            ) : null}

            {resolvedShipmentItemId ? (
              <div style={styles.resultCardSuccess}>
                <div style={styles.resultLabel}>{ui("Shipment item match")}</div>
                <div style={styles.resultValue}>{ui("Matching shipment item found")}</div>
              </div>
            ) : null}

            {resolvedProductName ? (
              <div style={styles.resultCardSuccess}>
                <div style={styles.resultLabel}>{ui("Matched product")}</div>
                <div style={styles.resultValue}>{resolvedProductName}</div>
              </div>
            ) : null}

            {taskVerification ? (
              <div style={styles.resultCardSuccess}>
                <div style={styles.resultLabel}>{ui('Verified execution task')}</div>
                <div style={styles.resultValue}>{taskVerification.task_code || taskVerification.task_id}</div>
              </div>
            ) : null}

            {resolvedPackageName ? (
              <div style={styles.resultCardSuccess}>
                <div style={styles.resultLabel}>{ui("Matched package")}</div>
                <div style={styles.resultValue}>
                  {resolvedPackageName}
                  {resolvedUnitsPerPackage ? ` · ${formatLocalizedNumber(Number(resolvedUnitsPerPackage), locale)} ${ui('units/package')}` : ''}
                </div>
              </div>
            ) : null}

            {resolvedLabel ? (
              <div style={styles.resultCardSuccess}>
                <div style={styles.resultLabel}>{ui("Matched inventory label")}</div>
                <div style={styles.resultValue}>
                  {resolvedLabel.barcode_value}
                  {resolvedLabel.lot_number ? ` · ${ui('Lot')} ${resolvedLabel.lot_number}` : ''}
                  {resolvedLabel.batch_number ? ` · ${ui('Batch')} ${resolvedLabel.batch_number}` : ''}
                  {resolvedLabel.expiry_date ? ` · ${ui('Expires')} ${formatLocalizedDate(resolvedLabel.expiry_date, locale)}` : ''}
                </div>
              </div>
            ) : null}
          </div>

          {taskVerification ? (
            <div className="app-actions" style={styles.formActions}>
              {executionTaskSourceUrl(taskVerification) ? (
                <button
                  type="button"
                  onClick={() => {
                    const sourceUrl = executionTaskSourceUrl(taskVerification);
                    if (sourceUrl) navigate(sourceUrl);
                  }}
                  style={styles.primaryButton}
                >
                  {ui('Open source workflow')}
                </button>
              ) : null}
              <button type="button" onClick={() => navigate('/mobile-execution')} style={styles.secondaryButton}>
                {ui('Back to Mobile Execution')}
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    display: 'grid',
    gap: '20px',
    width: '100%',
    minWidth: 0
  },
  heroPanel: {
    display: 'grid',
    gap: '16px',
    minWidth: 0,
    overflow: 'hidden'
  },
  heroHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '12px',
    flexWrap: 'wrap',
    minWidth: 0
  },
  heroTextBlock: {
    minWidth: 0
  },
  title: {
    margin: 0,
    fontSize: '28px',
    fontWeight: 800,
    color: '#0f172a',
    wordBreak: 'break-word'
  },
  description: {
    margin: '8px 0 0 0',
    color: '#64748b',
    lineHeight: 1.6,
    wordBreak: 'break-word'
  },
  modeBadgeInfo: {
    display: 'inline-flex',
    padding: '8px 10px',
    borderRadius: '999px',
    background: '#eff6ff',
    color: '#1d4ed8',
    fontSize: '12px',
    fontWeight: 800,
    letterSpacing: '0.06em',
    whiteSpace: 'nowrap'
  },
  modeBadgeWarn: {
    display: 'inline-flex',
    padding: '8px 10px',
    borderRadius: '999px',
    background: '#fff7ed',
    color: '#9a3412',
    fontSize: '12px',
    fontWeight: 800,
    letterSpacing: '0.06em',
    whiteSpace: 'nowrap'
  },
  contextPanel: {
    minWidth: 0
  },
  contextGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '12px',
    minWidth: 0
  },
  contextCard: {
    background: '#eff6ff',
    border: '1px solid #bfdbfe',
    borderRadius: '12px',
    padding: '14px',
    minWidth: 0
  },
  contextCardWarn: {
    background: '#fff7ed',
    border: '1px solid #fdba74',
    borderRadius: '12px',
    padding: '14px',
    minWidth: 0
  },
  contextLabel: {
    fontSize: '12px',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#1d4ed8',
    marginBottom: '8px'
  },
  contextValue: {
    color: '#1e3a8a',
    lineHeight: 1.5,
    fontWeight: 700,
    wordBreak: 'break-word'
  },
  contextMeta: {
    marginTop: '6px',
    color: '#475569',
    fontSize: '12px',
    lineHeight: 1.45,
    wordBreak: 'break-all'
  },
  statusStrip: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    background: '#f8fafc',
    overflow: 'hidden',
    minWidth: 0
  },
  statusItem: {
    display: 'grid',
    gap: '4px',
    padding: '12px 14px',
    borderRight: '1px solid #e2e8f0',
    minWidth: 0
  },
  statusLabel: {
    color: '#64748b',
    fontSize: '11px',
    fontWeight: 800,
    letterSpacing: '0.05em',
    textTransform: 'uppercase'
  },
  statusSuccessText: {
    color: '#166534'
  },
  statusWarnText: {
    color: '#9a3412'
  },
  operationNoticeInfo: {
    padding: '11px 13px',
    borderRadius: '10px',
    background: '#eff6ff',
    border: '1px solid #bfdbfe',
    color: '#1e40af',
    lineHeight: 1.5
  },
  operationNoticeWarn: {
    padding: '11px 13px',
    borderRadius: '10px',
    background: '#fff7ed',
    border: '1px solid #fdba74',
    color: '#9a3412',
    lineHeight: 1.5,
    fontWeight: 600
  },
  sessionPanel: {
    display: 'grid',
    gap: '10px',
    padding: '12px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    background: '#ffffff'
  },
  sessionHeading: {
    fontWeight: 800,
    color: '#0f172a'
  },
  sessionGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
    gap: '10px'
  },
  sessionMetric: {
    display: 'grid',
    gap: '4px',
    padding: '10px',
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    background: '#f8fafc'
  },
  sessionMessage: {
    lineHeight: 1.5
  },
  receivingHint: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
    padding: '12px 14px',
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    background: '#ffffff'
  },
  receivingHintText: {
    marginTop: '4px',
    color: '#64748b',
    fontSize: '13px',
    lineHeight: 1.45
  },
  helpDetails: {
    border: '1px solid #e2e8f0',
    borderRadius: '10px',
    background: '#ffffff',
    padding: '0 12px'
  },
  helpSummary: {
    cursor: 'pointer',
    padding: '10px 0',
    color: '#334155',
    fontWeight: 700
  },
  helpBody: {
    display: 'grid',
    gap: '5px',
    padding: '0 0 12px 0',
    color: '#64748b',
    fontSize: '13px',
    lineHeight: 1.5
  },
  actionGrid: {
    /*
      What changed:
      - Switched the top scanner actions into a responsive grid.

      Why:
      - The original action row wrapped loosely and felt less stable on narrower screens.

      What problem this solves:
      - Keeps operator controls aligned and reachable without changing behavior.
    */
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '10px',
    width: '100%',
    minWidth: 0
  },
  primaryButton: {
    border: 'none',
    borderRadius: '10px',
    padding: '11px 14px',
    background: '#2563eb',
    color: '#ffffff',
    fontWeight: 700,
    cursor: 'pointer'
  },
  secondaryButton: {
    border: '1px solid #cbd5e1',
    borderRadius: '10px',
    padding: '11px 14px',
    background: '#ffffff',
    color: '#0f172a',
    fontWeight: 700,
    cursor: 'pointer'
  },
  inlineButton: {
    border: '1px solid #93c5fd',
    borderRadius: '10px',
    padding: '8px 10px',
    background: '#ffffff',
    color: '#1d4ed8',
    fontWeight: 800,
    cursor: 'pointer'
  },
  disabledButton: {
    opacity: 0.55,
    cursor: 'not-allowed'
  },
  errorBanner: {
    lineHeight: 1.5
  },
  infoBanner: {
    lineHeight: 1.5
  },
  scannerShell: {
    width: '100%',
    minWidth: 0,
    display: 'grid',
    gap: '8px'
  },
  scannerStatus: {
    color: '#64748b',
    fontSize: '13px',
    lineHeight: 1.45
  },
  scannerContainer: {
    width: '100%',
    margin: '0 auto',
    minWidth: 0,
    overflow: 'hidden',
    borderRadius: '14px',
    border: '1px solid #e2e8f0',
    background: '#f8fafc'
  },
  scannerContainerWide: {
    maxWidth: 460
  },
  scannerContainerSquare: {
    maxWidth: 400
  },
  panel: {
    minWidth: 0,
    overflow: 'hidden'
  },
  panelHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: '12px',
    marginBottom: '16px',
    flexWrap: 'wrap',
    minWidth: 0
  },
  panelHeaderText: {
    minWidth: 0
  },
  panelTitle: {
    margin: 0,
    fontSize: '20px',
    fontWeight: 700,
    wordBreak: 'break-word'
  },
  panelSubtitle: {
    margin: '8px 0 0 0',
    color: '#64748b',
    lineHeight: 1.5,
    wordBreak: 'break-word'
  },
  formGrid: {
    display: 'grid',
    gap: '14px',
    minWidth: 0
  },
  formField: {
    display: 'grid',
    gap: '8px',
    minWidth: 0
  },
  label: {
    fontWeight: 700,
    color: '#334155'
  },
  fieldHelper: {
    color: '#64748b',
    fontSize: '12px',
    lineHeight: 1.45
  },
  input: {
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    boxSizing: 'border-box',
    border: '1px solid #cbd5e1',
    borderRadius: '10px',
    padding: '11px 12px',
    fontSize: '14px',
    background: '#ffffff'
  },
  disabledInput: {
    background: '#f3f4f6',
    color: '#64748b',
    cursor: 'not-allowed'
  },
  formActions: {
    minWidth: 0
  },
  resultGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '12px',
    minWidth: 0
  },
  resultCard: {
    border: '1px solid #e2e8f0',
    background: '#f8fafc',
    borderRadius: '12px',
    padding: '14px',
    minWidth: 0
  },
  resultCardSuccess: {
    border: '1px solid #bbf7d0',
    background: '#f0fdf4',
    borderRadius: '12px',
    padding: '14px',
    minWidth: 0
  },
  resultLabel: {
    fontSize: '12px',
    fontWeight: 800,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#64748b',
    marginBottom: '8px'
  },
  resultValue: {
    color: '#0f172a',
    lineHeight: 1.5,
    wordBreak: 'break-all'
  }
};