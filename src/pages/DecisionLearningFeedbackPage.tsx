import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { apiRequest } from '../lib/api';
import { useAppTranslation } from '../i18n/I18nContext';
import type { AppLocale } from '../i18n/config';
import { formatLocalizedNumber } from '../i18n/formatters';
import { formatLocalizedCurrency, formatLocalizedDateTime } from '../i18n/formatters';
import { TENANT_PERMISSIONS, hasPermission } from '../lib/permissions';
import { getCurrentTenantUserId } from '../lib/auth';
import { getActiveTenantCurrency } from '../lib/tenantCurrency';
import { TenantNavIcon } from '../components/ui/TenantNavIcon';
import { SidebarAttentionMarker, SidebarAttentionTabDot } from '../components/ui/SidebarAttentionMarker';
import { sidebarAttentionItemStyle } from '../components/ui/SidebarAttentionStyles';
import {
  OperationalWorkspaceHero,
  // OperationalWorkspaceMetaPill, // hidden from tenant-facing Learning Feedback hero
  OperationalWorkspaceStatCard,
  OperationalWorkspaceStats,
  OperationalWorkspaceStatus,
  OperationalWorkspaceTab,
  OperationalWorkspaceTabs
} from '../components/ui/OperationalWorkspace';
import './decisionIntelligencePages.css';
import './DecisionLearningFeedbackPage.css';

type FeedbackMode = 'learning-outcomes' | 'forecast-accuracy' | 'policy-effectiveness' | 'optimization-results';
type LearningFeedbackView = 'feedback' | 'readiness';
type EvidenceBucket = 'outcomes' | 'forecast_accuracy' | 'policy_effectiveness' | 'optimization_results';
type FeedbackSourceOption = { id: string; option_key: string; title: string; status: string; summary?: string | null; projected_outcome?: Record<string, unknown>; tradeoff_summary?: Record<string, unknown>; aggregate_score?: number | null; confidence_score?: number | null };
type FeedbackSource = { id: string; source_key: string; title: string; domain: string; status: string; prefill?: Record<string, unknown>; options?: FeedbackSourceOption[] };
type FeedbackSourceResponse = { feedback_type: FeedbackMode; sources: FeedbackSource[] };
type FeedbackReviewer = { id: string; name?: string | null; email?: string | null };
type FeedbackReviewerResponse = { reviewers?: FeedbackReviewer[] };
type PageInfo = { total?: number; offset?: number; limit?: number; has_previous?: boolean; has_next?: boolean };

type ContinuousLearningSummary = {
  tenant_id?: string;
  feature?: string;
  filters?: Record<string, unknown>;
  outcomes?: Array<Record<string, unknown>>;
  forecast_accuracy?: Array<Record<string, unknown>>;
  policy_effectiveness?: Array<Record<string, unknown>>;
  optimization_results?: Array<Record<string, unknown>>;
  pagination?: Record<EvidenceBucket, PageInfo>;
  recommendation_outcome_foundation?: {
    phase?: string;
    phase_name?: string;
    phase_step?: string;
    foundation_type?: string;
    completion_definition?: string;
    recommendation_outcome_count?: number;
    linked_recommendation_outcome_count?: number;
    measured_recommendation_outcome_count?: number;
    lifecycle_generated_count?: number;
    lifecycle_approved_count?: number;
    lifecycle_executed_count?: number;
    lifecycle_measured_count?: number;
    lifecycle_scored_count?: number;
    execution_linked_recommendation_outcome_count?: number;
    full_lifecycle_trace_count?: number;
    business_value_measured_count?: number;
    impact_measured_count?: number;
    measurement_window_count?: number;
    validated_recommendation_outcome_count?: number;
    negative_recommendation_outcome_count?: number;
    needs_review_recommendation_outcome_count?: number;
    successful_recommendation_outcome_count?: number;
    partially_successful_recommendation_outcome_count?: number;
    neutral_recommendation_outcome_count?: number;
    failed_recommendation_outcome_count?: number;
    inconclusive_recommendation_outcome_count?: number;
    unclassified_recommendation_outcome_count?: number;
    recommendation_outcome_review_required_count?: number;
    recommendation_outcome_classified_count?: number;
    financial_impact_measured_count?: number;
    positive_financial_impact_count?: number;
    negative_financial_impact_count?: number;
    stockout_prevented_count?: number;
    overstock_prevented_count?: number;
    waste_reduction_outcome_count?: number;
    service_level_improved_outcome_count?: number;
    business_impact_evidence_count?: number;
    total_financial_impact_amount?: number | null;
    total_financial_impact_by_currency?: Array<{ currency_code: string; amount: number }>;
    financial_impact_currency?: string | null;
    mixed_financial_impact_currency?: boolean;
    total_waste_reduced_quantity?: number;
    average_service_level_delta_percent?: number | null;
    outcome_link_coverage_percent?: number;
    outcome_measurement_coverage_percent?: number;
    full_lifecycle_trace_coverage_percent?: number;
    impact_measurement_coverage_percent?: number;
    outcome_classification_coverage_percent?: number;
    business_impact_evidence_coverage_percent?: number;
    target_evidence_coverage_percent?: number;
    target_attainment_rate_percent?: number;
    financial_impact_coverage_percent?: number;
    target_evidence_count?: number;
    baseline_target_outcome_count?: number;
    actual_target_outcome_count?: number;
    target_met_count?: number;
    target_missed_count?: number;
    measurement_quality_evidence_count?: number;
    measurement_method_count?: number;
    measurement_source_count?: number;
    measurement_owner_count?: number;
    measurement_sample_count?: number;
    measurement_data_quality_count?: number;
    low_measurement_quality_count?: number;
    attribution_evidence_count?: number;
    attribution_method_count?: number;
    attribution_confidence_count?: number;
    low_attribution_confidence_count?: number;
    counterfactual_reference_count?: number;
    recommendation_review_open_count?: number;
    recommendation_review_resolved_count?: number;
    recommendation_review_rejected_count?: number;
    recommendation_review_deferred_count?: number;
    recommendation_review_evidence_count?: number;
    recommendation_reviewed_count?: number;
    recommendation_evaluation_scheduled_count?: number;
    recommendation_evaluation_completed_count?: number;
    recommendation_evaluation_overdue_count?: number;
    recommendation_evaluation_waived_count?: number;
    recommendation_evaluation_owner_count?: number;
    recommendation_evaluation_evidence_count?: number;
    recommendation_outcome_audit_packet_count?: number;
    recommendation_outcome_fingerprinted_count?: number;
    recommendation_outcome_duplicate_fingerprint_count?: number;
    recommendation_outcome_acceptance_accepted_count?: number;
    recommendation_outcome_acceptance_rejected_count?: number;
    recommendation_outcome_acceptance_deferred_count?: number;
    recommendation_outcome_acceptance_pending_count?: number;
    recommendation_outcome_acceptance_owner_count?: number;
    recommendation_outcome_acceptance_timestamp_count?: number;
    recommendation_outcome_acceptance_evidence_count?: number;
    recommendation_outcome_acceptance_integrity_ready_count?: number;
    recommendation_outcome_acceptance_integrity_blocked_count?: number;
    recommendation_outcome_acceptance_integrity_pending_count?: number;
    recommendation_outcome_acceptance_integrity_evidence_count?: number;
    recommendation_outcome_corrective_action_required_count?: number;
    recommendation_outcome_corrective_action_resolved_count?: number;
    recommendation_outcome_corrective_action_open_count?: number;
    recommendation_outcome_corrective_action_overdue_count?: number;
    recommendation_outcome_corrective_action_owner_count?: number;
    recommendation_outcome_corrective_action_evidence_count?: number;
    recommendation_outcome_corrective_action_blocked_count?: number;
    recommendation_outcome_portfolio_count?: number;
    recommendation_outcome_commercially_supported_portfolio_count?: number;
    recommendation_outcome_portfolio_review_required_count?: number;
    recommendation_outcome_learning_signal_count?: number;
    recommendation_outcome_learning_signal_evidence_count?: number;
    recommendation_outcome_learning_signal_next_action_count?: number;
    recommendation_outcome_reinforce_signal_count?: number;
    recommendation_outcome_tune_signal_count?: number;
    recommendation_outcome_suppress_signal_count?: number;
    recommendation_outcome_review_signal_count?: number;
    recommendation_outcome_learning_action_assigned_count?: number;
    recommendation_outcome_learning_action_completed_count?: number;
    recommendation_outcome_learning_action_owner_count?: number;
    recommendation_outcome_learning_action_evidence_count?: number;
    recommendation_outcome_learning_action_overdue_count?: number;
    recommendation_outcome_learning_action_blocked_count?: number;
    recommendation_outcome_learning_action_escalation_required_count?: number;
    recommendation_outcome_learning_action_escalation_clear_percent?: number;
    recommendation_outcome_learning_action_escalation_evidence?: {
      escalation_posture?: string;
      learning_action_count?: number;
      blocked_learning_action_count?: number;
      overdue_learning_action_count?: number;
      escalation_required_count?: number;
      escalation_items?: Array<{
        outcome_key?: string;
        outcome_label?: string | null;
        recommendation_id?: string | null;
        recommendation_key?: string | null;
        recommendation_label?: string | null;
        learning_signal?: string;
        learning_action_status?: string;
        learning_action_owner?: string | null;
        learning_action_due_at?: string | null;
        escalation_reason?: string;
      }>;
    };
    recommendation_outcome_portfolio_commercial_support_coverage_percent?: number;
    recommendation_outcome_portfolio_evidence?: {
      portfolio_count?: number;
      commercially_supported_portfolio_count?: number;
      portfolio_review_required_count?: number;
      portfolio_commercial_support_coverage_percent?: number;
      portfolio_posture?: string;
      portfolio_evidence_items?: Array<{
        recommendation_portfolio_key?: string;
        recommendation_label?: string | null;
        learning_domain?: string;
        outcome_count?: number;
        successful_count?: number;
        partially_successful_count?: number;
        failed_count?: number;
        accepted_count?: number;
        corrective_action_required_count?: number;
        corrective_action_resolved_count?: number;
        total_financial_impact_amount?: number | null;
        financial_impact_currency?: string | null;
        financial_impact_by_currency?: Array<{ currency_code: string; amount: number }>;
        mixed_financial_impact_currency?: boolean;
        success_rate_percent?: number;
        failure_rate_percent?: number;
        acceptance_rate_percent?: number;
        corrective_action_closure_rate_percent?: number;
        average_measurement_quality_score?: number | null;
        average_attribution_confidence_score?: number | null;
        portfolio_posture?: string;
      }>;
    };
    commercially_ready_recommendation_outcome_count?: number;
    commercially_blocked_recommendation_outcome_count?: number;
    recommendation_outcome_commercial_readiness_score_percent?: number;
    recommendation_outcome_commercial_readiness_gate_status?: string;
    recommendation_outcome_commercial_readiness_blocker_count?: number;
    recommendation_outcome_commercial_readiness_blockers?: Array<{
      blocker_key?: string;
      blocker_label?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      manual_resolution_task?: string;
    }>;
    recommendation_outcome_phase_a_closure_status?: string;
    recommendation_outcome_phase_a_capability_status?: string;
    recommendation_outcome_phase_a_closure_evidence?: {
      closure_status?: string;
      implemented_capability_status?: string;
      runtime_data_status?: string;
      closure_definition?: string;
      implemented_capabilities?: string[];
      outcome_count?: number;
      commercially_ready_outcome_count?: number;
      blocker_count?: number;
      readiness_score_percent?: number;
      next_phase?: string;
    };
    measurement_quality_evidence_coverage_percent?: number;
    measurement_method_coverage_percent?: number;
    measurement_source_coverage_percent?: number;
    measurement_owner_coverage_percent?: number;
    attribution_evidence_coverage_percent?: number;
    attribution_method_coverage_percent?: number;
    counterfactual_reference_coverage_percent?: number;
    recommendation_review_resolution_coverage_percent?: number;
    recommendation_review_evidence_coverage_percent?: number;
    recommendation_evaluation_schedule_coverage_percent?: number;
    recommendation_evaluation_completion_coverage_percent?: number;
    recommendation_evaluation_evidence_coverage_percent?: number;
    recommendation_outcome_audit_packet_coverage_percent?: number;
    recommendation_outcome_fingerprint_coverage_percent?: number;
    recommendation_outcome_acceptance_coverage_percent?: number;
    recommendation_outcome_acceptance_evidence_coverage_percent?: number;
    recommendation_outcome_acceptance_integrity_coverage_percent?: number;
    recommendation_outcome_acceptance_integrity_evidence_coverage_percent?: number;
    recommendation_outcome_corrective_action_resolution_coverage_percent?: number;
    recommendation_outcome_corrective_action_evidence_coverage_percent?: number;
    recommendation_outcome_learning_signal_coverage_percent?: number;
    recommendation_outcome_learning_signal_evidence_coverage_percent?: number;
    recommendation_outcome_learning_action_completion_percent?: number;
    recommendation_outcome_learning_action_evidence_coverage_percent?: number;
    recommendation_outcome_commercial_readiness_coverage_percent?: number;
    average_measurement_data_quality_score?: number | null;
    average_attribution_confidence_score?: number | null;
    recommendation_outcome_success_rate_percent?: number;
    recommendation_outcome_failure_rate_percent?: number;
    average_outcome_score?: number | null;
    average_business_value_score?: number | null;
    average_stock_impact_score?: number | null;
    average_financial_impact_score?: number | null;
    average_waste_impact_score?: number | null;
    average_service_level_impact_score?: number | null;
    average_outcome_confidence_score?: number | null;
    posture?: string;
    safety_contract?: Record<string, boolean>;
  };

  feedback_action_plan?: {
    plan_type?: string;
    execution_mode?: string;
    action_count?: number;
    high_priority_action_count?: number;
    medium_priority_action_count?: number;
    next_review_focus?: string;
    recommended_actions?: Array<{
      action_key?: string;
      action_type?: string;
      priority?: string;
      evidence_count?: number;
      affected_domains?: string[];
      rationale?: string;
      rationale_key?: string;
      recommended_owner?: string;
      execution_mode?: string;
      autonomous_execution?: boolean;
      model_training_triggered?: boolean;
      autonomous_policy_update?: boolean;
      operational_state_mutation?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_rollout_readiness?: {
    rollout_readiness_type?: string;
    execution_mode?: string;
    rollout_decision?: string;
    rollout_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    validated_outcome_count?: number;
    covered_domain_count?: number;
    open_review_pressure_count?: number;
    recommended_rollout_owner?: string;
    next_rollout_focus?: string;
    rollout_blockers?: string[];
    rollout_decision_options?: string[];
    rollout_readiness_note?: string;
    linked_rollout_baselines?: Record<string, unknown>;
    rollout_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      rollout_evidence?: string;
      manual_rollout_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_rollout_governance?: {
    rollout_governance_type?: string;
    execution_mode?: string;
    governance_decision?: string;
    rollout_governance_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    open_review_pressure_count?: number;
    recommended_governance_owner?: string;
    next_governance_focus?: string;
    governance_blockers?: string[];
    governance_decision_options?: string[];
    governance_note?: string;
    linked_governance_baselines?: Record<string, unknown>;
    governance_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      governance_evidence?: string;
      manual_governance_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_multi_tenant_rollout_controls?: {
    rollout_control_type?: string;
    execution_mode?: string;
    rollout_control_decision?: string;
    rollout_control_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    open_review_pressure_count?: number;
    recommended_rollout_control_owner?: string;
    next_rollout_control_focus?: string;
    tenant_wave_policy?: Record<string, string>;
    rollout_control_blockers?: string[];
    rollout_control_decision_options?: string[];
    rollout_control_note?: string;
    linked_control_baselines?: Record<string, unknown>;
    rollout_control_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      control_evidence?: string;
      manual_control_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_adoption_readiness?: {
    adoption_readiness_type?: string;
    execution_mode?: string;
    adoption_decision?: string;
    adoption_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    validated_pilot_outcome_count?: number;
    covered_domain_count?: number;
    coverage_gap_count?: number;
    recommended_adoption_owner?: string;
    next_adoption_focus?: string;
    adoption_policy?: Record<string, string>;
    adoption_blockers?: string[];
    adoption_decision_options?: string[];
    adoption_note?: string;
    linked_adoption_baselines?: Record<string, unknown>;
    adoption_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      adoption_evidence?: string;
      manual_adoption_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };




  closed_loop_enterprise_activation_plan?: {
    activation_plan_type?: string;
    execution_mode?: string;
    activation_decision?: string;
    activation_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    learning_signal_score?: number;
    drift_pressure_score?: number;
    covered_domain_count?: number;
    recommended_activation_owner?: string;
    next_activation_focus?: string;
    activation_policy?: Record<string, string>;
    activation_blockers?: string[];
    activation_decision_options?: string[];
    activation_note?: string;
    linked_activation_baselines?: Record<string, unknown>;
    activation_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      activation_evidence?: string;
      manual_activation_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };





  closed_loop_enterprise_activation_stabilization_plan?: {
    activation_stabilization_plan_type?: string;
    execution_mode?: string;
    stabilization_decision?: string;
    stabilization_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_stabilization_owner?: string;
    next_stabilization_focus?: string;
    stabilization_policy?: Record<string, string>;
    stabilization_blockers?: string[];
    stabilization_decision_options?: string[];
    stabilization_note?: string;
    linked_stabilization_baselines?: Record<string, unknown>;
    stabilization_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      stabilization_evidence?: string;
      manual_stabilization_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_enterprise_activation_support_readiness?: {
    activation_support_readiness_type?: string;
    execution_mode?: string;
    support_readiness_decision?: string;
    support_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_support_owner?: string;
    next_support_focus?: string;
    support_readiness_policy?: Record<string, string>;
    support_readiness_blockers?: string[];
    support_readiness_decision_options?: string[];
    support_readiness_note?: string;
    linked_support_baselines?: Record<string, unknown>;
    support_readiness_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      support_evidence?: string;
      manual_support_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };



  closed_loop_enterprise_activation_value_assurance?: {
    activation_value_assurance_type?: string;
    execution_mode?: string;
    value_assurance_decision?: string;
    value_assurance_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    positive_outcome_count?: number;
    negative_outcome_count?: number;
    recommended_value_assurance_owner?: string;
    next_value_assurance_focus?: string;
    value_assurance_policy?: Record<string, string>;
    value_assurance_blockers?: string[];
    value_assurance_decision_options?: string[];
    value_assurance_note?: string;
    linked_value_assurance_baselines?: Record<string, unknown>;
    value_assurance_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      value_assurance_evidence?: string;
      manual_value_assurance_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_activation_value_realization_review?: {
    activation_value_realization_review_type?: string;
    execution_mode?: string;
    value_realization_decision?: string;
    value_realization_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    validated_outcome_count?: number;
    open_or_rejected_outcome_count?: number;
    positive_outcome_score_total?: number;
    negative_outcome_score_total?: number;
    recommended_value_realization_owner?: string;
    next_value_realization_focus?: string;
    value_realization_policy?: Record<string, string>;
    value_realization_blockers?: string[];
    value_realization_decision_options?: string[];
    value_realization_note?: string;
    linked_value_realization_baselines?: Record<string, unknown>;
    value_realization_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      realization_evidence?: string;
      manual_realization_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_value_expansion_decision?: {
    enterprise_value_expansion_decision_type?: string;
    execution_mode?: string;
    expansion_decision?: string;
    expansion_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    validated_outcome_count?: number;
    negative_outcome_count?: number;
    recommended_expansion_owner?: string;
    next_expansion_focus?: string;
    expansion_policy?: Record<string, string>;
    expansion_blockers?: string[];
    expansion_decision_options?: string[];
    expansion_note?: string;
    linked_expansion_baselines?: Record<string, unknown>;
    expansion_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      expansion_evidence?: string;
      manual_expansion_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };



  closed_loop_enterprise_value_expansion_operating_model?: {
    enterprise_value_expansion_operating_model_type?: string;
    execution_mode?: string;
    operating_model_decision?: string;
    operating_model_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    unresolved_review_pressure_count?: number;
    covered_domain_count?: number;
    recommended_operating_model_owner?: string;
    next_operating_model_focus?: string;
    operating_model_policy?: Record<string, string>;
    operating_model_blockers?: string[];
    operating_model_decision_options?: string[];
    operating_model_note?: string;
    linked_operating_model_baselines?: Record<string, unknown>;
    operating_model_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      operating_model_evidence?: string;
      manual_operating_model_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_enterprise_expansion_governance_cadence?: {
    enterprise_expansion_governance_cadence_type?: string;
    execution_mode?: string;
    cadence_decision?: string;
    cadence_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    unresolved_review_pressure_count?: number;
    recommended_cadence_owner?: string;
    next_cadence_focus?: string;
    cadence_policy?: Record<string, string>;
    cadence_blockers?: string[];
    cadence_decision_options?: string[];
    cadence_note?: string;
    linked_cadence_baselines?: Record<string, unknown>;
    cadence_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      cadence_evidence?: string;
      manual_cadence_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_activation_cutover_readiness?: {
    activation_cutover_readiness_type?: string;
    execution_mode?: string;
    cutover_decision?: string;
    cutover_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_cutover_owner?: string;
    next_cutover_focus?: string;
    cutover_policy?: Record<string, string>;
    cutover_blockers?: string[];
    cutover_decision_options?: string[];
    cutover_note?: string;
    linked_cutover_baselines?: Record<string, unknown>;
    cutover_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      cutover_evidence?: string;
      manual_cutover_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_activation_rollback_plan?: {
    activation_rollback_plan_type?: string;
    execution_mode?: string;
    rollback_decision?: string;
    rollback_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_rollback_owner?: string;
    next_rollback_focus?: string;
    rollback_policy?: Record<string, string>;
    rollback_blockers?: string[];
    rollback_decision_options?: string[];
    rollback_note?: string;
    linked_rollback_baselines?: Record<string, unknown>;
    rollback_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      rollback_evidence?: string;
      manual_rollback_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_enterprise_activation_runbook?: {
    activation_runbook_type?: string;
    execution_mode?: string;
    runbook_decision?: string;
    runbook_score?: number;
    ready_step_count?: number;
    blocked_step_count?: number;
    recommended_runbook_owner?: string;
    next_runbook_focus?: string;
    runbook_policy?: Record<string, string>;
    runbook_blockers?: string[];
    runbook_decision_options?: string[];
    runbook_note?: string;
    linked_runbook_baselines?: Record<string, unknown>;
    runbook_steps?: Array<{
      step_key?: string;
      step_label?: string;
      step_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      runbook_evidence?: string;
      manual_runbook_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  feedback_review_board?: {
    board_type?: string;
    execution_mode?: string;
    review_item_count?: number;
    domain_count?: number;
    high_priority_domain_count?: number;
    review_readiness_score?: number;
    overdue_count?: number;
    due_soon_count?: number;
    assigned_count?: number;
    escalated_count?: number;
    review_posture?: string;
    domain_review_summary?: Array<{
      domain?: string;
      review_item_count?: number;
      evidence_types?: string[];
      statuses?: string[];
      priority?: string;
    }>;
    review_items?: Array<{
      evidence_type?: string;
      evidence_key?: string;
      domain?: string;
      status?: string;
      score?: number | string | null;
      observed_at?: string;
      review_reason?: string;
      review_reason_code?: string;
      recommended_resolution?: string;
      source_label?: string;
      source_key?: string | null;
      source_forecast_period_start?: string | null;
      source_forecast_period_end?: string | null;
      created_by_user_id?: string | null;
      recorded_by_user_id?: string | null;
      created_by_user_name?: string | null;
      recorded_by_user_name?: string | null;
      assigned_reviewer_user_id?: string | null;
      assigned_reviewer_user_name?: string | null;
      review_due_at?: string | null;
      review_assigned_at?: string | null;
      escalated_at?: string | null;
      escalation_reason?: string | null;
      review_note?: string | null;
      due_state?: string | null;
    }>;
    pagination?: PageInfo;
    safety_contract?: Record<string, boolean>;
  };

  learning_trends?: {
    window_months?: number;
    periods?: Array<{
      period_start?: string;
      outcome_total?: number;
      outcome_positive?: number;
      forecast_total?: number;
      forecast_average_percentage_error?: number | null;
      policy_total?: number;
      policy_positive?: number;
      optimization_total?: number;
      optimization_positive?: number;
      open_review_count?: number;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  learning_impact_assessment?: {
    assessment_type?: string;
    execution_mode?: string;
    total_evidence_count?: number;
    positive_evidence_count?: number;
    negative_evidence_count?: number;
    open_review_evidence_count?: number;
    learning_signal_score?: number;
    drift_pressure_score?: number;
    average_outcome_score?: number | null;
    average_forecast_percentage_error?: number | null;
    average_policy_effectiveness_score?: number | null;
    average_optimization_value_score?: number | null;
    impact_posture?: string;
    domain_impact_summary?: Array<{
      domain?: string;
      evidence_count?: number;
      review_pressure?: number;
      impact_posture?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };
  learning_coverage_matrix?: {
    matrix_type?: string;
    execution_mode?: string;
    tracked_domain_count?: number;
    covered_domain_count?: number;
    full_coverage_domain_count?: number;
    review_pressure_domain_count?: number;
    average_coverage_score?: number;
    coverage_posture?: string;
    coverage_rows?: Array<{
      domain?: string;
      learning_outcome_count?: number;
      forecast_accuracy_count?: number;
      policy_effectiveness_count?: number;
      optimization_result_count?: number;
      total_evidence_count?: number;
      missing_evidence_types?: string[];
      review_pressure_count?: number;
      coverage_score?: number;
      coverage_posture?: string;
      recommended_next_capture?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };
  learning_maturity_roadmap?: {
    roadmap_type?: string;
    execution_mode?: string;
    roadmap_readiness_score?: number;
    roadmap_posture?: string;
    blocker_count?: number;
    blockers?: string[];
    next_maturity_focus?: string;
    phases?: Array<{
      phase_key?: string;
      maturity_layer?: string;
      readiness_score?: number;
      status?: string;
      recommended_next_step?: string;
      autonomous_execution?: boolean;
      autonomous_model_update?: boolean;
      autonomous_policy_update?: boolean;
      model_training_triggered?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_signoff_packet?: {
    packet_type?: string;
    execution_mode?: string;
    signoff_decision?: string;
    signoff_score?: number;
    required_signoff_count?: number;
    unresolved_section_count?: number;
    manual_signoff_required?: boolean;
    recommended_signoff_owner?: string;
    next_signoff_focus?: string;
    release_note?: string;
    linked_readiness?: Record<string, unknown>;
    signoff_sections?: Array<{
      section_key?: string;
      section_label?: string;
      readiness_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      evidence_count?: number;
      manual_signoff_required?: boolean;
      signoff_instruction?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_release_readiness_snapshot?: {
    snapshot_type?: string;
    execution_mode?: string;
    release_decision?: string;
    release_readiness_score?: number;
    ready_lane_count?: number;
    blocked_lane_count?: number;
    total_evidence_count?: number;
    recommended_release_owner?: string;
    next_release_focus?: string;
    release_blockers?: string[];
    release_note?: string;
    linked_governance?: Record<string, unknown>;
    release_lane_checks?: Array<{
      lane_key?: string;
      lane_label?: string;
      lane_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      blocking_reason?: string | null;
      manual_action?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_operational_handoff?: {
    handoff_type?: string;
    execution_mode?: string;
    handoff_decision?: string;
    handoff_score?: number;
    ready_handoff_count?: number;
    blocked_handoff_count?: number;
    recommended_handoff_owner?: string;
    next_handoff_focus?: string;
    handoff_note?: string;
    linked_release?: Record<string, unknown>;
    handoff_items?: Array<{
      handoff_key?: string;
      source_lane?: string;
      owner_role?: string;
      handoff_status?: string;
      manual_task?: string;
      blocking_reason?: string | null;
      evidence_reference?: Record<string, unknown>;
      autonomous_execution?: boolean;
      operational_state_mutation?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };



  closed_loop_operational_acceptance?: {
    acceptance_type?: string;
    execution_mode?: string;
    acceptance_decision?: string;
    acceptance_score?: number;
    accepted_criteria_count?: number;
    blocked_criteria_count?: number;
    recommended_acceptance_owner?: string;
    next_acceptance_focus?: string;
    acceptance_note?: string;
    acceptance_blockers?: string[];
    linked_handoff?: Record<string, unknown>;
    acceptance_criteria?: Array<{
      criterion_key?: string;
      criterion_label?: string;
      criterion_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      manual_acceptance_task?: string;
      blocking_reason?: string | null;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_monitoring_readiness?: {
    readiness_type?: string;
    execution_mode?: string;
    monitoring_decision?: string;
    monitoring_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_monitoring_owner?: string;
    next_monitoring_focus?: string;
    monitoring_blockers?: string[];
    suggested_monitoring_cadence?: string;
    linked_acceptance?: Record<string, unknown>;
    monitoring_note?: string;
    monitoring_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      recommended_monitoring_control?: string;
      blocking_reason?: string | null;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_production_surveillance?: {
    surveillance_type?: string;
    execution_mode?: string;
    surveillance_decision?: string;
    surveillance_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_surveillance_owner?: string;
    next_surveillance_focus?: string;
    surveillance_blockers?: string[];
    suggested_surveillance_cadence?: string;
    linked_monitoring?: Record<string, unknown>;
    surveillance_note?: string;
    surveillance_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      recommended_surveillance_control?: string;
      blocking_reason?: string | null;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_exception_register?: {
    register_type?: string;
    execution_mode?: string;
    register_decision?: string;
    exception_count?: number;
    high_severity_count?: number;
    medium_severity_count?: number;
    recommended_exception_owner?: string;
    next_exception_focus?: string;
    exception_note?: string;
    linked_surveillance?: Record<string, unknown>;
    exceptions?: Array<{
      exception_key?: string;
      exception_source?: string;
      exception_status?: string;
      severity?: string;
      owner_role?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      exception_reason?: string | null;
      manual_resolution?: string;
      autonomous_execution?: boolean;
      model_training_triggered?: boolean;
      operational_state_mutation?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_resolution_plan?: {
    plan_type?: string;
    execution_mode?: string;
    resolution_decision?: string;
    resolution_plan_score?: number;
    resolution_step_count?: number;
    unresolved_high_severity_count?: number;
    unresolved_medium_severity_count?: number;
    recommended_resolution_owner?: string;
    next_resolution_focus?: string;
    resolution_note?: string;
    linked_exception_register?: Record<string, unknown>;
    resolution_steps?: Array<{
      step_number?: number;
      resolution_key?: string;
      exception_key?: string;
      severity?: string;
      owner_role?: string;
      resolution_status?: string;
      manual_resolution_task?: string;
      evidence_to_capture?: string;
      readiness_dependency?: string;
      expected_resolution_result?: string;
      autonomous_execution?: boolean;
      model_training_triggered?: boolean;
      autonomous_policy_update?: boolean;
      operational_state_mutation?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };



  closed_loop_closure_report?: {
    report_type?: string;
    execution_mode?: string;
    closure_decision?: string;
    closure_score?: number;
    closure_item_count?: number;
    unresolved_closure_count?: number;
    high_severity_closure_count?: number;
    recommended_closure_owner?: string;
    next_closure_focus?: string;
    closure_note?: string;
    linked_resolution?: Record<string, unknown>;
    closure_items?: Array<{
      closure_key?: string;
      source_resolution_key?: string | null;
      exception_key?: string | null;
      severity?: string;
      owner_role?: string;
      closure_status?: string;
      closure_evidence_required?: string;
      closure_validation_task?: string;
      autonomous_execution?: boolean;
      model_training_triggered?: boolean;
      autonomous_policy_update?: boolean;
      operational_state_mutation?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_certification_dossier?: {
    dossier_type?: string;
    execution_mode?: string;
    certification_decision?: string;
    certification_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_certification_owner?: string;
    next_certification_focus?: string;
    certification_blockers?: string[];
    certification_note?: string;
    linked_closure?: Record<string, unknown>;
    certification_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      certification_evidence?: string;
      manual_certification_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_audit_ledger?: {
    ledger_type?: string;
    execution_mode?: string;
    audit_ledger_decision?: string;
    audit_ledger_score?: number;
    ledger_entry_count?: number;
    blocked_entry_count?: number;
    ready_entry_count?: number;
    recommended_audit_owner?: string;
    next_audit_focus?: string;
    audit_blockers?: string[];
    audit_ledger_note?: string;
    linked_certification?: Record<string, unknown>;
    ledger_entries?: Array<{
      ledger_key?: string;
      ledger_stage?: string;
      ledger_status?: string;
      evidence_reference?: string;
      evidence_count?: number;
      retention_requirement?: string;
      manual_audit_task?: string;
      autonomous_execution?: boolean;
      model_training_triggered?: boolean;
      operational_state_mutation?: boolean;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_compliance_attestation?: {
    attestation_type?: string;
    execution_mode?: string;
    attestation_decision?: string;
    attestation_score?: number;
    attestable_check_count?: number;
    blocked_check_count?: number;
    recommended_attestation_owner?: string;
    next_attestation_focus?: string;
    attestation_blockers?: string[];
    attestation_note?: string;
    linked_audit?: Record<string, unknown>;
    attestation_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      attestation_evidence?: string;
      manual_attestation_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_commercial_readiness_packet?: {
    packet_type?: string;
    execution_mode?: string;
    commercial_readiness_decision?: string;
    commercial_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_executive_owner?: string;
    next_commercial_readiness_focus?: string;
    commercial_readiness_blockers?: string[];
    commercial_readiness_note?: string;
    linked_readiness?: Record<string, unknown>;
    readiness_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      packet_evidence?: string;
      manual_readiness_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_customer_pilot_readiness?: {
    pilot_type?: string;
    execution_mode?: string;
    pilot_decision?: string;
    pilot_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_pilot_owner?: string;
    next_pilot_focus?: string;
    pilot_blockers?: string[];
    pilot_readiness_note?: string;
    linked_pilot_readiness?: Record<string, unknown>;
    pilot_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      pilot_evidence?: string;
      manual_pilot_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };



  closed_loop_customer_pilot_launch_control?: {
    launch_control_type?: string;
    execution_mode?: string;
    launch_decision?: string;
    launch_control_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    recommended_launch_owner?: string;
    next_launch_focus?: string;
    launch_blockers?: string[];
    launch_control_note?: string;
    linked_launch_readiness?: Record<string, unknown>;
    launch_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      launch_evidence?: string;
      manual_launch_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_customer_pilot_success_criteria?: {
    success_criteria_type?: string;
    execution_mode?: string;
    success_tracking_decision?: string;
    success_criteria_score?: number;
    ready_criterion_count?: number;
    blocked_criterion_count?: number;
    recommended_success_owner?: string;
    next_success_focus?: string;
    pilot_success_blockers?: string[];
    success_exit_requirements?: string[];
    success_criteria_note?: string;
    linked_success_baselines?: Record<string, unknown>;
    success_criteria?: Array<{
      criterion_key?: string;
      criterion_label?: string;
      criterion_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      pilot_success_evidence?: string;
      manual_success_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };

  closed_loop_customer_pilot_outcome_review?: {
    outcome_review_type?: string;
    execution_mode?: string;
    outcome_review_decision?: string;
    pilot_outcome_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    validated_outcome_count?: number;
    positive_outcome_count?: number;
    negative_outcome_count?: number;
    open_review_pressure_count?: number;
    recommended_outcome_review_owner?: string;
    next_outcome_review_focus?: string;
    outcome_review_blockers?: string[];
    review_exit_decision_options?: string[];
    outcome_review_note?: string;
    linked_outcome_baselines?: Record<string, unknown>;
    outcome_review_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      review_evidence?: string;
      manual_review_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_customer_pilot_expansion_readiness?: {
    expansion_readiness_type?: string;
    execution_mode?: string;
    expansion_decision?: string;
    expansion_readiness_score?: number;
    ready_check_count?: number;
    blocked_check_count?: number;
    positive_validated_outcome_count?: number;
    negative_validated_outcome_count?: number;
    expansion_drift_pressure_count?: number;
    recommended_expansion_owner?: string;
    next_expansion_focus?: string;
    expansion_blockers?: string[];
    expansion_decision_options?: string[];
    expansion_readiness_note?: string;
    linked_expansion_baselines?: Record<string, unknown>;
    expansion_checks?: Array<{
      check_key?: string;
      check_label?: string;
      check_status?: string;
      current_value?: number | string | null;
      required_value?: number | string | null;
      expansion_evidence?: string;
      manual_expansion_task?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };


  closed_loop_governance_gate?: {
    gate_type?: string;
    execution_mode?: string;
    gate_decision?: string;
    gate_score?: number;
    passed_check_count?: number;
    blocked_check_count?: number;
    next_gate_focus?: string;
    required_manual_resolution?: string[];
    gate_checks?: Array<{
      check_key?: string;
      check_label?: string;
      status?: string;
      current_value?: number | string | null;
      threshold?: number | string | null;
      remediation?: string;
    }>;
    safety_contract?: Record<string, boolean>;
  };
  governance?: {
    continuous_learning_posture?: string;
    outcome_count?: number;
    forecast_accuracy_count?: number;
    policy_effectiveness_count?: number;
    optimization_result_count?: number;
    review_outcome_count?: number;
    recalibration_review_count?: number;
    ineffective_policy_count?: number;
    optimization_drift_count?: number;
    external_model_training?: boolean;
    autonomous_model_update?: boolean;
    autonomous_policy_update?: boolean;
    autonomous_recommendation_execution?: boolean;
    operational_state_mutation?: boolean;
    observed_domains?: string[];
  };
};

type FeedbackFormState = {
  recordKey: string;
  subtype: string;
  domain: string;
  status: string;
  score: string;
  reference: string;
  optimizationOptionId: string;
  expected: string;
  observed: string;
  observedAt: string;
  measurementWindowStart: string;
  measurementWindowEnd: string;
  recommendationKey: string;
  businessValueScore: string;
  stockImpactScore: string;
  financialImpactScore: string;
  wasteImpactScore: string;
  serviceLevelImpactScore: string;
  outcomeConfidenceScore: string;
  lifecycleStatus: string;
  generatedAt: string;
  approvedAt: string;
  executedAt: string;
  measuredAt: string;
  scoredAt: string;
  executionReference: string;
  lifecycleEvidence: string;
  outcomeClassification: string;
  outcomeReviewRequired: string;
  outcomeReviewReason: string;
  financialImpactAmount: string;
  financialImpactCurrency: string;
  stockoutPrevented: string;
  overstockPrevented: string;
  wasteReducedQuantity: string;
  serviceLevelDeltaPercent: string;
  businessImpactEvidence: string;
  baselineMetricValue: string;
  targetMetricValue: string;
  actualMetricValue: string;
  metricUnit: string;
  targetDirection: string;
  targetTolerancePercent: string;
  targetMet: string;
  targetEvidence: string;
  attributionMethod: string;
  attributionConfidenceScore: string;
  counterfactualReference: string;
  attributionEvidence: string;
  measurementMethod: string;
  measurementSource: string;
  measurementOwner: string;
  measurementSampleSize: string;
  measurementDataQualityScore: string;
  measurementQualityEvidence: string;
  reviewStatus: string;
  reviewOwner: string;
  reviewedAt: string;
  reviewResolution: string;
  reviewEvidence: string;
  evaluationDueAt: string;
  evaluationStatus: string;
  evaluationOwner: string;
  evaluationEvidence: string;
  acceptanceStatus: string;
  acceptanceOwner: string;
  acceptedAt: string;
  acceptanceEvidence: string;
  correctiveActionStatus: string;
  correctiveActionOwner: string;
  correctiveActionDueAt: string;
  correctiveActionResolvedAt: string;
  correctiveActionEvidence: string;
  learningSignal: string;
  learningSignalReason: string;
  learningSignalNextAction: string;
  learningSignalEvidence: string;
  learningActionStatus: string;
  learningActionOwner: string;
  learningActionDueAt: string;
  learningActionCompletedAt: string;
  learningActionEvidence: string;
};

const modeLabels: Record<FeedbackMode, string> = {
  'learning-outcomes': 'Learning outcome',
  'forecast-accuracy': 'Forecast accuracy',
  'policy-effectiveness': 'Policy effectiveness',
  'optimization-results': 'Optimization result'
};

const domainOptions = ['inventory', 'procurement', 'reservation', 'execution', 'optimization', 'control_tower', 'financial', 'integration', 'multi_domain', 'system'];

const subtypeOptions: Partial<Record<FeedbackMode, string[]>> = {
  'learning-outcomes': ['recommendation_outcome', 'forecast_outcome', 'policy_outcome', 'optimization_outcome', 'remediation_outcome', 'governance_outcome', 'general'],
  'forecast-accuracy': ['forecast_error', 'interval_capture', 'probability_accuracy', 'bias_measurement', 'calibration_drift', 'general'],
  'policy-effectiveness': ['policy_effectiveness', 'threshold_performance', 'objective_weight_performance', 'guardrail_effectiveness', 'manual_override_learning', 'general']
};

const statusOptions: Record<FeedbackMode, string[]> = {
  'learning-outcomes': ['observed', 'needs_review', 'validated', 'dismissed', 'archived'],
  'forecast-accuracy': ['observed', 'within_tolerance', 'outside_tolerance', 'needs_recalibration_review', 'archived'],
  'policy-effectiveness': ['observed', 'effective', 'needs_tuning_review', 'ineffective', 'retired', 'archived'],
  'optimization-results': ['observed', 'value_confirmed', 'value_missed', 'tradeoff_drift_detected', 'governance_review_required', 'archived']
};

function scoreDerivedFromStatus(mode: FeedbackMode, status: string): string | undefined {
  if (mode === 'policy-effectiveness') {
    if (status === 'effective') return '1';
    if (status === 'needs_tuning_review') return '0';
    if (status === 'ineffective') return '-1';
    return '';
  }
  if (mode === 'optimization-results') {
    if (status === 'value_confirmed') return '1';
    if (status === 'value_missed') return '-1';
    if (status === 'tradeoff_drift_detected' || status === 'governance_review_required') return '0';
    return '';
  }
  return undefined;
}

const defaultForm: FeedbackFormState = {
  recordKey: '',
  subtype: 'recommendation_outcome',
  domain: 'multi_domain',
  status: 'observed',
  score: '',
  reference: '',
  optimizationOptionId: '',
  expected: '',
  observed: '',
  observedAt: '',
  measurementWindowStart: '',
  measurementWindowEnd: '',
  recommendationKey: '',
  businessValueScore: '',
  stockImpactScore: '',
  financialImpactScore: '',
  wasteImpactScore: '',
  serviceLevelImpactScore: '',
  outcomeConfidenceScore: '',
  lifecycleStatus: '',
  generatedAt: '',
  approvedAt: '',
  executedAt: '',
  measuredAt: '',
  scoredAt: '',
  executionReference: '',
  lifecycleEvidence: '',
  outcomeClassification: '',
  outcomeReviewRequired: '',
  outcomeReviewReason: '',
  financialImpactAmount: '',
  financialImpactCurrency: getActiveTenantCurrency(),
  stockoutPrevented: '',
  overstockPrevented: '',
  wasteReducedQuantity: '',
  serviceLevelDeltaPercent: '',
  businessImpactEvidence: '',
  baselineMetricValue: '',
  targetMetricValue: '',
  actualMetricValue: '',
  metricUnit: '',
  targetDirection: '',
  targetTolerancePercent: '',
  targetMet: '',
  targetEvidence: '',
  attributionMethod: '',
  attributionConfidenceScore: '',
  counterfactualReference: '',
  attributionEvidence: '',
  measurementMethod: '',
  measurementSource: '',
  measurementOwner: '',
  measurementSampleSize: '',
  measurementDataQualityScore: '',
  measurementQualityEvidence: '',
  reviewStatus: '',
  reviewOwner: '',
  reviewedAt: '',
  reviewResolution: '',
  reviewEvidence: '',
  evaluationDueAt: '',
  evaluationStatus: '',
  evaluationOwner: '',
  evaluationEvidence: '',
  acceptanceStatus: '',
  acceptanceOwner: '',
  acceptedAt: '',
  acceptanceEvidence: '',
  correctiveActionStatus: '',
  correctiveActionOwner: '',
  correctiveActionDueAt: '',
  correctiveActionResolvedAt: '',
  correctiveActionEvidence: '',
  learningSignal: '',
  learningSignalReason: '',
  learningSignalNextAction: '',
  learningSignalEvidence: '',
  learningActionStatus: '',
  learningActionOwner: '',
  learningActionDueAt: '',
  learningActionCompletedAt: '',
  learningActionEvidence: ''
};

function nowLocalDateTimeValue(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function toLocalDateTimeValue(value: unknown): string {
  if (!value) return '';
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return '';
  const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}

function toIsoDateTime(value: string): string | undefined {
  if (!value.trim()) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

type BusinessEvidenceSnapshot = { original: unknown; display: string };
type BusinessEvidenceSnapshots = Partial<Record<
  'expected' | 'observed' | 'lifecycleEvidence' | 'outcomeReviewReason' | 'businessImpactEvidence' | 'targetEvidence' |
  'counterfactualReference' | 'attributionEvidence' | 'measurementQualityEvidence' | 'evaluationEvidence' |
  'acceptanceEvidence' | 'correctiveActionEvidence' | 'learningSignalEvidence' | 'learningActionEvidence',
  BusinessEvidenceSnapshot
>>;

function businessEvidenceScalar(value: unknown, locale: AppLocale, ui: LearningUi): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'boolean') return value ? ui('Yes') : ui('No');
  if (typeof value === 'number') return formatLocalizedNumber(value, locale, { maximumFractionDigits: 4 });
  return String(value).trim();
}

const BUSINESS_EVIDENCE_FIELD_LABELS: Record<string, string> = {
  note: 'Note',
  policy: 'Policy',
  summary: 'Summary',
  description: 'Description',
  reason: 'Reason',
  evidence: 'Evidence',
  statement: 'Statement',
  result: 'Result',
  value: 'Value',
  target: 'Target',
  expected: 'Expected',
  actual: 'Actual',
  observed: 'Observed',
  projected: 'Projected',
  baseline: 'Baseline',
  metric: 'Metric',
  unit: 'Unit',
  score: 'Score',
  confidence: 'Confidence',
  status: 'Status',
  source: 'Source',
  owner: 'Owner',
  action: 'Action',
  outcome: 'Outcome',
  observed_at: 'Observed at',
  due_at: 'Due at',
  // Human-readable names for the stored procurement/replenishment policy evidence.
  // The source keys remain immutable for audit and subsequent editing.
  basis: 'Planning basis',
  consumption_only_demand: 'Consumption-only demand considered',
  reliable_inbound_counted: 'Reliable inbound counted',
  at_risk_inbound_separated: 'At-risk inbound separated',
  location_par_and_minimum_rules: 'Location par and minimum rules considered',
  active_reservations_reduce_available_stock: 'Active reservations reduce available stock',
  approved_po_unshipped_counted_without_double_counting_shipments: 'Approved but unshipped purchase orders counted without double-counting shipments'
};

function businessEvidenceFieldLabel(key: string, ui: LearningUi): string {
  const systemLabel = BUSINESS_EVIDENCE_FIELD_LABELS[key];
  // Preserve unknown/user-authored field identifiers exactly for audit fidelity.
  // Known system policy keys receive business-readable labels above.
  return systemLabel ? ui(systemLabel) : key;
}

function businessEvidenceFieldScalar(key: string, value: unknown, locale: AppLocale, ui: LearningUi): string {
  // Translate only the known system-generated policy basis code; preserve all other
  // strings, including user-authored evidence, exactly as received.
  if (key === 'basis' && value === 'shared_procurement_replenishment_position_and_location_policy') {
    return ui('Shared procurement, replenishment position and location policy');
  }
  return businessEvidenceScalar(value, locale, ui);
}

function businessEvidenceEntries(value: unknown, locale: AppLocale, ui: LearningUi, prefix = '', depth = 0): Array<{ label: string; value: string }> {
  if (value === undefined || value === null || value === '') return [];
  if (depth > 3) return [{ label: prefix, value: ui('Additional structured evidence is available.') }];
  if (Array.isArray(value)) {
    const rows: Array<{ label: string; value: string }> = [];
    for (let index = 0; index < value.length && rows.length < 12; index += 1) {
      const item = value[index];
      const itemLabel = prefix ? `${prefix} · ${ui('Item')} ${formatLocalizedNumber(index + 1, locale)}` : `${ui('Item')} ${formatLocalizedNumber(index + 1, locale)}`;
      if (item && typeof item === 'object') {
        rows.push(...businessEvidenceEntries(item, locale, ui, itemLabel, depth + 1).slice(0, 12 - rows.length));
      } else {
        const text = businessEvidenceScalar(item, locale, ui);
        if (text) rows.push({ label: value.length > 1 ? itemLabel : prefix, value: text });
      }
    }
    return rows;
  }
  if (typeof value !== 'object') {
    // Older policy effectiveness records can store the generated planning policy as
    // one flattened string, rather than the structured object we already format.
    // Recognize ONLY the exact known seven-field system snapshot. Arbitrary user
    // evidence or partly unknown snapshots must remain verbatim, not guessed.
    if (typeof value === 'string' && value.startsWith('basis: ')) {
      const parts = value.split(/\s+·\s+/);
      const knownFlags = [
        'consumption_only_demand', 'reliable_inbound_counted',
        'at_risk_inbound_separated', 'location_par_and_minimum_rules',
        'active_reservations_reduce_available_stock',
        'approved_po_unshipped_counted_without_double_counting_shipments'
      ];
      const entries = parts.map((part) => /^([a-z][a-z0-9_]*):\s*(.+)$/.exec(part));
      if (parts.length === 7 && entries.every((entry) => entry !== null)) {
        const fields = new Map(entries.map((entry) => [entry![1], entry![2]]));
        const allFlagsKnown = knownFlags.every((key) => /^(?:yes|no|true|false)$/i.test(fields.get(key) || ''));
        if (fields.size === 7 &&
          fields.get('basis') === 'shared_procurement_replenishment_position_and_location_policy' &&
          allFlagsKnown) {
          return entries.map((entry) => {
            const key = entry![1];
            const raw = entry![2];
            const translated = key === 'basis'
              ? businessEvidenceFieldScalar(key, raw, locale, ui)
              : /^(?:yes|true)$/i.test(raw) ? ui('Yes') : ui('No');
            const fieldLabel = businessEvidenceFieldLabel(key, ui);
            return { label: prefix ? `${prefix} · ${fieldLabel}` : fieldLabel, value: translated };
          });
        }
      }
    }
    const text = businessEvidenceScalar(value, locale, ui);
    return text ? [{ label: prefix, value: text }] : [];
  }

  const record = value as Record<string, unknown>;
  const semanticKeys = ['note', 'summary', 'description', 'reason', 'evidence', 'statement', 'result', 'value'];
  if (Object.keys(record).length === 1) {
    const onlyKey = Object.keys(record)[0];
    if (semanticKeys.includes(onlyKey)) {
      // Policy effectiveness JSONB can wrap an older generated policy snapshot
      // as { note: 'basis: ... · ...' } (or another known prose field). The
      // legacy-string formatter above must be reached before we unwrap it as
      // ordinary unstructured text. Only the exact known seven-field system
      // snapshot expands; unknown or operator-authored prose stays verbatim.
      const semanticValue = record[onlyKey];
      if (typeof semanticValue === 'string' && semanticValue.startsWith('basis: ')) {
        const recognized = businessEvidenceEntries(semanticValue, locale, ui, prefix, depth + 1);
        if (recognized.length === 7) return recognized;
      }
      const text = businessEvidenceScalar(semanticValue, locale, ui);
      return text ? [{ label: prefix, value: text }] : [];
    }
  }

  const rows: Array<{ label: string; value: string }> = [];
  for (const [key, item] of Object.entries(record)) {
    if (rows.length >= 12 || item === undefined || item === null || item === '') continue;
    const keyLabel = businessEvidenceFieldLabel(key, ui);
    const nextLabel = prefix ? `${prefix} · ${keyLabel}` : keyLabel;
    if (item && typeof item === 'object') {
      rows.push(...businessEvidenceEntries(item, locale, ui, nextLabel, depth + 1).slice(0, 12 - rows.length));
    } else {
      const text = businessEvidenceFieldScalar(key, item, locale, ui);
      if (text) rows.push({ label: nextLabel, value: text });
    }
  }
  return rows;
}

function businessEvidenceText(value: unknown, locale: AppLocale, ui: LearningUi): string {
  const rows = businessEvidenceEntries(value, locale, ui);
  if (!rows.length) return '';
  if (rows.length === 1 && !rows[0].label) return rows[0].value;
  return rows.map((row) => row.label ? `${row.label}: ${row.value}` : row.value).join(' · ');
}

function businessEvidenceSnapshot(value: unknown, locale: AppLocale, ui: LearningUi): BusinessEvidenceSnapshot | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return { original: value, display: businessEvidenceText(value, locale, ui) };
}

function businessEvidenceObject(value: string, editing: boolean, snapshot?: BusinessEvidenceSnapshot): Record<string, unknown> | undefined {
  if (editing && snapshot && value === snapshot.display) {
    if (snapshot.original && typeof snapshot.original === 'object' && !Array.isArray(snapshot.original)) {
      return snapshot.original as Record<string, unknown>;
    }
    const originalText = snapshot.original === undefined || snapshot.original === null ? '' : String(snapshot.original).trim();
    return originalText ? { note: originalText } : undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return { note: trimmed };
}

function safeJsonObject(value: string): Record<string, unknown> {
  const trimmed = value.trim();
  if (!trimmed) return {};

  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : { value: parsed };
  } catch {
    return { note: trimmed };
  }
}

function optionalJsonObject(value: string): Record<string, unknown> | undefined {
  if (!value.trim()) return undefined;
  return safeJsonObject(value);
}

function optionalNumber(value: string, editing: boolean): number | null | undefined {
  if (!value.trim()) return editing ? undefined : null;
  return numberOrNull(value);
}

function optionalScore(value: string, editing: boolean): number | null | undefined {
  if (!value.trim()) return editing ? undefined : null;
  return scoreOrNull(value);
}

function scoreOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  return numeric;
}

function numberOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function formatLabel(value: unknown): string {
  if (value === undefined || value === null || value === '') return '—';
  return String(value).replace(/_/g, ' ');
}

type LearningUi = (englishText: string) => string;

const LEARNING_FEEDBACK_OWNER_LABELS: Record<string, string> = {
  decision_governance_owner: 'Decision governance owner',
  platform_admin_or_authorized_business_owner: 'Platform admin or authorized business owner',
  platform_governance_owner: 'Platform governance owner',
  customer_success_owner: 'Customer success owner',
  enterprise_rollout_owner: 'Enterprise rollout owner',
  enterprise_adoption_owner: 'Enterprise adoption owner',
  enterprise_activation_owner: 'Enterprise activation owner',
  operations_owner: 'Operations owner',
  production_operations_owner: 'Production operations owner',
  compliance_owner: 'Compliance owner',
  governance_owner: 'Governance owner',
  support_operations_owner: 'Support operations owner',
  enterprise_value_owner: 'Enterprise value owner',
  enterprise_governance_owner: 'Enterprise governance owner'
};

const LEARNING_FEEDBACK_DOMAIN_LABELS: Record<string, string> = {
  inventory: 'Inventory',
  procurement: 'Procurement',
  reservation: 'Reservations',
  execution: 'Execution',
  optimization: 'Optimization',
  control_tower: 'Control Tower',
  financial: 'Financial',
  integration: 'Integration',
  multi_domain: 'Multiple areas',
  system: 'System'
};

const LEARNING_FEEDBACK_EVIDENCE_TYPE_LABELS: Record<string, string> = {
  learning_outcome: 'Learning outcome',
  forecast_accuracy: 'Forecast accuracy',
  policy_effectiveness: 'Policy effectiveness',
  optimization_result: 'Optimization result'
};

function learningDomainLabel(value: unknown, ui: LearningUi): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  const known = LEARNING_FEEDBACK_DOMAIN_LABELS[raw];
  return known ? ui(known) : raw;
}

function learningEvidenceTypeLabel(value: unknown, ui: LearningUi): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  const known = LEARNING_FEEDBACK_EVIDENCE_TYPE_LABELS[raw];
  return known ? ui(known) : raw;
}

function learningActionRationale(action: { rationale?: string; rationale_key?: string }, ui: LearningUi): string {
  const text = String(action.rationale || '').trim();
  if (!text) return '—';
  return action.rationale_key ? ui(text) : text;
}

function learningBusinessPostureLabel(value: unknown, ui: LearningUi): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  const labels: Record<string, string> = {
    controlled_learning_observation_posture: 'Observation only',
    learning_review_required: 'Review required',
    learning_evidence_controlled: 'Evidence monitored',
    no_learning_evidence_yet: 'No learning evidence yet',
    learning_drift_pressure_high: 'High drift pressure',
    learning_review_pressure_present: 'Review pressure present'
  };
  return labels[raw] ? ui(labels[raw]) : ui(formatLabel(raw));
}

function learningNextReviewFocusLabel(value: unknown, ui: LearningUi): string {
  const raw = String(value ?? '').trim();
  const labels: Record<string, string> = {
    high_priority_learning_evidence: 'Review high-priority learning evidence',
    medium_priority_learning_evidence: 'Review learning evidence requiring attention',
    routine_learning_monitoring: 'No urgent follow-up; continue monitoring'
  };
  return labels[raw] ? ui(labels[raw]) : ui(formatLabel(raw || 'routine_learning_monitoring'));
}

function formatNormalizedLearningScore(value: unknown, locale: AppLocale): string {
  // Null/empty scores mean evidence is unavailable, not a measured zero.
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return '—';
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return formatLocalizedNumber(numeric, locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatLearningPercentage(value: unknown, locale: AppLocale): string {
  // Preserve real numeric zero; never coerce missing or boolean values to zero.
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return '—';
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  return `${formatLocalizedNumber(numeric, locale, { maximumFractionDigits: 2 })}%`;
}

function learningMetricLabel(mode: FeedbackMode, ui: LearningUi): string {
  if (mode === 'forecast-accuracy') return ui('Forecast error (%)');
  if (mode === 'policy-effectiveness') return ui('Effectiveness score (-1 to 1)');
  if (mode === 'optimization-results') return ui('Value score (-1 to 1)');
  return ui('Outcome score (-1 to 1)');
}

function learningMetricValue(mode: FeedbackMode, value: unknown, locale: AppLocale): string {
  if (value === undefined || value === null || value === '') return '—';
  if (mode === 'forecast-accuracy') return formatLearningPercentage(value, locale);
  return formatNormalizedLearningScore(value, locale);
}


function learningOwnedSystemText(value: unknown, fallback: string, ui: LearningUi, locale: AppLocale): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  if (/^[a-z0-9][a-z0-9_:.-]*$/i.test(raw) && !raw.includes(' ')) return ui(fallback);
  const translated = ui(raw);
  if (locale !== 'en-GB' && translated === raw) return ui(fallback);
  return translated;
}

function learningCheckLabel(value: unknown, ui: LearningUi, locale: AppLocale): string {
  return learningOwnedSystemText(value, 'Review check', ui, locale);
}

function learningOwnerLabel(value: unknown, ui: LearningUi, locale: AppLocale): string {
  const raw = String(value ?? '').trim();
  if (!raw) return ui('Assigned business owner');
  const known = LEARNING_FEEDBACK_OWNER_LABELS[raw];
  if (known) return ui(known);
  return learningOwnedSystemText(raw, 'Assigned business owner', ui, locale);
}

const LEARNING_FEEDBACK_GENERATED_POLICY_TITLES: Record<string, string> = {
  'live:inventory:dynamic-replenishment': 'Dynamic replenishment policy',
  'live:reservation:allocation': 'Reservation allocation policy',
  'live:procurement:supplier-selection': 'Supplier delivery policy',
  'live:execution:task-flow': 'Execution task flow policy'
};

function recordObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function feedbackModeFromEvidenceType(value: unknown): FeedbackMode {
  const type = String(value || '');
  if (type === 'forecast_accuracy') return 'forecast-accuracy';
  if (type === 'policy_effectiveness') return 'policy-effectiveness';
  if (type === 'optimization_result') return 'optimization-results';
  return 'learning-outcomes';
}

function evidenceSourceKey(mode: FeedbackMode, row: Record<string, unknown>): string {
  if (row.source_key) return String(row.source_key);
  const reference = mode === 'forecast-accuracy'
    ? recordObject(row.forecast_reference)
    : mode === 'policy-effectiveness'
      ? recordObject(row.policy_reference)
      : mode === 'optimization-results'
        ? recordObject(row.optimization_reference)
        : Object.keys(recordObject(row.source_reference)).length
          ? recordObject(row.source_reference)
          : recordObject(row.recommendation_reference);
  return String(reference.source_key || reference.recommendation_key || '');
}

function formatLearningEvidencePeriod(start: unknown, end: unknown, locale: AppLocale): string {
  const formatDate = (value: unknown) => {
    if (!value) return '';
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  };
  const startText = formatDate(start);
  const endText = formatDate(end);
  if (startText && endText) return startText === endText ? startText : `${startText} – ${endText}`;
  return startText || endText;
}

function learningEvidenceDisplayLabel(mode: FeedbackMode, row: Record<string, unknown>, index: number | null, locale: AppLocale, ui: (key: string) => string): string {
  const sourceKey = evidenceSourceKey(mode, row);
  if (mode === 'policy-effectiveness' && LEARNING_FEEDBACK_GENERATED_POLICY_TITLES[sourceKey]) {
    return ui(LEARNING_FEEDBACK_GENERATED_POLICY_TITLES[sourceKey]);
  }

  const sourceLabel = row.source_label ? String(row.source_label).trim() : '';
  if (sourceLabel) {
    if (mode === 'forecast-accuracy') {
      const reference = recordObject(row.forecast_reference);
      const period = formatLearningEvidencePeriod(
        row.source_forecast_period_start ?? reference.forecast_period_start,
        row.source_forecast_period_end ?? reference.forecast_period_end,
        locale
      );
      return period ? `${sourceLabel} · ${period}` : sourceLabel;
    }
    return sourceLabel;
  }

  return index === null
    ? ui('Recorded item')
    : `${ui('Recorded item')} ${formatLocalizedNumber(index + 1, locale)}`;
}

function feedbackSourceDisplayLabel(source: FeedbackSource, mode: FeedbackMode, locale: AppLocale, ui: (key: string) => string): string {
  if (mode === 'policy-effectiveness' && LEARNING_FEEDBACK_GENERATED_POLICY_TITLES[source.source_key]) {
    return ui(LEARNING_FEEDBACK_GENERATED_POLICY_TITLES[source.source_key]);
  }
  if (mode === 'forecast-accuracy') {
    const period = formatLearningEvidencePeriod(source.prefill?.forecast_period_start, source.prefill?.forecast_period_end, locale);
    return period ? `${source.title} · ${period}` : source.title;
  }
  return source.title;
}

function formText(value: unknown): string {
  return value === undefined || value === null ? '' : String(value);
}

function formBoolean(value: unknown): string {
  return typeof value === 'boolean' ? String(value) : '';
}

function formJson(value: unknown): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function formBusinessEvidence(value: unknown, locale: AppLocale, ui: LearningUi): string {
  return businessEvidenceText(value, locale, ui);
}

function buildPayload(mode: FeedbackMode, form: FeedbackFormState, sourceId: string, snapshots: BusinessEvidenceSnapshots = {}): Record<string, unknown> {
  const reference = safeJsonObject(form.reference);
  const editing = Boolean(form.recordKey);
  const expected = businessEvidenceObject(form.expected, editing, snapshots.expected) || {};
  const observed = businessEvidenceObject(form.observed, editing, snapshots.observed) || {};
  const score = optionalScore(form.score, editing);

  if (mode === 'forecast-accuracy') {
    return {
      accuracy_key: form.recordKey || undefined,
      source_id: sourceId,
      forecast_domain: form.domain,
      calibration_status: form.status,
      accuracy_type: form.subtype || 'forecast_error',
      forecast_reference: reference,
      observed_value: Number.isFinite(Number(form.observed)) ? Number(form.observed) : undefined,
      // Original prediction is resolved by the server from source_id.
      observed_at: toIsoDateTime(form.observedAt)
    };
  }

  if (mode === 'policy-effectiveness') {
    return {
      effectiveness_key: form.recordKey || undefined,
      source_id: sourceId,
      policy_domain: form.domain,
      effectiveness_status: form.status,
      effectiveness_type: form.subtype || 'policy_effectiveness',
      policy_reference: reference,
      baseline_reference: expected,
      measured_result: observed,
      effectiveness_score: score,
      improvement_score: editing ? undefined : score,
      observed_at: toIsoDateTime(form.observedAt)
    };
  }

  if (mode === 'optimization-results') {
    return {
      result_key: form.recordKey || undefined,
      source_id: sourceId,
      option_id: form.optimizationOptionId,
      result_domain: form.domain,
      result_status: form.status,
      optimization_reference: reference,
      expected_tradeoff: expected,
      observed_tradeoff: observed,
      realized_value_score: score,
      observed_at: toIsoDateTime(form.observedAt)
    };
  }

  return {
    outcome_key: form.recordKey || undefined,
    source_id: sourceId,
    learning_domain: form.domain,
    outcome_status: form.status,
    outcome_type: form.subtype || 'recommendation_outcome',
    source_reference: reference,
    recommendation_reference: form.recommendationKey ? { recommendation_key: form.recommendationKey } : reference,
    recommendation_key: form.recommendationKey || undefined,
    expected_result: expected,
    observed_result: observed,
    observed_at: toIsoDateTime(form.observedAt),
    measurement_window_start: toIsoDateTime(form.measurementWindowStart),
    measurement_window_end: toIsoDateTime(form.measurementWindowEnd),
    outcome_score: score,
    business_value_score: optionalScore(form.businessValueScore, editing),
    stock_impact_score: optionalScore(form.stockImpactScore, editing),
    financial_impact_score: optionalScore(form.financialImpactScore, editing),
    waste_impact_score: optionalScore(form.wasteImpactScore, editing),
    service_level_impact_score: optionalScore(form.serviceLevelImpactScore, editing),
    outcome_confidence_score: optionalScore(form.outcomeConfidenceScore, editing),
    recommendation_lifecycle_status: form.lifecycleStatus || undefined,
    recommendation_generated_at: toIsoDateTime(form.generatedAt),
    recommendation_approved_at: toIsoDateTime(form.approvedAt),
    recommendation_executed_at: toIsoDateTime(form.executedAt),
    recommendation_measured_at: toIsoDateTime(form.measuredAt),
    recommendation_scored_at: toIsoDateTime(form.scoredAt),
    execution_reference: optionalJsonObject(form.executionReference),
    lifecycle_evidence: businessEvidenceObject(form.lifecycleEvidence, editing, snapshots.lifecycleEvidence),
    recommendation_outcome_classification: form.outcomeClassification || undefined,
    recommendation_outcome_review_required: form.outcomeReviewRequired === '' ? undefined : form.outcomeReviewRequired === 'true',
    recommendation_outcome_review_reason: businessEvidenceObject(form.outcomeReviewReason, editing, snapshots.outcomeReviewReason),
    financial_impact_amount: optionalNumber(form.financialImpactAmount, editing),
    financial_impact_currency: form.financialImpactCurrency.trim().toUpperCase() || undefined,
    stockout_prevented: form.stockoutPrevented === '' ? undefined : form.stockoutPrevented === 'true',
    overstock_prevented: form.overstockPrevented === '' ? undefined : form.overstockPrevented === 'true',
    waste_reduced_quantity: optionalNumber(form.wasteReducedQuantity, editing),
    service_level_delta_percent: optionalNumber(form.serviceLevelDeltaPercent, editing),
    recommendation_business_impact_evidence: businessEvidenceObject(form.businessImpactEvidence, editing, snapshots.businessImpactEvidence),
    baseline_metric_value: optionalNumber(form.baselineMetricValue, editing),
    target_metric_value: optionalNumber(form.targetMetricValue, editing),
    actual_metric_value: optionalNumber(form.actualMetricValue, editing),
    metric_unit: form.metricUnit.trim() || undefined,
    target_direction: form.targetDirection || undefined,
    target_tolerance_percent: optionalNumber(form.targetTolerancePercent, editing),
    target_met: form.targetMet === '' ? undefined : form.targetMet === 'true',
    recommendation_target_evidence: businessEvidenceObject(form.targetEvidence, editing, snapshots.targetEvidence),
    recommendation_attribution_method: form.attributionMethod || undefined,
    recommendation_attribution_confidence_score: optionalNumber(form.attributionConfidenceScore, editing),
    recommendation_counterfactual_reference: businessEvidenceObject(form.counterfactualReference, editing, snapshots.counterfactualReference),
    recommendation_attribution_evidence: businessEvidenceObject(form.attributionEvidence, editing, snapshots.attributionEvidence),
    recommendation_measurement_method: form.measurementMethod.trim() || undefined,
    recommendation_measurement_source: form.measurementSource.trim() || undefined,
    recommendation_measurement_owner: form.measurementOwner.trim() || undefined,
    recommendation_measurement_sample_size: optionalNumber(form.measurementSampleSize, editing),
    recommendation_measurement_data_quality_score: optionalNumber(form.measurementDataQualityScore, editing),
    recommendation_measurement_quality_evidence: businessEvidenceObject(form.measurementQualityEvidence, editing, snapshots.measurementQualityEvidence),
    recommendation_outcome_evaluation_due_at: toIsoDateTime(form.evaluationDueAt),
    recommendation_outcome_evaluation_status: form.evaluationStatus || undefined,
    recommendation_outcome_evaluation_owner: form.evaluationOwner.trim() || undefined,
    recommendation_outcome_evaluation_evidence: businessEvidenceObject(form.evaluationEvidence, editing, snapshots.evaluationEvidence),
    recommendation_outcome_acceptance_status: form.acceptanceStatus || undefined,
    recommendation_outcome_acceptance_owner: form.acceptanceOwner.trim() || undefined,
    recommendation_outcome_accepted_at: toIsoDateTime(form.acceptedAt),
    recommendation_outcome_acceptance_evidence: businessEvidenceObject(form.acceptanceEvidence, editing, snapshots.acceptanceEvidence),
    recommendation_outcome_corrective_action_status: form.correctiveActionStatus || undefined,
    recommendation_outcome_corrective_action_owner: form.correctiveActionOwner.trim() || undefined,
    recommendation_outcome_corrective_action_due_at: toIsoDateTime(form.correctiveActionDueAt),
    recommendation_outcome_corrective_action_resolved_at: toIsoDateTime(form.correctiveActionResolvedAt),
    recommendation_outcome_corrective_action_evidence: businessEvidenceObject(form.correctiveActionEvidence, editing, snapshots.correctiveActionEvidence),
    recommendation_outcome_learning_signal: form.learningSignal || undefined,
    recommendation_outcome_learning_signal_reason: form.learningSignalReason.trim() || undefined,
    recommendation_outcome_recommended_next_action: form.learningSignalNextAction.trim() || undefined,
    recommendation_outcome_learning_signal_evidence: businessEvidenceObject(form.learningSignalEvidence, editing, snapshots.learningSignalEvidence),
    recommendation_outcome_learning_action_status: form.learningActionStatus || undefined,
    recommendation_outcome_learning_action_owner: form.learningActionOwner.trim() || undefined,
    recommendation_outcome_learning_action_due_at: toIsoDateTime(form.learningActionDueAt),
    recommendation_outcome_learning_action_completed_at: toIsoDateTime(form.learningActionCompletedAt),
    recommendation_outcome_learning_action_evidence: businessEvidenceObject(form.learningActionEvidence, editing, snapshots.learningActionEvidence)
  };
}


function validateNumberRange(value: string, label: string, min: number, max: number, ui: (value: string) => string): string | null {
  if (!value.trim()) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return `${ui(label)} ${ui('must be a number.')}`;
  if (numeric < min || numeric > max) return `${ui(label)} ${ui('must be between')} ${min} ${ui('and')} ${max}.`;
  return null;
}

function validateFeedbackForm(mode: FeedbackMode, form: FeedbackFormState, sourceId: string, ui: (value: string) => string): string | null {
  if (!sourceId) return ui('Choose a source record before saving.');
  if (!form.observedAt.trim()) return ui('Choose when the result was observed.');
  const scoreFields: Array<[string, string, number, number]> = [
    ...(mode === 'forecast-accuracy' ? [] : [[form.score, 'Score', -1, 1] as [string, string, number, number]]),
    [form.businessValueScore, 'Business value', -1, 1],
    [form.stockImpactScore, 'Stock impact', -1, 1],
    [form.financialImpactScore, 'Financial impact', -1, 1],
    [form.wasteImpactScore, 'Waste impact', -1, 1],
    [form.serviceLevelImpactScore, 'Service impact', -1, 1],
    [form.outcomeConfidenceScore, 'Outcome confidence', 0, 1],
    [form.attributionConfidenceScore, 'Attribution confidence', 0, 1],
    [form.measurementDataQualityScore, 'Data quality score', 0, 1]
  ];

  for (const [value, label, min, max] of scoreFields) {
    const error = validateNumberRange(value, label, min, max, ui);
    if (error) return error;
  }

  if (form.financialImpactCurrency.trim() && !/^[A-Za-z]{3}$/.test(form.financialImpactCurrency.trim())) {
    return ui('Currency must use a three-letter code such as EUR.');
  }

  if (mode === 'optimization-results' && !form.optimizationOptionId) {
    return ui('Choose the planning option this outcome belongs to.');
  }

  if (mode === 'forecast-accuracy') {
    if (!form.expected.trim() || !form.observed.trim()) {
      return ui('Enter both the predicted value and the observed value.');
    }
    if (!Number.isFinite(Number(form.expected)) || !Number.isFinite(Number(form.observed))) {
      return ui('Predicted and observed values must be numbers.');
    }
    return null;
  }

  if (!form.observed.trim()) {
    return ui('Describe what happened before saving.');
  }

  return null;
}

function LocalizedLearningStatCard({ label, value, iconPath, tone = 'blue' }: { label: string; value: unknown; iconPath?: string; tone?: 'blue' | 'green' | 'amber' | 'violet' | 'slate' }) {
  const { locale, ui } = useAppTranslation();
  const displayValue = typeof value === 'number'
    ? formatLocalizedNumber(value, locale, { maximumFractionDigits: 4 })
    : ui(formatLabel(value));
  return <OperationalWorkspaceStatCard label={ui(label)} value={displayValue} iconPath={iconPath} tone={tone === 'violet' ? 'blue' : tone} />;
}


function FeedbackActionPlan({ plan, canCreateFollowUp, creatingFollowUp, onCreateFollowUp }: { plan: ContinuousLearningSummary['feedback_action_plan']; canCreateFollowUp: boolean; creatingFollowUp: boolean; onCreateFollowUp: (action: FeedbackActionItem) => void }) {
  const { locale, ui } = useAppTranslation();
  const actions = plan?.recommended_actions || [];

  return (
    <section className={'card learning-feedback-section learning-feedback-action-plan'}>
      <div className="card__header">
        <div>
          <h2><span className={'learning-feedback-heading-icon'}><TenantNavIcon path="/action-center" size={18} /></span>{ui('Feedback action plan')}</h2>
          <p className="card__subtext">
            {ui('Suggested follow-up work based on the feedback records already captured. People still decide whether to take any action, who owns it, and when it is complete.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Actions" value={plan?.action_count ?? 0} iconPath="/action-center" tone="blue" />
        <LocalizedLearningStatCard label="High priority" value={plan?.high_priority_action_count ?? 0} iconPath="/alerts" tone="amber" />
        <LocalizedLearningStatCard label="Medium priority" value={plan?.medium_priority_action_count ?? 0} iconPath="/workflow-composer" tone="violet" />
        <LocalizedLearningStatCard label="Next review focus" value={learningNextReviewFocusLabel(plan?.next_review_focus, ui)} iconPath="/decision-learning-feedback" tone="green" />
      </div>
      {!actions.length ? (
        <p className="card__subtext">{ui('No recommended learning actions available yet.')}</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Action')}</th>
                <th>{ui('Priority')}</th>
                <th>{ui('Evidence requiring this action')}</th>
                <th>{ui('Owner')}</th>
                <th>{ui('Mode')}</th>
                <th>{ui('Rationale')}</th>
                {canCreateFollowUp ? <th>{ui('Follow-up')}</th> : null}
              </tr>
            </thead>
            <tbody>
              {actions.map((action, index) => (
                <tr key={action.action_key || index}>
                  <td>{ui(formatLabel(action.action_key))}</td>
                  <td>{ui(formatLabel(action.priority))}</td>
                  <td>{formatLocalizedNumber(action.evidence_count ?? 0, locale)}</td>
                  <td>{ui(learningOwnerLabel(action.recommended_owner, ui, locale))}</td>
                  <td>{ui(formatLabel(action.execution_mode))}</td>
                  <td>{learningActionRationale(action, ui)}</td>
                  {canCreateFollowUp ? <td><button className="button button--secondary" type="button" disabled={creatingFollowUp} onClick={() => onCreateFollowUp(action)} data-tenant-form-action="create">{ui('Create draft')}</button></td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}



function LearningImpactAssessment({ assessment }: { assessment: ContinuousLearningSummary['learning_impact_assessment'] }) {
  const { locale, ui } = useAppTranslation();
  const domains = assessment?.domain_impact_summary || [];
  const totalEvidenceCount = Number(assessment?.total_evidence_count ?? 0);
  const learningSignalValue = totalEvidenceCount > 0 ? formatLearningPercentage(assessment?.learning_signal_score, locale) : '—';
  const driftPressureValue = totalEvidenceCount > 0 ? formatLearningPercentage(assessment?.drift_pressure_score, locale) : '—';

  return (
    <section className={'card learning-feedback-section learning-feedback-impact'}>
      <div className="card__header">
        <div>
          <h2><span className={'learning-feedback-heading-icon'}><TenantNavIcon path="/insights" size={18} /></span>{ui('Learning impact assessment')}</h2>
          <p className="card__subtext">
            {ui('A read-only comparison of positive results, signs that results are changing, and evidence that still needs human review.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Impact posture" value={learningBusinessPostureLabel(assessment?.impact_posture || 'no_learning_evidence_yet', ui)} iconPath="/decision-learning-feedback" tone="blue" />
        <LocalizedLearningStatCard label="Learning signal" value={learningSignalValue} iconPath="/insights" tone="green" />
        <LocalizedLearningStatCard label="Drift pressure" value={driftPressureValue} iconPath="/alerts" tone="amber" />
        <LocalizedLearningStatCard label="Total evidence" value={totalEvidenceCount} iconPath="/audit" tone="violet" />
        <LocalizedLearningStatCard label="Open review" value={assessment?.open_review_evidence_count ?? 0} iconPath="/intelligence-review" tone="slate" />
      </div>
      {totalEvidenceCount === 0 ? <p className="card__subtext">{ui('No learning signal yet — record evidence first.')}</p> : null}
      {totalEvidenceCount === 1 ? <p className="card__subtext">{ui('Preliminary signal — based on one evidence record.')}</p> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Avg outcome score (-1 to 1)" value={formatNormalizedLearningScore(assessment?.average_outcome_score, locale)} />
        <LocalizedLearningStatCard label="Avg forecast error (%)" value={assessment?.average_forecast_percentage_error === null || assessment?.average_forecast_percentage_error === undefined ? '—' : formatLearningPercentage(assessment.average_forecast_percentage_error, locale)} />
        <LocalizedLearningStatCard label="Avg policy score (-1 to 1)" value={formatNormalizedLearningScore(assessment?.average_policy_effectiveness_score, locale)} />
        <LocalizedLearningStatCard label="Avg optimization value (-1 to 1)" value={formatNormalizedLearningScore(assessment?.average_optimization_value_score, locale)} />
      </div>
      {domains.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Domain')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Review pressure')}</th>
                <th>{ui('Impact posture')}</th>
              </tr>
            </thead>
            <tbody>
              {domains.map((domain, index) => (
                <tr key={domain.domain || index}>
                  <td>{learningDomainLabel(domain.domain, ui)}</td>
                  <td>{formatLocalizedNumber(domain.evidence_count ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(domain.review_pressure ?? 0, locale)}</td>
                  <td>{ui(formatLabel(domain.impact_posture))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No domain impact evidence available yet.')}</p>}
    </section>
  );
}


function LearningCoverageMatrix({ matrix }: { matrix: ContinuousLearningSummary['learning_coverage_matrix'] }) {
  const { locale, ui } = useAppTranslation();
  const rows = matrix?.coverage_rows || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Learning coverage matrix')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated domain coverage view showing where feedback evidence exists and which evidence types are still missing. This is gap visibility only; it does not train models or update policies.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Coverage posture" value={matrix?.coverage_posture || 'no_feedback_coverage_yet'} />
        <LocalizedLearningStatCard label="Average coverage" value={matrix?.average_coverage_score ?? 0} />
        <LocalizedLearningStatCard label="Covered domains" value={matrix?.covered_domain_count ?? 0} />
        <LocalizedLearningStatCard label="Full coverage" value={matrix?.full_coverage_domain_count ?? 0} />
        <LocalizedLearningStatCard label="Review pressure" value={matrix?.review_pressure_domain_count ?? 0} />
      </div>
      {rows.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Domain')}</th>
                <th>{ui('Coverage')}</th>
                <th>{ui('Total evidence')}</th>
                <th>{ui('Outcome')}</th>
                <th>{ui('Forecast')}</th>
                <th>{ui('Policy')}</th>
                <th>{ui('Optimization')}</th>
                <th>{ui('Review pressure')}</th>
                <th>{ui('Next capture')}</th>
                <th>{ui('Missing')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.domain || index}>
                  <td>{learningDomainLabel(row.domain, ui)}</td>
                  <td>{formatLocalizedNumber(row.coverage_score ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(row.total_evidence_count ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(row.learning_outcome_count ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(row.forecast_accuracy_count ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(row.policy_effectiveness_count ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(row.optimization_result_count ?? 0, locale)}</td>
                  <td>{formatLocalizedNumber(row.review_pressure_count ?? 0, locale)}</td>
                  <td>{learningOwnedSystemText(row.recommended_next_capture, 'Continue with the next manual governance step.', ui, locale)}</td>
                  <td>{(row.missing_evidence_types || []).map((type) => learningEvidenceTypeLabel(type, ui)).join(', ') || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No coverage rows available yet.')}</p>}
    </section>
  );
}


function LearningMaturityRoadmap({ roadmap }: { roadmap: ContinuousLearningSummary['learning_maturity_roadmap'] }) {
  const { locale, ui } = useAppTranslation();
  const phases = roadmap?.phases || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Learning maturity roadmap')}</h2>
          <p className="card__subtext">
            {ui('Manual closed-loop readiness view generated by the backend. It shows what must mature before learning evidence can safely inform future tuning; it does not train models, update policies, or execute changes.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Roadmap posture" value={roadmap?.roadmap_posture || 'no_roadmap_loaded'} />
        <LocalizedLearningStatCard label="Readiness score" value={roadmap?.roadmap_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Blockers" value={roadmap?.blocker_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Next maturity focus')} value={learningOwnedSystemText(roadmap?.next_maturity_focus, 'Continue with the next manual governance step.', ui, locale)} />
      </div>
      {(roadmap?.blockers || []).length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {(roadmap?.blockers || []).map(formatLabel).join(', ')}</p>
      ) : (
        <p className="card__subtext">{ui('No roadmap blockers reported by the backend.')}</p>
      )}
      {phases.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Phase')}</th>
                <th>{ui('Layer')}</th>
                <th>{ui('Readiness')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Recommended next step')}</th>
              </tr>
            </thead>
            <tbody>
              {phases.map((phase, index) => (
                <tr key={phase.phase_key || index}>
                  <td>{ui(formatLabel(phase.phase_key))}</td>
                  <td>{ui(formatLabel(phase.maturity_layer))}</td>
                  <td>{formatLocalizedNumber(phase.readiness_score ?? 0, locale)}</td>
                  <td>{ui(formatLabel(phase.status))}</td>
                  <td>{learningOwnedSystemText(phase.recommended_next_step, 'Continue with the next manual governance step.', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No maturity phases available yet.')}</p>}
    </section>
  );
}



function ClosedLoopExceptionRegister({ register }: { register: ContinuousLearningSummary['closed_loop_exception_register'] }) {
  const { locale, ui } = useAppTranslation();
  const exceptions = register?.exceptions || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop exception register')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated manual exception register for production surveillance and monitoring blockers. It does not train models, update policies, execute recommendations, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Register decision" value={register?.register_decision || 'manual_exception_resolution_required'} />
        <LocalizedLearningStatCard label="Open exceptions" value={register?.exception_count ?? 0} />
        <LocalizedLearningStatCard label="High severity" value={register?.high_severity_count ?? 0} />
        <LocalizedLearningStatCard label="Medium severity" value={register?.medium_severity_count ?? 0} />
        <LocalizedLearningStatCard label="Owner" value={register?.recommended_exception_owner || 'decision_governance_owner'} />
      </div>
      {register?.exception_note ? <p className="card__subtext">{learningOwnedSystemText(register.exception_note, 'Review the exception before continuing.', ui, locale)}</p> : null}
      {exceptions.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Exception')}</th>
                <th>{ui('Source')}</th>
                <th>{ui('Severity')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Manual resolution')}</th>
              </tr>
            </thead>
            <tbody>
              {exceptions.map((item, index) => (
                <tr key={item.exception_key || index}>
                  <td>{learningOwnedSystemText(item.exception_key, 'Exception review item', ui, locale)}</td>
                  <td>{learningOwnedSystemText(item.exception_source, 'Learning governance', ui, locale)}</td>
                  <td>{ui(formatLabel(item.severity))}</td>
                  <td>{ui(formatLabel(item.exception_status))}</td>
                  <td>{typeof item.current_value === 'number' ? formatLocalizedNumber(item.current_value, locale) : formatLabel(item.current_value)}</td>
                  <td>{typeof item.required_value === 'number' ? formatLocalizedNumber(item.required_value, locale) : formatLabel(item.required_value)}</td>
                  <td>{learningOwnedSystemText(item.manual_resolution || item.exception_reason, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No closed-loop exceptions are currently open.')}</p>}
    </section>
  );
}


function ClosedLoopResolutionPlan({ plan }: { plan: ContinuousLearningSummary['closed_loop_resolution_plan'] }) {
  const { locale, ui } = useAppTranslation();
  const steps = plan?.resolution_steps || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop resolution plan')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated manual sequencing plan for resolving closed-loop exceptions. It is planning-only and does not train models, update policies, execute recommendations, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Resolution decision" value={plan?.resolution_decision || 'no_manual_resolution_plan_required'} />
        <LocalizedLearningStatCard label="Plan score" value={plan?.resolution_plan_score ?? 100} />
        <LocalizedLearningStatCard label="Steps" value={plan?.resolution_step_count ?? 0} />
        <LocalizedLearningStatCard label="High severity" value={plan?.unresolved_high_severity_count ?? 0} />
        <LocalizedLearningStatCard label="Owner" value={plan?.recommended_resolution_owner || 'platform_admin_or_authorized_business_owner'} />
      </div>
      {plan?.resolution_note ? <p className="card__subtext">{learningOwnedSystemText(plan.resolution_note, 'Continue with the next manual governance step.', ui, locale)}</p> : null}
      {steps.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>#</th>
                <th>{ui('Exception')}</th>
                <th>{ui('Severity')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Manual task')}</th>
                <th>{ui('Evidence to capture')}</th>
                <th>{ui('Expected result')}</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((item, index) => (
                <tr key={item.resolution_key || index}>
                  <td>{formatLocalizedNumber(item.step_number ?? index + 1, locale)}</td>
                  <td>{learningOwnedSystemText(item.exception_key, 'Exception review item', ui, locale)}</td>
                  <td>{ui(formatLabel(item.severity))}</td>
                  <td>{ui(formatLabel(item.resolution_status))}</td>
                  <td>{learningOwnedSystemText(item.manual_resolution_task, 'Manual follow-up required', ui, locale)}</td>
                  <td>{learningOwnedSystemText(item.evidence_to_capture, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(item.expected_resolution_result, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No closed-loop resolution steps are currently required.')}</p>}
    </section>
  );
}


function ClosedLoopClosureReport({ report }: { report: ContinuousLearningSummary['closed_loop_closure_report'] }) {
  const { locale, ui } = useAppTranslation();
  const items = report?.closure_items || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop closure report')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated manual closure report for confirming exception resolution evidence. It is reporting-only and does not train models, update policies, execute recommendations, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Closure decision" value={report?.closure_decision || 'manual_closure_evidence_required'} />
        <LocalizedLearningStatCard label="Closure score" value={report?.closure_score ?? 0} />
        <LocalizedLearningStatCard label="Closure items" value={report?.closure_item_count ?? 0} />
        <LocalizedLearningStatCard label="Unresolved" value={report?.unresolved_closure_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Owner')} value={learningOwnerLabel(report?.recommended_closure_owner || 'platform_admin_or_authorized_business_owner', ui, locale)} />
      </div>
      {report?.closure_note ? <p className="card__subtext">{learningOwnedSystemText(report.closure_note, 'Manual closure review remains advisory only.', ui, locale)}</p> : null}
      {items.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Closure item')}</th>
                <th>{ui('Exception')}</th>
                <th>{ui('Severity')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Evidence required')}</th>
                <th>{ui('Validation task')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={item.closure_key || index}>
                  <td>{learningOwnedSystemText(item.closure_key, 'Closure review item', ui, locale)}</td>
                  <td>{learningOwnedSystemText(item.exception_key, 'Exception review item', ui, locale)}</td>
                  <td>{ui(formatLabel(item.severity))}</td>
                  <td>{ui(formatLabel(item.closure_status))}</td>
                  <td>{learningOwnedSystemText(item.closure_evidence_required, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(item.closure_validation_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No closure items are currently reported.')}</p>}
    </section>
  );
}

function ClosedLoopAuditLedger({ ledger }: { ledger: ContinuousLearningSummary['closed_loop_audit_ledger'] }) {
  const { locale, ui } = useAppTranslation();
  const entries = ledger?.ledger_entries || [];
  const blockers = ledger?.audit_blockers || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop audit ledger')}</h2>
          <p className="card__subtext">{ui('Manual audit-retention ledger for feedback evidence, coverage, impact, exceptions, and certification traceability.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Audit decision" value={ledger?.audit_ledger_decision || 'manual_audit_evidence_required'} />
        <LocalizedLearningStatCard label="Audit score" value={ledger?.audit_ledger_score ?? 0} />
        <LocalizedLearningStatCard label="Ready entries" value={ledger?.ready_entry_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked entries" value={ledger?.blocked_entry_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Owner:')} {learningOwnerLabel(ledger?.recommended_audit_owner || 'decision_governance_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(ledger?.next_audit_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(ledger?.audit_ledger_note, 'Manual audit ledger remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {entries.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Stage')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Count')}</th>
                <th>{ui('Retention')}</th>
                <th>{ui('Manual audit task')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry, index) => (
                <tr key={entry.ledger_key || index}>
                  <td>{learningOwnedSystemText(entry.ledger_stage || entry.ledger_key, 'Audit stage', ui, locale)}</td>
                  <td>{ui(formatLabel(entry.ledger_status))}</td>
                  <td>{learningOwnedSystemText(entry.evidence_reference, 'Evidence recorded', ui, locale)}</td>
                  <td>{formatLocalizedNumber(entry.evidence_count ?? 0, locale)}</td>
                  <td>{learningOwnedSystemText(entry.retention_requirement, 'Manual governance requirement', ui, locale)}</td>
                  <td>{learningOwnedSystemText(entry.manual_audit_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No audit ledger entries are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopComplianceAttestation({ attestation }: { attestation: ContinuousLearningSummary['closed_loop_compliance_attestation'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = attestation?.attestation_checks || [];
  const blockers = attestation?.attestation_blockers || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop compliance attestation')}</h2>
          <p className="card__subtext">{ui('Manual compliance attestation for audit retention, certification, release/monitoring controls, and the non-autonomous safety contract.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Attestation decision" value={attestation?.attestation_decision || 'manual_compliance_attestation_blocked'} />
        <LocalizedLearningStatCard label="Attestation score" value={attestation?.attestation_score ?? 0} />
        <LocalizedLearningStatCard label="Attestable checks" value={attestation?.attestable_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={attestation?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Owner:')} {learningOwnerLabel(attestation?.recommended_attestation_owner || 'platform_governance_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(attestation?.next_attestation_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(attestation?.attestation_note, 'Manual compliance attestation remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatLabel(check.current_value)}</td>
                  <td>{formatLabel(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.attestation_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_attestation_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No compliance attestation checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopCommercialReadinessPacket({ packet }: { packet: ContinuousLearningSummary['closed_loop_commercial_readiness_packet'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = packet?.readiness_checks || [];
  const blockers = packet?.commercial_readiness_blockers || [];
  const formatCommercialDecisionValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return ui(formatLabel(value));
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop commercial readiness packet')}</h2>
          <p className="card__subtext">{ui('Final manual commercial-readiness packet tying together compliance attestation, audit ledger, certification, governance gate, and production surveillance. It stays advisory and non-autonomous.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Commercial decision" value={packet?.commercial_readiness_decision || 'manual_commercial_readiness_blocked'} />
        <LocalizedLearningStatCard label="Readiness score" value={packet?.commercial_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={packet?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={packet?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Executive owner:')} {learningOwnerLabel(packet?.recommended_executive_owner || 'platform_governance_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(packet?.next_commercial_readiness_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(packet?.commercial_readiness_note, 'Manual commercial readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatCommercialDecisionValue(check.current_value)}</td>
                  <td>{formatCommercialDecisionValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.packet_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_readiness_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No commercial readiness checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopGovernanceGate({ gate }: { gate: ContinuousLearningSummary['closed_loop_governance_gate'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = gate?.gate_checks || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop governance gate')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated go/no-go gate for manual closed-loop escalation. It blocks escalation when evidence coverage, review pressure, drift pressure, high-priority actions, or roadmap readiness are not acceptable. It does not train models, update policies, execute recommendations, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Gate decision" value={gate?.gate_decision || 'not_loaded'} />
        <LocalizedLearningStatCard label="Gate score" value={gate?.gate_score ?? 0} />
        <LocalizedLearningStatCard label="Passed checks" value={gate?.passed_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={gate?.blocked_check_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Next gate focus')} value={learningOwnedSystemText(gate?.next_gate_focus, 'Continue with the next manual governance step.', ui, locale)} tone="green" />
      </div>
      {(gate?.required_manual_resolution || []).length > 0 ? (
        <p className="card__subtext">{ui('Manual resolution required:')} {(gate?.required_manual_resolution || []).map(formatLabel).join(', ')}</p>
      ) : (
        <p className="card__subtext">{ui('No manual gate blockers reported by the backend.')}</p>
      )}
      {checks.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Threshold')}</th>
                <th>{ui('Manual remediation')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.status))}</td>
                  <td>{typeof check.current_value === 'number' ? formatLocalizedNumber(check.current_value, locale) : formatLabel(check.current_value)}</td>
                  <td>{typeof check.threshold === 'number' ? formatLocalizedNumber(check.threshold, locale) : formatLabel(check.threshold)}</td>
                  <td>{learningOwnedSystemText(check.remediation, 'Continue with the next manual governance step.', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No governance gate checks available yet.')}</p>}
    </section>
  );
}


function ClosedLoopSignoffPacket({ packet }: { packet: ContinuousLearningSummary['closed_loop_signoff_packet'] }) {
  const { locale, ui } = useAppTranslation();
  const sections = packet?.signoff_sections || [];
  const formatSignoffValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return formatLabel(value);
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop signoff packet')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated manual signoff packet for evidence-based release review. It packages coverage, review, drift, and gate readiness into a human go/no-go surface. It does not approve, train, execute, update policies, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Signoff decision" value={packet?.signoff_decision || 'not_loaded'} />
        <LocalizedLearningStatCard label="Signoff score" value={packet?.signoff_score ?? 0} />
        <LocalizedLearningStatCard label="Required signoffs" value={packet?.required_signoff_count ?? 0} />
        <LocalizedLearningStatCard label="Unresolved sections" value={packet?.unresolved_section_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Recommended owner')} value={learningOwnerLabel(packet?.recommended_signoff_owner || 'decision_governance_owner', ui, locale)} tone="green" />
      </div>
      <p className="card__subtext">{ui('Next signoff focus:')} {learningOwnedSystemText(packet?.next_signoff_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(packet?.release_note, 'No signoff packet release note available yet.', ui, locale)}</p>
      {sections.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Section')}</th>
                <th>{ui('Readiness')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual signoff')}</th>
                <th>{ui('Instruction')}</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((section, index) => (
                <tr key={section.section_key || index}>
                  <td>{learningOwnedSystemText(section.section_label, 'Readiness section', ui, locale)}</td>
                  <td>{ui(formatLabel(section.readiness_status))}</td>
                  <td>{formatSignoffValue(section.current_value)}</td>
                  <td>{formatSignoffValue(section.required_value)}</td>
                  <td>{typeof section.evidence_count === 'number' ? formatLocalizedNumber(section.evidence_count, locale) : formatLabel(section.evidence_count)}</td>
                  <td>{ui(section.manual_signoff_required ? 'yes' : 'no')}</td>
                  <td>{learningOwnedSystemText(section.signoff_instruction, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No signoff sections available yet.')}</p>}
    </section>
  );
}


function ClosedLoopReleaseReadinessSnapshot({ snapshot }: { snapshot: ContinuousLearningSummary['closed_loop_release_readiness_snapshot'] }) {
  const { locale, ui } = useAppTranslation();
  const lanes = snapshot?.release_lane_checks || [];
  const formatReleaseValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return formatLabel(value);
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop release readiness')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated release readiness snapshot for the manual go/no-go decision. It packages evidence, review, drift, governance, and action lanes without approving, training, executing, updating policies, or mutating operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Release decision" value={snapshot?.release_decision || 'not_loaded'} />
        <LocalizedLearningStatCard label="Readiness score" value={snapshot?.release_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Ready lanes" value={snapshot?.ready_lane_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked lanes" value={snapshot?.blocked_lane_count ?? 0} />
        <LocalizedLearningStatCard label="Evidence" value={snapshot?.total_evidence_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Owner')} value={learningOwnerLabel(snapshot?.recommended_release_owner || 'decision_governance_owner', ui, locale)} tone="green" />
      </div>
      <p className="card__subtext">{ui('Next release focus:')} {learningOwnedSystemText(snapshot?.next_release_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(snapshot?.release_note, 'No release readiness note available yet.', ui, locale)}</p>
      {(snapshot?.release_blockers || []).length > 0 ? (
        <p className="card__subtext">{ui('Release blockers:')} {(snapshot?.release_blockers || []).map(formatLabel).join(', ')}</p>
      ) : (
        <p className="card__subtext">{ui('No release blockers reported by the backend.')}</p>
      )}
      {lanes.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Lane')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Blocker')}</th>
                <th>{ui('Manual action')}</th>
              </tr>
            </thead>
            <tbody>
              {lanes.map((lane, index) => (
                <tr key={lane.lane_key || index}>
                  <td>{learningOwnedSystemText(lane.lane_label, 'Readiness lane', ui, locale)}</td>
                  <td>{ui(formatLabel(lane.lane_status))}</td>
                  <td>{formatReleaseValue(lane.current_value)}</td>
                  <td>{formatReleaseValue(lane.required_value)}</td>
                  <td>{learningOwnedSystemText(lane.blocking_reason, 'Review the blocking condition before continuing.', ui, locale)}</td>
                  <td>{learningOwnedSystemText(lane.manual_action, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No release readiness lanes available yet.')}</p>}
    </section>
  );
}


function ClosedLoopOperationalHandoff({ handoff }: { handoff: ContinuousLearningSummary['closed_loop_operational_handoff'] }) {
  const { locale, ui } = useAppTranslation();
  const items = handoff?.handoff_items || [];

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop operational handoff')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated owner handoff for the manual operational acceptance step after release readiness. It assigns manual owners and next tasks without training, approving, executing, updating policies, or mutating operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Handoff decision" value={handoff?.handoff_decision || 'not_loaded'} />
        <LocalizedLearningStatCard label="Handoff score" value={handoff?.handoff_score ?? 0} />
        <LocalizedLearningStatCard label="Ready items" value={handoff?.ready_handoff_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked items" value={handoff?.blocked_handoff_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Owner')} value={learningOwnerLabel(handoff?.recommended_handoff_owner || 'decision_governance_owner', ui, locale)} tone="green" />
      </div>
      <p className="card__subtext">{ui('Next handoff focus:')} {learningOwnedSystemText(handoff?.next_handoff_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(handoff?.handoff_note, 'No operational handoff note available yet.', ui, locale)}</p>
      {items.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Source lane')}</th>
                <th>{ui('Owner')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Manual task')}</th>
                <th>{ui('Blocker')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={item.handoff_key || index}>
                  <td>{learningOwnedSystemText(item.source_lane, 'Readiness lane', ui, locale)}</td>
                  <td>{learningOwnerLabel(item.owner_role, ui, locale)}</td>
                  <td>{ui(formatLabel(item.handoff_status))}</td>
                  <td>{learningOwnedSystemText(item.manual_task, 'Manual follow-up required', ui, locale)}</td>
                  <td>{learningOwnedSystemText(item.blocking_reason, 'Review the blocking condition before continuing.', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No operational handoff items available yet.')}</p>}
    </section>
  );
}


function ClosedLoopOperationalAcceptance({ acceptance }: { acceptance: ContinuousLearningSummary['closed_loop_operational_acceptance'] }) {
  const { locale, ui } = useAppTranslation();
  const criteria = acceptance?.acceptance_criteria || [];
  const formatAcceptanceValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return formatLabel(value);
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop operational acceptance')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated manual acceptance criteria after operational handoff. This gives the business owner a clear accept/block decision surface without training models, updating policies, executing recommendations, or mutating operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Acceptance decision" value={acceptance?.acceptance_decision || 'not_loaded'} />
        <LocalizedLearningStatCard label="Acceptance score" value={acceptance?.acceptance_score ?? 0} />
        <LocalizedLearningStatCard label="Accepted criteria" value={acceptance?.accepted_criteria_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked criteria" value={acceptance?.blocked_criteria_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Owner')} value={learningOwnerLabel(acceptance?.recommended_acceptance_owner || 'decision_governance_owner', ui, locale)} tone="green" />
      </div>
      <p className="card__subtext">{ui('Next acceptance focus:')} {learningOwnedSystemText(acceptance?.next_acceptance_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(acceptance?.acceptance_note, 'No operational acceptance note available yet.', ui, locale)}</p>
      {criteria.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Criterion')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Manual acceptance task')}</th>
                <th>{ui('Blocker')}</th>
              </tr>
            </thead>
            <tbody>
              {criteria.map((criterion, index) => (
                <tr key={criterion.criterion_key || index}>
                  <td>{learningOwnedSystemText(criterion.criterion_label, 'Readiness criterion', ui, locale)}</td>
                  <td>{ui(formatLabel(criterion.criterion_status))}</td>
                  <td>{formatAcceptanceValue(criterion.current_value)}</td>
                  <td>{formatAcceptanceValue(criterion.required_value)}</td>
                  <td>{learningOwnedSystemText(criterion.manual_acceptance_task, 'Manual follow-up required', ui, locale)}</td>
                  <td>{learningOwnedSystemText(criterion.blocking_reason, 'Review the blocking condition before continuing.', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No operational acceptance criteria available yet.')}</p>}
    </section>
  );
}


function ClosedLoopMonitoringReadiness({ readiness }: { readiness: ContinuousLearningSummary['closed_loop_monitoring_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = readiness?.monitoring_checks || [];
  const formatMonitoringValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return formatLabel(value);
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop monitoring readiness')}</h2>
          <p className="card__subtext">
            {ui('Manual post-acceptance monitoring controls generated from acceptance, review-board, drift, and coverage evidence. This is visibility only; it does not train models, update policies, execute recommendations, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Monitoring decision" value={readiness?.monitoring_decision || 'monitoring_readiness_not_loaded'} />
        <LocalizedLearningStatCard label="Readiness score" value={readiness?.monitoring_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={readiness?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={readiness?.blocked_check_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Cadence')} value={learningOwnedSystemText(readiness?.suggested_monitoring_cadence, 'Manual review cadence required', ui, locale)} />
      </div>
      <p className="card__subtext">{ui('Owner:')} {learningOwnerLabel(readiness?.recommended_monitoring_owner || 'decision_governance_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next monitoring focus:')} {learningOwnedSystemText(readiness?.next_monitoring_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      {(readiness?.monitoring_blockers || []).length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {(readiness?.monitoring_blockers || []).map(formatLabel).join(', ')}</p>
      ) : (
        <p className="card__subtext">{ui('No monitoring blockers reported by the backend.')}</p>
      )}
      {readiness?.monitoring_note ? <p className="card__subtext">{learningOwnedSystemText(readiness.monitoring_note, 'Manual monitoring readiness remains advisory only.', ui, locale)}</p> : null}
      {checks.length > 0 ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Manual control')}</th>
                <th>{ui('Blocking reason')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatMonitoringValue(check.current_value)}</td>
                  <td>{formatMonitoringValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.recommended_monitoring_control, 'Continue with the next manual governance step.', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.blocking_reason, 'Review the blocking condition before continuing.', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No monitoring checks available yet.')}</p>}
    </section>
  );
}


function ClosedLoopProductionSurveillance({ surveillance }: { surveillance: ContinuousLearningSummary['closed_loop_production_surveillance'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = surveillance?.surveillance_checks || [];
  const formatSurveillanceValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return formatLabel(value);
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop production surveillance')}</h2>
          <p className="card__subtext">
            {ui('Backend-generated manual production watch layer after monitoring readiness. It does not train models, update policies, execute recommendations, or mutate operational state.')}
          </p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Surveillance decision" value={surveillance?.surveillance_decision || 'production_surveillance_blocked'} />
        <LocalizedLearningStatCard label="Surveillance score" value={surveillance?.surveillance_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={surveillance?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={surveillance?.blocked_check_count ?? 0} />
        <OperationalWorkspaceStatCard label={ui('Cadence')} value={learningOwnedSystemText(surveillance?.suggested_surveillance_cadence, 'Manual review cadence required', ui, locale)} />
      </div>
      {surveillance?.surveillance_note ? <p className="card__subtext">{learningOwnedSystemText(surveillance.surveillance_note, 'Manual production surveillance remains advisory only.', ui, locale)}</p> : null}
      {checks.length > 0 ? (
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Control')}</th>
                <th>{ui('Blocker')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatSurveillanceValue(check.current_value)}</td>
                  <td>{formatSurveillanceValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.recommended_surveillance_control, 'Continue with the next manual governance step.', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.blocking_reason, 'Review the blocking condition before continuing.', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No production surveillance checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopCertificationDossier({ dossier }: { dossier: ContinuousLearningSummary['closed_loop_certification_dossier'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = dossier?.certification_checks || [];
  const blockers = dossier?.certification_blockers || [];
  const formatCertificationValue = (value: number | string | null | undefined) => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    if (value === undefined || value === null || value === '') return '—';
    return ui(formatLabel(value));
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop certification dossier')}</h2>
          <p className="card__subtext">{ui('Manual certification packet for closure, signoff, release, monitoring, coverage, and exception evidence.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Certification decision" value={dossier?.certification_decision || 'manual_certification_blocked'} />
        <LocalizedLearningStatCard label="Certification score" value={dossier?.certification_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={dossier?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={dossier?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Owner')}: {learningOwnerLabel(dossier?.recommended_certification_owner || 'decision_governance_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(dossier?.next_certification_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(dossier?.certification_note, 'Manual certification dossier remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key || check.check_label}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status || 'blocked'))}</td>
                  <td>{formatCertificationValue(check.current_value)}</td>
                  <td>{formatCertificationValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.manual_certification_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}


function ClosedLoopCustomerPilotReadiness({ pilot }: { pilot: ContinuousLearningSummary['closed_loop_customer_pilot_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = pilot?.pilot_checks || [];
  const blockers = pilot?.pilot_blockers || [];
  const formatPilotValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return ui(formatLabel(value));
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop customer pilot readiness')}</h2>
          <p className="card__subtext">{ui('Manual customer pilot readiness layer that connects commercial readiness, operational handoff, acceptance, monitoring, and exception control. It remains advisory and non-autonomous.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Pilot decision" value={pilot?.pilot_decision || 'manual_customer_pilot_blocked'} />
        <LocalizedLearningStatCard label="Pilot score" value={pilot?.pilot_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={pilot?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={pilot?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Pilot owner:')} {learningOwnerLabel(pilot?.recommended_pilot_owner || 'customer_success_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(pilot?.next_pilot_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(pilot?.pilot_readiness_note, 'Manual customer pilot readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatPilotValue(check.current_value)}</td>
                  <td>{formatPilotValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.pilot_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_pilot_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No customer pilot readiness checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopCustomerPilotLaunchControl({ launch }: { launch: ContinuousLearningSummary['closed_loop_customer_pilot_launch_control'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = launch?.launch_checks || [];
  const blockers = launch?.launch_blockers || [];
  const formatLaunchValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return ui(formatLabel(value));
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop customer pilot launch control')}</h2>
          <p className="card__subtext">{ui('Manual launch-control layer for customer pilots. It joins pilot readiness, surveillance, resolution, closure, and audit traceability before a human go/no-go decision. It does not launch pilots or execute changes automatically.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Launch decision" value={launch?.launch_decision || 'manual_customer_pilot_launch_blocked'} />
        <LocalizedLearningStatCard label="Launch score" value={launch?.launch_control_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={launch?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={launch?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Launch owner:')} {learningOwnerLabel(launch?.recommended_launch_owner || 'customer_success_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(launch?.next_launch_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(launch?.launch_control_note, 'Manual customer pilot launch control remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatLaunchValue(check.current_value)}</td>
                  <td>{formatLaunchValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.launch_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_launch_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No customer pilot launch-control checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopCustomerPilotSuccessCriteria({ success }: { success: ContinuousLearningSummary['closed_loop_customer_pilot_success_criteria'] }) {
  const { locale, ui } = useAppTranslation();
  const criteria = success?.success_criteria || [];
  const blockers = success?.pilot_success_blockers || [];
  const exitRequirements = success?.success_exit_requirements || [];
  const formatSuccessValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return ui(formatLabel(value));
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop customer pilot success criteria')}</h2>
          <p className="card__subtext">{ui('Manual success-tracking layer for customer pilots. It defines pilot baselines, exit requirements, and owner focus without launching pilots, training models, or mutating operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Tracking decision" value={success?.success_tracking_decision || 'manual_customer_pilot_success_tracking_blocked'} />
        <LocalizedLearningStatCard label="Criteria score" value={success?.success_criteria_score ?? 0} />
        <LocalizedLearningStatCard label="Ready criteria" value={success?.ready_criterion_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked criteria" value={success?.blocked_criterion_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Success owner:')} {learningOwnerLabel(success?.recommended_success_owner || 'customer_success_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(success?.next_success_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(success?.success_criteria_note, 'Manual customer pilot success criteria remain advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {exitRequirements.length > 0 ? (
        <p className="card__subtext">{ui('Exit requirements:')} {exitRequirements.map(formatLabel).join(' · ')}</p>
      ) : null}
      {criteria.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Criterion')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {criteria.map((criterion, index) => (
                <tr key={criterion.criterion_key || index}>
                  <td>{learningOwnedSystemText(criterion.criterion_label, 'Readiness criterion', ui, locale)}</td>
                  <td>{ui(formatLabel(criterion.criterion_status))}</td>
                  <td>{formatSuccessValue(criterion.current_value)}</td>
                  <td>{formatSuccessValue(criterion.required_value)}</td>
                  <td>{learningOwnedSystemText(criterion.pilot_success_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(criterion.manual_success_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No customer pilot success criteria are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopCustomerPilotOutcomeReview({ review }: { review: ContinuousLearningSummary['closed_loop_customer_pilot_outcome_review'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = review?.outcome_review_checks || [];
  const blockers = review?.outcome_review_blockers || [];
  const exitOptions = review?.review_exit_decision_options || [];
  const formatOutcomeValue = (value: unknown): string => {
    if (typeof value === 'number') return formatLocalizedNumber(value, locale);
    return ui(formatLabel(value));
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop customer pilot outcome review')}</h2>
          <p className="card__subtext">{ui('Manual pilot outcome-review layer. It compares captured pilot evidence against baselines and prepares an exit recommendation without expanding customers, training models, updating policies, or mutating operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Review decision" value={review?.outcome_review_decision || 'manual_customer_pilot_outcome_review_blocked'} />
        <LocalizedLearningStatCard label="Outcome score" value={review?.pilot_outcome_score ?? 0} />
        <LocalizedLearningStatCard label="Validated outcomes" value={review?.validated_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Open pressure" value={review?.open_review_pressure_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Outcome review owner:')} {learningOwnerLabel(review?.recommended_outcome_review_owner || 'customer_success_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(review?.next_outcome_review_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(review?.outcome_review_note, 'Manual customer pilot outcome review remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {exitOptions.length > 0 ? (
        <p className="card__subtext">{ui('Manual exit options:')} {exitOptions.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatOutcomeValue(check.current_value)}</td>
                  <td>{formatOutcomeValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.review_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_review_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No customer pilot outcome-review checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopCustomerPilotExpansionReadiness({ expansion }: { expansion: ContinuousLearningSummary['closed_loop_customer_pilot_expansion_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = expansion?.expansion_checks || [];
  const blockers = expansion?.expansion_blockers || [];
  const options = expansion?.expansion_decision_options || [];
  const formatExpansionValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop customer pilot expansion readiness')}</h2>
          <p className="card__subtext">{ui('Manual controlled-expansion readiness layer. It checks pilot outcome review, commercial readiness, validated positive outcomes, and drift pressure without expanding customers, training models, updating policies, or mutating operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Expansion decision" value={expansion?.expansion_decision || 'manual_controlled_customer_expansion_blocked'} />
        <LocalizedLearningStatCard label="Expansion score" value={expansion?.expansion_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Positive validated" value={expansion?.positive_validated_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Drift pressure" value={expansion?.expansion_drift_pressure_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Expansion owner:')} {learningOwnerLabel(expansion?.recommended_expansion_owner || 'customer_success_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(expansion?.next_expansion_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(expansion?.expansion_readiness_note, 'Manual customer pilot expansion readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul className="card__subtext">
          {blockers.slice(0, 6).map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}
        </ul>
      ) : null}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual expansion options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check, index) => (
                <tr key={check.check_key || index}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatExpansionValue(check.current_value)}</td>
                  <td>{formatExpansionValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.expansion_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_expansion_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No customer pilot expansion-readiness checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseRolloutReadiness({ rollout }: { rollout: ContinuousLearningSummary['closed_loop_enterprise_rollout_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = rollout?.rollout_checks || [];
  const blockers = rollout?.rollout_blockers || [];
  const options = rollout?.rollout_decision_options || [];
  const formatRolloutValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise rollout readiness')}</h2>
          <p className="card__subtext">{ui('Manual enterprise rollout layer. It checks pilot expansion readiness, multi-domain learning coverage, audit traceability, compliance attestation, and open review pressure without provisioning tenants, training models, updating policies, executing recommendations, or mutating operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Rollout decision" value={rollout?.rollout_decision || 'manual_enterprise_rollout_blocked'} />
        <LocalizedLearningStatCard label="Rollout score" value={rollout?.rollout_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Covered domains" value={rollout?.covered_domain_count ?? 0} />
        <LocalizedLearningStatCard label="Open review pressure" value={rollout?.open_review_pressure_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Rollout owner:')} {learningOwnerLabel(rollout?.recommended_rollout_owner || 'enterprise_rollout_owner', ui, locale)}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(rollout?.next_rollout_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(rollout?.rollout_readiness_note, 'Manual enterprise rollout readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise rollout blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual rollout options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatRolloutValue(check.current_value)}</td>
                  <td>{formatRolloutValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.rollout_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_rollout_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise rollout checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseRolloutGovernance({ governance }: { governance: ContinuousLearningSummary['closed_loop_enterprise_rollout_governance'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = governance?.governance_checks || [];
  const blockers = governance?.governance_blockers || [];
  const options = governance?.governance_decision_options || [];
  const formatGovernanceValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise rollout governance')}</h2>
          <p className="card__subtext">{ui('Manual governance approval layer for enterprise rollout. It combines rollout readiness, the closed-loop governance gate, release readiness, production surveillance, and learning review pressure without provisioning tenants, training models, changing policies, executing recommendations, or mutating operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Governance decision" value={governance?.governance_decision || 'manual_enterprise_rollout_governance_blocked'} />
        <LocalizedLearningStatCard label="Governance score" value={governance?.rollout_governance_score ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={governance?.blocked_check_count ?? 0} />
        <LocalizedLearningStatCard label="Open review pressure" value={governance?.open_review_pressure_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Governance owner:')} {governance?.recommended_governance_owner || 'enterprise_rollout_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(governance?.next_governance_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(governance?.governance_note, 'Manual enterprise rollout governance remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise rollout governance blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual governance options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatGovernanceValue(check.current_value)}</td>
                  <td>{formatGovernanceValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.governance_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_governance_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise rollout governance checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopMultiTenantRolloutControls({ controls }: { controls: ContinuousLearningSummary['closed_loop_multi_tenant_rollout_controls'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = controls?.rollout_control_checks || [];
  const blockers = controls?.rollout_control_blockers || [];
  const options = controls?.rollout_control_decision_options || [];
  const policy = controls?.tenant_wave_policy || {};
  const formatControlValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop multi-tenant rollout controls')}</h2>
          <p className="card__subtext">{ui('Manual control layer for tenant rollout waves. It checks enterprise governance, rollout readiness, audit traceability, monitoring, compliance attestation, and learning review pressure before any controlled tenant wave is manually approved. It does not provision tenants, enable tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Control decision" value={controls?.rollout_control_decision || 'manual_multi_tenant_rollout_controls_blocked'} />
        <LocalizedLearningStatCard label="Control score" value={controls?.rollout_control_score ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={controls?.blocked_check_count ?? 0} />
        <LocalizedLearningStatCard label="Open review pressure" value={controls?.open_review_pressure_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Control owner:')} {controls?.recommended_rollout_control_owner || 'enterprise_rollout_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(controls?.next_rollout_control_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended wave mode:')} {learningOwnedSystemText(policy.recommended_wave_mode, 'Manual rollout review required', ui, locale)}</p>
      <p className="card__subtext">{ui('Default wave size:')} {learningOwnedSystemText(policy.default_wave_size, 'Manual rollout review required', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(controls?.rollout_control_note, 'Manual multi-tenant rollout controls remain advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No multi-tenant rollout control blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual control options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatControlValue(check.current_value)}</td>
                  <td>{formatControlValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.control_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_control_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No multi-tenant rollout control checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseAdoptionReadiness({ readiness }: { readiness: ContinuousLearningSummary['closed_loop_enterprise_adoption_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = readiness?.adoption_checks || [];
  const blockers = readiness?.adoption_blockers || [];
  const options = readiness?.adoption_decision_options || [];
  const policy = readiness?.adoption_policy || {};
  const formatAdoptionValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise adoption readiness')}</h2>
          <p className="card__subtext">{ui('Manual executive adoption-readiness layer for enterprise expansion. It checks tenant rollout controls, enterprise governance, commercial readiness, pilot outcomes, and learning coverage before adoption review. It does not enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Adoption decision" value={readiness?.adoption_decision || 'enterprise_adoption_readiness_blocked'} />
        <LocalizedLearningStatCard label="Adoption score" value={readiness?.adoption_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={readiness?.blocked_check_count ?? 0} />
        <LocalizedLearningStatCard label="Coverage gaps" value={readiness?.coverage_gap_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Adoption owner:')} {readiness?.recommended_adoption_owner || 'enterprise_adoption_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(readiness?.next_adoption_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended adoption mode:')} {learningOwnedSystemText(policy.recommended_adoption_mode, 'Manual adoption review required', ui, locale)}</p>
      <p className="card__subtext">{ui('Validated pilot outcomes:')} {formatLocalizedNumber(readiness?.validated_pilot_outcome_count ?? 0, locale)} · {ui('Covered domains:')} {formatLocalizedNumber(readiness?.covered_domain_count ?? 0, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(readiness?.adoption_note, 'Manual enterprise adoption readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise adoption blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual adoption options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatAdoptionValue(check.current_value)}</td>
                  <td>{formatAdoptionValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.adoption_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_adoption_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise adoption readiness checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationPlan({ plan }: { plan: ContinuousLearningSummary['closed_loop_enterprise_activation_plan'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = plan?.activation_checks || [];
  const blockers = plan?.activation_blockers || [];
  const options = plan?.activation_decision_options || [];
  const policy = plan?.activation_policy || {};
  const formatActivationValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation plan')}</h2>
          <p className="card__subtext">{ui('Manual activation planning layer for enterprise adoption. It checks adoption readiness, monitoring readiness, resolution status, learning signal stability, and domain coverage before customer activation planning. It does not enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Activation decision" value={plan?.activation_decision || 'enterprise_activation_plan_blocked'} />
        <LocalizedLearningStatCard label="Activation score" value={plan?.activation_score ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={plan?.blocked_check_count ?? 0} />
        <LocalizedLearningStatCard label="Learning signal" value={plan?.learning_signal_score ?? 0} />
        <LocalizedLearningStatCard label="Drift pressure" value={plan?.drift_pressure_score ?? 0} />
        <LocalizedLearningStatCard label="Covered domains" value={plan?.covered_domain_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Activation owner:')} {plan?.recommended_activation_owner || 'enterprise_activation_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(plan?.next_activation_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended activation mode:')} {learningOwnedSystemText(policy.recommended_activation_mode, 'Manual activation review required', ui, locale)}</p>
      <p className="card__subtext">{ui('Monitoring owner:')} {learningOwnerLabel(policy.monitoring_owner || 'operations_owner', ui, locale)} · {ui('Rollback owner:')} {learningOwnerLabel(policy.rollback_owner || 'enterprise_rollout_owner', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(plan?.activation_note, 'Manual enterprise activation planning remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise activation blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual activation options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatActivationValue(check.current_value)}</td>
                  <td>{formatActivationValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.activation_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_activation_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationRunbook({ runbook }: { runbook: ContinuousLearningSummary['closed_loop_enterprise_activation_runbook'] }) {
  const { locale, ui } = useAppTranslation();
  const steps = runbook?.runbook_steps || [];
  const blockers = runbook?.runbook_blockers || [];
  const options = runbook?.runbook_decision_options || [];
  const policy = runbook?.runbook_policy || {};
  const formatRunbookValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation runbook')}</h2>
          <p className="card__subtext">{ui('Manual activation runbook layer for final enterprise activation readiness. It ties activation planning, tenant wave controls, surveillance, audit traceability, and compliance attestation into one human signoff surface. It does not enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Runbook decision" value={runbook?.runbook_decision || 'enterprise_activation_runbook_blocked'} />
        <LocalizedLearningStatCard label="Runbook score" value={runbook?.runbook_score ?? 0} />
        <LocalizedLearningStatCard label="Ready steps" value={runbook?.ready_step_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked steps" value={runbook?.blocked_step_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Runbook owner:')} {runbook?.recommended_runbook_owner || 'enterprise_activation_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(runbook?.next_runbook_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended runbook mode:')} {learningOwnedSystemText(policy.recommended_runbook_mode, 'Manual activation review required', ui, locale)}</p>
      <p className="card__subtext">{ui('Operations owner:')} {learningOwnerLabel(policy.operations_owner || 'operations_owner', ui, locale)} · {ui('Compliance owner:')} {learningOwnerLabel(policy.compliance_owner || 'compliance_owner', ui, locale)} · {ui('Rollback owner:')} {learningOwnerLabel(policy.rollback_owner || 'enterprise_rollout_owner', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(runbook?.runbook_note, 'Manual enterprise activation runbook remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise activation runbook blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual runbook options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {steps.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Step')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {steps.map((step) => (
                <tr key={step.step_key}>
                  <td>{step.step_label ? learningOwnedSystemText(step.step_label, 'Runbook step', ui, locale) : ui('Runbook step')}</td>
                  <td>{ui(formatLabel(step.step_status))}</td>
                  <td>{formatRunbookValue(step.current_value)}</td>
                  <td>{formatRunbookValue(step.required_value)}</td>
                  <td>{learningOwnedSystemText(step.runbook_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(step.manual_runbook_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation runbook steps are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationRollbackPlan({ plan }: { plan: ContinuousLearningSummary['closed_loop_enterprise_activation_rollback_plan'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = plan?.rollback_checks || [];
  const blockers = plan?.rollback_blockers || [];
  const options = plan?.rollback_decision_options || [];
  const policy = plan?.rollback_policy || {};
  const formatRollbackValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation rollback plan')}</h2>
          <p className="card__subtext">{ui('Manual rollback readiness layer for enterprise activation. It confirms activation runbook clearance, tenant wave rollback ownership, exception closure, resolution readiness, and surveillance triggers before any activation signoff. It does not disable customers, roll back tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Rollback decision" value={plan?.rollback_decision || 'enterprise_activation_rollback_plan_blocked'} />
        <LocalizedLearningStatCard label="Rollback score" value={plan?.rollback_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={plan?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={plan?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Rollback owner:')} {plan?.recommended_rollback_owner || 'enterprise_rollout_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(plan?.next_rollback_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended rollback mode:')} {learningOwnedSystemText(policy.recommended_rollback_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Activation owner:')} {learningOwnerLabel(policy.activation_owner || 'enterprise_activation_owner', ui, locale)} · {ui('Operations owner:')} {learningOwnerLabel(policy.operations_owner || 'operations_owner', ui, locale)} · {ui('Governance owner:')} {learningOwnerLabel(policy.governance_owner || 'governance_owner', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(plan?.rollback_note, 'Manual activation rollback plan remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise activation rollback blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual rollback options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatRollbackValue(check.current_value)}</td>
                  <td>{formatRollbackValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.rollback_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_rollback_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation rollback checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationCutoverReadiness({ readiness }: { readiness: ContinuousLearningSummary['closed_loop_enterprise_activation_cutover_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = readiness?.cutover_checks || [];
  const blockers = readiness?.cutover_blockers || [];
  const options = readiness?.cutover_decision_options || [];
  const policy = readiness?.cutover_policy || {};
  const formatCutoverValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation cutover readiness')}</h2>
          <p className="card__subtext">{ui('Manual cutover readiness layer for enterprise activation. It ties activation plan, runbook, rollback path, monitoring readiness, audit traceability, and compliance attestation into one cutover signoff surface. It does not enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Cutover decision" value={readiness?.cutover_decision || 'enterprise_activation_cutover_blocked'} />
        <LocalizedLearningStatCard label="Cutover score" value={readiness?.cutover_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={readiness?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={readiness?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Cutover owner:')} {readiness?.recommended_cutover_owner || 'enterprise_activation_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(readiness?.next_cutover_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended cutover mode:')} {learningOwnedSystemText(policy.recommended_cutover_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Activation owner:')} {learningOwnerLabel(policy.activation_owner || 'enterprise_activation_owner', ui, locale)} · {ui('Operations owner:')} {learningOwnerLabel(policy.operations_owner || 'operations_owner', ui, locale)} · {ui('Governance owner:')} {learningOwnerLabel(policy.governance_owner || 'governance_owner', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(readiness?.cutover_note, 'Manual enterprise activation cutover readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise activation cutover blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual cutover options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatCutoverValue(check.current_value)}</td>
                  <td>{formatCutoverValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.cutover_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_cutover_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation cutover checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationStabilizationPlan({ plan }: { plan: ContinuousLearningSummary['closed_loop_enterprise_activation_stabilization_plan'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = plan?.stabilization_checks || [];
  const blockers = plan?.stabilization_blockers || [];
  const options = plan?.stabilization_decision_options || [];
  const policy = plan?.stabilization_policy || {};
  const formatStabilizationValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation stabilization plan')}</h2>
          <p className="card__subtext">{ui('Manual post-cutover stabilization layer for enterprise activation. It ties cutover readiness, monitoring, surveillance, exception handling, and closure evidence into one stabilization signoff surface. It does not enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Stabilization decision" value={plan?.stabilization_decision || 'enterprise_activation_stabilization_blocked'} />
        <LocalizedLearningStatCard label="Stabilization score" value={plan?.stabilization_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={plan?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={plan?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Stabilization owner:')} {plan?.recommended_stabilization_owner || 'enterprise_activation_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(plan?.next_stabilization_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended stabilization mode:')} {learningOwnedSystemText(policy.recommended_stabilization_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Cadence:')} {learningOwnedSystemText(policy.recommended_review_cadence, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Operations owner:')} {learningOwnerLabel(policy.operations_owner || 'operations_owner', ui, locale)} · {ui('Governance owner:')} {learningOwnerLabel(policy.governance_owner || 'governance_owner', ui, locale)} · {ui('Customer success owner:')} {learningOwnerLabel(policy.customer_success_owner || 'customer_success_owner', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(plan?.stabilization_note, 'Manual enterprise activation stabilization remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <p className="card__subtext">{ui('Blockers:')} {blockers.map(formatLabel).join(' · ')}</p>
      ) : <p className="card__subtext">{ui('No enterprise activation stabilization blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual stabilization options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatStabilizationValue(check.current_value)}</td>
                  <td>{formatStabilizationValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.stabilization_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_stabilization_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation stabilization checks are available yet.')}</p>}
    </section>
  );
}

const reviewReasonLabels: Record<string, string> = {
  learning_outcome_human_validation_required: 'This outcome needs a person to confirm whether the result is valid.',
  forecast_calibration_review_required: 'This forecast was outside the expected range and needs a person to review it.',
  policy_effectiveness_review_required: 'This policy may not be working well and needs a person to review it.',
  optimization_result_review_required: 'This optimization result missed value or drifted and needs a person to review it.'
};

type FeedbackReviewItem = NonNullable<NonNullable<ContinuousLearningSummary['feedback_review_board']>['review_items']>[number];
type FeedbackActionItem = NonNullable<NonNullable<ContinuousLearningSummary['feedback_action_plan']>['recommended_actions']>[number];

const reviewTargets: Record<string, Array<{ status: string; label: string }>> = {
  learning_outcome: [
    { status: 'resolved', label: 'Mark reviewed' },
    { status: 'dismissed', label: 'Dismiss review' },
    { status: 'archived', label: 'Archive review' }
  ],
  forecast_accuracy: [
    { status: 'resolved', label: 'Mark reviewed' },
    { status: 'dismissed', label: 'Dismiss review' },
    { status: 'archived', label: 'Archive review' }
  ],
  policy_effectiveness: [
    { status: 'resolved', label: 'Mark reviewed' },
    { status: 'dismissed', label: 'Dismiss review' },
    { status: 'archived', label: 'Archive review' }
  ],
  optimization_result: [
    { status: 'resolved', label: 'Mark reviewed' },
    { status: 'dismissed', label: 'Dismiss review' },
    { status: 'archived', label: 'Archive review' }
  ]
};

function FeedbackReviewBoard({
  board,
  canGovern,
  canOverrideIndependentReview,
  currentUserId,
  reviewers,
  reviewing,
  onReview,
  onAssign,
  onEscalate,
  onPage
}: {
  board: ContinuousLearningSummary['feedback_review_board'];
  canGovern: boolean;
  canOverrideIndependentReview: boolean;
  currentUserId: string | null;
  reviewers: FeedbackReviewer[];
  reviewing: boolean;
  onReview: (item: FeedbackReviewItem, targetStatus: string) => void;
  onAssign: (item: FeedbackReviewItem, reviewerUserId: string | null, dueAt: string | null) => void;
  onEscalate: (item: FeedbackReviewItem, reason: string) => void;
  onPage: (direction: 'previous' | 'next') => void;
}) {
  const { locale, ui } = useAppTranslation();
  const domains = board?.domain_review_summary || [];
  const items = board?.review_items || [];
  const [ownerDrafts, setOwnerDrafts] = useState<Record<string, string>>({});
  const [dueDrafts, setDueDrafts] = useState<Record<string, string>>({});
  const itemKey = (item: FeedbackReviewItem) => `${item.evidence_type || 'evidence'}:${item.evidence_key || ''}`;

  return (
    <section className="card learning-feedback-section learning-feedback-review-board">
      <div className="card__header"><div>
        <h2><span className="learning-feedback-heading-icon"><TenantNavIcon path="/intelligence-review" size={18} /></span>{ui('Feedback review board')}</h2>
        <p className="card__subtext">{ui('Open feedback reviews can be assigned to an independent reviewer, given a due date, escalated, and closed with an auditable note. Review actions never execute recommendations or change operational data.')}</p>
      </div></div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Open review items" value={board?.review_item_count ?? 0} iconPath="/alerts" tone="amber" />
        <LocalizedLearningStatCard label="Overdue" value={board?.overdue_count ?? 0} iconPath="/alerts" tone="amber" />
        <LocalizedLearningStatCard label="Due soon" value={board?.due_soon_count ?? 0} iconPath="/schedules" tone="blue" />
        <LocalizedLearningStatCard label="Assigned" value={board?.assigned_count ?? 0} iconPath="/users" tone="green" />
        <LocalizedLearningStatCard label="Escalated" value={board?.escalated_count ?? 0} iconPath="/alerts" tone="violet" />
      </div>
      {domains.length > 0 ? <p className="card__subtext" style={{ marginBottom: 12 }}>{ui('Areas with open reviews:')} {domains.map((domain) => `${learningDomainLabel(domain.domain, ui)} (${formatLocalizedNumber(domain.review_item_count ?? 0, locale)})`).join(' · ')}</p> : null}
      {items.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{ui('Evidence')}</th><th>{ui('Status')}</th><th>{ui('Recorder')}</th><th>{ui('Owner')}</th><th>{ui('Deadline')}</th><th>{ui('Reason')}</th>{canGovern ? <th>{ui('Review action')}</th> : null}</tr></thead>
            <tbody>{items.map((item, index) => {
              const key = itemKey(item);
              const reason = item.review_reason_code ? reviewReasonLabels[item.review_reason_code] : item.review_reason;
              const targets = reviewTargets[item.evidence_type || ''] || [];
              const createdById = item.created_by_user_id ? String(item.created_by_user_id) : null;
              const recordedById = item.recorded_by_user_id ? String(item.recorded_by_user_id) : null;
              const recorderUnknown = !createdById && !recordedById;
              const reviewerIsRecorder = Boolean(currentUserId && (currentUserId === createdById || currentUserId === recordedById));
              const independentReviewBlocked = recorderUnknown || reviewerIsRecorder;
              const ownerValue = ownerDrafts[key] ?? String(item.assigned_reviewer_user_id || '');
              const dueValue = dueDrafts[key] ?? toLocalDateTimeValue(item.review_due_at);
              return <tr key={key || index} style={canGovern ? sidebarAttentionItemStyle : undefined} data-sidebar-attention-item={canGovern ? 'true' : undefined}>
                <td><div style={{ display: 'grid', gap: 5 }}>{canGovern ? <SidebarAttentionMarker label={ui('Attention required')} /> : null}<span>{learningEvidenceDisplayLabel(feedbackModeFromEvidenceType(item.evidence_type), item as Record<string, unknown>, index, locale, ui)}</span><small>{learningDomainLabel(item.domain, ui)}</small></div></td>
                <td><div>{ui(formatLabel(item.status))}</div><small className="card__subtext">{ui(formatLabel(item.due_state || 'no_deadline'))}</small></td>
                <td><div>{item.recorded_by_user_name || item.created_by_user_name || ui('Unknown recorder')}</div>{independentReviewBlocked ? <small className="card__subtext">{ui('Independent review required')}</small> : null}</td>
                <td>{canGovern ? <select className="input" value={ownerValue} onChange={(event) => setOwnerDrafts((current) => ({ ...current, [key]: event.target.value }))}><option value="">{ui('Unassigned')}</option>{reviewers.map((reviewer) => <option key={reviewer.id} value={reviewer.id}>{reviewer.name || reviewer.email || reviewer.id}</option>)}</select> : (item.assigned_reviewer_user_name || ui('Unassigned'))}</td>
                <td>{canGovern ? <input className="input" type="datetime-local" value={dueValue} onChange={(event) => setDueDrafts((current) => ({ ...current, [key]: event.target.value }))} /> : (item.review_due_at ? formatLocalizedDateTime(String(item.review_due_at), locale) : '—')}</td>
                <td><div>{reason ? ui(String(reason)) : '—'}</div>{item.escalation_reason ? <small className="card__subtext">{ui('Escalated:')} {item.escalation_reason}</small> : null}</td>
                {canGovern ? <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button className="button button--secondary" type="button" disabled={reviewing} onClick={() => onAssign(item, ownerValue || null, dueValue ? toIsoDateTime(dueValue) || null : null)} data-tenant-form-action="save">{ui('Save owner / due')}</button>
                  <button className="button button--secondary" type="button" disabled={reviewing} onClick={() => { const reasonText = window.prompt(ui('Why should this review be escalated?'), '')?.trim() || ''; if (reasonText.length >= 3) onEscalate(item, reasonText); }}>{ui('Escalate')}</button>
                  {targets.map((target) => <button key={target.status} className="button button--secondary" type="button" disabled={reviewing || !item.evidence_key || !item.evidence_type || (independentReviewBlocked && !canOverrideIndependentReview)} onClick={() => onReview(item, target.status)}>{ui(target.label)}</button>)}
                </div></td> : null}
              </tr>;
            })}</tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No feedback reviews are waiting for action.')}</p>}
      {(board?.pagination?.has_previous || board?.pagination?.has_next) ? <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}><button className="button button--secondary" type="button" disabled={!board?.pagination?.has_previous || reviewing} onClick={() => onPage('previous')}>{ui('Newer')}</button><button className="button button--secondary" type="button" disabled={!board?.pagination?.has_next || reviewing} onClick={() => onPage('next')}>{ui('Older')}</button></div> : null}
    </section>
  );
}

function ClosedLoopEnterpriseActivationSupportReadiness({ readiness }: { readiness: ContinuousLearningSummary['closed_loop_enterprise_activation_support_readiness'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = readiness?.support_readiness_checks || [];
  const blockers = readiness?.support_readiness_blockers || [];
  const options = readiness?.support_readiness_decision_options || [];
  const policy = readiness?.support_readiness_policy || {};
  const formatSupportValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation support readiness')}</h2>
          <p className="card__subtext">{ui('Manual support-transition layer for enterprise activation. It ties stabilization, monitoring, surveillance, exception handling, resolution planning, and operational handoff into one support readiness surface. It does not enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Support decision" value={readiness?.support_readiness_decision || 'enterprise_activation_support_transition_blocked'} />
        <LocalizedLearningStatCard label="Support score" value={readiness?.support_readiness_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={readiness?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={readiness?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Support owner:')} {readiness?.recommended_support_owner || 'support_operations_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(readiness?.next_support_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended support mode:')} {learningOwnedSystemText(policy.recommended_support_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Review cadence:')} {learningOwnedSystemText(policy.recommended_support_cadence, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(readiness?.support_readiness_note, 'Manual enterprise activation support readiness remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul>{blockers.map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}</ul>
      ) : <p className="card__subtext">{ui('No enterprise activation support transition blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual support transition options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatSupportValue(check.current_value)}</td>
                  <td>{formatSupportValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.support_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_support_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation support readiness checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationValueAssurance({ assurance }: { assurance: ContinuousLearningSummary['closed_loop_enterprise_activation_value_assurance'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = assurance?.value_assurance_checks || [];
  const blockers = assurance?.value_assurance_blockers || [];
  const options = assurance?.value_assurance_decision_options || [];
  const policy = assurance?.value_assurance_policy || {};
  const formatValueAssuranceValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation value assurance')}</h2>
          <p className="card__subtext">{ui('Manual value-assurance layer for enterprise activation. It checks support transition, evidence coverage, outcome quality, forecast calibration, policy effectiveness, and optimization value before any enterprise value claims are made. It does not publish claims, enable customers, provision tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Value decision" value={assurance?.value_assurance_decision || 'enterprise_activation_value_assurance_blocked'} />
        <LocalizedLearningStatCard label="Value score" value={assurance?.value_assurance_score ?? 0} />
        <LocalizedLearningStatCard label="Positive outcomes" value={assurance?.positive_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Negative outcomes" value={assurance?.negative_outcome_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Value assurance owner:')} {assurance?.recommended_value_assurance_owner || 'enterprise_activation_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(assurance?.next_value_assurance_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended value claim mode:')} {learningOwnedSystemText(policy.recommended_value_claim_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Review cadence:')} {learningOwnedSystemText(policy.recommended_value_review_cadence, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(assurance?.value_assurance_note, 'Manual enterprise activation value assurance remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul>{blockers.map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}</ul>
      ) : <p className="card__subtext">{ui('No enterprise activation value assurance blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual value assurance options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatValueAssuranceValue(check.current_value)}</td>
                  <td>{formatValueAssuranceValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.value_assurance_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_value_assurance_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation value assurance checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseActivationValueRealizationReview({ review }: { review: ContinuousLearningSummary['closed_loop_enterprise_activation_value_realization_review'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = review?.value_realization_checks || [];
  const blockers = review?.value_realization_blockers || [];
  const options = review?.value_realization_decision_options || [];
  const policy = review?.value_realization_policy || {};
  const formatRealizationValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise activation value realization review')}</h2>
          <p className="card__subtext">{ui('Manual value-realization review for enterprise activation. It verifies value assurance, validated outcomes, closure status, cross-domain evidence, and coverage before any value realization signoff. It does not publish value claims, trigger billing, enable tenants, train models, change policies, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Realization decision" value={review?.value_realization_decision || 'enterprise_value_realization_review_blocked'} />
        <LocalizedLearningStatCard label="Realization score" value={review?.value_realization_score ?? 0} />
        <LocalizedLearningStatCard label="Validated outcomes" value={review?.validated_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Open/rejected outcomes" value={review?.open_or_rejected_outcome_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Realization owner:')} {review?.recommended_value_realization_owner || 'enterprise_value_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(review?.next_value_realization_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended realization mode:')} {learningOwnedSystemText(policy.recommended_value_realization_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Review cadence:')} {learningOwnedSystemText(policy.recommended_realization_review_cadence, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Positive score total:')} {formatLocalizedNumber(review?.positive_outcome_score_total ?? 0, locale)} · {ui('Negative score total:')} {formatLocalizedNumber(review?.negative_outcome_score_total ?? 0, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(review?.value_realization_note, 'Manual enterprise activation value realization review remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul>{blockers.map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}</ul>
      ) : <p className="card__subtext">{ui('No enterprise activation value realization blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual realization options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatRealizationValue(check.current_value)}</td>
                  <td>{formatRealizationValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.realization_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_realization_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise activation value realization checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseValueExpansionDecision({ decision }: { decision: ContinuousLearningSummary['closed_loop_enterprise_value_expansion_decision'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = decision?.expansion_checks || [];
  const blockers = decision?.expansion_blockers || [];
  const options = decision?.expansion_decision_options || [];
  const policy = decision?.expansion_policy || {};
  const formatExpansionValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise value expansion decision')}</h2>
          <p className="card__subtext">{ui('Manual enterprise expansion decision control. It combines value realization, rollout governance, tenant-wave controls, adoption readiness, and cross-domain learning evidence before expanding to additional tenants or teams. It does not enable tenants, trigger billing, publish claims, train models, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        <LocalizedLearningStatCard label="Expansion decision" value={decision?.expansion_decision || 'enterprise_value_expansion_blocked'} />
        <LocalizedLearningStatCard label="Expansion score" value={decision?.expansion_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={decision?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={decision?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Expansion owner:')} {decision?.recommended_expansion_owner || 'enterprise_value_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(decision?.next_expansion_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended expansion mode:')} {learningOwnedSystemText(policy.recommended_expansion_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Tenant-wave policy:')} {learningOwnedSystemText(policy.tenant_wave_policy, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Validated outcomes:')} {formatLocalizedNumber(decision?.validated_outcome_count ?? 0, locale)} · {ui('Negative outcomes:')} {formatLocalizedNumber(decision?.negative_outcome_count ?? 0, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(decision?.expansion_note, 'Manual enterprise value expansion decision remains advisory only.', ui, locale)}</p>
      {blockers.length > 0 ? (
        <ul>{blockers.map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}</ul>
      ) : <p className="card__subtext">{ui('No enterprise value expansion blockers are currently reported.')}</p>}
      {options.length > 0 ? (
        <p className="card__subtext">{ui('Manual expansion options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length > 0 ? (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatExpansionValue(check.current_value)}</td>
                  <td>{formatExpansionValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.expansion_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_expansion_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise value expansion checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseValueExpansionOperatingModel({ model }: { model: ContinuousLearningSummary['closed_loop_enterprise_value_expansion_operating_model'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = model?.operating_model_checks || [];
  const blockers = model?.operating_model_blockers || [];
  const options = model?.operating_model_decision_options || [];
  const policy = model?.operating_model_policy || {};
  const formatOperatingModelValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise value expansion operating model')}</h2>
          <p className="card__subtext">{ui('Manual operating-model handoff control for enterprise expansion. It combines expansion approval, tenant-wave controls, support readiness, production surveillance, cross-domain coverage, and unresolved review pressure before scaling the operating model. It does not enable tenants, trigger billing, publish claims, train models, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <LocalizedLearningStatCard label="Operating model decision" value={model?.operating_model_decision || 'enterprise_operating_model_handoff_blocked'} />
        <LocalizedLearningStatCard label="Operating model score" value={model?.operating_model_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={model?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={model?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Operating-model owner:')} {model?.recommended_operating_model_owner || 'enterprise_value_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(model?.next_operating_model_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended mode:')} {learningOwnedSystemText(policy.recommended_operating_model_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Ownership policy:')} {learningOwnerLabel(policy.ownership_policy || 'assign_named_rollout_support_operations_and_value_owners_before_scaled_enterprise_expansion', ui, locale)}</p>
      <p className="card__subtext">{ui('Covered domains:')} {formatLocalizedNumber(model?.covered_domain_count ?? 0, locale)} · {ui('Unresolved review pressure:')} {formatLocalizedNumber(model?.unresolved_review_pressure_count ?? 0, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(model?.operating_model_note, 'Manual enterprise operating-model handoff remains advisory only.', ui, locale)}</p>
      {blockers.length ? (
        <ul>{blockers.map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}</ul>
      ) : <p className="card__subtext">{ui('No enterprise operating-model blockers are currently reported.')}</p>}
      {options.length ? (
        <p className="card__subtext">{ui('Manual operating-model options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatOperatingModelValue(check.current_value)}</td>
                  <td>{formatOperatingModelValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.operating_model_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_operating_model_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise operating-model checks are available yet.')}</p>}
    </section>
  );
}


function ClosedLoopEnterpriseExpansionGovernanceCadence({ cadence }: { cadence: ContinuousLearningSummary['closed_loop_enterprise_expansion_governance_cadence'] }) {
  const { locale, ui } = useAppTranslation();
  const checks = cadence?.cadence_checks || [];
  const blockers = cadence?.cadence_blockers || [];
  const options = cadence?.cadence_decision_options || [];
  const policy = cadence?.cadence_policy || {};
  const formatCadenceValue = (value: unknown) => typeof value === 'number'
    ? formatLocalizedNumber(value, locale)
    : formatLabel(value);

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <h2>{ui('Closed-loop enterprise expansion governance cadence')}</h2>
          <p className="card__subtext">{ui('Manual recurring governance cadence for enterprise expansion. It combines operating-model readiness, rollout governance, audit traceability, compliance attestation, and unresolved review pressure. It does not enable tenants, trigger billing, publish value claims, train models, execute recommendations, or mutate operational state.')}</p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <LocalizedLearningStatCard label="Cadence decision" value={cadence?.cadence_decision || 'enterprise_expansion_governance_cadence_blocked'} />
        <LocalizedLearningStatCard label="Cadence score" value={cadence?.cadence_score ?? 0} />
        <LocalizedLearningStatCard label="Ready checks" value={cadence?.ready_check_count ?? 0} />
        <LocalizedLearningStatCard label="Blocked checks" value={cadence?.blocked_check_count ?? 0} />
      </div>
      <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Cadence owner:')} {cadence?.recommended_cadence_owner || 'enterprise_governance_owner'}</p>
      <p className="card__subtext">{ui('Next focus:')} {learningOwnedSystemText(cadence?.next_cadence_focus, 'Continue with the next manual governance step.', ui, locale)}</p>
      <p className="card__subtext">{ui('Recommended cadence mode:')} {learningOwnedSystemText(policy.recommended_cadence_mode, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Minimum review cadence:')} {learningOwnedSystemText(policy.minimum_review_cadence, 'Manual governance decision required', ui, locale)}</p>
      <p className="card__subtext">{ui('Unresolved review pressure:')} {formatLocalizedNumber(cadence?.unresolved_review_pressure_count ?? 0, locale)}</p>
      <p className="card__subtext">{learningOwnedSystemText(cadence?.cadence_note, 'Manual enterprise expansion governance cadence remains advisory only.', ui, locale)}</p>
      {blockers.length ? (
        <ul>{blockers.map((blocker) => <li key={blocker}>{learningOwnedSystemText(blocker, 'Review the blocking condition before continuing.', ui, locale)}</li>)}</ul>
      ) : <p className="card__subtext">{ui('No enterprise expansion governance cadence blockers are currently reported.')}</p>}
      {options.length ? (
        <p className="card__subtext">{ui('Manual cadence options:')} {options.map(formatLabel).join(' · ')}</p>
      ) : null}
      {checks.length ? (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Check')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Evidence')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {checks.map((check) => (
                <tr key={check.check_key}>
                  <td>{learningCheckLabel(check.check_label, ui, locale)}</td>
                  <td>{ui(formatLabel(check.check_status))}</td>
                  <td>{formatCadenceValue(check.current_value)}</td>
                  <td>{formatCadenceValue(check.required_value)}</td>
                  <td>{learningOwnedSystemText(check.cadence_evidence, 'Evidence recorded', ui, locale)}</td>
                  <td>{learningOwnedSystemText(check.manual_cadence_task, 'Manual follow-up required', ui, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="card__subtext">{ui('No enterprise expansion governance cadence checks are available yet.')}</p>}
    </section>
  );
}


function RecommendationOutcomeFoundation({ foundation }: { foundation?: ContinuousLearningSummary['recommendation_outcome_foundation'] }) {
  const { locale, ui } = useAppTranslation();
  if (!foundation) return null;
  const formatFoundationNumber = (value: number | null | undefined) => formatLocalizedNumber(value ?? null, locale, { maximumFractionDigits: 4 });
  const formatFoundationPercent = (value: number | null | undefined) => `${formatFoundationNumber(value)}%`;
  const formatFoundationValue = (value: unknown): string => typeof value === 'number' ? formatLocalizedNumber(value, locale, { maximumFractionDigits: 4 }) : formatLabel(value);
  const formatFoundationMoney = (rows?: Array<{ currency_code: string; amount: number }>, amount?: number | null, currency?: string | null): string => {
    if (rows && rows.length > 0) return rows.map((row) => formatLocalizedCurrency(row.amount, row.currency_code, locale, { maximumFractionDigits: 2 })).join(' · ');
    if (amount !== null && amount !== undefined && currency) return formatLocalizedCurrency(amount, currency, locale, { maximumFractionDigits: 2 });
    return '—';
  };
  const formatFoundationDateTime = (value: unknown): string => {
    if (!value) return '—';
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? formatLabel(value) : formatLocalizedDateTime(date, locale);
  };

  return (
    <section className="card">
      <div className="card__header">
        <div>
          <p className="eyebrow">{ui('Phase A · Step A18')}</p>
          <h2>{ui('Recommendation Outcome Foundation')}</h2>
          <p className="card__subtext">{foundation.completion_definition || ui('Trace recommendations to measured business outcomes.')}</p>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <LocalizedLearningStatCard label="Posture" value={foundation.posture || 'unknown'} />
        <LocalizedLearningStatCard label="Recommendation outcomes" value={foundation.recommendation_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Linked outcomes" value={foundation.linked_recommendation_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Measured outcomes" value={foundation.measured_recommendation_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Full lifecycle traces" value={foundation.full_lifecycle_trace_count ?? 0} />
        <LocalizedLearningStatCard label="Execution linked" value={foundation.execution_linked_recommendation_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Business value measured" value={foundation.business_value_measured_count ?? 0} />
        <LocalizedLearningStatCard label="Impact measured" value={foundation.impact_measured_count ?? 0} />
        <LocalizedLearningStatCard label="Classified outcomes" value={foundation.recommendation_outcome_classified_count ?? 0} />
        <LocalizedLearningStatCard label="Review required" value={foundation.recommendation_outcome_review_required_count ?? 0} />
        <LocalizedLearningStatCard label="Financial impact measured" value={foundation.financial_impact_measured_count ?? 0} />
        <LocalizedLearningStatCard label="Business impact evidence" value={foundation.business_impact_evidence_count ?? 0} />
        <LocalizedLearningStatCard label="Target evidence" value={foundation.target_evidence_count ?? 0} />
        <LocalizedLearningStatCard label="Target met" value={foundation.target_met_count ?? 0} />
        <LocalizedLearningStatCard label="Target missed" value={foundation.target_missed_count ?? 0} />
        <LocalizedLearningStatCard label="Measurement quality evidence" value={foundation.measurement_quality_evidence_count ?? 0} />
        <LocalizedLearningStatCard label="Low measurement quality" value={foundation.low_measurement_quality_count ?? 0} />
        <LocalizedLearningStatCard label="Attribution evidence" value={foundation.attribution_evidence_count ?? 0} />
        <LocalizedLearningStatCard label="Low attribution confidence" value={foundation.low_attribution_confidence_count ?? 0} />
        <LocalizedLearningStatCard label="Counterfactual references" value={foundation.counterfactual_reference_count ?? 0} />
        <LocalizedLearningStatCard label="Open reviews" value={foundation.recommendation_review_open_count ?? 0} />
        <LocalizedLearningStatCard label="Resolved reviews" value={foundation.recommendation_review_resolved_count ?? 0} />
        <LocalizedLearningStatCard label="Review evidence" value={foundation.recommendation_review_evidence_count ?? 0} />
        <LocalizedLearningStatCard label="Evaluation scheduled" value={foundation.recommendation_evaluation_scheduled_count ?? 0} />
        <LocalizedLearningStatCard label="Evaluation overdue" value={foundation.recommendation_evaluation_overdue_count ?? 0} />
        <LocalizedLearningStatCard label="Evaluation completed" value={foundation.recommendation_evaluation_completed_count ?? 0} />
        <LocalizedLearningStatCard label="Audit packets" value={foundation.recommendation_outcome_audit_packet_count ?? 0} />
        <LocalizedLearningStatCard label="Fingerprinted outcomes" value={foundation.recommendation_outcome_fingerprinted_count ?? 0} />
        <LocalizedLearningStatCard label="Duplicate fingerprints" value={foundation.recommendation_outcome_duplicate_fingerprint_count ?? 0} />
        <LocalizedLearningStatCard label="Commercial gate" value={foundation.recommendation_outcome_commercial_readiness_gate_status || 'phase_a_closure_blocked'} />
        <LocalizedLearningStatCard label="Commercially ready" value={foundation.commercially_ready_recommendation_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Acceptance integrity ready" value={foundation.recommendation_outcome_acceptance_integrity_ready_count ?? 0} />
        <LocalizedLearningStatCard label="Acceptance integrity blocked" value={foundation.recommendation_outcome_acceptance_integrity_blocked_count ?? 0} />
        <LocalizedLearningStatCard label="Corrective actions required" value={foundation.recommendation_outcome_corrective_action_required_count ?? 0} />
        <LocalizedLearningStatCard label="Corrective actions resolved" value={foundation.recommendation_outcome_corrective_action_resolved_count ?? 0} />
        <LocalizedLearningStatCard label="Corrective actions open" value={foundation.recommendation_outcome_corrective_action_open_count ?? 0} />
        <LocalizedLearningStatCard label="Corrective actions overdue" value={foundation.recommendation_outcome_corrective_action_overdue_count ?? 0} />
        <LocalizedLearningStatCard label="Corrective evidence" value={foundation.recommendation_outcome_corrective_action_evidence_count ?? 0} />
        <LocalizedLearningStatCard label="Recommendation portfolios" value={foundation.recommendation_outcome_portfolio_count ?? 0} />
        <LocalizedLearningStatCard label="Supported portfolios" value={foundation.recommendation_outcome_commercially_supported_portfolio_count ?? 0} />
        <LocalizedLearningStatCard label="Portfolios needing review" value={foundation.recommendation_outcome_portfolio_review_required_count ?? 0} />
        <LocalizedLearningStatCard label="Learning actions assigned" value={foundation.recommendation_outcome_learning_action_assigned_count ?? 0} />
        <LocalizedLearningStatCard label="Learning actions complete" value={foundation.recommendation_outcome_learning_action_completed_count ?? 0} />
        <LocalizedLearningStatCard label="Learning actions overdue" value={foundation.recommendation_outcome_learning_action_overdue_count ?? 0} />
        <LocalizedLearningStatCard label="Learning actions blocked" value={foundation.recommendation_outcome_learning_action_blocked_count ?? 0} />
        <LocalizedLearningStatCard label="Learning action escalations" value={foundation.recommendation_outcome_learning_action_escalation_required_count ?? 0} />
        <LocalizedLearningStatCard label="Commercially blocked" value={foundation.commercially_blocked_recommendation_outcome_count ?? 0} />
        <LocalizedLearningStatCard label="Readiness blockers" value={foundation.recommendation_outcome_commercial_readiness_blocker_count ?? 0} />
        <LocalizedLearningStatCard label="Stockouts prevented" value={foundation.stockout_prevented_count ?? 0} />
        <LocalizedLearningStatCard label="Overstock prevented" value={foundation.overstock_prevented_count ?? 0} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <p className="card__subtext">{ui('Link coverage:')} {formatFoundationPercent(foundation.outcome_link_coverage_percent)}</p>
        <p className="card__subtext">{ui('Measurement coverage:')} {formatFoundationPercent(foundation.outcome_measurement_coverage_percent)}</p>
        <p className="card__subtext">{ui('Full lifecycle coverage:')} {formatFoundationPercent(foundation.full_lifecycle_trace_coverage_percent)}</p>
        <p className="card__subtext">{ui('Impact coverage:')} {formatFoundationPercent(foundation.impact_measurement_coverage_percent)}</p>
        <p className="card__subtext">{ui('Classification coverage:')} {formatFoundationPercent(foundation.outcome_classification_coverage_percent)}</p>
        <p className="card__subtext">{ui('Business impact coverage:')} {formatFoundationPercent(foundation.business_impact_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Financial impact coverage:')} {formatFoundationPercent(foundation.financial_impact_coverage_percent)}</p>
        <p className="card__subtext">{ui('Target evidence coverage:')} {formatFoundationPercent(foundation.target_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Target attainment rate:')} {formatFoundationPercent(foundation.target_attainment_rate_percent)}</p>
        <p className="card__subtext">{ui('Baseline/target outcomes:')} {formatFoundationNumber(foundation.baseline_target_outcome_count)}</p>
        <p className="card__subtext">{ui('Actual measured targets:')} {formatFoundationNumber(foundation.actual_target_outcome_count)}</p>
        <p className="card__subtext">{ui('Measurement quality coverage:')} {formatFoundationPercent(foundation.measurement_quality_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Measurement method coverage:')} {formatFoundationPercent(foundation.measurement_method_coverage_percent)}</p>
        <p className="card__subtext">{ui('Measurement source coverage:')} {formatFoundationPercent(foundation.measurement_source_coverage_percent)}</p>
        <p className="card__subtext">{ui('Measurement owner coverage:')} {formatFoundationPercent(foundation.measurement_owner_coverage_percent)}</p>
        <p className="card__subtext">{ui('Avg measurement data quality:')} {formatFoundationNumber(foundation.average_measurement_data_quality_score)}</p>
        <p className="card__subtext">{ui('Attribution evidence coverage:')} {formatFoundationPercent(foundation.attribution_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Attribution method coverage:')} {formatFoundationPercent(foundation.attribution_method_coverage_percent)}</p>
        <p className="card__subtext">{ui('Counterfactual coverage:')} {formatFoundationPercent(foundation.counterfactual_reference_coverage_percent)}</p>
        <p className="card__subtext">{ui('Review resolution coverage:')} {formatFoundationPercent(foundation.recommendation_review_resolution_coverage_percent)}</p>
        <p className="card__subtext">{ui('Review evidence coverage:')} {formatFoundationPercent(foundation.recommendation_review_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Evaluation schedule coverage:')} {formatFoundationPercent(foundation.recommendation_evaluation_schedule_coverage_percent)}</p>
        <p className="card__subtext">{ui('Evaluation completion coverage:')} {formatFoundationPercent(foundation.recommendation_evaluation_completion_coverage_percent)}</p>
        <p className="card__subtext">{ui('Evaluation evidence coverage:')} {formatFoundationPercent(foundation.recommendation_evaluation_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Audit packet coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_audit_packet_coverage_percent)}</p>
        <p className="card__subtext">{ui('Fingerprint coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_fingerprint_coverage_percent)}</p>
        <p className="card__subtext">{ui('Commercial readiness score:')} {formatFoundationPercent(foundation.recommendation_outcome_commercial_readiness_score_percent)}</p>
        <p className="card__subtext">{ui('Commercial readiness coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_commercial_readiness_coverage_percent)}</p>
        <p className="card__subtext">{ui('Acceptance coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_acceptance_coverage_percent)}</p>
        <p className="card__subtext">{ui('Acceptance evidence coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_acceptance_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Acceptance integrity coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_acceptance_integrity_coverage_percent)}</p>
        <p className="card__subtext">{ui('Acceptance integrity evidence coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_acceptance_integrity_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Corrective action resolution coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_corrective_action_resolution_coverage_percent)}</p>
        <p className="card__subtext">{ui('Corrective action evidence coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_corrective_action_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Corrective action owners:')} {formatFoundationNumber(foundation.recommendation_outcome_corrective_action_owner_count)}</p>
        <p className="card__subtext">{ui('Corrective action blockers:')} {formatFoundationNumber(foundation.recommendation_outcome_corrective_action_blocked_count)}</p>
        <p className="card__subtext">{ui('Portfolio support coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_portfolio_commercial_support_coverage_percent)}</p>
        <p className="card__subtext">{ui('Portfolio posture:')} {ui(formatLabel(foundation.recommendation_outcome_portfolio_evidence?.portfolio_posture))}</p>
        <p className="card__subtext">{ui('Learning action completion:')} {formatFoundationPercent(foundation.recommendation_outcome_learning_action_completion_percent)}</p>
        <p className="card__subtext">{ui('Learning action evidence coverage:')} {formatFoundationPercent(foundation.recommendation_outcome_learning_action_evidence_coverage_percent)}</p>
        <p className="card__subtext">{ui('Learning action escalation clear:')} {formatFoundationPercent(foundation.recommendation_outcome_learning_action_escalation_clear_percent)}</p>
        <p className="card__subtext">{ui('Learning action escalation posture:')} {ui(formatLabel(foundation.recommendation_outcome_learning_action_escalation_evidence?.escalation_posture))}</p>
        <p className="card__subtext">{ui('Learning action owners:')} {formatFoundationNumber(foundation.recommendation_outcome_learning_action_owner_count)}</p>
        <p className="card__subtext">{ui('Accepted outcomes:')} {formatFoundationNumber(foundation.recommendation_outcome_acceptance_accepted_count)}</p>
        <p className="card__subtext">{ui('Pending acceptance:')} {formatFoundationNumber(foundation.recommendation_outcome_acceptance_pending_count)}</p>
        <p className="card__subtext">{ui('Rejected acceptance:')} {formatFoundationNumber(foundation.recommendation_outcome_acceptance_rejected_count)}</p>
        <p className="card__subtext">{ui('Deferred acceptance:')} {formatFoundationNumber(foundation.recommendation_outcome_acceptance_deferred_count)}</p>
        <p className="card__subtext">{ui('Acceptance owners:')} {formatFoundationNumber(foundation.recommendation_outcome_acceptance_owner_count)}</p>
        <p className="card__subtext">{ui('Acceptance timestamps:')} {formatFoundationNumber(foundation.recommendation_outcome_acceptance_timestamp_count)}</p>
        <p className="card__subtext">{ui('Rejected reviews:')} {formatFoundationNumber(foundation.recommendation_review_rejected_count)}</p>
        <p className="card__subtext">{ui('Deferred reviews:')} {formatFoundationNumber(foundation.recommendation_review_deferred_count)}</p>
        <p className="card__subtext">{ui('Reviewed outcomes:')} {formatFoundationNumber(foundation.recommendation_reviewed_count)}</p>
        <p className="card__subtext">{ui('Avg attribution confidence:')} {formatFoundationNumber(foundation.average_attribution_confidence_score)}</p>
        <p className="card__subtext">{ui('Success rate:')} {formatFoundationPercent(foundation.recommendation_outcome_success_rate_percent)}</p>
        <p className="card__subtext">{ui('Failure rate:')} {formatFoundationPercent(foundation.recommendation_outcome_failure_rate_percent)}</p>
        <p className="card__subtext">{ui('Successful:')} {formatFoundationNumber(foundation.successful_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Partially successful:')} {formatFoundationNumber(foundation.partially_successful_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Neutral:')} {formatFoundationNumber(foundation.neutral_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Failed:')} {formatFoundationNumber(foundation.failed_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Inconclusive:')} {formatFoundationNumber(foundation.inconclusive_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Unclassified:')} {formatFoundationNumber(foundation.unclassified_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Positive financial impact:')} {formatFoundationNumber(foundation.positive_financial_impact_count)}</p>
        <p className="card__subtext">{ui('Negative financial impact:')} {formatFoundationNumber(foundation.negative_financial_impact_count)}</p>
        <p className="card__subtext">{ui('Waste reduction outcomes:')} {formatFoundationNumber(foundation.waste_reduction_outcome_count)}</p>
        <p className="card__subtext">{ui('Service level improved:')} {formatFoundationNumber(foundation.service_level_improved_outcome_count)}</p>
        <p className="card__subtext">{ui('Total financial impact:')} {formatFoundationMoney(foundation.total_financial_impact_by_currency, foundation.total_financial_impact_amount, foundation.financial_impact_currency)}</p>
        <p className="card__subtext">{ui('Total waste reduced:')} {formatFoundationNumber(foundation.total_waste_reduced_quantity)}</p>
        <p className="card__subtext">{ui('Avg service delta %:')} {formatFoundationNumber(foundation.average_service_level_delta_percent)}</p>
        <p className="card__subtext">{ui('Generated:')} {formatFoundationNumber(foundation.lifecycle_generated_count)}</p>
        <p className="card__subtext">{ui('Approved:')} {formatFoundationNumber(foundation.lifecycle_approved_count)}</p>
        <p className="card__subtext">{ui('Executed:')} {formatFoundationNumber(foundation.lifecycle_executed_count)}</p>
        <p className="card__subtext">{ui('Measured:')} {formatFoundationNumber(foundation.lifecycle_measured_count)}</p>
        <p className="card__subtext">{ui('Scored:')} {formatFoundationNumber(foundation.lifecycle_scored_count)}</p>
        <p className="card__subtext">{ui('Validated outcomes:')} {formatFoundationNumber(foundation.validated_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Negative outcomes:')} {formatFoundationNumber(foundation.negative_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Needs review:')} {formatFoundationNumber(foundation.needs_review_recommendation_outcome_count)}</p>
        <p className="card__subtext">{ui('Avg outcome score:')} {formatFoundationNumber(foundation.average_outcome_score)}</p>
        <p className="card__subtext">{ui('Avg business value score:')} {formatFoundationNumber(foundation.average_business_value_score)}</p>
        <p className="card__subtext">{ui('Avg stock impact:')} {formatFoundationNumber(foundation.average_stock_impact_score)}</p>
        <p className="card__subtext">{ui('Avg financial impact:')} {formatFoundationNumber(foundation.average_financial_impact_score)}</p>
        <p className="card__subtext">{ui('Avg waste impact:')} {formatFoundationNumber(foundation.average_waste_impact_score)}</p>
        <p className="card__subtext">{ui('Avg service impact:')} {formatFoundationNumber(foundation.average_service_level_impact_score)}</p>
      </div>

      {(foundation.recommendation_outcome_portfolio_evidence?.portfolio_evidence_items || []).length > 0 ? (
        <div style={{ marginTop: 12 }}>
          <h3>{ui('Recommendation portfolio commercial value evidence')}</h3>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Portfolio')}</th>
                <th>{ui('Domain')}</th>
                <th>{ui('Outcomes')}</th>
                <th>{ui('Success %')}</th>
                <th>{ui('Accepted %')}</th>
                <th>{ui('Financial impact')}</th>
                <th>{ui('Corrective closure %')}</th>
                <th>{ui('Posture')}</th>
              </tr>
            </thead>
            <tbody>
              {(foundation.recommendation_outcome_portfolio_evidence?.portfolio_evidence_items || []).map((item, index) => (
                <tr key={item.recommendation_portfolio_key || item.learning_domain || 'portfolio'}>
                  <td>{item.recommendation_label || `${ui('Recommendation')} ${formatLocalizedNumber(index + 1, locale)}`}</td>
                  <td>{learningDomainLabel(item.learning_domain, ui)}</td>
                  <td>{formatFoundationNumber(item.outcome_count)}</td>
                  <td>{formatFoundationPercent(item.success_rate_percent)}</td>
                  <td>{formatFoundationPercent(item.acceptance_rate_percent)}</td>
                  <td>{formatFoundationMoney(item.financial_impact_by_currency, item.total_financial_impact_amount, item.financial_impact_currency)}</td>
                  <td>{formatFoundationPercent(item.corrective_action_closure_rate_percent)}</td>
                  <td>{ui(formatLabel(item.portfolio_posture))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="card__subtext" style={{ marginTop: 12 }}>{ui('No recommendation portfolio evidence has been recorded yet.')}</p>
      )}

      {(foundation.recommendation_outcome_learning_action_escalation_evidence?.escalation_items || []).length > 0 ? (
        <div style={{ marginTop: 12 }}>
          <h3>{ui('Learning action escalation evidence')}</h3>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Outcome')}</th>
                <th>{ui('Recommendation')}</th>
                <th>{ui('Signal')}</th>
                <th>{ui('Status')}</th>
                <th>{ui('Owner')}</th>
                <th>{ui('Due')}</th>
                <th>{ui('Reason')}</th>
              </tr>
            </thead>
            <tbody>
              {(foundation.recommendation_outcome_learning_action_escalation_evidence?.escalation_items || []).map((item, index) => (
                <tr key={item.outcome_key || index}>
                  <td>{item.outcome_label || `${ui('Recorded item')} ${formatLocalizedNumber(index + 1, locale)}`}</td>
                  <td>{item.recommendation_label || ui('Recommendation')}</td>
                  <td>{formatLabel(item.learning_signal)}</td>
                  <td>{ui(formatLabel(item.learning_action_status))}</td>
                  <td>{learningOwnerLabel(item.learning_action_owner, ui, locale)}</td>
                  <td>{formatFoundationDateTime(item.learning_action_due_at)}</td>
                  <td>{formatLabel(item.escalation_reason)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="card__subtext" style={{ marginTop: 12 }}>{ui('No blocked or overdue learning actions require escalation.')}</p>
      )}

      {foundation.recommendation_outcome_phase_a_closure_evidence ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h4>{ui('Phase A closure evidence')}</h4>
          <p className="card__subtext">{ui('Closure status:')} {ui(formatLabel(foundation.recommendation_outcome_phase_a_closure_evidence.closure_status))}</p>
          <p className="card__subtext">{ui('Capability status:')} {ui(formatLabel(foundation.recommendation_outcome_phase_a_closure_evidence.implemented_capability_status))}</p>
          <p className="card__subtext">{ui('Runtime data status:')} {ui(formatLabel(foundation.recommendation_outcome_phase_a_closure_evidence.runtime_data_status))}</p>
          <p className="card__subtext">{ui('Readiness:')} {formatFoundationPercent(foundation.recommendation_outcome_phase_a_closure_evidence.readiness_score_percent)}</p>
          <p className="card__subtext">{ui('Next phase:')} {formatLabel(foundation.recommendation_outcome_phase_a_closure_evidence.next_phase)}</p>
          <p className="card__subtext">{ui('Implemented capabilities:')} {(foundation.recommendation_outcome_phase_a_closure_evidence.implemented_capabilities || []).map(formatLabel).join(', ')}</p>
        </div>
      ) : null}

      {(foundation.recommendation_outcome_commercial_readiness_blockers || []).length > 0 ? (
        <div style={{ marginTop: 12 }}>
          <h3>{ui('Phase A commercial-readiness blockers')}</h3>
          <table className="table">
            <thead>
              <tr>
                <th>{ui('Blocker')}</th>
                <th>{ui('Current')}</th>
                <th>{ui('Required')}</th>
                <th>{ui('Manual task')}</th>
              </tr>
            </thead>
            <tbody>
              {(foundation.recommendation_outcome_commercial_readiness_blockers || []).map((blocker) => (
                <tr key={blocker.blocker_key || blocker.blocker_label}>
                  <td>{formatLabel(blocker.blocker_label || blocker.blocker_key || 'blocker')}</td>
                  <td>{formatFoundationValue(blocker.current_value)}</td>
                  <td>{formatFoundationValue(blocker.required_value)}</td>
                  <td>{blocker.manual_resolution_task || ui('Resolve evidence gap before Phase A closure.')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="card__subtext" style={{ marginTop: 12 }}>{ui('Phase A commercial-readiness gate has no blockers for the currently loaded outcome evidence.')}</p>
      )}
      <p className="card__subtext" style={{ marginTop: 12 }}>
        {ui('Safety: evidence-only learning, tamper-evident outcome fingerprinting, no autonomous model update, no autonomous recommendation execution, no operational mutation.')}
      </p>
    </section>
  );
}

function LearningTrendView({ trends }: { trends: ContinuousLearningSummary['learning_trends'] }) {
  const { locale, ui } = useAppTranslation();
  const periods = trends?.periods || [];
  if (!periods.length) return null;
  return (
    <section className="card learning-feedback-section learning-feedback-trend">
      <div className="card__header"><div>
        <h2><span className="learning-feedback-heading-icon"><TenantNavIcon path="/insights" size={18} /></span>{ui('Learning trend')}</h2>
        <p className="card__subtext">{ui('A simple six-month view of whether decision evidence is improving or getting worse. It is read-only and never trains a model or changes business records.')}</p>
      </div></div>
      <div className="table-wrap learning-feedback-trend__wrap">
        <table className="learning-feedback-trend__table">
          <thead><tr><th>{ui('Month')}</th><th>{ui('Positive outcomes')}</th><th>{ui('Forecast error')}</th><th>{ui('Effective policies')}</th><th>{ui('Positive optimization')}</th><th>{ui('Open reviews')}</th></tr></thead>
          <tbody>{periods.map((period, index) => {
            const ratio = (positive?: number, total?: number) => Number(total || 0) > 0 ? `${formatLocalizedNumber((Number(positive || 0) / Number(total || 1)) * 100, locale, { maximumFractionDigits: 1 })}%` : '—';
            const formatMetric = (value: string, tone: 'positive' | 'neutral' = 'neutral') => <span className={`learning-feedback-trend__value learning-feedback-trend__value--${value === '—' ? 'empty' : tone}`}>{value}</span>;
            const openReviews = Number(period.open_review_count ?? 0);
            return <tr key={period.period_start || index}>
              <td><strong className="learning-feedback-trend__month">{period.period_start ? new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric' }).format(new Date(period.period_start)) : '—'}</strong></td>
              <td>{formatMetric(ratio(period.outcome_positive, period.outcome_total), 'positive')}</td>
              <td>{formatMetric(period.forecast_average_percentage_error === null || period.forecast_average_percentage_error === undefined ? '—' : `${formatLocalizedNumber(period.forecast_average_percentage_error, locale, { maximumFractionDigits: 2 })}%`)}</td>
              <td>{formatMetric(ratio(period.policy_positive, period.policy_total), 'positive')}</td>
              <td>{formatMetric(ratio(period.optimization_positive, period.optimization_total), 'positive')}</td>
              <td>{formatMetric(formatLocalizedNumber(openReviews, locale), openReviews === 0 ? 'positive' : 'neutral')}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
  );
}

function EvidenceDetailCard({ detail, canCreateFollowUp, canViewDiagnostics, creatingFollowUp, onClose, onCreateFollowUp }: {
  detail: Record<string, unknown>;
  canCreateFollowUp: boolean;
  canViewDiagnostics: boolean;
  creatingFollowUp: boolean;
  onClose: () => void;
  onCreateFollowUp: () => void;
}) {
  const { locale, ui } = useAppTranslation();
  const valueText = (value: unknown) => {
    if (value === undefined || value === null || value === '') return '—';
    if (typeof value === 'object') return businessEvidenceText(value, locale, ui) || '—';
    return String(value);
  };
  const renderBusinessEvidence = (value: unknown) => {
    const rows = businessEvidenceEntries(value, locale, ui);
    if (!rows.length) return <p>—</p>;
    return <div className="learning-feedback-business-evidence">{rows.map((row, index) => (
      <div key={`${row.label || 'evidence'}-${index}`}>
        {row.label ? <strong>{row.label}</strong> : null}
        <p>{row.value}</p>
      </div>
    ))}</div>;
  };
  const observedAt = detail.observed_at ? formatLocalizedDateTime(String(detail.observed_at), locale) : '—';
  const status = detail.outcome_status ?? detail.calibration_status ?? detail.effectiveness_status ?? detail.result_status;
  const expected = detail.expected_result ?? detail.predicted_value ?? detail.baseline_reference ?? detail.expected_tradeoff;
  const observed = detail.observed_result ?? detail.observed_value ?? detail.measured_result ?? detail.observed_tradeoff;
  const detailMode = feedbackModeFromEvidenceType(detail.evidence_type);
  const metric = detailMode === 'forecast-accuracy'
    ? detail.percentage_error
    : detail.outcome_score ?? detail.effectiveness_score ?? detail.realized_value_score;
  const sourceDisplayLabel = learningEvidenceDisplayLabel(detailMode, detail, null, locale, ui);
  return (
    <section className="card learning-feedback-section learning-feedback-detail">
      <div className="card__header"><div>
        <h2>{ui('Feedback evidence details')}</h2>
        <p className="card__subtext">{ui('Full read-only evidence and independent-review information for this record.')}</p>
      </div><button className="button button--secondary" type="button" onClick={onClose}>{ui('Close')}</button></div>
      <div className="learning-feedback-detail__grid">
        <div><strong>{ui('Source')}</strong><div>{sourceDisplayLabel}</div></div>
        <div><strong>{ui('Evidence type')}</strong><div>{ui(formatLabel(detail.evidence_type))}</div></div>
        <div><strong>{ui('Status')}</strong><div>{ui(formatLabel(status))}</div></div>
        <div><strong>{ui('Observed')}</strong><div>{observedAt}</div></div>
        <div><strong>{learningMetricLabel(detailMode, ui)}</strong><div>{learningMetricValue(detailMode, metric, locale)}</div></div>
        <div><strong>{ui('Created by')}</strong><div>{valueText(detail.created_by_user_name)}</div></div>
        <div><strong>{ui('Last recorded by')}</strong><div>{valueText(detail.recorded_by_user_name)}</div></div>
        <div><strong>{ui('Independent review')}</strong><div>{ui(formatLabel(detail.learning_feedback_review_status || 'unreviewed'))}</div></div>
        <div><strong>{ui('Assigned reviewer')}</strong><div>{valueText(detail.learning_feedback_assigned_reviewer_user_name)}</div></div>
        <div><strong>{ui('Review due')}</strong><div>{detail.learning_feedback_review_due_at ? formatLocalizedDateTime(String(detail.learning_feedback_review_due_at), locale) : '—'}</div></div>
        <div><strong>{ui('Reviewed by')}</strong><div>{valueText(detail.learning_feedback_reviewer_user_name)}</div></div>
        <div><strong>{ui('Reviewed at')}</strong><div>{detail.learning_feedback_reviewed_at ? formatLocalizedDateTime(String(detail.learning_feedback_reviewed_at), locale) : '—'}</div></div>
      </div>
      <div className="learning-feedback-detail__evidence">
        <div><strong>{ui('Expected')}</strong>{renderBusinessEvidence(expected)}</div>
        <div><strong>{ui('Actual')}</strong>{renderBusinessEvidence(observed)}</div>
        {detail.learning_feedback_review_note ? <div><strong>{ui('Review note')}</strong><p>{String(detail.learning_feedback_review_note)}</p></div> : null}
        {detail.learning_feedback_escalation_reason ? <div><strong>{ui('Escalation reason')}</strong><p>{String(detail.learning_feedback_escalation_reason)}</p></div> : null}
      </div>
      {canViewDiagnostics ? (
        <details className="learning-feedback-advanced" style={{ marginTop: 12 }}>
          <summary>{ui('Technical structured evidence')}</summary>
          <div className="learning-feedback-advanced__body">
            <p className="card__subtext">{ui('Raw structured values are shown only for diagnostics and support investigation.')}</p>
            <pre>{JSON.stringify({ expected, observed }, null, 2)}</pre>
          </div>
        </details>
      ) : null}
      {canCreateFollowUp ? <div style={{ marginTop: 12 }}><button className="button" type="button" disabled={creatingFollowUp} onClick={onCreateFollowUp} data-tenant-form-action="create">{creatingFollowUp ? ui('Creating draft…') : ui('Create follow-up Execution Request draft')}</button><p className="card__subtext">{ui('Creates a draft follow-up only. It does not execute a recommendation or change inventory.')}</p></div> : null}
    </section>
  );
}

// FT128: Search/date/review filters can hide existing evidence. Keep that
// result distinct from a category where nothing has ever been recorded.
function feedbackEvidenceEmptyMessage(hasActiveFilters: boolean, ui: (key: string) => string): string {
  return hasActiveFilters
    ? ui('No matching records were returned.')
    : ui('No feedback evidence has been recorded in this category yet.');
}

function EvidenceTable({
  title,
  mode,
  rows,
  pageInfo,
  loading,
  unavailable,
  hasActiveFilters,
  canEdit,
  onView,
  onEdit,
  onPage
}: {
  title: string;
  mode: FeedbackMode;
  rows: Array<Record<string, unknown>>;
  pageInfo?: PageInfo;
  loading: boolean;
  unavailable: boolean;
  hasActiveFilters: boolean;
  canEdit: boolean;
  onView: (mode: FeedbackMode, row: Record<string, unknown>, origin: HTMLButtonElement) => void;
  onEdit: (mode: FeedbackMode, row: Record<string, unknown>, origin: HTMLButtonElement) => void;
  onPage: (direction: 'previous' | 'next') => void;
}) {
  const { locale, ui } = useAppTranslation();
  const iconPath = title === 'Forecast accuracy'
    ? '/probabilistic-forecasting'
    : title === 'Policy effectiveness'
      ? '/adaptive-policy-engine'
      : title === 'Optimization results'
        ? '/cross-domain-optimization'
        : '/decision-learning-feedback';
  const total = pageInfo?.total ?? rows.length;
  const offset = pageInfo?.offset ?? 0;
  const first = rows.length ? offset + 1 : 0;
  const last = offset + rows.length;

  return (
    <section className={'card learning-feedback-section learning-feedback-evidence-table'}>
      <div className="card__header">
        <div>
          <h2><span className={'learning-feedback-heading-icon'}><TenantNavIcon path={iconPath} size={18} /></span>{ui(title)}</h2>
          <p className="card__subtext">
            {loading ? ui('Loading feedback evidence…') : unavailable ? ui('Feedback evidence is unavailable.') : rows.length ? `${ui('Showing')} ${formatLocalizedNumber(first, locale)}–${formatLocalizedNumber(last, locale)} ${ui('of')} ${formatLocalizedNumber(total, locale)}.` : feedbackEvidenceEmptyMessage(hasActiveFilters, ui)}
          </p>
        </div>
      </div>
      {loading || unavailable || !rows.length ? null : (
        <>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead><tr><th>{ui('Record')}</th><th>{ui('Area')}</th><th>{ui('Status')}</th><th>{learningMetricLabel(mode, ui)}</th><th>{ui('Observed')}</th><th>{ui('Review')}</th><th>{ui('Action')}</th></tr></thead>
              <tbody>{rows.map((row, index) => {
                const businessKey = row.outcome_key ?? row.accuracy_key ?? row.effectiveness_key ?? row.result_key;
                const score = mode === 'forecast-accuracy'
                  ? row.percentage_error
                  : row.outcome_score ?? row.effectiveness_score ?? row.realized_value_score;
                return (
                  <tr key={String(row.id ?? businessKey ?? index)}>
                    <td>{learningEvidenceDisplayLabel(mode, row, index, locale, ui)}</td>
                    <td>{learningDomainLabel(row.learning_domain ?? row.forecast_domain ?? row.policy_domain ?? row.result_domain, ui)}</td>
                    <td>{ui(formatLabel(row.outcome_status ?? row.calibration_status ?? row.effectiveness_status ?? row.result_status))}</td>
                    <td>{learningMetricValue(mode, score, locale)}</td>
                    <td>{row.observed_at ? formatLocalizedDateTime(String(row.observed_at), locale) : '—'}</td>
                    <td>{ui(formatLabel(row.learning_feedback_review_status || 'unreviewed'))}</td>
                    <td><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}><button className="button button--secondary" type="button" onClick={(event) => onView(mode, row, event.currentTarget)}>{ui('View details')}</button>{canEdit ? <button className="button button--secondary" type="button" onClick={(event) => onEdit(mode, row, event.currentTarget)} data-tenant-record-action="edit">{ui('Edit')}</button> : null}</div></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          {(pageInfo?.has_previous || pageInfo?.has_next) ? <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
            <button className="button button--secondary" type="button" disabled={!pageInfo?.has_previous} onClick={() => onPage('previous')}>{ui('Newer')}</button>
            <button className="button button--secondary" type="button" disabled={!pageInfo?.has_next} onClick={() => onPage('next')}>{ui('Older')}</button>
          </div> : null}
        </>
      )}
    </section>
  );
}

function defaultSubtypeForMode(mode: FeedbackMode): string {
  return subtypeOptions[mode]?.[0] || '';
}

function evidenceTypeForMode(mode: FeedbackMode): string {
  if (mode === 'forecast-accuracy') return 'forecast_accuracy';
  if (mode === 'policy-effectiveness') return 'policy_effectiveness';
  if (mode === 'optimization-results') return 'optimization_result';
  return 'learning_outcome';
}

function recordKeyForMode(mode: FeedbackMode, row: Record<string, unknown>): string {
  if (mode === 'forecast-accuracy') return String(row.accuracy_key || '');
  if (mode === 'policy-effectiveness') return String(row.effectiveness_key || '');
  if (mode === 'optimization-results') return String(row.result_key || '');
  return String(row.outcome_key || '');
}

export default function DecisionLearningFeedbackPage() {
  const { locale, ui } = useAppTranslation();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const requestedModeParam = searchParams.get('mode')?.trim() || '';
  const requestedMode: FeedbackMode = (['learning-outcomes', 'forecast-accuracy', 'policy-effectiveness', 'optimization-results'] as FeedbackMode[]).includes(requestedModeParam as FeedbackMode)
    ? requestedModeParam as FeedbackMode
    : 'learning-outcomes';
  const requestedSourceId = searchParams.get('source_id')?.trim() || '';
  const requestedOptionId = searchParams.get('option_id')?.trim() || '';
  const canGovern = hasPermission(TENANT_PERMISSIONS.DECISION_INTELLIGENCE_GOVERN);
  const canOverrideIndependentReview = hasPermission(TENANT_PERMISSIONS.DECISION_INTELLIGENCE_REVIEW_OVERRIDE);
  const currentUserId = getCurrentTenantUserId();
  const canReadInsights = hasPermission(TENANT_PERMISSIONS.INSIGHTS_READ);
  const canViewDiagnostics = hasPermission(TENANT_PERMISSIONS.TENANT_DIAGNOSTICS_READ);
  const canCreateExecutionRequests = hasPermission(TENANT_PERMISSIONS.EXECUTION_REQUESTS_CREATE);
  // v3.49.211: Keep the technical/diagnostic implementation in source, but do not expose it in the normal tenant Learning Feedback UI.
  const showTenantFeedbackTechnicalFields = false;
  const showTenantLearningFeedbackReadinessChecks = false;
  // Previous tenant-facing heading retained as commented reference: {ui('Record feedback evidence')}
  // Previous tenant-facing observation label retained as commented reference: ui('Result observed on')
  const [view, setView] = useState<LearningFeedbackView>('feedback');
  const [mode, setMode] = useState<FeedbackMode>(requestedMode);
  const [form, setForm] = useState<FeedbackFormState>(() => ({ ...defaultForm, observedAt: nowLocalDateTimeValue(), financialImpactCurrency: getActiveTenantCurrency() }));
  const [businessEvidenceSnapshots, setBusinessEvidenceSnapshots] = useState<BusinessEvidenceSnapshots>({});
  const [sourceId, setSourceId] = useState(requestedSourceId);
  const [sourceSearch, setSourceSearch] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [pageOffsets, setPageOffsets] = useState<Record<EvidenceBucket, number>>({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 });
  const [reviewOffset, setReviewOffset] = useState(0);
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [evidenceReviewStatus, setEvidenceReviewStatus] = useState('');
  const [evidenceDateFrom, setEvidenceDateFrom] = useState('');
  const [evidenceDateTo, setEvidenceDateTo] = useState('');
  const [evidenceSort, setEvidenceSort] = useState('newest');
  // Sort order alone is not a filter. Only narrowing controls change empty states.
  const hasActiveEvidenceFilters = Boolean(evidenceSearch.trim() || evidenceReviewStatus || evidenceDateFrom || evidenceDateTo);
  const [selectedEvidenceDetail, setSelectedEvidenceDetail] = useState<Record<string, unknown> | null>(null);
  const [selectedEvidenceMode, setSelectedEvidenceMode] = useState<FeedbackMode | null>(null);
  const feedbackFormRef = useRef<HTMLElement | null>(null);
  const evidenceDetailRef = useRef<HTMLDivElement | null>(null);
  const evidenceOriginRef = useRef<HTMLButtonElement | null>(null);
  // A single sequence prevents slow detail/edit fetches from overwriting a later selection.
  const evidenceRequestSequenceRef = useRef(0);
  const [editFocusToken, setEditFocusToken] = useState(0);
  const handoffAppliedRef = useRef(false);
  const pageLimit = 25;
  const reviewLimit = 25;

  useEffect(() => {
    if (!selectedEvidenceDetail) return;
    const frame = window.requestAnimationFrame(() => {
      evidenceDetailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      evidenceDetailRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selectedEvidenceDetail]);

  useEffect(() => {
    if (!form.recordKey) return;
    const frame = window.requestAnimationFrame(() => {
      feedbackFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      feedbackFormRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [form.recordKey, editFocusToken]);

  const summaryQuery = useQuery({
    queryKey: ['decision-learning-summary', pageOffsets, reviewOffset, view, canViewDiagnostics, canReadInsights, evidenceSearch, evidenceReviewStatus, evidenceDateFrom, evidenceDateTo, evidenceSort],
    queryFn: () => {
      const params = new URLSearchParams({
        limit: String(pageLimit),
        outcome_offset: String(pageOffsets.outcomes),
        forecast_offset: String(pageOffsets.forecast_accuracy),
        policy_offset: String(pageOffsets.policy_effectiveness),
        optimization_offset: String(pageOffsets.optimization_results),
        review_offset: String(reviewOffset),
        review_limit: String(reviewLimit),
        include_diagnostics: String(canViewDiagnostics && view === 'readiness'),
        evidence_search: evidenceSearch,
        evidence_review_status: evidenceReviewStatus,
        evidence_date_from: evidenceDateFrom ? new Date(`${evidenceDateFrom}T00:00:00`).toISOString() : '',
        evidence_date_to: evidenceDateTo ? new Date(`${evidenceDateTo}T23:59:59`).toISOString() : '',
        evidence_sort: evidenceSort
      });
      return apiRequest<ContinuousLearningSummary>(`/decision-intelligence/continuous-learning-summary?${params.toString()}`);
    }
  });

  const sourceQuery = useQuery({
    queryKey: ['decision-learning-feedback-sources', mode, sourceSearch],
    enabled: canGovern && (mode !== 'forecast-accuracy' || canReadInsights),
    queryFn: () => {
      const params = new URLSearchParams({ feedback_type: mode, search: sourceSearch, limit: '25' });
      return apiRequest<FeedbackSourceResponse>(`/decision-intelligence/learning-feedback-sources?${params.toString()}`);
    }
  });

  const reviewerQuery = useQuery({
    queryKey: ['decision-learning-feedback-reviewers'],
    enabled: canGovern,
    queryFn: () => apiRequest<FeedbackReviewerResponse>('/decision-intelligence-feedback/reviewers')
  });

  const mutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => apiRequest<Record<string, unknown>>(`/decision-intelligence-feedback/${mode}`, {
      method: 'POST',
      body: JSON.stringify(payload),
      skipMutationFeedback: true
    }),
    onSuccess: async () => {
      setMessage(form.recordKey ? ui('Feedback evidence updated.') : ui('Feedback evidence recorded. The backend stores this as learning evidence only.'));
      setForm({ ...defaultForm, observedAt: nowLocalDateTimeValue(), subtype: defaultSubtypeForMode(mode), financialImpactCurrency: getActiveTenantCurrency(), status: statusOptions[mode][0] || 'observed' });
      setSourceId('');
      setBusinessEvidenceSnapshots({});
      await queryClient.invalidateQueries({ queryKey: ['decision-learning-summary'] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : ui('Unable to record feedback evidence.'))
  });

  const reviewMutation = useMutation({
    mutationFn: (payload: { evidence_type: string; evidence_key: string; target_status: string; independence_override?: boolean; override_reason?: string; review_note?: string; assigned_reviewer_user_id?: string | null; review_due_at?: string | null; escalation_reason?: string | null }) => apiRequest<Record<string, unknown>>('/decision-intelligence-feedback/review', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipMutationFeedback: true
    }),
    onSuccess: async () => {
      setMessage(ui('Feedback review updated. No operational data was changed.'));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['decision-learning-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['decision-learning-feedback', 'navigation-attention'] }),
      ]);
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : ui('Unable to update the feedback review.'))
  });

  const followUpMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) => apiRequest<Record<string, unknown>>('/execution-requests', {
      method: 'POST',
      body: JSON.stringify({
        request_type: 'system_recommendation',
        payload: { ...payload, source: 'decision_learning_feedback' },
        context_snapshot: { learning_feedback: payload }
      }),
      skipMutationFeedback: true
    }),
    onSuccess: () => setMessage(ui('Follow-up draft created in Execution Requests. Nothing was executed automatically.')),
    onError: (error) => setMessage(error instanceof Error ? error.message : ui('Unable to create the follow-up draft.'))
  });

  const governance = summaryQuery.data?.governance;
  const visibleFeedbackModes = useMemo(() => (Object.keys(modeLabels) as FeedbackMode[]).filter((item) => item !== 'forecast-accuracy' || canReadInsights), [canReadInsights]);
  const activeStatusOptions = useMemo(() => statusOptions[mode], [mode]);
  const activeSubtypeOptions = useMemo(() => subtypeOptions[mode] || [], [mode]);
  const feedbackValidationError = canGovern ? validateFeedbackForm(mode, form, sourceId, ui) : null;

  const updateForm = (field: keyof FeedbackFormState, value: string) => {
    setMessage(null);
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleModeChange = (nextMode: FeedbackMode) => {
    if (nextMode === 'forecast-accuracy' && !canReadInsights) return;
    evidenceRequestSequenceRef.current += 1;
    setMode(nextMode);
    setForm({ ...defaultForm, observedAt: nowLocalDateTimeValue(), subtype: defaultSubtypeForMode(nextMode), financialImpactCurrency: getActiveTenantCurrency(), status: statusOptions[nextMode][0] || 'observed' });
    setSourceId('');
    setSourceSearch('');
    setBusinessEvidenceSnapshots({});
    setMessage(null);
  };

  const refreshSummary = async () => {
    setMessage(null);
    const result = await summaryQuery.refetch();
    if (result.error) {
      setMessage(result.error instanceof Error ? result.error.message : ui('Unable to refresh the learning feedback summary.'));
      return;
    }
    setMessage(ui('Learning feedback summary refreshed.'));
  };

  const submitFeedback = () => {
    setMessage(null);
    if (!canGovern) {
      setMessage(ui('You have read-only access. Decision Intelligence governance permission is required to record feedback.'));
      return;
    }
    if (mode === 'forecast-accuracy' && !canReadInsights) {
      setMessage(ui('Insights access is required to view or record forecast feedback.'));
      return;
    }
    const validationError = validateFeedbackForm(mode, form, sourceId, ui);
    if (validationError) {
      setMessage(validationError);
      return;
    }
    mutation.mutate(buildPayload(mode, form, sourceId, businessEvidenceSnapshots));
  };

  const handleSourceChange = (nextSourceId: string) => {
    setMessage(null);
    setSourceId(nextSourceId);
    const source = (sourceQuery.data?.sources || []).find((item) => item.id === nextSourceId);
    if (source) {
      const prefill = source.prefill || {};
      const sourceReference = {
        source_id: source.id,
        source_key: source.source_key,
        title: source.title,
        ...(mode === 'forecast-accuracy' && prefill.target_reference && typeof prefill.target_reference === 'object' ? { target_reference: prefill.target_reference } : {})
      };
      setForm((current) => ({
        ...current,
        domain: source.domain || current.domain,
        reference: JSON.stringify(sourceReference),
        optimizationOptionId: mode === 'optimization-results' && (source.options || []).some((option) => option.id === current.optimizationOptionId)
          ? current.optimizationOptionId
          : '',
        recommendationKey: mode === 'learning-outcomes' ? source.source_key : current.recommendationKey,
        expected: mode === 'learning-outcomes'
          ? formBusinessEvidence(prefill.expected_result, locale, ui)
          : mode === 'forecast-accuracy'
            ? formText(prefill.predicted_value)
            : mode === 'policy-effectiveness'
              ? formBusinessEvidence(prefill.baseline_reference, locale, ui)
              : mode === 'optimization-results'
                ? formBusinessEvidence(prefill.objective_reference, locale, ui)
                : current.expected,
        metricUnit: mode === 'forecast-accuracy' ? formText(prefill.unit) : current.metricUnit,
        measurementWindowStart: mode === 'forecast-accuracy' ? toLocalDateTimeValue(prefill.forecast_period_start) : current.measurementWindowStart,
        measurementWindowEnd: mode === 'forecast-accuracy' ? toLocalDateTimeValue(prefill.forecast_period_end) : current.measurementWindowEnd
      }));
      if (mode !== 'forecast-accuracy') {
        const sourceExpected = mode === 'learning-outcomes'
          ? prefill.expected_result
          : mode === 'policy-effectiveness'
            ? prefill.baseline_reference
            : mode === 'optimization-results'
              ? prefill.objective_reference
              : undefined;
        const expectedSnapshot = businessEvidenceSnapshot(sourceExpected, locale, ui);
        setBusinessEvidenceSnapshots((current) => {
          const next = form.recordKey ? { ...current } : {};
          if (expectedSnapshot) next.expected = expectedSnapshot;
          else delete next.expected;
          return next;
        });
      } else {
        setBusinessEvidenceSnapshots((current) => form.recordKey ? current : {});
      }
    } else if (mode === 'optimization-results') {
      setForm((current) => ({ ...current, optimizationOptionId: '' }));
    }
  };

  const handleOptimizationOptionChange = (optionId: string) => {
    const source = (sourceQuery.data?.sources || []).find((item) => item.id === sourceId);
    const option = (source?.options || []).find((item) => item.id === optionId);
    const optionExpected = option ? (option.tradeoff_summary || option.projected_outcome || { option: option.title }) : undefined;
    setForm((current) => ({
      ...current,
      optimizationOptionId: optionId,
      expected: option ? formBusinessEvidence(optionExpected, locale, ui) : current.expected
    }));
    const expectedSnapshot = businessEvidenceSnapshot(optionExpected, locale, ui);
    setBusinessEvidenceSnapshots((current) => ({ ...current, expected: expectedSnapshot }));
  };

  useEffect(() => {
    if (handoffAppliedRef.current || requestedMode !== 'optimization-results' || mode !== 'optimization-results' || !requestedSourceId) return;
    const source = (sourceQuery.data?.sources || []).find((item) => item.id === requestedSourceId);
    if (!source) return;

    handleSourceChange(requestedSourceId);
    const requestedOption = requestedOptionId ? (source.options || []).find((item) => item.id === requestedOptionId) : null;
    if (requestedOption) {
      const optionExpected = requestedOption.tradeoff_summary || requestedOption.projected_outcome || { option: requestedOption.title };
      setForm((current) => ({
        ...current,
        optimizationOptionId: requestedOptionId,
        expected: formBusinessEvidence(optionExpected, locale, ui)
      }));
      const expectedSnapshot = businessEvidenceSnapshot(optionExpected, locale, ui);
      setBusinessEvidenceSnapshots((current) => ({ ...current, expected: expectedSnapshot }));
    }
    handoffAppliedRef.current = true;
  }, [mode, requestedMode, requestedSourceId, requestedOptionId, sourceQuery.data]);

  const restoreEvidenceRowFocus = (origin: HTMLButtonElement | null) => {
    if (!origin?.isConnected) return;
    window.requestAnimationFrame(() => {
      if (!origin.isConnected) return;
      origin.scrollIntoView({ behavior: 'smooth', block: 'center' });
      origin.focus({ preventScroll: true });
    });
  };

  const closeEvidenceDetail = () => {
    // Closing a detail opened far above a table should return the operator to that row.
    evidenceRequestSequenceRef.current += 1;
    setSelectedEvidenceDetail(null);
    setSelectedEvidenceMode(null);
    restoreEvidenceRowFocus(evidenceOriginRef.current);
    evidenceOriginRef.current = null;
  };

  const cancelEvidenceEditing = () => {
    if (mutation.isPending) return;
    evidenceRequestSequenceRef.current += 1;
    const origin = evidenceOriginRef.current;
    setForm({ ...defaultForm, observedAt: nowLocalDateTimeValue(), subtype: defaultSubtypeForMode(mode), financialImpactCurrency: getActiveTenantCurrency(), status: statusOptions[mode][0] || 'observed' });
    setSourceId('');
    setSourceSearch('');
    setBusinessEvidenceSnapshots({});
    setMessage(null);
    restoreEvidenceRowFocus(origin);
    evidenceOriginRef.current = null;
  };

  const viewEvidence = async (nextMode: FeedbackMode, row: Record<string, unknown>, origin: HTMLButtonElement) => {
    if (nextMode === 'forecast-accuracy' && !canReadInsights) return;
    const evidenceKey = recordKeyForMode(nextMode, row);
    if (!evidenceKey) return;
    const requestSequence = ++evidenceRequestSequenceRef.current;
    setMessage(ui('Loading feedback record…'));
    try {
      const params = new URLSearchParams({ evidence_type: evidenceTypeForMode(nextMode), evidence_key: evidenceKey });
      const full = await apiRequest<Record<string, unknown>>(`/decision-intelligence-feedback/record?${params.toString()}`);
      if (requestSequence !== evidenceRequestSequenceRef.current) return;
      evidenceOriginRef.current = origin;
      setSelectedEvidenceDetail(full);
      setSelectedEvidenceMode(nextMode);
      setMessage(null);
    } catch (error) {
      if (requestSequence === evidenceRequestSequenceRef.current) {
        setMessage(error instanceof Error ? error.message : ui('Unable to load the feedback record.'));
      }
    }
  };

  const createEvidenceFollowUp = () => {
    if (!selectedEvidenceDetail || !selectedEvidenceMode || !canCreateExecutionRequests) return;
    const evidenceKey = recordKeyForMode(selectedEvidenceMode, selectedEvidenceDetail);
    followUpMutation.mutate({
      reason: `Follow up on Learning Feedback evidence ${evidenceKey || selectedEvidenceDetail.source_label || ''}`.trim(),
      feedback_evidence_type: evidenceTypeForMode(selectedEvidenceMode),
      feedback_evidence_key: evidenceKey,
      feedback_source_label: selectedEvidenceDetail.source_label || null,
      feedback_status: selectedEvidenceDetail.outcome_status ?? selectedEvidenceDetail.calibration_status ?? selectedEvidenceDetail.effectiveness_status ?? selectedEvidenceDetail.result_status ?? null,
      review_status: selectedEvidenceDetail.learning_feedback_review_status || 'unreviewed'
    });
  };

  const createActionPlanFollowUp = (action: FeedbackActionItem) => {
    if (!canCreateExecutionRequests) return;
    followUpMutation.mutate({
      reason: action.rationale || `Follow up on Learning Feedback action ${action.action_key || ''}`.trim(),
      learning_action_key: action.action_key || null,
      learning_action_type: action.action_type || null,
      priority: action.priority || null,
      affected_domains: action.affected_domains || [],
      recommended_owner: action.recommended_owner || null,
      evidence_count: action.evidence_count || 0
    });
  };

  const editEvidence = async (nextMode: FeedbackMode, row: Record<string, unknown>, origin: HTMLButtonElement) => {
    if (nextMode === 'forecast-accuracy' && !canReadInsights) {
      setMessage(ui('Insights access is required to view or record forecast feedback.'));
      return;
    }
    const evidenceKey = recordKeyForMode(nextMode, row);
    if (!evidenceKey) return;
    const requestSequence = ++evidenceRequestSequenceRef.current;
    setMessage(ui('Loading feedback record…'));
    try {
      const params = new URLSearchParams({ evidence_type: evidenceTypeForMode(nextMode), evidence_key: evidenceKey });
      const full = await apiRequest<Record<string, unknown>>(`/decision-intelligence-feedback/record?${params.toString()}`);
      if (requestSequence !== evidenceRequestSequenceRef.current) return;
      evidenceOriginRef.current = origin;
      setMode(nextMode);
      const domain = String(full.learning_domain ?? full.forecast_domain ?? full.policy_domain ?? full.result_domain ?? 'multi_domain');
      const status = String(full.outcome_status ?? full.calibration_status ?? full.effectiveness_status ?? full.result_status ?? 'observed');
      const subtype = String(full.outcome_type ?? full.accuracy_type ?? full.effectiveness_type ?? defaultSubtypeForMode(nextMode));
      const score = full.outcome_score ?? full.effectiveness_score ?? full.realized_value_score ?? '';
      const expected = nextMode === 'forecast-accuracy' ? full.source_predicted_value ?? null : full.expected_result ?? full.baseline_reference ?? full.expected_tradeoff ?? full.predicted_value ?? {};
      const observed = full.observed_result ?? full.measured_result ?? full.observed_tradeoff ?? full.observed_value ?? {};
      const reference = full.source_reference ?? full.forecast_reference ?? full.policy_reference ?? full.optimization_reference ?? {};
      const refObject = reference && typeof reference === 'object' && !Array.isArray(reference) ? reference as Record<string, unknown> : {};
      const nextSourceId = typeof refObject.source_id === 'string' ? refObject.source_id : nextMode === 'learning-outcomes' && typeof full.recommendation_id === 'string' ? full.recommendation_id : '';
      const sourceKey = typeof refObject.source_key === 'string' ? refObject.source_key : typeof (full.recommendation_reference as Record<string, unknown> | undefined)?.recommendation_key === 'string' ? String((full.recommendation_reference as Record<string, unknown>).recommendation_key) : '';
      setSourceId(nextSourceId);
      setSourceSearch(sourceKey);
      const nextBusinessEvidenceSnapshots: BusinessEvidenceSnapshots = {};
      const snapshotSources: Array<[keyof BusinessEvidenceSnapshots, unknown]> = [
        ['expected', expected],
        ['observed', observed],
        ['lifecycleEvidence', full.lifecycle_evidence],
        ['outcomeReviewReason', full.recommendation_outcome_review_reason],
        ['businessImpactEvidence', full.recommendation_business_impact_evidence],
        ['targetEvidence', full.recommendation_target_evidence],
        ['counterfactualReference', full.recommendation_counterfactual_reference],
        ['attributionEvidence', full.recommendation_attribution_evidence],
        ['measurementQualityEvidence', full.recommendation_measurement_quality_evidence],
        ['evaluationEvidence', full.recommendation_outcome_evaluation_evidence],
        ['acceptanceEvidence', full.recommendation_outcome_acceptance_evidence],
        ['correctiveActionEvidence', full.recommendation_outcome_corrective_action_evidence],
        ['learningSignalEvidence', full.recommendation_outcome_learning_signal_evidence],
        ['learningActionEvidence', full.recommendation_outcome_learning_action_evidence]
      ];
      snapshotSources.forEach(([field, value]) => {
        const snapshot = businessEvidenceSnapshot(value, locale, ui);
        if (snapshot) nextBusinessEvidenceSnapshots[field] = snapshot;
      });
      setBusinessEvidenceSnapshots(nextBusinessEvidenceSnapshots);
      setForm({
        ...defaultForm,
        recordKey: evidenceKey,
        subtype,
        domain,
        status,
        score: score === null || score === undefined ? '' : String(score),
        reference: typeof reference === 'object' ? JSON.stringify(reference) : String(reference || ''),
        optimizationOptionId: nextMode === 'optimization-results' && typeof refObject.option_id === 'string' ? refObject.option_id : '',
        expected: nextMode === 'forecast-accuracy' ? formText(expected) : formBusinessEvidence(expected, locale, ui),
        observed: nextMode === 'forecast-accuracy' ? formText(observed === null || typeof observed === 'object' ? null : observed) : formBusinessEvidence(observed, locale, ui),
        observedAt: toLocalDateTimeValue(full.observed_at),
        measurementWindowStart: toLocalDateTimeValue(full.measurement_window_start),
        measurementWindowEnd: toLocalDateTimeValue(full.measurement_window_end),
        recommendationKey: String((full.recommendation_reference as Record<string, unknown> | undefined)?.recommendation_key || sourceKey || ''),
        financialImpactCurrency: String(full.financial_impact_currency || getActiveTenantCurrency()),
        financialImpactAmount: formText(full.financial_impact_amount),
        businessValueScore: formText(full.business_value_score),
        stockImpactScore: formText(full.stock_impact_score),
        financialImpactScore: formText(full.financial_impact_score),
        wasteImpactScore: formText(full.waste_impact_score),
        serviceLevelImpactScore: formText(full.service_level_impact_score),
        outcomeConfidenceScore: formText(full.outcome_confidence_score),
        lifecycleStatus: formText(full.recommendation_lifecycle_status),
        generatedAt: toLocalDateTimeValue(full.recommendation_generated_at),
        approvedAt: toLocalDateTimeValue(full.recommendation_approved_at),
        executedAt: toLocalDateTimeValue(full.recommendation_executed_at),
        measuredAt: toLocalDateTimeValue(full.recommendation_measured_at),
        scoredAt: toLocalDateTimeValue(full.recommendation_scored_at),
        executionReference: formJson(full.execution_reference),
        lifecycleEvidence: formBusinessEvidence(full.lifecycle_evidence, locale, ui),
        outcomeClassification: formText(full.recommendation_outcome_classification),
        outcomeReviewRequired: formBoolean(full.recommendation_outcome_review_required),
        outcomeReviewReason: formBusinessEvidence(full.recommendation_outcome_review_reason, locale, ui),
        stockoutPrevented: formBoolean(full.stockout_prevented),
        overstockPrevented: formBoolean(full.overstock_prevented),
        wasteReducedQuantity: formText(full.waste_reduced_quantity),
        serviceLevelDeltaPercent: formText(full.service_level_delta_percent),
        businessImpactEvidence: formBusinessEvidence(full.recommendation_business_impact_evidence, locale, ui),
        baselineMetricValue: formText(full.baseline_metric_value),
        targetMetricValue: formText(full.target_metric_value),
        actualMetricValue: formText(full.actual_metric_value),
        metricUnit: formText(full.metric_unit),
        targetDirection: formText(full.target_direction),
        targetTolerancePercent: formText(full.target_tolerance_percent),
        targetMet: formBoolean(full.target_met),
        targetEvidence: formBusinessEvidence(full.recommendation_target_evidence, locale, ui),
        attributionMethod: formText(full.recommendation_attribution_method),
        attributionConfidenceScore: formText(full.recommendation_attribution_confidence_score),
        counterfactualReference: formBusinessEvidence(full.recommendation_counterfactual_reference, locale, ui),
        attributionEvidence: formBusinessEvidence(full.recommendation_attribution_evidence, locale, ui),
        measurementMethod: formText(full.recommendation_measurement_method),
        measurementSource: formText(full.recommendation_measurement_source),
        measurementOwner: formText(full.recommendation_measurement_owner),
        measurementSampleSize: formText(full.recommendation_measurement_sample_size),
        measurementDataQualityScore: formText(full.recommendation_measurement_data_quality_score),
        measurementQualityEvidence: formBusinessEvidence(full.recommendation_measurement_quality_evidence, locale, ui),
        reviewStatus: formText(full.recommendation_outcome_review_status),
        reviewOwner: formText(full.recommendation_outcome_review_owner),
        reviewedAt: formText(full.recommendation_outcome_reviewed_at),
        reviewResolution: formText(full.recommendation_outcome_review_resolution),
        reviewEvidence: formJson(full.recommendation_outcome_review_evidence),
        evaluationDueAt: toLocalDateTimeValue(full.recommendation_outcome_evaluation_due_at),
        evaluationStatus: formText(full.recommendation_outcome_evaluation_status),
        evaluationOwner: formText(full.recommendation_outcome_evaluation_owner),
        evaluationEvidence: formBusinessEvidence(full.recommendation_outcome_evaluation_evidence, locale, ui),
        acceptanceStatus: formText(full.recommendation_outcome_acceptance_status),
        acceptanceOwner: formText(full.recommendation_outcome_acceptance_owner),
        acceptedAt: toLocalDateTimeValue(full.recommendation_outcome_accepted_at),
        acceptanceEvidence: formBusinessEvidence(full.recommendation_outcome_acceptance_evidence, locale, ui),
        correctiveActionStatus: formText(full.recommendation_outcome_corrective_action_status),
        correctiveActionOwner: formText(full.recommendation_outcome_corrective_action_owner),
        correctiveActionDueAt: toLocalDateTimeValue(full.recommendation_outcome_corrective_action_due_at),
        correctiveActionResolvedAt: toLocalDateTimeValue(full.recommendation_outcome_corrective_action_resolved_at),
        correctiveActionEvidence: formBusinessEvidence(full.recommendation_outcome_corrective_action_evidence, locale, ui),
        learningSignal: formText(full.recommendation_outcome_learning_signal),
        learningSignalReason: formText(full.recommendation_outcome_learning_signal_reason),
        learningSignalNextAction: formText(full.recommendation_outcome_recommended_next_action),
        learningSignalEvidence: formBusinessEvidence(full.recommendation_outcome_learning_signal_evidence, locale, ui),
        learningActionStatus: formText(full.recommendation_outcome_learning_action_status),
        learningActionOwner: formText(full.recommendation_outcome_learning_action_owner),
        learningActionDueAt: toLocalDateTimeValue(full.recommendation_outcome_learning_action_due_at),
        learningActionCompletedAt: toLocalDateTimeValue(full.recommendation_outcome_learning_action_completed_at),
        learningActionEvidence: formBusinessEvidence(full.recommendation_outcome_learning_action_evidence, locale, ui)
      });
      setEditFocusToken((current) => current + 1);
      setMessage(ui('Editing an existing feedback record. Saving will update that record instead of creating a duplicate.'));
    } catch (error) {
      if (requestSequence !== evidenceRequestSequenceRef.current) return;
      setMessage(error instanceof Error ? error.message : ui('Unable to load the feedback record.'));
    }
  };

  const changeEvidencePage = (bucket: EvidenceBucket, direction: 'previous' | 'next') => {
    setPageOffsets((current) => ({ ...current, [bucket]: Math.max(0, current[bucket] + (direction === 'next' ? pageLimit : -pageLimit)) }));
  };

  const changeReviewPage = (direction: 'previous' | 'next') => {
    setReviewOffset((current) => Math.max(0, current + (direction === 'next' ? reviewLimit : -reviewLimit)));
  };

  const reviewEvidence = (item: FeedbackReviewItem, targetStatus: string) => {
    if (!canGovern || !item.evidence_type || !item.evidence_key) return;
    const createdById = item.created_by_user_id ? String(item.created_by_user_id) : null;
    const recordedById = item.recorded_by_user_id ? String(item.recorded_by_user_id) : null;
    const recorderUnknown = !createdById && !recordedById;
    const reviewerIsRecorder = Boolean(currentUserId && (currentUserId === createdById || currentUserId === recordedById));
    const requiresOverride = recorderUnknown || reviewerIsRecorder;
    const reviewNote = ['dismissed', 'archived'].includes(targetStatus)
      ? window.prompt(ui('Add a short review note explaining this decision.'), '')?.trim() || ''
      : window.prompt(ui('Optional review note'), '')?.trim() || '';
    if (['dismissed', 'archived'].includes(targetStatus) && reviewNote.length < 3) {
      setMessage(ui('A short review note is required when dismissing or archiving evidence.'));
      return;
    }

    if (requiresOverride && !canOverrideIndependentReview) {
      setMessage(recorderUnknown
        ? ui('Recorder identity is unavailable for this legacy evidence. A governed override is required to resolve it.')
        : ui('You recorded this evidence. Another authorized user must review it.'));
      return;
    }

    const payload: { evidence_type: string; evidence_key: string; target_status: string; review_note?: string; independence_override?: boolean; override_reason?: string } = {
      evidence_type: item.evidence_type,
      evidence_key: item.evidence_key,
      target_status: targetStatus,
      review_note: reviewNote || undefined
    };
    if (requiresOverride) {
      const overrideReason = window.prompt(ui('Explain why independent review cannot be used (at least 10 characters).'), '')?.trim() || '';
      if (overrideReason.length < 10) {
        setMessage(ui('Override reason must be at least 10 characters.'));
        return;
      }
      reviewMutation.mutate({ ...payload, independence_override: true, override_reason: overrideReason });
      return;
    }
    reviewMutation.mutate(payload);
  };

  const assignReview = (item: FeedbackReviewItem, reviewerUserId: string | null, dueAt: string | null) => {
    if (!canGovern || !item.evidence_type || !item.evidence_key) return;
    reviewMutation.mutate({
      evidence_type: item.evidence_type,
      evidence_key: item.evidence_key,
      target_status: 'open',
      assigned_reviewer_user_id: reviewerUserId,
      review_due_at: dueAt
    });
  };

  const escalateReview = (item: FeedbackReviewItem, reason: string) => {
    if (!canGovern || !item.evidence_type || !item.evidence_key || reason.trim().length < 3) return;
    reviewMutation.mutate({ evidence_type: item.evidence_type, evidence_key: item.evidence_key, target_status: 'open', escalation_reason: reason.trim() });
  };


  return (
    <div className="decision-intelligence-page io-operational-page io-workspace-page io-workspace-legacy-normalized">
      <div className={'learning-feedback-page'}>
      <OperationalWorkspaceHero
        iconPath="/decision-learning-feedback"
        eyebrow={ui('Decision intelligence & learning')}
        title={ui('Learning Feedback')}
        description={ui('Record what happened after you followed or checked a recommendation, forecast, policy, or optimization result.')}
        meta={undefined /* v3.49.55: repetitive technical hero pills intentionally hidden; safety/audit behavior remains enforced. */}
        aside={<><OperationalWorkspaceStatus value={governance?.continuous_learning_posture ? learningBusinessPostureLabel(governance.continuous_learning_posture, ui) : summaryQuery.isLoading ? ui('Loading') : summaryQuery.isError ? ui('Unavailable') : ui('Unknown')} label={`${ui('Learning status')} · ${ui('refreshed')} ${summaryQuery.dataUpdatedAt ? formatLocalizedDateTime(summaryQuery.dataUpdatedAt, locale) : ui('not refreshed yet')}`} /><button className="button button--secondary" type="button" onClick={refreshSummary} disabled={summaryQuery.isFetching}><TenantNavIcon path="/decision-learning-feedback" size={16} />{summaryQuery.isFetching ? ui('Refreshing…') : ui('Refresh summary')}</button></>}
      />

      {summaryQuery.isError ? (
        <section className="card card--danger">
          <h2>{ui('Learning feedback summary unavailable')}</h2>
          <p className="card__subtext">
            {summaryQuery.error instanceof Error ? summaryQuery.error.message : ui('Unable to load the learning feedback summary.')}
          </p>
          <button className="button" type="button" onClick={refreshSummary} disabled={summaryQuery.isFetching}>
            {summaryQuery.isFetching ? ui('Retrying…') : ui('Retry')}
          </button>
        </section>
      ) : null}

      <OperationalWorkspaceStats ariaLabel={ui('Learning feedback summary')}>
        <LocalizedLearningStatCard label="Learning status" value={governance?.continuous_learning_posture ? learningBusinessPostureLabel(governance.continuous_learning_posture, ui) : (summaryQuery.isLoading ? 'loading' : summaryQuery.isError ? 'unavailable' : 'unknown')} iconPath="/decision-learning-feedback" tone="blue" />
        <LocalizedLearningStatCard label="Outcomes" value={summaryQuery.isLoading ? "loading" : summaryQuery.isError ? "unavailable" : governance?.outcome_count ?? 0} iconPath="/intelligence-review" tone="green" />
        {canReadInsights ? <LocalizedLearningStatCard label="Forecast evidence" value={summaryQuery.isLoading ? "loading" : summaryQuery.isError ? "unavailable" : governance?.forecast_accuracy_count ?? 0} iconPath="/probabilistic-forecasting" tone="violet" /> : null}
        <LocalizedLearningStatCard label="Policy evidence" value={summaryQuery.isLoading ? "loading" : summaryQuery.isError ? "unavailable" : governance?.policy_effectiveness_count ?? 0} iconPath="/adaptive-policy-engine" tone="amber" />
        <LocalizedLearningStatCard label="Optimization evidence" value={summaryQuery.isLoading ? "loading" : summaryQuery.isError ? "unavailable" : governance?.optimization_result_count ?? 0} iconPath="/cross-domain-optimization" tone="slate" />
      </OperationalWorkspaceStats>

      {showTenantLearningFeedbackReadinessChecks && canViewDiagnostics ? (
        <OperationalWorkspaceTabs ariaLabel={ui('Learning Feedback view')}>
          <OperationalWorkspaceTab
            active={view === 'feedback'}
            iconPath="/decision-learning-feedback"
            label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>{ui('Feedback records')}{canGovern && Number(summaryQuery.data?.feedback_review_board?.review_item_count || 0) > 0 ? <SidebarAttentionTabDot label={ui('Attention required')} /> : null}</span>}
            onClick={() => setView('feedback')}
          />
          <OperationalWorkspaceTab active={view === 'readiness'} iconPath="/reliability-command" label={ui('Readiness checks')} onClick={() => setView('readiness')} />
        </OperationalWorkspaceTabs>
      ) : null}

      {view === 'feedback' ? (canGovern ? (
      <section ref={feedbackFormRef} tabIndex={-1} style={{ scrollMarginTop: 'clamp(96px, 12vh, 152px)' }} className={'card learning-feedback-form-card'} data-tenant-form-region="titled">
        <div className="card__header">
          <div>
            <h2 data-tenant-form-region-heading="icon"><span className={'learning-feedback-heading-icon'} data-tenant-form-region-icon="true"><TenantNavIcon path="/decision-learning-feedback" size={18} /></span>{ui('Record what happened')}</h2>
            <p className="card__subtext">{ui('Choose what you checked, say whether it worked, and describe what actually happened.')}</p>
          </div>
        </div>

        <div className="learning-feedback-source-picker">
          <label>
            <span className="form-label">{ui('Find source')}</span>
            <input className="input" value={sourceSearch} onChange={(event) => setSourceSearch(event.target.value)} placeholder={ui('Search recommendations, policies, forecasts, or optimization results')} />
          </label>
          <label>
            <span className="form-label">{ui('Source record')}</span>
            <select className="input" value={sourceId} onChange={(event) => handleSourceChange(event.target.value)} disabled={sourceQuery.isLoading || sourceQuery.isError || (mode === 'forecast-accuracy' && Boolean(form.recordKey) && Boolean(sourceId))}>
              <option value="">{sourceQuery.isLoading ? ui('Loading sources…') : sourceQuery.isError ? ui('Sources unavailable') : ui('Choose a source record')}</option>
              {(sourceQuery.data?.sources || []).map((source) => <option key={source.id} value={source.id}>{feedbackSourceDisplayLabel(source, mode, locale, ui)} · {ui(formatLabel(source.status))}</option>)}
            </select>
          </label>
        </div>

        {sourceId ? (() => {
          const selectedSource = (sourceQuery.data?.sources || []).find((item) => item.id === sourceId);
          const prefill = selectedSource?.prefill || {};
          return selectedSource ? <div className="learning-feedback-source-facts">
            <strong>{ui('Known source facts')}</strong>
            <span>{feedbackSourceDisplayLabel(selectedSource, mode, locale, ui)}</span>
            {mode === 'forecast-accuracy' ? <span>{ui('Predicted:')} {formText(prefill.predicted_value) || '—'} {formText(prefill.unit)} · {ui('Confidence:')} {formText(prefill.confidence_score) || formText(prefill.confidence_level) || '—'}</span> : null}
            {mode === 'learning-outcomes' && prefill.expected_result ? <span>{ui('The selected recommendation is linked automatically to this feedback record.')}</span> : null}
            {mode === 'policy-effectiveness' ? <span>{ui('The selected policy is linked automatically to this feedback record.')}</span> : null}
            {mode === 'optimization-results' ? <span>{ui('The selected planning run is linked automatically to this feedback record.')}</span> : null}
          </div> : null;
        })() : null}

        {mode === 'optimization-results' ? (
          <div className="learning-feedback-source-picker learning-feedback-source-picker--single">
            <label>
              <span className="form-label">{ui('Planning option used in the manual trial')}</span>
              <select
                className="input"
                value={form.optimizationOptionId}
                onChange={(event) => handleOptimizationOptionChange(event.target.value)}
                disabled={!sourceId || sourceQuery.isLoading || sourceQuery.isError}
              >
                <option value="">{!sourceId ? ui('Choose an optimization run first') : ui('Choose the planning option this outcome belongs to')}</option>
                {((sourceQuery.data?.sources || []).find((source) => source.id === sourceId)?.options || []).map((option) => (
                  <option key={option.id} value={option.id}>{option.title} · {ui(formatLabel(option.status))}</option>
                ))}
              </select>
              {sourceId && !sourceQuery.isLoading && !sourceQuery.isError && !((sourceQuery.data?.sources || []).find((source) => source.id === sourceId)?.options || []).length ? (
                <span className="card__subtext">{ui('No planning options are available for the selected run.')}</span>
              ) : null}
            </label>
          </div>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <label>
            <span className="form-label">{ui('Feedback type')}</span>
            <select className="input" value={mode} onChange={(event) => handleModeChange(event.target.value as FeedbackMode)}>
              {visibleFeedbackModes.map((item) => <option key={item} value={item}>{ui(modeLabels[item])}</option>)}
            </select>
          </label>
          {showTenantFeedbackTechnicalFields ? (
          <label>
            <span className="form-label">{ui('Domain')}</span>
            <select className="input" value={form.domain} onChange={(event) => updateForm('domain', event.target.value)} disabled={Boolean(sourceId)}>
              {domainOptions.map((domain) => <option key={domain} value={domain}>{learningDomainLabel(domain, ui)}</option>)}
            </select>
          </label>
          ) : null}
          <label>
            <span className="form-label">{ui('Status')}</span>
            <select className="input" value={form.status} onChange={(event) => {
              const nextStatus = event.target.value;
              const derivedScore = scoreDerivedFromStatus(mode, nextStatus);
              setForm((current) => ({ ...current, status: nextStatus, ...(derivedScore !== undefined ? { score: derivedScore } : {}) }));
            }}>
              {activeStatusOptions.map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
            </select>
          </label>
          {mode === 'learning-outcomes' ? (
            <label>
              <span className="form-label">{ui('Did it help?')}</span>
              <select className="input" value={form.score} onChange={(event) => updateForm('score', event.target.value)}>
                <option value="">{ui('Not known')}</option>
                <option value="1">{ui('Yes')}</option>
                <option value="0">{ui('Partly / unclear')}</option>
                <option value="-1">{ui('No')}</option>
              </select>
            </label>
          ) : null}
          {mode === 'forecast-accuracy' ? (
            <div className="learning-feedback-calculated-error">
              <span className="form-label">{ui('Calculated forecast error')}</span>
              <strong>{form.expected.trim() && form.observed.trim() && Number.isFinite(Number(form.expected)) && Number.isFinite(Number(form.observed)) ? formatLocalizedNumber(Math.abs(Number(form.observed) - Number(form.expected)), locale, { maximumFractionDigits: 4 }) : '—'}</strong>
              <small className="card__subtext">{ui('The backend calculates the official absolute and percentage error from predicted versus actual values.')}</small>
            </div>
          ) : showTenantFeedbackTechnicalFields ? (
            <label>
              <span className="form-label">{ui('Result score (-1 to 1)')}</span>
              <input className="input" value={form.score} onChange={(event) => updateForm('score', event.target.value)} placeholder="0" />
            </label>
          ) : null}
          {showTenantFeedbackTechnicalFields && activeSubtypeOptions.length > 0 ? (
            <label>
              <span className="form-label">{ui('Evidence type')}</span>
              <select className="input" value={form.subtype} onChange={(event) => updateForm('subtype', event.target.value)}>
                {activeSubtypeOptions.map((subtype) => <option key={subtype} value={subtype}>{ui(formatLabel(subtype))}</option>)}
              </select>
            </label>
          ) : null}
        </div>

        {showTenantFeedbackTechnicalFields && mode === 'learning-outcomes' ? (
          <details className="learning-feedback-advanced">
            <summary>{ui('Additional recommendation outcome details')}</summary>
            <div className="learning-feedback-advanced__body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Business value')}</span>
              <input className="input" value={form.businessValueScore} onChange={(event) => updateForm('businessValueScore', event.target.value)} placeholder="-1 to 1" />
            </label>
            <label>
              <span className="form-label">{ui('Stock impact')}</span>
              <input className="input" value={form.stockImpactScore} onChange={(event) => updateForm('stockImpactScore', event.target.value)} placeholder="-1 to 1" />
            </label>
            <label>
              <span className="form-label">{ui('Financial impact')}</span>
              <input className="input" value={form.financialImpactScore} onChange={(event) => updateForm('financialImpactScore', event.target.value)} placeholder="-1 to 1" />
            </label>
            <label>
              <span className="form-label">{ui('Waste impact')}</span>
              <input className="input" value={form.wasteImpactScore} onChange={(event) => updateForm('wasteImpactScore', event.target.value)} placeholder="-1 to 1" />
            </label>
            <label>
              <span className="form-label">{ui('Service impact')}</span>
              <input className="input" value={form.serviceLevelImpactScore} onChange={(event) => updateForm('serviceLevelImpactScore', event.target.value)} placeholder="-1 to 1" />
            </label>
            <label>
              <span className="form-label">{ui('Outcome confidence')}</span>
              <input className="input" value={form.outcomeConfidenceScore} onChange={(event) => updateForm('outcomeConfidenceScore', event.target.value)} placeholder="0 to 1" />
            </label>
            <label>
              <span className="form-label">{ui('Outcome classification')}</span>
              <select className="input" value={form.outcomeClassification} onChange={(event) => updateForm('outcomeClassification', event.target.value)}>
                <option value="">{ui('Decide from status and scores')}</option>
                {['successful', 'partially_successful', 'neutral', 'failed', 'inconclusive', 'unclassified'].map((classification) => <option key={classification} value={classification}>{ui(formatLabel(classification))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Review required')}</span>
              <select className="input" value={form.outcomeReviewRequired} onChange={(event) => updateForm('outcomeReviewRequired', event.target.value)}>
                <option value="">{ui('Decide from the evidence')}</option>
                <option value="false">{ui('No')}</option>
                <option value="true">{ui('Yes')}</option>
              </select>
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Outcome review reason')}</span>
              <textarea className="input" value={form.outcomeReviewReason} onChange={(event) => updateForm('outcomeReviewReason', event.target.value)} placeholder={ui('Explain why the outcome needs review.')} rows={2} />
            </label>
          </div>


          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Financial impact amount')}</span>
              <input className="input" value={form.financialImpactAmount} onChange={(event) => updateForm('financialImpactAmount', event.target.value)} placeholder="1250.00" />
            </label>
            <label>
              <span className="form-label">{ui('Currency')}</span>
              <input className="input" value={form.financialImpactCurrency} onChange={(event) => updateForm('financialImpactCurrency', event.target.value)} placeholder={getActiveTenantCurrency()} maxLength={3} />
            </label>
            <label>
              <span className="form-label">{ui('Stockout prevented')}</span>
              <select className="input" value={form.stockoutPrevented} onChange={(event) => updateForm('stockoutPrevented', event.target.value)}>
                <option value="">{ui('Not known')}</option>
                <option value="false">{ui('No')}</option>
                <option value="true">{ui('Yes')}</option>
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Overstock prevented')}</span>
              <select className="input" value={form.overstockPrevented} onChange={(event) => updateForm('overstockPrevented', event.target.value)}>
                <option value="">{ui('Not known')}</option>
                <option value="false">{ui('No')}</option>
                <option value="true">{ui('Yes')}</option>
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Waste reduced quantity')}</span>
              <input className="input" value={form.wasteReducedQuantity} onChange={(event) => updateForm('wasteReducedQuantity', event.target.value)} placeholder="12" />
            </label>
            <label>
              <span className="form-label">{ui('Service delta %')}</span>
              <input className="input" value={form.serviceLevelDeltaPercent} onChange={(event) => updateForm('serviceLevelDeltaPercent', event.target.value)} placeholder="3.5" />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Business impact evidence')}</span>
              <textarea className="input" value={form.businessImpactEvidence} onChange={(event) => updateForm('businessImpactEvidence', event.target.value)} placeholder={ui('Describe the business evidence that supports this impact.')} rows={2} />
            </label>
          </div>


          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Baseline metric value')}</span>
              <input className="input" value={form.baselineMetricValue} onChange={(event) => updateForm('baselineMetricValue', event.target.value)} placeholder="10" />
            </label>
            <label>
              <span className="form-label">{ui('Target metric value')}</span>
              <input className="input" value={form.targetMetricValue} onChange={(event) => updateForm('targetMetricValue', event.target.value)} placeholder="15" />
            </label>
            <label>
              <span className="form-label">{ui('Actual metric value')}</span>
              <input className="input" value={form.actualMetricValue} onChange={(event) => updateForm('actualMetricValue', event.target.value)} placeholder="16" />
            </label>
            <label>
              <span className="form-label">{ui('Metric unit')}</span>
              <input className="input" value={form.metricUnit} onChange={(event) => updateForm('metricUnit', event.target.value)} placeholder={ui('units')} />
            </label>
            <label>
              <span className="form-label">{ui('Target direction')}</span>
              <select className="input" value={form.targetDirection} onChange={(event) => updateForm('targetDirection', event.target.value)}>
                <option value="">{ui('Not specified')}</option>
                <option value="increase">{ui('Increase')}</option>
                <option value="decrease">{ui('Decrease')}</option>
                <option value="maintain">{ui('Maintain')}</option>
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Target tolerance %')}</span>
              <input className="input" value={form.targetTolerancePercent} onChange={(event) => updateForm('targetTolerancePercent', event.target.value)} placeholder="5" />
            </label>
            <label>
              <span className="form-label">{ui('Target met')}</span>
              <select className="input" value={form.targetMet} onChange={(event) => updateForm('targetMet', event.target.value)}>
                <option value="">{ui('Infer from values')}</option>
                <option value="true">{ui('Yes')}</option>
                <option value="false">{ui('No')}</option>
              </select>
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Target evidence')}</span>
              <textarea className="input" value={form.targetEvidence} onChange={(event) => updateForm('targetEvidence', event.target.value)} placeholder={ui('Describe the evidence used to judge whether the target was met.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Attribution method')}</span>
              <select className="input" value={form.attributionMethod} onChange={(event) => updateForm('attributionMethod', event.target.value)}>
                <option value="">{ui('Not specified')}</option>
                {['direct_measurement', 'before_after', 'control_group', 'counterfactual', 'manual_assessment', 'inferred'].map((method) => <option key={method} value={method}>{ui(formatLabel(method))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Attribution confidence')}</span>
              <input className="input" value={form.attributionConfidenceScore} onChange={(event) => updateForm('attributionConfidenceScore', event.target.value)} placeholder="0 to 1" />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Counterfactual comparison')}</span>
              <textarea className="input" value={form.counterfactualReference} onChange={(event) => updateForm('counterfactualReference', event.target.value)} placeholder={ui('Describe the comparison used to estimate what would have happened otherwise.')} rows={2} />
            </label>
            <label>
              <span className="form-label">{ui('Attribution evidence')}</span>
              <textarea className="input" value={form.attributionEvidence} onChange={(event) => updateForm('attributionEvidence', event.target.value)} placeholder={ui('Explain why this result is attributed to the recommendation.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Measurement method')}</span>
              <input className="input" value={form.measurementMethod} onChange={(event) => updateForm('measurementMethod', event.target.value)} placeholder={ui('manual review / report / sensor')} />
            </label>
            <label>
              <span className="form-label">{ui('Measurement source')}</span>
              <input className="input" value={form.measurementSource} onChange={(event) => updateForm('measurementSource', event.target.value)} placeholder={ui('stock report / supplier KPI')} />
            </label>
            <label>
              <span className="form-label">{ui('Measurement owner')}</span>
              <input className="input" value={form.measurementOwner} onChange={(event) => updateForm('measurementOwner', event.target.value)} placeholder={ui('operations manager')} />
            </label>
            <label>
              <span className="form-label">{ui('Measurement sample size')}</span>
              <input className="input" value={form.measurementSampleSize} onChange={(event) => updateForm('measurementSampleSize', event.target.value)} placeholder="30" />
            </label>
            <label>
              <span className="form-label">{ui('Data quality score')}</span>
              <input className="input" value={form.measurementDataQualityScore} onChange={(event) => updateForm('measurementDataQualityScore', event.target.value)} placeholder="0 to 1" />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Measurement quality evidence')}</span>
              <textarea className="input" value={form.measurementQualityEvidence} onChange={(event) => updateForm('measurementQualityEvidence', event.target.value)} placeholder={ui('Describe the source and why the measurement is trustworthy.')} rows={2} />
            </label>
          </div>

          <div className="learning-feedback-review-authority-note" style={{ marginTop: 12 }}>
            <p className="card__subtext">{ui('Independent review status, reviewer, deadline and resolution are managed only in the Feedback review board below. Editing factual evidence cannot close its own review.')}</p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Evaluation due at')}</span>
              <input className="input" type="datetime-local" value={form.evaluationDueAt} onChange={(event) => updateForm('evaluationDueAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Evaluation status')}</span>
              <select className="input" value={form.evaluationStatus} onChange={(event) => updateForm('evaluationStatus', event.target.value)}>
                <option value="">{ui('Decide from due date')}</option>
                {['not_scheduled', 'scheduled', 'due', 'overdue', 'completed', 'waived'].map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Evaluation owner')}</span>
              <input className="input" value={form.evaluationOwner} onChange={(event) => updateForm('evaluationOwner', event.target.value)} placeholder={ui('outcome evaluator')} />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Evaluation evidence')}</span>
              <textarea className="input" value={form.evaluationEvidence} onChange={(event) => updateForm('evaluationEvidence', event.target.value)} placeholder={ui('Describe the evidence supporting the evaluation timing or status.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Outcome acceptance status')}</span>
              <select className="input" value={form.acceptanceStatus} onChange={(event) => updateForm('acceptanceStatus', event.target.value)}>
                <option value="">{ui('Not decided')}</option>
                {['pending', 'accepted', 'rejected', 'deferred'].map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Acceptance owner')}</span>
              <input className="input" value={form.acceptanceOwner} onChange={(event) => updateForm('acceptanceOwner', event.target.value)} placeholder={ui('commercial outcome approver')} />
            </label>
            <label>
              <span className="form-label">{ui('Accepted at')}</span>
              <input className="input" type="datetime-local" value={form.acceptedAt} onChange={(event) => updateForm('acceptedAt', event.target.value)} />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Outcome acceptance evidence')}</span>
              <textarea className="input" value={form.acceptanceEvidence} onChange={(event) => updateForm('acceptanceEvidence', event.target.value)} placeholder={ui('Explain why the outcome was accepted, rejected, or deferred.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Corrective action status')}</span>
              <select className="input" value={form.correctiveActionStatus} onChange={(event) => updateForm('correctiveActionStatus', event.target.value)}>
                <option value="">{ui('Decide from the outcome')}</option>
                {['not_required', 'open', 'in_progress', 'resolved', 'waived'].map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Corrective action owner')}</span>
              <input className="input" value={form.correctiveActionOwner} onChange={(event) => updateForm('correctiveActionOwner', event.target.value)} placeholder={ui('remediation owner')} />
            </label>
            <label>
              <span className="form-label">{ui('Corrective due at')}</span>
              <input className="input" type="datetime-local" value={form.correctiveActionDueAt} onChange={(event) => updateForm('correctiveActionDueAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Corrective resolved at')}</span>
              <input className="input" type="datetime-local" value={form.correctiveActionResolvedAt} onChange={(event) => updateForm('correctiveActionResolvedAt', event.target.value)} />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Corrective action evidence')}</span>
              <textarea className="input" value={form.correctiveActionEvidence} onChange={(event) => updateForm('correctiveActionEvidence', event.target.value)} placeholder={ui('Describe the corrective action and the evidence that it was resolved or waived.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Learning signal')}</span>
              <select className="input" value={form.learningSignal} onChange={(event) => updateForm('learningSignal', event.target.value)}>
                <option value="">{ui('Decide from the evidence')}</option>
                {['reinforce', 'tune', 'suppress', 'review', 'unclassified'].map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Learning signal reason')}</span>
              <input className="input" value={form.learningSignalReason} onChange={(event) => updateForm('learningSignalReason', event.target.value)} placeholder={ui('why this outcome should reinforce/tune/suppress/review future guidance')} />
            </label>
            <label>
              <span className="form-label">{ui('Recommended next action')}</span>
              <input className="input" value={form.learningSignalNextAction} onChange={(event) => updateForm('learningSignalNextAction', event.target.value)} placeholder={ui('manual next governance action for this recommendation pattern')} />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Learning signal evidence')}</span>
              <textarea className="input" value={form.learningSignalEvidence} onChange={(event) => updateForm('learningSignalEvidence', event.target.value)} placeholder={ui('Describe the evidence behind this learning signal.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Learning action status')}</span>
              <select className="input" value={form.learningActionStatus} onChange={(event) => updateForm('learningActionStatus', event.target.value)}>
                <option value="">{ui('Decide from the learning signal')}</option>
                {['pending', 'assigned', 'completed', 'blocked', 'waived'].map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Learning action owner')}</span>
              <input className="input" value={form.learningActionOwner} onChange={(event) => updateForm('learningActionOwner', event.target.value)} placeholder={ui('manual follow-up owner')} />
            </label>
            <label>
              <span className="form-label">{ui('Learning action due at')}</span>
              <input className="input" type="datetime-local" value={form.learningActionDueAt} onChange={(event) => updateForm('learningActionDueAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Learning action completed at')}</span>
              <input className="input" type="datetime-local" value={form.learningActionCompletedAt} onChange={(event) => updateForm('learningActionCompletedAt', event.target.value)} />
            </label>
          </div>

          <div style={{ marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Learning action evidence')}</span>
              <textarea className="input" value={form.learningActionEvidence} onChange={(event) => updateForm('learningActionEvidence', event.target.value)} placeholder={ui('Describe the evidence that the learning follow-up was completed or waived.')} rows={2} />
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, marginTop: 12 }}>
            <label>
              <span className="form-label">{ui('Lifecycle status')}</span>
              <select className="input" value={form.lifecycleStatus} onChange={(event) => updateForm('lifecycleStatus', event.target.value)}>
                <option value="">{ui('Decide from timestamps and status')}</option>
                {['generated', 'approved', 'executed', 'measured', 'scored', 'validated', 'needs_review', 'dismissed'].map((status) => <option key={status} value={status}>{ui(formatLabel(status))}</option>)}
              </select>
            </label>
            <label>
              <span className="form-label">{ui('Generated at')}</span>
              <input className="input" type="datetime-local" value={form.generatedAt} onChange={(event) => updateForm('generatedAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Approved at')}</span>
              <input className="input" type="datetime-local" value={form.approvedAt} onChange={(event) => updateForm('approvedAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Executed at')}</span>
              <input className="input" type="datetime-local" value={form.executedAt} onChange={(event) => updateForm('executedAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Measured at')}</span>
              <input className="input" type="datetime-local" value={form.measuredAt} onChange={(event) => updateForm('measuredAt', event.target.value)} />
            </label>
            <label>
              <span className="form-label">{ui('Scored at')}</span>
              <input className="input" type="datetime-local" value={form.scoredAt} onChange={(event) => updateForm('scoredAt', event.target.value)} />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginTop: 12 }}>
            {canViewDiagnostics ? (
              <label>
                <span className="form-label">{ui('Technical execution reference')}</span>
                <textarea className="input" rows={3} value={form.executionReference} onChange={(event) => updateForm('executionReference', event.target.value)} placeholder='{"execution_request_id":"..."}' />
              </label>
            ) : null}
            <label>
              <span className="form-label">{ui('Lifecycle evidence')}</span>
              <textarea className="input" rows={3} value={form.lifecycleEvidence} onChange={(event) => updateForm('lifecycleEvidence', event.target.value)} placeholder={ui('Describe the lifecycle evidence in ordinary business language.')} />
            </label>
          </div>
            </div>
          </details>
        ) : null}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 12 }}>
          <label>
            <span className="form-label">{ui('Date checked')}</span>
            <input className="input" type="datetime-local" value={form.observedAt} onChange={(event) => updateForm('observedAt', event.target.value)} />
          </label>
          {showTenantFeedbackTechnicalFields && mode === 'learning-outcomes' ? <>
            <label><span className="form-label">{ui('Measurement period from')}</span><input className="input" type="datetime-local" value={form.measurementWindowStart} onChange={(event) => updateForm('measurementWindowStart', event.target.value)} /></label>
            <label><span className="form-label">{ui('Measurement period to')}</span><input className="input" type="datetime-local" value={form.measurementWindowEnd} onChange={(event) => updateForm('measurementWindowEnd', event.target.value)} /></label>
          </> : null}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 12, marginTop: 12 }}>
          {showTenantFeedbackTechnicalFields && canViewDiagnostics ? (
            <label>
              <span className="form-label">{ui('Technical source reference')}</span>
              <textarea className="input" rows={4} value={form.reference} onChange={(event) => updateForm('reference', event.target.value)} placeholder='{"source":"recommendation-review"}' />
            </label>
          ) : null}
          {mode === 'forecast-accuracy' ? <>
            <label><span className="form-label">{ui('Predicted value')}</span><input className="input" type="number" step="any" value={form.expected} readOnly /></label>
            <label><span className="form-label">{ui('Actual observed value')}</span><input className="input" type="number" step="any" value={form.observed} onChange={(event) => updateForm('observed', event.target.value)} /></label>
          </> : <>
            {showTenantFeedbackTechnicalFields ? <label><span className="form-label">{ui('Expected result')}</span><textarea className="input" rows={4} value={form.expected} onChange={(event) => updateForm('expected', event.target.value)} placeholder={ui('What did we expect to happen?')} /></label> : null}
            <label><span className="form-label">{ui('What happened?')}</span><textarea className="input" rows={4} value={form.observed} onChange={(event) => updateForm('observed', event.target.value)} placeholder={ui('Describe what actually happened after this was checked or applied.')} /></label>
          </>}
        </div>

        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 16, flexWrap: 'wrap' }}>
          <button className="button" type="button" disabled={mutation.isPending || Boolean(feedbackValidationError)} onClick={submitFeedback} data-tenant-form-action="save">
            <TenantNavIcon path="/decision-learning-feedback" size={16} />
            {mutation.isPending ? ui('Saving…') : form.recordKey ? ui('Save feedback changes') : ui('Save feedback')}
          </button>
          {form.recordKey ? <button className="button button--secondary" type="button" disabled={mutation.isPending} onClick={cancelEvidenceEditing} data-tenant-form-action="cancel">{ui('Cancel editing')}</button> : null}
          {!mutation.isPending && !message && feedbackValidationError ? <span className="card__subtext learning-feedback-save-hint">{feedbackValidationError}</span> : null}
          {message ? <span className="card__subtext" role="status">{message}</span> : null}
        </div>
      </section>
      ) : (
        <section className="card learning-feedback-read-only">
          <h2>{ui('Feedback records are read-only for your role')}</h2>
          <p className="card__subtext">{ui('You can review the summary and recorded evidence, but recording new feedback requires the Decision Intelligence governance permission.')}</p>
        </section>
      )) : null}

      {view === 'feedback' ? (
        <>
          {!summaryQuery.isLoading && !summaryQuery.isError ? (<>
            <FeedbackActionPlan plan={summaryQuery.data?.feedback_action_plan} canCreateFollowUp={canCreateExecutionRequests} creatingFollowUp={followUpMutation.isPending} onCreateFollowUp={createActionPlanFollowUp} />
            <LearningImpactAssessment assessment={summaryQuery.data?.learning_impact_assessment} />
            <LearningTrendView trends={summaryQuery.data?.learning_trends} />
            <FeedbackReviewBoard board={summaryQuery.data?.feedback_review_board} canGovern={canGovern} canOverrideIndependentReview={canOverrideIndependentReview} currentUserId={currentUserId} reviewers={reviewerQuery.data?.reviewers || []} reviewing={reviewMutation.isPending} onReview={reviewEvidence} onAssign={assignReview} onEscalate={escalateReview} onPage={changeReviewPage} />
          </>) : null}

          <section className={'card learning-feedback-section learning-feedback-safety-card'}>
            <h2><span className={'learning-feedback-heading-icon'}><TenantNavIcon path="/permissions" size={18} /></span>{ui('What this page can change')}</h2>
            <p className="card__subtext">
              {ui('It can save feedback evidence for later review. It cannot train an external model, change an AI model or policy by itself, execute a recommendation, or change stock and other operational records.')}
            </p>
            <p className="card__subtext">
              {ui('Business areas represented in the current records:')} {summaryQuery.isLoading ? ui('Loading') : summaryQuery.isError ? ui('Unavailable') : (governance?.observed_domains || []).map((domain) => ui(formatLabel(domain))).join(', ') || ui('none yet')}.
            </p>
          </section>

          {selectedEvidenceDetail ? <div ref={evidenceDetailRef} tabIndex={-1} style={{ scrollMarginTop: 'clamp(96px, 12vh, 152px)' }}><EvidenceDetailCard detail={selectedEvidenceDetail} canCreateFollowUp={canCreateExecutionRequests} canViewDiagnostics={canViewDiagnostics} creatingFollowUp={followUpMutation.isPending} onClose={closeEvidenceDetail} onCreateFollowUp={createEvidenceFollowUp} /></div> : null}

          <section className="card learning-feedback-section learning-feedback-history-filters" data-tenant-form-region="titled">
            <div className="card__header"><div><h2 data-tenant-form-region-heading="plain">{ui('Find recorded feedback')}</h2><p className="card__subtext">{ui('Search and filter the full feedback history, not only the rows currently visible on this page.')}</p></div></div>
            <div className="learning-feedback-filter-grid">
              <label><span className="form-label">{ui('Search')}</span><input className="input" value={evidenceSearch} onChange={(event) => { setEvidenceSearch(event.target.value); setPageOffsets({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 }); }} placeholder={ui('Search source name, business area, status, or result')} /></label>
              <label><span className="form-label">{ui('Review status')}</span><select className="input" value={evidenceReviewStatus} onChange={(event) => { setEvidenceReviewStatus(event.target.value); setPageOffsets({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 }); }}><option value="">{ui('All review states')}</option>{['open','resolved','dismissed','archived','unreviewed'].map((value) => <option key={value} value={value}>{ui(formatLabel(value))}</option>)}</select></label>
              <label><span className="form-label">{ui('Observed from')}</span><input className="input" type="date" value={evidenceDateFrom} onChange={(event) => { setEvidenceDateFrom(event.target.value); setPageOffsets({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 }); }} /></label>
              <label><span className="form-label">{ui('Observed to')}</span><input className="input" type="date" value={evidenceDateTo} onChange={(event) => { setEvidenceDateTo(event.target.value); setPageOffsets({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 }); }} /></label>
              <label><span className="form-label">{ui('Sort')}</span><select className="input" value={evidenceSort} onChange={(event) => { setEvidenceSort(event.target.value); setPageOffsets({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 }); }}>{[['newest','Newest'],['oldest','Oldest'],['attention','Needs attention'],['best_result','Best result'],['worst_result','Worst result']].map(([value,label]) => <option key={value} value={value}>{ui(label)}</option>)}</select></label>
              <div style={{ alignSelf: 'end' }}><button className="button button--secondary" type="button" onClick={() => { setEvidenceSearch(''); setEvidenceReviewStatus(''); setEvidenceDateFrom(''); setEvidenceDateTo(''); setEvidenceSort('newest'); setPageOffsets({ outcomes: 0, forecast_accuracy: 0, policy_effectiveness: 0, optimization_results: 0 }); }}>{ui('Clear filters')}</button></div>
            </div>
          </section>

          <EvidenceTable title={ui('Learning outcomes')} mode="learning-outcomes" rows={summaryQuery.data?.outcomes || []} pageInfo={summaryQuery.data?.pagination?.outcomes} loading={summaryQuery.isLoading} unavailable={summaryQuery.isError} hasActiveFilters={hasActiveEvidenceFilters} canEdit={canGovern} onView={viewEvidence} onEdit={editEvidence} onPage={(direction) => changeEvidencePage('outcomes', direction)} />
          {canReadInsights ? <EvidenceTable title={ui('Forecast accuracy')} mode="forecast-accuracy" rows={summaryQuery.data?.forecast_accuracy || []} pageInfo={summaryQuery.data?.pagination?.forecast_accuracy} loading={summaryQuery.isLoading} unavailable={summaryQuery.isError} hasActiveFilters={hasActiveEvidenceFilters} canEdit={canGovern} onView={viewEvidence} onEdit={editEvidence} onPage={(direction) => changeEvidencePage('forecast_accuracy', direction)} /> : null}
          <EvidenceTable title={ui('Policy effectiveness')} mode="policy-effectiveness" rows={summaryQuery.data?.policy_effectiveness || []} pageInfo={summaryQuery.data?.pagination?.policy_effectiveness} loading={summaryQuery.isLoading} unavailable={summaryQuery.isError} hasActiveFilters={hasActiveEvidenceFilters} canEdit={canGovern} onView={viewEvidence} onEdit={editEvidence} onPage={(direction) => changeEvidencePage('policy_effectiveness', direction)} />
          <EvidenceTable title={ui('Optimization results')} mode="optimization-results" rows={summaryQuery.data?.optimization_results || []} pageInfo={summaryQuery.data?.pagination?.optimization_results} loading={summaryQuery.isLoading} unavailable={summaryQuery.isError} hasActiveFilters={hasActiveEvidenceFilters} canEdit={canGovern} onView={viewEvidence} onEdit={editEvidence} onPage={(direction) => changeEvidencePage('optimization_results', direction)} />
        </>
      ) : showTenantLearningFeedbackReadinessChecks && canViewDiagnostics ? (
        <>
          <section className={'card learning-feedback-section learning-feedback-readiness-intro'}>
            <h2><span className={'learning-feedback-heading-icon'}><TenantNavIcon path="/reliability-command" size={18} /></span>{ui('Readiness checks')}</h2>
            <p className="card__subtext">
              {ui('These technical checks support internal release, monitoring, audit, and rollout reviews. They do not prove that an AI model was used and they do not carry out operational work.')}
            </p>
          </section>
          <RecommendationOutcomeFoundation foundation={summaryQuery.data?.recommendation_outcome_foundation} />
          <LearningCoverageMatrix matrix={summaryQuery.data?.learning_coverage_matrix} />
          <LearningMaturityRoadmap roadmap={summaryQuery.data?.learning_maturity_roadmap} />
          <ClosedLoopGovernanceGate gate={summaryQuery.data?.closed_loop_governance_gate} />
          <ClosedLoopSignoffPacket packet={summaryQuery.data?.closed_loop_signoff_packet} />
          <ClosedLoopReleaseReadinessSnapshot snapshot={summaryQuery.data?.closed_loop_release_readiness_snapshot} />
          <ClosedLoopOperationalHandoff handoff={summaryQuery.data?.closed_loop_operational_handoff} />
          <ClosedLoopOperationalAcceptance acceptance={summaryQuery.data?.closed_loop_operational_acceptance} />
          <ClosedLoopMonitoringReadiness readiness={summaryQuery.data?.closed_loop_monitoring_readiness} />
          <ClosedLoopProductionSurveillance surveillance={summaryQuery.data?.closed_loop_production_surveillance} />
          <ClosedLoopExceptionRegister register={summaryQuery.data?.closed_loop_exception_register} />
          <ClosedLoopResolutionPlan plan={summaryQuery.data?.closed_loop_resolution_plan} />
          <ClosedLoopClosureReport report={summaryQuery.data?.closed_loop_closure_report} />
          <ClosedLoopCertificationDossier dossier={summaryQuery.data?.closed_loop_certification_dossier} />
          <ClosedLoopAuditLedger ledger={summaryQuery.data?.closed_loop_audit_ledger} />
          <ClosedLoopComplianceAttestation attestation={summaryQuery.data?.closed_loop_compliance_attestation} />
          <ClosedLoopCommercialReadinessPacket packet={summaryQuery.data?.closed_loop_commercial_readiness_packet} />
          <ClosedLoopCustomerPilotReadiness pilot={summaryQuery.data?.closed_loop_customer_pilot_readiness} />
          <ClosedLoopCustomerPilotLaunchControl launch={summaryQuery.data?.closed_loop_customer_pilot_launch_control} />
          <ClosedLoopCustomerPilotSuccessCriteria success={summaryQuery.data?.closed_loop_customer_pilot_success_criteria} />
          <ClosedLoopCustomerPilotOutcomeReview review={summaryQuery.data?.closed_loop_customer_pilot_outcome_review} />
          <ClosedLoopCustomerPilotExpansionReadiness expansion={summaryQuery.data?.closed_loop_customer_pilot_expansion_readiness} />
          <ClosedLoopEnterpriseRolloutReadiness rollout={summaryQuery.data?.closed_loop_enterprise_rollout_readiness} />
          <ClosedLoopEnterpriseRolloutGovernance governance={summaryQuery.data?.closed_loop_enterprise_rollout_governance} />
          <ClosedLoopMultiTenantRolloutControls controls={summaryQuery.data?.closed_loop_multi_tenant_rollout_controls} />
          <ClosedLoopEnterpriseAdoptionReadiness readiness={summaryQuery.data?.closed_loop_enterprise_adoption_readiness} />
          <ClosedLoopEnterpriseActivationPlan plan={summaryQuery.data?.closed_loop_enterprise_activation_plan} />
          <ClosedLoopEnterpriseActivationRunbook runbook={summaryQuery.data?.closed_loop_enterprise_activation_runbook} />
          <ClosedLoopEnterpriseActivationRollbackPlan plan={summaryQuery.data?.closed_loop_enterprise_activation_rollback_plan} />
          <ClosedLoopEnterpriseActivationCutoverReadiness readiness={summaryQuery.data?.closed_loop_enterprise_activation_cutover_readiness} />
          <ClosedLoopEnterpriseActivationStabilizationPlan plan={summaryQuery.data?.closed_loop_enterprise_activation_stabilization_plan} />
          <ClosedLoopEnterpriseActivationSupportReadiness readiness={summaryQuery.data?.closed_loop_enterprise_activation_support_readiness} />
          <ClosedLoopEnterpriseActivationValueAssurance assurance={summaryQuery.data?.closed_loop_enterprise_activation_value_assurance} />
          <ClosedLoopEnterpriseActivationValueRealizationReview review={summaryQuery.data?.closed_loop_enterprise_activation_value_realization_review} />
          <ClosedLoopEnterpriseValueExpansionDecision decision={summaryQuery.data?.closed_loop_enterprise_value_expansion_decision} />
          <ClosedLoopEnterpriseValueExpansionOperatingModel model={summaryQuery.data?.closed_loop_enterprise_value_expansion_operating_model} />
          <ClosedLoopEnterpriseExpansionGovernanceCadence cadence={summaryQuery.data?.closed_loop_enterprise_expansion_governance_cadence} />
        </>
      ) : null}
      </div>
    </div>
  );
}
