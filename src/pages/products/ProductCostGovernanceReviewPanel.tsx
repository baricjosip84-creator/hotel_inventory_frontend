import type {
  ProductCostGovernanceAuditPackResponse,
  ProductCostGovernanceClosureSummaryResponse,
  ProductCostGovernanceReviewPackResponse,
  ProductCostGovernanceReviewQueueResponse,
  ProductCostGovernanceSignoffSummaryResponse
} from '../../types/inventory';
import { ProductCostGovernanceAuditSignoffPanel } from './ProductCostGovernanceAuditSignoffPanel';
import { formatStatusLabel, toNumber } from './productFormatting';
import { styles } from './productStyles';
import { StatCard, StatusBadge } from './productSummaryComponents';
import { useAppTranslation } from '../../i18n/I18nContext';

type CostGovernanceQueryState = {
  isLoading: boolean;
  isError: boolean;
  refetch: () => unknown;
};

type ProductCostGovernanceReviewPanelProps = {
  costGovernanceAuditQuery: CostGovernanceQueryState;
  costGovernanceSignoffQuery: CostGovernanceQueryState;
  costGovernanceReviewQueueQuery: CostGovernanceQueryState;
  costGovernanceReviewPackQuery: CostGovernanceQueryState;
  costGovernanceClosureQuery: CostGovernanceQueryState;
  costGovernanceAuditPack?: ProductCostGovernanceAuditPackResponse;
  costGovernanceSignoff?: ProductCostGovernanceSignoffSummaryResponse;
  costGovernanceReviewQueue?: ProductCostGovernanceReviewQueueResponse;
  costGovernanceReviewPack?: ProductCostGovernanceReviewPackResponse;
  costGovernanceClosureSummary?: ProductCostGovernanceClosureSummaryResponse;
  handleExportCostGovernanceAuditCsv: () => void;
  handleExportCostGovernanceReviewPackCsv: () => void;
  handleExportCostGovernanceClosureCsv: () => void;
  handlePrintCostGovernanceAudit: () => void;
};

// FT183: The old review-pack and closure cards replay blocker and readiness
// figures already visible in the governance summary and human review queue.
// Keep their original render source below, but disable the duplicates.
const SHOW_LEGACY_CLOSEOUT_CARDS = false;

function reviewQueueDisplayLabel(raw: string): string {
  // Backend remediation sources are technical identifiers, not operator labels.
  const labels: Record<string, string> = {
    governance_checklist: 'Governance checklist',
    governance_next_action: 'Governance next action',
    governance_detail: 'Governance detail'
  };
  return labels[raw] || (raw.includes('_') ? formatStatusLabel(raw) : raw);
}

export function ProductCostGovernanceReviewPanel({
  costGovernanceAuditQuery,
  costGovernanceSignoffQuery,
  costGovernanceReviewQueueQuery,
  costGovernanceReviewPackQuery,
  costGovernanceClosureQuery,
  costGovernanceAuditPack,
  costGovernanceSignoff,
  costGovernanceReviewQueue,
  costGovernanceReviewPack,
  costGovernanceClosureSummary,
  handleExportCostGovernanceAuditCsv,
  handleExportCostGovernanceReviewPackCsv,
  handleExportCostGovernanceClosureCsv,
  handlePrintCostGovernanceAudit
}: ProductCostGovernanceReviewPanelProps) {
  const { ui } = useAppTranslation();
  return (
    <>
            <ProductCostGovernanceAuditSignoffPanel
              costGovernanceAuditQuery={costGovernanceAuditQuery}
              costGovernanceSignoffQuery={costGovernanceSignoffQuery}
              costGovernanceAuditPack={costGovernanceAuditPack}
              costGovernanceSignoff={costGovernanceSignoff}
              handleExportCostGovernanceAuditCsv={handleExportCostGovernanceAuditCsv}
              handlePrintCostGovernanceAudit={handlePrintCostGovernanceAudit}
            />

            <div style={styles.riskListCard}>
              <div style={styles.packageHeader}>
                <div>
                  <h4 style={styles.sectionTitle}>{ui("Governance review queue")}</h4>
                  <div style={styles.rowSubtle}>{ui("Human-review work queue composed from blockers, warnings, remediation items, and priority products. Read-only.")}</div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <StatusBadge status={costGovernanceReviewQueue?.review_status} />
                  {/* Keep the read-only evidence export accessible without
                      restoring the duplicate FT183 closeout cards. */}
                  <button
                    type="button"
                    style={styles.secondaryButton}
                    onClick={handleExportCostGovernanceReviewPackCsv}
                    disabled={!costGovernanceReviewPack?.review_export_rows?.length}
                   data-tenant-file-action="true">
                    {ui("Export Review Pack CSV")}
                  </button>
                </div>
              </div>

              {costGovernanceReviewQueueQuery.isLoading ? (
                <div style={styles.rowSubtle}>{ui("Loading governance review queue...")}</div>
              ) : costGovernanceReviewQueueQuery.isError ? (
                <div style={styles.errorBox}>{ui("Unable to load governance review queue.")}</div>
              ) : (
                <>
                  <div style={styles.costReadinessGrid}>
                    <StatCard title={ui("Queue Items")} value={toNumber(costGovernanceReviewQueue?.totals.queue_items)} subtitle={ui("Review work items")} tone={toNumber(costGovernanceReviewQueue?.totals.queue_items) > 0 ? 'warn' : 'good'} />
                    <StatCard title={ui("Blockers")} value={toNumber(costGovernanceReviewQueue?.totals.blockers)} subtitle={ui("Before sign-off")} tone={toNumber(costGovernanceReviewQueue?.totals.blockers) > 0 ? 'bad' : 'good'} />
                    <StatCard title={ui("Warnings")} value={toNumber(costGovernanceReviewQueue?.totals.warnings)} subtitle={ui("Conditional review")} tone={toNumber(costGovernanceReviewQueue?.totals.warnings) > 0 ? 'warn' : 'good'} />
                    <StatCard title={ui("Priority Products")} value={toNumber(costGovernanceReviewQueue?.totals.priority_products)} subtitle={ui("Product-level review")} />
                  </div>

                  <div style={styles.riskGrid}>
                    <div style={styles.riskListCard}>
                      <h4 style={styles.sectionTitle}>{ui("Review queue items")}</h4>
                      {(costGovernanceReviewQueue?.queue_items ?? []).length === 0 ? (
                        <div style={styles.rowSubtle}>{ui("No governance review queue items found.")}</div>
                      ) : (
                        // The historical `.slice(0, 8)` cap is disabled: all server-returned
                        // queue entries must be reviewable, not silently omitted.
                        (costGovernanceReviewQueue?.queue_items ?? []).map((item, index) => (
                          <div key={`${item.queue_type}-${item.key}-${index}`} style={styles.riskListItem}>
                            <div>
                              {/* Previous raw UI: <div style={styles.rowTitle}>{item.label}</div> */}
                              <div style={styles.rowTitle}>{reviewQueueDisplayLabel(item.label)}</div>
                              <div style={styles.rowSubtle}>{item.detail}</div>
                              <div style={styles.rowSubtle}>{ui("Owner:")} {item.owner_hint} {ui("• Evidence:")} {reviewQueueDisplayLabel(item.evidence)}</div>
                            </div>
                            <StatusBadge status={item.priority} />
                          </div>
                        ))
                      )}
                    </div>

                    <div style={styles.riskListCard}>
                      <h4 style={styles.sectionTitle}>{ui("Reviewer guidance")}</h4>
                      {(costGovernanceReviewQueue?.reviewer_guidance ?? []).length === 0 ? (
                        <div style={styles.rowSubtle}>{ui("No reviewer guidance needed.")}</div>
                      ) : (
                        (costGovernanceReviewQueue?.reviewer_guidance ?? []).map((item) => (
                          <div key={item} style={styles.riskListItem}>
                            <div>
                              <div style={styles.rowTitle}>{item}</div>
                              <div style={styles.rowSubtle}>{ui("Use existing audited product and receiving workflows.")}</div>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* FT183: keep both derived closeout panels in source for audit
                traceability; omit their duplicate ready/not-ready cards by default. */}
            {SHOW_LEGACY_CLOSEOUT_CARDS && (
              <>
            <div style={styles.riskListCard}>
              <div style={styles.packageHeader}>
                <div>
                  <h4 style={styles.sectionTitle}>{ui("Governance review pack")}</h4>
                  <div style={styles.rowSubtle}>{ui("Closure-ready bundle combining sign-off, review queue, priority products, and audit evidence. Read-only export only.")}</div>
                </div>
                <button type="button" style={styles.secondaryButton} onClick={handleExportCostGovernanceReviewPackCsv} disabled={!costGovernanceReviewPack?.review_export_rows?.length} data-tenant-file-action="true">
                  {ui("Export Review Pack CSV")}
                </button>
              </div>

              {costGovernanceReviewPackQuery.isLoading ? (
                <div style={styles.rowSubtle}>{ui("Loading governance review pack...")}</div>
              ) : costGovernanceReviewPackQuery.isError ? (
                <div style={styles.errorBox}>{ui("Unable to load governance review pack.")}</div>
              ) : (
                <>
                  <div style={styles.costReadinessGrid}>
                    <StatCard title={ui("Closure Status")} value={ui(formatStatusLabel(costGovernanceReviewPack?.closure_status))} subtitle={costGovernanceReviewPack?.can_close_review ? ui('Ready to close') : ui('Keep review open')} tone={costGovernanceReviewPack?.can_close_review ? 'good' : 'warn'} />
                    <StatCard title={ui("Review Rows")} value={toNumber(costGovernanceReviewPack?.totals.review_export_rows)} subtitle={ui("CSV evidence rows")} />
                    <StatCard title={ui("Queue Items")} value={toNumber(costGovernanceReviewPack?.totals.queue_items)} subtitle={ui("Included in pack")} tone={toNumber(costGovernanceReviewPack?.totals.queue_items) > 0 ? 'warn' : 'good'} />
                    <StatCard title={ui("Product Rows")} value={toNumber(costGovernanceReviewPack?.product_review_rows.length)} subtitle={ui("Priority products")} />
                  </div>

                  <div style={styles.riskGrid}>
                    {(costGovernanceReviewPack?.closure_cards ?? []).map((card) => (
                      <div key={card.key} style={styles.riskListCard}>
                        <div style={styles.rowTitle}>{card.label}</div>
                        <div style={styles.rowSubtle}>{card.detail}</div>
                        <StatusBadge status={card.status} />
                      </div>
                    ))}
                  </div>

                  {(costGovernanceReviewPack?.closure_guidance ?? []).length > 0 ? (
                    <ul style={styles.noteList}>
                      {(costGovernanceReviewPack?.closure_guidance ?? []).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>


            <div style={styles.riskListCard}>
              <div style={styles.packageHeader}>
                <div>
                  <h4 style={styles.sectionTitle}>{ui("Governance closure summary")}</h4>
                  <p style={styles.panelSubtitle}>{ui("Final archive-readiness layer for costing governance. Derived and read-only.")}</p>
                </div>
                <button type="button" style={styles.secondaryButton} onClick={handleExportCostGovernanceClosureCsv} disabled={!costGovernanceClosureSummary?.archive_rows?.length} data-tenant-file-action="true">
                  {ui("Export Closure CSV")}
                </button>
              </div>
              {costGovernanceClosureQuery.isLoading ? (
                <div style={styles.rowSubtle}>{ui("Loading closure summary...")}</div>
              ) : costGovernanceClosureQuery.isError ? (
                <div style={styles.errorText}>{ui("Unable to load cost governance closure summary.")}</div>
              ) : (
                <>
                  <div style={styles.summaryGrid}>
                    <StatCard title={ui("Closure Status")} value={ui(formatStatusLabel(costGovernanceClosureSummary?.closure_status))} subtitle={costGovernanceClosureSummary?.can_archive ? ui('Ready to archive') : ui('Keep open')} tone={costGovernanceClosureSummary?.can_archive ? 'good' : 'warn'} />
                    <StatCard title={ui("Blockers")} value={toNumber(costGovernanceClosureSummary?.totals.blockers)} subtitle={ui("Must be zero")} tone={toNumber(costGovernanceClosureSummary?.totals.blockers) > 0 ? 'bad' : 'good'} />
                    <StatCard title={ui("Archive Rows")} value={toNumber(costGovernanceClosureSummary?.totals.archive_rows)} subtitle={ui("Closure evidence rows")} />
                    <StatCard title={ui("Warnings")} value={toNumber(costGovernanceClosureSummary?.totals.warnings)} subtitle={ui("Follow-up visibility")} tone={toNumber(costGovernanceClosureSummary?.totals.warnings) > 0 ? 'warn' : 'good'} />
                  </div>

                  <div style={styles.riskList}>
                    {(costGovernanceClosureSummary?.closure_checklist ?? []).map((item) => (
                      <div key={item.key} style={styles.riskListItem}>
                        <div>
                          <div style={styles.rowTitle}>{item.label}</div>
                          <div style={styles.rowSubtle}>{item.detail}</div>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                    ))}
                  </div>

                  {(costGovernanceClosureSummary?.closure_guidance ?? []).length > 0 ? (
                    <ul style={styles.noteList}>
                      {(costGovernanceClosureSummary?.closure_guidance ?? []).map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>
              </>
            )}

    </>
  );
}
