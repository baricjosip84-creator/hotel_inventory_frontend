import { getActiveTenantCurrency } from '../lib/tenantCurrency';
import { csvSpreadsheetCell } from '../lib/spreadsheetCsv';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router';
import { selectedRecordId, withSelectedRecordId } from '../lib/recordSelectionParams';
import { useAppTranslation } from '../i18n/I18nContext';
import { formatLocalizedCurrency, formatLocalizedDate, formatLocalizedDateTime, formatLocalizedNumber } from '../i18n/formatters';
import type { AppLocale } from '../i18n/config';
import { ApiError, apiMutationRequest, apiRequest } from '../lib/api';
import { showTenantActionSuccess } from '../lib/actionFeedback';
import { getRoleCapabilities } from '../lib/permissions';
import { getCurrentTenantUserId } from '../lib/auth';
import { scrollToFormSection } from '../lib/scrollToForm';
import { SidebarAttentionMarker } from '../components/ui/SidebarAttentionMarker';
import { sidebarAttentionItemStyle } from '../components/ui/SidebarAttentionStyles';
import { useOperationalAttentionItems } from '../lib/sidebarAttentionItems';
import ProductUomSelect from '../components/inventory/ProductUomSelect';
import TenantDepartmentField from '../components/inventory/TenantDepartmentField';
import { useTenantDepartmentOptions } from '../lib/useTenantDepartmentOptions';
import {
  OperationalSectionHeader,
  OperationalWorkspaceHero,
  // OperationalWorkspaceMetaPill, // v3.49.107: tenant title info pills intentionally hidden.
  OperationalWorkspaceStatCard,
  OperationalWorkspaceStats,
} from '../components/ui/OperationalWorkspace';

type RequisitionProductOption = {
  id: string;
  name: string;
  category?: string | null;
  unit: string;
  standard_unit_cost?: number | string | null;
  retired?: boolean;
};

type StorageLocationOption = {
  id: string;
  name: string;
  temperature_zone?: string | null;
  retired?: boolean;
};

type RequisitionRequesterOption = {
  id: string;
  name: string;
};

type RequisitionOptions = {
  products: RequisitionProductOption[];
  storage_locations: StorageLocationOption[];
  filter_products: RequisitionProductOption[];
  filter_storage_locations: StorageLocationOption[];
  requesters: RequisitionRequesterOption[];
  requesting_departments: string[];
  target_departments: string[];
  product_categories: string[];
};

type RequisitionStatus =
  | 'draft'
  | 'submitted'
  | 'approved'
  | 'rejected'
  | 'partially_fulfilled'
  | 'fulfilled'
  | 'cancelled'
  | string;

type RequisitionItem = {
  id: string;
  product_id: string;
  product_name?: string | null;
  product_unit?: string | null;
  product_category?: string | null;
  standard_unit_cost?: number | string | null;
  requested_estimated_value?: number | string | null;
  remaining_estimated_value?: number | string | null;
  requested_quantity: number | string;
  entered_quantity?: number | string | null;
  uom_code?: string | null;
  fulfilled_quantity: number | string;
  remaining_quantity?: number | string;
  notes?: string | null;
  approval_threshold_line_note_min_length?: number | string | null;
  approval_threshold_line_note_length?: number | string | null;
  approval_threshold_line_note_meets_minimum?: boolean | null;
};

type InventoryRequisition = {
  id: string;
  requisition_number: string;
  status: RequisitionStatus;
  requesting_department: string;
  target_department?: string | null;
  source_storage_location_id?: string | null;
  source_storage_location_name?: string | null;
  target_storage_location_id?: string | null;
  target_storage_location_name?: string | null;
  priority: 'low' | 'normal' | 'high' | 'urgent' | string;
  needed_by?: string | null;
  notes?: string | null;
  item_count?: number | string;
  requested_quantity_total?: number | string;
  fulfilled_quantity_total?: number | string;
  requested_estimated_value_total?: number | string | null;
  remaining_estimated_value_total?: number | string | null;
  created_by_user_id?: string | null;
  created_by_user_name?: string | null;
  submitted_by_user_name?: string | null;
  submitted_at?: string | null;
  approved_by_user_name?: string | null;
  approved_at?: string | null;
  approval_notes?: string | null;
  rejected_by_user_name?: string | null;
  rejected_at?: string | null;
  rejection_reason?: string | null;
  cancelled_by_user_name?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  last_fulfilled_by_user_name?: string | null;
  last_fulfilled_at?: string | null;
  sla_state?: string | null;
  approval_age_days?: number | string | null;
  fulfillment_age_days?: number | string | null;
  needed_by_overdue_days?: number | string | null;
  urgent_age_hours?: number | string | null;
  partial_fulfillment_age_days?: number | string | null;
  partial_fulfillment_state?: string | null;
  approval_threshold_level?: string | null;
  approval_threshold_reason?: string | null;
  approval_threshold_next_level?: string | null;
  approval_threshold_value_gap?: number | string | null;
  approval_threshold_notes_required?: boolean | null;
  approval_threshold_note_min_length?: number | string | null;
  approval_threshold_requisition_note_length?: number | string | null;
  approval_threshold_requisition_note_meets_minimum?: boolean | null;
  approval_threshold_line_note_total_count?: number | string | null;
  approval_threshold_line_note_below_minimum_count?: number | string | null;
  approval_threshold_note_depth_state?: string | null;
  approval_threshold_action_requirements?: string[] | null;
  high_value_threshold?: number | string | null;
  executive_value_threshold?: number | string | null;
  updated_at?: string;
  version?: number | string;
  items?: RequisitionItem[];
};

type RequisitionFormItem = {
  product_id: string;
  requested_quantity: string;
  uom_code: string;
  notes: string;
};

type RequisitionFormState = {
  requesting_department: string;
  target_department: string;
  source_storage_location_id: string;
  target_storage_location_id: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  needed_by: string;
  notes: string;
  items: RequisitionFormItem[];
};

type FulfillmentFormState = Record<string, string>;

function parseFulfillmentSerialNumbers(value: string | undefined): string[] {
  return String(value || '')
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

type RequisitionFulfillment = {
  id: string;
  requisition_item_id: string;
  product_id: string;
  product_name?: string | null;
  product_unit?: string | null;
  source_storage_location_name?: string | null;
  target_storage_location_id?: string | null;
  target_storage_location_name?: string | null;
  quantity: number | string;
  stock_movement_id: string;
  stock_movement_change?: number | string;
  notes?: string | null;
  fulfilled_by_user_name?: string | null;
  fulfilled_at?: string | null;
};


type RequisitionActivity = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  metadata?: Record<string, unknown> | null;
  user_id?: string | null;
  user_name?: string | null;
  created_at?: string | null;
};

type RequisitionReadiness = {
  requisition_id?: string | null;
  requisition_number?: string | null;
  status?: string | null;
  ready: boolean;
  source_storage_location_name?: string | null;
  target_storage_location_id?: string | null;
  target_storage_location_name?: string | null;
  blockers?: Array<{ code: string; product_name?: string | null; message: string }>;
  warnings?: Array<{ code: string; product_name?: string | null; message: string }>;
  lines?: Array<{
    requisition_item_id: string;
    product_id: string;
    product_name?: string | null;
    product_unit?: string | null;
    requested_quantity?: number | string;
    fulfilled_quantity?: number | string;
    remaining_quantity: number | string;
    preview_quantity?: number | string;
    on_hand_quantity?: number | string | null;
    reserved_quantity?: number | string | null;
    available_quantity: number | string | null;
    min_quantity?: number | string | null;
    projected_on_hand_quantity?: number | string | null;
    projected_quantity: number | string | null;
    serial_tracking_enabled?: boolean;
    selected_serial_numbers?: string[];
    selected_serial_count?: number | string;
    required_serial_count?: number | string;
    serial_evidence_complete?: boolean;
    ready: boolean;
    blocker_code?: string | null;
    warning_code?: string | null;
    threshold_fulfillment_line_note_min_length?: number | string | null;
    threshold_fulfillment_line_note_length?: number | string | null;
    threshold_fulfillment_line_note_meets_minimum?: boolean | null;
  }>;
  approval_threshold_notes_required?: boolean | null;
  threshold_fulfillment_line_note_min_length?: number | string | null;
  threshold_fulfillment_line_note_below_minimum_count?: number | string | null;
  threshold_fulfillment_line_notes_meet_minimum?: boolean | null;
};

type BulkRequisitionReadiness = {
  ready: boolean;
  requisition_count: number | string;
  ready_requisition_count?: number | string;
  blocked_requisition_count?: number | string;
  blocker_count?: number | string;
  warning_count?: number | string;
  approval_threshold_governed_requisition_count?: number | string;
  threshold_fulfillment_line_note_below_minimum_count?: number | string | null;
  threshold_fulfillment_line_notes_meet_minimum?: boolean | null;
  blocked_requisition_numbers?: string[];
  blocker_code_counts?: Record<string, number>;
  warning_code_counts?: Record<string, number>;
  results?: RequisitionReadiness[];
};

type BulkFulfillmentResult = {
  message?: string;
  requisition_count: number | string;
  fulfilled_line_count: number | string;
  fulfilled_quantity_total: number | string;
  approval_threshold_governed_requisition_count?: number | string;
  threshold_fulfillment_line_note_below_minimum_count?: number | string | null;
  threshold_fulfillment_line_notes_meet_minimum?: boolean | null;
  results: Array<{
    requisition_id: string;
    requisition_number?: string | null;
    status?: string | null;
    fulfilled_line_count?: number | string;
    fulfilled_quantity_total?: number | string;
    approval_threshold_level?: string | null;
    approval_threshold_reason?: string | null;
    approval_threshold_note_depth_state?: string | null;
    approval_threshold_notes_required?: boolean | null;
    threshold_fulfillment_line_note_min_length?: number | string | null;
    threshold_fulfillment_line_note_below_minimum_count?: number | string | null;
    threshold_fulfillment_line_notes_meet_minimum?: boolean | null;
  }>;
};

type RequisitionExportRow = {
  requisition_number: string;
  status: string;
  priority: string;
  requesting_department: string;
  target_department?: string | null;
  source_storage_location_name?: string | null;
  target_storage_location_name?: string | null;
  needed_by?: string | null;
  submitted_at?: string | null;
  submitted_by_user_name?: string | null;
  approved_at?: string | null;
  approved_by_user_name?: string | null;
  approval_notes?: string | null;
  approval_threshold_approval_note_min_length?: number | string | null;
  approval_threshold_approval_note_length?: number | string | null;
  approval_threshold_approval_note_meets_minimum?: boolean | null;
  rejected_at?: string | null;
  rejected_by_user_name?: string | null;
  rejection_reason?: string | null;
  approval_threshold_rejection_reason_min_length?: number | string | null;
  approval_threshold_rejection_reason_length?: number | string | null;
  approval_threshold_rejection_reason_meets_minimum?: boolean | null;
  cancelled_at?: string | null;
  cancelled_by_user_name?: string | null;
  cancellation_reason?: string | null;
  approval_threshold_cancellation_reason_min_length?: number | string | null;
  approval_threshold_cancellation_reason_length?: number | string | null;
  approval_threshold_cancellation_reason_meets_minimum?: boolean | null;
  last_fulfilled_at?: string | null;
  last_fulfilled_by_user_name?: string | null;
  sla_state?: string | null;
  approval_age_days?: number | string | null;
  fulfillment_age_days?: number | string | null;
  needed_by_overdue_days?: number | string | null;
  urgent_age_hours?: number | string | null;
  partial_fulfillment_age_days?: number | string | null;
  partial_fulfillment_state?: string | null;
  approval_threshold_level?: string | null;
  approval_threshold_reason?: string | null;
  approval_threshold_next_level?: string | null;
  approval_threshold_value_gap?: number | string | null;
  approval_threshold_notes_required?: boolean | null;
  approval_threshold_note_min_length?: number | string | null;
  approval_threshold_requisition_note_min_length?: number | string | null;
  approval_threshold_requisition_note_length?: number | string | null;
  approval_threshold_requisition_note_meets_minimum?: boolean | null;
  approval_threshold_action_requirements?: string | null;
  created_at?: string | null;
  created_by_user_name?: string | null;
  product_name: string;
  product_category?: string | null;
  product_unit?: string | null;
  standard_unit_cost?: number | string | null;
  requested_estimated_value?: number | string | null;
  remaining_estimated_value?: number | string | null;
  requested_quantity: number | string;
  fulfilled_quantity: number | string;
  remaining_quantity: number | string;
  line_notes?: string | null;
  approval_threshold_line_note_min_length?: number | string | null;
  approval_threshold_line_note_length?: number | string | null;
  approval_threshold_line_note_meets_minimum?: boolean | null;
  requisition_notes?: string | null;
};

type LinkedReservationResult = {
  id: string;
  reservation_number: string;
  status: string;
};

type RequisitionSummary = {
  status_counts?: Record<string, {
    count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  open_request_count: number;
  open_remaining_quantity: number;
  fulfillment_progress?: {
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
    fulfillment_rate_percent: number;
  };
  estimated_value_summary?: {
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    actionable_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  };
  top_estimated_value_departments?: Array<{
    requesting_department: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  top_estimated_value_target_departments?: Array<{
    target_department: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  top_estimated_value_source_locations?: Array<{
    source_storage_location_id?: string | null;
    source_storage_location_name: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  top_estimated_value_target_locations?: Array<{
    target_storage_location_id?: string | null;
    target_storage_location_name: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  top_estimated_value_products?: Array<{
    product_id: string;
    product_name: string;
    product_unit?: string | null;
    product_category?: string | null;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  top_estimated_value_categories?: Array<{
    product_category: string;
    request_count: number;
    product_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  top_estimated_value_requesters?: Array<{
    requester_user_id?: string | null;
    requester_user_name: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  estimated_value_by_priority?: Array<{
    priority: string;
    request_count: number;
    overdue_count: number;
    due_soon_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
  }>;
  estimated_value_by_status?: Array<{
    status: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog?: {
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
    stale_after_days: number;
  };

  fulfillment_backlog_oldest?: Array<{
    id: string;
    requisition_number: string;
    priority: string;
    requesting_department?: string | null;
    target_department?: string | null;
    needed_by?: string | null;
    partial_age_days: number;
    product_count: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_priority?: Array<{
    priority: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_age_bucket?: Array<{
    age_bucket: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_due_state?: Array<{
    due_state: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_sla_state?: Array<{
    sla_state: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_product?: Array<{
    product_id: string;
    product_name: string;
    product_unit?: string | null;
    product_category?: string | null;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_category?: Array<{
    product_category: string;
    product_count: number;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_requester?: Array<{
    requester_user_id?: string | null;
    requester_user_name: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_department?: Array<{
    requesting_department: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_target_department?: Array<{
    target_department: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_source_location?: Array<{
    source_storage_location_id?: string | null;
    source_storage_location_name: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  fulfillment_backlog_by_target_location?: Array<{
    target_storage_location_id?: string | null;
    target_storage_location_name: string;
    partially_fulfilled_count: number;
    stale_partially_fulfilled_count: number;
    oldest_partial_age_days: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  overdue_count: number;
  due_soon_count: number;
  urgent_open_count: number;
  actionable_count: number;
  due_window_days: number;
  approval_queue?: {
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total?: number;
    urgent_remaining_estimated_value_total?: number;
    overdue_remaining_estimated_value_total?: number;
  };
  approval_threshold_exposure?: {
    pending_count: number;
    urgent_count: number;
    high_priority_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
    high_value_threshold: number;
    executive_value_threshold: number;
  };
  approval_threshold_near_miss?: {
    near_high_value_count: number;
    near_executive_value_count: number;
    overdue_near_threshold_count: number;
    near_high_value_total: number;
    near_executive_value_total: number;
    largest_near_threshold_value: number;
    high_value_watch_floor: number;
    executive_value_watch_floor: number;
  };
  approval_threshold_by_reason?: Array<{
    approval_threshold_reason: string;
    pending_count: number;
    urgent_count: number;
    high_priority_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    pending_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_level?: Array<{
    approval_threshold_level: string;
    pending_count: number;
    urgent_count: number;
    high_priority_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    pending_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_priority?: Array<{
    priority: string;
    pending_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_department?: Array<{
    requesting_department: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_requester?: Array<{
    requester_user_id?: string | null;
    requester_user_name: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_target_department?: Array<{
    target_department: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_source_location?: Array<{
    source_storage_location_id?: string | null;
    source_storage_location_name: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_target_location?: Array<{
    target_storage_location_id?: string | null;
    target_storage_location_name: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_product?: Array<{
    product_id: string;
    product_name: string;
    product_unit?: string | null;
    product_category?: string | null;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    product_remaining_estimated_value_total: number;
    elevated_product_remaining_estimated_value_total: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_category?: Array<{
    product_category: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_due_state?: Array<{
    due_state: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_age_bucket?: Array<{
    approval_age_bucket: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_threshold_by_sla_state?: Array<{
    approval_sla_state: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    high_value_count: number;
    executive_value_count: number;
    elevated_approval_count: number;
    pending_remaining_estimated_value_total: number;
    elevated_remaining_estimated_value_total: number;
    largest_pending_remaining_estimated_value: number;
  }>;
  approval_queue_by_priority?: Array<{
    priority: string;
    pending_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_department?: Array<{
    requesting_department: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_target_department?: Array<{
    target_department: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_source_location?: Array<{
    source_storage_location_id?: string;
    source_storage_location_name: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_target_location?: Array<{
    target_storage_location_id?: string;
    target_storage_location_name: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_requester?: Array<{
    requester_user_id?: string;
    requester_user_name: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_product?: Array<{
    product_id: string;
    product_name: string;
    product_unit?: string;
    product_category?: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    pending_remaining_quantity_total: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_category?: Array<{
    product_category: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    pending_remaining_quantity_total: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_age_bucket?: Array<{
    age_bucket: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_sla_state?: Array<{
    approval_sla_state: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_by_due_state?: Array<{
    due_state: string;
    pending_count: number;
    urgent_count: number;
    overdue_count: number;
    due_soon_count: number;
    average_pending_age_days: number;
    oldest_pending_age_days: number;
    pending_remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
    overdue_remaining_estimated_value_total: number;
  }>;
  approval_queue_oldest?: Array<{
    id: string;
    requisition_number: string;
    priority: string;
    requesting_department?: string | null;
    target_department?: string | null;
    needed_by?: string | null;
    pending_since?: string | null;
    pending_age_days: number;
    product_count: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  approval_threshold_oldest?: Array<{
    id: string;
    requisition_number: string;
    priority: string;
    requesting_department?: string | null;
    target_department?: string | null;
    needed_by?: string | null;
    pending_since?: string | null;
    pending_age_days: number;
    product_count: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
    approval_threshold_level?: string | null;
    approval_threshold_reason?: string | null;
  }>;
  age_buckets?: {
    under_24h_count: number;
    one_to_three_day_count: number;
    three_to_seven_day_count: number;
    over_seven_day_count: number;
    average_open_age_days: number;
    oldest_open_age_days: number;
  };
  open_queue_oldest?: Array<{
    id: string;
    requisition_number: string;
    status: string;
    priority: string;
    requesting_department?: string | null;
    target_department?: string | null;
    needed_by?: string | null;
    open_since?: string | null;
    open_age_days: number;
    product_count: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  estimated_value_by_age_bucket?: Array<{
    age_bucket: string;
    request_count: number;
    requested_estimated_value_total: number;
    fulfilled_estimated_value_total: number;
    remaining_estimated_value_total: number;
    urgent_remaining_estimated_value_total: number;
  }>;
  sla_risk?: {
    approval_sla_breach_count: number;
    fulfillment_sla_breach_count: number;
    due_date_breach_count: number;
    urgent_stale_count: number;
    oldest_action_age_days: number;
    approval_sla_days: number;
    fulfillment_sla_days: number;
    urgent_stale_hours: number;
  };
  sla_risk_oldest?: Array<{
    id: string;
    requisition_number: string;
    priority: string;
    status: string;
    requesting_department?: string | null;
    target_department?: string | null;
    needed_by?: string | null;
    risk_reason: string;
    action_since?: string | null;
    action_age_days: number;
    product_count: number;
    remaining_quantity_total: number;
    remaining_estimated_value_total: number;
  }>;
  top_sla_risk_departments?: Array<{
    requesting_department: string;
    approval_sla_breach_count: number;
    fulfillment_sla_breach_count: number;
    due_date_breach_count: number;
    urgent_stale_count: number;
    at_risk_request_count: number;
    oldest_action_age_days: number;
  }>;
  top_sla_risk_products?: Array<{
    product_id: string;
    product_name: string;
    product_unit?: string | null;
    product_category?: string | null;
    approval_sla_breach_count: number;
    fulfillment_sla_breach_count: number;
    due_date_breach_count: number;
    urgent_stale_count: number;
    at_risk_request_count: number;
    at_risk_remaining_quantity: number;
    oldest_action_age_days: number;
  }>;
  top_sla_risk_requesters?: Array<{
    requester_user_id?: string | null;
    requester_user_name: string;
    approval_sla_breach_count: number;
    fulfillment_sla_breach_count: number;
    due_date_breach_count: number;
    urgent_stale_count: number;
    at_risk_request_count: number;
    oldest_action_age_days: number;
  }>;
  top_departments?: Array<{
    requesting_department: string;
    request_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  top_target_departments?: Array<{
    target_department: string;
    request_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  top_source_locations?: Array<{
    source_storage_location_id?: string | null;
    source_storage_location_name: string;
    request_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  top_target_locations?: Array<{
    target_storage_location_id?: string | null;
    target_storage_location_name: string;
    request_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  top_requesters?: Array<{
    requester_user_id?: string | null;
    requester_user_name: string;
    request_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  top_products?: Array<{
    product_id: string;
    product_name: string;
    product_unit?: string | null;
    product_category?: string | null;
    request_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  top_product_categories?: Array<{
    product_category: string;
    request_count: number;
    product_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
  priority_breakdown?: Array<{
    priority: string;
    request_count: number;
    overdue_count: number;
    due_soon_count: number;
    requested_quantity_total: number;
    fulfilled_quantity_total: number;
    remaining_quantity_total: number;
  }>;
};

const emptyForm = (): RequisitionFormState => ({
  requesting_department: '',
  target_department: '',
  source_storage_location_id: '',
  target_storage_location_id: '',
  priority: 'normal',
  needed_by: '',
  notes: '',
  items: [{ product_id: '', requested_quantity: '', uom_code: '', notes: '' }]
});

type UiFn = (englishText: string) => string;

function localizedCodeLabel(value: string | null | undefined, ui: UiFn): string {
  if (!value) return '-';
  const labels: Record<string, string> = {
    low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent',
    draft: 'Draft', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected',
    partially_fulfilled: 'Partially fulfilled', fulfilled: 'Fulfilled', cancelled: 'Cancelled',
    open: 'Open', overdue: 'Overdue', due_soon: 'Due soon',
    unfulfilled: 'Unfulfilled', partial: 'Partial', stale_partial: 'Stale partial', complete: 'Complete',
    approval_breached: 'Approval SLA breached', fulfillment_breached: 'Fulfillment SLA breached',
    due_breached: 'Past needed-by date', urgent_stale: 'Urgent stale',
    under_24h: 'Open under 24h', one_to_three_days: 'Open 1-3 days', three_to_seven_days: 'Open 3-7 days', over_seven_days: 'Open over 7 days',
    standard: 'Standard', elevated: 'Elevated', executive_value: 'Executive value',
    high_value: 'High value', high_priority: 'High priority',
    near_high_value: 'Near high-value threshold', near_executive_value: 'Near executive threshold', any_near_threshold: 'Any near-threshold',
    complete_notes: 'Threshold notes complete', incomplete_notes: 'Threshold notes incomplete',
    ready: 'Ready', blocked: 'Blocked', warning: 'Warning', updated: 'Updated', tracked: 'Tracked', governed: 'Governed'
  };
  const key = String(value);
  if (labels[key]) return ui(labels[key]);
  const normalized = key.replace(/_/g, ' ').trim();
  return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : '-';
}

function requisitionStatusDisplay(status: RequisitionStatus, ui: UiFn): string {
  const labels: Record<string, string> = {
    draft: 'Draft', submitted: 'Submitted', approved: 'Approved', rejected: 'Rejected',
    partially_fulfilled: 'Partially fulfilled', fulfilled: 'Fulfilled', cancelled: 'Cancelled'
  };
  return labels[String(status)] ? ui(labels[String(status)]) : localizedCodeLabel(String(status), ui);
}

function rangeError(
  fromValue: string,
  toValue: string,
  message: string,
  numeric = false
): string | null {
  if (!fromValue || !toValue) return null;
  const from = numeric ? Number(fromValue) : new Date(fromValue).getTime();
  const to = numeric ? Number(toValue) : new Date(toValue).getTime();
  if (!Number.isFinite(from) || !Number.isFinite(to)) return null;
  return from > to ? message : null;
}


function csvCell(value: unknown): string {
  return csvSpreadsheetCell(value);
}

function downloadCsv(filename: string, rows: Array<Array<unknown>>) {
  const csv = rows.map((row) => row.map(csvCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function errorMessage(error: unknown, ui?: UiFn): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return ui ? ui('Request failed.') : 'Request failed.';
}

function slaStateDisplay(state: string | null | undefined, ui: UiFn): string {
  const labels: Record<string, string> = {
    approval_breached: 'Approval SLA breached',
    fulfillment_breached: 'Fulfillment SLA breached',
    due_breached: 'Past needed-by date',
    urgent_stale: 'Urgent stale'
  };
  return labels[String(state || '')] ? ui(labels[String(state || '')]) : '';
}

function slaStateDetailDisplay(item: InventoryRequisition, ui: UiFn, locale: AppLocale): string {
  const number = (value: number | string | null | undefined) => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? formatLocalizedNumber(parsed, locale, { maximumFractionDigits: 4 }) : String(value ?? '0');
  };
  if (item.sla_state === 'approval_breached' && item.approval_age_days !== null && item.approval_age_days !== undefined) {
    return `${number(item.approval_age_days)} ${ui('days pending approval')}`;
  }
  if (item.sla_state === 'fulfillment_breached' && item.fulfillment_age_days !== null && item.fulfillment_age_days !== undefined) {
    return `${number(item.fulfillment_age_days)} ${ui('days awaiting fulfillment')}`;
  }
  if (item.sla_state === 'due_breached') {
    return `${number(item.needed_by_overdue_days || 0)} ${ui('days past needed-by')}`;
  }
  if (item.sla_state === 'urgent_stale' && item.urgent_age_hours !== null && item.urgent_age_hours !== undefined) {
    return `${number(item.urgent_age_hours)} ${ui('hours since update')}`;
  }
  return '';
}

function approvalThresholdDisplay(level: string | null | undefined, ui: UiFn): string {
  const labels: Record<string, string> = {
    executive_value: 'Executive approval threshold',
    elevated: 'Elevated approval threshold',
    standard: 'Standard approval threshold',
    high_value: 'High value threshold',
    high_priority: 'High priority threshold'
  };
  return labels[String(level || '')] ? ui(labels[String(level || '')]) : '';
}

function approvalThresholdReasonDisplay(reason: string | null | undefined, ui: UiFn): string {
  // Older records can contain English phrases instead of the current enum codes.
  // Translate recognized system values only; never alter user-authored notes.
  const code = String(reason || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const labels: Record<string, string> = {
    executive_value: 'Executive value threshold', executive_value_threshold: 'Executive value threshold',
    high_value: 'High value threshold', high_value_threshold: 'High value threshold',
    high_priority: 'High priority threshold', high_priority_threshold: 'High priority threshold',
    standard: 'Standard approval', standard_approval: 'Standard approval',
    standard_approval_threshold: 'Standard approval',
    elevated: 'Elevated approval threshold', elevated_approval_threshold: 'Elevated approval threshold'
  };
  return labels[code] ? ui(labels[code]) : reason ? ui(String(reason).replace(/_/g, ' ')) : '';
}

const APPROVAL_THRESHOLD_NOTE_MIN_LENGTH = 12;
const HIGH_VALUE_APPROVAL_THRESHOLD = 1000;
const EXECUTIVE_VALUE_APPROVAL_THRESHOLD = 5000;

type DraftApprovalThresholdEstimate = {
  approval_threshold_level: 'standard' | 'elevated' | 'executive_value';
  approval_threshold_reason: 'standard' | 'high_priority' | 'high_value' | 'executive_value';
  approval_threshold_next_level: 'high_value' | 'executive_value' | null;
  approval_threshold_value_gap: number;
  estimated_value_total: number;
};

function getApprovalThresholdNoteMinLength(requisition?: InventoryRequisition | null): number {
  const rawMinLength = requisition?.approval_threshold_note_min_length;
  const parsedMinLength = typeof rawMinLength === 'number' ? rawMinLength : Number(rawMinLength);
  return Number.isFinite(parsedMinLength) && parsedMinLength > 0
    ? parsedMinLength
    : APPROVAL_THRESHOLD_NOTE_MIN_LENGTH;
}

function formatApprovalThresholdLineNoteDepth(item: RequisitionItem, ui: UiFn, locale: AppLocale): string {
  const rawMinLength = item.approval_threshold_line_note_min_length;
  const parsedMinLength = typeof rawMinLength === 'number' ? rawMinLength : Number(rawMinLength);
  if (!Number.isFinite(parsedMinLength) || parsedMinLength <= 0) return '';
  const rawLength = item.approval_threshold_line_note_length;
  const parsedLength = typeof rawLength === 'number' ? rawLength : Number(rawLength);
  const noteLength = Number.isFinite(parsedLength) && parsedLength >= 0 ? parsedLength : 0;
  const status = item.approval_threshold_line_note_meets_minimum ? ui('meets minimum') : ui('below minimum');
  return `${formatLocalizedNumber(noteLength, locale)}/${formatLocalizedNumber(parsedMinLength, locale)} ${ui('characters')} · ${status}`;
}

function formatApprovalThresholdQueueNoteDepth(requisition: InventoryRequisition, ui: UiFn, locale: AppLocale): string {
  const rawMinLength = requisition.approval_threshold_note_min_length;
  const parsedMinLength = typeof rawMinLength === 'number' ? rawMinLength : Number(rawMinLength);
  if (!Number.isFinite(parsedMinLength) || parsedMinLength <= 0) return '';

  const rawRequisitionLength = requisition.approval_threshold_requisition_note_length;
  const parsedRequisitionLength = typeof rawRequisitionLength === 'number' ? rawRequisitionLength : Number(rawRequisitionLength);
  const requisitionNoteLength = Number.isFinite(parsedRequisitionLength) && parsedRequisitionLength >= 0 ? parsedRequisitionLength : 0;
  const rawLineCount = requisition.approval_threshold_line_note_total_count;
  const parsedLineCount = typeof rawLineCount === 'number' ? rawLineCount : Number(rawLineCount);
  const lineCount = Number.isFinite(parsedLineCount) && parsedLineCount >= 0 ? parsedLineCount : 0;
  const rawBelowMinimumCount = requisition.approval_threshold_line_note_below_minimum_count;
  const parsedBelowMinimumCount = typeof rawBelowMinimumCount === 'number' ? rawBelowMinimumCount : Number(rawBelowMinimumCount);
  const belowMinimumCount = Number.isFinite(parsedBelowMinimumCount) && parsedBelowMinimumCount >= 0 ? parsedBelowMinimumCount : 0;
  const requestNoteStatus = requisition.approval_threshold_requisition_note_meets_minimum ? ui('request note ok') : ui('request note short');
  const lineStatus = lineCount > 0
    ? `${formatLocalizedNumber(belowMinimumCount, locale)}/${formatLocalizedNumber(lineCount, locale)} ${ui('line notes short')}`
    : ui('no request lines');
  const depthState = requisition.approval_threshold_note_depth_state === 'complete' ? ui('ready') : ui('needs notes');

  return `${ui('Notes:')} ${depthState} · ${formatLocalizedNumber(requisitionNoteLength, locale)}/${formatLocalizedNumber(parsedMinLength, locale)} ${ui('characters')} · ${requestNoteStatus} · ${lineStatus}`;
}

function isApprovalThresholdGoverned(requisition?: InventoryRequisition | null): boolean {
  if (requisition?.approval_threshold_notes_required !== undefined && requisition.approval_threshold_notes_required !== null) {
    return Boolean(requisition.approval_threshold_notes_required);
  }
  return Boolean(requisition?.approval_threshold_level && requisition.approval_threshold_level !== 'standard');
}

function requiresApprovalThresholdNotes(requisition?: InventoryRequisition | null): boolean {
  return isApprovalThresholdGoverned(requisition);
}

function estimateDraftApprovalThreshold(form: RequisitionFormState, productById: Map<string, RequisitionProductOption>): DraftApprovalThresholdEstimate {
  const estimatedValueTotal = form.items.reduce((total, item) => {
    const product = productById.get(item.product_id);
    const quantity = Number(item.requested_quantity);
    const unitCost = Number(product?.standard_unit_cost ?? 0);
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitCost) || unitCost <= 0) return total;
    return total + quantity * unitCost;
  }, 0);
  const isExecutiveValue = estimatedValueTotal >= EXECUTIVE_VALUE_APPROVAL_THRESHOLD;
  const isHighValue = estimatedValueTotal >= HIGH_VALUE_APPROVAL_THRESHOLD;
  const isHighPriority = ['high', 'urgent'].includes(form.priority);

  return {
    approval_threshold_level: isExecutiveValue ? 'executive_value' : isHighValue || isHighPriority ? 'elevated' : 'standard',
    approval_threshold_reason: isExecutiveValue ? 'executive_value' : isHighValue ? 'high_value' : isHighPriority ? 'high_priority' : 'standard',
    approval_threshold_next_level: isExecutiveValue ? null : isHighValue ? 'executive_value' : 'high_value',
    approval_threshold_value_gap: isExecutiveValue
      ? 0
      : isHighValue
        ? Math.max(EXECUTIVE_VALUE_APPROVAL_THRESHOLD - estimatedValueTotal, 0)
        : Math.max(HIGH_VALUE_APPROVAL_THRESHOLD - estimatedValueTotal, 0),
    estimated_value_total: estimatedValueTotal
  };
}

function statusStyle(status: RequisitionStatus): CSSProperties {
  if (status === 'fulfilled') return styles.successBadge;
  if (status === 'approved' || status === 'partially_fulfilled') return styles.activeBadge;
  if (status === 'rejected' || status === 'cancelled') return styles.dangerBadge;
  if (status === 'submitted') return styles.warningBadge;
  return styles.neutralBadge;
}


function activityLabel(action: string): string {
  const label = action.replace(/^inventory_requisition\./, '').replace(/_/g, ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function metadataText(metadata: Record<string, unknown> | null | undefined, ui: UiFn): string {
  if (!metadata) return '';
  const interestingKeys = [
    'previous_status',
    'next_status',
    'status',
    'approval_notes',
    'rejection_reason',
    'approval_threshold_level',
    'approval_threshold_reason',
    'approval_threshold_next_level',
    'approval_threshold_value_gap',
    'remaining_estimated_value_total',
    'high_value_threshold',
    'executive_value_threshold',
    'threshold_notes_enforced',
    'threshold_governed_approval',
    'threshold_approval_note_min_length',
    'threshold_note_min_length',
    'approval_note_length',
    'approval_note_meets_minimum',
    'threshold_governed_creation',
    'threshold_governed_update',
    'threshold_draft_note_min_length',
    'draft_note_length',
    'draft_note_meets_minimum',
    'threshold_draft_line_note_min_length',
    'draft_line_note_lengths',
    'draft_line_note_below_minimum_count',
    'draft_line_notes_meet_minimum',
    'threshold_governed_submission',
    'threshold_submission_note_min_length',
    'submission_note_length',
    'submission_note_meets_minimum',
    'threshold_submission_line_note_min_length',
    'submission_line_note_lengths',
    'submission_line_note_below_minimum_count',
    'submission_line_notes_meet_minimum',
    'threshold_governed_rejection',
    'threshold_rejection_reason_min_length',
    'rejection_reason_length',
    'rejection_reason_meets_minimum',
    'threshold_governed_cancellation',
    'threshold_cancellation_reason_min_length',
    'cancellation_reason_length',
    'cancellation_reason_meets_minimum',
    'threshold_governed_reopen',
    'threshold_reopen_reason_min_length',
    'reopen_reason_length',
    'reopen_reason_meets_minimum',
    'threshold_governed_fulfillment',
    'threshold_fulfillment_line_note_min_length',
    'fulfillment_line_note_lengths',
    'fulfillment_line_note_below_minimum_count',
    'fulfillment_line_notes_meet_minimum',
    'threshold_governed_comment',
    'threshold_comment_note_min_length',
    'comment_note_length',
    'comment_note_meets_minimum',
    'cancellation_reason',
    'reopen_reason',
    'comment',
    'fulfilled_line_count',
    'fulfilled_quantity_total',
    'item_count'
  ];
  // Audit values are backend codes, not translated labels. Keep raw free-text notes
  // intact; translate only known status/threshold codes and their field names.
  const keyLabels: Record<string, string> = {
    previous_status: 'Previous status', next_status: 'Next status', status: 'Status',
    approval_notes: 'Approval notes', rejection_reason: 'Rejection reason',
    approval_threshold_level: 'Approval threshold level',
    approval_threshold_reason: 'Approval threshold reason',
    approval_threshold_next_level: 'Approval threshold next level',
    approval_threshold_value_gap: 'Approval threshold value gap',
    remaining_estimated_value_total: 'Remaining estimated value',
    high_value_threshold: 'High value threshold',
    executive_value_threshold: 'Executive value threshold',
    threshold_notes_enforced: 'Threshold notes enforced',
    threshold_governed_creation: 'Threshold rules on creation',
    threshold_governed_update: 'Threshold rules on update',
    threshold_governed_submission: 'Threshold rules on submission',
    threshold_governed_approval: 'Threshold rules on approval',
    threshold_governed_rejection: 'Threshold rules on rejection',
    threshold_governed_cancellation: 'Threshold rules on cancellation',
    threshold_governed_reopen: 'Threshold rules on reopening',
    threshold_governed_fulfillment: 'Threshold rules on fulfillment',
    threshold_governed_comment: 'Threshold rules on comments',
    threshold_draft_note_min_length: 'Minimum draft note length',
    draft_note_length: 'Draft note length',
    draft_note_meets_minimum: 'Draft note meets minimum',
    threshold_draft_line_note_min_length: 'Minimum draft line note length',
    draft_line_note_lengths: 'Draft line note lengths',
    draft_line_note_below_minimum_count: 'Draft lines below minimum',
    draft_line_notes_meet_minimum: 'Draft line notes meet minimum',
    threshold_submission_note_min_length: 'Minimum submission note length',
    submission_note_length: 'Submission note length',
    submission_note_meets_minimum: 'Submission note meets minimum',
    threshold_submission_line_note_min_length: 'Minimum submission line note length',
    submission_line_note_lengths: 'Submission line note lengths',
    submission_line_note_below_minimum_count: 'Submission lines below minimum',
    submission_line_notes_meet_minimum: 'Submission line notes meet minimum',
    fulfilled_line_count: 'Fulfilled line count',
    fulfilled_quantity_total: 'Fulfilled quantity total',
    item_count: 'Item count',
    threshold_approval_note_min_length: 'Minimum approval note length',
    threshold_note_min_length: 'Minimum threshold note length',
    approval_note_length: 'Approval note length',
    approval_note_meets_minimum: 'Approval note meets minimum',
    threshold_rejection_reason_min_length: 'Minimum rejection reason length',
    rejection_reason_length: 'Rejection reason length',
    rejection_reason_meets_minimum: 'Rejection reason meets minimum',
    threshold_cancellation_reason_min_length: 'Minimum cancellation reason length',
    cancellation_reason_length: 'Cancellation reason length',
    cancellation_reason_meets_minimum: 'Cancellation reason meets minimum',
    threshold_reopen_reason_min_length: 'Minimum reopening reason length',
    reopen_reason_length: 'Reopening reason length',
    reopen_reason_meets_minimum: 'Reopening reason meets minimum',
    threshold_fulfillment_line_note_min_length: 'Minimum fulfillment line note length',
    fulfillment_line_note_lengths: 'Fulfillment line note lengths',
    fulfillment_line_note_below_minimum_count: 'Fulfillment lines below minimum',
    fulfillment_line_notes_meet_minimum: 'Fulfillment line notes meet minimum',
    threshold_comment_note_min_length: 'Minimum comment note length',
    comment_note_length: 'Comment note length',
    comment_note_meets_minimum: 'Comment note meets minimum',
    cancellation_reason: 'Cancellation reason',
    reopen_reason: 'Reopening reason',
    comment: 'Comment'
  };
  const auditValue = (key: string, value: unknown): string => {
    if (typeof value === 'boolean') return ui(value ? 'Yes' : 'No');
    if (key === 'approval_threshold_level' || key === 'approval_threshold_next_level') {
      return approvalThresholdDisplay(String(value), ui) || localizedCodeLabel(String(value), ui);
    }
    if (key === 'approval_threshold_reason') return approvalThresholdReasonDisplay(String(value), ui);
    if (key === 'previous_status' || key === 'next_status' || key === 'status') {
      return localizedCodeLabel(String(value), ui);
    }
    return String(value);
  };
  return interestingKeys
    .filter((key) => metadata[key] !== undefined && metadata[key] !== null && metadata[key] !== '')
    .map((key) => `${ui(keyLabels[key] || key.replace(/_/g, ' '))}: ${auditValue(key, metadata[key])}`)
    .join(' · ');
}

function buildCreatePayload(form: RequisitionFormState) {
  return {
    requesting_department: form.requesting_department.trim(),
    target_department: form.target_department.trim() || null,
    source_storage_location_id: form.source_storage_location_id || null,
    target_storage_location_id: form.target_storage_location_id || null,
    priority: form.priority,
    needed_by: form.needed_by || null,
    notes: form.notes.trim() || null,
    items: form.items
      .filter((item) => item.product_id && item.requested_quantity)
      .map((item) => ({
        product_id: item.product_id,
        requested_quantity: Number(item.requested_quantity),
        uom_code: item.uom_code || null,
        notes: item.notes.trim() || null
      }))
  };
}


function formFromRequisition(requisition: InventoryRequisition): RequisitionFormState {
  return {
    requesting_department: requisition.requesting_department || '',
    target_department: requisition.target_department || '',
    source_storage_location_id: requisition.source_storage_location_id || '',
    target_storage_location_id: requisition.target_storage_location_id || '',
    priority: ['low', 'normal', 'high', 'urgent'].includes(String(requisition.priority)) ? requisition.priority as RequisitionFormState['priority'] : 'normal',
    needed_by: requisition.needed_by ? String(requisition.needed_by).slice(0, 10) : '',
    notes: requisition.notes || '',
    items: requisition.items?.length
      ? requisition.items.map((item) => ({
        product_id: item.product_id,
        requested_quantity: String((item.entered_quantity ?? item.requested_quantity) || ''),
        uom_code: item.uom_code || '',
        notes: item.notes || ''
      }))
      : [{ product_id: '', requested_quantity: '', uom_code: '', notes: '' }]
  };
}

export default function InventoryRequisitionsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { locale, ui } = useAppTranslation();
  const formatDateTime = (value: string | null | undefined): string => {
    if (!value) return '-';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : formatLocalizedDateTime(date, locale);
  };
  const formatDate = (value: string | null | undefined): string => {
    if (!value) return '-';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : formatLocalizedDate(date, locale);
  };
  const formatNumber = (value: number | string | null | undefined): string => {
    if (value === null || value === undefined || value === '') return formatLocalizedNumber(0, locale);
    const parsed = Number(value);
    return Number.isFinite(parsed) ? formatLocalizedNumber(parsed, locale, { maximumFractionDigits: 4 }) : String(value);
  };
  const formatMoney = (value: number | string | null | undefined): string => {
    if (value === null || value === undefined || value === '') return '-';
    const parsed = Number(value);
    return Number.isFinite(parsed) ? formatLocalizedCurrency(parsed, getActiveTenantCurrency(), locale, { maximumFractionDigits: 2 }) : String(value);
  };
  const humanizeCode = (value: string | null | undefined) => localizedCodeLabel(value, ui);
  const requisitionStatusLabel = (value: RequisitionStatus) => requisitionStatusDisplay(value, ui);
  const slaStateLabel = (value?: string | null) => slaStateDisplay(value, ui);
  const slaStateDetail = (item: InventoryRequisition) => slaStateDetailDisplay(item, ui, locale);
  const approvalThresholdLabel = (value?: string | null) => approvalThresholdDisplay(value, ui);
  const approvalThresholdReasonLabel = (value?: string | null) => approvalThresholdReasonDisplay(value, ui);
  const capabilities = getRoleCapabilities();
  const currentUserId = getCurrentTenantUserId();
  const requisitionAttentionItemsQuery = useOperationalAttentionItems('requisitions', capabilities.canApproveInventoryRequisitions || capabilities.canFulfillInventoryRequisitions);
  const requisitionAttentionIds = requisitionAttentionItemsQuery.attentionIds;
  const [status, setStatus] = useState('');
  const [dueState, setDueState] = useState('');
  const [fulfillmentState, setFulfillmentState] = useState('');
  const [slaState, setSlaState] = useState('');
  const [ageBucket, setAgeBucket] = useState('');
  const [approvalThresholdLevel, setApprovalThresholdLevel] = useState('');
  const [approvalThresholdReason, setApprovalThresholdReason] = useState('');
  const [approvalThresholdWatch, setApprovalThresholdWatch] = useState('');
  const [approvalThresholdNextLevel, setApprovalThresholdNextLevel] = useState('');
  const [approvalThresholdNoteDepthState, setApprovalThresholdNoteDepthState] = useState('');
  const [minApprovalThresholdGapFilter, setMinApprovalThresholdGapFilter] = useState('');
  const [maxApprovalThresholdGapFilter, setMaxApprovalThresholdGapFilter] = useState('');
  const [minRemainingValueFilter, setMinRemainingValueFilter] = useState('');
  const [maxRemainingValueFilter, setMaxRemainingValueFilter] = useState('');
  const [minRemainingQuantityFilter, setMinRemainingQuantityFilter] = useState('');
  const [maxRemainingQuantityFilter, setMaxRemainingQuantityFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [targetDepartmentFilter, setTargetDepartmentFilter] = useState('');
  const [sourceLocationFilter, setSourceLocationFilter] = useState('');
  const [targetLocationFilter, setTargetLocationFilter] = useState('');
  const [requesterFilter, setRequesterFilter] = useState('');
  const [neededByFromFilter, setNeededByFromFilter] = useState('');
  const [neededByToFilter, setNeededByToFilter] = useState('');
  const [createdFromFilter, setCreatedFromFilter] = useState('');
  const [createdToFilter, setCreatedToFilter] = useState('');
  const [productFilter, setProductFilter] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('');
  const [queueSearch, setQueueSearch] = useState('');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const selectedRequestRef = useRef<HTMLElement | null>(null);
  const selectedId = selectedRecordId(searchParams, 'requisitionId', 'requisition_id') || null;
  const selectRequisition = (id: string) => {
    setSearchParams((current) => withSelectedRecordId(current, 'requisitionId', 'requisition_id', id));
  };
  const [form, setForm] = useState<RequisitionFormState>(() => emptyForm());
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editingDraftVersion, setEditingDraftVersion] = useState<number | string | null>(null);
  const [workflowNotes, setWorkflowNotes] = useState('');
  const [activityComment, setActivityComment] = useState('');
  const [fulfillmentLocationId, setFulfillmentLocationId] = useState('');
  const [fulfillAllRemaining, setFulfillAllRemaining] = useState(false);
  const [defaultFulfillmentNote, setDefaultFulfillmentNote] = useState('');
  const [fulfillmentLines, setFulfillmentLines] = useState<FulfillmentFormState>({});
  const [fulfillmentLineNotes, setFulfillmentLineNotes] = useState<FulfillmentFormState>({});
  const [fulfillmentSerialNumbers, setFulfillmentSerialNumbers] = useState<FulfillmentFormState>({});
  const [bulkFulfillmentIds, setBulkFulfillmentIds] = useState<string[]>([]);
  const [bulkFulfillmentLocationId, setBulkFulfillmentLocationId] = useState('');
  const [bulkFulfillmentNote, setBulkFulfillmentNote] = useState('');
  const [isManualRefresh, setIsManualRefresh] = useState(false);
  const [queuePage, setQueuePage] = useState(1);
  const [queuePageSize, setQueuePageSize] = useState(25);

  const queueFilterError = useMemo(() => [
    rangeError(neededByFromFilter, neededByToFilter, ui('Needed-by start date cannot be after the end date.')),
    rangeError(createdFromFilter, createdToFilter, ui('Created start date cannot be after the end date.')),
    rangeError(minApprovalThresholdGapFilter, maxApprovalThresholdGapFilter, ui('Minimum threshold gap cannot be greater than the maximum.'), true),
    rangeError(minRemainingValueFilter, maxRemainingValueFilter, ui('Minimum remaining value cannot be greater than the maximum.'), true),
    rangeError(minRemainingQuantityFilter, maxRemainingQuantityFilter, ui('Minimum remaining quantity cannot be greater than the maximum.'), true)
  ].find((message): message is string => Boolean(message)) || null, [
    createdFromFilter,
    createdToFilter,
    maxApprovalThresholdGapFilter,
    maxRemainingQuantityFilter,
    maxRemainingValueFilter,
    minApprovalThresholdGapFilter,
    minRemainingQuantityFilter,
    minRemainingValueFilter,
    neededByFromFilter,
    neededByToFilter,
    ui
  ]);

  const filterSignature = useMemo(() => JSON.stringify([
    status,
    dueState,
    fulfillmentState,
    slaState,
    ageBucket,
    approvalThresholdLevel,
    approvalThresholdReason,
    approvalThresholdWatch,
    approvalThresholdNextLevel,
    approvalThresholdNoteDepthState,
    minApprovalThresholdGapFilter,
    maxApprovalThresholdGapFilter,
    minRemainingValueFilter,
    maxRemainingValueFilter,
    minRemainingQuantityFilter,
    maxRemainingQuantityFilter,
    priorityFilter,
    departmentFilter,
    targetDepartmentFilter,
    sourceLocationFilter,
    targetLocationFilter,
    requesterFilter,
    neededByFromFilter,
    neededByToFilter,
    createdFromFilter,
    createdToFilter,
    productFilter,
    productCategoryFilter,
    queueSearch
  ]), [
    ageBucket,
    approvalThresholdLevel,
    approvalThresholdNextLevel,
    approvalThresholdNoteDepthState,
    approvalThresholdReason,
    approvalThresholdWatch,
    createdFromFilter,
    createdToFilter,
    departmentFilter,
    dueState,
    fulfillmentState,
    maxApprovalThresholdGapFilter,
    maxRemainingQuantityFilter,
    maxRemainingValueFilter,
    minApprovalThresholdGapFilter,
    minRemainingQuantityFilter,
    minRemainingValueFilter,
    neededByFromFilter,
    neededByToFilter,
    priorityFilter,
    productCategoryFilter,
    productFilter,
    queueSearch,
    requesterFilter,
    slaState,
    sourceLocationFilter,
    status,
    targetDepartmentFilter,
    targetLocationFilter
  ]);

  useEffect(() => {
    setQueuePage(1);
    setBulkFulfillmentIds([]);
    setBulkFulfillmentLocationId('');
    setBulkFulfillmentNote('');
  }, [filterSignature, queuePageSize]);

  useEffect(() => {
    setBulkFulfillmentIds([]);
    setBulkFulfillmentLocationId('');
    setBulkFulfillmentNote('');
  }, [queuePage]);

  const summaryQuery = useQuery({
    queryKey: ['inventory-requisition-summary'],
    queryFn: () => apiRequest<RequisitionSummary>('/inventory-requisitions/summary?days=14')
  });

  const requisitionsQuery = useQuery({
    queryKey: ['inventory-requisitions', filterSignature, queuePage, queuePageSize],
    enabled: !queueFilterError,
    queryFn: () => {
      const params = new URLSearchParams({
        limit: String(queuePageSize + 1),
        offset: String((queuePage - 1) * queuePageSize)
      });
      const trimmedSearch = queueSearch.trim();
      const trimmedDepartment = departmentFilter.trim();
      const trimmedTargetDepartment = targetDepartmentFilter.trim();
      if (status) params.set('status', status);
      if (dueState) params.set('due_state', dueState);
      if (fulfillmentState) params.set('fulfillment_state', fulfillmentState);
      if (slaState) params.set('sla_state', slaState);
      if (ageBucket) params.set('age_bucket', ageBucket);
      if (approvalThresholdLevel) params.set('approval_threshold_level', approvalThresholdLevel);
      if (approvalThresholdReason) params.set('approval_threshold_reason', approvalThresholdReason);
      if (approvalThresholdWatch) params.set('approval_threshold_watch', approvalThresholdWatch);
      if (approvalThresholdNextLevel) params.set('approval_threshold_next_level', approvalThresholdNextLevel);
      if (approvalThresholdNoteDepthState) params.set('approval_threshold_note_depth_state', approvalThresholdNoteDepthState);
      if (minApprovalThresholdGapFilter) params.set('min_approval_threshold_value_gap', minApprovalThresholdGapFilter);
      if (maxApprovalThresholdGapFilter) params.set('max_approval_threshold_value_gap', maxApprovalThresholdGapFilter);
      if (minRemainingValueFilter) params.set('min_remaining_estimated_value', minRemainingValueFilter);
      if (maxRemainingValueFilter) params.set('max_remaining_estimated_value', maxRemainingValueFilter);
      if (minRemainingQuantityFilter) params.set('min_remaining_quantity', minRemainingQuantityFilter);
      if (maxRemainingQuantityFilter) params.set('max_remaining_quantity', maxRemainingQuantityFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      if (trimmedDepartment) params.set('requesting_department', trimmedDepartment);
      if (trimmedTargetDepartment) params.set('target_department', trimmedTargetDepartment);
      if (sourceLocationFilter) params.set('source_storage_location_id', sourceLocationFilter);
      if (targetLocationFilter) params.set('target_storage_location_id', targetLocationFilter);
      if (requesterFilter) params.set('requester_user_id', requesterFilter);
      if (neededByFromFilter) params.set('needed_by_from', neededByFromFilter);
      if (neededByToFilter) params.set('needed_by_to', neededByToFilter);
      if (createdFromFilter) params.set('created_from', createdFromFilter);
      if (createdToFilter) params.set('created_to', createdToFilter);
      if (productFilter) params.set('product_id', productFilter);
      if (productCategoryFilter) params.set('product_category', productCategoryFilter);
      if (trimmedSearch) params.set('search', trimmedSearch);
      return apiRequest<InventoryRequisition[]>(`/inventory-requisitions?${params.toString()}`);
    }
  });

  const queueRows = useMemo(
    () => (requisitionsQuery.data || []).slice(0, queuePageSize),
    [queuePageSize, requisitionsQuery.data]
  );
  const queueHasNextPage = (requisitionsQuery.data?.length || 0) > queuePageSize;
  const queueRangeStart = queueRows.length > 0 ? ((queuePage - 1) * queuePageSize) + 1 : 0;
  const queueRangeEnd = queueRows.length > 0 ? queueRangeStart + queueRows.length - 1 : 0;

  const optionsQuery = useQuery({
    queryKey: ['inventory-requisition-options'],
    queryFn: () => apiRequest<RequisitionOptions>('/inventory-requisitions/options')
  });

  const tenantDepartmentsQuery = useTenantDepartmentOptions();

  const createProductOptions = useMemo(() => optionsQuery.data?.products || [], [optionsQuery.data?.products]);
  const filterProductOptions = useMemo(() => optionsQuery.data?.filter_products || [], [optionsQuery.data?.filter_products]);
  const activeLocationOptions = useMemo(() => optionsQuery.data?.storage_locations || [], [optionsQuery.data?.storage_locations]);
  const filterLocationOptions = useMemo(() => optionsQuery.data?.filter_storage_locations || [], [optionsQuery.data?.filter_storage_locations]);
  const productCategoryOptions = useMemo(() => optionsQuery.data?.product_categories || [], [optionsQuery.data?.product_categories]);

  const productById = useMemo(() => {
    const map = new Map<string, RequisitionProductOption>();
    createProductOptions.forEach((product) => {
      map.set(product.id, product);
    });
    return map;
  }, [createProductOptions]);

  const detailQuery = useQuery({
    queryKey: ['inventory-requisition-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<InventoryRequisition>(`/inventory-requisitions/${selectedId}`)
  });

  const fulfillmentHistoryQuery = useQuery({
    queryKey: ['inventory-requisition-fulfillments', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<RequisitionFulfillment[]>(`/inventory-requisitions/${selectedId}/fulfillments`)
  });

  const activityQuery = useQuery({
    queryKey: ['inventory-requisition-activity', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => apiRequest<RequisitionActivity[]>(`/inventory-requisitions/${selectedId}/activity`)
  });

  const selected = detailQuery.data || queueRows.find((item) => item.id === selectedId) || null;

  useEffect(() => {
    if (!selected?.id || selected.id !== selectedId) return;
    const frame = window.requestAnimationFrame(() => {
      selectedRequestRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      selectedRequestRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selected?.id, selectedId]);
  const effectiveFulfillmentLocationId = fulfillmentLocationId || selected?.source_storage_location_id || '';

  const linkedReservationQuery = useQuery({
    queryKey: ['inventory-requisition-linked-reservation', selectedId],
    enabled: Boolean(selectedId) && capabilities.canViewInventoryReservations,
    queryFn: async () => {
      const rows = await apiRequest<LinkedReservationResult[]>(`/inventory-reservations?source_type=requisition&source_id=${encodeURIComponent(selectedId || '')}&limit=20&offset=0`);
      return rows.find((row) => !['fulfilled', 'released', 'expired', 'cancelled'].includes(String(row.status || '').toLowerCase())) || null;
    }
  });

  const readinessPreviewLines = useMemo(() => Object.entries(fulfillmentLines)
    .filter(([, quantity]) => quantity !== '' && Number(quantity) >= 0)
    .map(([requisition_item_id, quantity]) => ({
      requisition_item_id,
      quantity: Number(quantity),
      notes: fulfillmentLineNotes[requisition_item_id]?.trim() || null,
      serial_numbers: parseFulfillmentSerialNumbers(fulfillmentSerialNumbers[requisition_item_id])
    })), [fulfillmentLineNotes, fulfillmentLines, fulfillmentSerialNumbers]);

  const readinessQuery = useQuery({
    queryKey: ['inventory-requisition-readiness', selectedId, effectiveFulfillmentLocationId, readinessPreviewLines, fulfillAllRemaining, defaultFulfillmentNote],
    enabled: Boolean(selectedId) && ['approved', 'partially_fulfilled'].includes(String(selected?.status)),
    queryFn: () => apiMutationRequest<RequisitionReadiness>(`/inventory-requisitions/${selectedId}/readiness`, {
      method: 'POST',
      body: JSON.stringify({
        source_storage_location_id: effectiveFulfillmentLocationId || null,
        fulfill_all_remaining: fulfillAllRemaining,
        default_fulfillment_note: fulfillAllRemaining ? (defaultFulfillmentNote.trim() || null) : null,
        items: fulfillAllRemaining ? [] : readinessPreviewLines
      }),
      skipIdempotencyKey: true,
      skipMutationFeedback: true // Read-only readiness query; real fulfillment has its own success toast.
    })
  });


  const invalidateRequisitions = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['inventory-requisitions'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-options'] }),
      queryClient.invalidateQueries({ queryKey: ['tenant-department-options'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-detail'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-fulfillments'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-readiness'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-bulk-readiness'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory-requisition-activity'] }),
      queryClient.invalidateQueries({ queryKey: ['stock'] }),
      queryClient.invalidateQueries({ queryKey: ['stock-movements'] })
    ]);
  };

  const refreshRequisitionPage = async () => {
    setIsManualRefresh(true);
    try {
      await invalidateRequisitions();
    } finally {
      setIsManualRefresh(false);
    }
  };

  const saveDraftMutation = useMutation({
    mutationFn: () => apiMutationRequest<InventoryRequisition>(editingDraftId ? `/inventory-requisitions/${editingDraftId}` : '/inventory-requisitions', {
      method: editingDraftId ? 'PUT' : 'POST',
      headers: editingDraftId && editingDraftVersion != null
        ? { 'If-Match-Version': String(editingDraftVersion) }
        : undefined,
      body: JSON.stringify(buildCreatePayload(form))
    }),
    onSuccess: async (saved) => {
      setForm(emptyForm());
      setEditingDraftId(null);
      setEditingDraftVersion(null);
      selectRequisition(saved.id);
      await invalidateRequisitions();
    }
  });

  const workflowMutation = useMutation({
    mutationFn: ({ id, action, body }: { id: string; action: 'submit' | 'approve' | 'reject' | 'cancel' | 'reopen'; body?: unknown }) =>
      apiMutationRequest<InventoryRequisition>(`/inventory-requisitions/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(body || {})
      }),
    onSuccess: async (updated) => {
      selectRequisition(updated.id);
      setWorkflowNotes('');
      await invalidateRequisitions();
    }
  });

  const createLinkedReservationMutation = useMutation({
    mutationFn: ({ id, activate }: { id: string; activate: boolean }) => apiMutationRequest<LinkedReservationResult>(`/inventory-reservations/from-requisition/${id}`, {
      method: 'POST',
      body: JSON.stringify({
        activate,
        allocate: false,
        allow_partial: true,
        linkage_note: 'Protect open requisition quantity'
      })
    }),
    onSuccess: async (_reservation, variables) => {
      await Promise.all([
        invalidateRequisitions(),
        queryClient.invalidateQueries({ queryKey: ['inventory-requisition-linked-reservation', variables.id] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-reservations'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-reservations-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-reservations-source-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-reservation-conflicts'] })
      ]);
    }
  });

  const fulfillMutation = useMutation({
    mutationFn: () => {
      if (!selected?.id) throw new Error(ui("Select a requisition first."));
      const items = Object.entries(fulfillmentLines)
        .filter(([, quantity]) => quantity && Number(quantity) > 0)
        .map(([requisition_item_id, quantity]) => ({
          requisition_item_id,
          quantity: Number(quantity),
          notes: fulfillmentLineNotes[requisition_item_id]?.trim() || null,
          serial_numbers: parseFulfillmentSerialNumbers(fulfillmentSerialNumbers[requisition_item_id])
        }));

      return apiMutationRequest<{ requisition: InventoryRequisition }>(`/inventory-requisitions/${selected.id}/fulfill`, {
        method: 'POST',
        skipMutationFeedback: true, // Success is announced once by the requisitions page.
        body: JSON.stringify({
          source_storage_location_id: effectiveFulfillmentLocationId || null,
          fulfill_all_remaining: fulfillAllRemaining,
          default_fulfillment_note: fulfillAllRemaining ? (defaultFulfillmentNote.trim() || null) : null,
          items: fulfillAllRemaining ? [] : items
        })
      });
    },
    onSuccess: async (response) => {
      showTenantActionSuccess(ui('Requisition fulfilled successfully.'));
      selectRequisition(response.requisition.id);
      setFulfillmentLines({});
      setFulfillmentLineNotes({});
      setFulfillmentSerialNumbers({});
      setFulfillAllRemaining(false);
      setDefaultFulfillmentNote('');
      await invalidateRequisitions();
    }
  });

  const bulkFulfillmentMutation = useMutation({
    mutationFn: () => apiMutationRequest<BulkFulfillmentResult>('/inventory-requisitions/bulk-fulfill', {
      method: 'POST',
      skipMutationFeedback: true, // Bulk success is announced after a successful response.
      body: JSON.stringify({
        source_storage_location_id: bulkFulfillmentLocationId || null,
        fulfill_all_remaining: true,
        default_fulfillment_note: bulkFulfillmentNote.trim() || null,
        requisitions: bulkFulfillmentIds.map((requisition_id) => ({
          requisition_id,
          fulfill_all_remaining: true,
          default_fulfillment_note: bulkFulfillmentNote.trim() || null
        }))
      })
    }),
    onSuccess: async () => {
      showTenantActionSuccess(ui('Requisitions fulfilled successfully.'));
      setBulkFulfillmentIds([]);
      setBulkFulfillmentLocationId('');
      setBulkFulfillmentNote('');
      await invalidateRequisitions();
    }
  });

  const exportBulkFulfillmentResults = () => {
    const result = bulkFulfillmentMutation.data;
    if (!result?.results?.length) return;

    downloadCsv('inventory-requisition-bulk-fulfillment-results.csv', [
      [
        'Requisition #',
        'Requisition ID',
        'Status after fulfillment',
        'Fulfilled line count',
        'Fulfilled quantity total',
        'Approval threshold governed',
        'Approval threshold level',
        'Approval threshold reason',
        'Approval threshold note depth state',
        'Threshold fulfillment line note minimum length',
        'Threshold fulfillment line notes below minimum',
        'Threshold fulfillment line notes meet minimum'
      ],
      ...result.results.map((entry) => [
        entry.requisition_number || '',
        entry.requisition_id,
        entry.status || '',
        entry.fulfilled_line_count ?? '',
        entry.fulfilled_quantity_total ?? '',
        entry.approval_threshold_notes_required ? 'yes' : 'no',
        entry.approval_threshold_level || '',
        entry.approval_threshold_reason || '',
        entry.approval_threshold_note_depth_state || '',
        entry.threshold_fulfillment_line_note_min_length ?? '',
        entry.threshold_fulfillment_line_note_below_minimum_count ?? '',
        entry.threshold_fulfillment_line_notes_meet_minimum === null || entry.threshold_fulfillment_line_notes_meet_minimum === undefined
          ? ''
          : entry.threshold_fulfillment_line_notes_meet_minimum ? 'yes' : 'no'
      ])
    ]);
  };


  const exportBulkReadinessResults = () => {
    const readiness = bulkReadinessQuery.data;
    if (!readiness?.results?.length) return;

    const rows = readiness.results.flatMap((entry) => {
      const base = [
        entry.requisition_number || '',
        entry.requisition_id || '',
        entry.status || '',
        entry.ready ? 'yes' : 'no',
        entry.source_storage_location_name || '',
        entry.approval_threshold_notes_required ? 'yes' : 'no',
        entry.threshold_fulfillment_line_note_min_length ?? '',
        entry.threshold_fulfillment_line_note_below_minimum_count ?? '',
        entry.threshold_fulfillment_line_notes_meet_minimum === null || entry.threshold_fulfillment_line_notes_meet_minimum === undefined
          ? ''
          : entry.threshold_fulfillment_line_notes_meet_minimum ? 'yes' : 'no',
        (entry.blockers || []).map((blocker) => blocker.code).filter(Boolean).join('; '),
        (entry.warnings || []).map((warning) => warning.code).filter(Boolean).join('; ')
      ];

      if (!entry.lines?.length) {
        return [[...base, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']];
      }

      return entry.lines.map((line) => [
        ...base,
        line.product_name || '',
        line.product_unit || '',
        line.requested_quantity ?? '',
        line.fulfilled_quantity ?? '',
        line.remaining_quantity ?? '',
        line.preview_quantity ?? '',
        line.on_hand_quantity ?? '',
        line.reserved_quantity ?? '',
        line.available_quantity ?? '',
        line.projected_on_hand_quantity ?? '',
        line.projected_quantity ?? '',
        line.ready ? 'yes' : 'no',
        line.blocker_code || '',
        line.threshold_fulfillment_line_note_length ?? '',
        line.threshold_fulfillment_line_note_meets_minimum === null || line.threshold_fulfillment_line_note_meets_minimum === undefined
          ? ''
          : line.threshold_fulfillment_line_note_meets_minimum ? 'yes' : 'no'
      ]);
    });

    downloadCsv('inventory-requisition-bulk-readiness-results.csv', [
      [
        'Requisition #',
        'Requisition ID',
        'Status',
        'Ready',
        'Source location',
        'Approval threshold governed',
        'Threshold line note minimum length',
        'Threshold line notes below minimum',
        'Threshold line notes meet minimum',
        'Requisition blockers',
        'Requisition warnings',
        'Product',
        'Unit',
        'Requested quantity',
        'Fulfilled quantity',
        'Remaining quantity',
        'Preview quantity',
        'On-hand quantity',
        'Reserved quantity',
        'Available unreserved quantity',
        'Projected on-hand quantity',
        'Projected available quantity',
        'Line ready',
        'Line blocker',
        'Line note length',
        'Line note meets minimum'
      ],
      ...rows
    ]);
  };


  const exportQueueMutation = useMutation({
    mutationFn: async () => {
      const params = new URLSearchParams({ limit: '5000' });
      const trimmedSearch = queueSearch.trim();
      const trimmedDepartment = departmentFilter.trim();
      const trimmedTargetDepartment = targetDepartmentFilter.trim();
      if (status) params.set('status', status);
      if (dueState) params.set('due_state', dueState);
      if (fulfillmentState) params.set('fulfillment_state', fulfillmentState);
      if (slaState) params.set('sla_state', slaState);
      if (ageBucket) params.set('age_bucket', ageBucket);
      if (approvalThresholdLevel) params.set('approval_threshold_level', approvalThresholdLevel);
      if (approvalThresholdReason) params.set('approval_threshold_reason', approvalThresholdReason);
      if (approvalThresholdWatch) params.set('approval_threshold_watch', approvalThresholdWatch);
      if (approvalThresholdNextLevel) params.set('approval_threshold_next_level', approvalThresholdNextLevel);
      if (approvalThresholdNoteDepthState) params.set('approval_threshold_note_depth_state', approvalThresholdNoteDepthState);
      if (minApprovalThresholdGapFilter) params.set('min_approval_threshold_value_gap', minApprovalThresholdGapFilter);
      if (maxApprovalThresholdGapFilter) params.set('max_approval_threshold_value_gap', maxApprovalThresholdGapFilter);
      if (minRemainingValueFilter) params.set('min_remaining_estimated_value', minRemainingValueFilter);
      if (maxRemainingValueFilter) params.set('max_remaining_estimated_value', maxRemainingValueFilter);
      if (minRemainingQuantityFilter) params.set('min_remaining_quantity', minRemainingQuantityFilter);
      if (maxRemainingQuantityFilter) params.set('max_remaining_quantity', maxRemainingQuantityFilter);
      if (priorityFilter) params.set('priority', priorityFilter);
      if (trimmedDepartment) params.set('requesting_department', trimmedDepartment);
      if (trimmedTargetDepartment) params.set('target_department', trimmedTargetDepartment);
      if (sourceLocationFilter) params.set('source_storage_location_id', sourceLocationFilter);
      if (targetLocationFilter) params.set('target_storage_location_id', targetLocationFilter);
      if (requesterFilter) params.set('requester_user_id', requesterFilter);
      if (neededByFromFilter) params.set('needed_by_from', neededByFromFilter);
      if (neededByToFilter) params.set('needed_by_to', neededByToFilter);
      if (createdFromFilter) params.set('created_from', createdFromFilter);
      if (createdToFilter) params.set('created_to', createdToFilter);
      if (productFilter) params.set('product_id', productFilter);
      if (productCategoryFilter) params.set('product_category', productCategoryFilter);
      if (trimmedSearch) params.set('search', trimmedSearch);
      return apiRequest<{ rows: RequisitionExportRow[] }>(`/inventory-requisitions/export?${params.toString()}`);
    },
    onSuccess: (payload) => {
      const header = [
        'Requisition #',
        'Status',
        'Priority',
        'Requesting department',
        'Target department',
        'Source location',
        'Target location',
        'Needed by',
        'Submitted at',
        'Submitted by',
        'Approved at',
        'Approved by',
        'Approval notes',
        'Approval threshold approval note minimum length',
        'Approval threshold approval note length',
        'Approval threshold approval note meets minimum',
        'Rejected at',
        'Rejected by',
        'Rejection reason',
        'Approval threshold rejection reason minimum length',
        'Approval threshold rejection reason length',
        'Approval threshold rejection reason meets minimum',
        'Cancelled at',
        'Cancelled by',
        'Cancellation reason',
        'Approval threshold cancellation reason minimum length',
        'Approval threshold cancellation reason length',
        'Approval threshold cancellation reason meets minimum',
        'Last fulfilled at',
        'Last fulfilled by',
        'SLA state',
        'Approval age days',
        'Fulfillment age days',
        'Needed-by overdue days',
        'Urgent age hours',
        'Partial fulfillment state',
        'Partial fulfillment age days',
        'Approval threshold level',
        'Approval threshold reason',
        'Approval threshold next level',
        'Approval threshold value gap',
        'Approval threshold notes required',
        'Approval threshold note minimum length',
        'Approval threshold requisition note minimum length',
        'Approval threshold requisition note length',
        'Approval threshold requisition note meets minimum',
        'Approval threshold action requirements',
        'Approval threshold line note minimum length',
        'Approval threshold line note length',
        'Approval threshold line note meets minimum',
        'Created at',
        'Created by',
        'Product',
        'Category',
        'Unit',
        'Currency',
        'Standard unit cost',
        'Requested estimated value',
        'Remaining estimated value',
        'Requested quantity',
        'Fulfilled quantity',
        'Remaining quantity',
        'Line notes',
        'Requisition notes'
      ];
      const rows = payload.rows.map((row) => [
        row.requisition_number,
        row.status,
        row.priority,
        row.requesting_department,
        row.target_department || '',
        row.source_storage_location_name || '',
        row.target_storage_location_name || '',
        row.needed_by || '',
        row.submitted_at || '',
        row.submitted_by_user_name || '',
        row.approved_at || '',
        row.approved_by_user_name || '',
        row.approval_notes || '',
        row.approval_threshold_approval_note_min_length ?? '',
        row.approval_threshold_approval_note_length ?? '',
        row.approval_threshold_approval_note_meets_minimum === undefined || row.approval_threshold_approval_note_meets_minimum === null
          ? ''
          : row.approval_threshold_approval_note_meets_minimum
            ? 'Yes'
            : 'No',
        row.rejected_at || '',
        row.rejected_by_user_name || '',
        row.rejection_reason || '',
        row.approval_threshold_rejection_reason_min_length ?? '',
        row.approval_threshold_rejection_reason_length ?? '',
        row.approval_threshold_rejection_reason_meets_minimum === undefined || row.approval_threshold_rejection_reason_meets_minimum === null
          ? ''
          : row.approval_threshold_rejection_reason_meets_minimum
            ? 'Yes'
            : 'No',
        row.cancelled_at || '',
        row.cancelled_by_user_name || '',
        row.cancellation_reason || '',
        row.approval_threshold_cancellation_reason_min_length ?? '',
        row.approval_threshold_cancellation_reason_length ?? '',
        row.approval_threshold_cancellation_reason_meets_minimum === undefined || row.approval_threshold_cancellation_reason_meets_minimum === null
          ? ''
          : row.approval_threshold_cancellation_reason_meets_minimum
            ? 'Yes'
            : 'No',
        row.last_fulfilled_at || '',
        row.last_fulfilled_by_user_name || '',
        row.sla_state || '',
        row.approval_age_days ?? '',
        row.fulfillment_age_days ?? '',
        row.needed_by_overdue_days ?? '',
        row.urgent_age_hours ?? '',
        row.partial_fulfillment_state || '',
        row.partial_fulfillment_age_days ?? '',
        row.approval_threshold_level || '',
        row.approval_threshold_reason || '',
        row.approval_threshold_next_level || '',
        row.approval_threshold_value_gap ?? '',
        row.approval_threshold_notes_required ? 'Yes' : 'No',
        row.approval_threshold_note_min_length ?? '',
        row.approval_threshold_requisition_note_min_length ?? '',
        row.approval_threshold_requisition_note_length ?? '',
        row.approval_threshold_requisition_note_meets_minimum === undefined || row.approval_threshold_requisition_note_meets_minimum === null
          ? ''
          : row.approval_threshold_requisition_note_meets_minimum
            ? 'Yes'
            : 'No',
        row.approval_threshold_action_requirements || '',
        row.approval_threshold_line_note_min_length ?? '',
        row.approval_threshold_line_note_length ?? '',
        row.approval_threshold_line_note_meets_minimum === undefined || row.approval_threshold_line_note_meets_minimum === null
          ? ''
          : row.approval_threshold_line_note_meets_minimum
            ? 'Yes'
            : 'No',
        row.created_at || '',
        row.created_by_user_name || '',
        row.product_name,
        row.product_category || '',
        row.product_unit || '',
        getActiveTenantCurrency(),
        row.standard_unit_cost ?? '',
        row.requested_estimated_value ?? '',
        row.remaining_estimated_value ?? '',
        row.requested_quantity,
        row.fulfilled_quantity,
        row.remaining_quantity,
        row.line_notes || '',
        row.requisition_notes || ''
      ]);

      downloadCsv('inventory-requisition-queue.csv', [header, ...rows]);
    }
  });


  const commentMutation = useMutation({
    mutationFn: () => {
      if (!selected?.id) throw new Error(ui("Select a requisition first."));
      return apiMutationRequest<{ requisition: InventoryRequisition }>(`/inventory-requisitions/${selected.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ comment: activityComment.trim() })
      });
    },
    onSuccess: async (response) => {
      selectRequisition(response.requisition.id);
      setActivityComment('');
      await invalidateRequisitions();
    }
  });

  const addFormLine = () => {
    setForm((current) => ({
      ...current,
      items: [...current.items, { product_id: '', requested_quantity: '', uom_code: '', notes: '' }]
    }));
  };

  const updateFormLine = (index: number, field: keyof RequisitionFormItem, value: string) => {
    setForm((current) => ({
      ...current,
      items: current.items.map((item, itemIndex) => (itemIndex === index ? { ...item, [field]: value } : item))
    }));
  };

  const removeFormLine = (index: number) => {
    setForm((current) => ({
      ...current,
      items: current.items.length === 1 ? current.items : current.items.filter((_, itemIndex) => itemIndex !== index)
    }));
  };

  const toggleBulkFulfillmentSelection = (requisitionId: string) => {
    setBulkFulfillmentIds((current) => current.includes(requisitionId)
      ? current.filter((id) => id !== requisitionId)
      : [...current, requisitionId]);
  };

  const clearBulkFulfillmentSelection = () => {
    setBulkFulfillmentIds([]);
    setBulkFulfillmentLocationId('');
    setBulkFulfillmentNote('');
  };

  const handleSaveDraft = (event: FormEvent) => {
    event.preventDefault();
    saveDraftMutation.mutate();
  };

  const loadSelectedDraftForEditing = () => {
    if (!selected || selected.status !== 'draft' || selected.version == null) return;
    setForm(formFromRequisition(selected));
    setEditingDraftId(selected.id);
    setEditingDraftVersion(selected.version);
    scrollToFormSection('inventory-requisition-form');
  };

  const cancelDraftEditing = () => {
    setForm(emptyForm());
    setEditingDraftId(null);
    setEditingDraftVersion(null);
  };

  const runWorkflow = (action: 'submit' | 'approve' | 'reject' | 'cancel' | 'reopen') => {
    if (!selected?.id) return;
    const body = action === 'submit'
      ? {}
      : action === 'approve'
        ? { notes: workflowNotes.trim() || null }
        : { reason: workflowNotes.trim() };
    workflowMutation.mutate({ id: selected.id, action, body });
  };

  const filtersActive = Boolean(status || dueState || fulfillmentState || slaState || ageBucket || approvalThresholdLevel || approvalThresholdReason || approvalThresholdWatch || approvalThresholdNextLevel || approvalThresholdNoteDepthState || minApprovalThresholdGapFilter || maxApprovalThresholdGapFilter || minRemainingValueFilter || maxRemainingValueFilter || minRemainingQuantityFilter || maxRemainingQuantityFilter || priorityFilter || departmentFilter || targetDepartmentFilter || sourceLocationFilter || targetLocationFilter || requesterFilter || neededByFromFilter || neededByToFilter || createdFromFilter || createdToFilter || productFilter || productCategoryFilter || queueSearch);

  const clearQueueFilters = () => {
    setStatus('');
    setDueState('');
    setFulfillmentState('');
    setSlaState('');
    setAgeBucket('');
    setApprovalThresholdLevel('');
    setApprovalThresholdReason('');
    setApprovalThresholdWatch('');
    setApprovalThresholdNextLevel('');
    setApprovalThresholdNoteDepthState('');
    setMinApprovalThresholdGapFilter('');
    setMaxApprovalThresholdGapFilter('');
    setMinRemainingValueFilter('');
    setMaxRemainingValueFilter('');
    setMinRemainingQuantityFilter('');
    setMaxRemainingQuantityFilter('');
    setPriorityFilter('');
    setDepartmentFilter('');
    setTargetDepartmentFilter('');
    setSourceLocationFilter('');
    setTargetLocationFilter('');
    setRequesterFilter('');
    setNeededByFromFilter('');
    setNeededByToFilter('');
    setCreatedFromFilter('');
    setCreatedToFilter('');
    setProductFilter('');
    setProductCategoryFilter('');
    setQueueSearch('');
  };

  const visibleBulkFulfillmentIds = useMemo(() => new Set(queueRows.map((item) => item.id)), [queueRows]);
  const bulkSelectedRequisitions = useMemo(() => queueRows.filter((item) => bulkFulfillmentIds.includes(item.id)), [bulkFulfillmentIds, queueRows]);
  const bulkEligibleRequisitions = bulkSelectedRequisitions.filter((item) => ['approved', 'partially_fulfilled'].includes(String(item.status)));
  const bulkIneligibleCount = bulkSelectedRequisitions.length - bulkEligibleRequisitions.length;
  const bulkThresholdGoverned = bulkEligibleRequisitions.some((item) => requiresApprovalThresholdNotes(item));
  const bulkApprovalThresholdNoteMinLength = bulkEligibleRequisitions.reduce((max, item) => Math.max(max, getApprovalThresholdNoteMinLength(item)), APPROVAL_THRESHOLD_NOTE_MIN_LENGTH);
  const bulkFulfillmentNoteLength = bulkFulfillmentNote.trim().length;
  const bulkFulfillmentNoteMeetsThreshold = !bulkThresholdGoverned || bulkFulfillmentNoteLength >= bulkApprovalThresholdNoteMinLength;
  const bulkEligibleRequisitionIds = bulkEligibleRequisitions.map((item) => item.id);
  const bulkReadinessQuery = useQuery({
    queryKey: ['inventory-requisition-bulk-readiness', bulkEligibleRequisitionIds, bulkFulfillmentLocationId, bulkFulfillmentNote],
    enabled: capabilities.canFulfillInventoryRequisitions
      && bulkEligibleRequisitions.length > 0
      && bulkIneligibleCount === 0
      && bulkFulfillmentNoteMeetsThreshold,
    queryFn: () => apiMutationRequest<BulkRequisitionReadiness>('/inventory-requisitions/bulk-readiness', {
      method: 'POST',
      body: JSON.stringify({
        source_storage_location_id: bulkFulfillmentLocationId || null,
        fulfill_all_remaining: true,
        default_fulfillment_note: bulkFulfillmentNote.trim() || null,
        requisitions: bulkEligibleRequisitions.map((item) => ({
          requisition_id: item.id,
          fulfill_all_remaining: true,
          default_fulfillment_note: bulkFulfillmentNote.trim() || null
        }))
      }),
      skipIdempotencyKey: true,
      skipMutationFeedback: true // Read-only readiness query; real fulfillment has its own success toast.
    })
  });
  const bulkReadinessBlocksFulfillment = bulkReadinessQuery.data?.ready === false;
  const canBulkFulfill = capabilities.canFulfillInventoryRequisitions
    && bulkEligibleRequisitions.length > 0
    && bulkIneligibleCount === 0
    && bulkFulfillmentNoteMeetsThreshold
    && !bulkReadinessBlocksFulfillment
    && !bulkReadinessQuery.isFetching;

  const approvalThresholdNotesRequired = requiresApprovalThresholdNotes(selected);
  const selectedApprovalThresholdNoteMinLength = getApprovalThresholdNoteMinLength(selected);
  const draftApprovalThresholdEstimate = useMemo(() => estimateDraftApprovalThreshold(form, productById), [form, productById]);
  const draftFormThresholdGoverned = draftApprovalThresholdEstimate.approval_threshold_level !== 'standard';
  const draftSaveThresholdGoverned = Boolean((editingDraftId && selected?.id === editingDraftId && approvalThresholdNotesRequired) || draftFormThresholdGoverned);
  const draftSaveThresholdLevel = draftFormThresholdGoverned ? draftApprovalThresholdEstimate.approval_threshold_level : selected?.approval_threshold_level;
  const draftSaveThresholdReason = draftFormThresholdGoverned ? draftApprovalThresholdEstimate.approval_threshold_reason : selected?.approval_threshold_reason;
  const draftSaveThresholdNoteMinLength = editingDraftId && selected?.id === editingDraftId ? selectedApprovalThresholdNoteMinLength : APPROVAL_THRESHOLD_NOTE_MIN_LENGTH;
  const editedDraftNotesLength = form.notes.trim().length;
  const editedDraftNotesMeetThresholdDepth = editedDraftNotesLength >= draftSaveThresholdNoteMinLength;
  const editedDraftLineNoteDepths = form.items
    .filter((item) => item.product_id && item.requested_quantity)
    .map((item) => item.notes.trim().length);
  const editedDraftLineNotesBelowMinimumCount = editedDraftLineNoteDepths.filter((noteLength) => noteLength < draftSaveThresholdNoteMinLength).length;
  const editedDraftLineNotesMeetThresholdDepth = editedDraftLineNoteDepths.length > 0 && editedDraftLineNotesBelowMinimumCount === 0;
  const draftNotesMeetThresholdDepth = (selected?.notes?.trim().length || 0) >= selectedApprovalThresholdNoteMinLength;
  const selectedDraftLineNoteDepths = (selected?.items || []).map((item) => {
    if (item.approval_threshold_line_note_meets_minimum !== undefined && item.approval_threshold_line_note_meets_minimum !== null) {
      return item.approval_threshold_line_note_meets_minimum ? selectedApprovalThresholdNoteMinLength : 0;
    }
    return (item.notes?.trim().length || 0);
  });
  const selectedDraftLineNotesBelowMinimumCount = selectedDraftLineNoteDepths.filter((noteLength) => noteLength < selectedApprovalThresholdNoteMinLength).length;
  const selectedDraftLineNotesMeetThresholdDepth = selectedDraftLineNoteDepths.length > 0 && selectedDraftLineNotesBelowMinimumCount === 0;
  const draftProductIds = form.items.map((item) => item.product_id).filter(Boolean);
  const draftHasDuplicateProducts = new Set(draftProductIds).size !== draftProductIds.length;
  const draftHasStarted = Boolean(
    editingDraftId
    || form.requesting_department.trim()
    || form.target_department.trim()
    || form.source_storage_location_id
    || form.target_storage_location_id
    || form.needed_by
    || form.notes.trim()
    || form.items.some((item) => item.product_id || item.requested_quantity || item.notes.trim())
  );
  const draftItemsValid = form.items.length > 0 && form.items.every((item) => {
    const quantity = Number(item.requested_quantity);
    return Boolean(item.product_id) && Number.isFinite(quantity) && quantity > 0;
  });
  const draftDepartmentValid = Boolean(form.requesting_department.trim());
  const canManageSelectedDraftByOwnership = Boolean(
    selected
      && (
        capabilities.canCancelAnyInventoryRequisitions
        || (currentUserId && selected.created_by_user_id === currentUserId)
      )
  );
  const canSaveDraft = capabilities.canCreateInventoryRequisitions
    && (!editingDraftId || canManageSelectedDraftByOwnership)
    && draftDepartmentValid
    && draftItemsValid
    && !draftHasDuplicateProducts
    && (!draftSaveThresholdGoverned || (editedDraftNotesMeetThresholdDepth && editedDraftLineNotesMeetThresholdDepth));
  const canSubmit = selected?.status === 'draft' && capabilities.canSubmitInventoryRequisitions && canManageSelectedDraftByOwnership && (!approvalThresholdNotesRequired || (draftNotesMeetThresholdDepth && selectedDraftLineNotesMeetThresholdDepth));
  const workflowNotesLength = workflowNotes.trim().length;
  const workflowNotesMeetThresholdDepth = workflowNotesLength >= selectedApprovalThresholdNoteMinLength;
  const selectedFulfillmentLineEntries = Object.entries(fulfillmentLines).filter(([, quantity]) => quantity && Number(quantity) > 0);
  const selectedFulfillmentLineCount = selectedFulfillmentLineEntries.length;
  const defaultFulfillmentNoteLength = defaultFulfillmentNote.trim().length;
  const fulfillmentThresholdLinesMeetNoteDepth = fulfillAllRemaining
    ? (!approvalThresholdNotesRequired || defaultFulfillmentNoteLength >= selectedApprovalThresholdNoteMinLength)
    : selectedFulfillmentLineEntries.every(([requisitionItemId]) => !approvalThresholdNotesRequired || (fulfillmentLineNotes[requisitionItemId]?.trim().length || 0) >= selectedApprovalThresholdNoteMinLength);
  const canApprove = selected?.status === 'submitted' && capabilities.canApproveInventoryRequisitions && (!approvalThresholdNotesRequired || workflowNotesMeetThresholdDepth);
  const canReject = selected?.status === 'submitted' && capabilities.canApproveInventoryRequisitions && (!approvalThresholdNotesRequired || workflowNotesMeetThresholdDepth);
  const canCancelSelectedByOwnership = Boolean(
    selected
    && (
      capabilities.canCancelAnyInventoryRequisitions
      || (capabilities.canCancelOwnInventoryRequisitions && currentUserId && selected.created_by_user_id === currentUserId)
    )
  );
  const canCancel = ['draft', 'submitted', 'approved'].includes(String(selected?.status)) && canCancelSelectedByOwnership && (!approvalThresholdNotesRequired || workflowNotesMeetThresholdDepth);
  const canReopenSelected = Boolean(
    selected
      && capabilities.canCreateInventoryRequisitions
      && (
        capabilities.canCancelAnyInventoryRequisitions
        || (currentUserId && selected.created_by_user_id === currentUserId)
      )
  );
  const canReopen = ['rejected', 'cancelled'].includes(String(selected?.status)) && canReopenSelected && (!approvalThresholdNotesRequired || workflowNotesMeetThresholdDepth);
  const mutationLinkedReservation = createLinkedReservationMutation.data
    && createLinkedReservationMutation.variables?.id === selected?.id
    ? createLinkedReservationMutation.data
    : null;
  const linkedReservation = linkedReservationQuery.data || mutationLinkedReservation || null;
  const canCreateLinkedReservation = Boolean(
    selected
      && capabilities.canCreateInventoryReservations
      && ['submitted', 'approved', 'partially_fulfilled'].includes(String(selected.status))
      && (capabilities.canCancelAnyInventoryRequisitions || (currentUserId && selected.created_by_user_id === currentUserId))
      && !linkedReservation
      && !(capabilities.canViewInventoryReservations && linkedReservationQuery.isFetching)
  );
  const canFulfill = ['approved', 'partially_fulfilled'].includes(String(selected?.status)) && capabilities.canFulfillInventoryRequisitions;
  const showFulfillmentEditor = canFulfill && Boolean(selected?.items?.some((item) =>
    Number(item.remaining_quantity ?? (Number(item.requested_quantity) - Number(item.fulfilled_quantity))) > 0
  ));
  const selectedStatus = String(selected?.status || '');
  const showSubmitAction = selectedStatus === 'draft' && capabilities.canSubmitInventoryRequisitions && canManageSelectedDraftByOwnership;
  const showApproveAction = selectedStatus === 'submitted' && capabilities.canApproveInventoryRequisitions;
  const showRejectAction = selectedStatus === 'submitted' && capabilities.canApproveInventoryRequisitions;
  const showCancelAction = ['draft', 'submitted', 'approved'].includes(selectedStatus) && canCancelSelectedByOwnership;
  const showReopenAction = ['rejected', 'cancelled'].includes(selectedStatus) && canReopenSelected;
  const showWorkflowActions = showSubmitAction || showApproveAction || showRejectAction || showCancelAction || showReopenAction;
  const approvalThresholdApiRequirements = Array.isArray(selected?.approval_threshold_action_requirements)
    ? selected.approval_threshold_action_requirements.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  const approvalThresholdGovernanceRequirements = approvalThresholdNotesRequired
    ? [
        ...approvalThresholdApiRequirements,
        selected?.status === 'draft'
          ? `${ui('Draft notes must be at least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters before submission')} (${formatNumber(selected?.notes?.trim().length || 0)}/${formatNumber(selectedApprovalThresholdNoteMinLength)}).`
          : null,
        ['submitted', 'approved', 'rejected', 'cancelled'].includes(String(selected?.status))
          ? `${ui('Workflow note/reason must be at least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters for approve, reject, cancel, or reopen actions')} (${formatNumber(workflowNotesLength)}/${formatNumber(selectedApprovalThresholdNoteMinLength)}).`
          : null,
        fulfillAllRemaining
          ? `${ui('Default all-remaining fulfillment note must be at least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters')} (${formatNumber(defaultFulfillmentNoteLength)}/${formatNumber(selectedApprovalThresholdNoteMinLength)}).`
          : selectedFulfillmentLineCount > 0
            ? `${ui('Each selected fulfillment line must include a note of at least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters')}.`
            : null
      ].filter((item): item is string => Boolean(item))
    : [];
  const queryError = summaryQuery.error || requisitionsQuery.error || optionsQuery.error || detailQuery.error || fulfillmentHistoryQuery.error || activityQuery.error || readinessQuery.error;
  const mutationError = saveDraftMutation.error || workflowMutation.error || createLinkedReservationMutation.error || fulfillMutation.error || bulkFulfillmentMutation.error || bulkReadinessQuery.error || commentMutation.error;

  return (
    <div className="io-operational-page io-requisitions-page io-workspace-page" style={styles.page}>
      <OperationalWorkspaceHero
        iconPath="/inventory-requisitions"
        eyebrow={ui("Requisition operations")}
        title={ui("Internal stock requests")}
        description={ui("Create, approve, and fulfill internal stock requests while protecting reservation commitments and preserving an auditable stock trail.")}
        meta={
          undefined /*
            v3.49.107 — Tenant simplification. Title-area info pills intentionally hidden.
            Previous rendering preserved for easy restoration:
            <>
                      <OperationalWorkspaceMetaPill>{ui("Tenant-scoped")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{ui("Reservation-aware fulfillment")}</OperationalWorkspaceMetaPill>
                      <OperationalWorkspaceMetaPill>{capabilities.canFulfillInventoryRequisitions ? ui('Fulfillment access') : capabilities.canApproveInventoryRequisitions ? ui('Approval access') : capabilities.canCreateInventoryRequisitions ? ui('Request creation access') : ui('Review-only access')}</OperationalWorkspaceMetaPill>
                    </>
          */
        }
        aside={
          <div style={styles.inlineActions}>
            <button
              type="button"
              style={styles.secondaryButton}
              disabled={isManualRefresh}
              onClick={refreshRequisitionPage}
            >
              {isManualRefresh ? ui('Refreshing…') : ui('Refresh page')}
            </button>
            {(summaryQuery.isFetching || requisitionsQuery.isFetching || optionsQuery.isFetching || detailQuery.isFetching) && (
              <span style={styles.muted}>{ui("Refreshing current data…")}</span>
            )}
          </div>
        }
      />

      <OperationalWorkspaceStats ariaLabel={ui("Requisition summary")}>
        <OperationalWorkspaceStatCard
          label={ui("Open requests")}
          value={formatNumber(summaryQuery.data?.open_request_count)}
          helper={ui("Requests still moving through the workflow")}
          iconPath="/inventory-requisitions"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Units remaining")}
          value={formatNumber(summaryQuery.data?.open_remaining_quantity)}
          helper={ui("Outstanding quantity across open requests")}
          iconPath="/stock"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Action needed")}
          value={formatNumber(summaryQuery.data?.actionable_count)}
          helper={ui("Requests needing workflow attention")}
          tone={Number(summaryQuery.data?.actionable_count || 0) > 0 ? 'warn' : 'good'}
          iconPath="/alerts"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Overdue")}
          value={formatNumber(summaryQuery.data?.overdue_count)}
          helper={ui("Open requests past their needed-by date")}
          tone={Number(summaryQuery.data?.overdue_count || 0) > 0 ? 'danger' : 'good'}
          iconPath="/alerts"
          loading={summaryQuery.isLoading}
        />
        <OperationalWorkspaceStatCard
          label={ui("Urgent")}
          value={formatNumber(summaryQuery.data?.urgent_open_count)}
          helper={ui("Open requests marked urgent")}
          tone={Number(summaryQuery.data?.urgent_open_count || 0) > 0 ? 'warn' : 'good'}
          iconPath="/inventory-requisitions"
          loading={summaryQuery.isLoading}
        />
      </OperationalWorkspaceStats>

      {queryError && <div style={styles.errorBox}>{ui("Some requisition data could not be loaded:")} {errorMessage(queryError, ui)}</div>}
      {mutationError && <div style={styles.errorBox}>{errorMessage(mutationError, ui)}</div>}
      {bulkFulfillmentMutation.data && (
        <div style={styles.successBox}>
          <div>
            {ui("Bulk fulfillment recorded:")} {formatNumber(bulkFulfillmentMutation.data.requisition_count)} {ui("request(s),")} {formatNumber(bulkFulfillmentMutation.data.fulfilled_line_count)} {ui("line(s),")} {formatNumber(bulkFulfillmentMutation.data.fulfilled_quantity_total)} {ui("total units.")}
            {bulkFulfillmentMutation.data.approval_threshold_governed_requisition_count !== undefined && (
              <> {ui("Threshold-governed:")} {formatNumber(bulkFulfillmentMutation.data.approval_threshold_governed_requisition_count)} {ui("· below-minimum line notes:")} {formatNumber(bulkFulfillmentMutation.data.threshold_fulfillment_line_note_below_minimum_count)}.</>
            )}
          </div>
          {bulkFulfillmentMutation.data.results?.length ? (
            <div style={styles.bulkResultList}>
              <div style={styles.lineHeader}>
                <span style={styles.muted}>{ui("Bulk fulfillment result rows are available for governance review.")}</span>
                <button type="button" style={styles.secondaryButton} onClick={exportBulkFulfillmentResults} data-tenant-file-action="true">{ui("Export result CSV")}</button>
              </div>
              {bulkFulfillmentMutation.data.results.slice(0, 8).map((result) => (
                <div key={result.requisition_id} style={styles.bulkResultRow}>
                  <strong>{result.requisition_number || result.requisition_id}</strong>
                  <span>{formatNumber(result.fulfilled_line_count)} {ui("line(s) ·")} {formatNumber(result.fulfilled_quantity_total)} {ui("units ·")} {humanizeCode(result.status || 'updated')}</span>
                  {result.approval_threshold_notes_required && (
                    <span>{ui("Threshold")} {result.approval_threshold_level ? approvalThresholdLabel(result.approval_threshold_level) : ui('Governed')} {ui("· note depth")} {result.approval_threshold_note_depth_state ? humanizeCode(result.approval_threshold_note_depth_state) : ui('Tracked')} {ui("· below-minimum fulfillment notes")} {formatNumber(result.threshold_fulfillment_line_note_below_minimum_count)}</span>
                  )}
                </div>
              ))}
              {bulkFulfillmentMutation.data.results.length > 8 && (
                <span style={styles.muted}>+{formatNumber(bulkFulfillmentMutation.data.results.length - 8)} {ui("more result(s)")}</span>
              )}
            </div>
          ) : null}
        </div>
      )}

      <details style={styles.analyticsDetails}>
        <summary style={styles.analyticsSummary}>
          <OperationalSectionHeader
            iconPath="/insights"
            title={ui("Planning and governance analysis")}
            description={ui("Demand, approvals, value, backlog, and SLA breakdowns")}
          />
        </summary>
        <p style={styles.analyticsIntro}>{ui("Open this section when you need management analysis. Day-to-day request creation, approval, and fulfillment remain directly below.")}</p>
        <section style={styles.summaryGrid}>
        <div style={styles.card}>
          <div style={styles.lineHeader}>
            <h3 style={styles.sectionTitle}>{ui("Demand summary")}</h3>
            <span style={styles.muted}>{ui("Next")} {formatNumber(summaryQuery.data?.due_window_days || 14)} {ui("days")}</span>
          </div>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.due_soon_count)}</strong><br /><span style={styles.muted}>{ui("Due soon")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.status_counts?.submitted?.count)}</strong><br /><span style={styles.muted}>{ui("Submitted")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.status_counts?.approved?.count)}</strong><br /><span style={styles.muted}>{ui("Approved")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.status_counts?.partially_fulfilled?.count)}</strong><br /><span style={styles.muted}>{ui("Partial")}</span></div>
          </div>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Top open departments")}</h3>
          {summaryQuery.data?.top_departments?.length ? summaryQuery.data.top_departments.slice(0, 4).map((department) => (
            <div key={department.requesting_department} style={styles.departmentRow}>
              <span>{department.requesting_department}</span>
              <strong>{formatNumber(department.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open department demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Top requested products")}</h3>
          {summaryQuery.data?.top_products?.length ? summaryQuery.data.top_products.slice(0, 4).map((product) => (
            <div key={product.product_id} style={styles.departmentRow}>
              <span>{product.product_name}<br /><span style={styles.muted}>{product.product_unit || product.product_category || '-'}</span></span>
              <strong>{formatNumber(product.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open product demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Product category demand")}</h3>
          {summaryQuery.data?.top_product_categories?.length ? summaryQuery.data.top_product_categories.slice(0, 4).map((category) => (
            <div key={category.product_category} style={styles.departmentRow}>
              <span>{category.product_category}<br /><span style={styles.muted}>{formatNumber(category.product_count)} {ui("products ·")} {formatNumber(category.request_count)} {ui("open requests")}</span></span>
              <strong>{formatNumber(category.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open category demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Top target departments")}</h3>
          {summaryQuery.data?.top_target_departments?.length ? summaryQuery.data.top_target_departments.slice(0, 4).map((department) => (
            <div key={department.target_department} style={styles.departmentRow}>
              <span>{department.target_department}<br /><span style={styles.muted}>{formatNumber(department.request_count)} {ui("open requests")}</span></span>
              <strong>{formatNumber(department.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open target demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Source location demand")}</h3>
          {summaryQuery.data?.top_source_locations?.length ? summaryQuery.data.top_source_locations.slice(0, 4).map((location) => (
            <div key={location.source_storage_location_id || location.source_storage_location_name} style={styles.departmentRow}>
              <span>{location.source_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.request_count)} {ui("open requests")}</span></span>
              <strong>{formatNumber(location.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open source-location demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Target location demand")}</h3>
          {summaryQuery.data?.top_target_locations?.length ? summaryQuery.data.top_target_locations.slice(0, 4).map((location) => (
            <div key={location.target_storage_location_id || location.target_storage_location_name} style={styles.departmentRow}>
              <span>{location.target_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.request_count)} {ui("open requests")}</span></span>
              <strong>{formatNumber(location.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open target-location demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Top requesters")}</h3>
          {summaryQuery.data?.top_requesters?.length ? summaryQuery.data.top_requesters.slice(0, 4).map((requester) => (
            <div key={requester.requester_user_id || requester.requester_user_name} style={styles.departmentRow}>
              <span>{requester.requester_user_name}<br /><span style={styles.muted}>{formatNumber(requester.request_count)} {ui("open requests")}</span></span>
              <strong>{formatNumber(requester.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open requester demand.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval queue")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.approval_queue?.pending_count)}</strong><br /><span style={styles.muted}>{ui("Pending")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.approval_queue?.urgent_count)}</strong><br /><span style={styles.muted}>{ui("Urgent")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.approval_queue?.overdue_count)}</strong><br /><span style={styles.muted}>{ui("Overdue")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.approval_queue?.due_soon_count)}</strong><br /><span style={styles.muted}>{ui("Due soon")}</span></div>
          </div>
          <p style={styles.muted}>{ui("Average pending age:")} {formatNumber(summaryQuery.data?.approval_queue?.average_pending_age_days)} {ui("days · Oldest:")} {formatNumber(summaryQuery.data?.approval_queue?.oldest_pending_age_days)} {ui("days")}</p>
          <p style={styles.muted}>{ui("Pending value:")} {formatMoney(summaryQuery.data?.approval_queue?.pending_remaining_estimated_value_total)} {ui("· Urgent value:")} {formatMoney(summaryQuery.data?.approval_queue?.urgent_remaining_estimated_value_total)} {ui("· Overdue value:")} {formatMoney(summaryQuery.data?.approval_queue?.overdue_remaining_estimated_value_total)}</p>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval threshold exposure")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.approval_threshold_exposure?.elevated_approval_count)}</strong><br /><span style={styles.muted}>{ui("Elevated approvals")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.approval_threshold_exposure?.high_value_count)}</strong><br /><span style={styles.muted}>{ui("Value ≥")} {formatMoney(summaryQuery.data?.approval_threshold_exposure?.high_value_threshold || 1000)}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.approval_threshold_exposure?.executive_value_count)}</strong><br /><span style={styles.muted}>{ui("Value ≥")} {formatMoney(summaryQuery.data?.approval_threshold_exposure?.executive_value_threshold || 5000)}</span></div>
            <div><strong>{formatMoney(summaryQuery.data?.approval_threshold_exposure?.largest_pending_remaining_estimated_value)}</strong><br /><span style={styles.muted}>{ui("Largest pending value")}</span></div>
          </div>
          <p style={styles.muted}>{ui("Elevated value:")} {formatMoney(summaryQuery.data?.approval_threshold_exposure?.elevated_remaining_estimated_value_total)} {ui("· High priority:")} {formatNumber(summaryQuery.data?.approval_threshold_exposure?.high_priority_count)} {ui("· Urgent:")} {formatNumber(summaryQuery.data?.approval_threshold_exposure?.urgent_count)} {ui("· Overdue:")} {formatNumber(summaryQuery.data?.approval_threshold_exposure?.overdue_count)}</p>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval threshold watchlist")}</h3>
          {summaryQuery.data?.approval_threshold_near_miss ? (
            <>
              <div style={styles.statsGrid}>
                <div><strong>{formatNumber(summaryQuery.data.approval_threshold_near_miss.near_high_value_count)}</strong><br /><span style={styles.muted}>{ui("Near high-value floor ≥")} {formatNumber(summaryQuery.data.approval_threshold_near_miss.high_value_watch_floor)}</span></div>
                <div><strong>{formatNumber(summaryQuery.data.approval_threshold_near_miss.near_executive_value_count)}</strong><br /><span style={styles.muted}>{ui("Near executive floor ≥")} {formatNumber(summaryQuery.data.approval_threshold_near_miss.executive_value_watch_floor)}</span></div>
                <div><strong>{formatNumber(summaryQuery.data.approval_threshold_near_miss.overdue_near_threshold_count)}</strong><br /><span style={styles.muted}>{ui("Overdue near-threshold")}</span></div>
                <div><strong>{formatMoney(summaryQuery.data.approval_threshold_near_miss.largest_near_threshold_value)}</strong><br /><span style={styles.muted}>{ui("Largest near threshold")}</span></div>
              </div>
              <p style={styles.muted}>{ui("Near high-value total:")} {formatMoney(summaryQuery.data.approval_threshold_near_miss.near_high_value_total)} {ui("· Near executive total:")} {formatMoney(summaryQuery.data.approval_threshold_near_miss.near_executive_value_total)}</p>
            </>
          ) : <p style={styles.muted}>{ui("No approval threshold watchlist data.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by reason")}</h3>
          {summaryQuery.data?.approval_threshold_by_reason?.length ? summaryQuery.data.approval_threshold_by_reason.map((reason) => (
            <div key={reason.approval_threshold_reason} style={styles.departmentRow}>
              <span>{approvalThresholdReasonLabel(reason.approval_threshold_reason)}<br /><span style={styles.muted}>{formatNumber(reason.pending_count)} {ui("pending ·")} {formatNumber(reason.urgent_count)} {ui("urgent ·")} {formatNumber(reason.high_value_count)} {ui("high value ·")} {formatNumber(reason.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(reason.pending_remaining_estimated_value_total)} {ui("pending value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by reason.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by level")}</h3>
          {summaryQuery.data?.approval_threshold_by_level?.length ? summaryQuery.data.approval_threshold_by_level.map((level) => (
            <div key={level.approval_threshold_level} style={styles.departmentRow}>
              <span>{approvalThresholdLabel(level.approval_threshold_level)}<br /><span style={styles.muted}>{formatNumber(level.pending_count)} {ui("pending ·")} {formatNumber(level.urgent_count)} {ui("urgent ·")} {formatNumber(level.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(level.pending_remaining_estimated_value_total)} {ui("pending value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No approval threshold level exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by priority")}</h3>
          {summaryQuery.data?.approval_threshold_by_priority?.length ? summaryQuery.data.approval_threshold_by_priority.map((priority) => (
            <div key={priority.priority} style={styles.departmentRow}>
              <span><span style={statusStyle(priority.priority)}>{humanizeCode(priority.priority)}</span><br /><span style={styles.muted}>{formatNumber(priority.elevated_approval_count)} {ui("elevated ·")} {formatNumber(priority.high_value_count)} {ui("high value ·")} {formatNumber(priority.executive_value_count)} {ui("executive ·")} {formatNumber(priority.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(priority.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by priority.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by department")}</h3>
          {summaryQuery.data?.approval_threshold_by_department?.length ? summaryQuery.data.approval_threshold_by_department.map((department) => (
            <div key={department.requesting_department} style={styles.departmentRow}>
              <span>{department.requesting_department}<br /><span style={styles.muted}>{formatNumber(department.elevated_approval_count)} {ui("elevated ·")} {formatNumber(department.urgent_count)} {ui("urgent ·")} {formatNumber(department.high_value_count)} {ui("high value ·")} {formatNumber(department.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(department.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by department.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by requester")}</h3>
          {summaryQuery.data?.approval_threshold_by_requester?.length ? summaryQuery.data.approval_threshold_by_requester.map((requester) => (
            <div key={requester.requester_user_id || requester.requester_user_name} style={styles.departmentRow}>
              <span>{requester.requester_user_name}<br /><span style={styles.muted}>{formatNumber(requester.elevated_approval_count)} {ui("elevated ·")} {formatNumber(requester.urgent_count)} {ui("urgent ·")} {formatNumber(requester.high_value_count)} {ui("high value ·")} {formatNumber(requester.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(requester.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by requester.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by target department")}</h3>
          {summaryQuery.data?.approval_threshold_by_target_department?.length ? summaryQuery.data.approval_threshold_by_target_department.map((department) => (
            <div key={department.target_department} style={styles.departmentRow}>
              <span>{department.target_department}<br /><span style={styles.muted}>{formatNumber(department.elevated_approval_count)} {ui("elevated ·")} {formatNumber(department.urgent_count)} {ui("urgent ·")} {formatNumber(department.high_value_count)} {ui("high value ·")} {formatNumber(department.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(department.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by target department.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by source location")}</h3>
          {summaryQuery.data?.approval_threshold_by_source_location?.length ? summaryQuery.data.approval_threshold_by_source_location.map((location) => (
            <div key={location.source_storage_location_id || location.source_storage_location_name} style={styles.departmentRow}>
              <span>{location.source_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.elevated_approval_count)} {ui("elevated ·")} {formatNumber(location.urgent_count)} {ui("urgent ·")} {formatNumber(location.high_value_count)} {ui("high value ·")} {formatNumber(location.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(location.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by source location.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by target location")}</h3>
          {summaryQuery.data?.approval_threshold_by_target_location?.length ? summaryQuery.data.approval_threshold_by_target_location.map((location) => (
            <div key={location.target_storage_location_id || location.target_storage_location_name} style={styles.departmentRow}>
              <span>{location.target_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.elevated_approval_count)} {ui("elevated ·")} {formatNumber(location.urgent_count)} {ui("urgent ·")} {formatNumber(location.high_value_count)} {ui("high value ·")} {formatNumber(location.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(location.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by target location.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by product")}</h3>
          {summaryQuery.data?.approval_threshold_by_product?.length ? summaryQuery.data.approval_threshold_by_product.map((product) => (
            <div key={product.product_id} style={styles.departmentRow}>
              <span>{product.product_name}<br /><span style={styles.muted}>{formatNumber(product.elevated_approval_count)} {ui("elevated requests ·")} {formatNumber(product.high_value_count)} {ui("high value ·")} {formatNumber(product.executive_value_count)} {ui("executive ·")} {formatNumber(product.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(product.elevated_product_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by product.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by category")}</h3>
          {summaryQuery.data?.approval_threshold_by_category?.length ? summaryQuery.data.approval_threshold_by_category.map((category) => (
            <div key={category.product_category} style={styles.departmentRow}>
              <span>{category.product_category}<br /><span style={styles.muted}>{formatNumber(category.elevated_approval_count)} {ui("elevated ·")} {formatNumber(category.urgent_count)} {ui("urgent ·")} {formatNumber(category.high_value_count)} {ui("high value ·")} {formatNumber(category.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(category.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by category.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by due state")}</h3>
          {summaryQuery.data?.approval_threshold_by_due_state?.length ? summaryQuery.data.approval_threshold_by_due_state.map((state) => (
            <div key={state.due_state} style={styles.departmentRow}>
              <span>{humanizeCode(state.due_state)}<br /><span style={styles.muted}>{formatNumber(state.elevated_approval_count)} {ui("elevated ·")} {formatNumber(state.urgent_count)} {ui("urgent ·")} {formatNumber(state.high_value_count)} {ui("high value ·")} {formatNumber(state.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(state.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by due state.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by age bucket")}</h3>
          {summaryQuery.data?.approval_threshold_by_age_bucket?.length ? summaryQuery.data.approval_threshold_by_age_bucket.map((bucket) => (
            <div key={bucket.approval_age_bucket} style={styles.departmentRow}>
              <span>{humanizeCode(bucket.approval_age_bucket)}<br /><span style={styles.muted}>{formatNumber(bucket.elevated_approval_count)} {ui("elevated ·")} {formatNumber(bucket.urgent_count)} {ui("urgent ·")} {formatNumber(bucket.high_value_count)} {ui("high value ·")} {formatNumber(bucket.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(bucket.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by age bucket.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval thresholds by SLA state")}</h3>
          {summaryQuery.data?.approval_threshold_by_sla_state?.length ? summaryQuery.data.approval_threshold_by_sla_state.map((state) => (
            <div key={state.approval_sla_state} style={styles.departmentRow}>
              <span>{humanizeCode(state.approval_sla_state)}<br /><span style={styles.muted}>{formatNumber(state.elevated_approval_count)} {ui("elevated ·")} {formatNumber(state.urgent_count)} {ui("urgent ·")} {formatNumber(state.high_value_count)} {ui("high value ·")} {formatNumber(state.overdue_count)} {ui("overdue")}</span></span>
              <strong>{formatMoney(state.elevated_remaining_estimated_value_total)} {ui("elevated")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No threshold exposure by SLA state.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Oldest threshold approvals")}</h3>
          {summaryQuery.data?.approval_threshold_oldest?.length ? summaryQuery.data.approval_threshold_oldest.slice(0, 5).map((request) => (
            <div key={request.id} style={styles.summaryRow}>
              <span>{request.requisition_number}<br /><span style={styles.muted}>{request.requesting_department || ui('No department')} → {request.target_department || ui('No target')} · {approvalThresholdLabel(request.approval_threshold_level || 'standard')} · {formatNumber(request.product_count)} {ui("products")}</span></span>
              <strong>{formatNumber(request.pending_age_days)}{ui("d ·")} {formatMoney(request.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No elevated threshold approvals.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by priority")}</h3>
          {summaryQuery.data?.approval_queue_by_priority?.length ? summaryQuery.data.approval_queue_by_priority.map((priority) => (
            <div key={priority.priority} style={styles.departmentRow}>
              <span><span style={statusStyle(priority.priority)}>{humanizeCode(priority.priority)}</span><br /><span style={styles.muted}>{formatNumber(priority.pending_count)} {ui("pending ·")} {formatNumber(priority.overdue_count)} {ui("overdue · avg")} {formatNumber(priority.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(priority.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by priority.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by department")}</h3>
          {summaryQuery.data?.approval_queue_by_department?.length ? summaryQuery.data.approval_queue_by_department.map((department) => (
            <div key={department.requesting_department} style={styles.departmentRow}>
              <span>{department.requesting_department}<br /><span style={styles.muted}>{formatNumber(department.pending_count)} {ui("pending ·")} {formatNumber(department.urgent_count)} {ui("urgent ·")} {formatNumber(department.overdue_count)} {ui("overdue · avg")} {formatNumber(department.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(department.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by department.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by target department")}</h3>
          {summaryQuery.data?.approval_queue_by_target_department?.length ? summaryQuery.data.approval_queue_by_target_department.map((department) => (
            <div key={department.target_department} style={styles.departmentRow}>
              <span>{department.target_department}<br /><span style={styles.muted}>{formatNumber(department.pending_count)} {ui("pending ·")} {formatNumber(department.urgent_count)} {ui("urgent ·")} {formatNumber(department.overdue_count)} {ui("overdue · avg")} {formatNumber(department.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(department.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by target department.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by source location")}</h3>
          {summaryQuery.data?.approval_queue_by_source_location?.length ? summaryQuery.data.approval_queue_by_source_location.map((location) => (
            <div key={location.source_storage_location_id || location.source_storage_location_name} style={styles.departmentRow}>
              <span>{location.source_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.pending_count)} {ui("pending ·")} {formatNumber(location.urgent_count)} {ui("urgent ·")} {formatNumber(location.overdue_count)} {ui("overdue · avg")} {formatNumber(location.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(location.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by source location.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by target location")}</h3>
          {summaryQuery.data?.approval_queue_by_target_location?.length ? summaryQuery.data.approval_queue_by_target_location.map((location) => (
            <div key={location.target_storage_location_id || location.target_storage_location_name} style={styles.departmentRow}>
              <span>{location.target_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.pending_count)} {ui("pending ·")} {formatNumber(location.urgent_count)} {ui("urgent ·")} {formatNumber(location.overdue_count)} {ui("overdue · avg")} {formatNumber(location.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(location.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by target location.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by requester")}</h3>
          {summaryQuery.data?.approval_queue_by_requester?.length ? summaryQuery.data.approval_queue_by_requester.map((requester) => (
            <div key={requester.requester_user_id || requester.requester_user_name} style={styles.departmentRow}>
              <span>{requester.requester_user_name}<br /><span style={styles.muted}>{formatNumber(requester.pending_count)} {ui("pending ·")} {formatNumber(requester.urgent_count)} {ui("urgent ·")} {formatNumber(requester.overdue_count)} {ui("overdue · avg")} {formatNumber(requester.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(requester.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by requester.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by product")}</h3>
          {summaryQuery.data?.approval_queue_by_product?.length ? summaryQuery.data.approval_queue_by_product.map((product) => (
            <div key={product.product_id} style={styles.departmentRow}>
              <span>{product.product_name}<br /><span style={styles.muted}>{formatNumber(product.pending_count)} {ui("pending ·")} {formatNumber(product.urgent_count)} {ui("urgent ·")} {formatNumber(product.overdue_count)} {ui("overdue ·")} {formatNumber(product.pending_remaining_quantity_total)} {product.product_unit || ui('units')} {ui("remaining")}</span></span>
              <strong>{formatMoney(product.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by product.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by category")}</h3>
          {summaryQuery.data?.approval_queue_by_category?.length ? summaryQuery.data.approval_queue_by_category.map((category) => (
            <div key={category.product_category} style={styles.departmentRow}>
              <span>{category.product_category}<br /><span style={styles.muted}>{formatNumber(category.pending_count)} {ui("pending ·")} {formatNumber(category.urgent_count)} {ui("urgent ·")} {formatNumber(category.overdue_count)} {ui("overdue ·")} {formatNumber(category.pending_remaining_quantity_total)} {ui("units remaining")}</span></span>
              <strong>{formatMoney(category.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by category.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by age bucket")}</h3>
          {summaryQuery.data?.approval_queue_by_age_bucket?.length ? summaryQuery.data.approval_queue_by_age_bucket.map((bucket) => (
            <div key={bucket.age_bucket} style={styles.departmentRow}>
              <span>{humanizeCode(bucket.age_bucket)}<br /><span style={styles.muted}>{formatNumber(bucket.pending_count)} {ui("pending ·")} {formatNumber(bucket.urgent_count)} {ui("urgent ·")} {formatNumber(bucket.overdue_count)} {ui("overdue · avg")} {formatNumber(bucket.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(bucket.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by age bucket.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by SLA state")}</h3>
          {summaryQuery.data?.approval_queue_by_sla_state?.length ? summaryQuery.data.approval_queue_by_sla_state.map((state) => (
            <div key={state.approval_sla_state} style={styles.departmentRow}>
              <span>{humanizeCode(state.approval_sla_state)}<br /><span style={styles.muted}>{formatNumber(state.pending_count)} {ui("pending ·")} {formatNumber(state.urgent_count)} {ui("urgent ·")} {formatNumber(state.overdue_count)} {ui("overdue · avg")} {formatNumber(state.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(state.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by SLA state.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Approval value by due state")}</h3>
          {summaryQuery.data?.approval_queue_by_due_state?.length ? summaryQuery.data.approval_queue_by_due_state.map((state) => (
            <div key={state.due_state} style={styles.departmentRow}>
              <span>{humanizeCode(state.due_state)}<br /><span style={styles.muted}>{formatNumber(state.pending_count)} {ui("pending ·")} {formatNumber(state.urgent_count)} {ui("urgent ·")} {formatNumber(state.overdue_count)} {ui("overdue ·")} {formatNumber(state.due_soon_count)} {ui("due soon · avg")} {formatNumber(state.average_pending_age_days)}{ui("d")}</span></span>
              <strong>{formatMoney(state.pending_remaining_estimated_value_total)} {ui("pending")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approval value by due state.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Oldest pending approvals")}</h3>
          {summaryQuery.data?.approval_queue_oldest?.length ? summaryQuery.data.approval_queue_oldest.slice(0, 5).map((request) => (
            <div key={request.id} style={styles.summaryRow}>
              <span>{request.requisition_number}<br /><span style={styles.muted}>{request.requesting_department || ui('No department')} → {request.target_department || ui('No target')} · {humanizeCode(request.priority)} · {formatNumber(request.product_count)} {ui("products")}</span></span>
              <strong>{formatNumber(request.pending_age_days)}{ui("d ·")} {formatNumber(request.remaining_quantity_total)} {ui("units ·")} {formatMoney(request.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No pending approvals.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment progress")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_progress?.requested_quantity_total)}</strong><br /><span style={styles.muted}>{ui("Requested")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_progress?.fulfilled_quantity_total)}</strong><br /><span style={styles.muted}>{ui("Fulfilled")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_progress?.remaining_quantity_total)}</strong><br /><span style={styles.muted}>{ui("Remaining")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_progress?.fulfillment_rate_percent)}%</strong><br /><span style={styles.muted}>{ui("Fulfillment rate")}</span></div>
          </div>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Estimated value exposure")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatMoney(summaryQuery.data?.estimated_value_summary?.requested_estimated_value_total)}</strong><br /><span style={styles.muted}>{ui("Open requested value")}</span></div>
            <div><strong>{formatMoney(summaryQuery.data?.estimated_value_summary?.fulfilled_estimated_value_total)}</strong><br /><span style={styles.muted}>{ui("Fulfilled value")}</span></div>
            <div><strong>{formatMoney(summaryQuery.data?.estimated_value_summary?.remaining_estimated_value_total)}</strong><br /><span style={styles.muted}>{ui("Remaining value")}</span></div>
            <div><strong>{formatMoney(summaryQuery.data?.estimated_value_summary?.urgent_remaining_estimated_value_total)}</strong><br /><span style={styles.muted}>{ui("Urgent remaining value")}</span></div>
          </div>
          <p style={styles.muted}>{ui("Actionable remaining value:")} {formatMoney(summaryQuery.data?.estimated_value_summary?.actionable_remaining_estimated_value_total)}</p>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by priority")}</h3>
          {summaryQuery.data?.estimated_value_by_priority?.length ? summaryQuery.data.estimated_value_by_priority.map((priority) => (
            <div key={priority.priority} style={styles.departmentRow}>
              <span><span style={statusStyle(priority.priority)}>{humanizeCode(priority.priority)}</span><br /><span style={styles.muted}>{formatNumber(priority.request_count)} {ui("open ·")} {formatNumber(priority.overdue_count)} {ui("overdue ·")} {formatNumber(priority.due_soon_count)} {ui("due soon")}</span></span>
              <strong>{formatMoney(priority.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No priority value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by status")}</h3>
          {summaryQuery.data?.estimated_value_by_status?.length ? summaryQuery.data.estimated_value_by_status.map((status) => (
            <div key={status.status} style={styles.departmentRow}>
              <span><span style={statusStyle(status.status)}>{requisitionStatusLabel(status.status)}</span><br /><span style={styles.muted}>{formatNumber(status.request_count)} {ui("open · urgent value")} {formatMoney(status.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(status.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No status value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by department")}</h3>
          {summaryQuery.data?.top_estimated_value_departments?.length ? summaryQuery.data.top_estimated_value_departments.slice(0, 4).map((department) => (
            <div key={department.requesting_department} style={styles.departmentRow}>
              <span>{department.requesting_department}<br /><span style={styles.muted}>{formatNumber(department.request_count)} {ui("open · urgent value")} {formatMoney(department.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(department.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No department value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by target department")}</h3>
          {summaryQuery.data?.top_estimated_value_target_departments?.length ? summaryQuery.data.top_estimated_value_target_departments.slice(0, 4).map((department) => (
            <div key={department.target_department} style={styles.departmentRow}>
              <span>{department.target_department}<br /><span style={styles.muted}>{formatNumber(department.request_count)} {ui("open · urgent value")} {formatMoney(department.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(department.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No target department value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by source location")}</h3>
          {summaryQuery.data?.top_estimated_value_source_locations?.length ? summaryQuery.data.top_estimated_value_source_locations.slice(0, 4).map((location) => (
            <div key={location.source_storage_location_id || location.source_storage_location_name} style={styles.departmentRow}>
              <span>{location.source_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.request_count)} {ui("open · urgent value")} {formatMoney(location.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(location.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No source location value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by target location")}</h3>
          {summaryQuery.data?.top_estimated_value_target_locations?.length ? summaryQuery.data.top_estimated_value_target_locations.slice(0, 4).map((location) => (
            <div key={location.target_storage_location_id || location.target_storage_location_name} style={styles.departmentRow}>
              <span>{location.target_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.request_count)} {ui("open · urgent value")} {formatMoney(location.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(location.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No target location value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by product")}</h3>
          {summaryQuery.data?.top_estimated_value_products?.length ? summaryQuery.data.top_estimated_value_products.slice(0, 4).map((product) => (
            <div key={product.product_id} style={styles.departmentRow}>
              <span>{product.product_name}<br /><span style={styles.muted}>{product.product_unit || product.product_category || '-'} {ui("· urgent value")} {formatMoney(product.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(product.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No product value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by category")}</h3>
          {summaryQuery.data?.top_estimated_value_categories?.length ? summaryQuery.data.top_estimated_value_categories.slice(0, 4).map((category) => (
            <div key={category.product_category} style={styles.departmentRow}>
              <span>{category.product_category}<br /><span style={styles.muted}>{formatNumber(category.product_count)} {ui("products ·")} {formatNumber(category.request_count)} {ui("open · urgent value")} {formatMoney(category.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(category.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No category value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by requester")}</h3>
          {summaryQuery.data?.top_estimated_value_requesters?.length ? summaryQuery.data.top_estimated_value_requesters.slice(0, 4).map((requester) => (
            <div key={requester.requester_user_id || requester.requester_user_name} style={styles.departmentRow}>
              <span>{requester.requester_user_name}<br /><span style={styles.muted}>{formatNumber(requester.request_count)} {ui("open · urgent value")} {formatMoney(requester.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(requester.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No requester value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_backlog?.partially_fulfilled_count)}</strong><br /><span style={styles.muted}>{ui("Partial requests")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_backlog?.stale_partially_fulfilled_count)}</strong><br /><span style={styles.muted}>{ui("Stale >")} {formatNumber(summaryQuery.data?.fulfillment_backlog?.stale_after_days || 3)}{ui("d")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_backlog?.oldest_partial_age_days)}</strong><br /><span style={styles.muted}>{ui("Oldest partial days")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.fulfillment_backlog?.remaining_quantity_total)}</strong><br /><span style={styles.muted}>{ui("Partial remaining")}</span></div>
            <div><strong>{formatMoney(summaryQuery.data?.fulfillment_backlog?.remaining_estimated_value_total)}</strong><br /><span style={styles.muted}>{ui("Partial value")}</span></div>
          </div>
        </div>

        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Oldest partial fulfillments")}</h3>
          {summaryQuery.data?.fulfillment_backlog_oldest?.length ? summaryQuery.data.fulfillment_backlog_oldest.slice(0, 5).map((request) => (
            <div key={request.id} style={styles.summaryRow}>
              <span>{request.requisition_number}<br /><span style={styles.muted}>{request.requesting_department || ui('No department')} → {request.target_department || ui('No target')} · {humanizeCode(request.priority)}</span></span>
              <strong>{formatNumber(request.partial_age_days)}{ui("d ·")} {formatNumber(request.remaining_quantity_total)} {ui("units ·")} {formatMoney(request.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No aged partial fulfillments.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by priority")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_priority?.length ? summaryQuery.data.fulfillment_backlog_by_priority.map((priority) => (
            <div key={priority.priority} style={styles.departmentRow}>
              <span>{humanizeCode(priority.priority)}<br /><span style={styles.muted}>{formatNumber(priority.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(priority.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(priority.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(priority.remaining_quantity_total)} {ui("units ·")} {formatMoney(priority.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No priority-level fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by age bucket")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_age_bucket?.length ? summaryQuery.data.fulfillment_backlog_by_age_bucket.map((bucket) => (
            <div key={bucket.age_bucket} style={styles.departmentRow}>
              <span>{humanizeCode(bucket.age_bucket)}<br /><span style={styles.muted}>{formatNumber(bucket.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(bucket.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(bucket.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(bucket.remaining_quantity_total)} {ui("units ·")} {formatMoney(bucket.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No age-bucket fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by due state")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_due_state?.length ? summaryQuery.data.fulfillment_backlog_by_due_state.map((state) => (
            <div key={state.due_state} style={styles.departmentRow}>
              <span>{humanizeCode(state.due_state)}<br /><span style={styles.muted}>{formatNumber(state.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(state.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(state.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(state.remaining_quantity_total)} {ui("units ·")} {formatMoney(state.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No due-state fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by SLA state")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_sla_state?.length ? summaryQuery.data.fulfillment_backlog_by_sla_state.map((state) => (
            <div key={state.sla_state} style={styles.departmentRow}>
              <span>{humanizeCode(state.sla_state)}<br /><span style={styles.muted}>{formatNumber(state.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(state.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(state.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(state.remaining_quantity_total)} {ui("units ·")} {formatMoney(state.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No SLA-state fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by product")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_product?.length ? summaryQuery.data.fulfillment_backlog_by_product.slice(0, 4).map((product) => (
            <div key={product.product_id} style={styles.departmentRow}>
              <span>{product.product_name}<br /><span style={styles.muted}>{formatNumber(product.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(product.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(product.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(product.remaining_quantity_total)} {product.product_unit || ui('units')} · {formatMoney(product.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No product-level fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by category")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_category?.length ? summaryQuery.data.fulfillment_backlog_by_category.slice(0, 4).map((category) => (
            <div key={category.product_category} style={styles.departmentRow}>
              <span>{category.product_category}<br /><span style={styles.muted}>{formatNumber(category.product_count)} {ui("products ·")} {formatNumber(category.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(category.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(category.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(category.remaining_quantity_total)} {ui("units ·")} {formatMoney(category.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No category-level fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by requester")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_requester?.length ? summaryQuery.data.fulfillment_backlog_by_requester.slice(0, 4).map((requester) => (
            <div key={requester.requester_user_id || requester.requester_user_name} style={styles.departmentRow}>
              <span>{requester.requester_user_name}<br /><span style={styles.muted}>{formatNumber(requester.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(requester.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(requester.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(requester.remaining_quantity_total)} {ui("units ·")} {formatMoney(requester.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No requester-level fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by department")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_department?.length ? summaryQuery.data.fulfillment_backlog_by_department.slice(0, 4).map((department) => (
            <div key={department.requesting_department} style={styles.departmentRow}>
              <span>{department.requesting_department}<br /><span style={styles.muted}>{formatNumber(department.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(department.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(department.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(department.remaining_quantity_total)} {ui("units ·")} {formatMoney(department.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No department-level fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by target department")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_target_department?.length ? summaryQuery.data.fulfillment_backlog_by_target_department.slice(0, 4).map((department) => (
            <div key={department.target_department} style={styles.departmentRow}>
              <span>{department.target_department}<br /><span style={styles.muted}>{formatNumber(department.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(department.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(department.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(department.remaining_quantity_total)} {ui("units ·")} {formatMoney(department.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No target-department fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by source location")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_source_location?.length ? summaryQuery.data.fulfillment_backlog_by_source_location.slice(0, 4).map((location) => (
            <div key={location.source_storage_location_id || location.source_storage_location_name} style={styles.departmentRow}>
              <span>{location.source_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(location.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(location.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(location.remaining_quantity_total)} {ui("units ·")} {formatMoney(location.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No source-location fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Fulfillment backlog by target location")}</h3>
          {summaryQuery.data?.fulfillment_backlog_by_target_location?.length ? summaryQuery.data.fulfillment_backlog_by_target_location.slice(0, 4).map((location) => (
            <div key={location.target_storage_location_id || location.target_storage_location_name} style={styles.departmentRow}>
              <span>{location.target_storage_location_name}<br /><span style={styles.muted}>{formatNumber(location.partially_fulfilled_count)} {ui("partial ·")} {formatNumber(location.stale_partially_fulfilled_count)} {ui("stale · oldest")} {formatNumber(location.oldest_partial_age_days)}{ui("d")}</span></span>
              <strong>{formatNumber(location.remaining_quantity_total)} {ui("units ·")} {formatMoney(location.remaining_estimated_value_total)} {ui("value")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No target-location fulfillment backlog.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Queue aging")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.age_buckets?.under_24h_count)}</strong><br /><span style={styles.muted}>{ui("Under 24h")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.age_buckets?.one_to_three_day_count)}</strong><br /><span style={styles.muted}>{ui("1–3 days")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.age_buckets?.three_to_seven_day_count)}</strong><br /><span style={styles.muted}>{ui("3–7 days")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.age_buckets?.over_seven_day_count)}</strong><br /><span style={styles.muted}>{ui("7+ days")}</span></div>
          </div>
          <p style={styles.muted}>{ui("Average open age:")} {formatNumber(summaryQuery.data?.age_buckets?.average_open_age_days)} {ui("days · Oldest:")} {formatNumber(summaryQuery.data?.age_buckets?.oldest_open_age_days)} {ui("days")}</p>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Oldest open requests")}</h3>
          {summaryQuery.data?.open_queue_oldest?.length ? summaryQuery.data.open_queue_oldest.slice(0, 5).map((request) => (
            <div key={request.id} style={styles.departmentRow}>
              <span>{request.requisition_number}<br /><span style={styles.muted}>{requisitionStatusLabel(request.status)} · {humanizeCode(request.priority)} · {request.requesting_department || ui('No department')} {ui("· needed")} {formatDate(request.needed_by)}</span></span>
              <strong>{formatNumber(request.open_age_days)}{ui("d ·")} {formatMoney(request.remaining_estimated_value_total)}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open request aging actions.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Value exposure by age bucket")}</h3>
          {summaryQuery.data?.estimated_value_by_age_bucket?.length ? summaryQuery.data.estimated_value_by_age_bucket.map((bucket) => (
            <div key={bucket.age_bucket} style={styles.departmentRow}>
              <span>{humanizeCode(bucket.age_bucket)}<br /><span style={styles.muted}>{formatNumber(bucket.request_count)} {ui("open · urgent value")} {formatMoney(bucket.urgent_remaining_estimated_value_total)}</span></span>
              <strong>{formatMoney(bucket.remaining_estimated_value_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No age-bucket value exposure.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("SLA breach risk")}</h3>
          <div style={styles.compactMetrics}>
            <div><strong>{formatNumber(summaryQuery.data?.sla_risk?.approval_sla_breach_count)}</strong><br /><span style={styles.muted}>{ui("Approval >")} {formatNumber(summaryQuery.data?.sla_risk?.approval_sla_days || 2)}{ui("d")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.sla_risk?.fulfillment_sla_breach_count)}</strong><br /><span style={styles.muted}>{ui("Fulfillment >")} {formatNumber(summaryQuery.data?.sla_risk?.fulfillment_sla_days || 3)}{ui("d")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.sla_risk?.due_date_breach_count)}</strong><br /><span style={styles.muted}>{ui("Past needed by")}</span></div>
            <div><strong>{formatNumber(summaryQuery.data?.sla_risk?.urgent_stale_count)}</strong><br /><span style={styles.muted}>{ui("Urgent >")} {formatNumber(summaryQuery.data?.sla_risk?.urgent_stale_hours || 24)}{ui("h")}</span></div>
          </div>
          <p style={styles.muted}>{ui("Oldest actionable age:")} {formatNumber(summaryQuery.data?.sla_risk?.oldest_action_age_days)} {ui("days")}</p>
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Oldest SLA risk actions")}</h3>
          {summaryQuery.data?.sla_risk_oldest?.length ? summaryQuery.data.sla_risk_oldest.slice(0, 5).map((request) => (
            <div key={request.id} style={styles.departmentRow}>
              <span>{request.requisition_number}<br /><span style={styles.muted}>{humanizeCode(request.risk_reason)} · {humanizeCode(request.priority)} · {request.requesting_department || ui('No department')} {ui("· needed")} {formatDate(request.needed_by)}</span></span>
              <strong>{formatNumber(request.action_age_days)}{ui("d ·")} {formatMoney(request.remaining_estimated_value_total)}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No breached SLA actions.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("SLA risk by department")}</h3>
          {summaryQuery.data?.top_sla_risk_departments?.length ? summaryQuery.data.top_sla_risk_departments.slice(0, 4).map((department) => (
            <div key={department.requesting_department} style={styles.departmentRow}>
              <span>{department.requesting_department}<br /><span style={styles.muted}>{formatNumber(department.approval_sla_breach_count)} {ui("approval ·")} {formatNumber(department.fulfillment_sla_breach_count)} {ui("fulfillment ·")} {formatNumber(department.due_date_breach_count)} {ui("due ·")} {formatNumber(department.urgent_stale_count)} {ui("urgent")}</span></span>
              <strong>{formatNumber(department.at_risk_request_count)} {ui("at risk")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No department-level SLA risk.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("SLA risk by product")}</h3>
          {summaryQuery.data?.top_sla_risk_products?.length ? summaryQuery.data.top_sla_risk_products.slice(0, 4).map((product) => (
            <div key={product.product_id} style={styles.departmentRow}>
              <span>{product.product_name}<br /><span style={styles.muted}>{formatNumber(product.approval_sla_breach_count)} {ui("approval ·")} {formatNumber(product.fulfillment_sla_breach_count)} {ui("fulfillment ·")} {formatNumber(product.due_date_breach_count)} {ui("due ·")} {formatNumber(product.urgent_stale_count)} {ui("urgent")}</span></span>
              <strong>{formatNumber(product.at_risk_remaining_quantity)} {product.product_unit || ui('units')} {ui("at risk")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No product-level SLA risk.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("SLA risk by requester")}</h3>
          {summaryQuery.data?.top_sla_risk_requesters?.length ? summaryQuery.data.top_sla_risk_requesters.slice(0, 4).map((requester) => (
            <div key={requester.requester_user_id || requester.requester_user_name} style={styles.departmentRow}>
              <span>{requester.requester_user_name}<br /><span style={styles.muted}>{formatNumber(requester.approval_sla_breach_count)} {ui("approval ·")} {formatNumber(requester.fulfillment_sla_breach_count)} {ui("fulfillment ·")} {formatNumber(requester.due_date_breach_count)} {ui("due ·")} {formatNumber(requester.urgent_stale_count)} {ui("urgent")}</span></span>
              <strong>{formatNumber(requester.at_risk_request_count)} {ui("at risk")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No requester-level SLA risk.")}</p>}
        </div>
        <div style={styles.card}>
          <h3 style={styles.sectionTitle}>{ui("Priority demand")}</h3>
          {summaryQuery.data?.priority_breakdown?.length ? summaryQuery.data.priority_breakdown.map((priority) => (
            <div key={priority.priority} style={styles.departmentRow}>
              <span><span style={statusStyle(priority.priority)}>{humanizeCode(priority.priority)}</span><br /><span style={styles.muted}>{formatNumber(priority.request_count)} {ui("open ·")} {formatNumber(priority.overdue_count)} {ui("overdue ·")} {formatNumber(priority.due_soon_count)} {ui("due soon")}</span></span>
              <strong>{formatNumber(priority.remaining_quantity_total)} {ui("remaining")}</strong>
            </div>
          )) : <p style={styles.muted}>{ui("No open priority demand.")}</p>}
        </div>
        </section>
      </details>

      <datalist id="requisition-requesting-departments">
        {(tenantDepartmentsQuery.data || []).map((department) => <option key={department} value={department} />)}
      </datalist>
      <datalist id="requisition-target-departments">
        {(tenantDepartmentsQuery.data || []).map((department) => <option key={department} value={department} />)}
      </datalist>

      <section style={styles.grid}>
        {capabilities.canCreateInventoryRequisitions ? (
        <form data-tenant-form-surface="true" data-tenant-form-extension="true" id="inventory-requisition-form" className="app-panel app-panel--padded" style={styles.sideCard} onSubmit={handleSaveDraft}>
          <div data-tenant-form-structured-heading="icon" style={styles.sectionHeaderBlock}>
            <OperationalSectionHeader
              iconPath="/inventory-requisitions"
              title={editingDraftId ? ui('Edit draft request') : ui('Create request')}
              description={ui('Build an internal demand request with department, location, priority, date, and product quantities.')}
              actions={editingDraftId ? <button type="button" style={styles.secondaryButton} onClick={cancelDraftEditing} data-tenant-form-action="cancel">{ui('Cancel edit')}</button> : undefined}
            />
          </div>
          <div style={styles.twoColumns}>
            <TenantDepartmentField required label={ui('Requesting department')}
              value={form.requesting_department}
              onChange={(value) => setForm((current) => ({ ...current, requesting_department: value }))} />
            <TenantDepartmentField label={ui('Target department')}
              value={form.target_department}
              onChange={(value) => setForm((current) => ({ ...current, target_department: value }))} />
            <label style={styles.field}>
              {ui('Source location')}
              <select
                style={styles.input}
                value={form.source_storage_location_id}
                onChange={(event) => setForm((current) => ({ ...current, source_storage_location_id: event.target.value }))}
              >
                <option value="">{ui('Use during fulfillment')}</option>
                {activeLocationOptions
                  .filter((location) => String(location.id) !== String(form.target_storage_location_id || ''))
                  .map((location) => (
                    <option key={location.id} value={location.id}>{location.name}{location.retired ? ` (${ui('retired')})` : ''}</option>
                  ))}
              </select>
            </label>
            <label style={styles.field}>
              {ui('Target location')}
              <select
                style={styles.input}
                value={form.target_storage_location_id}
                onChange={(event) => setForm((current) => ({ ...current, target_storage_location_id: event.target.value }))}
              >
                <option value="">{ui('No target location')}</option>
                {activeLocationOptions
                  .filter((location) => String(location.id) !== String(form.source_storage_location_id || ''))
                  .map((location) => (
                    <option key={location.id} value={location.id}>{location.name}{location.retired ? ` (${ui('retired')})` : ''}</option>
                  ))}
              </select>
            </label>
            <label style={styles.field}>
              {ui('Priority')}
              <select
                style={styles.input}
                value={form.priority}
                onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value as RequisitionFormState['priority'] }))}
              >
                <option value="low">{ui('Low')}</option>
                <option value="normal">{ui('Normal')}</option>
                <option value="high">{ui('High')}</option>
                <option value="urgent">{ui('Urgent')}</option>
              </select>
            </label>
            <label style={styles.field}>
              {ui('Needed by')}
              <input
                style={styles.input}
                type="date"
                value={form.needed_by}
                onChange={(event) => setForm((current) => ({ ...current, needed_by: event.target.value }))}
              />
            </label>
          </div>
          <label style={styles.field}>
            {ui('Notes')}
            <textarea
              style={styles.textarea}
              value={form.notes}
              onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
            />
          </label>

          <div style={styles.lineHeader}>
            <h4 style={styles.subsectionTitle}>{ui('Items')}</h4>
            <button type="button" style={styles.secondaryButton} data-tenant-form-action="create" onClick={addFormLine}>{ui('Add line')}</button>
          </div>
          {form.items.map((item, index) => (
            <div key={index} style={styles.lineGrid}>
              <select
                style={styles.lineProductInput}
                value={item.product_id}
                onChange={(event) => { updateFormLine(index, 'product_id', event.target.value); updateFormLine(index, 'uom_code', ''); }}
                required
              >
                <option value="">{ui('Select product')}</option>
                {createProductOptions.map((product) => (
                  <option key={product.id} value={product.id} disabled={form.items.some((otherItem, otherIndex) => otherIndex !== index && otherItem.product_id === product.id)}>{product.name} ({product.unit}){product.retired ? ` (${ui('retired')})` : ''}</option>
                ))}
              </select>
              <input
                style={styles.lineQuantityInput}
                type="number"
                min="0.0001"
                step="0.0001"
                placeholder={ui('Qty')}
                value={item.requested_quantity}
                onChange={(event) => updateFormLine(index, 'requested_quantity', event.target.value)}
                required
              />
              <ProductUomSelect
                productId={item.product_id}
                value={item.uom_code}
                purpose="issue"
                onChange={(value) => updateFormLine(index, 'uom_code', value)}
                style={styles.lineQuantityInput}
                ariaLabel={`${ui('Unit of measure for requisition line')} ${formatNumber(index + 1)}`}
              />
              <input
                style={styles.lineNotesInput}
                placeholder={ui('Line notes')}
                value={item.notes}
                onChange={(event) => updateFormLine(index, 'notes', event.target.value)}
              />
              <button type="button" style={styles.lineRemoveButton} data-tenant-workflow-action="remove" onClick={() => removeFormLine(index)}>{ui('Remove')}</button>
            </div>
          ))}
          {draftHasStarted && !draftDepartmentValid && <p style={styles.warningBox}>{ui('Enter the requesting department.')}</p>}
          {draftHasStarted && !draftItemsValid && <p style={styles.warningBox}>{ui('Every request line needs a product and a quantity greater than zero.')}</p>}
          {draftHasDuplicateProducts && <p style={styles.warningBox}>{ui('The same product cannot appear more than once in a request. Combine duplicate quantities into one line.')}</p>}
          {draftSaveThresholdGoverned && !editedDraftNotesMeetThresholdDepth && (
            <p style={styles.warningBox}>{ui('Draft notes of at least')} {formatNumber(draftSaveThresholdNoteMinLength)} {ui('characters are required to save this')} {approvalThresholdLabel(draftSaveThresholdLevel)} {ui('request')} ({approvalThresholdReasonLabel(draftSaveThresholdReason)} · {formatNumber(editedDraftNotesLength)}/{formatNumber(draftSaveThresholdNoteMinLength)}).</p>
          )}
          {draftSaveThresholdGoverned && !editedDraftLineNotesMeetThresholdDepth && (
            <p style={styles.warningBox}>{ui('Each draft request line needs notes of at least')} {formatNumber(draftSaveThresholdNoteMinLength)} {ui('characters to save this')} {approvalThresholdLabel(draftSaveThresholdLevel)} {ui('request')} ({formatNumber(editedDraftLineNotesBelowMinimumCount)} {editedDraftLineNotesBelowMinimumCount === 1 ? ui('line below minimum') : ui('lines below minimum')}).</p>
          )}
          <button style={styles.primaryButton} type="submit" disabled={saveDraftMutation.isPending || !canSaveDraft} data-tenant-form-action={editingDraftId ? "save" : "create"}>
            {saveDraftMutation.isPending ? ui('Saving…') : editingDraftId ? ui('Save draft changes') : ui('Create draft requisition')}
          </button>
        </form>
        ) : (
          <section className="app-panel app-panel--padded" style={styles.sideCard}>
            <OperationalSectionHeader
              iconPath="/inventory-requisitions"
              title={ui('Request creation')}
              description={ui('You have read-only requisition access. You can review requests and their audit history, but you cannot create or edit drafts.')}
            />
          </section>
        )}

        <section className="app-panel app-panel--padded" style={styles.queueCard}>
          <div style={styles.sectionHeaderBlock}>
            <OperationalSectionHeader
              iconPath="/inventory-requisitions"
              title={ui('Request queue')}
              description={ui('Search and review requisitions, then open one for approval, fulfillment, cancellation, or audit work.')}
            />
          </div>
          <div style={styles.queueFilterPanel} data-tenant-form-region="filter">
              <div style={styles.quickFilterGroup}>
                <input
                  style={styles.smallInput}
                  value={queueSearch}
                  onChange={(event) => setQueueSearch(event.target.value)}
                  placeholder={ui('Search request, department, notes, or product')}
                />
                <select style={styles.smallSelect} value={status} onChange={(event) => setStatus(event.target.value)}>
                  <option value="">{ui('All statuses')}</option>
                  <option value="draft">{ui('Draft')}</option>
                  <option value="submitted">{ui('Submitted')}</option>
                  <option value="approved">{ui('Approved')}</option>
                  <option value="partially_fulfilled">{ui('Partially fulfilled')}</option>
                  <option value="fulfilled">{ui('Fulfilled')}</option>
                  <option value="rejected">{ui('Rejected')}</option>
                  <option value="cancelled">{ui('Cancelled')}</option>
                </select>
                <select style={styles.smallSelect} value={productFilter} onChange={(event) => setProductFilter(event.target.value)}>
                  <option value="">{ui('All products')}</option>
                  {filterProductOptions.map((product) => (
                    <option key={product.id} value={product.id}>{product.name}{product.retired ? ` (${ui('retired')})` : ''}</option>
                  ))}
                </select>
                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={() => setShowAdvancedFilters((current) => !current)}
                >
                  {showAdvancedFilters ? ui('Hide advanced filters') : ui('Advanced filters')}
                </button>
                {filtersActive && (
                  <button type="button" style={styles.secondaryButton} onClick={clearQueueFilters}>{ui('Clear filters')}</button>
                )}
                <button
                  type="button"
                  style={styles.secondaryButton}
                  onClick={() => exportQueueMutation.mutate()}
                  disabled={exportQueueMutation.isPending || Boolean(queueFilterError)}
                 data-tenant-file-action="true">
                  {exportQueueMutation.isPending ? ui('Exporting…') : ui('Export queue CSV')}
                </button>
              </div>
              {showAdvancedFilters && (
                <div style={styles.advancedFilterGroup}>
                  <input
                    style={styles.smallInput}
                    value={departmentFilter}
                    list="requisition-requesting-departments"
                    onChange={(event) => setDepartmentFilter(event.target.value)}
                    placeholder={ui('Requesting department')}
                  />
                  <input
                    style={styles.smallInput}
                    value={targetDepartmentFilter}
                    list="requisition-target-departments"
                    onChange={(event) => setTargetDepartmentFilter(event.target.value)}
                    placeholder={ui('Target department')}
                  />
                  <select style={styles.smallSelect} value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}>
                    <option value="">{ui('All priorities')}</option>
                    <option value="low">{ui('Low')}</option>
                    <option value="normal">{ui('Normal')}</option>
                    <option value="high">{ui('High')}</option>
                    <option value="urgent">{ui('Urgent')}</option>
                  </select>
                  <select style={styles.smallSelect} value={dueState} onChange={(event) => setDueState(event.target.value)}>
                    <option value="">{ui('All due states')}</option>
                    <option value="open">{ui('Open only')}</option>
                    <option value="overdue">{ui('Overdue')}</option>
                    <option value="due_soon">{ui('Due soon')}</option>
                  </select>
                  <select style={styles.smallSelect} value={fulfillmentState} onChange={(event) => setFulfillmentState(event.target.value)}>
                    <option value="">{ui('All fulfillment')}</option>
                    <option value="unfulfilled">{ui('Unfulfilled')}</option>
                    <option value="partially_fulfilled">{ui('Partially fulfilled')}</option>
                    <option value="stale_partial">{ui('Stale partials')}</option>
                    <option value="complete">{ui('Complete')}</option>
                  </select>
                  <select style={styles.smallSelect} value={slaState} onChange={(event) => setSlaState(event.target.value)}>
                    <option value="">{ui('All SLA states')}</option>
                    <option value="approval_breached">{ui('Approval SLA breached')}</option>
                    <option value="fulfillment_breached">{ui('Fulfillment SLA breached')}</option>
                    <option value="due_breached">{ui('Past needed-by date')}</option>
                    <option value="urgent_stale">{ui('Urgent stale')}</option>
                  </select>
                  <select style={styles.smallSelect} value={ageBucket} onChange={(event) => setAgeBucket(event.target.value)}>
                    <option value="">{ui('All age buckets')}</option>
                    <option value="under_24h">{ui('Open under 24h')}</option>
                    <option value="one_to_three_days">{ui('Open 1-3 days')}</option>
                    <option value="three_to_seven_days">{ui('Open 3-7 days')}</option>
                    <option value="over_seven_days">{ui('Open over 7 days')}</option>
                  </select>
                  <select style={styles.smallSelect} value={approvalThresholdLevel} onChange={(event) => setApprovalThresholdLevel(event.target.value)}>
                    <option value="">{ui('All approval thresholds')}</option>
                    <option value="standard">{ui('Standard approvals')}</option>
                    <option value="elevated">{ui('Elevated approvals')}</option>
                    <option value="executive_value">{ui('Executive value approvals')}</option>
                  </select>
                  <select style={styles.smallSelect} value={approvalThresholdReason} onChange={(event) => setApprovalThresholdReason(event.target.value)}>
                    <option value="">{ui('All threshold reasons')}</option>
                    <option value="standard">{ui('Standard approval')}</option>
                    <option value="high_priority">{ui('High priority threshold')}</option>
                    <option value="high_value">{ui('High value threshold')}</option>
                    <option value="executive_value">{ui('Executive value threshold')}</option>
                  </select>
                  <select style={styles.smallSelect} value={approvalThresholdWatch} onChange={(event) => setApprovalThresholdWatch(event.target.value)}>
                    <option value="">{ui('All threshold watchlist')}</option>
                    <option value="near_high_value">{ui('Near high-value threshold')}</option>
                    <option value="near_executive_value">{ui('Near executive threshold')}</option>
                    <option value="any_near_threshold">{ui('Any near-threshold')}</option>
                  </select>
                  <select style={styles.smallSelect} value={approvalThresholdNextLevel} onChange={(event) => setApprovalThresholdNextLevel(event.target.value)}>
                    <option value="">{ui('All next thresholds')}</option>
                    <option value="high_value">{ui('Next: high value')}</option>
                    <option value="executive_value">{ui('Next: executive value')}</option>
                    <option value="none">{ui('No next threshold')}</option>
                  </select>
                  <select style={styles.smallSelect} value={approvalThresholdNoteDepthState} onChange={(event) => setApprovalThresholdNoteDepthState(event.target.value)}>
                    <option value="">{ui('All note-depth states')}</option>
                    <option value="complete">{ui('Threshold notes complete')}</option>
                    <option value="incomplete">{ui('Threshold notes incomplete')}</option>
                  </select>
                  <input style={styles.smallInput} type="number" min="0" step="0.01" value={minApprovalThresholdGapFilter} onChange={(event) => setMinApprovalThresholdGapFilter(event.target.value)} placeholder={ui('Min threshold gap')} />
                  <input style={styles.smallInput} type="number" min="0" step="0.01" value={maxApprovalThresholdGapFilter} onChange={(event) => setMaxApprovalThresholdGapFilter(event.target.value)} placeholder={ui('Max threshold gap')} />
                  <input style={styles.smallInput} type="number" min="0" step="0.01" value={minRemainingValueFilter} onChange={(event) => setMinRemainingValueFilter(event.target.value)} placeholder={ui('Min remaining value')} />
                  <input style={styles.smallInput} type="number" min="0" step="0.01" value={maxRemainingValueFilter} onChange={(event) => setMaxRemainingValueFilter(event.target.value)} placeholder={ui('Max remaining value')} />
                  <input style={styles.smallInput} type="number" min="0" step="0.01" value={minRemainingQuantityFilter} onChange={(event) => setMinRemainingQuantityFilter(event.target.value)} placeholder={ui('Min remaining qty')} />
                  <input style={styles.smallInput} type="number" min="0" step="0.01" value={maxRemainingQuantityFilter} onChange={(event) => setMaxRemainingQuantityFilter(event.target.value)} placeholder={ui('Max remaining qty')} />
                  <select style={styles.smallSelect} value={sourceLocationFilter} onChange={(event) => setSourceLocationFilter(event.target.value)}>
                    <option value="">{ui('All source locations')}</option>
                    {filterLocationOptions.map((location) => (
                      <option key={location.id} value={location.id}>{location.name}{location.retired ? ` (${ui('retired')})` : ''}</option>
                    ))}
                  </select>
                  <select style={styles.smallSelect} value={targetLocationFilter} onChange={(event) => setTargetLocationFilter(event.target.value)}>
                    <option value="">{ui('All target locations')}</option>
                    {filterLocationOptions.map((location) => (
                      <option key={location.id} value={location.id}>{location.name}{location.retired ? ` (${ui('retired')})` : ''}</option>
                    ))}
                  </select>
                  <select style={styles.smallSelect} value={requesterFilter} onChange={(event) => setRequesterFilter(event.target.value)}>
                    <option value="">{ui('All requesters')}</option>
                    {(optionsQuery.data?.requesters || []).map((requester) => (
                      <option key={requester.id} value={requester.id}>{requester.name}</option>
                    ))}
                  </select>
                  <input style={styles.smallInput} type="date" value={neededByFromFilter} onChange={(event) => setNeededByFromFilter(event.target.value)} aria-label={ui('Needed by from')} title={ui('Needed by from')} />
                  <input style={styles.smallInput} type="date" value={neededByToFilter} onChange={(event) => setNeededByToFilter(event.target.value)} aria-label={ui('Needed by to')} title={ui('Needed by to')} />
                  <input style={styles.smallInput} type="date" value={createdFromFilter} onChange={(event) => setCreatedFromFilter(event.target.value)} aria-label={ui('Created from')} title={ui('Created from')} />
                  <input style={styles.smallInput} type="date" value={createdToFilter} onChange={(event) => setCreatedToFilter(event.target.value)} aria-label={ui('Created to')} title={ui('Created to')} />
                  <select style={styles.smallSelect} value={productCategoryFilter} onChange={(event) => setProductCategoryFilter(event.target.value)}>
                    <option value="">{ui('All product categories')}</option>
                    {productCategoryOptions.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </div>
              )}
          </div>
          {queueFilterError && <p style={styles.errorBox}>{queueFilterError}</p>}
          {capabilities.canFulfillInventoryRequisitions && bulkEligibleRequisitions.length > 0 && (
            <div style={styles.bulkFulfillmentPanel} data-tenant-form-region="titled">
              <div style={styles.lineHeader}>
                <h4 style={styles.sectionTitle} data-tenant-form-region-heading="plain">{ui('Bulk fulfill selected requests')}</h4>
                <span style={styles.muted}>{formatNumber(bulkFulfillmentIds.filter((id) => visibleBulkFulfillmentIds.has(id)).length)} {ui('selected')}</span>
              </div>
              <div style={styles.filterRow}>
                <select
                  style={styles.smallSelect}
                  value={bulkFulfillmentLocationId}
                  onChange={(event) => setBulkFulfillmentLocationId(event.target.value)}
                >
                  <option value="">{ui('Use each request source location')}</option>
                  {activeLocationOptions.map((location) => (
                    <option key={location.id} value={location.id}>{location.name}{location.retired ? ` (${ui('retired')})` : ''}</option>
                  ))}
                </select>
                <input
                  style={styles.searchInput}
                  value={bulkFulfillmentNote}
                  onChange={(event) => setBulkFulfillmentNote(event.target.value)}
                  placeholder={bulkThresholdGoverned ? `${ui('Default note,')} ${formatNumber(bulkApprovalThresholdNoteMinLength)}+ ${ui('characters for threshold requests')}` : ui('Default fulfillment note for all remaining lines')}
                />
                <button
                  type="button"
                  style={styles.primaryButton}
                  disabled={!canBulkFulfill || bulkFulfillmentMutation.isPending}
                  data-tenant-workflow-action="receive" onClick={() => bulkFulfillmentMutation.mutate()}
                >
                  {bulkFulfillmentMutation.isPending ? ui('Bulk fulfilling…') : ui('Fulfill all remaining')}
                </button>
                {bulkFulfillmentIds.length > 0 && (
                  <button type="button" style={styles.secondaryButton} onClick={clearBulkFulfillmentSelection}>{ui('Clear bulk selection')}</button>
                )}
              </div>
              {bulkIneligibleCount > 0 && <p style={styles.warningBox}>{formatNumber(bulkIneligibleCount)} {ui('selected request(s) are not approved or partially fulfilled.')}</p>}
              {bulkThresholdGoverned && !bulkFulfillmentNoteMeetsThreshold && (
                <p style={styles.warningBox}>{ui('Bulk threshold fulfillment requires a default note of at least')} {formatNumber(bulkApprovalThresholdNoteMinLength)} {ui('characters')} ({formatNumber(bulkFulfillmentNoteLength)}/{formatNumber(bulkApprovalThresholdNoteMinLength)}).</p>
              )}
              {bulkEligibleRequisitions.length > 0 && (
                <div style={bulkReadinessBlocksFulfillment ? styles.errorBox : styles.readinessPanel}>
                  <div style={styles.lineHeader}>
                    <strong>{ui('Bulk readiness preview')}</strong>
                    <span style={styles.inlineActions}>
                      {bulkReadinessQuery.isFetching && <span style={styles.muted}>{ui('Checking selected requests…')}</span>}
                      {bulkReadinessQuery.data?.results?.length ? (
                        <button type="button" style={styles.secondaryButtonSmall} onClick={exportBulkReadinessResults} data-tenant-file-action="true">{ui('Export readiness CSV')}</button>
                      ) : null}
                    </span>
                  </div>
                  {bulkReadinessQuery.data ? (
                    <>
                      <p style={styles.muted}>
                        {formatNumber(bulkReadinessQuery.data.ready_requisition_count)} {ui('ready ·')} {formatNumber(bulkReadinessQuery.data.blocked_requisition_count)} {ui('blocked ·')} {formatNumber(bulkReadinessQuery.data.warning_count)} {ui('warning(s)')}
                      </p>
                      {bulkReadinessQuery.data.approval_threshold_governed_requisition_count !== undefined && (
                        <p style={styles.muted}>
                          {formatNumber(bulkReadinessQuery.data.approval_threshold_governed_requisition_count)} {ui('threshold-governed ·')} {formatNumber(bulkReadinessQuery.data.threshold_fulfillment_line_note_below_minimum_count)} {ui('fulfillment line note(s) below minimum')}
                        </p>
                      )}
                      {bulkReadinessQuery.data.blocked_requisition_numbers?.length ? (
                        <p style={styles.warningText}>{ui('Blocked:')} {bulkReadinessQuery.data.blocked_requisition_numbers.join(', ')}</p>
                      ) : null}
                      {Object.entries(bulkReadinessQuery.data.blocker_code_counts || {}).length > 0 && (
                        <p style={styles.warningText}>{ui('Blockers:')} {Object.entries(bulkReadinessQuery.data.blocker_code_counts || {}).map(([code, count]) => `${humanizeCode(code)} (${formatNumber(count)})`).join(', ')}</p>
                      )}
                      {bulkReadinessQuery.data.results?.length ? (
                        <div style={styles.bulkReadinessResultList}>
                          {bulkReadinessQuery.data.results.slice(0, 8).map((result, index) => (
                            <div key={result.requisition_id || result.requisition_number || index} style={result.ready ? styles.bulkReadinessResultReady : styles.bulkReadinessResultBlocked}>
                              <strong>{result.requisition_number || result.requisition_id || `${ui('Selected request')} ${formatNumber(index + 1)}`}</strong>
                              <span>{result.ready ? ui('Ready') : ui('Blocked')} · {formatNumber(result.lines?.filter((line) => line.ready).length || 0)} {ui('ready line(s) ·')} {formatNumber(result.lines?.length || 0)} {ui('total line(s)')}</span>
                              {result.approval_threshold_notes_required && (
                                <span>{ui('Threshold-governed · line note minimum')} {formatNumber(result.threshold_fulfillment_line_note_min_length)} · {ui('below minimum')} {formatNumber(result.threshold_fulfillment_line_note_below_minimum_count)}</span>
                              )}
                              {result.blockers?.length ? (
                                <span style={styles.warningText}>{ui('Blockers:')} {result.blockers.slice(0, 3).map((blocker) => humanizeCode(blocker.code)).join(', ')}</span>
                              ) : null}
                              {result.warnings?.length ? (
                                <span style={styles.muted}>{ui('Warnings:')} {result.warnings.slice(0, 3).map((warning) => humanizeCode(warning.code)).join(', ')}</span>
                              ) : null}
                            </div>
                          ))}
                          {bulkReadinessQuery.data.results.length > 8 && (
                            <span style={styles.muted}>+{formatNumber(bulkReadinessQuery.data.results.length - 8)} {ui('more readiness result(s)')}</span>
                          )}
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <p style={styles.muted}>{ui('Select eligible requests to preview stock and threshold blockers before bulk fulfillment.')}</p>
                  )}
                </div>
              )}
              {bulkEligibleRequisitions.length > 0 && (
                <p style={styles.muted}>{ui('Bulk fulfillment records all remaining quantities for')} {formatNumber(bulkEligibleRequisitions.length)} {ui('eligible request(s) using the audited backend bulk endpoint.')}</p>
              )}
            </div>
          )}
          {requisitionsQuery.isLoading && <p style={styles.muted}>{ui('Loading requisitions…')}</p>}
          {queueRows.map((item) => {
            const bulkSelectable = ['approved', 'partially_fulfilled'].includes(String(item.status));
            const bulkSelected = bulkFulfillmentIds.includes(item.id);
            const causesSidebarAttention = requisitionAttentionIds.has(item.id);
            return (
              <div
                key={item.id}
                style={{ ...styles.queueItemRow, ...(causesSidebarAttention ? sidebarAttentionItemStyle : {}) }}
                data-sidebar-attention-item={causesSidebarAttention ? "true" : undefined}
              >
                {capabilities.canFulfillInventoryRequisitions && (
                  <label style={bulkSelectable ? styles.bulkSelectLabel : styles.bulkSelectLabelDisabled} title={bulkSelectable ? ui('Select for bulk all-remaining fulfillment') : ui('Only approved or partially fulfilled requests can be bulk fulfilled')}>
                    <input
                      type="checkbox"
                      checked={bulkSelected}
                      disabled={!bulkSelectable}
                      onChange={() => toggleBulkFulfillmentSelection(item.id)}
                    />
                  </label>
                )}
                <button
                  type="button"
                  style={item.id === selectedId ? styles.selectedListItem : styles.listItem}
                  onClick={() => selectRequisition(item.id)}
                >
                  <span style={styles.listTitle}>{item.requisition_number}</span>
                  {causesSidebarAttention ? <span style={styles.queueFullWidth}><SidebarAttentionMarker label={ui('Attention required')} /></span> : null}
                  <span style={{ ...statusStyle(item.status), gridColumn: '2', gridRow: '1', justifySelf: 'end', alignSelf: 'start', whiteSpace: 'nowrap' }}>{requisitionStatusLabel(item.status)}</span>
                  <span style={styles.queueMutedDetail}>{item.requesting_department} · {localizedCodeLabel(item.priority, ui)}</span>
                  {item.sla_state && (
                    <span style={styles.queueWarningDetail}>
                      {slaStateLabel(item.sla_state)}{slaStateDetail(item) ? ` · ${slaStateDetail(item)}` : ''}
                    </span>
                  )}
                  {item.approval_threshold_level && (
                    <span style={item.approval_threshold_level === 'standard' ? styles.queueMutedDetail : styles.queueWarningDetail}>
                      {approvalThresholdLabel(item.approval_threshold_level)}{item.approval_threshold_reason ? ` · ${approvalThresholdReasonLabel(item.approval_threshold_reason)}` : ''}{item.approval_threshold_next_level ? ` · ${formatNumber(item.approval_threshold_value_gap)} ${ui('to')} ${approvalThresholdLabel(item.approval_threshold_next_level)}` : ''}
                    </span>
                  )}
                  {formatApprovalThresholdQueueNoteDepth(item, ui, locale) && (
                    <span style={item.approval_threshold_note_depth_state === 'complete' ? styles.queueMutedDetail : styles.queueWarningDetail}>
                      {formatApprovalThresholdQueueNoteDepth(item, ui, locale)}
                    </span>
                  )}
                  <span style={styles.queueMutedDetail}>{formatNumber(item.fulfilled_quantity_total)} / {formatNumber(item.requested_quantity_total)} {ui('fulfilled')}</span>
                  {item.partial_fulfillment_state && (
                    <span style={item.partial_fulfillment_state === 'stale_partial' ? styles.queueWarningDetail : styles.queueMutedDetail}>
                      {ui('Partial fulfillment:')} {item.partial_fulfillment_state === 'stale_partial' ? ui('stale') : ui('active')}{item.partial_fulfillment_age_days !== null && item.partial_fulfillment_age_days !== undefined ? ` · ${formatNumber(item.partial_fulfillment_age_days)}${ui('d')}` : ''}
                    </span>
                  )}
                  <span style={styles.queueMutedDetail}>{ui('Est. remaining value:')} {formatMoney(item.remaining_estimated_value_total)}</span>
                </button>
              </div>
            );
          })}
          {!requisitionsQuery.isLoading && !queueFilterError && queueRows.length === 0 && (
            <p style={styles.muted}>{ui('No requisitions match the current filters.')}</p>
          )}
          <div style={styles.pager}>
            <label style={styles.pagerInfo}>
              {ui('Rows per page')}
              <select
                style={styles.smallSelect}
                value={queuePageSize}
                onChange={(event) => setQueuePageSize(Number(event.target.value))}
              >
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </label>
            <span style={styles.pagerInfo}>
              {queueRows.length > 0 ? `${ui('Showing')} ${formatNumber(queueRangeStart)}–${formatNumber(queueRangeEnd)}` : ui('No rows')} · {ui('Page')} {formatNumber(queuePage)}
            </span>
            <div style={styles.inlineActions}>
              <button
                type="button"
                style={styles.secondaryButtonSmall}
                disabled={queuePage === 1 || requisitionsQuery.isFetching}
                onClick={() => setQueuePage((current) => Math.max(1, current - 1))}
              >
                {ui('Previous')}
              </button>
              <button
                type="button"
                style={styles.secondaryButtonSmall}
                disabled={!queueHasNextPage || requisitionsQuery.isFetching || Boolean(queueFilterError)}
                onClick={() => setQueuePage((current) => current + 1)}
              >
                {ui('Next')}
              </button>
            </div>
          </div>
        </section>
      </section>

      <section
        ref={selectedRequestRef}
        tabIndex={-1}
        aria-label={ui('Selected request')}
        className="app-panel app-panel--padded"
        style={{ ...styles.card, scrollMarginTop: 104 }}
      >
        <div style={styles.sectionHeaderBlock}>
          <OperationalSectionHeader
            iconPath="/inventory-requisitions"
            title={ui('Selected request')}
            description={ui('Review request details, workflow history, reservation protection, fulfillment readiness, and available actions.')}
          />
        </div>
        {!selected && <p style={styles.muted}>{ui('Select a requisition to review details and actions.')}</p>}
        {selected && (
          <div>
            <div style={styles.detailGrid}>
              <div><strong>{selected.requisition_number}</strong><br /><span style={statusStyle(selected.status)}>{requisitionStatusLabel(selected.status)}</span></div>
              <div><strong>{ui('Department')}</strong><br />{selected.requesting_department}</div>
              <div><strong>{ui('Priority')}</strong><br />{localizedCodeLabel(selected.priority, ui)}</div>
              <div><strong>{ui('Needed by')}</strong><br />{formatDate(selected.needed_by)}</div>
              <div><strong>{ui('Source')}</strong><br />{selected.source_storage_location_name || '-'}</div>
              <div><strong>{ui('Target')}</strong><br />{selected.target_department || selected.target_storage_location_name || '-'}</div>
              <div><strong>{ui('Submitted')}</strong><br />{formatDateTime(selected.submitted_at)}<br /><span style={styles.muted}>{selected.submitted_by_user_name || ''}</span></div>
              <div><strong>{ui('Approved')}</strong><br />{formatDateTime(selected.approved_at)}<br /><span style={styles.muted}>{selected.approved_by_user_name || ''}</span></div>
              <div><strong>{ui('Rejected')}</strong><br />{formatDateTime(selected.rejected_at)}<br /><span style={styles.muted}>{selected.rejected_by_user_name || ''}</span></div>
              <div><strong>{ui('Cancelled')}</strong><br />{formatDateTime(selected.cancelled_at)}<br /><span style={styles.muted}>{selected.cancelled_by_user_name || ''}</span></div>
              <div><strong>{ui('Last fulfilled')}</strong><br />{formatDateTime(selected.last_fulfilled_at)}<br /><span style={styles.muted}>{selected.last_fulfilled_by_user_name || ''}</span></div>
              <div><strong>{ui('Partial fulfillment')}</strong><br />{selected.partial_fulfillment_state ? <span style={selected.partial_fulfillment_state === 'stale_partial' ? styles.warningText : styles.muted}>{selected.partial_fulfillment_state === 'stale_partial' ? ui('Stale partial') : ui('Active partial')}</span> : '-'}<br /><span style={styles.muted}>{selected.partial_fulfillment_age_days !== null && selected.partial_fulfillment_age_days !== undefined ? `${formatNumber(selected.partial_fulfillment_age_days)} ${ui('days since last fulfillment/update')}` : ''}</span></div>
              <div><strong>{ui('SLA state')}</strong><br />{selected.sla_state ? <span style={styles.warningText}>{slaStateLabel(selected.sla_state)}</span> : '-'}<br /><span style={styles.muted}>{slaStateDetail(selected)}</span></div>
              <div><strong>{ui('Approval threshold')}</strong><br />{selected.approval_threshold_level ? <span style={selected.approval_threshold_level === 'standard' ? styles.muted : styles.warningText}>{approvalThresholdLabel(selected.approval_threshold_level)}</span> : '-'}<br /><span style={styles.muted}>{approvalThresholdReasonLabel(selected.approval_threshold_reason)}{selected.approval_threshold_next_level ? ` · ${formatNumber(selected.approval_threshold_value_gap)} ${ui('to')} ${approvalThresholdLabel(selected.approval_threshold_next_level)}` : ''}</span></div>
              <div><strong>{ui('Estimated value')}</strong><br />{ui('Requested:')} {formatMoney(selected.requested_estimated_value_total)}<br /><span style={styles.muted}>{ui('Remaining:')} {formatMoney(selected.remaining_estimated_value_total)}</span></div>
              <div><strong>{ui('Updated')}</strong><br />{formatDateTime(selected.updated_at)}</div>
            </div>
            {selected.status === 'draft' && capabilities.canCreateInventoryRequisitions && canManageSelectedDraftByOwnership && (
              <div style={styles.actionsRow}>
                <button type="button" style={styles.secondaryButton} onClick={loadSelectedDraftForEditing} data-tenant-record-action="edit">{ui('Edit draft details')}</button>
              </div>
            )}
            {linkedReservation && (
              <div style={styles.successBox}>
                <strong>{ui('Linked reservation')}</strong> {linkedReservation.reservation_number} · {ui('Status')}: {humanizeCode(linkedReservation.status)}
                {capabilities.canViewInventoryReservations && (
                  <button
                    type="button"
                    style={{ ...styles.secondaryButton, marginLeft: 10 }}
                    onClick={() => navigate(`/inventory-reservations?reservationId=${encodeURIComponent(linkedReservation.id)}`)}
                  >
                    {ui('Open linked reservation')}
                  </button>
                )}
              </div>
            )}
            {canCreateLinkedReservation && (
              <div style={styles.actionsRow}>
                <button
                  type="button"
                  style={styles.secondaryButton}
                  disabled={createLinkedReservationMutation.isPending}
                  onClick={() => createLinkedReservationMutation.mutate({
                    id: selected.id,
                    activate: capabilities.canAllocateInventoryReservations
                  })}
                 data-tenant-form-action="create">
                  {createLinkedReservationMutation.isPending ? ui('Creating linked reservation…') : ui('Create linked reservation')}
                </button>
                <span style={styles.muted}>{ui('Creates the reservation from this request so source ownership and open quantities stay validated.')}</span>
              </div>
            )}
            {selected.status === 'draft' && approvalThresholdNotesRequired && !draftNotesMeetThresholdDepth && (
              <p style={styles.warningBox}>{ui('Draft notes of at least')} {formatNumber(selectedApprovalThresholdNoteMinLength)} {ui('characters are required before submitting this')} {approvalThresholdLabel(selected.approval_threshold_level)} {ui('request')}.</p>
            )}
            {selected.status === 'draft' && approvalThresholdNotesRequired && !selectedDraftLineNotesMeetThresholdDepth && (
              <p style={styles.warningBox}>{ui('Each draft request line needs notes of at least')} {formatNumber(selectedApprovalThresholdNoteMinLength)} {ui('characters before submitting this')} {approvalThresholdLabel(selected.approval_threshold_level)} {ui('request')} ({formatNumber(selectedDraftLineNotesBelowMinimumCount)} {selectedDraftLineNotesBelowMinimumCount === 1 ? ui('line below minimum') : ui('lines below minimum')}).</p>
            )}
            {approvalThresholdGovernanceRequirements.length > 0 && (
              <div style={styles.warningBox}>
                <strong>{ui('Approval threshold action requirements')}</strong>
                <ul style={styles.compactList}>
                  {approvalThresholdGovernanceRequirements.map((requirement) => (
                    <li key={requirement}>{requirement}</li>
                  ))}
                </ul>
              </div>
            )}
            {selected.approval_notes && <p style={styles.successBox}>{ui('Approval notes:')} {selected.approval_notes}</p>}
            {selected.rejection_reason && <p style={styles.errorBox}>{ui('Rejection reason:')} {selected.rejection_reason}</p>}
            {selected.cancellation_reason && <p style={styles.warningBox}>{ui('Cancellation reason:')} {selected.cancellation_reason}</p>}
            {selected.notes && <p style={styles.noteBox}>{selected.notes}</p>}

            <div style={styles.tableWrapper}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>{ui('Product')}</th>
                    <th style={styles.th}>{ui('Requested')}</th>
                    <th style={styles.th}>{ui('Fulfilled')}</th>
                    <th style={styles.th}>{ui('Remaining')}</th>
                    <th style={styles.th}>{ui('Est. remaining value')}</th>
                    <th style={styles.th}>{ui('Request note depth')}</th>
                    {showFulfillmentEditor && (
                      <>
                        <th style={styles.th}>{ui('Fulfill now')}</th>
                        <th style={styles.th}>{ui('Fulfillment note')}</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {selected.items?.map((item) => {
                    const remaining = Math.max(0, Number(item.remaining_quantity ?? Number(item.requested_quantity) - Number(item.fulfilled_quantity)) || 0);
                    const fulfillmentQuantity = Number(fulfillmentLines[item.id] || 0);
                    const fulfillmentNoteLength = fulfillmentLineNotes[item.id]?.trim().length || 0;
                    const readinessLine = readinessQuery.data?.lines?.find((line) => line.requisition_item_id === item.id);
                    const serialTrackingEnabled = Boolean(readinessLine?.serial_tracking_enabled);
                    const selectedSerialNumbers = parseFulfillmentSerialNumbers(fulfillmentSerialNumbers[item.id]);
                    const requiredSerialCount = Number(readinessLine?.required_serial_count || 0);
                    const fulfillmentNoteDepthRequired = approvalThresholdNotesRequired && fulfillmentQuantity > 0;
                    const fulfillmentNoteMeetsThresholdDepth = !fulfillmentNoteDepthRequired || fulfillmentNoteLength >= selectedApprovalThresholdNoteMinLength;
                    return (
                      <tr key={item.id}>
                        <td style={styles.td}>{item.product_name || item.product_id}<br /><span style={styles.muted}>{item.product_unit || ''}</span></td>
                        <td style={styles.td}>{formatNumber(item.requested_quantity)}</td>
                        <td style={styles.td}>{formatNumber(item.fulfilled_quantity)}</td>
                        <td style={styles.td}>{formatNumber(remaining)}</td>
                        <td style={styles.td}>{formatMoney(item.remaining_estimated_value)}</td>
                        <td style={styles.td}>
                          {item.notes ? <span>{item.notes}</span> : <span style={styles.muted}>{ui('No request note')}</span>}
                          {formatApprovalThresholdLineNoteDepth(item, ui, locale) && (
                            <><br /><span style={item.approval_threshold_line_note_meets_minimum ? styles.muted : styles.warningText}>{formatApprovalThresholdLineNoteDepth(item, ui, locale)}</span></>
                          )}
                        </td>
                        {showFulfillmentEditor && (
                          <>
                            <td style={styles.td}>
                          <input
                            style={styles.input}
                            type="number"
                            min="0"
                            max={remaining || undefined}
                            step="0.0001"
                            disabled={!canFulfill || fulfillAllRemaining || remaining <= 0}
                            value={fulfillmentLines[item.id] || ''}
                            onChange={(event) => {
                              setFulfillmentLines((current) => ({ ...current, [item.id]: event.target.value }));
                              setFulfillmentSerialNumbers((current) => ({ ...current, [item.id]: '' }));
                            }}
                          />
                          {selected.target_storage_location_id && serialTrackingEnabled && !fulfillAllRemaining && fulfillmentQuantity > 0 && (
                            <div style={{ marginTop: 8 }}>
                              <label style={styles.muted}>{ui('Serial numbers')} ({formatNumber(selectedSerialNumbers.length)}/{formatNumber(requiredSerialCount)})</label>
                              <textarea
                                style={{ ...styles.input, minHeight: 72, resize: 'vertical', marginTop: 4 }}
                                value={fulfillmentSerialNumbers[item.id] || ''}
                                onChange={(event) => setFulfillmentSerialNumbers((current) => ({ ...current, [item.id]: event.target.value }))}
                                placeholder={ui('One serial per unit; required only for products configured to require serials')}
                                disabled={!canFulfill || remaining <= 0}
                              />
                            </div>
                          )}
                        </td>
                        <td style={styles.td}>
                          <input
                            style={styles.input}
                            disabled={!canFulfill || fulfillAllRemaining || remaining <= 0}
                            value={fulfillmentLineNotes[item.id] || ''}
                            onChange={(event) => setFulfillmentLineNotes((current) => ({ ...current, [item.id]: event.target.value }))}
                            placeholder={fulfillmentNoteDepthRequired ? `${ui('At least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters required')}` : ui('Picker, handoff, or exception note')}
                          />
                          {fulfillmentNoteDepthRequired && (
                            <><br /><span style={fulfillmentNoteMeetsThresholdDepth ? styles.muted : styles.warningText}>{ui('Fulfillment note depth:')} {formatNumber(fulfillmentNoteLength)}/{formatNumber(selectedApprovalThresholdNoteMinLength)}</span></>
                          )}
                        </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {showWorkflowActions && (
              <div style={styles.workflowPanel} data-tenant-form-region="embedded">
                <label style={styles.field}>
                  {ui('Workflow notes / reason')}
                  <input
                    style={styles.input}
                    value={workflowNotes}
                    onChange={(event) => setWorkflowNotes(event.target.value)}
                    placeholder={approvalThresholdNotesRequired ? `${ui('At least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters required for threshold approve/reject/cancel/reopen')}` : ui('Required for reject/cancel/reopen')}
                  />
                </label>
                {approvalThresholdNotesRequired && (
                  <p style={styles.warningBox}>
                    {ui('Approval, rejection, cancellation, or reopen notes of at least')} {formatNumber(selectedApprovalThresholdNoteMinLength)} {ui('characters are required for this')} {approvalThresholdLabel(selected?.approval_threshold_level)} {ui('request')} ({approvalThresholdReasonLabel(selected?.approval_threshold_reason)}). {ui('Current note depth:')} {formatNumber(workflowNotesLength)}/{formatNumber(selectedApprovalThresholdNoteMinLength)}.
                  </p>
                )}
                <div style={styles.actionsRow}>
                  {showSubmitAction && (
                    <button style={styles.secondaryButton} disabled={!canSubmit || workflowMutation.isPending} data-tenant-workflow-action="operation" onClick={() => runWorkflow('submit')}>{ui('Submit')}</button>
                  )}
                  {showApproveAction && (
                    <button style={styles.primaryButton} disabled={!canApprove || workflowMutation.isPending} data-tenant-workflow-action="approve" onClick={() => runWorkflow('approve')}>{ui('Approve')}</button>
                  )}
                  {showRejectAction && (
                    <button style={styles.dangerButton} disabled={!canReject || !workflowNotes.trim() || workflowMutation.isPending} data-tenant-workflow-action="reject" onClick={() => runWorkflow('reject')}>{ui('Reject')}</button>
                  )}
                  {showCancelAction && (
                    <button style={styles.dangerButton} disabled={!canCancel || !workflowNotes.trim() || workflowMutation.isPending} data-tenant-workflow-action="business-cancel" onClick={() => runWorkflow('cancel')}>{ui('Cancel')}</button>
                  )}
                  {showReopenAction && (
                    <button style={styles.secondaryButton} disabled={!canReopen || !workflowNotes.trim() || workflowMutation.isPending} data-tenant-workflow-action="operation" onClick={() => runWorkflow('reopen')}>{ui('Reopen to draft')}</button>
                  )}
                </div>
              </div>
            )}

            {selected.status === 'fulfilled' && (
              <p style={styles.successBox}>{ui('Fulfillment is complete. No further stock issue can be recorded for this requisition. The fulfillment history remains available below.')}</p>
            )}
            {showFulfillmentEditor && (
              <div style={styles.workflowPanel} data-tenant-form-region="embedded">
              <label style={styles.field}>
                {ui('Fulfillment source location')}
                <select
                  style={styles.input}
                  value={fulfillmentLocationId || selected.source_storage_location_id || ''}
                  disabled={!canFulfill}
                  onChange={(event) => setFulfillmentLocationId(event.target.value)}
                >
                  <option value="">{ui('Select source location')}</option>
                  {activeLocationOptions
                    .filter((location) => String(location.id) !== String(selected.target_storage_location_id || ''))
                    .map((location) => (
                      <option key={location.id} value={location.id}>{location.name}{location.retired ? ` (${ui('retired')})` : ''}</option>
                    ))}
                </select>
                {selected.target_storage_location_name ? <span style={styles.muted}>{ui('Target location')}: {selected.target_storage_location_name}</span> : null}
              </label>
              <label style={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={fulfillAllRemaining}
                  disabled={!canFulfill}
                  onChange={(event) => {
                    setFulfillAllRemaining(event.target.checked);
                    if (event.target.checked) {
                      setFulfillmentLines({});
                      setFulfillmentLineNotes({});
                      setFulfillmentSerialNumbers({});
                    }
                  }}
                />
                {ui('Fulfill all remaining lines for this request')}
              </label>
              {fulfillAllRemaining && (
                <label style={styles.field}>
                  {ui('Default all-remaining fulfillment note')}
                  <input
                    style={styles.input}
                    value={defaultFulfillmentNote}
                    disabled={!canFulfill}
                    onChange={(event) => setDefaultFulfillmentNote(event.target.value)}
                    placeholder={approvalThresholdNotesRequired ? `${ui('At least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters required')}` : ui('Applied to each remaining fulfillment line')}
                  />
                </label>
              )}
              {approvalThresholdNotesRequired && !fulfillmentThresholdLinesMeetNoteDepth && (fulfillAllRemaining || selectedFulfillmentLineCount > 0) && (
                <p style={styles.warningBox}>
                  {fulfillAllRemaining
                    ? `${ui('Default fulfillment note must be at least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters for this')} ${approvalThresholdLabel(selected?.approval_threshold_level)} ${ui('request')} (${formatNumber(defaultFulfillmentNoteLength)}/${formatNumber(selectedApprovalThresholdNoteMinLength)}).`
                    : `${ui('Each fulfilled line needs a note of at least')} ${formatNumber(selectedApprovalThresholdNoteMinLength)} ${ui('characters for this')} ${approvalThresholdLabel(selected?.approval_threshold_level)} ${ui('request')}.`}
                </p>
              )}
              <button
                style={styles.primaryButton}
                disabled={!canFulfill || fulfillMutation.isPending || readinessQuery.data?.ready === false || (!fulfillAllRemaining && selectedFulfillmentLineCount === 0) || !fulfillmentThresholdLinesMeetNoteDepth}
                data-tenant-workflow-action="receive" onClick={() => fulfillMutation.mutate()}
              >
                {fulfillMutation.isPending ? ui('Fulfilling…') : ui('Record fulfillment')}
              </button>
              </div>
            )}

            {showFulfillmentEditor && (
              <div style={styles.readinessPanel}>
                <div style={styles.lineHeader}>
                  <h4 style={styles.sectionTitle}>{ui('Fulfillment readiness')}</h4>
                  {readinessQuery.isFetching && <span style={styles.muted}>{ui('Checking stock…')}</span>}
                </div>
                {readinessQuery.data?.blockers?.map((blocker) => (
                  <p key={`${blocker.code}-${blocker.product_name || blocker.message}`} style={styles.errorBox}>{blocker.message}</p>
                ))}
                {readinessQuery.data?.warnings?.map((warning) => (
                  <p key={`${warning.code}-${warning.product_name || warning.message}`} style={styles.warningBox}>{warning.message}</p>
                ))}
                {readinessQuery.data?.approval_threshold_notes_required && readinessQuery.data.threshold_fulfillment_line_notes_meet_minimum === false && (
                  <p style={styles.warningBox}>
                    {formatNumber(readinessQuery.data.threshold_fulfillment_line_note_below_minimum_count)} {ui('selected fulfillment line note(s) are below the')} {formatNumber(readinessQuery.data.threshold_fulfillment_line_note_min_length)} {ui('character threshold minimum.')}
                  </p>
                )}
                {readinessQuery.data?.lines?.length ? (
                  <>
                    <p style={styles.muted}>{ui('Available stock excludes quantities committed to active reservations. Fulfillment cannot use reserved stock.')}</p>
                    <div style={styles.tableWrapper}>
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          <th style={styles.th}>{ui('Product')}</th>
                          <th style={styles.th}>{ui('Remaining')}</th>
                          <th style={styles.th}>{ui('On hand')}</th>
                          <th style={styles.th}>{ui('Reserved')}</th>
                          <th style={styles.th}>{ui('Available')}</th>
                          <th style={styles.th}>{ui('Projected on hand')}</th>
                          <th style={styles.th}>{ui('Projected available')}</th>
                          <th style={styles.th}>{ui('Readiness')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {readinessQuery.data.lines.map((line) => (
                          <tr key={line.requisition_item_id}>
                            <td style={styles.td}>{line.product_name || line.product_id}<br /><span style={styles.muted}>{line.product_unit || ''}</span></td>
                            <td style={styles.td}>{formatNumber(line.remaining_quantity)}</td>
                            <td style={styles.td}>{line.on_hand_quantity === null || line.on_hand_quantity === undefined ? '-' : formatNumber(line.on_hand_quantity)}</td>
                            <td style={styles.td}>{line.reserved_quantity === null || line.reserved_quantity === undefined ? '-' : formatNumber(line.reserved_quantity)}</td>
                            <td style={styles.td}>{line.available_quantity === null ? '-' : formatNumber(line.available_quantity)}</td>
                            <td style={styles.td}>{line.projected_on_hand_quantity === null || line.projected_on_hand_quantity === undefined ? '-' : formatNumber(line.projected_on_hand_quantity)}</td>
                            <td style={styles.td}>{line.projected_quantity === null ? '-' : formatNumber(line.projected_quantity)}</td>
                            <td style={styles.td}>
                              <span style={line.ready ? styles.successBadge : styles.dangerBadge}>{line.ready ? (line.warning_code ? ui('Warning') : ui('Ready')) : localizedCodeLabel(line.blocker_code || 'blocked', ui)}</span>
                              {line.threshold_fulfillment_line_note_meets_minimum === false && (
                                <div style={styles.muted}>{ui('Note')} {formatNumber(line.threshold_fulfillment_line_note_length)}/{formatNumber(line.threshold_fulfillment_line_note_min_length)} {ui('characters')}</div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    </div>
                  </>
                ) : (
                  <p style={styles.muted}>{ui('Select a source location to check fulfillment readiness.')}</p>
                )}
              </div>
            )}

            <div style={styles.activityPanel}>
              <div style={styles.lineHeader}>
                <h4 style={styles.sectionTitle}>{ui('Activity timeline')}</h4>
                {activityQuery.isFetching && <span style={styles.muted}>{ui('Refreshing…')}</span>}
              </div>
              <div style={styles.commentComposer}>
                <input
                  style={styles.input}
                  value={activityComment}
                  onChange={(event) => setActivityComment(event.target.value)}
                  placeholder={ui('Add an internal activity note')}
                />
                <button
                  type="button"
                  style={styles.secondaryButton}
                  disabled={
                    !activityComment.trim() ||
                    (isApprovalThresholdGoverned(selected) && activityComment.trim().length < selectedApprovalThresholdNoteMinLength) ||
                    commentMutation.isPending
                  }
                  onClick={() => commentMutation.mutate()}
                 data-tenant-form-action="create">
                  {commentMutation.isPending ? ui('Adding…') : ui('Add note')}
                </button>
              </div>
              {isApprovalThresholdGoverned(selected) && (
                <p style={styles.muted}>{ui('Approval-threshold requisitions require activity notes of at least')} {formatNumber(selectedApprovalThresholdNoteMinLength)} {ui('characters')}.</p>
              )}
              {activityQuery.data?.length ? (
                <div style={styles.timelineList}>
                  {activityQuery.data.map((entry) => (
                    <div key={entry.id} style={styles.timelineItem}>
                      <strong style={styles.timelineTitle}>{ui(activityLabel(entry.action))}</strong>
                      <span style={styles.muted}>{formatDateTime(entry.created_at)} · {entry.user_name || ui('System')}</span>
                      {metadataText(entry.metadata, ui) && <span style={styles.muted}>{metadataText(entry.metadata, ui)}</span>}
                    </div>
                  ))}
                </div>
              ) : (
                <p style={styles.muted}>{ui('No audit activity recorded yet.')}</p>
              )}
            </div>

            <div style={styles.workflowPanel}>
              <div style={styles.lineHeader}>
                <h4 style={styles.sectionTitle}>{ui('Fulfillment history')}</h4>
                {fulfillmentHistoryQuery.isFetching && <span style={styles.muted}>{ui('Refreshing…')}</span>}
              </div>
              {fulfillmentHistoryQuery.data?.length ? (
                <div style={styles.tableWrapper}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>{ui('When')}</th>
                        <th style={styles.th}>{ui('Product')}</th>
                        <th style={styles.th}>{ui('Qty')}</th>
                        <th style={styles.th}>{ui('Source')}</th>
                        <th style={styles.th}>{ui('Target')}</th>
                        <th style={styles.th}>{ui('Notes')}</th>
                        <th style={styles.th}>{ui('By')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {fulfillmentHistoryQuery.data.map((line) => (
                        <tr key={line.id}>
                          <td style={styles.td}>{formatDateTime(line.fulfilled_at)}</td>
                          <td style={styles.td}>{line.product_name || line.product_id}<br /><span style={styles.muted}>{line.product_unit || ''}</span></td>
                          <td style={styles.td}>{formatNumber(line.quantity)}</td>
                          <td style={styles.td}>{line.source_storage_location_name || '-'}</td>
                          <td style={styles.td}>{line.target_storage_location_name || selected.target_storage_location_name || '-'}</td>
                          <td style={styles.td}>{line.notes || '-'}</td>
                          <td style={styles.td}>{line.fulfilled_by_user_name || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p style={styles.muted}>{ui('No fulfillment records yet.')}</p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

const styles: Record<string, CSSProperties> = {
  page: { display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 },
  sectionHeaderBlock: { marginBottom: 16 },
  summaryGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 16, alignItems: 'stretch' },
  compactMetrics: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: 12 },
  analyticsDetails: { border: '1px solid #e2e8f0', borderRadius: 12, background: '#fff', overflow: 'hidden' },
  analyticsSummary: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: '16px 20px', fontWeight: 800, cursor: 'pointer', background: '#f8fafc' },
  analyticsIntro: { margin: '16px 20px 0', color: '#64748b', fontSize: 13 },
  departmentRow: { display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid #e5e7eb', padding: '10px 0', fontSize: 13 },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 520px), 1fr))', gap: 16, alignItems: 'start' },
  queueCard: { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20, boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)', order: 1 },
  sideCard: { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20, boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)', order: 2 },
  card: { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 20, boxShadow: '0 2px 10px rgba(15, 23, 42, 0.04)' },
  sectionTitle: { margin: '0 0 14px', fontSize: 18, color: '#0f172a' },
  subsectionTitle: { margin: 0, fontSize: 15 },
  muted: { color: '#64748b', fontSize: 13 },
  twoColumns: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 },
  field: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 600, color: '#334155' },
  checkboxLabel: { display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, color: '#334155' },
  input: { border: '1px solid #cbd5e1', borderRadius: 8, padding: '9px 10px', font: 'inherit', minWidth: 0, background: '#fff', color: '#111827' },
  textarea: { border: '1px solid #cbd5e1', borderRadius: 8, padding: '9px 10px', font: 'inherit', minHeight: 76, resize: 'vertical', background: '#fff', color: '#111827' },
  smallSelect: { border: '1px solid #cbd5e1', borderRadius: 10, padding: '8px 10px', font: 'inherit', minWidth: 0, maxWidth: '100%' },
  smallInput: { border: '1px solid #cbd5e1', borderRadius: 10, padding: '8px 10px', font: 'inherit', minWidth: 0, maxWidth: '100%' },
  queueFilterPanel: { display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12, width: '100%' },
  quickFilterGroup: { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  advancedFilterGroup: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8, padding: 12, border: '1px solid #e5e7eb', borderRadius: 12, background: '#f8fafc' },
  lineHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, margin: '16px 0 10px' },
  lineGrid: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(90px, 110px) auto', gap: 8, marginBottom: 10, alignItems: 'stretch' },
  lineProductInput: { border: '1px solid #cbd5e1', borderRadius: 10, padding: '9px 10px', font: 'inherit', minWidth: 0, gridColumn: '1' },
  lineQuantityInput: { border: '1px solid #cbd5e1', borderRadius: 10, padding: '9px 10px', font: 'inherit', minWidth: 0, gridColumn: '2' },
  lineNotesInput: { border: '1px solid #cbd5e1', borderRadius: 10, padding: '9px 10px', font: 'inherit', minWidth: 0, gridColumn: '1 / 3' },
  lineRemoveButton: { border: '1px solid #fecaca', borderRadius: 10, padding: '10px 12px', background: '#fff1f2', color: '#be123c', fontWeight: 700, cursor: 'pointer', gridColumn: '3', gridRow: '1 / 3' },
  primaryButton: { border: '1px solid #2563eb', borderRadius: 8, padding: '10px 14px', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  secondaryButton: { border: '1px solid #cbd5e1', borderRadius: 8, padding: '10px 14px', background: '#fff', color: '#0f172a', fontWeight: 700, cursor: 'pointer' },
  secondaryButtonSmall: { border: '1px solid #cbd5e1', borderRadius: 9, padding: '7px 10px', background: '#fff', color: '#0f172a', fontWeight: 700, cursor: 'pointer' },
  dangerButton: { border: '1px solid #ef4444', borderRadius: 8, padding: '10px 14px', background: '#ef4444', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  queueItemRow: { display: 'grid', gridTemplateColumns: '32px minmax(0, 1fr)', gap: 8, alignItems: 'stretch', marginBottom: 8, minWidth: 0 },
  bulkResultList: { marginTop: 10, display: 'grid', gap: 8 },
  bulkResultRow: { border: '1px solid #bbf7d0', background: '#f0fdf4', borderRadius: 10, padding: 8, display: 'grid', gap: 3 },
  bulkReadinessResultList: { marginTop: 10, display: 'grid', gap: 8 },
  bulkReadinessResultReady: { border: '1px solid #bbf7d0', background: '#f0fdf4', borderRadius: 10, padding: 8, display: 'grid', gap: 3 },
  bulkReadinessResultBlocked: { border: '1px solid #fecaca', background: '#fff1f2', borderRadius: 10, padding: 8, display: 'grid', gap: 3 },
  bulkSelectLabel: { border: '1px solid #e5e7eb', background: '#fff', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' },
  bulkSelectLabelDisabled: { border: '1px solid #e5e7eb', background: '#f8fafc', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'not-allowed', opacity: 0.6 },
  listItem: { width: '100%', border: '1px solid #e5e7eb', background: '#fff', borderRadius: 12, padding: 12, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) max-content', gap: '5px 8px', textAlign: 'left', marginBottom: 0, cursor: 'pointer', minWidth: 0, alignItems: 'start' },
  selectedListItem: { width: '100%', border: '1px solid #93c5fd', background: '#eff6ff', borderRadius: 12, padding: 12, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) max-content', gap: '5px 8px', textAlign: 'left', marginBottom: 0, cursor: 'pointer', minWidth: 0, alignItems: 'start' },
  listTitle: { fontWeight: 800, gridColumn: '1', gridRow: '1', whiteSpace: 'nowrap', minWidth: 0 },
  queueFullWidth: { gridColumn: '1 / -1', minWidth: 0 },
  queueMutedDetail: { color: '#64748b', fontSize: 13, gridColumn: '1 / -1', minWidth: 0, overflowWrap: 'break-word' },
  queueWarningDetail: { color: '#92400e', fontSize: 13, gridColumn: '1 / -1', minWidth: 0, overflowWrap: 'break-word' },
  neutralBadge: { display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '3px 8px', background: '#f1f5f9', color: '#334155', fontSize: 12, fontWeight: 700 },
  warningBadge: { display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '3px 8px', background: '#fef3c7', color: '#92400e', fontSize: 12, fontWeight: 700 },
  activeBadge: { display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '3px 8px', background: '#dbeafe', color: '#1d4ed8', fontSize: 12, fontWeight: 700 },
  successBadge: { display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '3px 8px', background: '#dcfce7', color: '#166534', fontSize: 12, fontWeight: 700 },
  dangerBadge: { display: 'inline-flex', alignItems: 'center', borderRadius: 999, padding: '3px 8px', background: '#ffe4e6', color: '#be123c', fontSize: 12, fontWeight: 700 },
  detailGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginBottom: 16 },
  noteBox: { borderLeft: '4px solid #bfdbfe', background: '#eff6ff', padding: 12, borderRadius: 10 },
  successBox: { border: '1px solid #bbf7d0', background: '#f0fdf4', color: '#166534', borderRadius: 12, padding: 12 },
  tableWrapper: { overflowX: 'auto', border: '1px solid #e2e8f0', borderRadius: 10 },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', padding: 10, borderBottom: '1px solid #e5e7eb', fontSize: 12, color: '#475569', background: '#f8fafc' },
  td: { padding: 10, borderBottom: '1px solid #f1f5f9', verticalAlign: 'top' },
  workflowPanel: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, alignItems: 'end', marginTop: 16 },
  bulkFulfillmentPanel: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignItems: 'end', margin: '12px 0', padding: 12, border: '1px solid #dbeafe', borderRadius: 12, background: '#eff6ff' },
  actionsRow: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  readinessPanel: { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 },
  activityPanel: { display: 'flex', flexDirection: 'column', gap: 10, marginTop: 16 },
  commentComposer: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 },
  timelineList: { display: 'flex', flexDirection: 'column', gap: 10 },
  timelineItem: { border: '1px solid #e5e7eb', borderRadius: 12, padding: 12, display: 'flex', flexDirection: 'column', gap: 4 },
  timelineTitle: { textTransform: 'capitalize' },
  compactList: { margin: '8px 0 0', paddingLeft: 18 },
  filterRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  inlineActions: { display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  searchInput: { flex: '1 1 240px', border: '1px solid #cbd5e1', borderRadius: 10, padding: '8px 10px', font: 'inherit', minWidth: 0 },
  statsGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 },
  summaryRow: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  pager: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 16, paddingTop: 14, borderTop: '1px solid #e5e7eb' },
  pagerInfo: { display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, color: '#64748b', fontSize: 13 },
  warningText: { color: '#92400e', fontSize: 13 },
  warningBox: { border: '1px solid #fde68a', background: '#fffbeb', color: '#92400e', borderRadius: 12, padding: 12 },
  errorBox: { border: '1px solid #fecaca', background: '#fff1f2', color: '#be123c', borderRadius: 12, padding: 12 }
};
