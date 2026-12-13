import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {SourceReview, lineQuestion, matchesSource, sourcePath, documentPath, completeSourceAnswer} from './privateEvidenceSource';
import type {SourcePointer, SourceProof, SourceAnswer, SourceOpen, SourceFilter} from './privateEvidenceSource';
import { Link, useLocation, useNavigate } from 'react-router';
import { apiRequest, ApiError } from '../../lib/api';
import { getAccessToken, getCurrentTenantSessionId, getTenantObservabilityIdentity } from '../../lib/auth';
import { hasPermission, TENANT_PERMISSIONS, TENANT_PERMISSION_SNAPSHOT_EVENT } from '../../lib/permissions';
import { useAppTranslation } from '../../i18n/I18nContext';
import './TenantStockAgent.css';
import { dailyPlan, dailyRates, isDailyQuestion, sameProduct, type DailyScope, type Minimum } from './stockConsumption';
import { recoveryScope, readRecoveryPointers, rememberPending, markRecoverySaved, forgetRecovery, forgetSavedRecovery, clearStockAgentRecovery } from '../../lib/stockAgentRecovery';
import { stockAgentPageContext, uniquePagePosition, stockAgentProductLink, questionPositionIsStale, stockAgentContextKey, privateAgentMutationKey, freshAgentRequestKey, stockEvidenceMetrics, stockAgentMovementLink, validMovementRange, suggestStockAgentRead, guidedStockAgentLookup, validGuidedLookupTerm, suggestStockAgentFilters, explicitCommercialSupplier, stockAgentClarification, stockAgentFollowUpHint, stockAgentFollowUpTarget, stockAgentFollowUpClarification, stockAgentRelativeRange, stockAgentCompoundCommercial, stockAgentNewTargetPeriod, stockAgentExactReadTarget, naturalStockAgentPlan, naturalExactCandidates, naturalFollowUpPlan, naturalOperationalPlan, naturalOperationalReply, naturalProcurementPlan, type ProcurementAnchor, type OperationalClarification, type HistoryAnchor, type HistoryFilter, type CommercialFilter, type CommercialAnchor } from './stockAgentPageContext';

type ProcurementPeriod={from:string;through:string;as_of:string};
type ProcurementLocation={location:string;unit:string|null;on_hand:string|null;reserved:string|null;available:string|null;planning_free:string|null;minimum:string|null;gap_now:string|null;known_scheduled:string|null;uncertain_rows:number;undated_rows:number;overdue_rows:number;conditional_available:string|null;gap_after:string|null;shipments:{supplier:string;status:string;date:string|null;unit:string|null;remaining:string;timing:string}[]};
type ProcurementOrder={number:string;supplier:string;status:string;date:string|null;unit:string|null;ordered:string;received:string|null;remaining:string|null;approved_commitment:string|null};
type ProcurementAnswer={scope:'natural_procurement';period:ProcurementPeriod;status:'not_found_product'|'ambiguous_product'|'not_found_location'|'ambiguous_location'|'too_many_locations';product_name?:string;location?:string|null}|{scope:'natural_procurement';period:ProcurementPeriod;status:'ok';product_name:string;location:string|null;locations:ProcurementLocation[];orders:ProcurementOrder[];order_scope:'organization_all_open';known_approved:string|null;unknown_approved_rows:number;commitment_unit:string|null};
type LocalStockAnswer = {scope:'natural_stock'|'natural_replenishment';status:'not_found'|'ambiguous_product'|'ambiguous_location'|'no_position'|'too_many_locations'|'too_many_replenishment_locations';locations?:string[]} | {scope:'natural_stock'|'natural_replenishment';status:'ok';product_name:string;location:string|null;rows:{storage_location_name:string;unit:string;quantity:string;reserved:string;usable_free:string;minimum:string}[];totals:{unit:string;quantity:string;reserved:string;usable_free:string};need?:ReplenishmentEvidence['summary']&{as_of:string};multi_need?:{as_of:string;organization_known_approved_commitment:string|null;organization_incomparable_order_rows:number;locations:(Omit<ReplenishmentEvidence['summary'],'organization_known_approved_commitment'|'organization_incomparable_order_rows'>&{storage_location_name:string})[]}};
type PeriodConsumption={reversal_rows:number;other_adjustment_rows:number;reversal_by_unit:{unit:string;unit_source:string;quantity:string}[];matched_rows:number;unclassified_rows:number;inbound_rows:number;outbound_rows:number;no_change_rows:number;by_unit:{unit:string;unit_source:string;inbound:string;outbound:string;net:string}[]};
type OperationalTransferIdentity={product_id:string;storage_location_id:string;lines:{line_id:string;transfer_id:string;from_storage_location_id:string;to_storage_location_id:string}[]};
type OperationalSection={kind:string;columns:string[];rows:(string|number|boolean|null)[][];location:string|null;truncated:boolean;matched_rows?:number;unknown_unit_rows?:number;consumption?:PeriodConsumption;transfer_identity?:OperationalTransferIdentity};
type ResolvedHistory={start_date:string;end_date_exclusive:string;as_of:string;direction:'all'|'incoming'|'outgoing';status:'all'|'draft'|'executed'|'cancelled'};
type OperationalAnswer= ({scope:'natural_operational_read';operation:string;status:'ok';as_of:string;product:string|null;location:string|null;sections:OperationalSection[]}|{scope:'natural_operational_read';operation:string;status:'not_found'|'ambiguous_product'|'ambiguous_location'|'location_required'|'too_many_locations'|'not_found_product'|'not_found_location'|'too_many_records'|'position_missing'|'not_found_supplier'|'ambiguous_supplier'})&{history?:ResolvedHistory;commercial?:{status:CommercialFilter['commercial_status'];as_of:string;supplier?:string;from_date?:string;through_date?:string}};
type ProposalOperation=Operation|'location_shortages'|'catalog_and_orders'|'movement_and_transfers'|'stock_activity'|'procurement_window'|'clarify';
type ProposalStep={operation:ProposalOperation;question:string};
type NaturalProposal = {scope:'natural_question_proposal';operation:ProposalOperation|'read_sequence';question:string;steps?:ProposalStep[]};
type SequenceRead={step:ProposalStep;path:string;kind:'report'|'stock'|'procurement';history?:HistoryFilter;commercial?:CommercialFilter;product?:string;location?:string;period?:{from?:string;through?:string;period:string}};
type SequenceResult={read:SequenceRead;answer:OperationalAnswer|LocalStockAnswer|ProcurementAnswer};
type FocusActivityOperation='read_stock_movements'|'read_stock_transfers'|'movement_and_transfers'|'stock_activity';
type ActivitySnapshotReport=OperationalAnswer&{target_identity:{product_id:string;storage_location_id:string}};
async function readPeriodActivitySnapshot(operation:'read_stock_movements'|'stock_activity',product:string,location:string,start:string,end:string,previousStart:string,previousEnd:string){
  const params=new URLSearchParams({operation,product,location,period:'fixed',start_date:start,end_date_exclusive:end,reference_start_date:previousStart,reference_end_date_exclusive:previousEnd});
  return apiRequest<{scope:string;status:string;reports?:ActivitySnapshotReport[]}>(`${BASE}/natural-operations?${params}`);
}
function validPeriodSnapshotIdentity(snapshot:{scope:string;status:string;reports?:ActivitySnapshotReport[]}):snapshot is {scope:string;status:string;reports:[ActivitySnapshotReport,ActivitySnapshotReport]}{
  if(snapshot?.scope!=='period_activity_snapshot'||snapshot.status!=='ok'||!Array.isArray(snapshot.reports)||snapshot.reports.length!==2)return false;
  const [a,b]=snapshot.reports;
  if(a?.status!=='ok'||b?.status!=='ok'||a.as_of!==b.as_of)return false;
  const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  return uuid(a.target_identity?.product_id)&&uuid(a.target_identity?.storage_location_id)&&a.target_identity.product_id===b.target_identity?.product_id&&a.target_identity.storage_location_id===b.target_identity?.storage_location_id;
}
type FocusActivityDraft={operation:FocusActivityOperation;start:string;end:string};
type NaturalComparisonDraft={daily?:DailyScope;product:string;location:string;referenceLocation?:string;extraLocations?:string[];matrix?:boolean;start:string;end:string;previousStart:string;previousEnd:string;question:string;context:string;thread:Thread|null;identity:string;generation:number};
function consumptionComparisonIntent(q:string):boolean{
  return /^(?:(?:compare (?:recorded )?consumption|usporedi (?:evidentiranu )?potrošnju|usporedi (?:evidentiranu )?potrosnju)(?:\s|[?!.]|$)|(?:and |a )?(?:consumption comparison|usporedba potrošnje|usporedba potrosnje)(?:\s|[?!.]|$)|(?:current procurement for the same product and warehouse|aktualna nabava za isti proizvod i skladište|aktualna nabava za isti proizvod i skladiste|current procurement for (?:selected|reference) warehouse|aktualna nabava za (?:odabrano|referentno) skladi[šs]te)(?:[?!.]|$)|(?:current procurement for warehouse|aktualna nabava za skladi[šs]te)\s*:\s*)/iu.test(q.trim());
}
type ComparisonPeriods={start:string;end:string;previousStart:string;previousEnd:string};
type ConsumptionComparison={matrix?:{location:string;product:string;target:ActivitySnapshotReport['target_identity'];minimum:Minimum|null;asOf:string;selected:PeriodConsumption;previous:PeriodConsumption;activity?:OperationalAnswer}[];previous:PeriodConsumption;selected:PeriodConsumption;selectedLocation?:string;referenceLocation?:string;extra?:{location:string;consumption:PeriodConsumption;activity?:OperationalAnswer}[];activity?:{selected:OperationalAnswer;reference:OperationalAnswer}}&ComparisonPeriods;
function previousConsumptionStart(start:string,end:string):string|null{
  if(!validMovementRange(start,end))return null;
  const a=Date.parse(start+'T00:00:00Z'),b=Date.parse(end+'T00:00:00Z');
  const previous=new Date(a-(b-a)).toISOString().slice(0,10);
  return validMovementRange(previous,start)?previous:null;
}
type ShortageRow={product_name:string;storage_location_name:string;unit:string;quantity:string;minimum:string;shortage:string};
type DependentProductSummary={product:string;unit:string;shortage:string;locations:{name:string;shortage:string;open:string|null}[];approved:string|null};
type ConditionalNeed={supplier?:string;from_date?:string;through_date?:string;as_of:string;planning_free:string;minimum:string;gap_now:string;known_inbound:string|null;unknown_inbound_rows:number;gap_if_inbound:string|null};
type DependentScope={conditional_need?:'1';warehouse?:string;product?:string;supplier?:string;from_date?:string;through_date?:string};
type DependentAnswer={scope:'shortage_procurement';status:'too_many_positions'|'budget_exceeded'|'temporarily_unavailable'|'incomplete'|'warehouse_unresolved'|'product_unresolved'|'supplier_unresolved'}|{scope:'shortage_procurement';status:'ok';positions:(ShortageRow&{shipments:OperationalAnswer;conditional_need?:ConditionalNeed})[];orders:OperationalAnswer[]}&DependentScope;
type Selection = { product_id: string | null; storage_location_id: string | null };
type Position = Selection & { product_name: string; storage_location_name: string; sku?:string|null };
type Evidence = { found: boolean; position: (Position & { quantity_on_hand: string; unit: string; reserved_quantity?: string; projected_free_quantity?: string; usable_lot_quantity?: string; usable_free_quantity?: string; effective_min_quantity?: string }) | null };
type MovementEvidence = { target_labels?: {product_name:string;storage_location_name:string}; scope: 'latest_movements' | 'movement_range'; range?: {start_date:string;end_date_exclusive:string}; matched_rows?:number; limit: number; truncated: boolean; rows: {id:string;created_at:string;change:string;movement_kind:string;unit:string;unit_source:string}[]; summary:{inbound_rows:number;outbound_rows:number;no_change_rows:number;by_unit:{unit:string;unit_source:string;inbound:string;outbound:string;net:string}[]} };
type ShipmentFilter = {status:string;as_of:string;supplier_id?:string;from_date?:string;through_date?:string};
type SupplierOption = {supplier_id:string;supplier_name:string};
type ShipmentEvidence = {scope:'latest_shipment_lines'|'filtered_shipment_lines';filter?:ShipmentFilter;summary?:{matched_rows:number;open_rows:number;overdue_rows:number;undated_open_rows:number;unknown_unit_rows:number;by_unit:{unit:string;ordered:string;received:string;open_quantity:string;overdue_quantity:string}[]};limit:number;truncated:boolean;target_labels?:{product_name:string;storage_location_name:string};counts:{pending:number;partial:number;received:number};rows:{id:string;shipment_id:string;status:'pending'|'partial'|'received';delivery_date:string|null;supplier_name:string;supplier_id?:string;unit:string|null;overdue?:boolean;ordered:string;received:string;unreceived:string;open_quantity:string}[]};
type PurchaseOrderEvidence={scope:'purchase_order_lines';filter:ShipmentFilter;limit:number;product_name?:string;summary:{matched_rows:number;unknown_balance_rows:number;overdue_unknown_rows:number;by_unit:{unit:string;ordered:string;known_received:string|null;known_remaining:string|null;known_open_commitment:string|null;unknown_balance_rows:number}[]};rows:{id:string;purchase_order_id:string;po_number:string;status:string;expected_date:string|null;supplier_id:string;supplier_name:string;unit:string|null;ordered:string;received:string|null;remaining:string|null;open_commitment:string|null;overdue:boolean|null;links:{id:string;shipment_id:string;storage_location_id:string|null;storage_location_name:string|null;unit:string|null;received:string}[]}[]};
type ReplenishmentEvidence={scope:'replenishment_need';as_of:string;stock:NonNullable<Evidence['position']>;inbound:ShipmentEvidence;orders:PurchaseOrderEvidence;summary:{planning_free_quantity:string;minimum_gap_now:string;known_location_open_inbound:string|null;incomparable_inbound_rows:number;minimum_gap_if_inbound_arrives:string|null;organization_known_approved_commitment:string|null;organization_incomparable_order_rows:number}};
type WarehouseFilter={page:number;search:string;include_planning:boolean;priority?:string};
type SavedPlanning={run_id:string;status:string;created_at:string;items:{id:string;product_id:string;decision_status:string;unit:string|null;recommended_purchase_quantity:string|null;final_purchase_quantity:string|null;transfer_covered_quantity:string|null}[]};
type WarehouseEvidence={filter?:WarehouseFilter;has_more?:boolean;saved_planning?:SavedPlanning|null;scope:'warehouse_replenishment';as_of:string;storage_location_id:string;storage_location_name:string;position_limit:number;inbound_limit:number;positions_evaluated:number;inbound_rows:number;counts:Record<string,number>;rows:(Omit<NonNullable<Evidence['position']>,'storage_location_id'|'storage_location_name'>&{planning_free_quantity:string;minimum_gap_now:string;known_location_open_inbound:string|null;minimum_gap_if_inbound_arrives:string|null;incomparable_inbound_rows:number;priority:string;open_rows:number;overdue_rows:number;undated_open_rows:number;contributors:{id:string;shipment_id:string;supplier_id:string}[]})[]};
type TransferFilter={direction:string;status:string;start_date?:string;end_date_exclusive?:string};
type TransferEvidence={scope:'stock_transfer_lines';filter:TransferFilter;stock:{product_id:string;storage_location_id:string;product_name:string;storage_location_name:string;unit:string;planning_free_quantity:string;minimum_gap_now:string};rows:{id:string;transfer_id:string;direction:string;status:string;quantity:string;unit:string|null;from_location_name:string|null;to_location_name:string|null;from_storage_location_id:string;to_storage_location_id:string;created_at:string;executed_at:string|null;cancelled_at:string|null}[];summary:{matched_rows:number;unknown_unit_rows:number;groups:{direction:string;status:string;unit:string;quantity:string;rows:number}[]};reconciliation:string};
type CatalogProduct={id:string;name:string;sku:string|null;unit:string;category:string|null};
type CatalogEvidence={scope:'product_procurement_context';product:CatalogProduct;related_products:(CatalogProduct&{relation:'parent'|'variant'})[];supplier_catalog:{id:string;supplier_id:string;supplier_name:string;active:boolean;preferred:boolean;lead_time_days:number;min_order_quantity:string}[];legacy_supplier:{supplier_id:string;supplier_name:string;allowed:boolean;source:string|null}|null;stock:{product_id:string;storage_location_id:string;storage_location_name:string;unit:string;planning_free_quantity:string;minimum_gap_now:string}|null;interpretation:string};
type Operation = 'read_stock_position' | 'read_stock_movements' | 'read_shipment_lines' | 'read_purchase_order_lines' | 'read_replenishment_need' | 'read_warehouse_replenishment' | 'read_stock_transfers' | 'read_product_procurement_context';
// Only existing exact-target read operations are offered as a fresh draft.
// Never widen a warehouse row or position to an organization-wide order.
const detailReads = [
  {id:'read_stock_position', en:'Current stock', hr:'Trenutna zaliha'},
  {id:'read_stock_movements', en:'Stock movements', hr:'Kretanja zaliha'},
  {id:'read_shipment_lines', en:'Shipments', hr:'Pošiljke'},
  {id:'read_replenishment_need', en:'Replenishment need', hr:'Potreba za nabavom'},
  {id:'read_stock_transfers', en:'Stock transfers', hr:'Transferi zaliha'},
  {id:'read_product_procurement_context', en:'Supplier catalog', hr:'Katalog dobavljača'},
  {id:'read_purchase_order_lines', en:'Purchase orders', hr:'Narudžbenice'},
] as const;
type DetailRead = typeof detailReads[number]['id'];
type DetailActions = {operations:readonly Operation[]; disabled:boolean; prepare:(productId:string,next:DetailRead,supplierId?:string)=>void};
const exactDetailId=(id:unknown):id is string=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
type Turn = { operation?: Operation; created_at: string; historical: true; unavailable?: boolean; question?: string; selection?: Selection; evidence?: Evidence | MovementEvidence | ShipmentEvidence | PurchaseOrderEvidence | ReplenishmentEvidence | WarehouseEvidence | TransferEvidence | CatalogEvidence };
type Summary = { id: string; version: number; created_at: string; updated_at: string };
type Thread = Summary & { turns: Turn[] };
type RequestStatus = 'in_progress' | 'cancelling' | 'committing' | 'cancelled' | 'failed' | 'not_confirmed';
const BASE = '/stock-agent';
// A recorded result is a target hint, never a new authority or live balance.
// Position and organization-wide product targets are deliberately distinct.
function recordedDetailTarget(turn:Turn):Position|null {
  const selection=turn.selection,evidence=turn.evidence,op=turn.operation??'read_stock_position';
  if(turn.unavailable||!selection||!evidence||!stockAgentExactReadTarget(op,selection))return null;
  const exact=(p:Position)=>p.product_id===selection.product_id&&p.storage_location_id===selection.storage_location_id?{...selectedIds(p),product_name:p.product_name,storage_location_name:p.storage_location_name}:null;
  if(op==='read_stock_position'&&'found' in evidence)return evidence.found&&evidence.position?exact(evidence.position):null;
  if(!('scope' in evidence))return null;
  if(op==='read_stock_movements'&&(evidence.scope==='latest_movements'||evidence.scope==='movement_range')||op==='read_shipment_lines'&&(evidence.scope==='latest_shipment_lines'||evidence.scope==='filtered_shipment_lines')){
    const labels=evidence.target_labels;
    return labels?{...selectedIds(selection),...labels}:null;
  }
  if(op==='read_stock_transfers'&&evidence.scope==='stock_transfer_lines')return exact(evidence.stock);
  if(op==='read_product_procurement_context'&&evidence.scope==='product_procurement_context'&&evidence.product.id===selection.product_id){
    if(selection.storage_location_id===null)return evidence.stock===null?{...selectedIds(selection),product_name:evidence.product.name,storage_location_name:''}:null;
    const stock=evidence.stock;
    return stock?exact({...stock,product_name:evidence.product.name}):null;
  }
  if(op==='read_purchase_order_lines'&&evidence.scope==='purchase_order_lines'&&selection.storage_location_id===null&&evidence.product_name)
    return {...selectedIds(selection),product_name:evidence.product_name,storage_location_name:''};
  return null;
}
// Simple refresh is an explicit new exact-target read, never a cached answer.
function simpleRefreshTarget(turn:Turn):Position|null {
  const op=turn.operation??'read_stock_position',e=turn.evidence;
  if(!e||turn.unavailable||!stockAgentExactReadTarget(op,turn.selection))return null;
  if(op==='read_replenishment_need'&&'scope' in e&&e.scope==='replenishment_need'){
    const p=e.stock;
    return p.product_id===turn.selection?.product_id&&p.storage_location_id===turn.selection?.storage_location_id&&p.product_name&&p.storage_location_name?p:null;
  }
  if(op==='read_stock_position'||op==='read_product_procurement_context'||op==='read_shipment_lines'&&'scope' in e&&e.scope==='latest_shipment_lines')return recordedDetailTarget(turn);
  return null;
}
// Exact decimal arithmetic, with the same bounded input contract as stockEvidenceMetrics.
function recordedDelta(before:string,after:string):string {
  const scale=Math.max(before.split('.')[1]?.length??0,after.split('.')[1]?.length??0);
  const scaled=(v:string)=>{const [whole,fraction='']=v.replace(/^-/,'').split('.');return BigInt(whole+fraction.padEnd(scale,'0'))*(v.startsWith('-')?BigInt(-1):BigInt(1));};
  const delta=scaled(after)-scaled(before),digits=(delta<BigInt(0)?-delta:delta).toString().padStart(scale+1,'0');
  const value=scale?digits.slice(0,-scale)+(digits.slice(-scale).replace(/0+$/,'')?'.'+digits.slice(-scale).replace(/0+$/,''):''):digits;
  return (delta<BigInt(0)?'-':delta>BigInt(0)?'+':'')+value;
}
function comparableStock(turn:Turn){
  if((turn.operation??'read_stock_position')!=='read_stock_position'||!recordedDetailTarget(turn)||!turn.evidence||!('found' in turn.evidence))return null;
  const p=turn.evidence.position;
  return p&&typeof p.unit==='string'&&p.unit.trim()&&Number.isFinite(Date.parse(turn.created_at))?p:null;
}
function recordedStockComparison(turn:Turn,prior:Turn[]){
  const current=comparableStock(turn);if(!current)return null;
  // Use only the most recent prior visible exact-position stock read. Do not skip
  // a changed unit and misleadingly compare to an older compatible observation.
  for(let i=prior.length-1;i>=0;i--){const previous=prior[i],p=comparableStock(previous);
    if(!p||p.product_id!==current.product_id||p.storage_location_id!==current.storage_location_id)continue;
    if(p.unit!==current.unit||Date.parse(previous.created_at)>Date.parse(turn.created_at))return null;
    const before=stockEvidenceMetrics(p),after=stockEvidenceMetrics(current);
    const rows=after.flatMap(metric=>{const old=before.find(x=>x.key===metric.key);return old?[{...metric,before:old.value,delta:recordedDelta(old.value,metric.value)}]:[];});
    return rows.length?{previous:previous.created_at,current:turn.created_at,unit:current.unit,rows}:null;
  }
  return null;
}
// Compare only visible, separately recorded replenishment scenarios for one exact position.
// A conditional gap is never assumed to be zero and organization commitments are not added.
function comparableNeed(turn:Turn):ReplenishmentEvidence|null {
  const e=turn.evidence;
  if(turn.operation!=='read_replenishment_need'||!e||!('scope' in e)||e.scope!=='replenishment_need'||!simpleRefreshTarget(turn))return null;
  return e;
}
function validRecordedDecimal(value:unknown):value is string {
  return typeof value==='string'&&value.length<=64&&/^-?\d+(?:\.\d+)?$/.test(value);
}
function recordedNeedComparison(turn:Turn,prior:Turn[]){
  const current=comparableNeed(turn);if(!current||!current.summary||!shipmentDateValid(current.as_of)||!current.stock.unit?.trim()||!Number.isFinite(Date.parse(turn.created_at)))return null;
  const fields=[
    ['planning_free_quantity','Conservative free for planning','Konzervativno raspoloživo za planiranje'],
    ['minimum_gap_now','Minimum gap now','Manjak do minimuma sada'],
    ['known_location_open_inbound','Known assigned open inbound (subtotal)','Poznate dodijeljene otvorene isporuke (međuzbroj)'],
    ['minimum_gap_if_inbound_arrives','Conditional gap if inbound arrives','Uvjetni manjak ako isporuke stignu'],
    ['organization_known_approved_commitment','Organization approved commitment (separate subtotal)','Odobrena obveza organizacije (zaseban međuzbroj)'],
  ] as const;
  for(let i=prior.length-1;i>=0;i--){const previous=prior[i],old=comparableNeed(previous);
    if(!old||old.stock.product_id!==current.stock.product_id||old.stock.storage_location_id!==current.stock.storage_location_id)continue;
    if(!old.summary||old.stock.unit!==current.stock.unit||!shipmentDateValid(old.as_of)||!Number.isFinite(Date.parse(previous.created_at))||Date.parse(previous.created_at)>Date.parse(turn.created_at))return null;
    // Legacy summaries initialized all-unknown groups to zero. Apply the
    // same evidence rule here as in the private result itself.
    const metric=(e:ReplenishmentEvidence,k:typeof fields[number][0])=>{
      const s=e.summary;
      if(k==='known_location_open_inbound'&&s.incomparable_inbound_rows>0&&s.incomparable_inbound_rows===e.inbound?.rows?.length)return null;
      if(k==='organization_known_approved_commitment'&&s.organization_incomparable_order_rows>0&&s.organization_incomparable_order_rows===e.orders?.rows?.length)return null;
      return s[k];
    };
    const rows=fields.flatMap(([key,en,hr])=>{const before=metric(old,key),value=metric(current,key);return validRecordedDecimal(before)&&validRecordedDecimal(value)?[{key,en,hr,before,value,delta:recordedDelta(before,value)}]:[];});
    const unknown=(key:'incomparable_inbound_rows'|'organization_incomparable_order_rows')=>{
      const a=old.summary[key],b=current.summary[key];return Number.isSafeInteger(a)&&a>=0&&Number.isSafeInteger(b)&&b>=0?{before:a,after:b}:null;
    };
    return rows.length?{previous:previous.created_at,current:turn.created_at,previousAsOf:old.as_of,currentAsOf:current.as_of,unit:current.stock.unit,rows,inboundUnknown:unknown('incomparable_inbound_rows'),orderUnknown:unknown('organization_incomparable_order_rows')}:null;
  }
  return null;
}
// Only explicit refresh actions may carry recorded commercial filters forward.
function recordedCommercialFilter(turn:Turn):ShipmentFilter|null {
  const e=turn.evidence;
  if(!e||!('scope' in e)||!recordedDetailTarget(turn))return null;
  const purchase=turn.operation==='read_purchase_order_lines'&&e.scope==='purchase_order_lines';
  if(!purchase&&!(turn.operation==='read_shipment_lines'&&e.scope==='filtered_shipment_lines'))return null;
  if(e.scope!=='purchase_order_lines'&&e.scope!=='filtered_shipment_lines')return null;
  const f=e.filter;
  const allowed=purchase?['all','open','overdue','draft','submitted','approved','completed','cancelled']:['all','open','overdue','pending','partial','received'];
  if(!f||!allowed.includes(f.status)||!shipmentDateValid(f.as_of)|| (f.supplier_id!==undefined&&(typeof f.supplier_id!=='string'||!exactDetailId(f.supplier_id)))||(f.from_date!==undefined&&!shipmentDateValid(f.from_date))||(f.through_date!==undefined&&!shipmentDateValid(f.through_date))||(f.from_date&&f.through_date&&f.from_date>f.through_date))return null;
  return f;
}
// Explicit inventory refresh retains only validated filter values, never old balances.
function recordedInventoryFilter(turn:Turn):TransferFilter|null {
  const e=turn.evidence;
  if(!e||!('scope' in e)||!recordedDetailTarget(turn))return null;
  if(turn.operation==='read_stock_movements'){
    if(e.scope==='latest_movements')return {direction:'all',status:'all'};
    if(e.scope==='movement_range'&&e.range&&validMovementRange(e.range.start_date,e.range.end_date_exclusive))return {direction:'all',status:'all',...e.range};
  }
  if(turn.operation==='read_stock_transfers'&&e.scope==='stock_transfer_lines'){
    const f=e.filter;
    if(f&&['all','incoming','outgoing'].includes(f.direction)&&['all','draft','executed','cancelled'].includes(f.status)&&((f.start_date===undefined&&f.end_date_exclusive===undefined)||(typeof f.start_date==='string'&&typeof f.end_date_exclusive==='string'&&validMovementRange(f.start_date,f.end_date_exclusive))))return f;
  }
  return null;
}
function actorKey(): string {
  const identity = getTenantObservabilityIdentity(getAccessToken());
  const session = getCurrentTenantSessionId();
  if (!identity?.tenantId || !identity.userId || identity.supportSession || !session || !hasPermission(TENANT_PERMISSIONS.STOCK_READ)) return '';
  return `${identity.tenantId}:${identity.userId}:${session}`;
}
function shipmentDateValid(v:string){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v.slice(0,4)!=='0000'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;}
function shipmentPermission(){return hasPermission(TENANT_PERMISSIONS.SHIPMENTS_READ)&&hasPermission(TENANT_PERMISSIONS.SHIPMENT_ITEMS_READ);}
function purchaseOrderPermission(){return shipmentPermission()&&hasPermission(TENANT_PERMISSIONS.PURCHASE_ORDERS_READ);}
function catalogPermission(){return [TENANT_PERMISSIONS.PRODUCTS_READ,TENANT_PERMISSIONS.SUPPLIERS_READ,TENANT_PERMISSIONS.SUPPLIER_CATALOG_READ].every(p=>hasPermission(p));}
function selectionKey(p: Selection) { return `${p.product_id}:${p.storage_location_id}`; }
function selectedIds(p: Selection): Selection { return { product_id: p.product_id, storage_location_id: p.storage_location_id }; }

// Mounted only in the tenant protected route. A feature-off response or access
// change destroys the panel and all in-memory conversation state. No browser
// storage or global query cache is used for private history; only opaque
// session-scoped request correlation is stored for interrupted delivery.
export function TenantStockAgent({ pilotSetupRequested = false, onClosePilotSetup }: { pilotSetupRequested?: boolean; onClosePilotSetup?: () => void } = {}) {
  const { pathname, search } = useLocation();
  const [, refresh] = useState(0);
  useEffect(() => {
    const changed = () => refresh(x => x + 1);
    window.addEventListener(TENANT_PERMISSION_SNAPSHOT_EVENT, changed);
    window.addEventListener('storage', changed);
    window.addEventListener('focus', changed);
    return () => {
      window.removeEventListener(TENANT_PERMISSION_SNAPSHOT_EVENT, changed);
      window.removeEventListener('storage', changed);
      window.removeEventListener('focus', changed);
    };
  }, []);
  const identity = actorKey();
  if (pilotSetupRequested || new URLSearchParams(search).get('agentPilotSetup') === '1') {
    // An explicitly requested setup must not silently disappear when a local
    // session or permission prerequisite is missing. No selector is disclosed
    // and no agent API is called until actorKey passes the existing gate.
    const onClose = pilotSetupRequested ? onClosePilotSetup : undefined;
    return identity ? <StockAgentPilotSetup key={identity} identity={identity} onClose={onClose} /> : <StockAgentPilotBlocked onClose={onClose} />;
  }
  if (!identity) return null;
  const movementAllowed = hasPermission(TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ);
  return <StockAgentAvailability key={`${identity}:${movementAllowed}:${shipmentPermission()}:${purchaseOrderPermission()}:${hasPermission(TENANT_PERMISSIONS.STOCK_TRANSFERS_READ)}:${catalogPermission()}:${hasPermission(TENANT_PERMISSIONS.INSIGHTS_READ)}`} purchaseAllowed={purchaseOrderPermission()} shipmentAllowed={shipmentPermission()} movementAllowed={movementAllowed} identity={identity} pathname={pathname} pageContext={stockAgentPageContext(pathname, search)} />;
}

// This is an informational state only, not a way to enable or authorize the agent.
function StockAgentPilotBlocked({ onClose }: { onClose?: () => void } = {}) {
  const { locale } = useAppTranslation();
  const hr = locale === 'hr-HR';
  const current = getTenantObservabilityIdentity(getAccessToken());
  const message = current?.supportSession
    ? (hr ? 'Test nije dostupan u sesiji podrške.' : 'Pilot setup is unavailable in a support session.')
    : !current?.tenantId || !current.userId || !getCurrentTenantSessionId()
      ? (hr ? 'Nije potvrđena aktivna korisnička sesija.' : 'An active tenant session could not be verified.')
      : (hr ? 'Nije potvrđena dozvola za čitanje zaliha (stock.read).' : 'Stock read permission (stock.read) could not be verified.');
  return <aside className="sm-agent-root" style={{zIndex: 1500}} aria-label={hr?'Priprema testnog računa':'Pilot account setup'}>
    <div className="sm-agent-panel"><div className="sm-agent-header"><h2>{hr?'Testni račun agenta':'Agent pilot account'}</h2>{onClose?<button type="button" onClick={onClose} aria-label={hr?'Zatvori pripremu testnog računa':'Close pilot setup'}>×</button>:null}</div>
      <div className="sm-agent-content"><p role="status">{message}</p></div>
    </div>
  </aside>;
}

// Explicit setup view; displays only the current authenticated account selector.
// This value is not a token, credential or authority. The server independently
// resolves identity, permissions and the configured selector on every request.
function StockAgentPilotSetup({ identity, onClose }: { identity: string; onClose?: () => void }) {
  const { locale } = useAppTranslation();
  const hr = locale === 'hr-HR';
  const [account, setAccount] = useState('');
  const [pilotStatus, setPilotStatus] = useState<string>('unknown');
  const [checkCount, setCheckCount] = useState(0);
  const [status, setStatus] = useState<'loading'|'ready'|'error'|'unauthorized'|'missing'|'unavailable'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void apiRequest<{ enabled: boolean; pilot_account?: string; pilot_status?: string }>(`${BASE}/capabilities?pilot_setup=1`, { signal: controller.signal }).then(result => {
      if (!active || actorKey() !== identity) return;
      const parts = result.pilot_account?.split(':') ?? [];
      const current = identity.split(':');
      if (parts.length !== 2 || !parts.every(exactDetailId) || parts.some((p,i) => p.toLowerCase() !== current[i]?.toLowerCase())) { setStatus('error'); return; }
      const reported = result.pilot_status;
      const verified = result.enabled === true
        ? (reported === 'enabled' || reported === 'global_enabled' ? reported : 'enabled_unverified_scope')
        : (reported === 'not_configured' || reported === 'invalid' || reported === 'account_mismatch' ? reported : 'disabled_unknown');
      setPilotStatus(verified); setAccount(parts.join(':')); setStatus('ready');
    }).catch(error => {
      if (!active || actorKey() !== identity) return;
      if (error instanceof ApiError) {
        if (error.status === 401 || error.status === 403) { setStatus('unauthorized'); return; }
        if (error.status === 404 || error.status === 405) { setStatus('missing'); return; }
        if (error.status === 0 || error.status >= 500) { setStatus('unavailable'); return; }
      }
      setStatus('error');
    });
    return () => { active = false; controller.abort(); };
  }, [identity, checkCount]);
  if (actorKey() !== identity) return null;
  const message = status === 'loading' ? (hr?'Učitavanje…':'Loading…')
    : status === 'unauthorized' ? (hr?'Backend nije potvrdio pristup ovom računu (401/403).':'The backend did not authorize this account (401/403).')
    : status === 'missing' ? (hr?'Backend ruta agenta nije pronađena (404/405).':'The agent backend route was not found (404/405).')
    : status === 'unavailable' ? (hr?'Backend trenutačno nije dostupan za provjeru računa.':'The backend is currently unavailable for account verification.')
    : (hr?'Račun nije potvrđen.':'Account could not be verified.');
  const pilotMessage = pilotStatus === 'enabled' ? (hr?'Agent je uključen samo za ovaj testni račun.':'The agent is enabled only for this pilot account.')
    : pilotStatus === 'not_configured' ? (hr?'Backend ne vidi postavku AI_AGENT_PILOT_ACCOUNT. Provjeri Environment na Inventory backend servisu u Renderu.':'The backend does not see AI_AGENT_PILOT_ACCOUNT. Check Environment on the Inventory backend service in Render.')
    : pilotStatus === 'invalid' ? (hr?'Render postavka nije valjana. Kopiraj cijeli kod iz polja, bez razmaka ili navodnika.':'The Render setting is invalid. Copy the entire code from the field, without spaces or quotes.')
    : pilotStatus === 'account_mismatch' ? (hr?'Render postavka ne odgovara ovom računu. Zamijeni je cijelim kodom iz polja.':'The Render setting does not match this account. Replace it with the entire code from the field.')
    : pilotStatus === 'global_enabled' ? (hr?'Agent je uključen globalno, a ne samo za ovaj testni račun. Zaustavi test i provjeri globalne postavke.':'The agent is globally enabled, not restricted to this pilot account. Stop the test and check global settings.')
    : pilotStatus === 'enabled_unverified_scope' ? (hr?'Backend javlja da je agent uključen, ali ograničenje na testni račun nije potvrđeno.':'The backend reports enabled, but pilot scope is not confirmed.')
    : (hr?'Agent nije uključen za ovaj račun. Backend nije dostavio razlog.':'The agent is disabled for this account. The backend did not supply a reason.');
  return <aside className="sm-agent-root" style={{zIndex: 1500}} aria-label={hr?'Priprema testnog računa':'Pilot account setup'}>
    <div className="sm-agent-panel"><div className="sm-agent-header"><h2>{hr?'Testni račun agenta':'Agent pilot account'}</h2>{onClose?<button type="button" onClick={onClose} aria-label={hr?'Zatvori pripremu testnog računa':'Close pilot setup'}>×</button>:null}</div>
      <div className="sm-agent-content">
        <p>{hr?'Vrijednost postavke AI_AGENT_PILOT_ACCOUNT na Renderu. Ovo nije lozinka ni pristupni token.':'Value for AI_AGENT_PILOT_ACCOUNT on Render. This is not a password or access token.'}</p>
        {status==='ready'?<input aria-label="AI_AGENT_PILOT_ACCOUNT" readOnly value={account} onFocus={event=>event.currentTarget.select()} />:<p role="status">{message}</p>}
        {status==='ready' && <p role="status">{pilotMessage}</p>}
        <div className="sm-agent-row">
          <button type="button" disabled={status==='loading'} onClick={()=>{setStatus('loading');setPilotStatus('unknown');setAccount('');setCheckCount(n=>n+1);}}>{hr?'Provjeri aktivaciju':'Check activation'}</button>
          {status==='ready' && pilotStatus==='enabled' && onClose && <button type="button" onClick={onClose}>{hr?'Nastavi do asistenta':'Continue to assistant'}</button>}
        </div>
        <small>{onClose?(hr?'Za povratak zatvori ovaj prozor.':'Close this panel to return.'):(hr?'Za povratak ukloni agentPilotSetup=1 iz adrese ili otvori drugu stranicu.':'To return, remove agentPilotSetup=1 from the address or navigate to another page.')}</small>
      </div>
    </div>
  </aside>;
}

function StockAgentAvailability({ identity, pathname, pageContext, movementAllowed, shipmentAllowed, purchaseAllowed }: { identity: string; pathname: string; pageContext: string; movementAllowed: boolean; shipmentAllowed: boolean; purchaseAllowed?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  const [orderAccess,setOrderAccess]=useState(false);
  useEffect(() => {
    let cancelled = false;
    let generation = 0;
    const controller = new AbortController();
    const check = () => {
      const current = ++generation;
      void apiRequest<{ enabled: boolean;purchase_orders_allowed?:boolean }>(`${BASE}/capabilities?order_access=1`, { signal: controller.signal }).then(result => {
        if (!cancelled && current === generation && actorKey() === identity) {
          if (result.enabled !== true) clearStockAgentRecovery();
          setOrderAccess(result.purchase_orders_allowed===true);
          setEnabled(result.enabled === true);
        }
      }).catch(reason => {
        if (!cancelled && current === generation && actorKey() === identity) {
          if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403 || reason.code === 'AGENT_CONVERSATION_DISABLED')) clearStockAgentRecovery();
          setEnabled(false);
        }
      });
    };
    check();
    window.addEventListener('focus', check);
    window.addEventListener(TENANT_PERMISSION_SNAPSHOT_EVENT, check);
    return () => {
      cancelled = true;
      controller.abort();
      window.removeEventListener('focus', check);
      window.removeEventListener(TENANT_PERMISSION_SNAPSHOT_EVENT, check);
    };
  }, [identity, pathname]);
  // Unmounting the session discards private data and ignores outstanding results.
  return enabled ? <StockAgentSession key={String(orderAccess)} orderAccess={orderAccess} purchaseAllowed={purchaseAllowed&&orderAccess} shipmentAllowed={shipmentAllowed} movementAllowed={movementAllowed} identity={identity} pathname={pathname} pageContext={pageContext} onUnavailable={() => setEnabled(false)} /> : null;
}

function StockAgentSession({ identity, pathname, pageContext, onUnavailable, movementAllowed, shipmentAllowed, purchaseAllowed, orderAccess=true }: { orderAccess?:boolean; identity: string; pathname: string; pageContext: string; onUnavailable: () => void; movementAllowed: boolean; shipmentAllowed: boolean; purchaseAllowed?: boolean }) {
  const { locale } = useAppTranslation();
  const hr = locale === 'hr-HR';
  const tr = (en: string, cro: string) => hr ? cro : en;
  const [opened, setOpened] = useState(false);
  const [list, setList] = useState<Summary[]>([]);
  const navigate=useNavigate();
  const queryClient=useQueryClient();
  const routeKey=useLocation().key;
  const currentRoute=useRef(routeKey);currentRoute.current=routeKey;
  const returnSource=useRef<SourcePointer|null>(null);
  const [sourceFocus,setSourceFocus]=useState<{pointer:SourcePointer;thread:Thread;selected:SourceFilter|null}|null>(null);
  const [sourceAnswer,setSourceAnswer]=useState<SourceAnswer|null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [query, setQuery] = useState('');
  const currentQuery = useRef(query);
  currentQuery.current = query;
  const [positions, setPositions] = useState<Position[]>([]);
  const [catalogSuppliers,setCatalogSuppliers]=useState<SupplierOption[]>([]);
  const [catalogSupplier,setCatalogSupplier]=useState('');
  const [selection, setSelection] = useState<Position | null>(null);
  const [reuse, setReuse] = useState(false);
  const [reuseReview,setReuseReview]=useState<string|null>(null);
  const [positionContext, setPositionContext] = useState<string | null>(null);
  const contextKey = stockAgentContextKey(pathname, pageContext);
  const currentContext = useRef(contextKey);
  useEffect(() => {
    currentContext.current = contextKey;
    if (positionContext !== null && positionContext !== contextKey) {
      setPositions([]); setSelection(null); setPositionContext(null); setConfirmed(false);
    }
  }, [contextKey, positionContext]);
  const pageSelectionStale = positionContext !== null && positionContext !== contextKey;
  const [question, setQuestion] = useState('');
  const [naturalMessage,setNaturalMessage]=useState('');
  const [shortageAnswer,setShortageAnswer]=useState<{question:string;context:string;rows:{product_name:string;storage_location_name:string;unit:string;quantity:string;minimum:string;shortage:string}[];truncated:boolean}|null>(null);
  const [naturalClarification,setNaturalClarification]=useState(false);
  const [procurementResult,setProcurementResult]=useState<{answer:ProcurementAnswer;question:string;context:string;thread:Thread|null;identity:string}|null>(null);
  const procurementAnswer=procurementResult?.question===question.trim()&&procurementResult.context===contextKey&&procurementResult.thread===thread&&procurementResult.identity===identity?procurementResult.answer:null;
  const [naturalStockResult,setNaturalStockAnswer]=useState<{answer:LocalStockAnswer;question:string;context:string;thread:Thread|null}|null>(null);
  const [naturalProposalResult,setNaturalProposal]=useState<{proposal:NaturalProposal;question:string;context:string;thread:Thread|null;identity:string;generation:number;local?:boolean}|null>(null);
  const [sequenceResult,setSequenceResult]=useState<{answers:SequenceResult[];shortages?:ShortageRow[];productSummary?:DependentProductSummary[];conditionalNeeds?:{product:string;location:string;unit:string;need:ConditionalNeed}[];dependentScope?:DependentScope;question:string;context:string;thread:Thread|null;identity:string;permissions:string}|null>(null);
  const [reportPages,setReportPages]=useState({summary:0,positions:0,documents:0});
  const [criticalOrder,setCriticalOrder]=useState(false);
  const [documentFocus,setDocumentFocus]=useState<ShortageRow|null>(null);
  const activeDocumentFocus=useRef<ShortageRow|null>(null);
  const [focusActivity,setFocusActivity]=useState<FocusActivityDraft|null>(null);
  const focusActivityRef=useRef<FocusActivityDraft|null>(null);
  const [focusActivityAnswer,setFocusActivityAnswer]=useState<OperationalAnswer|null>(null);
  const [consumptionComparison,setConsumptionComparison]=useState<ConsumptionComparison|null>(null);
  const resetFocusActivity=()=>{focusActivityRef.current=null;setFocusActivity(null);setFocusActivityAnswer(null);setConsumptionComparison(null);};
  const sequenceGeneration=useRef(0);
  // Only a fully validated local result can establish a transient scope. Never retain evidence or IDs.
  const dependentAnchor=useRef<{scope:DependentScope;context:string;thread:Thread|null;identity:string;permissions:string}|null>(null);
  const dependentIntent=useRef<string|null>(null);
  const [naturalComparisonDraft,setNaturalComparisonDraft]=useState<NaturalComparisonDraft|null>(null);
  const naturalComparisonRef=useRef<NaturalComparisonDraft|null>(null);
  const [naturalComparisonResult,setNaturalComparisonResult]=useState<ConsumptionComparison|null>(null);
  const dependentOnly=isDailyQuestion(question)||!!naturalComparisonDraft?.daily||consumptionComparisonIntent(question)||conditionalShortageSuffix(question.trim())||dependentIntent.current===question.trim()||dependentShortageQuestion(question.trim())!==null||dependentShortageFollowUp(question.trim(),null)!==null;
  const [dependentReviewState,setDependentReview]=useState<{question:string;context:string;thread:Thread|null;identity:string;generation:number}&DependentScope|null>(null);
  const dependentReview=dependentReviewState?.question===question.trim()&&dependentReviewState.context===contextKey&&dependentReviewState.thread===thread&&dependentReviewState.identity===identity&&dependentReviewState.generation===sequenceGeneration.current?dependentReviewState:null;
  const [operationalResult,setOperationalResult]=useState<{answer:OperationalAnswer;question:string;context:string;thread:Thread|null;identity:string}|null>(null);
  const operationalAnswer=operationalResult?.question===question.trim()&&operationalResult.context===contextKey&&operationalResult.thread===thread&&operationalResult.identity===identity?operationalResult.answer:null;
  const naturalStockAnswer=naturalStockResult?.question===question.trim()&&naturalStockResult.context===contextKey&&naturalStockResult.thread===thread?naturalStockResult.answer:null;
  const naturalProposal=naturalProposalResult?.question===question.trim()&&naturalProposalResult.context===contextKey&&naturalProposalResult.thread===thread&&naturalProposalResult.identity===identity&&naturalProposalResult.generation===sequenceGeneration.current?naturalProposalResult.proposal:null;
  const localAnchor=useRef<{daily?:DailyScope;product:string;location?:string;procurement?:ProcurementAnchor;history?:HistoryAnchor;comparison?:true;comparisonPeriods?:ComparisonPeriods;referenceLocation?:string;extraLocations?:string[];matrix?:boolean;commercial?:CommercialAnchor;shipment?:{filter:CommercialFilter;pending?:boolean};context:string;thread:Thread|null;identity:string}|null>(null);
  const pendingOperational=useRef<(OperationalClarification&{context:string;thread:Thread|null;identity:string})|null>(null);
  const approvedProposal=useRef<{question:string;context:string;thread:Thread|null;identity:string}|null>(null);
  const clearNaturalExtras=()=>{naturalComparisonRef.current=null;setNaturalComparisonDraft(null);setNaturalComparisonResult(null);resetFocusActivity();sequenceGeneration.current++;setCriticalOrder(false);activeDocumentFocus.current=null;setDocumentFocus(null);setReportPages({summary:0,positions:0,documents:0});setDependentReview(null);setSequenceResult(null);setProcurementResult(null);setOperationalResult(null);setNaturalStockAnswer(null);setNaturalProposal(null);};
  const currentQuestion = useRef(question);
  currentQuestion.current = question;
  const [questionSource, setQuestionSource] = useState<string | null>(null);
  const questionSelectionStale = questionPositionIsStale(questionSource, question);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmedScope,setConfirmedScope]=useState<string|null>(null);
  const [operation, setOperation] = useState<Operation>('read_stock_position');
  const currentOperation=useRef(operation); currentOperation.current=operation;
  const [scopeReview,setScopeReview]=useState<string|null>(null);
  const [detailDraft,setDetailDraft]=useState(false);
  const refreshStatusOnPurchaseChange=useRef<string|null>(null);
  const draftInput=useRef<HTMLTextAreaElement>(null);
  const [filterSource,setFilterSource]=useState<{question:string;operation:Operation}|null>(null);
  const [shipmentMode,setShipmentMode]=useState('latest');
  const [shipmentStatus,setShipmentStatus]=useState('all');
  const [shipmentAsOf,setShipmentAsOf]=useState('');
  const [shipmentFrom,setShipmentFrom]=useState('');
  const [shipmentThrough,setShipmentThrough]=useState('');
  const [shipmentSupplier,setShipmentSupplier]=useState('');
  const [supplierSearch,setSupplierSearch]=useState('');
  const latestSupplierSearch=useRef('');latestSupplierSearch.current=supplierSearch;
  const supplierSearchInvalid=!!supplierSearch.trim()&&(supplierSearch.trim().length<2||supplierSearch.length>100||/[%_\\]/.test(supplierSearch));
  const [supplierOptions,setSupplierOptions]=useState<{key:string;suppliers:SupplierOption[];truncated:boolean}|null>(null);
  const [rangeStart, setRangeStart] = useState('');
  const [rangeEnd, setRangeEnd] = useState('');
  const hasRange=operation==='read_stock_movements'&&!!(rangeStart||rangeEnd);
  const rangeInvalid=hasRange&&!validMovementRange(rangeStart,rangeEnd);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteReview, setDeleteReview] = useState<{id:string;version:number}|null>(null);
  const latestDeleteReview = useRef<typeof deleteReview>(null);
  const currentThread = useRef(thread); currentThread.current = thread;
  const deletePending = !!deleteReview && deleteReview.id === thread?.id && deleteReview.version === thread?.version;
  function clearDeleteReview() { latestDeleteReview.current = null; setDeleteReview(null); }
  function reviewDeletion() {
    if (!thread || !valid() || busyRef.current || cancelBusyRef.current || uncertain || currentThread.current !== thread) return;
    const review = {id:thread.id,version:thread.version};
    latestDeleteReview.current = review; setDeleteReview(review);
  }
  const [uncertain, setUncertain] = useState(false);
  const pendingRequest = useRef<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [cancelBusy, setCancelBusy] = useState(false);
  const cancelBusyRef = useRef(false);
  const [recoveryUnavailable, setRecoveryUnavailable] = useState(false);
  const [recoveredTurnIndex, setRecoveredTurnIndex] = useState<number | null>(null);
  const active = useRef(true);
  const launcher = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const focusLauncher = useRef(false);
  const valid = () => active.current && actorKey() === identity && hasPermission(TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ) === movementAllowed && shipmentPermission() === shipmentAllowed && (purchaseOrderPermission() && orderAccess) === !!purchaseAllowed && hasPermission(TENANT_PERMISSIONS.STOCK_TRANSFERS_READ) === transferAllowed && catalogPermission() === catalogAllowed && hasPermission(TENANT_PERMISSIONS.INSIGHTS_READ) === planningAllowed;
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    if (opened) heading.current?.focus();
    else if (focusLauncher.current) { launcher.current?.focus(); focusLauncher.current = false; }
  }, [opened]);
  const formatDate = (value: string) => new Date(value).toLocaleString(locale);
  const last = thread?.turns.at(-1);
  const purchase=operation==='read_purchase_order_lines';
  const replenishment=operation==='read_replenishment_need';
  const warehouse=operation==='read_warehouse_replenishment';
  const catalog=operation==='read_product_procurement_context';
  const catalogAllowed=catalogPermission();
  const transfer=operation==='read_stock_transfers';
  const transferAllowed=hasPermission(TENANT_PERMISSIONS.STOCK_TRANSFERS_READ);
  const [transferDirection,setTransferDirection]=useState('all');
  const [transferStatus,setTransferStatus]=useState('all');
  const transferRange=transfer&&!!(rangeStart||rangeEnd);
  const transferInvalid=transfer&&(!transferAllowed||(transferRange&&!validMovementRange(rangeStart,rangeEnd)));
  const planningAllowed=hasPermission(TENANT_PERMISSIONS.INSIGHTS_READ);
  const reportStockAllowed=hasPermission(TENANT_PERMISSIONS.STOCK_READ);
  useEffect(()=>{localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;setShortageAnswer(null);clearNaturalExtras();setNaturalMessage('');setNaturalClarification(false);},[contextKey,thread?.id,thread?.version,identity,movementAllowed,shipmentAllowed,purchaseAllowed,transferAllowed,catalogAllowed,planningAllowed,reportStockAllowed]);
  const permittedReadOperations: Operation[] = ['read_stock_position'];
  if (movementAllowed) permittedReadOperations.push('read_stock_movements');
  if (shipmentAllowed) permittedReadOperations.push('read_shipment_lines','read_warehouse_replenishment');
  if (purchaseAllowed) permittedReadOperations.push('read_purchase_order_lines','read_replenishment_need');
  if (transferAllowed) permittedReadOperations.push('read_stock_transfers');
  if (catalogAllowed) permittedReadOperations.push('read_product_procurement_context');
  const sequencePermissions=JSON.stringify(permittedReadOperations);
  const sequenceAnswers=reportStockAllowed&&sequenceResult?.question===question.trim()&&sequenceResult.context===contextKey&&sequenceResult.thread===thread&&sequenceResult.identity===identity&&sequenceResult.permissions===sequencePermissions?sequenceResult.answers:null;
  // Page only an already completely validated report, never a new business read.
  const pageSize=8;
  const pageSlice=<T,>(rows:T[],section:keyof typeof reportPages):T[]=>rows.slice(reportPages[section]*pageSize,(reportPages[section]+1)*pageSize);
  const reportGeneration=sequenceGeneration.current;
  const reportCurrent=()=>!(!valid()||!hasPermission(TENANT_PERMISSIONS.STOCK_READ)||!shipmentPermission()||!purchaseOrderPermission()||sequenceGeneration.current!==reportGeneration||currentQuestion.current.trim()!==question.trim()||currentContext.current!==contextKey||currentThread.current!==thread||busyRef.current||cancelBusyRef.current||uncertain);
  const orderedShortages=criticalOrder?rankShortagePositions(sequenceResult?.shortages??[]):sequenceResult?.shortages??[];
  const orderedNeeds=criticalOrder?orderedShortages.flatMap(row=>sequenceResult?.conditionalNeeds?.filter(n=>n.product===row.product_name&&n.location===row.storage_location_name)??[]):sequenceResult?.conditionalNeeds??[];
  const setPositionPriority=(critical:boolean)=>{
    if(!reportCurrent())return;
    setCriticalOrder(critical);setReportPages(old=>({...old,positions:0}));
  };
  const preparePositionReview=(row:ShortageRow)=>{
    if(!reportCurrent()||!sequenceResult?.dependentScope||!sequenceResult.shortages?.includes(row)||latestScopeKey.current!==scopeKey)return;
    const scope:DependentScope={...sequenceResult.dependentScope,product:row.product_name,warehouse:row.storage_location_name,conditional_need:'1'};
    const prompt=tr('Fresh shortage review: ','Svježi pregled manjka: ')+row.product_name+' — '+row.storage_location_name;
    changeQuestion(prompt);dependentAnchor.current=null;localAnchor.current=null;pendingOperational.current=null;dependentIntent.current=prompt;
    setDependentReview({question:prompt,context:contextKey,thread,identity,generation:sequenceGeneration.current,...scope});
  };
  // Filter only already validated answers, preserving full order/receipt organization scope.
  const focusedPosition=sequenceResult?.dependentScope&&documentFocus&&sequenceResult.shortages?.includes(documentFocus)?documentFocus:null;
  const focusedNeed=focusedPosition?sequenceResult?.conditionalNeeds?.find(n=>n.product===focusedPosition.product_name&&n.location===focusedPosition.storage_location_name)?.need:undefined;
  const visibleDocumentAnswers=focusedPosition?sequenceAnswers?.filter(({read})=>read.product===focusedPosition.product_name&&(read.step.operation==='read_shipment_lines'?read.location===focusedPosition.storage_location_name:read.step.operation==='read_purchase_order_lines'&&read.location===undefined))??[]:sequenceAnswers??[];
  const focusPositionDocuments=(row:ShortageRow|null)=>{
    if(!reportCurrent()||latestScopeKey.current!==scopeKey||!sequenceResult?.dependentScope||!sequenceAnswers||row&&!sequenceResult.shortages?.includes(row))return;
    resetFocusActivity();activeDocumentFocus.current=row;setDocumentFocus(row);setReportPages(old=>({...old,documents:0}));
  };
  // New activity read is independent of the shortage snapshot and its expected-date/supplier filters.
  const activityAllowed=(op:FocusActivityOperation)=>hasPermission(TENANT_PERMISSIONS.STOCK_READ)&&(
    op==='read_stock_movements'?hasPermission(TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ):
    op==='read_stock_transfers'?hasPermission(TENANT_PERMISSIONS.STOCK_TRANSFERS_READ):
    hasPermission(TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ)&&hasPermission(TENANT_PERMISSIONS.STOCK_TRANSFERS_READ)&&(op!=='stock_activity'||shipmentPermission()));
  const activityOptions:{operation:FocusActivityOperation;label:string}[]=[
    {operation:'read_stock_movements',label:tr('Stock movements','Kretanja zaliha')},
    {operation:'read_stock_transfers',label:tr('Stock transfers','Transferi zaliha')},
    {operation:'movement_and_transfers',label:tr('Movements and transfers','Kretanja i transferi')},
    {operation:'stock_activity',label:tr('Current stock, movements, transfers and shipments','Trenutačna zaliha, kretanja, transferi i isporuke')}
  ].filter(x=>activityAllowed(x.operation as FocusActivityOperation)) as {operation:FocusActivityOperation;label:string}[];
  const focusActivityCurrent=()=>!!focusedPosition&&activeDocumentFocus.current===focusedPosition&&reportCurrent()&&latestScopeKey.current===scopeKey;
  const editFocusActivity=(draft:FocusActivityDraft|null,next:FocusActivityDraft)=>{
    if(!focusActivityCurrent()||focusActivityRef.current!==draft||!activityAllowed(next.operation))return;
    focusActivityRef.current=next;setFocusActivity(next);setFocusActivityAnswer(null);setConsumptionComparison(null);
  };
  const executeFocusActivity=(compare=false)=>{
    const draft=focusActivity,row=focusedPosition;
    if(!row||!draft||!focusActivityCurrent()||focusActivityRef.current!==draft||!activityAllowed(draft.operation)||!validMovementRange(draft.start,draft.end))return;
    const previousStart=compare?previousConsumptionStart(draft.start,draft.end):null;
    if(compare&&(!previousStart||!['read_stock_movements','stock_activity'].includes(draft.operation)))return;
    // Invalidate prior consent/callbacks synchronously, including duplicate clicks.
    const request={...draft};focusActivityRef.current=request;setFocusActivity(request);setFocusActivityAnswer(null);setConsumptionComparison(null);
    const current=()=>valid()&&activityAllowed(request.operation)&&shipmentPermission()&&purchaseOrderPermission()&&hasPermission(TENANT_PERMISSIONS.STOCK_READ)&&sequenceGeneration.current===reportGeneration&&activeDocumentFocus.current===row&&focusActivityRef.current===request&&currentQuestion.current.trim()===question.trim()&&currentContext.current===contextKey&&currentThread.current===thread;
    void perform(async()=>{
      const history:HistoryFilter={period:'fixed',start_date:request.start,end_date_exclusive:request.end};
      const params=new URLSearchParams({operation:request.operation,product:row.product_name,location:row.storage_location_name,period:'fixed',start_date:request.start,end_date_exclusive:request.end});
      let result:OperationalAnswer;
      if(compare&&previousStart){
        const snapshot=await readPeriodActivitySnapshot(request.operation as 'read_stock_movements'|'stock_activity',row.product_name,row.storage_location_name,request.start,request.end,previousStart,request.start);
        if(!current())return;
        if(!validPeriodSnapshotIdentity(snapshot))throw Error('Complete period snapshot unavailable');
        const [selectedReport,prior]=snapshot.reports;
        result=selectedReport;
        const previousDraft:FocusActivityDraft={operation:'read_stock_movements',start:previousStart,end:request.start};
        const previousHistory:HistoryFilter={period:'fixed',start_date:previousStart,end_date_exclusive:request.start};
        if(!validOperationalAnswer(result,request.operation,history)||result.status!=='ok'||result.product!==row.product_name||result.location!==row.storage_location_name||!validFocusedActivityRows(result,request)||!validOperationalAnswer(prior,previousDraft.operation,previousHistory)||prior.status!=='ok'||prior.product!==row.product_name||prior.location!==row.storage_location_name||!validFocusedActivityRows(prior,previousDraft))throw Error('Invalid comparison period');
        const selected=result.sections.find(s=>s.kind==='movement_totals')?.consumption,previous=prior.sections.find(s=>s.kind==='movement_totals')?.consumption;
        if(!selected||!previous)throw Error('Complete period consumption unavailable');
        setConsumptionComparison({previous,selected,previousStart,previousEnd:request.start,start:request.start,end:request.end});
      }else{
        result=await apiRequest<OperationalAnswer>(`${BASE}/natural-operations?${params}`);
        if(!current())return;
        if(!validOperationalAnswer(result,request.operation,history)||result.status==='ok'&&(result.product!==row.product_name||result.location!==row.storage_location_name||!validFocusedActivityRows(result,request)))throw Error('Invalid focused activity result');
      }
      setFocusActivityAnswer(result);
    });
  };
  const reportPager=(section:keyof typeof reportPages,total:number,label:string)=>{
    const count=Math.ceil(total/pageSize),page=reportPages[section];
    if(count<=1)return null;
    const move=(delta:number)=>{
      if(!reportCurrent()||section==='documents'&&activeDocumentFocus.current!==focusedPosition)return;
      setReportPages(old=>({...old,[section]:Math.max(0,Math.min(count-1,old[section]+delta))}));
    };
    return <div><p>{label}: {page*pageSize+1}–{Math.min((page+1)*pageSize,total)} / {total} · {tr('Page','Stranica')} {page+1}/{count}</p><button type="button" disabled={page===0||busy||cancelBusy||uncertain} onClick={()=>move(-1)}>{tr('Previous','Prethodno')} — {label}</button> <button type="button" disabled={page>=count-1||busy||cancelBusy||uncertain} onClick={()=>move(1)}>{tr('Next','Sljedeće')} — {label}</button></div>;
  };
  const readSuggestion = suggestStockAgentRead(question, permittedReadOperations);
  const [topicChoice,setTopicChoice]=useState<string|null>(null);
  const topicKey=(op:Operation)=>JSON.stringify([identity,thread?.id,thread?.version,contextKey,question.trim(),op,permittedReadOperations]);
  const currentTopicKey=topicKey(operation);
  const latestTopicKey=useRef(currentTopicKey);latestTopicKey.current=currentTopicKey;
  const singleTopicChosen=!readSuggestion.ambiguous||topicChoice===currentTopicKey;
  const blockedQuestion=readSuggestion.writeLike||readSuggestion.unavailableTopic;
  const newTargetPeriod=permittedReadOperations.includes(operation)?stockAgentNewTargetPeriod(question,operation):null;
  const guidedLookup = newTargetPeriod?.lookup??guidedStockAgentLookup(question, operation);
  const followClarification=permittedReadOperations.includes(operation)?stockAgentFollowUpClarification(question,operation):null;
  const compoundCommercial=permittedReadOperations.includes(operation)?stockAgentCompoundCommercial(question,operation):null;
  const filterHint=followClarification?.period||newTargetPeriod?{kind:'manual' as const}:followClarification?.filters?{kind:'suggested' as const,filters:followClarification.filters,targetQuestion:question}:followClarification?{kind:'manual' as const}:permittedReadOperations.includes(operation)?suggestStockAgentFilters(question,operation):{kind:'none' as const};
  const filterStale=!!filterSource&&(filterSource.question!==question.trim()||filterSource.operation!==operation);
  const filterReviewRequired=filterHint.kind!=='none'&&(!filterSource||filterStale);
  // Generated supplier-specific drafts carry an explicit exact UUID in the question.
  const detailSupplierCandidate=detailDraft&&(operation==='read_shipment_lines'||operation==='read_purchase_order_lines')?question.match(/^(?:Shipments|Purchase orders|Pošiljke|Narudžbenice) (?:supplier|dobavljač): ([0-9a-f-]{36})$/i)?.[1]??'':'';
  const detailSupplierId=exactDetailId(detailSupplierCandidate)?detailSupplierCandidate:'';
  const guidedSupplierRequired = !!detailSupplierId || !!newTargetPeriod?.lookup.supplierFilter || explicitCommercialSupplier(question,operation) || (questionSource === question.trim() && !!guidedLookup?.supplierFilter);
  const guidedReady = !detailSupplierId && !!guidedLookup && !(guidedLookup.kind==='supplier'&&catalogSupplier) && questionSource === question.trim() && validGuidedLookupTerm(query) && permittedReadOperations.includes(operation);

  const [warehouseSearch,setWarehouseSearch]=useState('');
  const [warehousePage,setWarehousePage]=useState('1');
  const [warehousePlanning,setWarehousePlanning]=useState(false);
  const [warehousePriority,setWarehousePriority]=useState('');
  const warehouseFilterInvalid=warehouse&&(!/^\d+$/.test(warehousePage)||Number(warehousePage)<1||Number(warehousePage)>1000||warehouseSearch.length>80||/[%_\\]/.test(warehouseSearch)||(warehousePlanning&&!planningAllowed));
  useEffect(()=>{setConfirmed(false);if(!planningAllowed)setWarehousePlanning(false);},[planningAllowed]);
  const previousOperation=last?.operation??'read_stock_position';
  const canReuse = !detailDraft && !blockedQuestion && !!thread && thread.version<20 && !!last && !last.unavailable && permittedReadOperations.includes(previousOperation) && permittedReadOperations.includes(operation) && stockAgentFollowUpTarget(operation,last.selection) && stockAgentFollowUpHint(question,operation) && (!guidedSupplierRequired||!!followClarification?.supplier) && !(last.evidence&&'scope' in last.evidence&&last.evidence.scope==='warehouse_replenishment'&&last.evidence.filter?.include_planning&&!planningAllowed);
  const reuseKey=JSON.stringify([identity,thread?.id,thread?.version,last?.created_at,last?.selection?.product_id,last?.selection?.storage_location_id,operation,question.trim(),contextKey]);
  const latestReuseKey=useRef(reuseKey);latestReuseKey.current=reuseKey;
  const reuseActive=reuse&&canReuse&&reuseReview===reuseKey;
  const [periodAnchor,setPeriodAnchor]=useState<{key:string;value:string}|null>(null);
  
  const shipmentTarget=reuseActive?last?.selection:selection;
  useEffect(()=>{if(reuse&&!reuseActive){setReuse(false);setReuseReview(null);clearFollowUpFilters();}},[reuse,reuseActive]);
  const shipmentKey=shipmentTarget?(purchase?'po:':'')+selectionKey(shipmentTarget):'';
  const wrongTarget=!!shipmentTarget&&!stockAgentExactReadTarget(operation,shipmentTarget);
  const activePeriod=reuseActive?followClarification:newTargetPeriod;
  const relativeReady=!!activePeriod?.period&&!!shipmentTarget&&!wrongTarget&&!blockedQuestion&&singleTopicChosen&&!pageSelectionStale&&!questionSelectionStale&&permittedReadOperations.includes(operation);
  const periodKey=JSON.stringify([reuseKey,shipmentKey,reuseActive]);
  const anchorKey=reuseActive?reuseKey:periodKey;
  const anchor=periodAnchor?.key===anchorKey?periodAnchor.value:'';
  const proposedPeriod=activePeriod?.period?stockAgentRelativeRange(activePeriod.period,anchor):null;
  useEffect(()=>{if(newTargetPeriod){setPeriodAnchor(null);resetSuggestedFilters();}},[periodKey]);
  const filteredShipment=operation==='read_shipment_lines'&&shipmentMode==='filtered';
  const supplierLookupKey=JSON.stringify([identity,thread?.id,thread?.version,contextKey,question.trim(),operation,shipmentKey,filteredShipment]);
  const latestSupplierLookupKey=useRef(supplierLookupKey);latestSupplierLookupKey.current=supplierLookupKey;
  const shipmentFilterInvalid=(!!detailSupplierId&&shipmentSupplier!==detailSupplierId)||((filteredShipment||purchase)&&!!supplierSearch.trim()&&(!shipmentSupplier||supplierSearchInvalid))||(!!filterSource&&operation==='read_shipment_lines'&&!filteredShipment)||(guidedSupplierRequired&&(!shipmentSupplier||(!purchase&&!filteredShipment)))||(filteredShipment||purchase)&&(!shipmentDateValid(shipmentAsOf)||!!shipmentFrom&&!shipmentDateValid(shipmentFrom)||!!shipmentThrough&&!shipmentDateValid(shipmentThrough)||!!shipmentFrom&&!!shipmentThrough&&shipmentFrom>shipmentThrough||!!shipmentSupplier&&(supplierOptions?.key!==shipmentKey||!supplierOptions.suppliers.some(s=>s.supplier_id===shipmentSupplier)));
  useEffect(()=>{setShipmentSupplier('');setSupplierOptions(null);setConfirmed(false);setSupplierSearch('');latestSupplierSearch.current='';},[shipmentKey]);
  useEffect(()=>{setShipmentStatus(refreshStatusOnPurchaseChange.current??(purchase?'open':'all'));refreshStatusOnPurchaseChange.current=null;setConfirmed(false);},[purchase]);
  useEffect(()=>{if(filterStale){resetSuggestedFilters();}},[filterStale]);
  useEffect(()=>{clearFollowUpFilters();setReuse(false);setReuseReview(null);setDetailDraft(false);},[thread?.id,thread?.version]);

  const operationChoice=readSuggestion.options.length>0&&!readSuggestion.options.some(item=>item.id===operation);
  const scopeNeeded=detailDraft||filterHint.kind==='manual'||readSuggestion.ambiguous||reuseActive||!!compoundCommercial;
  // Bind the additional scope acknowledgement to the complete current draft.
  // Any subsequent change requires a new review, not reuse of an old consent.
  const scopeKey=JSON.stringify([identity,thread?.id,thread?.version,contextKey,question.trim(),operation,shipmentKey,reuseActive,shipmentMode,shipmentStatus,shipmentAsOf,shipmentFrom,shipmentThrough,shipmentSupplier,supplierSearch,rangeStart,rangeEnd,transferDirection,transferStatus,warehouseSearch,warehousePage,warehousePlanning,warehousePriority,catalogSupplier,positionContext,filterSource,anchor,topicChoice,detailDraft,permittedReadOperations]);
  const latestScopeKey=useRef(scopeKey); latestScopeKey.current=scopeKey;
  const draftFilters = {
      ...(purchase?{purchase_order_filter:{status:shipmentStatus,as_of:shipmentAsOf,...(shipmentSupplier?{supplier_id:shipmentSupplier}:{}),...(shipmentFrom?{from_date:shipmentFrom}:{}),...(shipmentThrough?{through_date:shipmentThrough}:{})}}:{}),
      ...(filteredShipment?{shipment_filter:{status:shipmentStatus,as_of:shipmentAsOf,...(shipmentSupplier?{supplier_id:shipmentSupplier}:{}),...(shipmentFrom?{from_date:shipmentFrom}:{}),...(shipmentThrough?{through_date:shipmentThrough}:{})}}:{}),
      ...(transfer?{transfer_filter:{direction:transferDirection,status:transferStatus,...(transferRange?{start_date:rangeStart,end_date_exclusive:rangeEnd}:{})}}:{}),
      ...(warehouse?{warehouse_filter:{page:Number(warehousePage),search:warehouseSearch.trim(),include_planning:warehousePlanning,...(warehousePriority?{priority:warehousePriority}:{})}}:{}),
      ...(hasRange?{movement_range:{start_date:rangeStart,end_date_exclusive:rangeEnd}}:{}),
  };
  // The review displays the very same operation-specific filters as send().
  // Historical filters and evidence are never a source of these values.
  const operationLabels:Record<Operation,string>={read_stock_position:tr('Current stock','Trenutna zaliha'),read_stock_movements:tr('Stock movements','Kretanja zaliha'),read_shipment_lines:tr('Shipment analysis','Analiza pošiljki'),read_purchase_order_lines:tr('Purchase order analysis','Analiza narudžbenica'),read_replenishment_need:tr('Replenishment need','Potreba za nabavom'),read_warehouse_replenishment:tr('Warehouse minimum-gap analysis','Analiza manjka skladišta'),read_stock_transfers:tr('Recorded stock transfers','Evidentirani transferi'),read_product_procurement_context:tr('Product and supplier catalog','Katalog proizvoda i dobavljača')};
  const scopeRows: [string,string][]=[[tr('Read operation','Operacija čitanja'),operationLabels[operation]]];
  if(shipmentTarget){
    const target=shipmentTarget;
    const labels=reuseActive?null:selection;
    if(target.product_id)scopeRows.push([tr('Product','Proizvod'),(naturalMessage&&labels?.product_name?labels.product_name:[labels?.product_name,target.product_id].filter(Boolean).join(' · '))]);
    if(target.storage_location_id)scopeRows.push([tr('Location','Lokacija'),(naturalMessage&&labels?.storage_location_name?labels.storage_location_name:[labels?.storage_location_name,target.storage_location_id].filter(Boolean).join(' · '))]);
  }
  const scopeDate=(v:string|undefined)=>v||tr('No date bound','Bez ograničenja datuma');
  const scopeStatus=(v:string)=>({all:tr('All','Svi'),open:purchase?tr('Open headers','Otvorene narudžbenice'):tr('Open quantity','Otvorena količina'),pending:tr('Pending','Očekivana'),partial:tr('Partial','Djelomična'),received:tr('Received','Zaprimljena'),draft:tr('Draft','Nacrt'),submitted:tr('Submitted','Podnesena'),approved:tr('Approved','Odobrena'),completed:tr('Completed','Završena'),cancelled:tr('Cancelled','Otkazana'),executed:tr('Executed','Izvršen'),overdue:purchase?tr('Overdue or uncertain approved','Zakašnjele ili nepotvrđene odobrene'):tr('Overdue open quantity','Zakašnjela otvorena količina')} as Record<string,string>)[v]??v;
  const commercialDraft=draftFilters.purchase_order_filter??draftFilters.shipment_filter;
  if(commercialDraft){
    const supplier=commercialDraft.supplier_id;
    const supplierName=supplierOptions?.key===shipmentKey?supplierOptions.suppliers.find(item=>item.supplier_id===supplier)?.supplier_name:undefined;
    scopeRows.push([tr('Status','Status'),scopeStatus(commercialDraft.status)],
      [tr('Supplier','Dobavljač'),supplier?[supplierName,supplier].filter(Boolean).join(' · '):(supplierSearch.trim()||detailSupplierId)?tr('Exact supplier required','Potreban točan dobavljač')+(detailSupplierId?' · '+detailSupplierId:''):tr('All suppliers','Svi dobavljači')],
      [tr('Reference date','Referentni datum'),commercialDraft.as_of||tr('Required — missing','Obvezno — nedostaje')],
      [purchase?tr('Expected date from (inclusive)','Očekivani datum od (uključivo)'):tr('Delivery date from (inclusive)','Datum isporuke od (uključivo)'),scopeDate(commercialDraft.from_date)],
      [purchase?tr('Expected date through (inclusive)','Očekivani datum do (uključivo)'):tr('Delivery date through (inclusive)','Datum isporuke do (uključivo)'),scopeDate(commercialDraft.through_date)],
      [tr('Data scope','Opseg podataka'),purchase?tr('Organization-wide orders, not a warehouse','Narudžbenice organizacije, ne skladišta'):tr('Filtered shipment lines, up to 50','Filtrirane stavke pošiljki, do 50')]);
  }else if(operation==='read_shipment_lines')scopeRows.push([tr('Data scope','Opseg podataka'),detailSupplierId?tr('Filtered supplier analysis required','Obvezna filtrirana analiza dobavljača'):tr('Latest 20 shipment lines, all suppliers','Zadnjih 20 stavki pošiljki, svi dobavljači')]);
  const transferDraft=draftFilters.transfer_filter;
  const movementDraft=draftFilters.movement_range;
  if(transferDraft){
    scopeRows.push([tr('Direction','Smjer'),transferDraft.direction==='incoming'?tr('Incoming','Dolazni'):transferDraft.direction==='outgoing'?tr('Outgoing','Odlazni'):tr('All directions','Svi smjerovi')],
      [tr('Status','Status'),scopeStatus(transferDraft.status)],
      [tr('Created from (inclusive)','Kreiran od (uključivo)'),scopeDate(transferDraft.start_date)],
      [tr('Created until (exclusive)','Kreiran do (isključivo)'),scopeDate(transferDraft.end_date_exclusive)]);
  }else if(operation==='read_stock_movements'){
    if(movementDraft)scopeRows.push([tr('From (inclusive)','Od (uključivo)'),movementDraft.start_date||tr('Missing','Nedostaje')],[tr('Until (exclusive)','Do (isključivo)'),movementDraft.end_date_exclusive||tr('Missing','Nedostaje')]);
    else scopeRows.push([tr('Data scope','Opseg podataka'),tr('Latest 20 recorded movements','Zadnjih 20 evidentiranih kretanja')]);
  }
  const warehouseDraft=draftFilters.warehouse_filter;
  if(warehouseDraft)scopeRows.push([tr('Page','Stranica'),String(warehouseDraft.page)],[tr('Product/category search','Pretraga proizvoda/kategorije'),warehouseDraft.search||tr('All','Sve')],[tr('Priority','Prioritet'),({reservation_deficit:tr('Negative available balance','Negativna raspoloživa zaliha'),remaining_gap:tr('Gap remains','Manjak ostaje'),uncertain_inbound:tr('Uncertain inbound','Nepotvrđene isporuke'),conditional_coverage:tr('Conditionally covered','Uvjetno pokriveno'),at_minimum:tr('No current gap','Bez manjka')} as Record<string,string>)[warehouseDraft.priority??'']??tr('All priorities','Svi prioriteti')],[tr('Saved planning','Spremljeni plan'),warehouseDraft.include_planning?tr('Included','Uključen'):tr('Excluded','Isključen')]);
  if(catalog)scopeRows.push([tr('Data scope','Opseg podataka'),tr('Exact product, related catalog records and all supplier relationships for that product','Točan proizvod, povezani zapisi kataloga i sve veze dobavljača tog proizvoda')]);
  if(replenishment)scopeRows.push([tr('Data scope','Opseg podataka'),tr('Current warehouse gap and separate organization-wide approved commitments','Trenutni manjak skladišta i zasebne odobrene obveze organizacije')]);
  if(operation==='read_stock_position')scopeRows.push([tr('Data scope','Opseg podataka'),tr('Current exact stock position','Trenutna točna pozicija zalihe')]);

  useEffect(()=>{if(scopeReview!==null&&scopeReview!==scopeKey)setScopeReview(null);},[scopeKey,scopeReview]);
  const issues=stockAgentClarification({question,writeLike:readSuggestion.writeLike,unavailableTopic:readSuggestion.unavailableTopic,singleTopicChosen,permitted:permittedReadOperations.includes(operation),operationChoice,
    targetReady:!!shipmentTarget&&!wrongTarget,stale:pageSelectionStale||questionSelectionStale,
    supplierRequired:guidedSupplierRequired||((filteredShipment||purchase)&&!!supplierSearch.trim()),supplierReady:(!detailSupplierId||shipmentSupplier===detailSupplierId)&&!!shipmentSupplier&&supplierOptions?.key===shipmentKey&&supplierOptions.suppliers.some(item=>item.supplier_id===shipmentSupplier),
    filteredModeRequired:operation==='read_shipment_lines'&&!filteredShipment&&(guidedSupplierRequired||!!filterSource),
    referenceRequired:filteredShipment||purchase,referenceValid:shipmentDateValid(shipmentAsOf),
    rangeInvalid:rangeInvalid||transferInvalid,commercialRangeInvalid:(filteredShipment||purchase)&&((!!shipmentFrom&&!shipmentDateValid(shipmentFrom))|| (!!shipmentThrough&&!shipmentDateValid(shipmentThrough))|| (!!shipmentFrom&&!!shipmentThrough&&shipmentFrom>shipmentThrough)),
    warehouseInvalid:warehouseFilterInvalid,filtersNeedReview:filterReviewRequired||filterStale,
    explicitScopeNeeded:scopeNeeded,explicitScopeAccepted:scopeReview===scopeKey});
  function clearFollowUpFilters(){
    setPeriodAnchor(null);
    resetSuggestedFilters();setCatalogSuppliers([]);setCatalogSupplier('');setSupplierOptions(null);setShipmentSupplier('');setSupplierSearch('');latestSupplierSearch.current='';
    setWarehouseSearch('');setWarehousePage('1');setWarehousePlanning(false);setWarehousePriority('');
  }
  function canPrepareResult(turn:Turn){
    return !!(opened&&thread&&currentThread.current===thread&&thread.version<20&&thread.turns.includes(turn)&&!turn.unavailable&&valid()&&!busyRef.current&&!cancelBusyRef.current&&!uncertain&&latestScopeKey.current===scopeKey&&currentQuestion.current.trim()===question.trim()&&currentOperation.current===operation);
  }
  function prepareWarehousePage(turn:Turn,page:number,mode:'adjacent'|'refresh'|'first'|'priority'|'planning'='adjacent',value?:string|boolean){
    if(!canPrepareResult(turn)||!shipmentAllowed||turn.operation!=='read_warehouse_replenishment'||!turn.evidence||!('scope' in turn.evidence)||turn.evidence.scope!=='warehouse_replenishment')return;
    const e=turn.evidence,f=e.filter;
    if(!f||!Number.isInteger(f.page)||f.page<1||f.page>1000||!Number.isInteger(page)||page<1||page>1000||!(mode==='first'?page===1&&f.page>1:mode==='refresh'||mode==='priority'||mode==='planning'?page===f.page:mode==='adjacent'&&(page===f.page-1||(page===f.page+1&&e.has_more===true)))||typeof f.search!=='string'||f.search.length>80||/[%_\\]/.test(f.search)||typeof f.include_planning!=='boolean'||(f.include_planning&&!planningAllowed)|| (f.priority!==undefined&&!['reservation_deficit','remaining_gap','uncertain_inbound','conditional_coverage','at_minimum'].includes(f.priority))||!exactDetailId(e.storage_location_id)||turn.selection?.storage_location_id!==e.storage_location_id||!e.storage_location_name)return;
    if(mode==='priority'&&(typeof value!=='string'||!['','reservation_deficit','remaining_gap','uncertain_inbound','conditional_coverage','at_minimum'].includes(value)||value===(f.priority??'')))return;
    if(mode==='planning'&&(typeof value!=='boolean'||value===f.include_planning||!planningAllowed))return;
    const priority=mode==='priority'?value as string:f.priority??'';
    const includePlanning=mode==='planning'?value as boolean:f.include_planning;
    const target:Position={product_id:null,product_name:'',storage_location_id:e.storage_location_id,storage_location_name:e.storage_location_name};
    const prompt=tr('Warehouse shortages','Manjak cijelog skladišta');
    latestScopeKey.current='';latestTopicKey.current='';latestReuseKey.current='';latestSupplierLookupKey.current='';
    clearDeleteReview();clearFollowUpFilters();setConfirmedScope(null);setTopicChoice(null);setReuse(false);setReuseReview(null);
    setPositionContext(null);setPositions([target]);setSelection(target);currentQuery.current='';setQuery('');currentQuestion.current=prompt;setQuestion(prompt);setQuestionSource(prompt);
    currentOperation.current='read_warehouse_replenishment';setOperation('read_warehouse_replenishment');setDetailDraft(true);setError('');
    setWarehousePage(String(page));setWarehouseSearch(f.search);setWarehousePlanning(includePlanning);setWarehousePriority(priority);
    setNotice(mode==='priority'?tr('New display priority prepared for the same warehouse page. Counts describe the page only. Review scope and consent.','Novi prioritet prikaza pripremljen je za istu stranicu skladišta. Brojevi vrijede samo za stranicu. Pregledaj opseg i potvrdi.'):mode==='planning'?tr('Changed saved planning inclusion prepared. This is a new read, not a new plan. Review scope and consent.','Pripremljena je promjena uključivanja spremljenog plana. Ovo je novo čitanje, ne novi plan. Pregledaj opseg i potvrdi.'):mode==='first'?tr('First page prepared with the recorded search and priority. Review scope and consent.','Pripremljena je prva stranica s evidentiranom pretragom i prioritetom. Pregledaj opseg i potvrdi.'):mode==='refresh'?tr('Same warehouse page prepared for a fresh read. Review scope and consent; rows may have changed.','Ista stranica skladišta pripremljena je za novo čitanje. Pregledaj opseg i potvrdi; stavke su se možda promijenile.'):tr('Adjacent warehouse page prepared with the recorded search and priority. Review scope and consent; this is a fresh independent read, not a combined snapshot.','Pripremljena je susjedna stranica skladišta s evidentiranom pretragom i prioritetom. Pregledaj opseg i potvrdi; ovo je novo neovisno čitanje, ne objedinjeni presjek.'));draftInput.current?.focus();
  }
  function prepareResultDetail(turn:Turn,productId:string,next:DetailRead,supplierId?:string){
    // The historical result is only a target hint. A fresh request still goes
    // through the existing server-side tenant, permission and target checks.
    if(!canPrepareResult(turn))return;
    const action=detailReads.find(x=>x.id===next);
    if(!action||!permittedReadOperations.includes(next))return;
    const evidence=turn.evidence;
    if(!evidence)return;
    let target:Position;
    if(turn.operation==='read_warehouse_replenishment'&&'scope' in evidence&&evidence.scope==='warehouse_replenishment'&&shipmentAllowed&&(!evidence.filter?.include_planning||planningAllowed)){
      const row=evidence.rows.find(x=>x.product_id===productId&&(!evidence.filter?.priority||evidence.filter.priority===x.priority));
      if(!row||turn.selection?.storage_location_id!==evidence.storage_location_id)return;
      target={product_id:row.product_id,storage_location_id:evidence.storage_location_id,product_name:row.product_name,storage_location_name:evidence.storage_location_name};
    }else if(turn.operation==='read_replenishment_need'&&'scope' in evidence&&evidence.scope==='replenishment_need'&&purchaseAllowed&&evidence.stock.product_id===productId&&turn.selection?.product_id===productId&&turn.selection.storage_location_id===evidence.stock.storage_location_id){
      const stock=evidence.stock;
      target={product_id:stock.product_id,storage_location_id:stock.storage_location_id,product_name:stock.product_name,storage_location_name:stock.storage_location_name};
    }else {
      const recorded=recordedDetailTarget(turn);
      if(!recorded||!permittedReadOperations.includes(turn.operation??'read_stock_position'))return;
      if(recorded.product_id!==productId){
        // Explicitly selected direct related catalog product, never infer a warehouse.
        if(supplierId||next!=='read_product_procurement_context'||recorded.storage_location_id!==null||turn.operation!=='read_product_procurement_context'||!('scope' in evidence)||evidence.scope!=='product_procurement_context'||!exactDetailId(productId))return;
        const related=evidence.related_products.find(x=>x.id===productId&&(x.relation==='parent'||x.relation==='variant'));
        if(!related||!related.name)return;
        target={product_id:related.id,product_name:related.name,storage_location_id:null,storage_location_name:''};
      }else target=recorded;
    }
    if(!stockAgentExactReadTarget(next,target)||next==='read_purchase_order_lines'&&target.storage_location_id!==null)return;
    if(supplierId){
      if(!exactDetailId(supplierId)||!('scope' in evidence)||next!==(target.storage_location_id===null?'read_purchase_order_lines':'read_shipment_lines'))return;
      // Only a supplier actually present in this authorized recorded result can seed the fresh exact filter.
      const listed=turn.operation==='read_product_procurement_context'&&evidence.scope==='product_procurement_context'&&evidence.product.id===productId&&evidence.supplier_catalog.some(x=>x.supplier_id===supplierId)
        ||turn.operation==='read_shipment_lines'&&(evidence.scope==='filtered_shipment_lines'||evidence.scope==='latest_shipment_lines')&&evidence.rows.some(x=>x.supplier_id===supplierId)
        ||turn.operation==='read_purchase_order_lines'&&evidence.scope==='purchase_order_lines'&&evidence.rows.some(x=>x.supplier_id===supplierId)
        ||turn.operation==='read_replenishment_need'&&evidence.scope==='replenishment_need'&&evidence.inbound.scope==='filtered_shipment_lines'&&evidence.inbound.rows.some(x=>x.supplier_id===supplierId)
        ||turn.operation==='read_warehouse_replenishment'&&evidence.scope==='warehouse_replenishment'&&evidence.rows.some(x=>x.product_id===productId&&(!evidence.filter?.priority||evidence.filter.priority===x.priority)&&x.contributors.some(c=>c.supplier_id===supplierId));
      if(!listed)return;
    }
    const prompt=tr(action.en,action.hr)+(supplierId?tr(' supplier: ',' dobavljač: ')+supplierId:'');
    // Invalidate captured controls synchronously, including a previous send,
    // supplier lookup, reuse or consent handler, before replacing the draft.
    latestScopeKey.current='';latestTopicKey.current='';latestReuseKey.current='';latestSupplierLookupKey.current='';
    clearDeleteReview();clearFollowUpFilters();setConfirmedScope(null);setTopicChoice(null);setReuse(false);setReuseReview(null);
    setShipmentMode(supplierId&&next==='read_shipment_lines'?'filtered':'latest');setShipmentStatus(next==='read_purchase_order_lines'?'open':'all');setPositionContext(null);setPositions([target]);setSelection(target);
    currentQuery.current='';setQuery('');currentQuestion.current=prompt;setQuestion(prompt);setQuestionSource(prompt);
    currentOperation.current=next;setOperation(next);setDetailDraft(true);setError('');
    setNotice(target.storage_location_id===null?tr('Fresh organization-wide analysis prepared for this exact product. No warehouse selected. Review the current scope and confirm before sending.','Pripremljena je nova analiza organizacije za točan proizvod. Skladište nije odabrano. Pregledaj trenutni opseg i potvrdi prije slanja.'):tr('Fresh analysis prepared for this exact product and warehouse. Review the current scope and confirm before sending. No historical quantities or filters will be reused.','Pripremljena je nova analiza za točan proizvod i skladište. Pregledaj trenutni opseg i potvrdi prije slanja. Povijesne količine i filtri neće se ponovno koristiti.'));
    if(supplierId)setNotice(tr('Selected supplier: load and confirm its current exact record, enter a reference date and review the scope.','Odabrani dobavljač: učitaj i potvrdi njegov trenutačni točan zapis, unesi referentni datum i pregledaj opseg.'));
    draftInput.current?.focus();
  }
  function prepareCommercialRefresh(turn:Turn){
    if(!canPrepareResult(turn))return;
    const f=recordedCommercialFilter(turn),target=recordedDetailTarget(turn),next=turn.operation;
    if(!f||!target||(next!=='read_shipment_lines'&&next!=='read_purchase_order_lines')||!permittedReadOperations.includes(next))return;
    const prompt=(next==='read_purchase_order_lines'?tr('Purchase orders','Narudžbenice'):tr('Shipments','Pošiljke'))+(f.supplier_id?tr(' supplier: ',' dobavljač: ')+f.supplier_id:'');
    latestScopeKey.current='';latestTopicKey.current='';latestReuseKey.current='';latestSupplierLookupKey.current='';
    clearDeleteReview();clearFollowUpFilters();setConfirmedScope(null);setTopicChoice(null);setReuse(false);setReuseReview(null);
    setPositionContext(null);setPositions([target]);setSelection(target);currentQuery.current='';setQuery('');currentQuestion.current=prompt;setQuestion(prompt);setQuestionSource(prompt);
    currentOperation.current=next;setOperation(next);setDetailDraft(true);setError('');
    if(purchase!==(next==='read_purchase_order_lines'))refreshStatusOnPurchaseChange.current=f.status;
    setShipmentMode('filtered');setShipmentStatus(f.status);setShipmentFrom(f.from_date??'');setShipmentThrough(f.through_date??'');setShipmentAsOf('');
    setNotice(tr('Recorded status and delivery bounds prepared for a fresh read. Enter a new reference date, resolve the exact supplier if selected, review scope and consent. No historical quantities are reused.','Pripremljeni su evidentirani status i granice isporuke za novo čitanje. Unesi novi referentni datum, potvrdi točnog dobavljača ako je odabran, pregledaj opseg i potvrdi. Povijesne količine nisu prenesene.'));draftInput.current?.focus();
  }
  function commercialRefreshControl(turn:Turn){
    if(!recordedCommercialFilter(turn)||!permittedReadOperations.includes(turn.operation!))return null;
    return <button type="button" disabled={busy||cancelBusy||uncertain||(thread?.version??20)>=20} onClick={()=>prepareCommercialRefresh(turn)}>{tr('Prepare fresh read with recorded filters','Pripremi novo čitanje s evidentiranim filtrima')}</button>;
  }
  function prepareInventoryRefresh(turn:Turn){
    if(!canPrepareResult(turn))return;
    const f=recordedInventoryFilter(turn),target=recordedDetailTarget(turn),next=turn.operation;
    if(!f||!target||(next!=='read_stock_movements'&&next!=='read_stock_transfers')||!permittedReadOperations.includes(next))return;
    const prompt=next==='read_stock_movements'?tr('Stock movements','Kretanja zaliha'):tr('Stock transfers','Transferi zaliha');
    latestScopeKey.current='';latestTopicKey.current='';latestReuseKey.current='';latestSupplierLookupKey.current='';
    clearDeleteReview();clearFollowUpFilters();setConfirmedScope(null);setTopicChoice(null);setReuse(false);setReuseReview(null);
    setPositionContext(null);setPositions([target]);setSelection(target);currentQuery.current='';setQuery('');currentQuestion.current=prompt;setQuestion(prompt);setQuestionSource(prompt);
    currentOperation.current=next;setOperation(next);setDetailDraft(true);setError('');
    setRangeStart(f.start_date??'');setRangeEnd(f.end_date_exclusive??'');setTransferDirection(f.direction);setTransferStatus(f.status);
    setNotice(tr('Recorded inventory filters prepared for a fresh read. Review the date bounds, scope and consent; no historical quantities are reused.','Evidentirani filtri zaliha pripremljeni su za novo čitanje. Pregledaj datumske granice, opseg i potvrdi; povijesne količine nisu prenesene.'));draftInput.current?.focus();
  }
  function inventoryRefreshControl(turn:Turn){
    if(!recordedInventoryFilter(turn)||!permittedReadOperations.includes(turn.operation!))return null;
    return <button type="button" disabled={busy||cancelBusy||uncertain||(thread?.version??20)>=20} onClick={()=>prepareInventoryRefresh(turn)}>{tr('Prepare fresh inventory read','Pripremi novo čitanje zaliha')}</button>;
  }
  function simpleRefreshControl(turn:Turn){
    const target=simpleRefreshTarget(turn),next=turn.operation??'read_stock_position';
    if(!target||!target.product_id||next==='read_warehouse_replenishment'||!permittedReadOperations.includes(next))return null;
    return <button type="button" disabled={busy||cancelBusy||uncertain||(thread?.version??20)>=20} onClick={()=>prepareResultDetail(turn,target.product_id!,next)}>{tr('Prepare fresh read of this result','Pripremi novo čitanje ovog rezultata')}</button>;
  }
  function stockComparisonControl(turn:Turn,index:number){
    if(!thread||!valid())return null;
    const comparison=recordedStockComparison(turn,thread.turns.slice(0,index));if(!comparison)return null;
    return <details><summary>{tr('Compare recorded stock readings','Usporedi evidentirana očitanja zalihe')}</summary>
      <p>{formatDate(comparison.previous)} → {formatDate(comparison.current)} · {comparison.unit}</p>
      <p>{tr('Historical readings only. Differences are not live quantities or movement totals.','Samo povijesna očitanja. Razlike nisu aktualne količine ni zbrojevi kretanja.')}</p>
      <table><thead><tr><th>{tr('Metric','Pokazatelj')}</th><th>{tr('Previous','Prethodno')}</th><th>{tr('Recorded','Evidentirano')}</th><th>{tr('Difference','Razlika')}</th></tr></thead><tbody>{comparison.rows.map(metric=><tr key={metric.key}><th scope="row">{tr(metric.en,metric.hr)}</th><td>{metric.before}</td><td>{metric.value}</td><td>{metric.delta}</td></tr>)}</tbody></table>
    </details>;
  }
  function needComparisonControl(turn:Turn,index:number){
    if(!thread||!valid()||!purchaseAllowed)return null;
    const comparison=recordedNeedComparison(turn,thread.turns.slice(0,index));if(!comparison)return null;
    return <details><summary>{tr('Compare recorded replenishment scenarios','Usporedi evidentirane scenarije nabave')}</summary>
      <p>{formatDate(comparison.previous)} → {formatDate(comparison.current)} · {comparison.unit}</p>
      <p>{tr('Reference dates','Referentni datumi')}: {comparison.previousAsOf} → {comparison.currentAsOf}</p>
      <p>{tr('Historical scenarios, not a forecast or purchase instruction. Organization commitments are separate and may overlap inbound. Missing or incomparable values are not zero.','Povijesni scenariji, ne prognoza ni nalog za nabavu. Obveze organizacije su zasebne i mogu se preklapati s isporukama. Nedostajuće ili neusporedive vrijednosti nisu nula.')}</p>
      <table><thead><tr><th>{tr('Metric','Pokazatelj')}</th><th>{tr('Previous','Prethodno')}</th><th>{tr('Recorded','Evidentirano')}</th><th>{tr('Difference','Razlika')}</th></tr></thead><tbody>{comparison.rows.map(metric=><tr key={metric.key}><th scope="row">{tr(metric.en,metric.hr)}</th><td>{metric.before}</td><td>{metric.value}</td><td>{metric.delta}</td></tr>)}</tbody></table>
      <p>{tr('Incomparable shipment rows','Neusporedive stavke pošiljki')}: {comparison.inboundUnknown?`${comparison.inboundUnknown.before} → ${comparison.inboundUnknown.after}`:tr('Unknown','Nepoznato')} · {tr('Incomparable order rows','Neusporedive stavke narudžbenica')}: {comparison.orderUnknown?`${comparison.orderUnknown.before} → ${comparison.orderUnknown.after}`:tr('Unknown','Nepoznato')}</p>
    </details>;
  }
  function resultDetailActions(turn:Turn,target?:Position):DetailActions {
    const operations=permittedReadOperations.filter(op=>target?stockAgentExactReadTarget(op,target)&&op!=='read_warehouse_replenishment':op!=='read_purchase_order_lines');
    return {operations,disabled:busy||cancelBusy||uncertain||(thread?.version??20)>=20,prepare:(productId,next,supplierId)=>prepareResultDetail(turn,productId,next,supplierId)};
  }
  function recordedDetailControl(turn:Turn){
    const target=recordedDetailTarget(turn);
    if(!target||!permittedReadOperations.includes(turn.operation??'read_stock_position'))return null;
    return <ResultDetailSelect productId={target.product_id} productName={target.product_name} hr={hr} detail={resultDetailActions(turn,target)}/>;
  }
  function resetCurrentFollowUpFilters(){
    if(!reuseActive||!valid()||busyRef.current||cancelBusyRef.current||uncertain||latestReuseKey.current!==reuseKey||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation)return;
    clearFollowUpFilters();
    setNotice(tr('Current filters cleared; the exact previous target stays selected. Review and confirm the revised scope.','Trenutni filtri su uklonjeni; prethodni točan zapis ostaje odabran. Provjeri i potvrdi izmijenjeni opseg.'));
  }
  function chooseNewTarget(){
    dependentAnchor.current=null;
    if(!canReuse||!valid()||busyRef.current||cancelBusyRef.current||uncertain||latestReuseKey.current!==reuseKey||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation)return;
    setReuse(false);setReuseReview(null);setSelection(null);setPositions([]);setPositionContext(null);setQuestionSource(null);setQuery('');currentQuery.current='';
    clearFollowUpFilters();setNotice(tr('Choose a new exact record using the search. No previous target or filters retained.','Pretraži i odaberi novi točan zapis. Prethodni zapis i filtri nisu zadržani.'));
  }
  function chooseFollowUp(){
    dependentAnchor.current=null;
    if(!canReuse||!valid()||busyRef.current||cancelBusyRef.current||uncertain||latestReuseKey.current!==reuseKey||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation)return;
    if(reuseActive){setReuse(false);setReuseReview(null);clearFollowUpFilters();return;}
    setReuse(true);setReuseReview(reuseKey);setSelection(null);setPositions([]);setPositionContext(null);setQuestionSource(null);setQuery('');
    clearFollowUpFilters();
    setNotice(tr('Previous exact target selected. No old filters or consent reused. Review the current scope and confirm again.','Prethodni točan zapis je odabran. Stari filtri i potvrda nisu preneseni. Provjeri sadašnji opseg i ponovno potvrdi.'));
  }
  function confirmCurrentScope(checked:boolean){
    if(latestSupplierSearch.current!==supplierSearch||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation||!valid()||busyRef.current||uncertain)return;
    setConfirmed(checked);setConfirmedScope(checked?scopeKey:null);
  }
  const consentCurrent=confirmed&&confirmedScope===scopeKey;
  function acknowledgeScope(){
    if(latestSupplierSearch.current!==supplierSearch||!scopeNeeded||issues.some(issue=>issue!=='scope')||!valid()||busyRef.current||uncertain||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation)return;
    setScopeReview(scopeKey);setConfirmed(false);
  }
  const issueText:Record<string,[string,string]>={
    question:['Enter your question.','Unesi pitanje.'],permission:['Choose an available read operation.','Odaberi dostupnu operaciju čitanja.'],
    readOnly:['Rephrase as a read-only question.','Preoblikuj pitanje tako da traži samo čitanje podataka.'],
    singleTopic:['Explicitly choose one read topic below.','Izričito odaberi jednu temu čitanja ispod.'],
    operation:['Choose the operation matching your question.','Odaberi operaciju koja odgovara pitanju.'],
    target:[warehouse?'Select the exact warehouse.':purchase||catalog?'Select the exact product.':'Select the exact product and location.',warehouse?'Odaberi točno skladište.':purchase||catalog?'Odaberi točan proizvod.':'Odaberi točan proizvod i lokaciju.'],
    filters:['Review and set the requested filters.','Provjeri i postavi tražene filtre.'],
    supplier:['Load suppliers and choose the exact supplier.','Učitaj dobavljače i odaberi točnog dobavljača.'],
    reference:['Enter a valid reference date.','Unesi ispravan referentni datum.'],
    range:['Correct the date range.','Ispravi raspon datuma.'],
    warehouse:['Correct the warehouse filters.','Ispravi filtre skladišta.'],
    scope:['Confirm the exact scope after resolving unclear filters or multiple topics.','Potvrdi točan opseg nakon razjašnjenja nejasnih filtara ili više tema.']
  };
  function resetSuggestedFilters(){
    setScopeReview(null);setFilterSource(null);setConfirmed(false);setShipmentMode(guidedSupplierRequired?'filtered':'latest');setShipmentStatus(purchase?'open':'all');
    setShipmentAsOf('');setShipmentFrom('');setShipmentThrough('');setRangeStart('');setRangeEnd('');setTransferDirection('all');setTransferStatus('all');
  }
  function applyRelativePeriod(){
    if(!relativeReady||!activePeriod?.period||!proposedPeriod||!valid()||busyRef.current||cancelBusyRef.current||uncertain||latestReuseKey.current!==reuseKey||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation)return;
    setScopeReview(null);setConfirmed(false);setFilterSource({question:question.trim(),operation});
    if(purchase||operation==='read_shipment_lines'){if(!purchase)setShipmentMode('filtered');setShipmentAsOf(anchor);setShipmentFrom(proposedPeriod.from);setShipmentThrough(proposedPeriod.through);}
    else{setRangeStart(proposedPeriod.from);setRangeEnd(proposedPeriod.endExclusive);}
    const f=activePeriod.filters;
    if(f?.status){if(transfer)setTransferStatus(f.status);else if(purchase||operation==='read_shipment_lines')setShipmentStatus(f.status);}
    if(transfer&&f?.direction)setTransferDirection(f.direction);
    setNotice(tr('Review the calculated dates and confirm the exact scope.','Provjeri izračunate datume i potvrdi točan opseg.'));
  }
  function reviewManualFilters(){
    if(filterHint.kind==='none'||!valid()||busyRef.current||cancelBusyRef.current||uncertain||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation)return;
    setScopeReview(null);setFilterSource({question:question.trim(),operation});setConfirmed(false);
    if(operation==='read_shipment_lines')setShipmentMode('filtered');
    setNotice(tr('Set the exact filters yourself, review the fields and confirm again before sending.','Samostalno postavi točne filtre, provjeri polja i ponovno potvrdi prije slanja.'));
  }
  function applySuggestedFilters(){
    if(filterHint.kind!=='suggested'||latestScopeKey.current!==scopeKey||!valid()||busyRef.current||uncertain||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation||!permittedReadOperations.includes(operation))return;
    const f=filterHint.filters;
    setScopeReview(null);setFilterSource({question:question.trim(),operation});setConfirmed(false);
    if(operation==='read_shipment_lines')setShipmentMode('filtered');
    // A fresh suggestion replaces old date/status/direction values, never
    // silently borrows a reference date from an earlier question. Exact
    // supplier/record selection remains separate and unchanged.
    if(transfer){setTransferStatus(f.status??'all');setTransferDirection(f.direction??'all');}
    if(operation==='read_shipment_lines'||purchase){setShipmentStatus(f.status??(purchase?'open':'all'));setShipmentAsOf(f.asOf??'');setShipmentFrom(f.from??'');setShipmentThrough(f.through??'');}
    if(transfer||operation==='read_stock_movements'){setRangeStart(f.start??'');setRangeEnd(f.endExclusive??'');}
    setNotice(tr('Review the proposed filters above. Complete any required reference date and confirm again before sending.','Provjeri predložene filtre iznad. Dopuni obvezni referentni datum ako nedostaje i ponovno potvrdi prije slanja.'));
  }

  function showError(reason: unknown, mutation: boolean) {
    if (!valid()) return;
    if (reason instanceof ApiError) {
      if (reason.status === 401 || reason.status === 403 || reason.code === 'AGENT_CONVERSATION_DISABLED') { clearStockAgentRecovery(); onUnavailable(); return; }
      if (!mutation && ['AGENT_CONVERSATION_CONFLICT','AGENT_CONVERSATION_NOT_FOUND'].includes(reason.code??'')) {
        // Never keep a known stale private snapshot or consent on screen.
        // Leave durable recovery pointers intact; reload is a read, not replay.
        resetThread(); setUncertain(true);
        setError(tr('Private history changed or is no longer available. Reload history before continuing. Nothing was resent.', 'Privatna povijest se promijenila ili više nije dostupna. Ponovno učitaj povijest prije nastavka. Ništa nije ponovno poslano.'));
        return;
      }
      if (reason.code === 'AGENT_CONVERSATION_RETENTION_PROTECTED') {
        clearDeleteReview();
        setError(tr('This conversation cannot be deleted because it is protected by the retention policy.', 'Razgovor nije moguće izbrisati zbog pravila čuvanja podataka.'));
        return;
      }
      if (reason.code === 'AGENT_REQUEST_ID_INVALID') {
        setError(tr('Request identifier expired or invalid. Reload the app, check your device clock and verify recovery before sending again.', 'Identifikator zahtjeva je istekao ili nije ispravan. Osvježi aplikaciju, provjeri sat uređaja i oporavak prije ponovnog slanja.'));
        return;
      }
      if (reason.code === 'AGENT_REQUEST_CANCELLED') {
        setUncertain(true);
        setNotice(tr('Cancellation acknowledged. Reload history to verify the final status.', 'Otkazivanje je potvrđeno. Učitaj povijest za provjeru konačnog statusa.'));
        return;
      }
      if (mutation && (reason.status === 0 || reason.status === 409 || reason.status >= 500 || [408, 425, 499].includes(reason.status))) {
        setUncertain(true);
        setError(tr('The request may have been interrupted or the conversation changed. Reload history before sending again.', 'Zahtjev je možda prekinut ili se razgovor promijenio. Ponovno učitaj povijest prije slanja.'));
        return;
      }
      if(catalog&&reason.code==='AGENT_CATALOG_TOO_WIDE'){setError(tr('Too many related records. Open the catalog directly; no partial analysis.','Previše povezanih zapisa. Otvori katalog izravno; nema nepotpune analize.'));return;}
      if(reason.code==='AGENT_TRANSFER_FILTER_TOO_WIDE'){setError(tr('Too many matching transfers. Narrow filters; no partial totals.','Previše odgovarajućih transfera. Suzi filtre; nema nepotpunih zbrojeva.'));return;}
      if(warehouse&&['AGENT_WAREHOUSE_TOO_WIDE','AGENT_SHIPMENT_FILTER_TOO_WIDE'].includes(reason.code??'')){setError(tr('Warehouse exceeds complete-analysis limits. Narrow the product search or use individual product analysis; no partial totals returned.','Skladište prelazi granice potpune analize. Suzi pretragu proizvoda ili koristi analizu pojedinačnog proizvoda; nepotpuni zbrojevi nisu vraćeni.'));return;}
      if(replenishment&&['AGENT_PO_FILTER_TOO_WIDE','AGENT_SHIPMENT_FILTER_TOO_WIDE'].includes(reason.code??'')){setError(tr('Too many linked records for a complete replenishment analysis. Use the separate shipment or purchase order analysis with narrower filters. No partial totals returned.','Previše povezanih zapisa za potpunu analizu nabave. Koristi zasebnu analizu pošiljki ili narudžbenica s užim filtrima. Nepotpuni zbrojevi nisu vraćeni.'));return;}
      if(reason.code==='AGENT_PO_FILTER_TOO_WIDE'){setError(tr('Too many purchase order or linked receipt lines. Narrow the filter; no partial totals returned.','Previše stavki narudžbenica ili povezanih primitaka. Suzi filtar; nepotpuni zbrojevi nisu vraćeni.'));return;}
      if(reason.code==='AGENT_SHIPMENT_FILTER_TOO_WIDE'){setError(tr('More than 50 matching shipment lines. Narrow the supplier, status or date filter; no partial totals returned.','Više od 50 odgovarajućih stavki. Suzi dobavljača, status ili datum; nepotpuni zbrojevi nisu vraćeni.'));return;}
      if(reason.code==='AGENT_OPERATIONAL_READ_TOO_WIDE'){setError(tr('Too many records for this report. Narrow the period or location; no partial totals were returned.','Previše zapisa za ovaj izvještaj. Suzi razdoblje ili lokaciju; nepotpuni zbrojevi nisu vraćeni.'));return;}
      if (reason.code === 'AGENT_MOVEMENT_RANGE_TOO_WIDE') { setError(tr('Too many movements for this range. Choose a shorter period; no partial totals were returned.', 'Previše kretanja za ovo razdoblje. Odaberi kraće razdoblje; nepotpuni zbrojevi nisu vraćeni.')); return; }
      if (reason.code === 'AGENT_TOOL_LIMIT' || reason.code === 'AGENT_INVALID_TOOL_ARGUMENTS') {
        setError(tr('Ask a question for the selected stock operation, product and location. Other actions are not enabled.', 'Postavi pitanje za odabranu operaciju, proizvod i lokaciju. Ostale radnje nisu dostupne.'));
        return;
      }
      if(reason.code==='AGENT_PROVIDER_NOT_CONFIGURED'){setError(tr('External AI is not configured. Local supported answers are still available.','Vanjski AI nije konfiguriran. Podržani lokalni odgovori i dalje su dostupni.'));return;}
      if (reason.status === 429) { setError(tr('The hourly assistant limit has been reached.', 'Dosegnuto je satno ograničenje asistenta.')); return; }
    }
    if (mutation && !(reason instanceof ApiError)) setUncertain(true);
    setError(tr('The assistant could not complete this request. No inventory change was requested. Check history before retrying.', 'Asistent nije mogao dovršiti zahtjev. Nije zatražena promjena zalihe. Provjeri povijest prije ponovnog slanja.'));
  }
  async function perform(task: () => Promise<void>, mutation = false) {
    if (busyRef.current || cancelBusyRef.current || !valid()) return;
    clearDeleteReview();
    busyRef.current = true; setBusy(true); setError(''); setNotice('');
    try { await task(); } catch (reason) { showError(reason, mutation); }
    finally { busyRef.current = false; if (active.current && actorKey() === identity) setBusy(false); }
  }
  async function refreshList() {
    const result = await apiRequest<{ conversations: Summary[] }>(`${BASE}/conversations`);
    if (valid()) setList(result.conversations);
  }
  function resetThread() {
    returnSource.current=null;setSourceFocus(null);setSourceAnswer(null);
    localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;
    currentThread.current=null;latestScopeKey.current='';setDetailDraft(false);setNaturalMessage('');setShortageAnswer(null);clearNaturalExtras();setNaturalClarification(false);
    setThread(null); setCatalogSuppliers([]);setCatalogSupplier('');setSelection(null); setPositions([]); setPositionContext(null); setQuestionSource(null); setQuestion(''); setQuery(''); setReuse(false);
    setConfirmed(false); setOperation('read_stock_position'); setRangeStart(''); setRangeEnd(''); clearDeleteReview(); setError(''); setNotice(''); setRecoveredTurnIndex(null);
  }
  async function currentRecoveryScope() {
    const scope = await recoveryScope(identity);
    if (!valid()) throw new Error('Agent identity changed');
    return scope;
  }
  function syncPendingPointers(scope: string) {
    const remaining = readRecoveryPointers(scope).filter(p => p.state === 'pending');
    pendingRequest.current = remaining[0]?.id ?? null;
    setPendingCount(remaining.length); setUncertain(remaining.length > 0);
  }
  function recoveryStorageFailed() {
    setRecoveryUnavailable(true); setUncertain(true); setConfirmed(false);
  }
  // Only authenticated GETs are issued on open/reload. An unresolved POST is
  // never replayed, even if its response was lost on a different browser tab.
  async function reconcile(restoreSaved: boolean): Promise<boolean> {
    let scope: string;
    let pointers: ReturnType<typeof readRecoveryPointers>;
    try { scope = await currentRecoveryScope(); pointers = readRecoveryPointers(scope); }
    catch {
      if (!valid()) return true;
      recoveryStorageFailed();
      setNotice(tr('Recovery storage is unavailable. Check your private history; new questions are blocked until recovery storage is available.', 'Pohrana za oporavak nije dostupna. Provjeri privatnu povijest; nova pitanja su blokirana dok pohrana ne postane dostupna.'));
      return true;
    }
    setRecoveryUnavailable(false);
    const pending = pointers.filter(p => p.state === 'pending');
    const pointer = pending[0] ?? (restoreSaved ? pointers.filter(p => p.state === 'saved').at(-1) : undefined);
    pendingRequest.current = pending[0]?.id ?? null;
    setPendingCount(pending.length);
    setUncertain(pending.length > 0);
    if (!pointer) return false;
    const result = await apiRequest<{ status: 'saved'; conversation: Thread; turn_index: number } | { status: RequestStatus }>(`${BASE}/request-result/${pointer.id}`);
    if (!valid()) return true;
    if (result.status === 'saved') {
      resetThread(); setThread(result.conversation); setRecoveredTurnIndex(result.turn_index);
      // Do not turn a successfully recovered result into an error solely
      // because the browser failed to update its local correlation hint.
      try {
        markRecoverySaved(scope, pointer.id);
        syncPendingPointers(scope);
      } catch { recoveryStorageFailed(); }
      setNotice(tr('Saved answer recovered from your private history. No new AI request was made.', 'Spremljeni odgovor pronađen je u tvojoj privatnoj povijesti. Nije poslan novi AI zahtjev.'));
    } else if (pointer.state === 'pending' && (result.status === 'cancelled' || result.status === 'failed')) {
      try { forgetRecovery(scope, pointer.id); syncPendingPointers(scope); }
      catch { recoveryStorageFailed(); }
      setConfirmed(false);
      setNotice(result.status === 'cancelled'
        ? tr('Request cancelled before saving an answer. External processing may already have incurred costs.', 'Zahtjev je otkazan prije spremanja odgovora. Vanjska obrada možda je već izazvala trošak.')
        : tr('Request failed before saving an answer. No question was resent.', 'Zahtjev nije uspio prije spremanja odgovora. Pitanje nije ponovno poslano.'));
    } else if (pointer.state === 'saved') {
      // Previously confirmed but no longer visible (deleted, expired, etc.).
      try { forgetRecovery(scope, pointer.id); syncPendingPointers(scope); }
      catch { recoveryStorageFailed(); }
      setNotice(tr('The previously saved conversation is no longer available. Choose from your private history.', 'Prethodno spremljeni razgovor više nije dostupan. Odaberi iz privatne povijesti.'));
    } else if (result.status === 'in_progress' || result.status === 'cancelling' || result.status === 'committing') {
      setNotice(requestStatusText(result.status));
    } else {
      setNotice(tr('No saved answer confirmed yet. The earlier request may still complete. Check again or explicitly discard the recovery link; no request will be resent automatically.', 'Spremljeni odgovor još nije potvrđen. Prethodni zahtjev još može završiti. Provjeri ponovno ili izričito odbaci poveznicu za oporavak; zahtjev se neće automatski ponoviti.'));
    }
    return true;
  }
  function requestStatusText(status: RequestStatus) {
    switch (status) {
      case 'in_progress': return tr('Request is still processing. You can request cancellation or check again.', 'Zahtjev je još u obradi. Možeš zatražiti otkazivanje ili ponovno provjeriti.');
      case 'cancelling': return tr('Cancellation requested. Check again to confirm the final status; provider costs may already exist.', 'Otkazivanje je zatraženo. Ponovno provjeri konačni status; trošak vanjske obrade možda već postoji.');
      case 'committing': return tr('Answer may be saving. Cancellation is no longer available. Reload history to check.', 'Odgovor se možda sprema. Otkazivanje više nije dostupno. Učitaj povijest za provjeru.');
      case 'cancelled': case 'failed': return tr('Request stopped before saving. Reload history to confirm the final status.', 'Zahtjev je zaustavljen prije spremanja. Učitaj povijest za provjeru konačnog statusa.');
      default: return tr('Request status is not confirmed. Cancellation was not confirmed. Reload history to check.', 'Status zahtjeva nije potvrđen. Otkazivanje nije potvrđeno. Učitaj povijest za provjeru.');
    }
  }
  async function cancelRequest() {
    const id = pendingRequest.current;
    if (!id || !valid() || cancelBusyRef.current) return;
    cancelBusyRef.current = true; setCancelBusy(true);
    try {
      const scope = await currentRecoveryScope();
      if (!readRecoveryPointers(scope).some(p => p.id === id && p.state === 'pending') || pendingRequest.current !== id || !valid()) return;
      const result = await apiRequest<{ status: RequestStatus }>(`${BASE}/request-cancel`, {
        method: 'POST', idempotencyKey: privateAgentMutationKey(), headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ request_id: id, expected_session_id: getCurrentTenantSessionId() }), skipMutationFeedback: true
      });
      if (valid() && pendingRequest.current === id) { setUncertain(true); setNotice(requestStatusText(result.status)); }
    } catch (reason) {
      if (valid() && pendingRequest.current === id) {
        if (reason instanceof ApiError && (reason.status === 401 || reason.status === 403 || reason.code === 'AGENT_CONVERSATION_DISABLED')) showError(reason, false);
        else setNotice(requestStatusText('not_confirmed'));
      }
    } finally { cancelBusyRef.current = false; if (valid()) setCancelBusy(false); }
  }
  function sourceFilter(turn:Turn,p:SourcePointer):SourceFilter|null|undefined {
    if(!turn?.evidence||turn.unavailable||!('scope' in turn.evidence))return undefined;
    const e=turn.evidence;
    const part=e.scope==='replenishment_need'?(p.kind==='shipment'?e.inbound:e.orders):e;
    if(p.kind==='transfer'&&part.scope==='stock_transfer_lines'&&part.rows.some(r=>r.id===p.line&&r.transfer_id===p.record))return part.filter;
    if(p.kind==='shipment'&&(part.scope==='latest_shipment_lines'||part.scope==='filtered_shipment_lines')&&part.rows.some(r=>r.id===p.line&&r.shipment_id===p.record))return part.filter??null;
    if(part.scope==='purchase_order_lines'&&(
      (p.kind==='order'&&part.rows.some(r=>r.id===p.line&&r.purchase_order_id===p.record))||
      (p.kind==='receipt'&&part.rows.some(r=>r.links.some(l=>l.id===p.line&&l.shipment_id===p.record)))
    ))return part.filter;
    return undefined;
  }
  function sourceCurrent(p:SourcePointer){
    return valid()&&hasPermission(TENANT_PERMISSIONS.STOCK_READ)&&currentRoute.current===routeKey&&
      (p.kind==='transfer'?transferAllowed:p.kind==='shipment'?shipmentAllowed:purchaseAllowed);
  }
  function sourceMismatch(){
    resetThread();setList([]);setUncertain(true);
    setError(tr('The original line could not be verified. Reload private history.','Izvorna stavka nije potvrđena. Ponovno učitaj privatnu povijest.'));
  }
  function sourceFor(turn:Turn,index:number):SourceOpen{
    return (kind,line,record)=>{
      if(!thread||thread.turns[index]!==turn||currentThread.current!==thread||uncertain||!opened||!exactDetailId(line)||!exactDetailId(record))return;
      const p:SourcePointer={id:thread.id,version:thread.version,index,kind,line,record};
      if(!sourceCurrent(p)||sourceFilter(turn,p)===undefined)return;
      void perform(async()=>{
        setSourceAnswer(null);setConfirmed(false);setConfirmedScope(null);
        const proof=await apiRequest<SourceProof>(sourcePath(p,'open'));
        if(!sourceCurrent(p)||currentThread.current!==thread)return;
        if(!matchesSource(p,proof))return sourceMismatch();
        if(kind==='order'||kind==='transfer'){
          // Invalidate only the addressed detail, including a same-page revisit.
          const queryKey=[kind==='order'?'purchase-order':'stock-transfer',record];
          await queryClient.invalidateQueries({queryKey,exact:true});
          if(!sourceCurrent(p)||currentThread.current!==thread)return;
        }
        resetThread();clearFollowUpFilters();setList([]);setOpened(false);
        returnSource.current=p;
        void navigate(documentPath(kind,record,line));
      });
    };
  }
  async function resumeSource(p:SourcePointer) {
    if(!sourceCurrent(p)||returnSource.current!==p)return;
    const data=await apiRequest<SourceProof&{conversation:Thread}>(sourcePath(p,'resume'));
    if(!sourceCurrent(p)||returnSource.current!==p)return;
    const saved=data.conversation;
    if(!matchesSource(p,data)||saved?.id!==p.id||saved.version!==p.version||saved.turns?.length!==p.version||
      sourceFilter(saved.turns[p.index],p)===undefined)return sourceMismatch();
    resetThread(); clearFollowUpFilters();setConfirmedScope(null);
    setThread(saved);setSourceFocus({pointer:p,thread:saved,selected:sourceFilter(saved.turns[p.index],p)??null});
  }
  function checkSource(selected:SourceFilter|null,submitted?:string){
    if(!sourceFocus||sourceFocus.thread!==thread||currentThread.current!==thread||uncertain||!thread)return;
    const p=sourceFocus.pointer;
    const filter=sourceFilter(thread.turns[p.index],p);
    if(filter===undefined||!sourceCurrent(p))return;
    void perform(async()=>{
      setSourceAnswer(null); setConfirmed(false); setConfirmedScope(null);
      setSourceFocus({...sourceFocus,selected});
      const changes={...(selected&&selected.status!==filter?.status?{status:selected.status}:{}),
        ...(selected?.direction&&selected.direction!==filter?.direction?{direction:selected.direction}:{})};
      const result=await apiRequest<SourceAnswer>(sourcePath(p,'read',changes));
      if(!sourceCurrent(p)||currentThread.current!==thread||submitted&&currentQuestion.current.trim()!==submitted)return;
      if(!completeSourceAnswer(p,result,selected))return sourceMismatch();
      setSourceAnswer(result);
    });
  }
  function reviewSource(turn:Turn,index:number) {
    if(!sourceFocus||sourceFocus.thread!==thread||sourceFocus.pointer.index!==index||!thread)return null;
    const p=sourceFocus.pointer;
    if(sourceFilter(turn,p)===undefined||!sourceCurrent(p))return null;
    return <SourceReview pointer={p} hr={hr} busy={busy||uncertain} filter={sourceFocus.selected} answer={sourceAnswer}
      change={selected=>{setSourceFocus({...sourceFocus,selected});setSourceAnswer(null);}} check={checkSource}/>;
  }
  function open() {
    setOpened(true);
    const p=returnSource.current;
    void perform(async () => {
      const handled=await reconcile(!p);
      if(!valid())return;
      if(p&&!handled)await resumeSource(p);
      if(valid())await refreshList();
    });
  }
  function close() {
    if (busyRef.current || cancelBusyRef.current) return;
    resetThread(); setList([]); setUncertain(false); pendingRequest.current = null; setPendingCount(0);
    focusLauncher.current = true;
    setOpened(false); clearDeleteReview(); setRecoveryUnavailable(false);
  }
  function reload() {
    if(returnSource.current&&!thread&&!uncertain){ open(); return; }
    setSourceFocus(null);setSourceAnswer(null);
    localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;clearNaturalExtras();
    void perform(async () => {
      if (await reconcile(!thread)) { if (valid()) await refreshList(); return; }
      await refreshList();
      if (thread) {
        try {
          const result = await apiRequest<Thread>(`${BASE}/conversations/${thread.id}`);
          if (valid()) { setThread(result); setReuse(false); setSelection(null); setPositions([]); setPositionContext(null); setQuestionSource(null); setConfirmed(false); }
        } catch (reason) {
          if (!(reason instanceof ApiError) || reason.status !== 404) throw reason;
          if (valid()) resetThread();
        }
      }
      if (valid()) { setUncertain(false); setConfirmed(false); setOperation('read_stock_position'); setRangeStart(''); setRangeEnd(''); clearDeleteReview(); }
    });
  }
  function discardRecovery() {
    if (!pendingRequest.current) return;
    const id = pendingRequest.current;
    void perform(async () => {
      const scope = await currentRecoveryScope();
      try {
        forgetRecovery(scope, id);
        // Do not reopen an unrelated older confirmed conversation on next open.
        forgetSavedRecovery(scope);
      } catch { recoveryStorageFailed(); return; }
      pendingRequest.current = null;
      resetThread();
      if (!await reconcile(false)) setNotice(tr('Recovery link discarded locally. The earlier request may still complete; check private history. Nothing was cancelled or resent.', 'Poveznica za oporavak lokalno je odbačena. Prethodni zahtjev još može završiti; provjeri privatnu povijest. Ništa nije otkazano ni ponovno poslano.'));
      if (valid()) await refreshList();
    });
  }
  function load(id: string) {
    returnSource.current=null;setSourceFocus(null);setSourceAnswer(null);
    dependentAnchor.current=null;
    setShortageAnswer(null);clearNaturalExtras();setNaturalMessage('');setNaturalClarification(false);
    if (uncertain && !recoveryUnavailable) return;
    void perform(async () => {
      let localUnavailable = false;
      let hasPending = false;
      try {
        const scope = await currentRecoveryScope();
        hasPending = readRecoveryPointers(scope).some(p => p.state === 'pending');
        if (!hasPending) forgetSavedRecovery(scope);
      } catch {
        if (!valid()) return;
        localUnavailable = true;
      }
      if (hasPending) { await reconcile(false); return; }
      if (!id) { resetThread(); return; }
      const result = await apiRequest<Thread>(`${BASE}/conversations/${id}`);
      if (!valid()) return;
      setThread(result); setSelection(null); setPositions([]); setPositionContext(null); setQuestionSource(null); setReuse(false); setQuestion(''); setQuery('');
      setConfirmed(false); setOperation('read_stock_position'); setRangeStart(''); setRangeEnd(''); clearDeleteReview(); setRecoveredTurnIndex(null);
      setRecoveryUnavailable(localUnavailable); setUncertain(localUnavailable);
    });
  }
  function searchEntities(kind:'product'|'supplier'|'warehouse') {
    dependentAnchor.current=null;
    void perform(async()=>{
      const filter=kind==='product'&&catalogSupplier?`&supplier_id=${encodeURIComponent(catalogSupplier)}`:'';
      const result=await apiRequest<{entities:(Partial<Position>&Partial<SupplierOption>)[];truncated:boolean}>(`${BASE}/entities?kind=${kind}&q=${encodeURIComponent(query.trim())}${filter}`);
      if(!valid())return;
      setSelection(null);setPositions([]);setReuse(false);setPositionContext(null);setConfirmed(false);
      if(kind==='supplier'){setCatalogSuppliers(result.entities.filter(x=>x.supplier_id&&x.supplier_name) as SupplierOption[]);setCatalogSupplier('');setOperation('read_product_procurement_context');}
      else if(kind==='product'){setPositions(result.entities.map(x=>({product_id:x.product_id!,product_name:x.product_name!,sku:x.sku,storage_location_id:null,storage_location_name:''})));setOperation('read_product_procurement_context');}
      else {setPositions(result.entities.map(x=>({product_id:null,product_name:'',storage_location_id:x.storage_location_id!,storage_location_name:x.storage_location_name!})));setOperation('read_warehouse_replenishment');}
      setNotice(result.truncated?tr('First 50 matches. Narrow search before selecting.','Prvih 50 rezultata. Suzi pretragu prije odabira.'):result.entities.length?tr('Select an exact match; no automatic choice.','Odaberi točan rezultat; nema automatskog odabira.'):tr('No matching records.','Nema odgovarajućih zapisa.'));
    });
  }
  function search(event: FormEvent) {
    dependentAnchor.current=null;
    event.preventDefault();
    void perform(async () => {
      const result = await apiRequest<{ positions: Position[]; truncated: boolean }>(`${BASE}/positions?q=${encodeURIComponent(query.trim())}`);
      if (!valid()) return;
      setPositions(result.positions); setPositionContext(null); setSelection(null); setReuse(false); setConfirmed(false); if(purchase)setOperation('read_stock_position');
      if (!result.positions.length) setNotice(tr('No matching stock positions.', 'Nema odgovarajućih pozicija zalihe.'));
      else if (result.truncated) setNotice(tr('Showing the first 50 positions. Narrow the search.', 'Prikazano je prvih 50 pozicija. Suzi pretragu.'));
    });
  }
  function searchHistorical() {
    dependentAnchor.current=null;
    if(!movementAllowed||query.trim().length<2) return;
    void perform(async()=>{
      const result=await apiRequest<{positions:Position[];truncated:boolean}>(`${BASE}/historical-positions?q=${encodeURIComponent(query.trim())}`);
      if(!valid()) return;
      setPositions(result.positions); setPositionContext(null); setSelection(null); setReuse(false); setConfirmed(false); setOperation('read_stock_movements');
      setNotice(result.truncated?tr('Showing the first 50 historical positions. Narrow the search.','Prikazano je prvih 50 povijesnih pozicija. Suzi pretragu.'):result.positions.length?tr('Select a product and location with recorded movements.','Odaberi proizvod i lokaciju s evidentiranim kretanjima.'):tr('No matching historical positions.','Nema odgovarajućih povijesnih pozicija.'));
    });
  }
  function changeSupplierSearch(value:string){
    latestSupplierSearch.current=value;setSupplierSearch(value);setShipmentSupplier('');setSupplierOptions(null);setConfirmed(false);setScopeReview(null);
  }
  function loadShipmentSuppliers(){
    if(!shipmentTarget||wrongTarget||!valid()||busyRef.current||cancelBusyRef.current||uncertain||latestScopeKey.current!==scopeKey||currentQuestion.current.trim()!==question.trim()||currentOperation.current!==operation||(!purchase&&!filteredShipment)||(purchase?!purchaseAllowed:!shipmentAllowed)||supplierSearchInvalid||latestSupplierSearch.current!==supplierSearch)return;
    const key=shipmentKey;const target=selectedIds(shipmentTarget);
    const term=detailSupplierId||supplierSearch.trim();const suffix=term?`&q=${encodeURIComponent(term)}`:'';
    setConfirmed(false);setScopeReview(null);setShipmentSupplier('');setSupplierOptions(null);
    void perform(async()=>{
      const result=await apiRequest<{suppliers:SupplierOption[];truncated:boolean}>(purchase?`${BASE}/purchase-order-suppliers?product_id=${encodeURIComponent(target.product_id!)}${suffix}`:`${BASE}/shipment-suppliers?product_id=${encodeURIComponent(target.product_id!)}&storage_location_id=${encodeURIComponent(target.storage_location_id!)}${suffix}`);
      if(valid()&&latestSupplierLookupKey.current===supplierLookupKey&&currentQuestion.current.trim()===question.trim()&&currentOperation.current===operation&&latestSupplierSearch.current===supplierSearch)setSupplierOptions({key,...result,suppliers:detailSupplierId?result.suppliers.filter(x=>x.supplier_id===detailSupplierId):result.suppliers});
    });
  }
  function searchPurchaseOrders(){
    dependentAnchor.current=null;
    if(!purchaseAllowed||query.trim().length<2)return;
    void perform(async()=>{
      const result=await apiRequest<{positions:Position[];truncated:boolean}>(`${BASE}/purchase-order-products?q=${encodeURIComponent(query.trim())}`);
      if(!valid())return;
      setPositions(result.positions);setPositionContext(null);setSelection(null);setReuse(false);setConfirmed(false);setOperation('read_purchase_order_lines');if(!purchase)setShipmentStatus('open');
      setNotice(result.truncated?tr('First 50 products. Narrow the search.','Prvih 50 proizvoda. Suzi pretragu.'):tr('Select a product. Purchase orders cover the organization, not one warehouse.','Odaberi proizvod. Narudžbenice obuhvaćaju organizaciju, ne samo jedno skladište.'));
    });
  }
  function searchShipments() {
    dependentAnchor.current=null;
    if(!shipmentAllowed||query.trim().length<2)return;
    void perform(async()=>{
      const result=await apiRequest<{positions:Position[];truncated:boolean}>(`${BASE}/shipment-positions?q=${encodeURIComponent(query.trim())}`);
      if(!valid())return;
      setPositions(result.positions);setPositionContext(null);setSelection(null);setReuse(false);setConfirmed(false);setOperation('read_shipment_lines');if(purchase)setShipmentStatus('all');if(explicitCommercialSupplier(question,'read_shipment_lines'))setShipmentMode('filtered');
      setNotice(result.truncated?tr('First 50 shipment positions. Narrow the search.','Prvih 50 pozicija pošiljki. Suzi pretragu.'):tr('Select a product and assigned location. Results cover all suppliers.','Odaberi proizvod i dodijeljenu lokaciju. Rezultati obuhvaćaju sve dobavljače.'));
    });
  }
  function usePagePosition() {
    dependentAnchor.current=null;
    if (!pageContext) return;
    const requestedContext = contextKey;
    void perform(async () => {
      const result = await apiRequest<{ positions: Position[]; truncated: boolean }>(`${BASE}/page-positions?${pageContext}`);
      if (!valid() || currentContext.current !== requestedContext) return;
      setPositions(result.positions); setPositionContext(requestedContext); setReuse(false); setConfirmed(false);
      setSelection(uniquePagePosition(result));
      if (!result.positions.length) setNotice(tr('No visible stock position for this page.', 'Za ovu stranicu nema vidljive pozicije zalihe.'));
      else if (result.truncated) setNotice(tr('Showing the first 50 positions. Narrow the search.', 'Prikazano je prvih 50 pozicija. Suzi pretragu.'));
      else if (result.positions.length > 1) setNotice(tr('Select the intended storage location.', 'Odaberi željenu skladišnu lokaciju.'));
    });
  }
  function requestNaturalProposal() {
    dependentAnchor.current=null;
    const submitted=question.trim(),context=contextKey,requestedThread=thread;
    if(dependentOnly||dependentIntent.current===submitted||!submitted||!valid()||busyRef.current||cancelBusyRef.current||uncertain||currentQuestion.current.trim()!==submitted||currentThread.current!==requestedThread||latestScopeKey.current!==scopeKey||currentContext.current!==context||naturalStockAgentPlan(submitted,permittedReadOperations).kind!=='clarify'&&naturalOperationalPlan(submitted,permittedReadOperations,null)?.kind!=='clarify'&&naturalProcurementPlan(submitted,permittedReadOperations,null)?.kind!=='clarify')return;
    setNaturalProposal(null);
    const generation=++sequenceGeneration.current;
    void perform(async()=>{
      const result=await apiRequest<NaturalProposal>(`${BASE}/plan-question`,{method:'POST',idempotencyKey:privateAgentMutationKey(),headers:{'Content-Type':'application/json'},body:JSON.stringify({question:submitted,expected_session_id:getCurrentTenantSessionId(),external_question_confirmed:true}),skipMutationFeedback:true});
      if(!valid()||currentQuestion.current.trim()!==submitted||currentContext.current!==context||currentThread.current!==requestedThread||generation!==sequenceGeneration.current)return;
      if(result.scope!=='natural_question_proposal'||typeof result.question!=='string'||result.question.length<2||result.question.length>500)throw Error('Invalid proposal');
      if(result.operation!=='clarify'){
        if(!proposalMatchesNatural(result,permittedReadOperations)||result.operation!=='read_sequence'&&result.question.trim()===submitted){
          setNaturalMessage(tr('The AI could not propose a safe supported read. Please clarify the question.','AI nije mogao predložiti sigurno podržano čitanje. Pojasni pitanje.'));return;
        }
      }
      setNaturalProposal({proposal:result,question:submitted,context,thread:requestedThread,identity,generation});
    });
  }
  function executeReadSequence(reads:SequenceRead[]){
    const submitted=question.trim(),context=contextKey,requestedThread=thread;
    const scopeCurrent=()=>valid()&&currentQuestion.current.trim()===submitted&&currentContext.current===context&&currentThread.current===requestedThread;
    if(!scopeCurrent()||busyRef.current||cancelBusyRef.current||uncertain)return;
    localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;setConfirmed(false);setConfirmedScope(null);setSelection(null);setReuse(false);setNaturalClarification(false);setNaturalMessage('');clearNaturalExtras();
    const generation=sequenceGeneration.current;const current=()=>scopeCurrent()&&generation===sequenceGeneration.current;
    void perform(async()=>{
      const answers:SequenceResult[]=[];
      for(const read of reads){
        if(!current())return;
        const answer=await apiRequest<OperationalAnswer|LocalStockAnswer|ProcurementAnswer>(read.path);
        if(!current())return;
        if(!validSequenceAnswer(read,answer)){
          setNaturalMessage(tr('One read could not return a complete valid result. No combined answer is shown. Specify the exact product, warehouse or period and retry.','Jedno čitanje nije vratilo potpuni valjani rezultat. Objedinjeni odgovor nije prikazan. Navedi točan proizvod, skladište ili razdoblje i pokušaj ponovno.'));return;
        }
        answers.push({read,answer});
      }
      if(current())setSequenceResult({answers,question:submitted,context,thread:requestedThread,identity,permissions:sequencePermissions});
    });
  }
  function executeDependentRead(){
    const review=dependentReview,submitted=question.trim(),context=contextKey,requestedThread=thread;
    if(!review||review.generation!==sequenceGeneration.current||!hasPermission(TENANT_PERMISSIONS.STOCK_READ)||!shipmentAllowed||!purchaseAllowed||!valid()||busyRef.current||cancelBusyRef.current||uncertain||currentQuestion.current.trim()!==submitted||currentThread.current!==requestedThread||currentContext.current!==context||latestScopeKey.current!==scopeKey)return;
    clearNaturalExtras();const generation=sequenceGeneration.current;
    const current=()=>valid()&&hasPermission(TENANT_PERMISSIONS.STOCK_READ)&&generation===sequenceGeneration.current&&currentQuestion.current.trim()===submitted&&currentContext.current===context&&currentThread.current===requestedThread;
    void perform(async()=>{
      const params=new URLSearchParams({order_scope:'organization',...(review.conditional_need?{conditional_need:review.conditional_need}:{}),...(review.warehouse?{warehouse:review.warehouse}:{}),...(review.product?{product:review.product}:{}),...(review.supplier?{supplier:review.supplier}:{}),...(review.from_date&&review.through_date?{from_date:review.from_date,through_date:review.through_date}:{})});
      const result=await apiRequest<DependentAnswer>(`${BASE}/shortage-procurement?${params}`);
      if(!current())return;
      if(result?.scope==='shortage_procurement'&&result.status==='too_many_positions'){
        setNaturalMessage(tr('More than 64 shortage positions: no partial plan was returned. Narrow to a named warehouse or product.','Više od 64 pozicija manjka: nije vraćen djelomičan plan. Suzi na točno skladište ili proizvod.'));return;
      }
      if(result?.scope==='shortage_procurement'&&result.status==='budget_exceeded'){setNaturalMessage(tr('The report exceeded its time or size budget. No combined answer is shown. Narrow to a named warehouse, product, supplier or period.','Izvještaj je prekoračio vremensko ili veličinsko ograničenje. Objedinjeni odgovor nije prikazan. Suzi na točno skladište, proizvod, dobavljača ili razdoblje.'));return;}
      if(result?.scope==='shortage_procurement'&&result.status==='temporarily_unavailable'){setNaturalMessage(tr('The report is temporarily unavailable. No combined answer is shown. Retry the full question; contact support if this persists.','Izvještaj je privremeno nedostupan. Objedinjeni odgovor nije prikazan. Ponovi cijelo pitanje; ako se problem nastavi, obrati se podršci.'));return;}
      if(result?.scope==='shortage_procurement'&&result.status==='warehouse_unresolved'){setNaturalMessage(tr('No unique exact warehouse found. Use its exact recorded name.','Nije pronađeno jedinstveno točno skladište. Navedi njegov točan evidentirani naziv.'));return;}
      if(result?.scope==='shortage_procurement'&&(result.status==='product_unresolved'||result.status==='supplier_unresolved')){setNaturalMessage(result.status==='product_unresolved'?tr('No unique exact product found.','Nije pronađen jedinstveni točan proizvod.'):tr('No unique exact supplier found.','Nije pronađen jedinstveni točan dobavljač.'));return;}
      const validated=validateDependentAnswer(result,review);
      if(!validated){setNaturalMessage(tr('The dependent read did not return complete, comparable evidence. No combined answer is shown.','Ovisno čitanje nije vratilo potpune usporedive podatke. Objedinjeni odgovor nije prikazan.'));return;}
      const approvedScope:DependentScope={conditional_need:review.conditional_need,warehouse:review.warehouse,product:review.product,supplier:review.supplier,from_date:review.from_date,through_date:review.through_date};
      dependentAnchor.current={scope:approvedScope,context,thread:requestedThread,identity,permissions:sequencePermissions};
      setSequenceResult({...validated,dependentScope:approvedScope,question:submitted,context,thread:requestedThread,identity,permissions:sequencePermissions});
    });
  }
  function approveNaturalProposal() {
    if(!naturalProposal||naturalProposalResult?.generation!==sequenceGeneration.current||naturalProposal.operation==='clarify'||!valid()||busyRef.current||uncertain||currentQuestion.current.trim()!==question.trim()||latestScopeKey.current!==scopeKey)return;
    if(!proposalMatchesNatural(naturalProposal,permittedReadOperations))return;
    if(naturalProposal.operation==='read_sequence'){
      const reads=sequenceReads(naturalProposal,permittedReadOperations);if(!reads)return;
      executeReadSequence(reads);return;
    }
    const proposed=naturalProposal.question;
    changeQuestion(proposed);approvedProposal.current={question:proposed,context:contextKey,thread,identity};
  }
  useEffect(()=>{
    const approved=approvedProposal.current;approvedProposal.current=null;
    if(approved&&approved.question===question&&approved.context===contextKey&&approved.thread===thread&&approved.identity===identity)prepareNaturalQuestion();
  },[question]);
  function executeNaturalComparison(draft:NaturalComparisonDraft,fullActivity=false){
    if(fullActivity&&(!draft.referenceLocation||!activityAllowed('stock_activity')))return;
    if((draft.extraLocations?.length??0)>2||draft.extraLocations?.length&&!draft.referenceLocation)return;
    const operation=fullActivity?'stock_activity':'read_stock_movements';
    const current=(request:NaturalComparisonDraft)=>naturalComparisonRef.current===request&&valid()&&activityAllowed(operation)&&sequenceGeneration.current===request.generation&&currentQuestion.current.trim()===request.question&&currentContext.current===request.context&&currentThread.current===request.thread&&identity===request.identity;
    if(!current(draft)||busyRef.current||cancelBusyRef.current||uncertain||latestScopeKey.current!==scopeKey)return;
    const request={...draft};naturalComparisonRef.current=request;setNaturalComparisonDraft(request);setNaturalComparisonResult(null);localAnchor.current=null;
    void perform(async()=>{
      const validate=(result:OperationalAnswer,start:string,end:string,location:string,expectedOperation:FocusActivityOperation=operation)=>{
        const history:HistoryFilter={period:'fixed',start_date:start,end_date_exclusive:end};
        if(!validOperationalAnswer(result,expectedOperation,history)||result.status!=='ok'||!result.product||!(request.matrix?sameProduct(request.product,result.product):result.product===request.product)||result.location!==location||!validFocusedActivityRows(result,{operation:expectedOperation,start,end}))throw Error('Invalid consumption comparison scope');
        const consumption=result.sections.find(s=>s.kind==='movement_totals')?.consumption;
        if(!consumption)throw Error('Complete consumption evidence unavailable');
        return {consumption,result};
      };
      let selected:ReturnType<typeof validate>,previous:ReturnType<typeof validate>;
      const extra:NonNullable<ConsumptionComparison['extra']>=[];
      if(request.matrix){
        const all=request.daily?.locations===null;
        const names=[request.location,...(request.referenceLocation?[request.referenceLocation]:[]),...(request.extraLocations??[])];
        const params=new URLSearchParams({operation,product:request.product,locations:all?'all_active':JSON.stringify(names),include_minimum:'1',period:'fixed',start_date:request.start,end_date_exclusive:request.end,reference_start_date:request.previousStart,reference_end_date_exclusive:request.previousEnd});
        type MatrixReport=ActivitySnapshotReport&{current_minimum?:Minimum|null};
        const snapshot=await apiRequest<{scope:string;status:string;reports?:MatrixReport[];warehouse_count:number;warehouse_scope:string;requested_product:string}>(`${BASE}/natural-operations?${params}`);
        if(!current(request))return;
        if(snapshot?.scope!=='warehouse_period_activity_snapshot')throw Error('Missing warehouse period snapshot');
        if(snapshot.status!=='ok'){
          if(request.daily&&['narrow_warehouses','warehouse_unresolved','product_unresolved'].includes(snapshot.status)){
            localAnchor.current={daily:request.daily,product:request.product,context:request.context,thread:request.thread,identity:request.identity};
          }
          setNaturalMessage(snapshot.status==='narrow_warehouses'
            ?tr('More than four active warehouses. Select up to four by name, e.g. In warehouses Main; Annex. Both periods are retained.','Više od četiri aktivna skladišta. Odaberi do četiri po nazivu, npr. U skladištima Glavno; Pomoćno. Oba razdoblja ostaju ista.')
            :snapshot.status==='product_unresolved'?tr('Product missing or ambiguous. Specify the exact product name.','Proizvod nije pronađen ili je višeznačan. Navedi točan naziv proizvoda.')
            :snapshot.status==='warehouse_unresolved'?tr('Check the exact warehouse names. No partial result.','Provjeri točne nazive skladišta. Nema djelomičnog rezultata.')
            :tr('A complete comparison is unavailable. Try again or narrow the dates.','Potpuna usporedba nije dostupna. Pokušaj ponovno ili skrati razdoblja.'));
          return;
        }
        const reports=snapshot.reports,count=snapshot.warehouse_count;
        if(snapshot.requested_product!==request.product||snapshot.warehouse_scope!==(all?'all_active':'named')||!Number.isInteger(count)||count<1||count>4||!all&&count!==names.length||!Array.isArray(reports)||reports.length!==count*2)throw Error('Complete warehouse period snapshot unavailable');
        const ids=new Set<string>(),labels=new Set<string>();let productId:string|undefined,asOf:string|undefined;
        const matrix=Array.from({length:count},(_,i)=>{
          const a=reports[2*i],b=reports[2*i+1];
          if(a?.status!=='ok'||b?.status!=='ok'||!a.location||!a.product||a.product!==b.product||reports[0].status!=='ok'||a.product!==reports[0].product||
              !validPeriodSnapshotIdentity({scope:'period_activity_snapshot',status:'ok',reports:[a,b]})||!shipmentDateValid(a.as_of))throw Error('Invalid period pair identity');
          const location=a.location,key=location.normalize('NFC').toLowerCase();
          if(labels.has(key)||!all&&key!==names[i].normalize('NFC').toLowerCase())throw Error('Invalid comparison location');
          labels.add(key);
          const id=a.target_identity;
          const selected=validate(a,request.start,request.end,location),previous=validate(b,request.previousStart,request.previousEnd,location,'read_stock_movements');
          if(ids.has(id.storage_location_id)||productId&&productId!==id.product_id||asOf&&asOf!==selected.result.as_of)throw Error('Invalid matrix identity');
          ids.add(id.storage_location_id);productId=id.product_id;asOf=selected.result.as_of;
          const transfer=selected.result.sections.find(s=>s.kind==='transfers')?.transfer_identity;
          if(fullActivity&&(!transfer||transfer.product_id!==id.product_id||transfer.storage_location_id!==id.storage_location_id))throw Error('Invalid matrix transfer identity');
          const minimum=a.current_minimum;
          if(minimum===undefined||Object.hasOwn(b,'current_minimum')||minimum!==null&&!validComparisonMinimum(minimum,id))throw Error('Invalid current stock evidence');
          if(fullActivity){
            const stock=a.sections.find(s=>s.kind==='current_stock')!.rows[0];
            if(!minimum||minimum.unit!==stock[0]||recordedDelta(minimum.minimum,String(stock[4]))!=='0')throw Error('Conflicting current stock');
          }
          return {location,product:a.product,target:id,minimum,asOf:a.as_of,selected:selected.consumption,previous:previous.consumption,...(fullActivity?{activity:selected.result}:{})};
        });
        if(fullActivity&&!consistentWarehouseTransferObservations(matrix.map(x=>x.activity!)))throw Error('Inconsistent matrix transfer observations');
        const periods={start:request.start,end:request.end,previousStart:request.previousStart,previousEnd:request.previousEnd};
        const canonical=reports[0].status==='ok'?reports[0].product!:request.product;
        setNaturalComparisonResult({matrix,selected:matrix[0].selected,previous:matrix[0].previous,...(fullActivity?{activity:{selected:matrix[0].activity!,reference:matrix[1].activity!}}:{}),...periods});
        localAnchor.current={product:canonical,location:matrix[0].location,comparison:true,matrix:true,referenceLocation:matrix[1]?.location,extraLocations:matrix.slice(2).map(x=>x.location),comparisonPeriods:periods,
          ...(request.daily?{daily:{product:canonical,locations:all?null:matrix.map(x=>x.location),periods}}:{}),
          context:request.context,thread:request.thread,identity:request.identity};
        return;
      }
      if(request.referenceLocation){
        if(request.start!==request.previousStart||request.end!==request.previousEnd)throw Error('Warehouse comparison requires one period');
        const locations=[request.location,request.referenceLocation,...(request.extraLocations??[])];
        const params=new URLSearchParams({operation,product:request.product,locations:JSON.stringify(locations),period:'fixed',start_date:request.start,end_date_exclusive:request.end});
        type SnapshotReport=OperationalAnswer&{target_identity:{product_id:string;storage_location_id:string}};
        const snapshot=await apiRequest<{scope:string;status:string;reports?:SnapshotReport[]}>(`${BASE}/natural-operations?${params}`);
        if(!current(request))return;
        if(snapshot?.scope!=='warehouse_activity_snapshot'||snapshot.status!=='ok'||!Array.isArray(snapshot.reports)||snapshot.reports.length!==locations.length)throw Error('Complete warehouse snapshot unavailable');
        const ids=new Set<string>();let productId:string|undefined,asOf:string|undefined;
        const uuid=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
        const validated=snapshot.reports.map((report,i)=>{
          const item=validate(report,request.start,request.end,locations[i]),id=report.target_identity;
          if(!uuid(id?.product_id)||!uuid(id?.storage_location_id)||ids.has(id.storage_location_id)||productId&&productId!==id.product_id||asOf&&asOf!==item.result.as_of)throw Error('Invalid warehouse snapshot identity');
          const transfer=item.result.sections.find(s=>s.kind==='transfers')?.transfer_identity;
          if(fullActivity&&(!transfer||transfer.product_id!==id.product_id||transfer.storage_location_id!==id.storage_location_id))throw Error('Invalid snapshot transfer identity');
          productId=id.product_id;asOf=item.result.as_of;ids.add(id.storage_location_id);return item;
        });
        [selected,previous]=validated;
        validated.slice(2).forEach((item,i)=>extra.push({location:locations[i+2],consumption:item.consumption,...(fullActivity?{activity:item.result}:{})}));
      }else{
        const snapshot=await readPeriodActivitySnapshot('read_stock_movements',request.product,request.location,request.start,request.end,request.previousStart,request.previousEnd);
        if(!current(request))return;
        if(!validPeriodSnapshotIdentity(snapshot))throw Error('Complete period snapshot unavailable');
        selected=validate(snapshot.reports[0],request.start,request.end,request.location);
        previous=validate(snapshot.reports[1],request.previousStart,request.previousEnd,request.location);
      }
      if(fullActivity){
        if(!consistentWarehouseTransferObservations([selected.result,previous.result,...extra.map(e=>e.activity!)]))throw Error('Inconsistent warehouse comparison identities or transfer observations');
      }
      setNaturalComparisonResult({previous:previous.consumption,selected:selected.consumption,extra,...(fullActivity?{activity:{selected:selected.result,reference:previous.result}}:{}),...(request.referenceLocation?{selectedLocation:request.location,referenceLocation:request.referenceLocation}:{}),previousStart:request.previousStart,previousEnd:request.previousEnd,start:request.start,end:request.end});
      localAnchor.current={product:request.product,location:request.location,history:{operation:'read_stock_movements',filter:{period:'fixed',start_date:request.start,end_date_exclusive:request.end}},comparison:true,referenceLocation:request.referenceLocation,extraLocations:request.extraLocations,comparisonPeriods:{start:request.start,end:request.end,previousStart:request.previousStart,previousEnd:request.previousEnd},context:request.context,thread:request.thread,identity:request.identity};
    });
  }
  function prepareNaturalQuestion() {
    const submitted=question.trim(),context=contextKey,requestedThread=thread;
    if(!submitted||!valid()||busyRef.current||cancelBusyRef.current||uncertain||currentQuestion.current.trim()!==submitted||currentThread.current!==requestedThread||latestScopeKey.current!==scopeKey||currentContext.current!==context)return;
    if(sourceFocus&&sourceFocus.thread===requestedThread){
      const choice=lineQuestion(submitted,sourceFocus.pointer.kind,sourceFocus.selected);
      if(choice!==undefined){
        localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;
        setConfirmed(false); setConfirmedScope(null);setSelection(null);setReuse(false);
        setSourceAnswer(null);clearNaturalExtras();setNaturalMessage('');
        if(choice==='clarify'){
          setNaturalMessage(tr('Use the filters at the returned line or name a new product and scope. No additional read was made.','Odaberi filtre na vraćenoj stavci ili navedi novi proizvod i opseg. Nema dodatnog čitanja.'));
          return;
        }
        checkSource(choice,submitted);return;
      }
      setSourceFocus(null);setSourceAnswer(null);
    }
    const anchor=localAnchor.current,pending=pendingOperational.current,previousDependent=dependentAnchor.current;localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;
    const safeDependent=previousDependent&&previousDependent.context===context&&previousDependent.thread===requestedThread&&previousDependent.identity===identity&&previousDependent.permissions===sequencePermissions?previousDependent.scope:null;
    const scopedAnchor=anchor&&anchor.context===context&&anchor.thread===requestedThread&&anchor.identity===identity?anchor:null;
    // Two-location comparisons cannot silently become a single-location generic continuation.
    const warehouseAnchor=scopedAnchor?.referenceLocation?scopedAnchor:null;
    const safeAnchor=warehouseAnchor||scopedAnchor?.daily&&!scopedAnchor.comparison?null:scopedAnchor;
    const procurementPlan=naturalProcurementPlan(submitted,permittedReadOperations,safeAnchor);
    const reportPlan=naturalOperationalReply(submitted,permittedReadOperations,pending&&pending.context===context&&pending.thread===requestedThread&&pending.identity===identity?pending:null)??naturalOperationalPlan(submitted,permittedReadOperations,safeAnchor);
    const follow=naturalFollowUpPlan(submitted,permittedReadOperations,safeAnchor);
    const plan=follow??naturalStockAgentPlan(submitted,permittedReadOperations);
    // Clear the previous draft before resolving the new question; old consent
    // or a previous target must never attach to a different prompt.
    setSelection(null);setPositions([]);setReuse(false);setReuseReview(null);setPositionContext(null);setQuestionSource(null);setConfirmed(false);setConfirmedScope(null);setScopeReview(null);setTopicChoice(null);setDetailDraft(false);clearFollowUpFilters();setQuery('');setShortageAnswer(null);clearNaturalExtras();setNaturalMessage('');setNaturalClarification(false);
    const previousDaily=scopedAnchor?.daily??(isDailyQuestion(submitted)&&scopedAnchor?.comparisonPeriods&&scopedAnchor.location&&!(!scopedAnchor.matrix&&scopedAnchor.referenceLocation)
      ?{product:scopedAnchor.product,periods:scopedAnchor.comparisonPeriods,locations:[scopedAnchor.location,...(scopedAnchor.referenceLocation?[scopedAnchor.referenceLocation]:[]),...(scopedAnchor.extraLocations??[])]}:undefined);
    const daily=dailyPlan(submitted,previousDaily);
    if(daily){
      dependentIntent.current=submitted;
      if(!movementAllowed||!reportStockAllowed){setNaturalMessage(tr('Stock and movement read permissions are required.','Potrebne su dozvole čitanja zaliha i kretanja.'));return;}
      if(daily.kind==='invalid'||suggestStockAgentRead(submitted,permittedReadOperations).writeLike){
        setNaturalMessage(tr('Specify a read-only comparison with an exact product, up to four warehouses and two valid date ranges.','Navedi samo usporedbu za čitanje s točnim proizvodom, do četiri skladišta i dva valjana razdoblja.'));return;
      }
      const {product,locations,periods}=daily.scope;
      if(!periods){
        localAnchor.current={product,daily:daily.scope,context,thread:requestedThread,identity};
        setNaturalMessage(product+' · '+tr('Which two periods? Enter the selected dates first, then the reference, e.g. From 2026-12-01 to 2026-12-10 with from 2026-11-01 to 2026-11-05. End dates are included.','Koja dva razdoblja? Prvo napiši odabrano pa referentno, npr. Od 2026-12-01 do 2026-12-10 s od 2026-11-01 do 2026-11-05. Završni dani su uključeni.'));
        return;
      }
      const draft:NaturalComparisonDraft={daily:daily.scope,matrix:true,product,location:locations?.[0]??'',referenceLocation:locations?.[1],extraLocations:locations?.slice(2),...periods,question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current};
      naturalComparisonRef.current=draft;setNaturalComparisonDraft(draft);return;
    }
    if(consumptionComparisonIntent(submitted)){
      const raw=submitted.replace(/[?!.]$/u,'').trim();
      if(suggestStockAgentRead(submitted,permittedReadOperations).writeLike){setNaturalMessage(tr('Only read-only comparison is supported.','Podržana je samo usporedba za čitanje.'));return;}
      const namedProcurement=raw.match(/^(?:current procurement for warehouse|aktualna nabava za skladi[šs]te)\s*:\s*(.+)$/iu);
      if(namedProcurement){
        const locations=warehouseAnchor?.location&&warehouseAnchor.referenceLocation?[warehouseAnchor.location,warehouseAnchor.referenceLocation,...(warehouseAnchor.extraLocations??[])]:[];
        const location=locations.find(v=>v.normalize('NFC').toLocaleLowerCase()===namedProcurement[1].trim().normalize('NFC').toLocaleLowerCase());
        if(!warehouseAnchor?.comparison||!location||!movementAllowed||!reportStockAllowed||!shipmentAllowed||!purchaseAllowed){setNaturalMessage(tr('Choose an exact warehouse from a completed comparison with current read permissions.','Odaberi točno skladište iz dovršene usporedbe uz aktualne dozvole čitanja.'));return;}
        setDependentReview({question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current,product:warehouseAnchor.product,warehouse:location,conditional_need:'1'});return;
      }
      const warehouseProcurement=raw.match(/^(?:current procurement for (selected|reference) warehouse|aktualna nabava za (odabrano|referentno) skladi[šs]te)$/iu);
      if(warehouseProcurement){
        if(!warehouseAnchor?.comparison||!warehouseAnchor.location||!warehouseAnchor.referenceLocation||!movementAllowed||!reportStockAllowed||!shipmentAllowed||!purchaseAllowed){setNaturalMessage(tr('A completed two-warehouse comparison and current read permissions are required.','Potrebna je dovršena usporedba dvaju skladišta i aktualne dozvole čitanja.'));return;}
        const reference=/^(?:reference|referentno)$/iu.test(warehouseProcurement[1]??warehouseProcurement[2]);
        setDependentReview({question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current,product:warehouseAnchor.product,warehouse:reference?warehouseAnchor.referenceLocation:warehouseAnchor.location,conditional_need:'1'});return;
      }
      if(/^(?:current procurement for the same product and warehouse|aktualna nabava za isti proizvod i skladi[šs]te)$/iu.test(raw)){
        if(!safeAnchor?.comparison||!safeAnchor.location||!movementAllowed||!reportStockAllowed||!shipmentAllowed||!purchaseAllowed){setNaturalMessage(tr('A completed consumption comparison and current stock, shipment and order permissions are required.','Potrebna je dovršena usporedba potrošnje i aktualne dozvole za zalihu, isporuke i narudžbenice.'));return;}
        setDependentReview({question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current,product:safeAnchor.product,warehouse:safeAnchor.location,conditional_need:'1'});
        return;
      }
      if(!movementAllowed||!reportStockAllowed){setNaturalMessage(tr('Stock and movement read permissions are required.','Potrebne su dozvole čitanja zaliha i kretanja.'));return;}
      const short=/^(?:(?:and |a )?(?:consumption comparison|usporedba potro[šs]nje)|compare (?:recorded )?consumption|usporedi (?:evidentiranu )?potro[šs]nju)$/iu.test(raw);
      // Two explicit inclusive date ranges, or a narrow refinement of a completed comparison.
      // Validate every exact target and interval with the existing canonical history parser.
      const rewritten=raw.replace(/^compare (?:recorded )?consumption(?=\s)/iu,'Recorded consumption').replace(/^usporedi (?:evidentiranu )?potro[šs]nju(?=\s)/iu,'Evidentirana potrošnja');
      const prior=safeAnchor?.comparison&&safeAnchor.comparisonPeriods&&safeAnchor.location?safeAnchor:null;
      const explicit=rewritten.match(/^(.+?)\s+((?:from|od) \d{4}-\d{2}-\d{2} (?:to|through|do) \d{4}-\d{2}-\d{2})\s+(?:with|versus|vs\.?|s|sa)\s+((?:from|od) \d{4}-\d{2}-\d{2} (?:to|through|do) \d{4}-\d{2}-\d{2})$/iu);
      const hasExplicitRange=/\s(?:from|od) \d{4}-\d{2}-\d{2}/iu.test(rewritten);
      const refineProduct=hasExplicitRange?null:rewritten.match(/^(?:Recorded consumption for product|Evidentirana potrošnja za proizvod)\s+(.+)$/iu);
      const refineLocation=hasExplicitRange?null:rewritten.match(/^(?:Recorded consumption in warehouse|Evidentirana potrošnja u skladi[šs]tu)\s+(.+)$/iu);
      const refinePeriod=rewritten.match(/^(?:Recorded consumption|Evidentirana potrošnja)\s+(selected|reference|odabrano|referentno)\s+((?:from|od) \d{4}-\d{2}-\d{2} (?:to|through|do) \d{4}-\d{2}-\d{2})$/iu);
      const canonical=(product:string,location:string,range:string)=>naturalOperationalPlan(`Recorded consumption for ${product} in warehouse ${location} ${range}`,permittedReadOperations,null);
      const toInclusive=(end:string)=>new Date(Date.parse(end+'T00:00:00Z')-86400000).toISOString().slice(0,10);
      const rangeText=(start:string,end:string)=>`from ${start} to ${toInclusive(end)}`;
      const matrixBoth=!!(warehouseAnchor?.matrix&&explicit&&/^(?:Recorded consumption|Evidentirana potrošnja)$/iu.test(explicit[1].trim()));
      const matrixHead=explicit?.[1].match(/^(?:Recorded consumption for|Evidentirana potrošnja za)\s+(.+?)\s+(?:in warehouses|u skladi[šs]tima)\s+(.+)$/iu);
      if(matrixHead||matrixBoth||warehouseAnchor?.matrix&&(short||refineProduct||refinePeriod||/^(?:Recorded consumption in warehouses|Evidentirana potrošnja u skladi[šs]tima)\s+/iu.test(rewritten)&&!hasExplicitRange)){
        const old=warehouseAnchor?.comparisonPeriods;
        const names=matrixHead?matrixHead[2].split(';').map(v=>v.trim()):!hasExplicitRange&&/^(?:Recorded consumption in warehouses|Evidentirana potrošnja u skladi[šs]tima)\s+/iu.test(rewritten)?rewritten.replace(/^(?:Recorded consumption in warehouses|Evidentirana potrošnja u skladi[šs]tima)\s+/iu,'').split(';').map(v=>v.trim()):[warehouseAnchor!.location!,warehouseAnchor!.referenceLocation!,...(warehouseAnchor!.extraLocations??[])];
        const product=matrixHead?matrixHead[1].trim():refineProduct?.[1].trim()??warehouseAnchor!.product;
        const selectedChange=refinePeriod&&/^(?:selected|odabrano)$/iu.test(refinePeriod[1]);
        const range=matrixHead||matrixBoth?explicit![2]:selectedChange?refinePeriod![2]:rangeText(old!.start,old!.end),priorRange=matrixHead||matrixBoth?explicit![3]:refinePeriod&&!selectedChange?refinePeriod[2]:rangeText(old!.previousStart,old!.previousEnd);
        if(names.length<2||names.length>4||names.some(v=>!v)||new Set(names.map(v=>v.normalize('NFC').toLocaleLowerCase())).size!==names.length){setNaturalMessage(tr('Specify two to four distinct exact warehouses.','Navedi dva do četiri različita točna skladišta.'));return;}
        const fixedMatrix=(v:ReturnType<typeof naturalOperationalPlan>)=>v?.kind==='report'&&v.operation==='read_stock_movements'&&v.history?.period==='fixed'&&v.history.start_date&&v.history.end_date_exclusive&&validMovementRange(v.history.start_date,v.history.end_date_exclusive)?v:null;
        const pairs=names.map(location=>[fixedMatrix(canonical(product,location,range)),fixedMatrix(canonical(product,location,priorRange))]);
        const first=pairs[0][0],prior=pairs[0][1];
        if(!first||!prior||pairs.some(([a,b],i)=>!a||!b||a.product!==product||b.product!==product||a.location!==names[i]||b.location!==names[i]||a.history?.start_date!==first.history?.start_date||a.history?.end_date_exclusive!==first.history?.end_date_exclusive||b.history?.start_date!==prior.history?.start_date||b.history?.end_date_exclusive!==prior.history?.end_date_exclusive)){setNaturalMessage(tr('Invalid warehouse and period comparison scope.','Nevaljan opseg usporedbe skladišta i razdoblja.'));return;}
        const draft:NaturalComparisonDraft={matrix:true,product,location:names[0],referenceLocation:names[1],extraLocations:names.slice(2),start:first.history!.start_date!,end:first.history!.end_date_exclusive!,previousStart:prior.history!.start_date!,previousEnd:prior.history!.end_date_exclusive!,question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current};
        naturalComparisonRef.current=draft;setNaturalComparisonDraft(draft);return;
      }
      const multiExplicit=rewritten.match(/^(?:Recorded consumption for|Evidentirana potrošnja za)\s+(.+?)\s+(?:in warehouses|u skladi[šs]tima)\s+(.+?)\s+((?:from|od) \d{4}-\d{2}-\d{2} (?:to|through|do) \d{4}-\d{2}-\d{2})$/iu);
      const multiReplace=!hasExplicitRange?rewritten.match(/^(?:Recorded consumption in warehouses|Evidentirana potrošnja u skladi[šs]tima)\s+(.+)$/iu):null;
      const multiRange=rewritten.match(/^(?:Recorded consumption|Evidentirana potrošnja)\s+(?:shared period|zajedni[čc]ko razdoblje)\s+((?:from|od) \d{4}-\d{2}-\d{2} (?:to|through|do) \d{4}-\d{2}-\d{2})$/iu);
      const anchorLocations=warehouseAnchor?.location&&warehouseAnchor.referenceLocation?[warehouseAnchor.location,warehouseAnchor.referenceLocation,...(warehouseAnchor.extraLocations??[])]:null;
      const multiRefine=!!(!warehouseAnchor?.matrix&&warehouseAnchor?.comparisonPeriods&&anchorLocations&&(multiReplace||multiRange||refineProduct));
      let extraLocations:string[]=[];
      let multiPlans:ReturnType<typeof naturalOperationalPlan>[]|null=null;
      if(multiExplicit||multiRefine){
        const locations=multiExplicit?multiExplicit[2].split(';').map(v=>v.trim()):multiReplace?multiReplace[1].split(';').map(v=>v.trim()):anchorLocations!;
        const product=multiExplicit?multiExplicit[1].trim():refineProduct?refineProduct[1].trim():warehouseAnchor!.product;
        const range=multiExplicit?multiExplicit[3]:multiRange?multiRange[1]:rangeText(warehouseAnchor!.comparisonPeriods!.start,warehouseAnchor!.comparisonPeriods!.end);
        if(locations.length<2||locations.length>4||locations.some(v=>!v)||new Set(locations.map(v=>v.normalize('NFC').toLocaleLowerCase())).size!==locations.length){setNaturalMessage(tr('Specify two to four distinct exact warehouses separated by semicolons.','Navedi dva do četiri različita točna skladišta odvojena točkom sa zarezom.'));return;}
        multiPlans=locations.map(location=>canonical(product,location,range));
      }else if(multiReplace||multiRange||/\b(?:in warehouses|u skladi[šs]tima)\b/iu.test(rewritten)){setNaturalMessage(tr('Specify an exact product, two to four warehouses separated by semicolons, and a shared ISO range, or refine a completed comparison.','Navedi točan proizvod, dva do četiri skladišta odvojena točkom sa zarezom i zajednički ISO raspon ili izmijeni dovršenu usporedbu.'));return;}
      const warehousePair=rewritten.match(/^(?:Recorded consumption for|Evidentirana potrošnja za)\s+(.+?)\s+(?:in warehouse|u skladi[šs]tu)\s+(.+?)\s+(?:versus warehouse|vs\.? warehouse|u odnosu na skladi[šs]te)\s+(.+?)\s+((?:from|od) \d{4}-\d{2}-\d{2} (?:to|through|do) \d{4}-\d{2}-\d{2})$/iu);
      if(!warehousePair&&/\b(?:versus warehouse|vs\.? warehouse|u odnosu na skladi[šs]te)\b/iu.test(rewritten)){setNaturalMessage(tr('Specify two distinct exact warehouses, one product and one valid shared ISO range.','Navedi dva različita točna skladišta, jedan proizvod i zajednički valjani ISO raspon.'));return;}
      const pairRepeat=short&&warehouseAnchor?.comparisonPeriods&&warehouseAnchor.location&&warehouseAnchor.referenceLocation?warehouseAnchor:null;
      let history:ReturnType<typeof naturalOperationalPlan>=null;
      let reference:ReturnType<typeof naturalOperationalPlan>=null;
      if(multiPlans){[history,reference]=multiPlans;}
      else if(warehousePair){history=canonical(warehousePair[1].trim(),warehousePair[2].trim(),warehousePair[4]);reference=canonical(warehousePair[1].trim(),warehousePair[3].trim(),warehousePair[4]);}
      else if(pairRepeat?.location&&pairRepeat.referenceLocation&&pairRepeat.comparisonPeriods){const p=pairRepeat.comparisonPeriods;history=canonical(pairRepeat.product,pairRepeat.location,rangeText(p.start,p.end));reference=canonical(pairRepeat.product,pairRepeat.referenceLocation,rangeText(p.previousStart,p.previousEnd));}
      else if(explicit){
        const head=explicit[1].trim();
        if(/^(?:Recorded consumption|Evidentirana potrošnja)$/iu.test(head)){
          if(prior?.location){history=canonical(prior.product,prior.location,explicit[2]);reference=canonical(prior.product,prior.location,explicit[3]);}
        }else{history=naturalOperationalPlan(`${head} ${explicit[2]}`,permittedReadOperations,null);reference=naturalOperationalPlan(`${head} ${explicit[3]}`,permittedReadOperations,null);}
      }else if(prior?.location&&prior.comparisonPeriods&&(short||refineProduct||refineLocation||refinePeriod)){
        const p=prior.comparisonPeriods,product=refineProduct?.[1].trim()??prior.product,location=refineLocation?.[1].trim()??prior.location;
        const selectedChange=refinePeriod&&/^(?:selected|odabrano)$/iu.test(refinePeriod[1]);
        history=canonical(product,location,selectedChange?refinePeriod[2]:rangeText(p.start,p.end));reference=canonical(product,location,refinePeriod&&!selectedChange?refinePeriod[2]:rangeText(p.previousStart,p.previousEnd));
      }else if(short&&safeAnchor?.history&&!safeAnchor.history.pending&&!safeAnchor.history.scopeUnresolved&&['read_stock_movements','stock_activity','movement_and_transfers'].includes(safeAnchor.history.operation)&&!safeAnchor.commercial&&!safeAnchor.shipment&&!safeAnchor.procurement){
        history={kind:'report',operation:'read_stock_movements',product:safeAnchor.product,location:safeAnchor.location,history:safeAnchor.history.filter};
      }else if(!short&&!refineProduct&&!refineLocation&&!refinePeriod){history=naturalOperationalPlan(rewritten,permittedReadOperations,null);}
      const fixed=(v:ReturnType<typeof naturalOperationalPlan>):v is Extract<NonNullable<ReturnType<typeof naturalOperationalPlan>>,{kind:'report'}>&{product:string;location:string;history:HistoryFilter&{start_date:string;end_date_exclusive:string}}=>v?.kind==='report'&&v.operation==='read_stock_movements'&&!!v.product&&!!v.location&&v.history?.period==='fixed'&&!!v.history.start_date&&!!v.history.end_date_exclusive&&validMovementRange(v.history.start_date,v.history.end_date_exclusive);
      if(multiPlans){
        const first=history;
        if(!fixed(first)||!multiPlans.every(v=>fixed(v)&&v.product===first.product&&v.history.start_date===first.history.start_date&&v.history.end_date_exclusive===first.history.end_date_exclusive)){setNaturalMessage(tr('Invalid shared comparison scope.','Nevaljan zajednički opseg usporedbe.'));return;}
        const names=multiPlans.map(v=>fixed(v)?v.location:'');
        if(new Set(names.map(v=>v.normalize('NFC').toLocaleLowerCase())).size!==names.length){setNaturalMessage(tr('Warehouse names must be distinct.','Nazivi skladišta moraju biti različiti.'));return;}
        extraLocations=names.slice(2);
      }else if(pairRepeat){extraLocations=pairRepeat.extraLocations??[];}
      const crossWarehouse=!!(warehousePair||pairRepeat||multiPlans);
      if(crossWarehouse&&(!fixed(history)||!fixed(reference)||reference.product!==history.product||reference.location.normalize("NFC").toLocaleLowerCase()===history.location.normalize("NFC").toLocaleLowerCase()||reference.history.start_date!==history.history.start_date||reference.history.end_date_exclusive!==history.history.end_date_exclusive)){setNaturalMessage(tr("Specify two distinct exact warehouses, one product and one valid shared ISO range.","Navedi dva različita točna skladišta, jedan proizvod i zajednički valjani ISO raspon."));return;}
      if(!fixed(history)||((explicit||prior&&(short||refineProduct||refineLocation||refinePeriod))&&(!fixed(reference)||reference.product!==history.product||reference.location!==history.location))){setNaturalMessage(tr('Specify one exact product, warehouse and ISO date range, optionally with a second range (with from ... to ...). Refine only a completed comparison. No read was run.','Navedi točan proizvod, skladište i ISO datumski raspon, po želji s drugim rasponom (s od ... do ...). Izmijeni samo dovršenu usporedbu. Čitanje nije izvršeno.'));return;}
      const start=history.history.start_date,end=history.history.end_date_exclusive,previousStart=fixed(reference)?reference.history.start_date:previousConsumptionStart(start,end),previousEnd=fixed(reference)?reference.history.end_date_exclusive:start;
      if(!previousStart||!validMovementRange(previousStart,previousEnd)){setNaturalMessage(tr('Both periods must fit the supported date bounds.','Oba razdoblja moraju biti unutar podržanih datumskih granica.'));return;}
      const draft={product:history.product,location:history.location,...(crossWarehouse&&fixed(reference)?{referenceLocation:reference.location,extraLocations}:{}),start,end,previousStart,previousEnd,question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current};
      naturalComparisonRef.current=draft;setNaturalComparisonDraft(draft);return;
    }
    const continuation=dependentShortageFollowUp(submitted,safeDependent);
    dependentIntent.current=continuation||dependentShortageQuestion(submitted)||conditionalShortageSuffix(submitted)?submitted:null;
    if(continuation?.kind==='clarify'){setNaturalMessage(tr('No safe previous shortage report or valid filter change. Ask the full shortage question again, or use explicit product, warehouse, supplier or expected-date changes.','Nema sigurnog prethodnog pregleda manjka ili valjane izmjene filtra. Ponovi cijelo pitanje o manjku ili izričito navedi promjenu proizvoda, skladišta, dobavljača ili očekivanog razdoblja.'));return;}
    const dependentPlan=continuation?.scope??dependentShortageQuestion(submitted);
    if(!dependentPlan&&conditionalShortageSuffix(submitted)){setNaturalMessage(tr('Use a complete shortage question with valid supplier and expected-date filters. No read was run.','Navedi cijelo pitanje o manjku s valjanim filtrom dobavljača i očekivanih datuma. Čitanje nije izvršeno.'));return;}
    if(dependentPlan){
      if(!hasPermission(TENANT_PERMISSIONS.STOCK_READ)||!shipmentAllowed||!purchaseAllowed){setNaturalMessage(tr('This question requires stock, shipment and purchase order read permissions.','Za ovo pitanje potrebne su dozvole čitanja zaliha, isporuka i narudžbenica.'));return;}
      setDependentReview({question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current,...dependentPlan});return;
    }
    const directSequence=explicitSequenceReads(submitted,permittedReadOperations);
    if(directSequence!==undefined){
      if(!directSequence){setNaturalMessage(tr('Specify two or three complete independent read questions, including the exact warehouse when required. No partial plan was run.','Navedi dva ili tri potpuna zasebna pitanja za čitanje, uključujući točno skladište kad je potrebno. Nepotpuni plan nije izvršen.'));setNaturalClarification(true);return;}
      // Do not silently broaden a local warehouse question to an organization
      // order/catalog report. Show one explicit scope review, without AI.
      if(directSequence.some(r=>!!r.location)&&directSequence.some(r=>r.kind==='report'&&['read_purchase_order_lines','catalog_and_orders','read_product_procurement_context'].includes(r.step.operation))){
        setNaturalProposal({proposal:{scope:'natural_question_proposal',operation:'read_sequence',question:submitted,steps:directSequence.map(r=>r.step)},question:submitted,context,thread:requestedThread,identity,generation:sequenceGeneration.current,local:true});return;
      }
      executeReadSequence(directSequence);return;
    }
    if(procurementPlan){
      if(procurementPlan.kind==='blocked'){setNaturalMessage(tr('This procurement read requires stock, shipment and purchase order read permissions.','Za ovaj pregled nabave potrebne su dozvole čitanja zaliha, isporuka i narudžbenica.'));return;}
      if(procurementPlan.kind!=='read'){if(safeAnchor&&/(?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)/iu.test(submitted))localAnchor.current=safeAnchor;setNaturalMessage(tr('Specify one product, warehouse if needed, and an exact period (including an ISO date range). For a previous report, say Procurement overview for the same period. Add a warehouse or all locations if unclear; to remove a supplier/status restriction, explicitly request all open orders from all suppliers.','Navedi jedan proizvod, skladište ako je potrebno i točno razdoblje (može i ISO datumski raspon). Za prethodni izvještaj napiši Pregled nabave u istom razdoblju. Navedi skladište ili sve lokacije ako nije jasno; za uklanjanje filtra dobavljača/statusa izričito zatraži sve otvorene narudžbenice svih dobavljača.'));setNaturalClarification(true);return;}
      const q=procurementPlan.query;currentOperation.current='read_replenishment_need';setOperation('read_replenishment_need');
      void perform(async()=>{
        const params=new URLSearchParams({product:q.product,period:q.period,...(q.location?{location:q.location}:{}),...(q.from?{from:q.from}:{}),...(q.through?{through:q.through}:{})});
        const result=await apiRequest<ProcurementAnswer>(`${BASE}/natural-replenishment?${params}`);
        if(!valid()||currentQuestion.current.trim()!==submitted||currentContext.current!==context||currentThread.current!==requestedThread||currentOperation.current!=='read_replenishment_need')return;
        if(!validProcurementAnswer(result)||q.period==='fixed'&&(result.period.from!==q.from||result.period.through!==q.through)||q.period==='through_date'&&result.period.through!==q.through)throw Error('Invalid procurement result');
        setProcurementResult({answer:result,question:submitted,context,thread:requestedThread,identity});
        const pending:ProcurementAnchor['pending']=result.status==='not_found_product'||result.status==='ambiguous_product'?'product':result.status==='ok'?undefined:'location';
        localAnchor.current={product:q.product,...(result.location||q.location?{location:result.location??q.location}:{}),procurement:{from:result.period.from,through:result.period.through,...(pending?{pending}:{})},context,thread:requestedThread,identity};
      });return;
    }
    if(reportPlan?.kind==='blocked'||!reportPlan&&plan.kind==='blocked'){setNaturalMessage(tr('This question is unavailable with your current read permissions. No data was sent.','Ovo pitanje nije dostupno s trenutnim dozvolama čitanja. Podaci nisu poslani.'));return;}
    if(reportPlan?.kind==='clarify'){if(safeAnchor&&/(?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)[?!.]*$/iu.test(submitted))localAnchor.current=safeAnchor;if(reportPlan.pending)pendingOperational.current={...reportPlan.pending,context,thread:requestedThread,identity};setNaturalMessage(reportPlan.pending?.commercial?tr('Purchase orders are organization-wide, not warehouse allocations. Reply across the organization to keep the product and dates and review orders by expected date, with cumulative linked receipts.','Narudžbenice su na razini organizacije, ne skladišta. Odgovori na razini organizacije za isti proizvod i datume: pregled prema očekivanom datumu narudžbenica, s kumulativnim povezanim primitcima.'):tr('Specify the exact product, location and period where needed. For organization-wide orders or suppliers, say across the organization.','Navedi točan proizvod, lokaciju i razdoblje ako je potrebno. Za narudžbenice ili dobavljače cijele organizacije napiši na razini organizacije.'));setNaturalClarification(true);return;}
    if(!reportPlan&&plan.kind==='clarify'){setNaturalMessage(tr('I cannot safely determine the requested scope. Rephrase with one exact product, warehouse or topic. Advanced controls are available if needed.','Ne mogu sigurno odrediti traženi opseg. Preformuliraj pitanje s jednim točnim proizvodom, skladištem ili temom. Dodatne kontrole su dostupne po potrebi.'));setNaturalClarification(true);return;}
    const stillCurrent=()=>valid()&&currentQuestion.current.trim()===submitted&&currentContext.current===context&&currentThread.current===requestedThread;
    if(reportPlan?.kind==='report'){
      void perform(async()=>{
        const params=new URLSearchParams({operation:reportPlan.operation,...(reportPlan.product?{product:reportPlan.product}:{}),...(reportPlan.location?{location:reportPlan.location}:{}),...(reportPlan.commercial?{...reportPlan.commercial}:{}),...(reportPlan.history?{period:reportPlan.history.period,...(reportPlan.history.start_date?{start_date:reportPlan.history.start_date}:{}),...(reportPlan.history.end_date_exclusive?{end_date_exclusive:reportPlan.history.end_date_exclusive}:{}),...(reportPlan.history.direction?{direction:reportPlan.history.direction}:{}),...(reportPlan.history.status?{status:reportPlan.history.status}:{})}:{})});
        const result=await apiRequest<OperationalAnswer>(`${BASE}/natural-operations?${params}`);
        if(!stillCurrent())return;
        if(!validOperationalAnswer(result,reportPlan.operation,reportPlan.history,reportPlan.commercial))throw Error('Invalid operational result');
        setOperationalResult({answer:result,question:submitted,context,thread:requestedThread,identity});
        if(reportPlan.commercial&&result.commercial&&reportPlan.product){
          const c=result.commercial;if(reportPlan.operation==='read_shipment_lines'){localAnchor.current={product:reportPlan.product,...(result.status==='ok'&&result.location?{location:result.location}:reportPlan.location?{location:reportPlan.location}:{}),shipment:{pending:result.status!=='ok',filter:{commercial_status:c.status,commercial_period:c.from_date?'fixed':'all',...(c.from_date?{from_date:c.from_date,through_date:c.through_date}:{}),...(c.supplier?{supplier:c.supplier}:{})}},context,thread:requestedThread,identity};}else localAnchor.current={product:reportPlan.product,commercial:{operation:reportPlan.operation as CommercialAnchor['operation'],pending:result.status!=='ok',filter:{commercial_status:c.status,commercial_period:c.from_date?'fixed':'all',...(c.from_date?{from_date:c.from_date,through_date:c.through_date}:{}),...(c.supplier?{supplier:c.supplier}:{})}},context,thread:requestedThread,identity};
        }else if(reportPlan.history&&result.history&&reportPlan.product){
          const {start_date,end_date_exclusive,direction,status}=result.history;
          const operation=reportPlan.operation as HistoryAnchor['operation'];
          localAnchor.current={product:reportPlan.product,...(result.status==='ok'&&result.location?{location:result.location}:reportPlan.location?{location:reportPlan.location}:{}),history:{operation,filter:{period:'fixed',start_date,end_date_exclusive,...(operation==='read_stock_transfers'?{direction,status}:{})},pending:result.status==='not_found_product'||result.status==='ambiguous_product',scopeUnresolved:result.status!=='ok'},context,thread:requestedThread,identity};
        }else if((result.status==='location_required'||result.status==='too_many_locations')&&reportPlan.product)pendingOperational.current={operation:reportPlan.operation,product:reportPlan.product,reply:'location',context,thread:requestedThread,identity};
        if(!reportPlan.history&&!reportPlan.commercial&&result.status==='ok'&&reportPlan.product)localAnchor.current={product:reportPlan.product,...(reportPlan.location?{location:reportPlan.location}:{}),context,thread:requestedThread,identity};
      });return;
    }
    if(plan.kind==='blocked'||plan.kind==='clarify')return;
    if(plan.kind==='shortages'){
      void perform(async()=>{
        const result=await apiRequest<{scope:string;truncated:boolean;rows:{product_name:string;storage_location_name:string;unit:string;quantity:string;minimum:string;shortage:string}[]}>(`${BASE}/location-shortages`);
        if(!stillCurrent())return;
        if(result.scope!=='location_minimum_shortages'||!Array.isArray(result.rows)||typeof result.truncated!=='boolean')throw Error('Invalid shortages response');
        setShortageAnswer({question:submitted,context,rows:result.rows,truncated:result.truncated});
      });return;
    }
    const next=plan.operation;
    currentOperation.current=next;setOperation(next);
    if((next==='read_stock_position'||next==='read_replenishment_need')&&plan.filters.kind==='none'){
      void perform(async()=>{
        const params=new URLSearchParams({product:plan.lookup.term,...(plan.locationTerm?{location:plan.locationTerm}:{})});
        const need=next==='read_replenishment_need';
        const result=await apiRequest<LocalStockAnswer>(`${BASE}/${need?'natural-replenishment':'natural-stock'}?${params}`);
        if(!stillCurrent()||currentOperation.current!==next)return;
        if(result.scope!==(need?'natural_replenishment':'natural_stock')||!['ok','not_found','ambiguous_product','ambiguous_location','no_position','too_many_locations','too_many_replenishment_locations'].includes(result.status))throw Error('Invalid natural stock response');
        if(result.status==='ok'){
          if(!Array.isArray(result.rows)||result.rows.length<1||result.rows.length>50||!result.totals)throw Error('Invalid natural stock response');
          if(need&&(!result.need&&!result.multi_need||!!result.need&&!!result.multi_need))throw Error('Invalid replenishment response');
          if(result.multi_need){
            const multi=result.multi_need;
            const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
            if(!need||result.rows.length<2||result.rows.length>5||result.location!==null||!Array.isArray(multi.locations)||multi.locations.length!==result.rows.length||!(multi.organization_known_approved_commitment===null?multi.organization_incomparable_order_rows>0:validRecordedDecimal(multi.organization_known_approved_commitment))||!count(multi.organization_incomparable_order_rows)||typeof multi.as_of!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(multi.as_of)||multi.locations.some((n,i)=>!n||n.storage_location_name!==result.rows[i].storage_location_name||!validRecordedDecimal(n.planning_free_quantity)||!validRecordedDecimal(n.minimum_gap_now)||!(n.known_location_open_inbound===null?n.incomparable_inbound_rows>0:validRecordedDecimal(n.known_location_open_inbound))||n.minimum_gap_if_inbound_arrives!==null&&!validRecordedDecimal(n.minimum_gap_if_inbound_arrives)||!count(n.incomparable_inbound_rows)))throw Error('Invalid multi-location response');
          }
        }
        setNaturalStockAnswer({answer:result,question:submitted,context,thread:requestedThread});
        if(result.status==='ok'){localAnchor.current={product:plan.lookup.term,...(plan.locationTerm?{location:plan.locationTerm}:{}),context,thread:requestedThread,identity};if(follow)setNaturalMessage(tr('Fresh read for the previous product and requested location scope.','Novo čitanje za prethodni proizvod i traženi opseg lokacija.'));}
      });return;
    }
    void perform(async()=>{
      let candidates:Position[]=[],truncated=false;
      const lookup=plan.lookup,url=`${BASE}/${lookup.route}${encodeURIComponent(lookup.term)}`;
      if(lookup.kind==='position'){
        const result=await apiRequest<{positions:Position[];truncated:boolean}>(url);
        truncated=result.truncated;candidates=naturalExactCandidates(result.positions,lookup.term,'position',truncated,plan.locationTerm);
      }else{
        const result=await apiRequest<{entities:Position[];truncated:boolean}>(url);
        truncated=result.truncated;
        candidates=naturalExactCandidates(result.entities,lookup.term,lookup.kind==='warehouse'?'warehouse':'product',truncated).map(p=>lookup.kind==='warehouse'?{product_id:null,product_name:'',storage_location_id:p.storage_location_id,storage_location_name:p.storage_location_name}:{product_id:p.product_id,product_name:p.product_name,sku:p.sku,storage_location_id:null,storage_location_name:''});
      }
      if(!stillCurrent()||currentOperation.current!==next)return;
      candidates=truncated?[]:candidates.filter(p=>stockAgentExactReadTarget(next,p));
      setQuestionSource(submitted);setPositions(candidates);setSelection(candidates.length===1?candidates[0]:null);
      // Explicit date and status filters are carried through unchanged. No
      // reference date is invented; the existing submit guard still applies.
      if(plan.filters.kind==='suggested'){
        const f=plan.filters.filters;setFilterSource({question:submitted,operation:next});
        if(next==='read_stock_transfers'){setTransferDirection(f.direction??'all');setTransferStatus(f.status??'all');}
        if(next==='read_stock_movements'||next==='read_stock_transfers'){setRangeStart(f.start??'');setRangeEnd(f.endExclusive??'');}
        if(next==='read_shipment_lines'||next==='read_purchase_order_lines'){setShipmentMode('filtered');setShipmentStatus(f.status??(next==='read_purchase_order_lines'?'open':'all'));setShipmentAsOf(f.asOf??'');setShipmentFrom(f.from??'');setShipmentThrough(f.through??'');}
      }
      setNaturalClarification(candidates.length!==1||next==='read_purchase_order_lines'&&!(plan.filters.kind==='suggested'&&plan.filters.filters.asOf)||next==='read_shipment_lines'&&plan.filters.kind==='suggested'&&!plan.filters.filters.asOf);
      setNaturalMessage(truncated?tr('Too many matching records. Specify a product or location.','Previše odgovarajućih zapisa. Navedi proizvod ili lokaciju.'):candidates.length===0?tr('No exact match. Give the exact product or warehouse name.','Nema točnog rezultata. Navedi točan naziv proizvoda ili skladišta.'):candidates.length>1?tr('I found several possible records. Which one do you mean?','Pronašao sam više mogućih zapisa. Na koji misliš?'):tr('I found the matching record. Review the scope and allow sending if you want an external AI answer.','Pronašao sam odgovarajući zapis. Provjeri opseg i dopusti slanje ako želiš odgovor vanjskog AI modela.'));
    });
  }
  function resolveQuestion() {
    const submitted = question.trim();
    if (!submitted || purchase || busyRef.current || uncertain || blockedQuestion || !singleTopicChosen || latestTopicKey.current!==currentTopicKey || currentQuestion.current.trim()!==submitted || !valid()) return;
    const requestedOperation=operation;
    setSelection(null);setPositions([]);setReuse(false);setConfirmed(false);
    void perform(async () => {
      const result = await apiRequest<{ positions: Position[]; truncated: boolean }>(`${BASE}/resolve-question`, {
        method: 'POST', idempotencyKey: privateAgentMutationKey(), headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: submitted, expected_session_id: getCurrentTenantSessionId() }), skipMutationFeedback: true
      });
      if (!valid()||currentQuestion.current.trim()!==submitted||currentOperation.current!==requestedOperation) return;
      setPositions(result.truncated?[]:result.positions); setPositionContext(null); setQuestionSource(submitted);
      setReuse(false); setConfirmed(false); setSelection(uniquePagePosition(result));
      if (result.truncated) setNotice(tr('Too many candidates. Search for the exact product.', 'Previše kandidata. Potraži točan proizvod.'));
      else if (!result.positions.length) setNotice(tr('No exact product name found. Search for a product or location.', 'Nije pronađen točan naziv proizvoda. Potraži proizvod ili lokaciju.'));
      else if (result.positions.length > 1) setNotice(tr('Several positions match. Select the intended product and location.', 'Pronađeno je više pozicija. Odaberi željeni proizvod i lokaciju.'));
      else setNotice(tr('Confirm the proposed position before asking.', 'Potvrdi predloženu poziciju prije slanja pitanja.'));
    });
  }
  function applyReadSuggestion(next: Operation) {
    // Explicit local choice; never submit a question, reuse stale scope, or
    // infer a record ID or date from natural language.
    if (!valid() || busyRef.current || cancelBusyRef.current || uncertain || blockedQuestion || latestTopicKey.current!==currentTopicKey || currentQuestion.current.trim()!==question.trim() || !readSuggestion.options.some(item => item.id === next)) return;
    setTopicChoice(topicKey(next));setScopeReview(null);
    if(next===operation&&shipmentTarget&&!wrongTarget&&!pageSelectionStale&&!questionSelectionStale){setConfirmed(false);setNotice(tr('Current exact selection retained. Review the remaining fields.','Točan odabir je zadržan. Provjeri preostala polja.'));return;}
    setScopeReview(null);setFilterSource(null); setOperation(next); currentOperation.current=next; setSelection(null); setPositions([]); setReuse(false);
    setPositionContext(null); setQuestionSource(null); setConfirmed(false);
    setCatalogSuppliers([]); setCatalogSupplier(''); setSupplierOptions(null); setShipmentSupplier('');
    setShipmentMode('latest'); setShipmentStatus(next==='read_purchase_order_lines'?'open':'all');
    setShipmentAsOf(''); setShipmentFrom(''); setShipmentThrough(''); setRangeStart(''); setRangeEnd('');
    setTransferDirection('all'); setTransferStatus('all');
    setWarehouseSearch(''); setWarehousePage('1'); setWarehousePlanning(false); setWarehousePriority('');
    const target = stockAgentNewTargetPeriod(question,next)?.lookup??guidedStockAgentLookup(question, next);
    setQuery(target?.term ?? ''); setError('');
    if (target) setQuestionSource(question.trim());
    if ((target?.supplierFilter||explicitCommercialSupplier(question,next)) && next==='read_shipment_lines') setShipmentMode('filtered');
    setNotice(target ? tr('Search the suggested target above, select the exact record, then review filters and confirm.', 'Pretraži predloženi zapis iznad, odaberi točan rezultat, zatim provjeri filtre i potvrdi.') : tr('Enter one exact name in the search above, select the record, then review filters and confirm.', 'Unesi jedan točan naziv u pretragu iznad, odaberi zapis, zatim provjeri filtre i potvrdi.'));
  }
  function searchGuidedTarget() {
    dependentAnchor.current=null;
    if (!guidedReady || !guidedLookup || blockedQuestion || !singleTopicChosen || !valid() || busyRef.current || uncertain || currentQuestion.current.trim()!==question.trim() || currentOperation.current!==operation || latestScopeKey.current!==scopeKey) return;
    const target = guidedLookup;
    const term = query.trim();
    if (currentQuery.current.trim()!==term) return;
    const submitted = question.trim();
    // Explicit, local lookup only. Clear old results even if the request fails.
    setSelection(null); setPositions([]); setReuse(false); setConfirmed(false);
    setPositionContext(null); setCatalogSuppliers([]); setCatalogSupplier('');
    setShipmentSupplier(''); setSupplierOptions(null);
    void perform(async () => {
      const url = `${BASE}/${target.route}${encodeURIComponent(term)}`;
      if (target.kind==='position') {
        const result = await apiRequest<{positions:Position[];truncated:boolean}>(url);
        if (!valid() || currentQuestion.current.trim()!==submitted) return;
        setPositions(result.truncated?[]:result.positions);
        setNotice(result.truncated?tr('Too many matches. Narrow the name and search again.','Previše rezultata. Suzi naziv i ponovno pretraži.'):result.positions.length?tr('Choose the exact record and review filters.','Odaberi točan zapis i provjeri filtre.'):tr('No matching records. Try another name.','Nema odgovarajućih zapisa. Pokušaj s drugim nazivom.'));
      } else {
        const result = await apiRequest<{entities:(Partial<Position>&Partial<SupplierOption>)[];truncated:boolean}>(url);
        if (!valid() || currentQuestion.current.trim()!==submitted) return;
        if (!result.truncated) {
          if (target.kind==='supplier') {
            setCatalogSuppliers(result.entities.filter(x=>x.supplier_id&&x.supplier_name) as SupplierOption[]);
            setQuery(''); // choose exact supplier, then search its products
          } else if (target.kind==='warehouse') setPositions(result.entities.filter(x=>x.storage_location_id&&x.storage_location_name).map(x=>({product_id:null,product_name:'',storage_location_id:x.storage_location_id!,storage_location_name:x.storage_location_name!})));
          else setPositions(result.entities.filter(x=>x.product_id&&x.product_name).map(x=>({product_id:x.product_id!,product_name:x.product_name!,sku:x.sku,storage_location_id:null,storage_location_name:''})));
        }
        setNotice(result.truncated?tr('Too many matches. Narrow the name and search again.','Previše rezultata. Suzi naziv i ponovno pretraži.'):result.entities.length?target.kind==='supplier'?tr('Choose the exact supplier, then find and confirm a catalog product. The result still shows all suppliers for that product.','Odaberi točnog dobavljača, zatim pronađi i potvrdi proizvod kataloga. Rezultat i dalje prikazuje sve dobavljače tog proizvoda.'):tr('Choose the exact record and review filters.','Odaberi točan zapis i provjeri filtre.'):tr('No matching records. Try another name.','Nema odgovarajućih zapisa. Pokušaj s drugim nazivom.'));
      }
      if (valid() && currentQuestion.current.trim()===submitted) setQuestionSource(submitted);
    });
  }
  function changeQuery(value: string) {
    dependentAnchor.current=null;
    currentQuery.current=value;
    setQuery(value);
    if(reuse){setReuse(false);setReuseReview(null);clearFollowUpFilters();}
    if (questionSource!==null) { setPositions([]); setSelection(null); setReuse(false); setConfirmed(false); }
  }
  function changeQuestion(value: string) {
    if(value.trim()!==question.trim())setSourceAnswer(null);
    currentQuestion.current=value;approvedProposal.current=null;if(dependentIntent.current!==value.trim())dependentIntent.current=null;
    setNaturalMessage('');setShortageAnswer(null);clearNaturalExtras();setNaturalClarification(false);
    setQuestion(value); setConfirmed(false);setScopeReview(null);if(question.trim()!==value.trim()){setTopicChoice(null);if(supplierSearch){setSupplierSearch('');latestSupplierSearch.current='';setSupplierOptions(null);setShipmentSupplier('');}}
    if(question.trim()!==value.trim()&&(explicitCommercialSupplier(question,operation)||explicitCommercialSupplier(value,operation))){setShipmentSupplier('');setSupplierOptions(null);setFilterSource(null);}
    if(reuse&&question.trim()!==value.trim()){setReuse(false);setReuseReview(null);clearFollowUpFilters();}
    if(filterSource&&filterSource.question!==value.trim())resetSuggestedFilters();
    if (questionPositionIsStale(questionSource, value)) {
      setSelection(null); setPositions([]); setQuestionSource(null); setNotice('');
      setQuery(''); setCatalogSuppliers([]); setCatalogSupplier(''); setSupplierOptions(null); setShipmentSupplier(''); setReuse(false);
      setShipmentMode('latest'); setShipmentStatus(purchase?'open':'all'); setShipmentAsOf(''); setShipmentFrom(''); setShipmentThrough(''); setRangeStart(''); setRangeEnd(''); setTransferDirection('all');setTransferStatus('all');
    }
  }
  function send(event: FormEvent) {
    event.preventDefault();localAnchor.current=null;pendingOperational.current=null;dependentAnchor.current=null;
    if (dependentOnly || dependentIntent.current===currentQuestion.current.trim() || shortageAnswer || procurementAnswer || naturalStockAnswer || operationalAnswer || sequenceAnswers || dependentReview || issues.length || latestSupplierSearch.current!==supplierSearch || latestScopeKey.current!==scopeKey || !valid() || busyRef.current || cancelBusyRef.current || (thread?.version??0)>=20 || filterReviewRequired || filterStale || currentQuestion.current.trim()!==question.trim() || currentOperation.current!==operation || (catalog&&!catalogAllowed) || transferInvalid || warehouseFilterInvalid || wrongTarget || ((purchase||replenishment)&&!purchaseAllowed) || rangeInvalid || shipmentFilterInvalid || (operation === 'read_stock_movements' && !movementAllowed) || ((operation === 'read_shipment_lines'||warehouse) && !shipmentAllowed) || pageSelectionStale || questionSelectionStale || !consentCurrent || !question.trim() || (!selection && !reuseActive) || uncertain) return;
    const body = {
      ...(thread ? { conversation_id: thread.id, expected_version: thread.version } : {}),
      ...(reuseActive ? { reuse_last_position: true } : { selection: selectedIds(selection!) }),
      ...(operation !== 'read_stock_position' ? { operation } : {}),
      ...draftFilters,
      prompt: question.trim(), expected_session_id: getCurrentTenantSessionId(), external_processing_confirmed: true, history_confirmed: true
    };
    setConfirmed(false);
    void perform(async () => {
      const requestId = freshAgentRequestKey();
      let scope: string;
      try { scope = await currentRecoveryScope(); rememberPending(scope, requestId); }
      catch {
        if (!valid()) return;
        await reconcile(false);
        if (valid() && !pendingRequest.current) setError(tr('Question not sent: secure recovery storage is unavailable.', 'Pitanje nije poslano: sigurna pohrana za oporavak nije dostupna.'));
        return;
      }
      pendingRequest.current = requestId;
      setPendingCount(1);
      let result: Thread;
      try {
        result = await apiRequest<Thread>(`${BASE}/conversations`, {
          method: 'POST', idempotencyKey: requestId, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
          skipMutationFeedback: true
        });
      } catch (reason) {
        // A transport response alone does not establish whether a save began.
        // Keep the pointer until the authenticated status/history check settles it.
        if (valid()) setUncertain(true);
        throw reason;
      }
      if (!valid()) return;
      try {
        markRecoverySaved(scope, requestId);
        syncPendingPointers(scope);
      } catch { recoveryStorageFailed(); }
      setSourceFocus(null);setSourceAnswer(null);
      setNotice(''); setError(''); setNaturalMessage('');setNaturalClarification(false);setShortageAnswer(null);clearNaturalExtras(); setRecoveredTurnIndex(null); setThread(result); setOperation('read_stock_position'); setRangeStart(''); setRangeEnd(''); setQuestion(''); setQuestionSource(null); setSelection(null); setReuse(false); setPositions([]); setPositionContext(null); setQuery('');
      await refreshList();
    }, true);
  }
  function downloadPrivateJson(file: unknown, name: string) {
    if (!valid()) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    try { anchor.href = url; anchor.download = name; anchor.style.display = 'none'; anchor.tabIndex = -1; anchor.setAttribute('aria-hidden', 'true'); document.body.appendChild(anchor); anchor.click(); }
    finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 0); }
  }
  function exportConversation() {
    if (!thread) return;
    const id = thread.id;
    void perform(async () => {
      // Always re-fetch; never export cached evidence after permissions change.
      const result = await apiRequest<Thread>(`${BASE}/conversations/${id}`);
      if (!valid()) return;
      if (result.id !== id || !Array.isArray(result.turns) || result.turns.length !== result.version || result.version < 1 || result.version > 20) throw new Error('Invalid conversation');
      const file = {scope:'own_visible_conversation_only', id:result.id, version:result.version, created_at:result.created_at, updated_at:result.updated_at, turns:result.turns.map(turn=>turn.unavailable ? {created_at:turn.created_at,unavailable:true,historical:true} : {created_at:turn.created_at,question:turn.question,selection:turn.selection,evidence:turn.evidence,operation:turn.operation,historical:true})};
      downloadPrivateJson(file,'agent-conversation.json');
    });
  }
  function exportOwnAgentData() {
    void perform(async () => {
      const result = await apiRequest<{scope:string; conversations:Thread[]; request_controls:{scope:string; retention_days:number; cleanup_enabled:boolean; requests:{status:string; started_at:string}[]}}>(`${BASE}/own-data-export`);
      if (!valid()) return;
      const controls=result.request_controls;
      if(result.scope!=='own_accessible_agent_data_only'||!Array.isArray(result.conversations)||result.conversations.length>20||controls?.scope!=='own_request_control_metadata_only'||!Array.isArray(controls.requests)||controls.requests.length>4096)throw new Error('Invalid agent data');
      const ids=new Set<string>();
      const conversations=result.conversations.map(row=>{
        if(typeof row.id!=='string'||ids.has(row.id)||!Number.isInteger(row.version)||row.version<1||row.version>20||!Array.isArray(row.turns)||row.turns.length!==row.version)throw new Error('Invalid conversation');
        ids.add(row.id);
        return {id:row.id,version:row.version,created_at:row.created_at,updated_at:row.updated_at,turns:row.turns.map(turn=>turn.unavailable?{created_at:turn.created_at,unavailable:true,historical:true}:{created_at:turn.created_at,question:turn.question,selection:turn.selection,evidence:turn.evidence,operation:turn.operation,historical:true})};
      });
      downloadPrivateJson({scope:result.scope,conversations,request_controls:{scope:controls.scope,retention_days:controls.retention_days,cleanup_enabled:controls.cleanup_enabled,requests:controls.requests.map(row=>({status:row.status,started_at:row.started_at}))}},'agent-own-accessible-data.json');
    });
  }
  function exportControls() {
    void perform(async () => {
      const result = await apiRequest<{ scope: string; retention_days: number; cleanup_enabled: boolean; requests: { status: string; started_at: string }[] }>(`${BASE}/request-controls-export`);
      if (!valid()) return;
      if (result.scope !== 'own_request_control_metadata_only' || !Array.isArray(result.requests) || result.requests.length > 4096) throw new Error('Invalid request metadata');
      // Explicit allowlist; do not persist response in component state or storage.
      const file = { scope: result.scope, retention_days: result.retention_days, cleanup_enabled: result.cleanup_enabled, requests: result.requests.map(row => ({ status: row.status, started_at: row.started_at })) };
      downloadPrivateJson(file,'agent-request-metadata.json');
    });
  }
  function remove() {
    const review = deleteReview;
    if (!review || !deletePending || uncertain || !valid() || busyRef.current || cancelBusyRef.current || latestDeleteReview.current !== review || currentThread.current?.id !== review.id || currentThread.current?.version !== review.version) return;
    void perform(async () => {
      await apiRequest<{ deleted: boolean }>(`${BASE}/conversations/${review.id}?expected_version=${review.version}`, {
        method: 'DELETE', idempotencyKey: privateAgentMutationKey(), skipMutationFeedback: true
      });
      if (!valid()) return;
      try { const scope = await currentRecoveryScope(); forgetSavedRecovery(scope); } catch { /* stale hint is harmless */ }
      if (!valid()) return;
      resetThread(); setUncertain(false);
      await refreshList();
    }, true);
  }
  if (actorKey() !== identity) return null;
  return <div className="sm-agent-root" data-skip-global-action-feedback="true">
    {!opened && <button className="sm-agent-launch" ref={launcher} type="button" onClick={open} aria-expanded={false}>{returnSource.current?tr('Return to conversation','Povratak u razgovor'):tr('Stock assistant', 'Asistent za zalihe')}</button>}
    {opened && <section className="sm-agent-panel" aria-labelledby="sm-agent-title" aria-busy={busy} onKeyDown={event => { if (event.key === 'Escape') close(); }}>
      <header className="sm-agent-header"><h2 id="sm-agent-title" ref={heading} tabIndex={-1}>{tr('Stock assistant', 'Asistent za zalihe')}</h2><button type="button" disabled={busy || cancelBusy} onClick={close} aria-label={tr('Close assistant', 'Zatvori asistenta')}>×</button></header>
      <div className="sm-agent-content">
        <p className="sm-agent-note">{tr('Ask in ordinary language. I will find matching records within your permissions. Business data is read-only.','Postavi pitanje svojim riječima. Pronaći ću odgovarajuće zapise unutar tvojih dozvola. Poslovni podaci su samo za čitanje.')}</p>
        <details className="sm-agent-advanced" open={uncertain||pendingCount>0||recoveryUnavailable||!!(returnSource.current&&error)||undefined}>
          <summary>{tr('Private history and data controls','Privatna povijest i upravljanje podacima')}</summary>
        <label>{tr('Private conversation', 'Privatni razgovor')}
          <select value={thread?.id || ''} disabled={busy || (uncertain && !recoveryUnavailable)} onChange={event => load(event.target.value)}>
            <option value="">{tr('New conversation', 'Novi razgovor')}</option>
            {thread && !list.some(item => item.id === thread.id) && <option value={thread.id}>{formatDate(thread.updated_at)}</option>}
            {list.map(item => <option key={item.id} value={item.id}>{formatDate(item.updated_at)} · {item.version}</option>)}
          </select>
        </label>
        <div className="sm-agent-row">
          <button type="button" disabled={busy || cancelBusy} onClick={reload}>{tr('Reload history', 'Učitaj povijest')}</button>
          <button type="button" disabled={busy || cancelBusy} onClick={exportOwnAgentData}>{tr('Export my accessible agent data', 'Izvezi moje dostupne podatke asistenta')}</button>
          <button type="button" disabled={busy || cancelBusy} onClick={exportControls}>{tr('Export request metadata', 'Izvezi metapodatke zahtjeva')}</button>
          {pendingCount > 0 && <button type="button" disabled={cancelBusy} onClick={() => void cancelRequest()}>{cancelBusy ? tr('Requesting cancellation…', 'Tražim otkazivanje…') : tr('Request cancellation', 'Zatraži otkazivanje')}</button>}
          {uncertain && pendingCount > 0 && <button type="button" disabled={busy || cancelBusy} onClick={discardRecovery}>{tr('Discard recovery link (does not cancel request)', 'Odbaci poveznicu za oporavak (ne otkazuje zahtjev)')}</button>}
          {thread && <button type="button" disabled={busy || cancelBusy} onClick={exportConversation}>{tr('Export visible conversation', 'Izvezi vidljivi razgovor')}</button>}
          {thread && <button type="button" disabled={busy || uncertain} onClick={reviewDeletion}>{tr('Delete conversation', 'Izbriši razgovor')}</button>}
        </div>
        <p className="sm-agent-note">{tr('My agent data includes all currently accessible private conversations and request metadata. Expired or restricted content, backups and external copies are not included. This is not a full account-data export.', 'Moji podaci asistenta uključuju sve trenutno dostupne privatne razgovore i metapodatke zahtjeva. Istekli ili ograničeni sadržaj, sigurnosne kopije i vanjske kopije nisu uključeni. Ovo nije potpuni izvoz podataka računa.')}</p>
        {thread && <p className="sm-agent-note">{tr('Conversation export includes only currently accessible recorded turns. Downloads are private files on your device; this is not a full account-data export.', 'Izvoz razgovora uključuje samo trenutno dostupne evidentirane dijelove. Preuzete datoteke privatne su datoteke na tvom uređaju; ovo nije potpuni izvoz podataka računa.')}</p>}
        </details>
        {recoveryUnavailable && <p className="sm-agent-note" role="status">{tr('Recovery storage could not be updated or read. Sending is blocked; reload history after storage becomes available. A saved or stopped result is not resent.', 'Pohranu za oporavak nije moguće ažurirati ili pročitati. Slanje je blokirano; ponovno učitaj povijest kad pohrana bude dostupna. Spremljeni ili zaustavljeni zahtjev ne šalje se ponovno.')}</p>}
        {uncertain && pendingCount > 1 && <p className="sm-agent-note" role="status">{tr('Several interrupted requests exist. Checking the oldest first. Reload to check the next one after recovery or discard.', 'Postoji više prekinutih zahtjeva. Prvo se provjerava najstariji. Nakon oporavka ili odbacivanja ponovno učitaj za sljedeći.')}</p>}
        {deletePending && <div className="sm-agent-confirm" role="group" aria-label={tr('Confirm history deletion', 'Potvrda brisanja povijesti')}>
          <span>{tr('Permanently remove this conversation? Minimal request-control metadata remains subject to retention rules.', 'Trajno izbrisati ovaj razgovor? Minimalni kontrolni metapodaci zahtjeva ostaju prema pravilima čuvanja.')}</span>
          <div className="sm-agent-row"><button type="button" disabled={busy || uncertain} onClick={remove}>{tr('Confirm deletion', 'Potvrdi brisanje')}</button><button type="button" disabled={busy} onClick={clearDeleteReview}>{tr('Cancel', 'Odustani')}</button></div>
        </div>}
        {/* Keep the scroll region usable when history controls are expanded in the flex parent. */}
        {thread && <div><div className="sm-agent-history" aria-label={tr('Conversation history', 'Povijest razgovora')}>
          {thread.turns.map((turn, index) => <article key={`${index}:${turn.created_at}`} className="sm-agent-turn">
            <small>{formatDate(turn.created_at)} · {tr('Recorded result', 'Evidentirani rezultat')}{index === recoveredTurnIndex && <> · {tr('Recovered answer', 'Oporavljeni odgovor')}</>}</small>
            {(turn.unavailable || (turn.operation==='read_product_procurement_context'&&!catalogAllowed) || (turn.operation==='read_stock_transfers'&&!transferAllowed) || (turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='warehouse_replenishment'&&turn.evidence.filter?.include_planning&&!planningAllowed) || (turn.operation === 'read_stock_movements' && !movementAllowed) || ((turn.operation === 'read_shipment_lines'||turn.operation==='read_warehouse_replenishment') && !shipmentAllowed) || ((turn.operation==='read_purchase_order_lines'||turn.operation==='read_replenishment_need')&&!purchaseAllowed)) ? <p>{tr('This stock record is no longer visible.', 'Ova pozicija zalihe više nije vidljiva.')}</p> : <>
              <p className="sm-agent-question">{turn.question}</p>
              {reviewSource(turn,index)}
              {turn.operation==='read_product_procurement_context'&&turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='product_procurement_context'?<CatalogResult evidence={turn.evidence} hr={hr} detail={recordedDetailTarget(turn)?resultDetailActions(turn,recordedDetailTarget(turn)!):undefined}/>:turn.operation==='read_stock_transfers'&&turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='stock_transfer_lines'?<TransferResult source={sourceFor(turn,index)} evidence={turn.evidence} hr={hr}/>:turn.operation==='read_warehouse_replenishment'&&turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='warehouse_replenishment'?<WarehouseResult evidence={turn.evidence} hr={hr} detail={resultDetailActions(turn)} preparePage={page=>prepareWarehousePage(turn,page)} prepareRefresh={()=>prepareWarehousePage(turn,turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='warehouse_replenishment'?turn.evidence.filter?.page??0:0,'refresh')} prepareFirst={()=>prepareWarehousePage(turn,1,'first')} preparePriority={(page,priority)=>prepareWarehousePage(turn,page,'priority',priority)} preparePlanning={planningAllowed?(page,include)=>prepareWarehousePage(turn,page,'planning',include):undefined}/>:turn.operation==='read_replenishment_need'&&turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='replenishment_need'?<ReplenishmentResult source={sourceFor(turn,index)} evidence={turn.evidence} hr={hr} detail={resultDetailActions(turn)}/>:turn.operation==='read_purchase_order_lines'&&turn.evidence&&'scope' in turn.evidence&&turn.evidence.scope==='purchase_order_lines'?<PurchaseOrderResult source={sourceFor(turn,index)} evidence={turn.evidence} hr={hr} detail={recordedDetailTarget(turn)?resultDetailActions(turn,recordedDetailTarget(turn)!):undefined} productId={turn.selection?.product_id}/>:turn.operation === 'read_shipment_lines' && turn.evidence && 'scope' in turn.evidence && (turn.evidence.scope==='latest_shipment_lines'||turn.evidence.scope==='filtered_shipment_lines') ? <ShipmentResult source={sourceFor(turn,index)} evidence={turn.evidence} hr={hr} detail={recordedDetailTarget(turn)?resultDetailActions(turn,recordedDetailTarget(turn)!):undefined} productId={turn.selection?.product_id}/> : turn.operation === 'read_stock_movements' && turn.evidence && 'scope' in turn.evidence && (turn.evidence.scope==='latest_movements'||turn.evidence.scope==='movement_range') ? <MovementResult evidence={turn.evidence} selection={turn.selection} hr={hr} locale={locale} /> : turn.evidence && 'found' in turn.evidence && turn.evidence.found && turn.evidence.position ? <p>
                <strong>{turn.evidence.position.product_name}</strong> · {turn.evidence.position.storage_location_name}<br />
                {stockEvidenceMetrics(turn.evidence.position).map(metric => <span key={metric.key}>{tr(metric.en, metric.hr)}: <strong>{metric.value} {(turn.evidence as Evidence).position!.unit}</strong><br /></span>)}
                {stockAgentProductLink(turn.evidence.position.product_id) && <Link to={stockAgentProductLink(turn.evidence.position.product_id)!}>{tr('Open product stock', 'Otvori zalihu proizvoda')}</Link>}
              </p> : <p>{tr('No visible stock position. This does not mean zero.', 'Nema vidljive pozicije zalihe. To ne znači nula.')}</p>}
              {recordedDetailControl(turn)}{commercialRefreshControl(turn)}{inventoryRefreshControl(turn)}{simpleRefreshControl(turn)}{stockComparisonControl(turn,index)}{needComparisonControl(turn,index)}
            </>}
          </article>)}
        </div></div>}
        <details className="sm-agent-advanced"><summary>{tr('Manual record search (optional)','Ručna pretraga zapisa (po potrebi)')}</summary>
        {pageContext && <button type="button" disabled={busy||purchase} onClick={usePagePosition}>{tr('Use stock from this page', 'Koristi zalihu s ove stranice')}</button>}
        <form onSubmit={search}>
          <label>{tr('Find product or storage location', 'Pronađi proizvod ili skladišnu lokaciju')}
            <input value={query} maxLength={100} onChange={event => changeQuery(event.target.value)} disabled={busy} />
          </label>
          {guidedReady && <button type="button" disabled={busy||uncertain} onClick={searchGuidedTarget}>{tr('Search suggested target','Pretraži predloženi zapis')}</button>}
          {guidedReady && guidedLookup?.supplierFilter && <small>{tr('Supplier name is a search hint only. Choose a product and then select the exact supplier filter.','Naziv dobavljača služi samo za pretragu. Odaberi proizvod, zatim točan filtar dobavljača.')}</small>}
          <button type="submit" disabled={busy || query.trim().length < 2}>{tr('Search positions', 'Pretraži pozicije')}</button>
          {catalogAllowed&&<><button type="button" disabled={busy||uncertain||query.trim().length<2} onClick={()=>searchEntities('supplier')}>{tr('Find catalog suppliers','Pronađi dobavljače kataloga')}</button>
          {catalogSuppliers.length>0&&<label>{tr('Exact catalog supplier (optional product filter; product result shows all its suppliers)','Točan dobavljač kataloga (opcijski filtar proizvoda; rezultat prikazuje sve dobavljače proizvoda)')}<select value={catalogSupplier} disabled={busy} onChange={event=>{setCatalogSupplier(event.target.value);setPositions([]);setSelection(null);setReuse(false);setConfirmed(false);}}><option value="">{tr('All suppliers','Svi dobavljači')}</option>{catalogSuppliers.map(x=><option key={x.supplier_id} value={x.supplier_id}>{x.supplier_name} · {x.supplier_id}</option>)}</select></label>}
          <button type="button" disabled={busy||uncertain||query.trim().length<2&&!(catalogSupplier&&!query.trim())} onClick={()=>searchEntities('product')}>{tr('Find catalog products without stock','Pronađi proizvode kataloga neovisno o zalihi')}</button></>}
          {shipmentAllowed&&<button type="button" disabled={busy||uncertain||query.trim().length<2} onClick={()=>searchEntities('warehouse')}>{tr('Find warehouse without stock','Pronađi skladište neovisno o zalihi')}</button>}
          {purchaseAllowed&&<button type="button" disabled={busy||uncertain||query.trim().length<2} onClick={searchPurchaseOrders}>{tr('Search purchase order products by product, supplier or order number','Pretraži proizvode narudžbenica po proizvodu, dobavljaču ili broju narudžbenice')}</button>}
          {shipmentAllowed && <button type="button" disabled={busy || uncertain || query.trim().length<2} onClick={searchShipments}>{tr('Search shipment positions by product, location or supplier','Pretraži pozicije pošiljki po proizvodu, lokaciji ili dobavljaču')}</button>}
          {movementAllowed && <button type="button" disabled={busy || uncertain || query.trim().length<2} onClick={searchHistorical}>{tr('Search historical positions','Pretraži povijesne pozicije')}</button>}
        </form>
        </details>
        <form onSubmit={send}>
          <label>{tr('Your question', 'Tvoje pitanje')}<textarea ref={draftInput} value={question} maxLength={2000} rows={3} disabled={busy} onChange={event => changeQuestion(event.target.value)} placeholder={tr('How many are in stock now?', 'Koliko ih sada ima na zalihi?')} /></label>
          <button type="button" className="sm-agent-send" disabled={busy||cancelBusy||uncertain||!question.trim()} onClick={prepareNaturalQuestion}>{tr('Find answer','Pronađi odgovor')}</button>
          {naturalMessage&&<p role="status" className="sm-agent-note">{naturalMessage}</p>}
          {!dependentOnly&&naturalClarification&&!naturalStockAnswer&&(naturalStockAgentPlan(question,permittedReadOperations).kind==='clarify'||naturalOperationalPlan(question,permittedReadOperations,null)?.kind==='clarify'||naturalProcurementPlan(question,permittedReadOperations,null)?.kind==='clarify')&&!naturalProposal&&<div className="sm-agent-note">
            <p>{tr('Optional AI interpretation: only your current question is sent to the configured provider, not inventory records or conversation history. The proposal does not execute anything.','Opcijsko AI tumačenje: vanjskom pružatelju šalje se samo trenutno pitanje, ne zapisi zaliha ni povijest razgovora. Prijedlog ništa ne izvršava.')}</p>
            <button type="button" disabled={busy||cancelBusy||uncertain} onClick={requestNaturalProposal}>{tr('Send question only for AI interpretation','Pošalji samo pitanje na AI tumačenje')}</button>
          </div>}
          {naturalProposal&&<div className="sm-agent-note" role="status"><strong>{naturalProposalResult?.local?tr('Review local read scopes','Provjeri opseg lokalnih čitanja'):naturalProposal.operation==='clarify'?tr('AI asks for clarification','AI traži pojašnjenje'):tr('AI suggests this read','AI predlaže ovo čitanje')}</strong>{naturalProposal.operation==='read_sequence'?<><p>{tr('Review each independent read below. Orders cover the organization; stock without a warehouse covers recorded locations. Results use separate fresh reads, not a common snapshot.','Provjeri svako zasebno čitanje. Narudžbenice obuhvaćaju organizaciju; zalihe bez skladišta obuhvaćaju evidentirane lokacije. Rezultati su zasebna svježa čitanja, ne zajednički snapshot.')}</p><ol>{naturalProposal.steps?.map((step,i)=><li key={i}>{step.question}</li>)}</ol></>:<p>{naturalProposal.question}</p>}{naturalProposal.operation!=='clarify'&&<button type="button" disabled={busy||uncertain} onClick={approveNaturalProposal}>{naturalProposal.operation==='read_sequence'?tr('Run approved reads','Izvrši odobrena čitanja'):tr('Use proposed question','Koristi predloženo pitanje')}</button>}</div>}
          {naturalComparisonDraft&&naturalComparisonRef.current===naturalComparisonDraft&&valid()&&movementAllowed&&reportStockAllowed&&<div className="sm-agent-note" role="status"><strong>{tr('Review consumption comparison scope','Provjeri opseg usporedbe potrošnje')}</strong><p>{naturalComparisonDraft.product} — {naturalComparisonDraft.daily?.locations===null?tr('All active warehouses in this organization (up to four, otherwise narrow the scope)','Sva aktivna skladišta organizacije (do četiri, inače suzi odabir)'):naturalComparisonDraft.location}</p>{naturalComparisonDraft.referenceLocation&&<p>{naturalComparisonDraft.matrix?tr('Second warehouse','Drugo skladište'):tr("Reference warehouse","Referentno skladište")}: {naturalComparisonDraft.referenceLocation}</p>}{naturalComparisonDraft.extraLocations?.map(location=><p key={location}>{tr("Additional warehouse","Dodatno skladište")}: {location}</p>)}<p>{tr('Selected (end exclusive, UTC)','Odabrano (kraj isključiv, UTC)')}: {naturalComparisonDraft.start} — {naturalComparisonDraft.end}</p><p>{tr('Reference (end exclusive, UTC)','Referentno (kraj isključiv, UTC)')}: {naturalComparisonDraft.previousStart} — {naturalComparisonDraft.previousEnd}</p><p>{naturalComparisonDraft.matrix?tr('Daily rates use complete UTC days. Reference must end before the selected period begins.','Dnevne stope koriste završene dane po UTC-u. Referentno razdoblje mora prethoditi odabranom.'):naturalComparisonDraft.referenceLocation?tr('Same date range at separate warehouses; totals are not merged.','Isto razdoblje u odvojenim skladištima; zbrojevi se ne spajaju.'):tr('Date ranges are independent; unequal durations compare totals, not daily rates. Overlapping days belong to both totals.','Datumski rasponi su neovisni; kod različitog trajanja uspoređuju se ukupne količine, a ne dnevne stope. Dani preklapanja ulaze u oba zbroja.')}</p><p>{naturalComparisonDraft.matrix?tr('Two periods per warehouse in one read-only snapshot. Compare daily consumption and the current location minimum. No external AI.','Dva razdoblja po skladištu u jednoj read-only snimci. Usporedi dnevnu potrošnju i aktualni minimum lokacije. Bez vanjskog AI-ja.'):naturalComparisonDraft.referenceLocation?tr('One read-only warehouse snapshot; no external AI or inventory change.','Jedna read-only snimka skladišta; bez vanjskog AI-ja ili promjene zaliha.'):tr('One read-only period snapshot; no external AI or inventory change.','Jedna read-only snimka razdoblja; bez vanjskog AI-ja ili promjene zaliha.')}</p><button type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>executeNaturalComparison(naturalComparisonDraft)}>{tr('Run approved natural comparison','Pokreni odobrenu prirodnu usporedbu')}</button>{naturalComparisonDraft.referenceLocation&&activityAllowed('stock_activity')&&<><p>{tr('Optional full comparison: current stock and minimum, recorded movements and transfers, and shipments scheduled within the selected historical range. Current all-date procurement is separate.','Opcionalna cjelovita usporedba: aktualna zaliha i minimum, evidentirana kretanja i transferi te isporuke planirane unutar odabranog povijesnog raspona. Aktualna nabava za sve datume je zasebna.')}</p><button type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>executeNaturalComparison(naturalComparisonDraft,true)}>{tr('Run approved full warehouse activity comparison','Pokreni odobrenu cjelovitu usporedbu aktivnosti skladišta')}</button></>}{naturalComparisonResult&&(!naturalComparisonResult.activity||activityAllowed('stock_activity'))&&<>{naturalComparisonResult.matrix?<>{renderDailySummary(naturalComparisonResult.matrix,naturalComparisonResult,hr)}{naturalComparisonResult.matrix.map(item=><div key={item.location}><strong>{item.location}</strong>{renderConsumptionComparison({...naturalComparisonResult,selected:item.selected,previous:item.previous,referenceLocation:undefined,selectedLocation:undefined},hr)}{item.activity&&renderOperationalAnswer(item.activity,hr)}</div>)}{naturalComparisonResult.activity&&renderInternalTransferReview(naturalComparisonResult.matrix.map(item=>item.activity!),hr)}</>:<>{renderConsumptionComparison(naturalComparisonResult,hr)}{naturalComparisonResult.extra?.map(item=><div key={item.location}>{renderConsumptionComparison({...naturalComparisonResult,extra:undefined,referenceLocation:item.location,previous:item.consumption},hr)}</div>)}{naturalComparisonResult.activity&&<div><p>{tr('Current stock and period activity per warehouse from one snapshot; transfer legs and shipments are not added across locations.','Aktualne zalihe i aktivnost razdoblja po skladištu iz jedne snimke; transferi i isporuke se ne zbrajaju među lokacijama.')}</p>{[naturalComparisonResult.activity.selected,naturalComparisonResult.activity.reference,...(naturalComparisonResult.extra??[]).flatMap(item=>item.activity?[item.activity]:[])].map(answer=><div key={answer.status==='ok'?answer.location:answer.operation}><strong>{answer.status==='ok'?answer.location:''}</strong>{renderOperationalAnswer(answer,hr)}</div>)}{renderInternalTransferReview([naturalComparisonResult.activity.selected,naturalComparisonResult.activity.reference,...(naturalComparisonResult.extra??[]).flatMap(item=>item.activity?[item.activity]:[])],hr)}</div>}</>}{shipmentAllowed&&purchaseAllowed&&<><p>{naturalComparisonDraft.referenceLocation?tr('Choose one warehouse for a fresh current stock, shortage and procurement review. All suppliers and expected dates require separate approval.','Odaberi jedno skladište za svježi pregled zalihe, manjka i nabave. Svi dobavljači i očekivani datumi zahtijevaju zasebnu potvrdu.'):tr('For a separate current shortage and procurement review, ask Current procurement for the same product and warehouse. All suppliers and expected dates require a new scope review; historical dates do not carry over.','Za zaseban pregled aktualnog manjka i nabave napiši Aktualna nabava za isti proizvod i skladište. Svi dobavljači i očekivani datumi zahtijevaju novu potvrdu opsega; povijesni datumi se ne prenose.')}</p>{(naturalComparisonResult.matrix?.map(m=>m.location)??(naturalComparisonDraft.referenceLocation?[naturalComparisonDraft.location,naturalComparisonDraft.referenceLocation,...(naturalComparisonDraft.extraLocations??[])]:[naturalComparisonDraft.location])).map((warehouse,i)=><button key={warehouse} type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>{if(naturalComparisonRef.current!==naturalComparisonDraft||!valid()||(naturalComparisonResult.activity&&!activityAllowed('stock_activity'))||!hasPermission(TENANT_PERMISSIONS.STOCK_MOVEMENTS_READ)||!hasPermission(TENANT_PERMISSIONS.STOCK_READ)||!shipmentPermission()||!purchaseOrderPermission()||busyRef.current||cancelBusyRef.current||currentQuestion.current.trim()!==naturalComparisonDraft.question||sequenceGeneration.current!==naturalComparisonDraft.generation||currentThread.current!==naturalComparisonDraft.thread||currentContext.current!==naturalComparisonDraft.context)return;const prompt=naturalComparisonResult.matrix||i>1?`${tr('Current procurement for warehouse','Aktualna nabava za skladište')}: ${warehouse}`:naturalComparisonDraft.referenceLocation?(i?tr('Current procurement for reference warehouse','Aktualna nabava za referentno skladište'):tr('Current procurement for selected warehouse','Aktualna nabava za odabrano skladište')):tr('Current procurement for the same product and warehouse','Aktualna nabava za isti proizvod i skladište');const product=localAnchor.current?.product??naturalComparisonDraft.product;changeQuestion(prompt);localAnchor.current=null;dependentIntent.current=prompt;setDependentReview({question:prompt,context:contextKey,thread,identity,generation:sequenceGeneration.current,product,warehouse,conditional_need:'1'});}}>{naturalComparisonResult.matrix||naturalComparisonDraft.referenceLocation?`${tr('Prepare current procurement review','Pripremi aktualni pregled nabave')}: ${warehouse}`:tr('Prepare current procurement review','Pripremi aktualni pregled nabave')}</button>)}</>}</>}</div>}
          {dependentReview&&valid()&&shipmentAllowed&&purchaseAllowed&&<div className="sm-agent-note" role="status"><strong>{tr('Review dependent read scopes','Provjeri opseg ovisnih čitanja')}</strong><p>{tr('Exact warehouse','Točno skladište')}: {dependentReview.warehouse??tr('All','Sva')}</p><p>{tr('Exact product','Točan proizvod')}: {dependentReview.product??tr('All','Svi')}</p><p>{tr('Supplier','Dobavljač')}: {dependentReview.supplier??tr('All','Svi')}</p><p>{tr('Expected dates','Očekivani datumi')}: {dependentReview.from_date?`${dependentReview.from_date} – ${dependentReview.through_date}`:tr('All','Svi')}</p><p>{tr('First find current shortages (up to 64 positions), then check open shipments at each discovered warehouse and open purchase orders across the organization for each discovered product, once per product, in bounded groups. Current shortages are not historical; dates and supplier filter only the downstream documents. No changes or external AI.','Najprije pronađi trenutačne manjkove (do 64 pozicija), zatim u ograničenim skupinama provjeri otvorene isporuke u svakom pronađenom skladištu i otvorene narudžbenice na razini organizacije za svaki pronađeni proizvod, jednom po proizvodu. Manjkovi su trenutačni; datumi i dobavljač filtriraju samo povezane dokumente. Bez izmjena ili vanjskog AI-ja.')}</p>{dependentReview.conditional_need&&<p>{tr('Also re-read discovered positions in bounded groups and calculate the remaining minimum gap if comparable assigned open inbound within the approved supplier and expected-date scope arrives. Not a delivery forecast or purchase instruction.','Dodatno ponovno pročitaj pronađene pozicije u ograničenim skupinama i izračunaj preostali manjak do minimuma ako stignu usporedive dodijeljene otvorene isporuke unutar odobrenog opsega dobavljača i očekivanih datuma. Nije prognoza isporuke niti nalog za nabavu.')}</p>}<button type="button" disabled={busy||cancelBusy||uncertain} onClick={executeDependentRead}>{tr('Run approved dependent reads','Izvrši odobrena ovisna čitanja')}</button></div>}
          {sequenceAnswers&&valid()&&<div className="sm-agent-turn" role="status"><strong>{tr('Completed read plan','Dovršeni plan čitanja')}</strong>{sequenceResult?.shortages&&<><p>{tr('Complete validated report; pages show the same snapshot. No new read on page change.','Potpuni provjereni izvještaj; stranice prikazuju istu snimku. Promjena stranice ne pokreće novo čitanje.')} ({sequenceResult.shortages.length} {tr('positions','pozicija')})</p><p><strong>{tr('Initial shortage discovery','Početno otkrivanje manjkova')}</strong></p><small>{tr('For a fresh read with these filters, ask Same shortage report; for a change, add for warehouse NAME, from supplier NAME or from YYYY-MM-DD to YYYY-MM-DD. Separate multiple changes with semicolons.','Za novo čitanje s ovim filtrima napiši Isti pregled manjka; za izmjenu dodaj u skladištu NAZIV, od dobavljača NAZIV ili od GGGG-MM-DD do GGGG-MM-DD. Više izmjena odvoji točkom sa zarezom.')}</small>{sequenceResult.dependentScope&&<p>{tr('Product','Proizvod')}: {sequenceResult.dependentScope.product??tr('All','Svi')} · {tr('Warehouse','Skladište')}: {sequenceResult.dependentScope.warehouse??tr('All','Sva')} · {tr('Document supplier','Dobavljač dokumenata')}: {sequenceResult.dependentScope.supplier??tr('All','Svi')} · {tr('Expected dates','Očekivani datumi')}: {sequenceResult.dependentScope.from_date?`${sequenceResult.dependentScope.from_date} – ${sequenceResult.dependentScope.through_date}`:tr('All','Svi')}</p>}{sequenceResult.productSummary&&sequenceResult.productSummary.length>0&&<><p><strong>{tr('Shortage summary by product','Sažetak manjka po proizvodu')}</strong></p><p>{tr('Only shortages at the report locations are added. Document quantities are separate, within the reviewed filters. No projected balance or purchase recommendation.','Zbrajaju se samo manjkovi lokacija iz izvještaja. Količine dokumenata su zasebne, unutar odobrenih filtara. Bez projekcije zalihe ili preporuke nabave.')}</p>{reportPager('summary',sequenceResult.productSummary.length,tr('Products','Proizvodi'))}{pageSlice(sequenceResult.productSummary,'summary').map(g=><div key={g.product}><p><strong>{g.product}: {g.shortage} {g.unit}</strong> · {tr('Shortage locations','Lokacije s manjkom')}: {g.locations.length}</p><ul>{g.locations.map(l=><li key={l.name}>{l.name}: {tr('Shortage','Manjak')} {l.shortage} {g.unit} · {tr('Open shipment quantity','Otvorena količina isporuke')}: {l.open===null?tr('Not comparable by unit','Neusporedivo po jedinici'):l.open+' '+g.unit}</li>)}</ul><p>{tr('Approved open order commitment (organization, separate)','Odobrena otvorena obveza narudžbenica (organizacija, zasebno)')}: {g.approved===null?tr('Not comparable by unit','Neusporedivo po jedinici'):g.approved+' '+g.unit}</p></div>)}</>}{sequenceResult.shortages.length>0&&<><p>{tr('Position display priority (shortage divided by positive location minimum; not a purchase recommendation). Positions without a positive minimum rank last.','Prioritet prikaza pozicija (manjak podijeljen pozitivnim minimumom lokacije; nije preporuka nabave). Pozicije bez pozitivnog minimuma su na kraju.')}</p><button type="button" disabled={busy||cancelBusy||uncertain||criticalOrder} onClick={()=>setPositionPriority(true)}>{tr('Highest relative shortage first','Najveći relativni manjak prvo')}</button> <button type="button" disabled={busy||cancelBusy||uncertain||!criticalOrder} onClick={()=>setPositionPriority(false)}>{tr('Original position order','Izvorni redoslijed pozicija')}</button></>}{reportPager('positions',orderedShortages.length,tr('Positions','Pozicije'))}{sequenceResult.conditionalNeeds&&sequenceResult.conditionalNeeds.length>0&&<><p><strong>{tr('Conditional minimum-gap scenario','Uvjetni scenarij manjka do minimuma')}</strong></p><p>{tr('Positions are freshly read in bounded groups. Only assigned open inbound matching the approved supplier and expected dates is included; a fixed date range excludes undated lines. Past-due lines within scope remain hypothetical. Organization order commitments are not deducted. Do not combine with quantities from earlier reports.','Pozicije se ponovno čitaju u ograničenim skupinama. Uključene su samo dodijeljene otvorene isporuke koje odgovaraju odobrenom dobavljaču i očekivanim datumima; fiksno razdoblje isključuje stavke bez datuma. Zakašnjele stavke unutar opsega ostaju hipotetske. Obveze organizacije iz narudžbenica ne oduzimaju se. Ne kombiniraj s količinama iz prethodnih izvještaja.')}</p><p>{tr('Scenario supplier','Dobavljač scenarija')}: {sequenceResult.dependentScope?.supplier??tr('All','Svi')} · {tr('Scenario expected dates','Očekivani datumi scenarija')}: {sequenceResult.dependentScope?.from_date?`${sequenceResult.dependentScope.from_date} — ${sequenceResult.dependentScope.through_date}`:tr('All (including undated)','Svi (uključujući bez datuma)')}</p>{pageSlice(orderedNeeds,'positions').map(({product,location,unit,need})=><div key={JSON.stringify([product,location])}><p><strong>{product} — {location}</strong> · {need.as_of}</p><p>{tr('Planning free','Raspoloživo za planiranje')}: {need.planning_free} {unit} · {tr('Minimum','Minimum')}: {need.minimum} {unit} · {tr('Fresh gap','Svježi manjak')}: {need.gap_now} {unit}</p><p>{tr('Known assigned inbound','Poznate dodijeljene isporuke')}: {need.known_inbound??tr('Unknown','Nepoznato')} {unit} · {tr('Incomparable inbound rows','Neusporedive stavke isporuke')}: {need.unknown_inbound_rows}</p><p>{tr('Gap if inbound arrives','Manjak ako isporuke stignu')}: {need.gap_if_inbound===null?tr('Unknown','Nepoznato'):need.gap_if_inbound+' '+unit}</p></div>)}</>}{sequenceResult.shortages.length===0?<p>{tr('No positions in the approved scope are currently below their location minimum. No later reads were needed.','Trenutno nema pozicija ispod minimalne količine lokacije u odobrenom opsegu. Daljnja čitanja nisu potrebna.')}</p>:<ul>{pageSlice(orderedShortages,'positions').map((row,i)=><li key={i}>{row.product_name} — {row.storage_location_name}: {row.quantity} / {row.minimum} {row.unit} ({tr('shortage','manjak')}: {row.shortage}) <button type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>preparePositionReview(row)}>{tr('Prepare fresh position review: ','Pripremi svježi pregled pozicije: ')}{row.product_name} — {row.storage_location_name}</button> <button type="button" disabled={busy||cancelBusy||uncertain} aria-pressed={focusedPosition===row} onClick={()=>focusPositionDocuments(row)}>{tr('Show position documents: ','Prikaži dokumente pozicije: ')}{row.product_name} — {row.storage_location_name}</button></li>)}</ul>}</>}<p>{sequenceResult?.dependentScope?tr('One report snapshot; do not add overlapping quantities. Ask for a fresh report to refresh.','Jedna snimka izvještaja; ne zbrajaj preklapajuće količine. Za osvježavanje zatraži novi izvještaj.'):tr('Separate fresh reads; do not add overlapping quantities. Name the product and scope for a follow-up.','Zasebna svježa čitanja; ne zbrajaj preklapajuće količine. Za nastavak navedi proizvod i opseg.')}</p>{focusedPosition&&<div><p><strong>{tr('Focused documents: ','Dokumenti odabrane pozicije: ')}{focusedPosition.product_name} — {focusedPosition.storage_location_name}</strong></p><p>{tr('Same validated snapshot, not a new read. Shipments are for this warehouse; purchase orders and their cumulative linked receipts cover the product across the organization, not only this warehouse. Do not add these quantities.','Ista provjerena snimka, nije novo čitanje. Isporuke su za ovo skladište; narudžbenice i njihovi kumulativni povezani primitci obuhvaćaju proizvod u cijeloj organizaciji, ne samo ovo skladište. Ne zbrajaj te količine.')}</p><p>{tr('Recorded position quantity','Evidentirana količina pozicije')}: {focusedPosition.quantity} {focusedPosition.unit} · {tr('Minimum','Minimum')}: {focusedPosition.minimum} {focusedPosition.unit} · {tr('Position shortage','Manjak pozicije')}: {focusedPosition.shortage} {focusedPosition.unit}</p>{focusedNeed&&<p>{tr('Conditional gap if inbound arrives','Uvjetni manjak ako isporuke stignu')}: {focusedNeed.gap_if_inbound===null?tr('Unknown','Nepoznato'):focusedNeed.gap_if_inbound+' '+focusedPosition.unit} · {tr('Hypothetical, not a purchase recommendation','Hipotetski, nije preporuka nabave')}</p>}<button type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>{if(activeDocumentFocus.current===focusedPosition)focusPositionDocuments(null);}}>{tr('Show all report documents','Prikaži sve dokumente izvještaja')}</button> <button type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>{if(activeDocumentFocus.current===focusedPosition)preparePositionReview(focusedPosition);}}>{tr('Prepare fresh focused review','Pripremi svježi ciljani pregled')}</button>
          {activityOptions.length>0&&<div><p><strong>{tr('Fresh activity at this position','Svježa aktivnost ove pozicije')}</strong></p><p>{tr('Separate fresh read for this exact product and warehouse. Choose a new period; expected delivery dates and supplier filters from the shortage report do not apply. All suppliers; all transfer statuses and directions. Outbound movements are not automatically consumption. Do not combine quantities across the two snapshots.','Zasebno svježe čitanje točnog proizvoda i skladišta. Odaberi novo razdoblje; očekivani datumi isporuke i filtar dobavljača iz pregleda manjka ne primjenjuju se. Svi dobavljači, svi statusi i smjerovi transfera. Izlazna kretanja nisu automatski potrošnja. Ne zbrajaj količine iz dviju snimki.')}</p>
          {!focusActivity?<button type="button" disabled={busy||cancelBusy||uncertain} onClick={()=>editFocusActivity(null,{operation:activityOptions[0].operation,start:'',end:''})}>{tr('Prepare position activity','Pripremi aktivnost pozicije')}</button>:<><label>{tr('Activity read','Čitanje aktivnosti')}<select value={focusActivity.operation} disabled={busy||cancelBusy||uncertain} onChange={event=>{const op=activityOptions.find(x=>x.operation===event.target.value);if(op)editFocusActivity(focusActivity,{...focusActivity,operation:op.operation});}}>{activityOptions.map(x=><option key={x.operation} value={x.operation}>{x.label}</option>)}</select></label>
          <label>{tr('Activity from (inclusive, UTC)','Aktivnost od (uključivo, UTC)')}<input aria-label={tr('Activity from','Aktivnost od')} type="date" value={focusActivity.start} disabled={busy||cancelBusy||uncertain} onChange={event=>editFocusActivity(focusActivity,{...focusActivity,start:event.target.value})}/></label>
          <label>{tr('Activity until (exclusive, UTC)','Aktivnost do (isključivo, UTC)')}<input aria-label={tr('Activity until','Aktivnost do')} type="date" value={focusActivity.end} disabled={busy||cancelBusy||uncertain} onChange={event=>editFocusActivity(focusActivity,{...focusActivity,end:event.target.value})}/></label>
          <button type="button" disabled={busy||cancelBusy||uncertain||!activityAllowed(focusActivity.operation)||!validMovementRange(focusActivity.start,focusActivity.end)} onClick={()=>executeFocusActivity()}>{tr('Run approved position activity','Pokreni odobrenu aktivnost pozicije')}</button>
          {['read_stock_movements','stock_activity'].includes(focusActivity.operation)&&<div><p>{tr('Compare with the immediately preceding UTC period of equal duration. Both periods will be read afresh in one read-only snapshot. Missing unit groups are not zero.','Usporedi s neposredno prethodnim UTC razdobljem jednakog trajanja. Oba se razdoblja ponovno čitaju iz jedne read-only snimke. Nedostajuća skupina jedinice nije nula.')}</p>{previousConsumptionStart(focusActivity.start,focusActivity.end)&&<p>{tr('Previous period (end exclusive)','Prethodno razdoblje (kraj isključiv)')}: {previousConsumptionStart(focusActivity.start,focusActivity.end)} — {focusActivity.start}</p>}<button type="button" disabled={busy||cancelBusy||uncertain||!activityAllowed(focusActivity.operation)||!previousConsumptionStart(focusActivity.start,focusActivity.end)} onClick={()=>executeFocusActivity(true)}>{tr('Run approved consumption comparison','Pokreni odobrenu usporedbu potrošnje')}</button></div>}
          {focusActivityAnswer&&consumptionComparison&&activityAllowed(focusActivity.operation)&&valid()&&renderConsumptionComparison(consumptionComparison,hr)}
          {focusActivityAnswer&&activityAllowed(focusActivity.operation)&&valid()&&<div><p>{(consumptionComparison?tr('Fresh activity result — shared period snapshot','Svježi rezultat aktivnosti — zajednička snimka razdoblja'):tr('Fresh activity result — separate snapshot','Svježi rezultat aktivnosti — zasebna snimka'))}</p>{renderOperationalAnswer(focusActivityAnswer,hr)}{renderFocusedConsumption(focusActivityAnswer,hr)}</div>}</> }</div>}
          </div>}{sequenceResult?.dependentScope&&reportPager('documents',visibleDocumentAnswers.length,tr('Documents','Dokumenti'))}{(sequenceResult?.dependentScope?pageSlice(visibleDocumentAnswers,'documents'):sequenceAnswers).map(({read,answer},i)=><div key={i}><p><strong>{(sequenceResult?.dependentScope?reportPages.documents*pageSize:0)+i+1}. {focusedPosition?(read.step.operation==='read_shipment_lines'?tr('Warehouse shipments: ','Isporuke skladišta: '):tr('Organization purchase orders and receipts: ','Narudžbenice i primitci organizacije: ')):''}{read.step.question}</strong></p>{answer.scope==='natural_operational_read'?renderOperationalAnswer(answer,hr):answer.scope==='natural_procurement'?renderProcurementAnswer(answer,hr):answer.status==='ok'?<><p>{answer.product_name} — {answer.location??tr('all recorded locations','sve evidentirane lokacije')}</p><p>{tr('On hand','Fizička zaliha')}: {answer.totals.quantity} {answer.totals.unit} · {tr('Reserved','Rezervirano')}: {answer.totals.reserved} · {tr('Usable free','Iskoristivo slobodno')}: {answer.totals.usable_free}</p><ul>{answer.rows.map((row,j)=><li key={j}>{row.storage_location_name}: {row.quantity} {row.unit}; {tr('Reserved','Rezervirano')} {row.reserved}; {tr('Usable free','Iskoristivo slobodno')} {row.usable_free}; {tr('Minimum','Minimum')} {row.minimum}</li>)}</ul></>:null}</div>)}</div>}
          {operationalAnswer&&valid()&&renderOperationalAnswer(operationalAnswer,hr)}
          {procurementAnswer&&valid()&&purchaseAllowed&&renderProcurementAnswer(procurementAnswer,hr)}
          {naturalStockAnswer&&<div className="sm-agent-turn" role="status">
            {naturalStockAnswer.status==='ok'?<><strong>{naturalStockAnswer.product_name} — {naturalStockAnswer.location??tr('all recorded locations','sve evidentirane lokacije')}</strong>
              <p>{tr('On hand','Fizička zaliha')}: {naturalStockAnswer.totals.quantity} {naturalStockAnswer.totals.unit} · {tr('Reserved','Rezervirano')}: {naturalStockAnswer.totals.reserved} · {tr('Usable free','Iskoristivo slobodno')}: {naturalStockAnswer.totals.usable_free}</p>
              <ul>{naturalStockAnswer.rows.map((r,i)=><li key={i}>{r.storage_location_name}: {tr('on hand','zaliha')} {r.quantity} {r.unit}; {tr('reserved','rezervirano')} {r.reserved}; {tr('usable free','iskoristivo slobodno')} {r.usable_free}; {tr('minimum','minimum')} {r.minimum}</li>)}</ul>
              {naturalStockAnswer.need&&<div><strong>{tr('Current replenishment calculation','Aktualni obračun potrebe za nabavom')} · {naturalStockAnswer.need.as_of}</strong>
                <ul><li>{tr('Planning free stock','Slobodna zaliha za planiranje')}: {naturalStockAnswer.need.planning_free_quantity}</li><li>{tr('Current minimum gap','Trenutni manjak do minimuma')}: {naturalStockAnswer.need.minimum_gap_now}</li><li>{tr('Known open incoming quantity at this location','Poznata otvorena količina isporuke na ovoj lokaciji')}: {naturalStockAnswer.need.known_location_open_inbound??tr('Unknown','Nepoznato')}</li><li>{tr('Gap if known inbound arrives','Manjak ako poznate isporuke stignu')}: {naturalStockAnswer.need.minimum_gap_if_inbound_arrives??tr('Unknown','Nepoznato')}</li><li>{tr('Known approved commitments across the organization (not additional inbound)','Poznate odobrene obveze nabave na razini organizacije (nisu dodatna isporuka)')}: {naturalStockAnswer.need.organization_known_approved_commitment??tr('Unknown','Nepoznato')}</li></ul>
                {(naturalStockAnswer.need.incomparable_inbound_rows>0||naturalStockAnswer.need.organization_incomparable_order_rows>0)&&<p>{tr('Some lines have unknown or incompatible units/balances and are not included in comparable quantities.','Neke stavke imaju nepoznate ili neusporedive jedinice/stanja i nisu uključene u usporedive količine.')}</p>}
                <small>{tr('Conditional calculation, not a purchase recommendation or confirmed arrival.','Uvjetni obračun, nije preporuka narudžbe niti potvrda dolaska.')}</small></div>}
              {naturalStockAnswer.multi_need&&<div><strong>{tr('Replenishment by recorded location','Potreba za nabavom po evidentiranim lokacijama')} · {naturalStockAnswer.multi_need.as_of}</strong>
                <ul>{naturalStockAnswer.multi_need.locations.map(n=><li key={n.storage_location_name}>{n.storage_location_name}: {tr('Current minimum gap','Trenutni manjak do minimuma')} {n.minimum_gap_now}; {tr('Known open incoming','Poznata otvorena isporuka')} {n.known_location_open_inbound??tr('Unknown','Nepoznato')}; {tr('Gap if known inbound arrives','Manjak ako poznate isporuke stignu')} {n.minimum_gap_if_inbound_arrives??tr('Unknown','Nepoznato')}{n.incomparable_inbound_rows>0&&<small> · {tr('unknown or incompatible lines','nepoznate ili neusporedive stavke')}</small>}</li>)}</ul>
                <p>{tr('Known approved commitments across the organization (counted once, not additional inbound)','Poznate odobrene obveze nabave na razini organizacije (jednom, nisu dodatna isporuka)')}: {naturalStockAnswer.multi_need.organization_known_approved_commitment??tr('Unknown','Nepoznato')} {naturalStockAnswer.totals.unit}</p>
                {naturalStockAnswer.multi_need.organization_incomparable_order_rows>0&&<p>{tr('Some order lines have unknown or incompatible units/balances.','Neke stavke narudžbenica imaju nepoznate ili neusporedive jedinice/stanja.')}</p>}
                <small>{tr('Conditional calculation, not a purchase recommendation or confirmed arrival.','Uvjetni obračun, nije preporuka narudžbe niti potvrda dolaska.')}</small></div>}
              </>:<p>{({not_found_supplier:tr('No exact supplier found. Reply with supplier NAME.','Nema točnog dobavljača. Odgovori dobavljač NAZIV.'),ambiguous_supplier:tr('Several suppliers match. No supplier selected.','Odgovara više dobavljača. Nijedan nije odabran.'),not_found:tr('No exact product or location found. Specify its exact name or product code.','Nema točnog proizvoda ili lokacije. Navedi točan naziv ili šifru proizvoda.'),ambiguous_product:tr('Several products share this name or code. Which exact product do you mean?','Više proizvoda ima taj naziv ili šifru. Na koji točan proizvod misliš?'),ambiguous_location:tr('Which exact location do you mean?','Na koju točnu lokaciju misliš?'),no_position:tr('No recorded stock position for that product and scope; this does not establish zero stock.','Nema evidentirane pozicije zalihe za taj proizvod i opseg; to ne znači potvrđenu nultu zalihu.'),too_many_locations:tr('More than 50 positions match. Specify a location; no incomplete total is shown.','Odgovara više od 50 pozicija. Navedi lokaciju; nepotpuni zbroj nije prikazan.'),too_many_replenishment_locations:tr('More than five locations match. Specify a location; no partial replenishment calculation is shown.','Odgovara više od pet lokacija. Navedi lokaciju; nepotpuni obračun nabave nije prikazan.')})[naturalStockAnswer.status]}{naturalStockAnswer.locations?.length?` ${naturalStockAnswer.locations.join(' · ')}`:''}</p>}
            <small>{tr('Current stock calculation. Local result; not sent to AI or saved in history.','Aktualni obračun zalihe. Lokalni rezultat, nije poslan AI modelu ni spremljen u povijest.')}</small>
          </div>}

          {naturalClarification&&issues.includes('reference')&&<p className="sm-agent-note">{tr('Please include the reference date in your question (YYYY-MM-DD).','Dopuni pitanje referentnim datumom u formatu GGGG-MM-DD, npr. dodaj „; referentni datum: GGGG-MM-DD“.')}</p>}
          {shortageAnswer&&shortageAnswer.question===question.trim()&&shortageAnswer.context===contextKey&&<div className="sm-agent-turn" role="status">
            <strong>{tr('Positions below location minimum','Pozicije ispod minimuma lokacije')}</strong>
            {shortageAnswer.rows.length===0?<p>{tr('No positions are currently below their location minimum.','Trenutno nema pozicija ispod minimalne količine lokacije.')}</p>:<ul>{shortageAnswer.rows.map((row,i)=><li key={i}>{row.product_name} — {row.storage_location_name}: {row.quantity} / {row.minimum} {row.unit} ({tr('shortage','manjak')}: {row.shortage})</li>)}</ul>}
            {shortageAnswer.truncated&&<p>{tr('Showing the first 50 positions, not the complete list.','Prikazano je prvih 50 pozicija, ne potpuni popis.')}</p>}
            <small>{tr('Live dashboard calculation, usable stock vs. location minimum. Local result; not sent to AI or saved in history.','Aktualni obračun nadzorne ploče: iskoristiva zaliha prema minimumu lokacije. Lokalni rezultat, nije poslan AI modelu ni spremljen u povijest.')}</small>
          </div>}
        {!pageSelectionStale && !questionSelectionStale && positions.length > 0 && (!naturalMessage||positions.length>1) && <label>{purchase||catalog?tr('Confirm exact product','Potvrdi točan proizvod'):warehouse?tr('Confirm exact warehouse','Potvrdi točno skladište'):tr('Confirm exact stock position', 'Potvrdi točnu poziciju zalihe')}
          <select disabled={busy} value={selection ? selectionKey(selection) : ''} onChange={event => { setSelection(positions.find(p => selectionKey(p) === event.target.value) || null); setReuse(false); setConfirmed(false); }}>
            <option value="">{purchase?tr('Select product','Odaberi proizvod'):tr('Select product and location', 'Odaberi proizvod i lokaciju')}</option>
            {positions.map(p => <option key={selectionKey(p)} value={selectionKey(p)}>{p.product_name}{p.sku?` · ${p.sku}`:''}{p.storage_location_id?`${p.product_id?' — ':''}${p.storage_location_name}`:''} · {p.product_id||p.storage_location_id}</option>)}
          </select>
        </label>}
        {canReuse && last?.selection && <div className="sm-agent-note">
          <small>{tr('Previous exact target (IDs; check the previous answer). Only the complete target can be reused, never old filters or evidence.','Prethodni točan zapis (ID-evi; provjeri prethodni odgovor). Može se ponovno koristiti samo cijeli zapis, nikada stari filtri ili dokazi.')}{' '}{last.selection.product_id&&`${tr('Product','Proizvod')}: ${last.selection.product_id} `}{last.selection.storage_location_id&&`${tr('Location','Lokacija')}: ${last.selection.storage_location_id}`}</small>
          <button type="button" disabled={busy||cancelBusy||uncertain} onClick={chooseFollowUp}>{reuseActive?tr('Stop using previous target','Prestani koristiti prethodni zapis'):tr('Use previous exact target','Koristi prethodni točan zapis')}</button>
          <button type="button" disabled={busy||cancelBusy||uncertain} onClick={chooseNewTarget}>{tr('Choose a new exact target','Odaberi novi točan zapis')}</button>
        </div>}
          <details className="sm-agent-advanced">
            <summary>{tr('Advanced question controls (optional)','Dodatne kontrole upita (po potrebi)')}</summary>

          {(movementAllowed||shipmentAllowed||purchaseAllowed||transferAllowed||catalogAllowed) && <label>{tr('Read operation', 'Operacija čitanja')}
            <select value={operation} disabled={busy || uncertain} onChange={event => { dependentAnchor.current=null;const next=event.target.value as Operation; if((next==='read_purchase_order_lines')!==purchase||(next!==operation&&questionSource!==null)){setSelection(null);setPositions([]);setReuse(false);setPositionContext(null);setQuestionSource(null);setShipmentStatus(next==='read_purchase_order_lines'?'open':'all');}if(next!==operation){setTopicChoice(null);setReuse(false);setReuseReview(null);setScopeReview(null);if(reuse)clearFollowUpFilters();else if(filterSource)resetSuggestedFilters();}currentOperation.current=next;setOperation(next); setConfirmed(false); }}>
              <option value="read_stock_position">{tr('Current stock', 'Trenutna zaliha')}</option>
              {movementAllowed && <option value="read_stock_movements">{tr('Latest stock movements (up to 20)', 'Zadnja kretanja zaliha (do 20)')}</option>}
              {catalogAllowed&&<option value="read_product_procurement_context">{tr('Product and supplier catalog','Katalog proizvoda i dobavljača')}</option>}
              {transferAllowed&&<option value="read_stock_transfers">{tr('Recorded stock transfers','Evidentirani transferi zaliha')}</option>}
              {shipmentAllowed&&<option value="read_warehouse_replenishment">{tr('Warehouse minimum-gap analysis','Analiza manjka cijelog skladišta')}</option>}
              {purchaseAllowed&&<option value="read_replenishment_need">{tr('Replenishment need analysis','Analiza potrebe za nabavom')}</option>}
              {purchaseAllowed&&<option value="read_purchase_order_lines">{tr('Purchase order analysis','Analiza narudžbenica')}</option>}
              {shipmentAllowed && <option value="read_shipment_lines">{tr('Latest shipment lines (all suppliers, up to 20)','Zadnje stavke pošiljki (svi dobavljači, do 20)')}</option>}
            </select>
          </label>}
          {catalog&&<small>{tr('Choose a catalog product or stock position. Only supplier relationships for that exact product are evaluated; parent and direct variants are catalog context, not inherited suppliers. No costs, contacts or commitments.','Odaberi proizvod kataloga ili poziciju zalihe. Analiziraju se veze dobavljača samo odabranog proizvoda; roditelj i izravne varijante su kontekst kataloga, ne naslijeđeni dobavljači. Bez cijena, kontakata ili obveza.')}</small>}
          {transfer&&<div>
            <small>{tr('Select an existing stock position. Only recorded transfers are included. Executed transfers already affect stock; drafts are not committed supply. Dates filter creation, not execution.','Odaberi postojeću poziciju zalihe. Prikazuju se samo evidentirani transferi. Izvršeni već utječu na zalihu, nacrti nisu potvrđena isporuka. Datumi filtriraju nastanak, ne izvršenje.')}</small>
            <label>{tr('Direction','Smjer')}<select value={transferDirection} disabled={busy||uncertain} onChange={event=>{setTransferDirection(event.target.value);setConfirmed(false);}}>{[['all','All directions','Svi smjerovi'],['incoming','Incoming','Dolazni'],['outgoing','Outgoing','Odlazni']].map(([v,en,cro])=><option key={v} value={v}>{tr(en,cro)}</option>)}</select></label>
            <label>{tr('Recorded transfer status','Status evidentiranog transfera')}<select value={transferStatus} disabled={busy||uncertain} onChange={event=>{setTransferStatus(event.target.value);setConfirmed(false);}}>{[['all','All statuses','Svi statusi'],['draft','Draft','Nacrt'],['executed','Executed','Izvršen'],['cancelled','Cancelled','Otkazan']].map(([v,en,cro])=><option key={v} value={v}>{tr(en,cro)}</option>)}</select></label>
            <label>{tr('Created from (inclusive)','Kreiran od (uključivo)')}<input type="date" value={rangeStart} disabled={busy||uncertain} onChange={event=>{setRangeStart(event.target.value);setConfirmed(false);}}/></label>
            <label>{tr('Created until (exclusive)','Kreiran do (isključivo)')}<input type="date" value={rangeEnd} disabled={busy||uncertain} onChange={event=>{setRangeEnd(event.target.value);setConfirmed(false);}}/></label>
            <small>{tr('Both dates optional; maximum 366 days and 50 matching lines. Narrow filters if exceeded.','Oba datuma opcionalna; najviše 366 dana i 50 odgovarajućih stavki. Suzi filtre ako je granica prekoračena.')}</small>
          </div>}
          {warehouse&&<div><small>{tr('Choose the warehouse directly or any existing stock position. Each page evaluates up to 15 existing positions, in product ID order; counts apply only to that page. Changes between requests can shift pages.','Odaberi skladište izravno ili postojeću poziciju zalihe. Svaka stranica analizira do 15 pozicija, redom po ID-u proizvoda; brojevi vrijede samo za tu stranicu. Promjene između zahtjeva mogu pomaknuti stranice.')}</small>
            <label>{tr('Product name or category','Naziv ili kategorija proizvoda')}<input value={warehouseSearch} maxLength={80} disabled={busy||uncertain} onChange={event=>{setWarehouseSearch(event.target.value);setWarehousePage('1');setConfirmed(false);}}/></label>
            <label>{tr('Warehouse page (1–1000)','Stranica skladišta (1–1000)')}<input type="number" min="1" max="1000" value={warehousePage} disabled={busy||uncertain} onChange={event=>{setWarehousePage(event.target.value);setConfirmed(false);}}/></label>
            <button type="button" disabled={busy||uncertain||warehouseFilterInvalid||Number(warehousePage)<=1} onClick={()=>{if(latestScopeKey.current!==scopeKey||busyRef.current||Number(warehousePage)<=1||warehouseFilterInvalid)return;setWarehousePage(String(Number(warehousePage)-1));setScopeReview(null);setConfirmed(false);}}>{tr('Previous warehouse page','Prethodna stranica skladišta')}</button>
            <button type="button" disabled={busy||uncertain||warehouseFilterInvalid||Number(warehousePage)>=1000} onClick={()=>{if(latestScopeKey.current!==scopeKey||busyRef.current||Number(warehousePage)>=1000||warehouseFilterInvalid)return;setWarehousePage(String(Number(warehousePage)+1));setScopeReview(null);setConfirmed(false);}}>{tr('Next warehouse page','Sljedeća stranica skladišta')}</button>
            <label>{tr('Display priority on page','Prikaži prioritet na stranici')}<select value={warehousePriority} disabled={busy||uncertain} onChange={event=>{setWarehousePriority(event.target.value);setConfirmed(false);}}>{[['','All priorities','Svi prioriteti'],['reservation_deficit','Negative available balance','Negativna raspoloživa zaliha'],['remaining_gap','Gap remains','Manjak ostaje'],['uncertain_inbound','Uncertain inbound','Nepotvrđene isporuke'],['conditional_coverage','Conditionally covered','Uvjetno pokriveno'],['at_minimum','No current gap','Bez manjka']].map(([value,en,cro])=><option key={value} value={value}>{tr(en,cro)}</option>)}</select></label>
            {planningAllowed&&<label className="sm-agent-check"><input type="checkbox" checked={warehousePlanning} disabled={busy||uncertain} onChange={event=>{setWarehousePlanning(event.target.checked);setConfirmed(false);}}/>{tr('Include latest saved planning run for this warehouse (historical recommendations, separate from current stock)','Uključi zadnji spremljeni plan ovog skladišta (povijesne preporuke, odvojeno od trenutne zalihe)')}</label>}
          </div>}
          {replenishment&&<small>{tr('Minimum gap for the selected warehouse; only assigned open shipments reduce the conditional gap. Organization-wide approved orders are separate, not additional supply.','Manjak do minimuma odabranog skladišta; samo dodijeljene otvorene pošiljke umanjuju uvjetni manjak. Odobrene narudžbenice organizacije prikazuju se zasebno, ne kao dodatna roba.')}</small>}
          {purchase&&<div>
            <small>{tr('Purchase orders have no assigned warehouse. Linked receipt locations are shown separately. Current recorded state, not a past snapshot.','Narudžbenice nemaju dodijeljeno skladište. Lokacije povezanih primitaka prikazuju se zasebno. Trenutno evidentirano stanje, ne povijesni presjek.')}</small>
            <label>{tr('Purchase order status','Status narudžbenice')}<select value={shipmentStatus} disabled={busy||uncertain} onChange={event=>{setShipmentStatus(event.target.value);setConfirmed(false);}}>{[['open','Open headers','Otvorene'],['all','All','Sve'],['draft','Draft','Nacrt'],['submitted','Submitted','Podnesena'],['approved','Approved','Odobrena'],['completed','Completed','Završena'],['cancelled','Cancelled','Otkazana'],['overdue','Overdue or uncertain approved','Zakašnjele ili nepotvrđene odobrene']].map(([value,en,cro])=><option key={value} value={value}>{tr(en,cro)}</option>)}</select></label>
            <label>{detailSupplierId?tr('Selected supplier ID (fixed for this draft)','ID odabranog dobavljača (fiksan za ovaj upit)'):tr('Narrow supplier list by name or full ID (optional)','Suzi popis dobavljača po nazivu ili punom ID-u (opcionalno)')}<input value={detailSupplierId||supplierSearch} maxLength={100} disabled={busy||uncertain||!!detailSupplierId} onChange={event=>changeSupplierSearch(event.target.value)}/></label>
              {supplierSearchInvalid&&<small>{tr('Enter at least two characters without wildcards.','Unesi najmanje dva znaka bez zamjenskih znakova.')}</small>}
              <button type="button" disabled={supplierSearchInvalid||busy||uncertain||!shipmentTarget||wrongTarget} onClick={loadShipmentSuppliers}>{tr('Load purchase order suppliers','Učitaj dobavljače narudžbenica')}</button>
            <label>{tr('Exact supplier','Točan dobavljač')}<select value={shipmentSupplier} disabled={busy||uncertain} onChange={event=>{setShipmentSupplier(event.target.value);setConfirmed(false);}}><option value="">{tr('All suppliers','Svi dobavljači')}</option>{supplierOptions?.key===shipmentKey&&supplierOptions.suppliers.map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name} ({s.supplier_id})</option>)}</select></label>
            {detailSupplierId&&supplierOptions?.key===shipmentKey&&!supplierOptions.suppliers.length&&<small>{tr('No current matching supplier record for this exact scope. This draft cannot be sent.','Nema trenutačnog zapisa odabranog dobavljača za ovaj točan opseg. Ovaj upit nije moguće poslati.')}</small>}
              {supplierOptions?.key===shipmentKey&&supplierOptions.truncated&&<small>{tr('First 50 supplier choices; narrow by name or full ID to find the exact supplier.','Prvih 50 dobavljača; suzi po nazivu ili punom ID-u za točan odabir.')}</small>}
            <label>{tr('Reference date (required)','Referentni datum (obvezno)')}<input type="date" value={shipmentAsOf} disabled={busy||uncertain} onChange={event=>{setShipmentAsOf(event.target.value);setConfirmed(false);}}/></label>
            <label>{tr('Expected order date from (inclusive)','Očekivani datum isporuke od (uključivo)')}<input type="date" value={shipmentFrom} disabled={busy||uncertain} onChange={event=>{setShipmentFrom(event.target.value);setConfirmed(false);}}/></label>
            <label>{tr('Expected order date through (inclusive)','Očekivani datum isporuke do (uključivo)')}<input type="date" value={shipmentThrough} disabled={busy||uncertain} onChange={event=>{setShipmentThrough(event.target.value);setConfirmed(false);}}/></label>
            <small>{tr('Up to 50 candidate order lines and 200 linked receipt lines. Only approved orders with a comparable positive balance are open commitments.','Do 50 kandidata stavki narudžbenica i 200 povezanih stavki primitaka. Samo odobrene narudžbenice s usporedivim pozitivnim ostatkom su otvorene obveze.')}</small>
          </div>}
          {operation==='read_shipment_lines' && <div>
            <label>{tr('Shipment analysis','Analiza pošiljki')}<select value={shipmentMode} disabled={busy||uncertain} onChange={event=>{if(event.target.value!==shipmentMode){setShipmentMode(event.target.value);if(reuseActive){setShipmentStatus('all');setShipmentAsOf('');setShipmentFrom('');setShipmentThrough('');setShipmentSupplier('');setSupplierOptions(null);}setScopeReview(null);setConfirmed(false);}}}><option value="latest">{tr('Latest 20, all suppliers','Zadnjih 20, svi dobavljači')}</option><option value="filtered">{tr('Filtered analysis','Filtrirana analiza')}</option></select></label>
            {filteredShipment&&<>
              <label>{tr('Shipment status','Status pošiljke')}<select value={shipmentStatus} disabled={busy||uncertain} onChange={event=>{setShipmentStatus(event.target.value);setConfirmed(false);}}><option value="all">{tr('All statuses','Svi statusi')}</option><option value="pending">{tr('Pending','Očekivana')}</option><option value="partial">{tr('Partial','Djelomična')}</option><option value="received">{tr('Received','Zaprimljena')}</option><option value="open">{tr('Open quantity','Otvorena količina')}</option><option value="overdue">{tr('Overdue open quantity','Zakašnjela otvorena količina')}</option></select></label>
              <label>{detailSupplierId?tr('Selected supplier ID (fixed for this draft)','ID odabranog dobavljača (fiksan za ovaj upit)'):tr('Narrow supplier list by name or full ID (optional)','Suzi popis dobavljača po nazivu ili punom ID-u (opcionalno)')}<input value={detailSupplierId||supplierSearch} maxLength={100} disabled={busy||uncertain||!!detailSupplierId} onChange={event=>changeSupplierSearch(event.target.value)}/></label>
              {supplierSearchInvalid&&<small>{tr('Enter at least two characters without wildcards.','Unesi najmanje dva znaka bez zamjenskih znakova.')}</small>}
              <button type="button" disabled={supplierSearchInvalid||busy||uncertain||!shipmentTarget} onClick={loadShipmentSuppliers}>{tr('Load suppliers for selected position','Učitaj dobavljače odabrane pozicije')}</button>
              <label>{tr('Exact supplier','Točan dobavljač')}<select value={shipmentSupplier} disabled={busy||uncertain} onChange={event=>{setShipmentSupplier(event.target.value);setConfirmed(false);}}><option value="">{tr('All suppliers','Svi dobavljači')}</option>{supplierOptions?.key===shipmentKey&&supplierOptions.suppliers.map(s=><option key={s.supplier_id} value={s.supplier_id}>{s.supplier_name} ({s.supplier_id.slice(-8)})</option>)}</select></label>
              {detailSupplierId&&supplierOptions?.key===shipmentKey&&!supplierOptions.suppliers.length&&<small>{tr('No current matching supplier record for this exact scope. This draft cannot be sent.','Nema trenutačnog zapisa odabranog dobavljača za ovaj točan opseg. Ovaj upit nije moguće poslati.')}</small>}
              {supplierOptions?.key===shipmentKey&&supplierOptions.truncated&&<small>{tr('Only first 50 supplier choices available. Narrow by name or full ID to find the exact supplier.','Dostupno prvih 50 dobavljača. Suzi po nazivu ili punom ID-u za točan odabir.')}</small>}
              <label>{tr('Reference date (required)','Referentni datum (obvezno)')}<input type="date" value={shipmentAsOf} disabled={busy||uncertain} onChange={event=>{setShipmentAsOf(event.target.value);setConfirmed(false);}}/></label>
              <label>{tr('Delivery date from (inclusive)','Datum isporuke od (uključivo)')}<input type="date" value={shipmentFrom} disabled={busy||uncertain} onChange={event=>{setShipmentFrom(event.target.value);setConfirmed(false);}}/></label>
              <label>{tr('Delivery date through (inclusive)','Datum isporuke do (uključivo)')}<input type="date" value={shipmentThrough} disabled={busy||uncertain} onChange={event=>{setShipmentThrough(event.target.value);setConfirmed(false);}}/></label>
              <small>{tr('Current recorded quantities/status, not a past snapshot. Overdue means a positive open quantity with delivery date before reference date. Date bounds exclude undated lines. Maximum 50 matching lines; narrow if necessary.','Trenutno evidentirane količine/status, ne povijesni presjek. Zakašnjela je pozitivna otvorena količina s datumom isporuke prije referentnog datuma. Datumski filtri isključuju stavke bez datuma. Najviše 50 odgovarajućih stavki; po potrebi suzi pretragu.')}</small>
            </>}
          </div>}
          {operation==='read_stock_movements' && <div>
            <label>{tr('From date (inclusive)','Od datuma (uključivo)')}<input type="date" value={rangeStart} disabled={busy||uncertain} onChange={event=>{setRangeStart(event.target.value);setConfirmed(false);}} /></label>
            <label>{tr('Until date (exclusive)','Do datuma (isključivo)')}<input type="date" value={rangeEnd} disabled={busy||uncertain} onChange={event=>{setRangeEnd(event.target.value);setConfirmed(false);}} /></label>
            <small>{tr('Leave both blank for latest 20. Database calendar dates; maximum 366 days and 1,000 movements per range.','Ostavi oba prazna za zadnjih 20. Datumi prema kalendaru baze; najviše 366 dana i 1.000 kretanja po razdoblju.')}</small>
            {rangeInvalid&&<p role="alert">{tr('Enter a valid start and later end date, up to 366 days apart.','Unesi ispravan početni i kasniji završni datum, do 366 dana razlike.')}</p>}
          </div>}
          {guidedSupplierRequired && <small>{tr('Supplier lookup does not restrict analysis by itself. The guided question requires an exact supplier and reference date before sending.','Pretraga dobavljača sama ne ograničava analizu. Za ovo vođeno pitanje prije slanja odaberi točnog dobavljača i referentni datum.')}</small>}
          {readSuggestion.writeLike && <small>{tr('The assistant currently reads data only. It cannot create or change business records.', 'Asistent trenutačno samo čita podatke. Ne može kreirati ni mijenjati poslovne zapise.')}</small>}
          {readSuggestion.unavailableTopic && <small>{tr('At least one requested topic is unavailable with current permissions. Ask only an available read question.','Najmanje jedna tražena tema nije dostupna s trenutnim dozvolama. Postavi pitanje samo o dostupnom čitanju.')}</small>}
          {!!question.trim()&&!readSuggestion.recognized&&!readSuggestion.writeLike&&<small>{tr('No supported topic was recognized locally. Choose the read operation and exact record yourself; only the displayed scope will be used.','Lokalno nije prepoznata podržana tema. Samostalno odaberi operaciju čitanja i točan zapis; koristi se samo prikazani opseg.')}</small>}
          {readSuggestion.options.length > 0 && !blockedQuestion && <div>
            <small>{readSuggestion.ambiguous ? tr('Several topics detected. Choose one read operation and ask separate questions for other topics.', 'Prepoznato je više tema. Odaberi jednu operaciju čitanja, a za ostale teme postavi zasebna pitanja.') : tr('Suggested read operation (local hint, not an automatic selection).', 'Predložena operacija čitanja (lokalna pomoć, nije automatski odabir).')}</small>
            {readSuggestion.options.map(item => <button key={item.id} type="button" disabled={busy||uncertain} onClick={()=>applyReadSuggestion(item.id)}>{tr('Use: ', 'Koristi: ')}{tr(item.en,item.hr)}</button>)}
          </div>}
          {(compoundCommercial?.supplier||(reuseActive&&followClarification?.supplier))&&<small>{tr('Requested supplier (name hint, not an ID):','Traženi dobavljač (naziv, ne ID):')} {compoundCommercial?.supplier??followClarification?.supplier}. {tr('Load suppliers for this target and choose the exact record.','Učitaj dobavljače za ovaj zapis i odaberi točnog.')}</small>}
          {relativeReady&&<div>
            <label>{tr('Calendar anchor for requested period','Polazišni datum traženog razdoblja')}<input type="date" aria-label={tr('Calendar anchor for requested period','Polazišni datum traženog razdoblja')} value={anchor} disabled={busy||uncertain} onChange={event=>{if(latestReuseKey.current!==reuseKey||latestScopeKey.current!==scopeKey||!valid()||busyRef.current||uncertain)return;setPeriodAnchor({key:anchorKey,value:event.target.value});setFilterSource(null);setScopeReview(null);setConfirmed(false);}} /></label>
            <small>{tr('Previous month/week means the completed calendar period; last 7/30 days includes the selected anchor day. No device date is assumed.','Prošli mjesec/tjedan znači završeno kalendarsko razdoblje; zadnjih 7/30 dana uključuje odabrani polazišni datum. Datum uređaja se ne pretpostavlja.')}</small>
            {proposedPeriod&&<small>{proposedPeriod.from} – {proposedPeriod.through} ({tr('inclusive','uključivo')})</small>}
            <button type="button" disabled={busy||uncertain||!proposedPeriod} onClick={applyRelativePeriod}>{tr('Apply calculated period','Primijeni izračunato razdoblje')}</button>
          </div>}
          {filterHint.kind==='manual'&&<small>{tr('The requested filter could not be safely interpreted. Set the exact dates, status or direction manually. Use ISO dates (YYYY-MM-DD), e.g. from 2026-12-01 to 2026-12-10, or ; status: pending ; as of: 2026-12-10.','Traženi filtar nije moguće sigurno protumačiti. Ručno postavi točne datume, status ili smjer. Koristi ISO datume (GGGG-MM-DD), npr. od 2026-12-01 do 2026-12-10 ili ; status: očekivane ; referentni datum: 2026-12-10.')}</small>}
          {filterHint.kind==='suggested'&&<div>
            <small>{tr('Local filter suggestion: apply it, review the actual fields above and confirm. No reference date is guessed. A through date is inclusive; movement and transfer end dates are exclusive. Transfer dates refer to creation.','Lokalni prijedlog filtara: primijeni ga, provjeri stvarna polja iznad i potvrdi. Referentni datum se ne pretpostavlja. Završni datum pitanja je uključiv; krajnji datum kretanja i transfera je isključiv. Datumi transfera odnose se na nastanak.')}</small>
            <button type="button" disabled={busy||uncertain} onClick={applySuggestedFilters}>{tr('Apply suggested filters','Primijeni predložene filtre')}</button>
          </div>}
          {filterHint.kind!=='none'&&<button type="button" disabled={busy||uncertain} onClick={reviewManualFilters}>{tr('Set filters manually','Postavi filtre ručno')}</button>}
          {!!filterSource&&!filterStale&&<button type="button" disabled={busy||uncertain||guidedSupplierRequired} onClick={resetSuggestedFilters}>{tr('Clear suggested filters','Ukloni predložene filtre')}</button>}
          <button type="button" disabled={busy || purchase || !question.trim() || blockedQuestion || !singleTopicChosen} onClick={resolveQuestion}>{tr('Find product in question (local search)', 'Pronađi proizvod iz pitanja (lokalna pretraga)')}</button>
          </details>
          {!!question.trim()&&!shortageAnswer&&!procurementAnswer&&!naturalStockAnswer&&!operationalAnswer&&!sequenceAnswers&&!dependentReview&&issues.length>0&&<div hidden={!naturalMessage&&!selection&&!positions.length&&!questionSource&&!filterSource&&!detailDraft&&!reuse} role="status" aria-live="polite" className="sm-agent-note">
            <strong>{tr('Still needed before sending','Još potrebno prije slanja')}</strong>
            <ul>{issues.map(issue=><li key={issue}>{tr(...issueText[issue])}</li>)}</ul>
          </div>}
          {!!question.trim()&&shipmentTarget&&!wrongTarget&&<div className="sm-agent-note" aria-label={tr('Current analysis scope','Trenutni opseg analize')}>
            <strong>{tr('Current analysis scope','Trenutni opseg analize')}</strong>
            <ul>{scopeRows.map(([label,value])=><li key={label}>{label}: {value}</li>)}</ul>
            {reuseActive&&<button type="button" disabled={busy||cancelBusy||uncertain} onClick={resetCurrentFollowUpFilters}>{tr('Reset current filters, keep target','Ukloni trenutne filtre, zadrži zapis')}</button>}
          </div>}
          {scopeNeeded&&scopeReview!==scopeKey&&<div>
            <small>{tr('Only the selected operation, record and visible filters will be used. Blank optional filters can include a wider set of records. If that is not your intended scope, change the filters or split the question.','Koriste se samo odabrana operacija, zapis i vidljivi filtri. Prazni opcijski filtri mogu obuhvatiti širi skup zapisa. Ako to nije željeni opseg, promijeni filtre ili razdvoji pitanje.')}</small>
            <button type="button" disabled={busy||uncertain||issues.some(issue=>issue!=='scope')} onClick={acknowledgeScope}>{tr('Confirm clarified scope','Potvrdi razjašnjeni opseg')}</button>
          </div>}
          {!dependentOnly&&!shortageAnswer&&!procurementAnswer&&!naturalStockAnswer&&!operationalAnswer&&!sequenceAnswers&&!dependentReview&&<div className="sm-agent-consent" hidden={!shipmentTarget||wrongTarget}><label className="sm-agent-check"><input type="checkbox" checked={consentCurrent} disabled={busy} onChange={event => confirmCurrentScope(event.target.checked)} />{catalog?tr('Send question, selected product and optional location, current free stock and minimum if selected, product and up to 30 related catalog records (IDs, names, SKUs, units, categories), up to 50 supplier catalog records (IDs, names, status, preference, lead time and minimum order quantity) and legacy relationship to the external AI provider and save in private history.','Pošalji pitanje, proizvod i opcijsku lokaciju, raspoloživu i minimalnu zalihu ako je lokacija odabrana, proizvod i do 30 povezanih proizvoda (ID, nazivi, SKU, jedinice, kategorije), do 50 stavki kataloga dobavljača (ID, nazivi, status, preferencija, rok i minimalna količina narudžbe) i staru vezu vanjskom AI pružatelju i spremi u privatnu povijest.'):transfer?tr('Send question, confirmed product and location, current free stock and minimum, transfer filters and up to 50 recorded transfer lines (IDs, location names, dates, status, quantity and historical unit) to the external AI provider and save in private history.','Pošalji pitanje, potvrđeni proizvod i lokaciju, raspoloživu i minimalnu zalihu, filtre i do 50 evidentiranih stavki transfera (ID, nazivi lokacija, datumi, status, količina i povijesna jedinica) vanjskom AI pružatelju i spremi u privatnu povijest.'):warehouse?tr('Send question, confirmed warehouse, confirmed page/search, up to 15 product names and stock, reservation, minimum and inbound quantities, and up to 100 shipment line, shipment and supplier IDs to the external AI provider and save in private history. If selected, also send saved planning run/item IDs, status, date, snapshot units, recommended/final purchase and transfer-covered quantities.','Pošalji pitanje, potvrdu skladišta, stranicu/pretragu, do 15 naziva proizvoda i količine zaliha, rezervacija, minimuma i isporuka te do 100 ID-eva stavki pošiljki, pošiljki i dobavljača vanjskom AI pružatelju i spremi u privatnu povijest. Ako je odabrano, pošalji i ID-eve plana/stavki, status, datum, povijesne jedinice, preporučene i konačne količine nabave te pokriće transferom.'):replenishment?tr('Send question, exact product and warehouse, stock and reservation quantities, up to 50 open shipment lines and 50 approved order lines with up to 200 linked receipts (IDs, suppliers, order numbers, dates, locations, units and quantities) to the external AI provider and save in private history.','Pošalji pitanje, točan proizvod i skladište, količine zaliha i rezervacija, do 50 otvorenih stavki pošiljki i 50 odobrenih stavki narudžbenica s do 200 povezanih primitaka (ID, dobavljači, brojevi narudžbenica, datumi, lokacije, jedinice i količine) vanjskom AI pružatelju i spremi u privatnu povijest.'):purchase?tr('Send question, confirmed product and filters, up to 50 order lines and 200 linked shipment receipt lines (IDs, order numbers, suppliers, statuses, dates, locations, units and quantities) to the external AI provider and save in private history.','Pošalji pitanje, potvrđeni proizvod i filtre, do 50 stavki narudžbenica i 200 povezanih stavki primitaka (ID, brojevi narudžbenica, dobavljači, statusi, datumi, lokacije, jedinice i količine) vanjskom AI pružatelju i spremi u privatnu povijest.'):filteredShipment ? tr('Send this question, confirmed shipment filters, up to 50 matching shipment lines (IDs, supplier names, statuses, dates and quantities) and recorded-unit totals to the external AI provider and save in my private history.','Pošalji pitanje, potvrđene filtre, do 50 odgovarajućih stavki pošiljki (ID, dobavljači, statusi, datumi i količine) i zbrojeve po evidentiranim jedinicama vanjskom AI pružatelju i spremi u privatnu povijest.') : operation==='read_shipment_lines' ? tr('Send this question and up to 20 shipment lines (IDs, supplier names, statuses, dates and quantities) to the external AI provider and save in my private history. All suppliers for the selected position.','Pošalji pitanje i do 20 stavki pošiljki (ID, nazivi dobavljača, statusi, datumi i količine) vanjskom AI pružatelju i spremi u privatnu povijest. Svi dobavljači za odabranu poziciju.') : hasRange ? tr('Send this question, up to 20 movement details and grouped totals for the confirmed range to the configured external AI provider and save this turn in my private history.','Pošalji pitanje, do 20 detalja kretanja i grupirane zbrojeve potvrđenog razdoblja vanjskom AI pružatelju te spremi ovaj dio razgovora u moju privatnu povijest.') : operation === 'read_stock_movements' ? tr('Send this question and up to 20 recorded movements (IDs, timestamps, signed quantities, units, classifications and product/location names) to the configured external AI provider and save this turn in my private history.', 'Pošalji ovo pitanje i do 20 evidentiranih kretanja (identifikatore, vremena, predznake količina, jedinice, klasifikacije i nazive proizvoda/lokacije) vanjskom AI pružatelju te spremi ovaj dio razgovora u moju privatnu povijest.') : tr('Send this question and limited stock evidence (quantities, reservations and minimum) to the configured external AI provider and save this turn in my private history.', 'Pošalji ovo pitanje i ograničene podatke o zalihi (količine, rezervacije i minimum) vanjskom AI pružatelju te spremi ovaj dio razgovora u moju privatnu povijest.')}</label>
          <button className="sm-agent-send" type="submit" disabled={!!sequenceAnswers || issues.length>0 || filterReviewRequired || filterStale || (catalog&&!catalogAllowed) || transferInvalid || warehouseFilterInvalid || wrongTarget || ((purchase||replenishment)&&!purchaseAllowed) || rangeInvalid || shipmentFilterInvalid || (operation === 'read_stock_movements' && !movementAllowed) || ((operation === 'read_shipment_lines'||warehouse) && !shipmentAllowed) || busy || cancelBusy || uncertain || pageSelectionStale || questionSelectionStale || !consentCurrent || !question.trim() || (!selection && !reuseActive) || (thread?.version ?? 0) >= 20}>{busy ? tr('Working…', 'Obrađujem…') : tr('Ask assistant', 'Pitaj asistenta')}</button></div>}
        </form>
        {error && <p className="sm-agent-error" role="alert">{error}</p>}
        {notice && <p className="sm-agent-note" role="status">{notice}</p>}
        <small>{tr('Up to 20 turns per conversation. History is visible for 30 days after its last update.', 'Do 20 upita po razgovoru. Povijest je vidljiva 30 dana nakon zadnjeg ažuriranja.')}</small>
      </div>
    </section>}
  </div>;
}

function MovementResult({evidence,selection,hr,locale}:{evidence:MovementEvidence;selection?:Selection;hr:boolean;locale:string}) {
  const tr=(en:string,cro:string)=>hr?cro:en;
  const link=selection?stockAgentMovementLink(selection.product_id,selection.storage_location_id):null;
  const kinds:Record<string,[string,string]>={consumption:['Consumption','Potrošnja'],receipt:['Receipt','Primitak'],transfer_out:['Transfer out','Prijenos izlaz'],transfer_in:['Transfer in','Prijenos ulaz'],count_reconciliation:['Count reconciliation','Usklađivanje inventure'],adjustment:['Adjustment','Korekcija'],unclassified:['Unclassified','Neklasificirano']};
  const source=(value:string)=>value==='historical_snapshot'?tr('Recorded unit','Povijesna jedinica'):tr('Current catalog unit (fallback)','Trenutna jedinica iz kataloga (zamjenska)');
  const ranged=evidence.scope==='movement_range'&&!!evidence.range;
  return <div>
    {ranged && <p><strong>{tr('Recorded movements in confirmed range','Evidentirana kretanja u potvrđenom razdoblju')}</strong> · {evidence.range!.start_date} – {evidence.range!.end_date_exclusive} ({tr('end excluded','završni datum isključen')}) · {evidence.matched_rows} {tr('matching rows','zapisa')}</p>}
    {!ranged && <p><strong>{tr('Latest recorded stock movements','Zadnja evidentirana kretanja zaliha')}</strong> · {evidence.rows.length}/{evidence.limit}</p>}
    {evidence.target_labels && <p><strong>{evidence.target_labels.product_name}</strong> · {evidence.target_labels.storage_location_name} <small>({tr('Catalog names at read time','Nazivi iz kataloga u trenutku čitanja')})</small></p>}
    <p>{ranged?tr('Totals cover every matching recorded row in the selected range, not current stock or total history.','Zbrojevi uključuju sve evidentirane zapise odabranog razdoblja, ne trenutnu zalihu ni ukupnu povijest.'):tr('Summary of displayed rows only, not current stock or total history.','Sažetak samo prikazanih zapisa, ne trenutne zalihe ni ukupne povijesti.')}</p>
    {evidence.truncated && <p>{ranged?tr('Only the latest 20 detail rows are displayed; totals include all matching rows.','Prikazano je samo zadnjih 20 detaljnih zapisa; zbrojevi uključuju sve odgovarajuće zapise.'):tr('Older movements omitted. Open the movement page for more.','Starija kretanja nisu uključena. Otvori stranicu kretanja za više.')}</p>}
    {evidence.rows.length===0 ? <p>{tr('No recorded movements in this selection.','Nema evidentiranih kretanja za ovaj odabir.')}</p> : <>
      <p>{tr('Positive','Pozitivna')}: {evidence.summary.inbound_rows} · {tr('Negative','Negativna')}: {evidence.summary.outbound_rows} · {tr('Zero','Nulta')}: {evidence.summary.no_change_rows}</p>
      {evidence.summary.by_unit.map(group=><p key={`${group.unit}:${group.unit_source}`}>{group.unit} ({source(group.unit_source)}) · {tr('In','Ulaz')}: {group.inbound} · {tr('Out','Izlaz')}: {group.outbound} · {tr('Net','Neto')}: {group.net}</p>)}
      {evidence.rows.map(row=><p key={row.id}><small>{new Date(row.created_at).toLocaleString(locale)}</small> · {kinds[row.movement_kind]?.[hr?1:0]||tr('Unclassified','Neklasificirano')} · <strong>{row.change} {row.unit}</strong> · {source(row.unit_source)}</p>)}
    </>}
    {link && <Link to={link}>{tr('Open movements for this product and location','Otvori kretanja za ovaj proizvod i lokaciju')}</Link>}
  </div>;
}

// A distinct action per recorded supplier, never a name-based inference. Older
// unfiltered shipment evidence has no stable supplier ID and is not actionable.
function commercialSupplierActions(rows:readonly {supplier_id?:string;supplier_name:string}[],detail:DetailActions|undefined,productId:string|null|undefined,operation:'read_shipment_lines'|'read_purchase_order_lines',hr:boolean){
 if(!productId||!detail?.operations.includes(operation))return null;
 const suppliers=new Map<string,string>();
 for(const row of rows)if(row.supplier_id&&exactDetailId(row.supplier_id)&&row.supplier_name&&!suppliers.has(row.supplier_id))suppliers.set(row.supplier_id,row.supplier_name);
 if(!suppliers.size)return null;
 return <div><p>{hr?'Nova analiza za odabranog dobavljača (trenutni podaci)':'Fresh analysis for selected supplier (current data)'}</p>{Array.from(suppliers,([id,name])=><button key={id} type="button" disabled={detail.disabled} onClick={()=>detail.prepare(productId,operation,id)}>{hr?'Analiziraj dobavljača: ':'Analyze supplier: '}{name} · {id}</button>)}</div>;
}
function ShipmentResult({evidence,hr,detail,productId,source}:{source?:SourceOpen;evidence:ShipmentEvidence;hr:boolean;detail?:DetailActions;productId?:string|null}) {
 const tr=(en:string,hrText:string)=>hr?hrText:en;
 const statuses={pending:tr('Pending','Očekivana'),partial:tr('Partial','Djelomična'),received:tr('Received','Zaprimljena')};
 const filtered=evidence.scope==='filtered_shipment_lines';
 const unknown=tr('Unknown original unit','Nepoznata izvorna jedinica');
 return <div><p><strong>{filtered?tr('Filtered shipment lines','Filtrirane stavke pošiljki'):tr('Latest recorded shipment lines — all suppliers','Zadnje evidentirane stavke pošiljki — svi dobavljači')}</strong> · {evidence.rows.length}/{evidence.limit}</p>
 {evidence.target_labels&&<p>{evidence.target_labels.product_name} · {evidence.target_labels.storage_location_name}</p>}
 <p>{tr('Lines by shipment header status (not unique shipments)','Stavke prema statusu pošiljke (ne broj jedinstvenih pošiljki)')}: {statuses.pending} {evidence.counts.pending} · {statuses.partial} {evidence.counts.partial} · {statuses.received} {evidence.counts.received}</p>
 {filtered&&evidence.filter&&evidence.summary&&<div>
 <p>{tr('Reference date','Referentni datum')}: {evidence.filter.as_of} · {tr('Status filter','Filtar statusa')}: {statuses[evidence.filter.status as keyof typeof statuses]||(({all:tr('All','Svi'),open:tr('Open','Otvoreno'),overdue:tr('Overdue','Zakašnjelo')} as Record<string,string>)[evidence.filter.status]||evidence.filter.status)} · {evidence.filter.supplier_id?tr('Exact supplier','Točan dobavljač')+': '+(evidence.rows[0]?.supplier_name||evidence.filter.supplier_id):tr('All suppliers','Svi dobavljači')}</p>
 <p>{tr('Delivery date bounds (inclusive)','Granice datuma isporuke (uključivo)')}: {evidence.filter.from_date||'—'} / {evidence.filter.through_date||'—'}</p>
 <p>{tr('Matching lines','Odgovarajuće stavke')}: {evidence.summary.matched_rows} · {tr('Open','Otvorene')}: {evidence.summary.open_rows} · {tr('Overdue','Zakašnjele')}: {evidence.summary.overdue_rows} · {tr('Open without delivery date','Otvorene bez datuma isporuke')}: {evidence.summary.undated_open_rows}</p>
 <p>{tr('Totals by recorded unit; unknown original units excluded','Zbrojevi po evidentiranoj jedinici; nepoznate izvorne jedinice isključene')}: {evidence.summary.unknown_unit_rows} {tr('unknown-unit lines','stavki nepoznate jedinice')}</p>
 {evidence.summary.by_unit.map(g=><p key={g.unit}>{g.unit}: {tr('Ordered','Naručeno')} {g.ordered} · {tr('Received','Zaprimljeno')} {g.received} · {tr('Open','Otvoreno')} {g.open_quantity} · {tr('Overdue','Zakašnjelo')} {g.overdue_quantity}</p>)}
 <p>{tr('Current recorded state, not a historical snapshot or guaranteed delivery.','Trenutno evidentirano stanje, ne povijesni presjek ni zajamčena isporuka.')}</p>
 </div>}
 {evidence.truncated&&<p>{tr('Older lines omitted.','Starije stavke nisu uključene.')}</p>}
 <p>{filtered?tr('Assigned location; recorded original unit where known. Received shipments are closed even with a difference.','Dodijeljena lokacija; evidentirana izvorna jedinica gdje je poznata. Zaprimljene pošiljke su zatvorene i kad postoji razlika.'):tr('Assigned location; current catalog base unit. Received shipments are closed even if an unreceived difference remains.','Dodijeljena lokacija; aktualna osnovna jedinica kataloga. Zaprimljene pošiljke su zatvorene i kad postoji nezaprimljena razlika.')}</p>
 {evidence.rows.length===0&&<p>{tr('No visible shipment lines.','Nema vidljivih stavki pošiljki.')}</p>}
 {commercialSupplierActions(evidence.rows,detail,productId,'read_shipment_lines',hr)}
 {evidence.rows.map(row=><p key={row.id}><strong>{row.supplier_name}</strong> · {statuses[row.status]} · {row.delivery_date||tr('No delivery date','Bez datuma isporuke')}{row.overdue?' · '+tr('Overdue','Zakašnjela'):''}<br/>{tr('Ordered','Naručeno')}: {row.ordered} {row.unit??unknown} · {tr('Received','Zaprimljeno')}: {row.received} {row.unit??unknown} · {tr('Unreceived difference','Nezaprimljena razlika')}: {row.unreceived} {row.unit??unknown} · {tr('Open quantity','Otvoreno')}: {row.open_quantity} {row.unit??unknown}<br/>{/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.shipment_id)&&(source?<button type="button" data-open-source="shipment" onClick={()=>source('shipment',row.id,row.shipment_id)}>{tr('Open shipment','Otvori pošiljku')}</button>:<Link to={documentPath('shipment',row.shipment_id,row.id)}>{tr('Open shipment','Otvori pošiljku')}</Link>)}</p>)}
 </div>;
}

function ResultDetailSelect({productId,productName,hr,detail}:{productId:string|null;productName:string;hr:boolean;detail?:DetailActions}){
 if(!productId||!detail)return null;
 const options=detailReads.filter(action=>detail.operations.includes(action.id));
 if(!options.length)return null;
 return <label>{hr?'Pripremi novu analizu: ':'Prepare fresh analysis: '}{productName}<select aria-label={(hr?'Pripremi novu analizu: ':'Prepare fresh analysis: ')+productName} value="" disabled={detail.disabled} onChange={event=>{const action=options.find(x=>x.id===event.target.value);if(action&&!detail.disabled)detail.prepare(productId,action.id);}}><option value="">{hr?'Odaberi analizu (bez slanja)':'Choose analysis (no send)'}</option>{options.map(action=><option key={action.id} value={action.id}>{hr?action.hr:action.en}</option>)}</select></label>;
}
function WarehouseResult({evidence,hr,detail,preparePage,prepareRefresh,prepareFirst,preparePriority,preparePlanning}:{evidence:WarehouseEvidence;hr:boolean;detail?:DetailActions;preparePage?:(page:number)=>void;prepareRefresh?:()=>void;prepareFirst?:()=>void;preparePriority?:(page:number,priority:string)=>void;preparePlanning?:(page:number,include:boolean)=>void}){
 const tr=(en:string,cro:string)=>hr?cro:en;
 const priorities:Record<string,string>={reservation_deficit:tr('Negative available balance','Negativna raspoloživa zaliha'),remaining_gap:tr('Gap remains even with inbound','Manjak ostaje i uz isporuke'),uncertain_inbound:tr('Inbound units uncertain','Neusporedive jedinice isporuke'),conditional_coverage:tr('Conditionally covered by inbound','Uvjetno pokriveno isporukama'),at_minimum:tr('No current minimum gap','Bez trenutačnog manjka do minimuma')};
 return <div><p><strong>{tr('Warehouse minimum-gap analysis','Analiza manjka cijelog skladišta')}</strong> · {evidence.storage_location_name} · {evidence.as_of}</p>
 {evidence.filter&&<p>{tr('Page only','Samo stranica')} {evidence.filter.page} · {tr('Product search','Pretraga proizvoda')}: {evidence.filter.search||tr('All','Svi')} · {evidence.has_more?(evidence.filter.page===1000?tr('More positions exist; page limit reached. Narrow product search.','Postoje dodatne pozicije; dosegnuta granica stranica. Suzi pretragu proizvoda.'):tr('More pages available','Postoje sljedeće stranice')):tr('No further page at time of read','Nema sljedeće stranice u trenutku čitanja')}</p>}
 {evidence.filter&&preparePage&&detail&&<div>{prepareRefresh&&Number.isInteger(evidence.filter.page)&&evidence.filter.page>=1&&evidence.filter.page<=1000&&<button type="button" disabled={detail.disabled} onClick={prepareRefresh}>{tr('Prepare fresh read of this warehouse page','Pripremi novo čitanje ove stranice skladišta')}</button>}{evidence.filter.page>1&&<button type="button" disabled={detail.disabled} onClick={()=>preparePage(evidence.filter!.page-1)}>{tr('Prepare previous result page','Pripremi prethodnu stranicu rezultata')}</button>}{evidence.has_more&&evidence.filter.page<1000&&<button type="button" disabled={detail.disabled} onClick={()=>preparePage(evidence.filter!.page+1)}>{tr('Prepare next result page','Pripremi sljedeću stranicu rezultata')}</button>}</div>}
 {evidence.filter&&detail&&Number.isInteger(evidence.filter.page)&&evidence.filter.page>=1&&evidence.filter.page<=1000&&<div>
   {prepareFirst&&evidence.filter.page>2&&<button type="button" disabled={detail.disabled} onClick={prepareFirst}>{tr('Prepare first warehouse page','Pripremi prvu stranicu skladišta')}</button>}
   {preparePriority&&<label>{tr('Prepare another priority on this page','Pripremi drugi prioritet na ovoj stranici')}<select aria-label={tr('Prepare another priority on this page','Pripremi drugi prioritet na ovoj stranici')} value={evidence.filter.priority??''} disabled={detail.disabled} onChange={event=>preparePriority(evidence.filter!.page,event.target.value)}><option value="">{tr('All priorities','Svi prioriteti')}</option>{Object.entries(priorities).map(([key,title])=><option key={key} value={key}>{title} ({evidence.counts[key]??0})</option>)}</select></label>}
   {preparePlanning&&<button type="button" disabled={detail.disabled} onClick={()=>preparePlanning(evidence.filter!.page,!evidence.filter!.include_planning)}>{evidence.filter.include_planning?tr('Prepare read without saved plan','Pripremi čitanje bez spremljenog plana'):tr('Prepare read with saved plan','Pripremi čitanje sa spremljenim planom')}</button>}
 </div>}
 {evidence.filter&&<small>{tr('Independent live page, not a warehouse-wide snapshot. Priority only changes displayed rows. Do not combine page totals into a whole-warehouse result.','Neovisno aktualno čitanje stranice, ne presjek cijelog skladišta. Prioritet mijenja samo prikazane retke. Ne zbrajaj stranice u rezultat cijelog skladišta.')}</small>}
 <p>{tr('Existing positions evaluated','Analizirane postojeće pozicije')}: {evidence.positions_evaluated}/{evidence.position_limit} · {tr('Assigned open lines','Dodijeljene otvorene stavke')}: {evidence.inbound_rows}/{evidence.inbound_limit}</p>
 <small>{tr('Complete within limits for existing recorded positions only. Priorities are threshold scenarios, not formal purchase recommendations. No cross-unit totals, orders, consumption forecasts or guarantee of arrival.','Potpuna analiza unutar granica samo za postojeće evidentirane pozicije. Prioriteti su scenariji prema minimumu, ne formalne preporuke nabave. Bez zbrojeva različitih jedinica, narudžbenica, prognoze potrošnje ili jamstva dolaska.')}</small>
 {evidence.filter?.priority&&<p>{tr('Displayed priority (counts and saved evidence cover the full page)','Prikazani prioritet (brojevi i spremljeni podaci obuhvaćaju cijelu stranicu)')}: {priorities[evidence.filter.priority]}</p>}
 {Object.entries(priorities).filter(([key])=>!evidence.filter?.priority||evidence.filter.priority===key).map(([key,title])=><div key={key}><p><strong>{title}: {evidence.counts[key]??0}</strong></p>{evidence.rows.filter(row=>row.priority===key).map(row=><div key={row.product_id}><p><strong>{row.product_name}</strong> · {row.unit}<br/>{tr('On hand','Na zalihi')}: {row.quantity_on_hand} · {tr('Reserved','Rezervirano')}: {row.reserved_quantity} · {tr('Planning free','Raspoloživo za planiranje')}: {row.planning_free_quantity} · {tr('Minimum','Minimum')}: {row.effective_min_quantity}<br/>{tr('Gap now','Manjak sada')}: {row.minimum_gap_now} · {tr('Known assigned inbound','Poznate dodijeljene isporuke')}: {row.incomparable_inbound_rows>0&&row.incomparable_inbound_rows===row.open_rows?tr('Unknown','Nepoznato'):row.known_location_open_inbound??tr('Unknown','Nepoznato')} · {tr('Conditional gap','Uvjetni manjak')}: {row.minimum_gap_if_inbound_arrives??tr('Unknown / incomparable','Nepoznato / neusporedivo')}<br/>{tr('Late / undated lines','Zakašnjele / nedatirane stavke')}: {row.overdue_rows} / {row.undated_open_rows} · {tr('Incomparable lines','Neusporedive stavke')}: {row.incomparable_inbound_rows}<br/>{stockAgentProductLink(row.product_id)&&<Link to={stockAgentProductLink(row.product_id)!}>{tr('Open product stock','Otvori zalihu proizvoda')}</Link>}</p><ResultDetailSelect productId={row.product_id} productName={row.product_name} hr={hr} detail={detail}/>{detail?.operations.includes('read_shipment_lines')&&exactDetailId(row.product_id)&&Array.from(new Set(row.contributors.map(c=>c.supplier_id).filter(exactDetailId))).map(id=><button key={id} type="button" disabled={detail.disabled} onClick={()=>{if(exactDetailId(row.product_id))detail.prepare(row.product_id,'read_shipment_lines',id);}}>{tr('Analyze inbound supplier ID: ','Analiziraj ID dobavljača isporuke: ')}{id}</button>)}</div>)}</div>)}
 {evidence.filter?.include_planning&&hasPermission(TENANT_PERMISSIONS.INSIGHTS_READ)&&<div><p><strong>{tr('Saved planning snapshot (not live recommendation)','Spremljeni presjek plana (nije aktualna preporuka)')}</strong></p>{evidence.saved_planning?<><p>{evidence.saved_planning.created_at} · {evidence.saved_planning.status} · <Link to={'/replenishment-planning?run_id='+encodeURIComponent(evidence.saved_planning.run_id)}>{tr('Open saved plan','Otvori spremljeni plan')}</Link></p>{evidence.saved_planning.items.length===0&&<p>{tr('No matching plan items on this page','Nema stavki plana na ovoj stranici')}</p>}{evidence.saved_planning.items.filter(item=>!evidence.filter?.priority||evidence.rows.some(row=>row.product_id===item.product_id&&row.priority===evidence.filter?.priority)).map(item=><p key={item.id}>{evidence.rows.find(row=>row.product_id===item.product_id)?.product_name} · {item.decision_status}<br/>{tr('Recommended purchase','Preporučena nabava')}: {item.recommended_purchase_quantity??tr('Unknown','Nepoznato')} {item.unit} · {tr('Final purchase','Konačna nabava')}: {item.final_purchase_quantity??tr('Unknown','Nepoznato')} {item.unit} · {tr('Transfer covered','Pokriće transferom')}: {item.transfer_covered_quantity??tr('Unknown','Nepoznato')} {item.unit}</p>)}</>:<p>{tr('No saved plan found','Nije pronađen spremljeni plan')}</p>}</div>}
 {hasPermission(TENANT_PERMISSIONS.INSIGHTS_READ)&&<p><Link to="/replenishment-planning">{tr('Open existing replenishment planning (separate governed recommendations)','Otvori postojeće planiranje nabave (zasebne poslovne preporuke)')}</Link></p>}
 </div>;
}
function ReplenishmentResult({evidence,hr,detail,source}:{source?:SourceOpen;evidence:ReplenishmentEvidence;hr:boolean;detail?:DetailActions}){
 const tr=(en:string,cro:string)=>hr?cro:en;const {stock,summary}=evidence;const unit=stock.unit;const unknown=tr('Unknown / incomparable','Nepoznato / neusporedivo');
 return <div><p><strong>{tr('Replenishment need','Potreba za nabavom')}</strong> · {stock.product_name} · {stock.storage_location_name} · {evidence.as_of}</p>
 <p>{tr('On hand','Na zalihi')}: {stock.quantity_on_hand} {unit} · {tr('Reserved','Rezervirano')}: {stock.reserved_quantity} {unit}<br/>{tr('Recorded free','Evidentirano raspoloživo')}: {stock.projected_free_quantity} {unit} · {tr('Usable free','Upotrebljivo raspoloživo')}: {stock.usable_free_quantity} {unit}<br/>{tr('Conservative free for planning (lower of the two)','Konzervativno raspoloživo za planiranje (niža od dvije količine)')}: {summary.planning_free_quantity} {unit} · {tr('Configured minimum','Postavljeni minimum')}: {stock.effective_min_quantity} {unit}</p>
 <p><strong>{tr('Minimum gap now','Manjak do minimuma sada')}: {summary.minimum_gap_now} {unit}</strong><br/>{tr('Known assigned open inbound','Poznate dodijeljene otvorene isporuke')}: {summary.incomparable_inbound_rows>0&&summary.incomparable_inbound_rows===evidence.inbound.rows.length?unknown:summary.known_location_open_inbound??unknown} {unit}<br/>{tr('Conditional gap if inbound arrives','Uvjetni manjak ako isporuke stignu')}: {summary.minimum_gap_if_inbound_arrives===null?unknown:`${summary.minimum_gap_if_inbound_arrives} ${unit}`} · {tr('Incomparable shipment rows','Neusporedive stavke pošiljki')}: {summary.incomparable_inbound_rows}</p>
 <p>{tr('Organization-wide known approved remaining commitment (not added to warehouse inbound)','Poznata preostala odobrena obveza organizacije (ne pribraja se isporukama skladišta)')}: {summary.organization_incomparable_order_rows>0&&summary.organization_incomparable_order_rows===evidence.orders.rows.length?unknown:summary.organization_known_approved_commitment??unknown} {unit} · {tr('Incomparable order rows','Neusporedive stavke narudžbenica')}: {summary.organization_incomparable_order_rows}</p>
 <small>{tr('Threshold scenario, not a forecast or a purchase instruction. Arrival and usability are not guaranteed. Order commitments may overlap shipments.','Scenarij prema minimumu, ne prognoza ni nalog za nabavu. Dolazak i upotrebljivost nisu zajamčeni. Obveze narudžbenica mogu se preklapati s pošiljkama.')}</small>
 {stockAgentProductLink(stock.product_id)&&<p><Link to={stockAgentProductLink(stock.product_id)!}>{tr('Open product stock','Otvori zalihu proizvoda')}</Link></p>}
 <ResultDetailSelect productId={stock.product_id} productName={stock.product_name} hr={hr} detail={detail}/><ShipmentResult source={source} evidence={evidence.inbound} hr={hr} detail={detail} productId={stock.product_id}/><PurchaseOrderResult source={source} evidence={evidence.orders} hr={hr}/></div>;
}
function PurchaseOrderResult({evidence,hr,detail,productId,source}:{source?:SourceOpen;evidence:PurchaseOrderEvidence;hr:boolean;detail?:DetailActions;productId?:string|null}){
 const tr=(en:string,cro:string)=>hr?cro:en;
 const unknown=tr('Unknown / incomparable','Nepoznato / neusporedivo');
 const statuses:Record<string,string>={draft:tr('Draft','Nacrt'),submitted:tr('Submitted','Podnesena'),approved:tr('Approved','Odobrena'),completed:tr('Completed','Završena'),cancelled:tr('Cancelled','Otkazana'),open:tr('Open headers','Otvorene'),all:tr('All','Sve'),overdue:tr('Overdue or uncertain','Zakašnjele ili nepotvrđene')};
 const uuid=(id:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
 return <div><p><strong>{tr('Organization-wide purchase order lines','Stavke narudžbenica na razini organizacije')}</strong> · {evidence.product_name} · {evidence.summary.matched_rows}/{evidence.limit}</p>
 <p>{tr('Reference date','Referentni datum')}: {evidence.filter.as_of} · {statuses[evidence.filter.status]} · {evidence.filter.supplier_id?(evidence.rows[0]?.supplier_name||evidence.filter.supplier_id):tr('All suppliers','Svi dobavljači')} · {evidence.filter.from_date||'—'} / {evidence.filter.through_date||'—'}</p>
 <p>{tr('Known-unit / comparable-balance subtotals only; unknown balances excluded, not zero. Current recorded state; header expected date only.','Međuzbrojevi samo poznatih jedinica / usporedivih količina; nepoznati ostaci isključeni, nisu nula. Trenutno evidentirano stanje; samo očekivani datum iz zaglavlja.')}</p>
 <p>{tr('Unknown balances','Nepoznati ostaci')}: {evidence.summary.unknown_balance_rows} · {tr('Overdue uncertain','Nepotvrđeno zakašnjenje')}: {evidence.summary.overdue_unknown_rows}</p>
 {evidence.summary.by_unit.map(g=>{
   // Historical turns may have zero-initialized aggregates with no known lines.
   const known=evidence.rows.some(r=>r.unit===g.unit&&validRecordedDecimal(r.remaining)&&validRecordedDecimal(r.received));
   return <p key={g.unit}>{g.unit}: {tr('Ordered','Naručeno')} {g.ordered} · {tr('Known received','Poznato zaprimljeno')} {known?g.known_received??unknown:unknown} · {tr('Known remaining','Poznato preostalo')} {known?g.known_remaining??unknown:unknown} · {tr('Known approved commitment','Poznata odobrena obveza')} {known?g.known_open_commitment??unknown:unknown} · {tr('Unknown balances','Nepoznati ostaci')} {g.unknown_balance_rows}</p>;})}
 {!evidence.rows.length&&<p>{tr('No matching order lines.','Nema odgovarajućih stavki narudžbenica.')}</p>}
 {commercialSupplierActions(evidence.rows,detail,productId,'read_purchase_order_lines',hr)}
 {evidence.rows.map(row=><div key={row.id}><p><strong>{row.po_number}</strong> · {row.supplier_name} · {statuses[row.status]} · {row.expected_date||tr('No expected date','Bez očekivanog datuma')} · {row.overdue===true?tr('Overdue','Zakašnjela'):row.overdue===null?tr('Overdue uncertain','Nepotvrđeno zakašnjenje'):''}<br/>{tr('Ordered','Naručeno')}: {row.ordered} {row.unit??unknown} · {tr('Received','Zaprimljeno')}: {row.received??unknown} · {tr('Remaining','Preostalo')}: {row.remaining??unknown} · {tr('Approved open commitment','Odobrena otvorena obveza')}: {row.open_commitment??unknown}<br/>{uuid(row.purchase_order_id)&&(source?<button type="button" data-open-source="order" onClick={()=>source('order',row.id,row.purchase_order_id)}>{tr('Open purchase order','Otvori narudžbenicu')}</button>:<Link to={documentPath('order',row.purchase_order_id,row.id)}>{tr('Open purchase order','Otvori narudžbenicu')}</Link>)}</p>
 {row.links.map(l=><p key={l.id}>{/[1-9]/.test(l.received)?tr('Linked receipt','Povezani primitak'):tr('Linked shipment without a recorded receipt','Povezana isporuka bez evidentiranog primitka')}: {l.received} {l.unit??unknown} · {l.storage_location_name??tr('Unassigned location','Nedodijeljena lokacija')} · {uuid(l.shipment_id)&&(source?<button type="button" data-open-source="receipt" onClick={()=>source('receipt',l.id,l.shipment_id)}>{tr('Open shipment','Otvori pošiljku')}</button>:<Link to={documentPath('receipt',l.shipment_id,l.id)}>{tr('Open shipment','Otvori pošiljku')}</Link>)}</p>)}</div>)}
 </div>;
}

function TransferResult({evidence,hr,source}:{source?:SourceOpen;evidence:TransferEvidence;hr:boolean}){
 const tr=(en:string,cro:string)=>hr?cro:en;
 const direction=(v:string)=>v==='incoming'?tr('Incoming','Dolazni'):tr('Outgoing','Odlazni');
 const status=(v:string)=>v==='draft'?tr('Draft','Nacrt'):v==='executed'?tr('Executed','Izvršen'):tr('Cancelled','Otkazan');
 const unit=(v:string|null)=>v??tr('Unknown unit','Nepoznata jedinica');
 const loc=(name:string|null,id:string)=>name??id;
 return <div><p><strong>{tr('Recorded transfers','Evidentirani transferi')}</strong> · {evidence.stock.product_name} · {evidence.stock.storage_location_name}</p>
 <p>{tr('Current planning free stock','Trenutno raspoloživo za planiranje')}: {evidence.stock.planning_free_quantity} {evidence.stock.unit}<br/>{tr('Minimum gap now','Trenutni manjak do minimuma')}: {evidence.stock.minimum_gap_now} {evidence.stock.unit}</p>
 <p>{tr('Executed transfers are already reflected in stock. Drafts are not committed supply; cancelled transfers are not supply. Saved planning proposals are separate. No transfer quantities are added to or subtracted from the current gap.','Izvršeni transferi već su u zalihi. Nacrti nisu potvrđena isporuka; otkazani transferi nisu isporuka. Spremljeni prijedlozi planiranja su odvojeni. Količine transfera ne pribrajaju se niti oduzimaju od trenutnog manjka.')}</p>
 <p>{tr('Matching lines','Odgovarajuće stavke')}: {evidence.summary.matched_rows} · {tr('Unknown unit lines','Stavke nepoznate jedinice')}: {evidence.summary.unknown_unit_rows}</p>
 {evidence.summary.groups.map(g=><p key={`${g.direction}:${g.status}:${g.unit}`}>{direction(g.direction)} · {status(g.status)}: {g.quantity} {g.unit} ({g.rows})</p>)}
 {evidence.rows.map(r=><p key={r.id}>{direction(r.direction)} · {status(r.status)} · {r.quantity} {unit(r.unit)}<br/>{loc(r.from_location_name,r.from_storage_location_id)} → {loc(r.to_location_name,r.to_storage_location_id)}<br/>{tr('Created','Kreiran')}: {r.created_at.slice(0,10)}{r.executed_at&&<> · {tr('Executed','Izvršen')}: {r.executed_at.slice(0,10)}</>}{r.cancelled_at&&<> · {tr('Cancelled','Otkazan')}: {r.cancelled_at.slice(0,10)}</>}<br/>{source?<button type="button" data-open-source="transfer" onClick={()=>source('transfer',r.id,r.transfer_id)}>{tr('Open transfer','Otvori transfer')}</button>:<Link to={documentPath('transfer',r.transfer_id,r.id)}>{tr('Open transfer','Otvori transfer')}</Link>}</p>)}
 </div>;
}

function CatalogResult({evidence,hr,detail}:{evidence:CatalogEvidence;hr:boolean;detail?:DetailActions}){
 const tr=(en:string,cro:string)=>hr?cro:en;
 return <div><p><strong>{tr('Product and supplier catalog','Katalog proizvoda i dobavljača')}</strong> · {evidence.product.name} · {evidence.product.sku??'—'} · {evidence.product.unit} · {evidence.product.category??'—'}</p>
 {evidence.stock?<p>{evidence.stock.storage_location_name} · {tr('Current planning free stock','Trenutno raspoloživo za planiranje')}: {evidence.stock.planning_free_quantity} {evidence.stock.unit} · {tr('Minimum gap now','Trenutni manjak do minimuma')}: {evidence.stock.minimum_gap_now} {evidence.stock.unit}</p>:<p>{tr('Catalog only: no stock location selected; stock not evaluated.','Samo katalog: lokacija nije odabrana; zaliha nije analizirana.')}</p>}
 <p>{tr('Related products (parent or direct variants)','Povezani proizvodi (roditelj ili izravne varijante)')}</p>
 {evidence.related_products.map(p=><p key={p.id}>{p.relation==='parent'?tr('Parent','Roditelj'):tr('Variant','Varijanta')} · {p.name} · {p.sku??'—'} · {p.unit}{!evidence.stock&&detail?.operations.includes('read_product_procurement_context')&&exactDetailId(p.id)&&p.id!==evidence.product.id&&<><br/><button type="button" disabled={detail.disabled} onClick={()=>detail.prepare(p.id,'read_product_procurement_context')}>{tr('Analyze related catalog product','Analiziraj povezani proizvod kataloga')}</button></>}</p>)}
 <Link to="/products">{tr('Open products','Otvori proizvode')}</Link>
 <p>{tr('Recorded supplier catalog for selected product only','Evidentirani katalog dobavljača samo odabranog proizvoda')}</p>
 {evidence.supplier_catalog.map(r=><p key={r.id}><Link to={`/suppliers?supplier_id=${encodeURIComponent(r.supplier_id)}`}>{r.supplier_name}</Link> · {r.active?tr('Active','Aktivan'):tr('Inactive','Neaktivan')}{r.preferred&&r.active?` · ${tr('Preferred','Preferiran')}`:''} · {tr('Configured lead time (days)','Postavljeni rok (dani)')}: {r.lead_time_days} · {tr('Configured minimum order quantity','Postavljena minimalna količina narudžbe')}: {r.min_order_quantity}{detail?.operations.includes(evidence.stock?'read_shipment_lines':'read_purchase_order_lines')&&exactDetailId(r.supplier_id)&&<><br/><button type="button" disabled={detail.disabled} onClick={()=>detail.prepare(evidence.product.id,evidence.stock?'read_shipment_lines':'read_purchase_order_lines',r.supplier_id)}>{evidence.stock?tr('Analyze shipments from this supplier','Analiziraj pošiljke ovog dobavljača'):tr('Analyze orders from this supplier','Analiziraj narudžbenice ovog dobavljača')}</button></>}</p>)}
 {evidence.legacy_supplier&&<p>{tr('Legacy supplier','Stari dobavljač')}: <Link to={`/suppliers?supplier_id=${encodeURIComponent(evidence.legacy_supplier.supplier_id)}`}>{evidence.legacy_supplier.supplier_name}</Link> · {evidence.legacy_supplier.allowed?tr('Allowed relationship','Dopuštena veza'):tr('Not allowed by catalog rules','Nije dopušteno prema pravilima kataloga')}</p>}
 <p>{tr('Catalog settings are not purchase commitments or supplier performance. No supplier inheritance or purchase recommendation. Use the existing order and shipment modes for actual records.','Postavke kataloga nisu obveze nabave ni uspješnost dobavljača. Nema nasljeđivanja dobavljača ni preporuke nabave. Za stvarne zapise koristi postojeće operacije narudžbenica i pošiljki.')}</p>
 </div>;
}

const OPERATIONAL_COLUMNS:Record<string,string[]>={current_stock:['unit','quantity','reserved','usable_free','minimum'],shipment_totals:['unit','ordered','received','open_quantity','overdue_quantity'],linked_receipts:['po_number','supplier_name','storage_location_name','unit','received'],order_totals:['unit','ordered','known_received','known_remaining','known_open_commitment','unknown_balance_rows'],movement_totals:['unit','unit_source','inbound','outbound','net'],transfer_totals:['direction','status','unit','quantity','rows'],movements:['created_at','movement_kind','change','unit','unit_source'],shipments:['supplier_name','status','delivery_date','ordered','received','open_quantity','unit'],transfers:['created_at','direction','status','from_location_name','to_location_name','quantity','unit'],orders:['po_number','supplier_name','status','expected_date','ordered','received','remaining','open_commitment','unit'],product:['name','sku','unit','category'],related_products:['name','sku','unit','relation'],suppliers:['supplier_name','active','preferred','lead_time_days','min_order_quantity'],legacy_supplier:['supplier_name','allowed','source'],warehouse:['product_name','unit','planning_free_quantity','minimum_gap_now','known_location_open_inbound','minimum_gap_if_inbound_arrives','priority']};
const OPERATIONAL_KINDS:Record<string,string[]>={stock_activity:['current_stock','movements','movement_totals','transfers','transfer_totals','shipments','shipment_totals'],movement_and_transfers:['movements','movement_totals','transfers','transfer_totals'],read_stock_movements:['movements'],read_shipment_lines:['shipments'],read_stock_transfers:['transfers'],read_purchase_order_lines:['orders'],read_product_procurement_context:['product','related_products','suppliers','legacy_supplier'],read_warehouse_replenishment:['warehouse'],catalog_and_orders:['product','related_products','suppliers','legacy_supplier','orders']};
const operationalUUID=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
function validOperationalTransferIdentity(s:OperationalSection):boolean{
  if(!Object.hasOwn(s,'transfer_identity'))return true; // Older API responses remain readable, but cannot establish a pair.
  const t=s.transfer_identity;
  if(s.kind!=='transfers'||!t||!operationalUUID(t.product_id)||!operationalUUID(t.storage_location_id)||!Array.isArray(t.lines)||t.lines.length!==s.rows.length)return false;
  const unique=new Set<string>();
  return t.lines.every((l,i)=>{
    if(!l||![l.line_id,l.transfer_id,l.from_storage_location_id,l.to_storage_location_id].every(operationalUUID)||l.from_storage_location_id===l.to_storage_location_id||unique.has(l.line_id))return false;
    unique.add(l.line_id);
    return s.rows[i][1]==='outgoing'?l.from_storage_location_id===t.storage_location_id:s.rows[i][1]==='incoming'&&l.to_storage_location_id===t.storage_location_id;
  });
}
// Cross-check both observed legs of every transfer between selected locations.
// This detects contradictory observations even in a shared business snapshot.
function consistentWarehouseTransferObservations(answers:OperationalAnswer[]):boolean{
  if(answers.some(a=>a.status!=='ok'))return false;
  const sections=answers.map(a=>a.status==='ok'?a.sections.find(s=>s.kind==='transfers'):undefined);
  const identities=sections.map(s=>s?.transfer_identity);
  if(identities.every(t=>!t))return true; // legacy: no exact pair details will be displayed
  if(!identities.every(Boolean)||new Set(identities.map(t=>t?.product_id)).size!==1||new Set(identities.map(t=>t?.storage_location_id)).size!==identities.length)return false;
  const byLocation=new Map(identities.map((t,i)=>[t!.storage_location_id,sections[i]!]));
  for(const s of byLocation.values()){
    const t=s.transfer_identity!;
    for(const [i,l] of t.lines.entries()){
      const row=s.rows[i],other=byLocation.get(row[1]==='outgoing'?l.to_storage_location_id:l.from_storage_location_id);
      if(!other)continue; // external to explicitly selected locations
      const j=other.transfer_identity!.lines.findIndex(x=>x.line_id===l.line_id);
      if(j<0)return false;
      const counterpart=other.transfer_identity!.lines[j],otherRow=other.rows[j];
      if(l.transfer_id!==counterpart.transfer_id||l.from_storage_location_id!==counterpart.from_storage_location_id||l.to_storage_location_id!==counterpart.to_storage_location_id||row[1]===otherRow[1]||row[0]!==otherRow[0]||row[2]!==otherRow[2]||row[3]!==otherRow[3]||row[4]!==otherRow[4]||row[6]!==otherRow[6]||!validRecordedDecimal(row[5])||!validRecordedDecimal(otherRow[5])||recordedDelta(row[5],otherRow[5])!=='0')return false;
    }
  }
  return true;
}
// Confirm a complete commercial response against the reviewed filter, its
// visible details and recorded units. A shipment's scheduled date and quantity
// are never evidence of receipt. Only positive cumulative links prove receipts.
function consistentCommercialRows(sections:OperationalSection[],filter:NonNullable<OperationalAnswer['commercial']>,shipment:boolean):boolean{
  const lines=sections.find(s=>s.kind===(shipment?'shipments':'orders'));
  const totals=sections.find(s=>s.kind===(shipment?'shipment_totals':'order_totals'));
  const receipts=sections.find(s=>s.kind==='linked_receipts');
  if(!lines||!totals||!shipment&&!receipts||totals.matched_rows!==lines.rows.length)return false;
  const text=(x:unknown):x is string=>typeof x==='string'&&!!x.trim()&&x.length<=512;
  const amount=(x:unknown):x is string=>validRecordedDecimal(x)&&!x.startsWith('-');
  const equal=(a:string,b:unknown)=>amount(b)&&recordedDelta(a,b)==='0';
  const add=(a:string,b:string)=>recordedDelta('-'+a,b).replace(/^\+/,'');
  const gap=(ordered:string,received:string)=>{const d=recordedDelta(received,ordered);return d.startsWith('+')?d.slice(1):'0';};
  const key=(a:string,b:string)=>JSON.stringify([a,b]);
  const links=new Map<string, {value:string;unit:string|null}[]>();
  for(const [po,supplier,location,unit,received] of receipts?.rows??[]){
    if(!text(po)||!text(supplier)||location!==null&&!text(location)||unit!==null&&!text(unit)||!amount(received)||equal('0',received))return false;
    const k=key(po,supplier),list=links.get(k)??[];
    list.push({value:received,unit});links.set(k,list);
  }
  const groups=new Map<string,{sums:string[];known:number;unknown:number}>();
  let unknownUnits=0;
  for(const row of lines.rows){
    const [supplier,status,date,ordered,received,remaining]=shipment?row:row.slice(1);
    const unit=row[shipment?6:8];
    if(!text(supplier)||!text(status)||!amount(ordered)||unit!==null&&!text(unit)||
        filter.supplier&&supplier.trim().toLowerCase()!==filter.supplier.trim().toLowerCase()||
        date!==null&&(!text(date)||!shipmentDateValid(date))||
        filter.from_date&&(!text(date)||date<filter.from_date||date>filter.through_date!)||
        !['open','overdue','all'].includes(filter.status)&&status!==filter.status)return false;
    const late=typeof date==='string'&&date<filter.as_of;
    if(filter.status==='overdue'&&!late)return false;
    const g=unit===null?null:groups.get(unit)??{sums:['0','0','0','0'],known:0,unknown:0};
    if(unit!==null&&g)groups.set(unit,g);else unknownUnits++;
    if(g)g.sums[0]=add(g.sums[0],ordered);
    if(shipment){
      if(!['pending','partial','received'].includes(status)||!amount(received)||!amount(remaining)||
          !equal(status==='received'?'0':gap(ordered,received),remaining)||
          ['open','overdue'].includes(filter.status)&&equal('0',remaining))return false;
      if(g){g.known++;g.sums[1]=add(g.sums[1],received);g.sums[2]=add(g.sums[2],remaining);if(late)g.sums[3]=add(g.sums[3],remaining);}
    }else{
      const po=row[0],commitment=row[7];
      if(!text(po)||!['draft','submitted','approved','completed','cancelled'].includes(status)||
          filter.status==='open'&&!['draft','submitted','approved'].includes(status)||
          filter.status==='overdue'&&(status!=='approved'||equal('0',commitment)))return false;
      const k=key(po,supplier),linked=links.get(k)??[];links.delete(k);
      if(received===null||remaining===null){
        if(received!==null||remaining!==null||(status==='approved'?commitment!==null:!equal('0',commitment)))return false;
        if(g)g.unknown++;
        continue;
      }
      if(!g||!amount(received)||!amount(remaining)||!amount(commitment)||
          linked.some(l=>l.unit!==unit)||!equal(linked.reduce((n,l)=>add(n,l.value),'0'),received)||
          !equal(gap(ordered,received),remaining)||!equal(status==='approved'?remaining:'0',commitment))return false;
      g.known++;g.sums[1]=add(g.sums[1],received);g.sums[2]=add(g.sums[2],remaining);g.sums[3]=add(g.sums[3],commitment);
    }
  }
  if(links.size||totals.unknown_unit_rows!==unknownUnits||groups.size!==totals.rows.length)return false;
  for(const [unit,...values] of totals.rows){
    if(!text(unit))return false;
    const g=groups.get(unit);if(!g||!shipment&&g.unknown!==values[4])return false;
    if(!g.sums.every((v,i)=>i===0||g.known?equal(v,values[i]):values[i]===null))return false;
    groups.delete(unit);
  }
  return !groups.size;
}
function validOperationalAnswer(value:OperationalAnswer,operation:string,history?:HistoryFilter,commercial?:CommercialFilter):boolean{
  if(!value||value.scope!=='natural_operational_read'||value.operation!==operation||!Object.hasOwn(OPERATIONAL_KINDS,operation))return false;
  if(history){const h=value.history;if(!h||!shipmentDateValid(h.as_of)||!validMovementRange(h.start_date,h.end_date_exclusive)||h.direction!==(history.direction??'all')||h.status!==(history.status??'all'))return false;
    const expected=history.period==='fixed'?{from:history.start_date,endExclusive:history.end_date_exclusive}:stockAgentRelativeRange(history.period,h.as_of);if(!expected||expected.from!==h.start_date||expected.endExclusive!==h.end_date_exclusive)return false;
  }else if(value.history||['movement_and_transfers','stock_activity'].includes(operation))return false;
  if(commercial){const c=value.commercial;if(!c||c.status!==commercial.commercial_status||c.supplier!==commercial.supplier||!shipmentDateValid(c.as_of)||!!c.from_date!==!!c.through_date||c.from_date!==undefined&&(!shipmentDateValid(c.from_date)||!shipmentDateValid(c.through_date!)||c.from_date>c.through_date!)||commercial.commercial_period==='all'&&c.from_date!==undefined||commercial.commercial_period==='fixed'&&(c.from_date!==commercial.from_date||c.through_date!==commercial.through_date))return false;
    if(commercial.commercial_period!=='all'&&commercial.commercial_period!=='fixed'){const relative=stockAgentRelativeRange(commercial.commercial_period as Parameters<typeof stockAgentRelativeRange>[0],c.as_of);if(relative){if(c.from_date!==relative.from||c.through_date!==relative.through)return false;}else{const d=new Date(c.as_of+'T00:00:00Z'),end=new Date(d),start=new Date(d);if(commercial.commercial_period==='week_end')end.setUTCDate(end.getUTCDate()+(7-end.getUTCDay())%7);else if(commercial.commercial_period==='next_week'){start.setUTCDate(start.getUTCDate()+(7-start.getUTCDay())%7+1);end.setTime(start.getTime());end.setUTCDate(end.getUTCDate()+6);}else if(commercial.commercial_period==='month_end'){end.setUTCMonth(end.getUTCMonth()+1,0);}else return false;if(c.from_date!==start.toISOString().slice(0,10)||c.through_date!==end.toISOString().slice(0,10))return false;}}
  }else if(value.commercial)return false;
  if(value.status!=='ok')return ['not_found','ambiguous_product','ambiguous_location','location_required','too_many_locations',...(commercial?['not_found_product','not_found_location','not_found_supplier','ambiguous_supplier','too_many_records']:[]),...(history?['not_found_product','not_found_location','too_many_records','position_missing']:[])].includes(value.status)&&!Object.hasOwn(value,'sections');
  const text=(x:unknown)=>typeof x==='string'&&x.length>0&&x.length<=512;
  const validCell=(x:unknown)=>x===null||typeof x==='boolean'||typeof x==='number'&&Number.isSafeInteger(x)||typeof x==='string'&&x.length<=512;
  if(!/^\d{4}-\d{2}-\d{2}$/u.test(value.as_of)||!(value.product===null||text(value.product))||!(value.location===null||text(value.location))||!Array.isArray(value.sections)||value.sections.length>(operation==='stock_activity'?7:5))return false;
  const kinds=commercial?(operation==='read_shipment_lines'?['shipments','shipment_totals']:operation==='read_purchase_order_lines'?['orders','linked_receipts','order_totals']:['product','suppliers','orders','linked_receipts','order_totals']):history?['movement_and_transfers','stock_activity'].includes(operation)?OPERATIONAL_KINDS[operation]:operation==='read_stock_movements'?['movements','movement_totals']:['transfers','transfer_totals']:OPERATIONAL_KINDS[operation];
  if(!value.sections.every(s=>s&&kinds.includes(s.kind)&&Object.hasOwn(OPERATIONAL_COLUMNS,s.kind)&&Array.isArray(s.columns)&&s.columns.join('|')===OPERATIONAL_COLUMNS[s.kind].join('|')&&typeof s.truncated==='boolean'&&(s.location===null||text(s.location))&&Array.isArray(s.rows)&&s.rows.length<=50&&s.rows.every(r=>Array.isArray(r)&&r.length===s.columns.length&&r.every(validCell))))return false;
  if(!value.sections.every(validOperationalTransferIdentity))return false;
  if(!history&&value.sections.some(s=>Object.hasOwn(s,'consumption')))return false;
  if(commercial){
    const shipment=operation==='read_shipment_lines';
    return !!value.product&&value.as_of===value.commercial?.as_of&&
      (shipment?!!value.location:value.location===null)&&value.sections.length===kinds.length&&
      kinds.every(k=>value.sections.filter(s=>s.kind===k).length===1)&&
      value.sections.every(s=>s.location===value.location&&!s.truncated)&&
      consistentCommercialRows(value.sections,value.commercial,shipment);
  }
  if(history){
    if(value.as_of!==value.history?.as_of||!value.location||!value.product||value.sections.length!==kinds.length||!kinds.every(k=>value.sections.filter(s=>s.kind===k).length===1)||!value.sections.every(s=>s.location===value.location))return false;
    const movement=value.sections.find(s=>s.kind==='movements'),mt=value.sections.find(s=>s.kind==='movement_totals'),transfer=value.sections.find(s=>s.kind==='transfers'),tt=value.sections.find(s=>s.kind==='transfer_totals');
    const count=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
    if(mt&&(!movement||!count(mt.matched_rows)||mt.matched_rows>1000||movement.rows.length!==Math.min(mt.matched_rows,20)||movement.truncated!==(mt.matched_rows>20)||mt.truncated||mt.rows.length>mt.matched_rows||!!mt.rows.length!==!!mt.matched_rows||mt.rows.some(row=>!text(row[0])||!['historical_snapshot','current_catalog'].includes(String(row[1]))||!row.slice(2).every(validRecordedDecimal))||new Set(mt.rows.map(row=>JSON.stringify(row.slice(0,2)))).size!==mt.rows.length))return false;
    if(value.sections.some(s=>Object.hasOwn(s,'consumption')&&s.kind!=='movement_totals'))return false;
    if(mt&&Object.hasOwn(mt,'consumption')&&!validPeriodConsumption(mt,movement!))return false;
    if(tt&&(!transfer||!count(tt.matched_rows)||!count(tt.unknown_unit_rows)||tt.matched_rows!==transfer.rows.length||tt.unknown_unit_rows!==transfer.rows.filter(r=>r[6]===null).length||tt.truncated||transfer.truncated||tt.rows.some(r=>!['incoming','outgoing'].includes(String(r[0]))||!['draft','executed','cancelled'].includes(String(r[1]))||!text(r[2])||!validRecordedDecimal(r[3])||!count(r[4])||r[4]===0)||new Set(tt.rows.map(r=>JSON.stringify(r.slice(0,3)))).size!==tt.rows.length||tt.rows.reduce((n,r)=>n+Number(r[4]),0)+tt.unknown_unit_rows!==tt.matched_rows))return false;
    if(operation==='stock_activity'){
      const stock=value.sections.find(s=>s.kind==='current_stock'),ship=value.sections.find(s=>s.kind==='shipments'),totals=value.sections.find(s=>s.kind==='shipment_totals');
      if(!stock||!ship||!totals||stock.truncated||ship.truncated||totals.truncated||stock.rows.length!==1||!text(stock.rows[0][0])||!stock.rows[0].slice(1).every(validRecordedDecimal)||!ship.rows.every(r=>text(r[0])&&['pending','partial','received'].includes(String(r[1]))&&typeof r[2]==='string'&&shipmentDateValid(r[2])&&r[2]>=value.history!.start_date&&r[2]<value.history!.end_date_exclusive&&r.slice(3,6).every(validRecordedDecimal)&&(r[6]===null||text(r[6])))||totals.matched_rows!==ship.rows.length||totals.unknown_unit_rows!==ship.rows.filter(r=>r[6]===null).length||!totals.rows.every(r=>text(r[0])&&r.slice(1).every(validRecordedDecimal))||new Set(totals.rows.map(r=>r[0])).size!==totals.rows.length)return false;
    }
    return true;
  }
  if(operation==='catalog_and_orders'||operation==='read_product_procurement_context'){const expected=operation==='catalog_and_orders'?['product','related_products','suppliers','orders']:['product','related_products','suppliers'];return expected.every(k=>value.sections.filter(s=>s.kind===k).length===1)&&new Set(value.sections.map(s=>s.kind)).size===value.sections.length;}
  if(operation==='read_purchase_order_lines'||operation==='read_warehouse_replenishment'||operation==='read_stock_transfers')return value.sections.length===1;
  return new Set(value.sections.map(s=>s.location)).size===value.sections.length;
}
// Exact signed decimal validation; never aggregate historical and fallback units.
function validPeriodConsumption(total:OperationalSection,movement:OperationalSection):boolean{
  const c=total.consumption;
  const count=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0&&x<=1000;
  const nonnegative=(x:unknown):x is string=>validRecordedDecimal(x)&&!x.startsWith('-');
  if(!c||!count(c.matched_rows)||!count(c.unclassified_rows)||!count(c.inbound_rows)||!count(c.outbound_rows)||!count(c.no_change_rows)||c.matched_rows!==c.inbound_rows+c.outbound_rows+c.no_change_rows||c.matched_rows+c.unclassified_rows>total.matched_rows!||!Array.isArray(c.by_unit)||c.by_unit.length>50||c.by_unit.length>c.matched_rows||!!c.by_unit.length!==!!c.matched_rows)return false;
  const seen=new Set<string>();
  for(const g of c.by_unit){
    if(!g||typeof g.unit!=='string'||!g.unit.trim()||g.unit.length>512||!['historical_snapshot','current_catalog'].includes(g.unit_source)||!nonnegative(g.inbound)||!nonnegative(g.outbound)||!validRecordedDecimal(g.net))return false;
    const k=JSON.stringify([g.unit,g.unit_source]);const all=total.rows.find(r=>JSON.stringify(r.slice(0,2))===k);
    if(seen.has(k)||!all||!validRecordedDecimal(all[2])||!validRecordedDecimal(all[3])||!/^[-]?0(?:\.0+)?$/.test(recordedDelta(g.net,recordedDelta(g.outbound,g.inbound)))||recordedDelta(g.inbound,all[2]).startsWith('-')||recordedDelta(g.outbound,all[3]).startsWith('-'))return false;
    seen.add(k);
  }
  if(!count(c.reversal_rows)||!count(c.other_adjustment_rows)||c.matched_rows+c.unclassified_rows+c.reversal_rows+c.other_adjustment_rows>total.matched_rows!||!Array.isArray(c.reversal_by_unit)||c.reversal_by_unit.length>50||c.reversal_by_unit.length>c.reversal_rows||!!c.reversal_by_unit.length!==!!c.reversal_rows)return false;
  const reversalKeys=new Set<string>();
  for(const g of c.reversal_by_unit){
    if(!g||typeof g.unit!=='string'||!g.unit.trim()||g.unit.length>512||!['historical_snapshot','current_catalog'].includes(g.unit_source)||!nonnegative(g.quantity)||!/[1-9]/.test(g.quantity))return false;
    const k=JSON.stringify([g.unit,g.unit_source]),all=total.rows.find(r=>JSON.stringify(r.slice(0,2))===k),classified=c.by_unit.find(r=>r.unit===g.unit&&r.unit_source===g.unit_source);
    if(reversalKeys.has(k)||!all||!validRecordedDecimal(all[2])||recordedDelta(g.quantity,recordedDelta(classified?.inbound??'0',all[2])).startsWith('-'))return false;
    reversalKeys.add(k);
  }
  const adjustments=movement.rows.filter(r=>r[1]==='adjustment').length;
  if(adjustments>c.reversal_rows+c.other_adjustment_rows||!movement.truncated&&adjustments!==c.reversal_rows+c.other_adjustment_rows)return false;
  const visible=movement.rows.filter(r=>r[1]==='consumption');
  if(visible.some(r=>!validRecordedDecimal(r[2])))return false;
  const sign=(v:unknown)=>typeof v==='string'&&/[1-9]/.test(v)?v.startsWith('-')?-1:1:0;
  const counts=[visible.filter(r=>sign(r[2])>0).length,visible.filter(r=>sign(r[2])<0).length,visible.filter(r=>sign(r[2])===0).length,movement.rows.filter(r=>r[1]==='unclassified').length];
  const reported=[c.inbound_rows,c.outbound_rows,c.no_change_rows,c.unclassified_rows];
  if(counts.some((n,i)=>n>reported[i]||!movement.truncated&&n!==reported[i])||visible.some(r=>!seen.has(JSON.stringify(r.slice(3,5)))))return false;
  for(const g of c.by_unit){
    const details=visible.filter(r=>r[3]===g.unit&&r[4]===g.unit_source);
    if(!movement.truncated&&!details.length)return false;
    let incoming='0',outgoing='0';
    for(const r of details){const v=String(r[2]);if(v.startsWith('-'))outgoing=recordedDelta(v,outgoing).replace(/^\+/,'');else incoming=recordedDelta('-'+v,incoming).replace(/^\+/,'');}
    for(const [part,whole] of [[incoming,g.inbound],[outgoing,g.outbound]]){const diff=recordedDelta(part,whole);if(diff.startsWith('-')||!movement.truncated&&diff!=='0')return false;}
  }
  return true;
}
function validComparisonMinimum(value:Minimum,id:ActivitySnapshotReport['target_identity']){
  if(!value||value.product_id!==id.product_id||value.storage_location_id!==id.storage_location_id||
    typeof value.unit!=='string'||!value.unit.trim()||value.unit.length>512||
    ![value.usable,value.minimum,value.shortage].every(validRecordedDecimal)||value.minimum.startsWith('-')||value.shortage.startsWith('-'))return false;
  const delta=recordedDelta(value.usable,value.minimum);
  return recordedDelta(delta.startsWith('+')?delta.slice(1):'0',value.shortage)==='0';
}
function renderDailySummary(matrix:NonNullable<ConsumptionComparison['matrix']>,periods:ComparisonPeriods,hr:boolean){
  const tr=(en:string,cro:string)=>hr?cro:en;
  // The destination page takes an inclusive final date, unlike the ledger
  // API. Rebuild both links only from the verified pair and its bound IDs.
  const evidenceLink=(id:ActivitySnapshotReport['target_identity'],from:string,until:string,label:string)=>{
    const base=stockAgentMovementLink(id.product_id,id.storage_location_id);
    if(!base||!validMovementRange(from,until))return null;
    const through=new Date(Date.parse(until+'T00:00:00Z')-86400000).toISOString().slice(0,10);
    return <Link to={base+'&start_date='+from+'&end_date='+through}>{label}</Link>;
  };
  const entries=matrix.map(m=>{
    const rate=dailyRates(periods,m.previous,m.selected,m.asOf);
    const shortage=m.minimum?/[1-9]/.test(m.minimum.shortage):null;
    const comparable=!!rate.unit&&m.minimum?.unit===rate.unit;
    return {...m,rate,shortage,comparable};
  });
  const list=(items:typeof entries)=>items.map(x=>x.location).join(', ')||tr('none confirmed','nema potvrđenih');
  const reasons={
    unfinished:tr('Unfinished UTC days','Nezavršeni dani po UTC-u'),
    order:tr('Periods overlap or are out of order','Razdoblja se preklapaju ili nisu uzastopno poredana'),
    missing:tr('Missing or unclassified records','Nedostaju zapisi ili dio nije klasificiran'),
    units:tr('Historical units are missing or differ','Povijesne jedinice nedostaju ili se razlikuju'),
    negative:tr('Negative net consumption','Negativna neto potrošnja')
  };
  return <div>
    <p><strong>{tr('Daily consumption and current minimum','Dnevna potrošnja i aktualni minimum')}</strong> · {matrix[0].product} · {matrix[0].asOf} UTC</p>
    <p>{tr('Daily consumption increased','Skladišta s porastom dnevne potrošnje')}: {list(entries.filter(x=>x.rate.direction==='up'))}</p>
    <p>{tr('Below minimum now','Sada ispod minimuma')}: {list(entries.filter(x=>x.shortage===true))}</p>
    <p><strong>{tr('Both confirmed','Oba uvjeta potvrđena')}: {list(entries.filter(x=>x.comparable&&x.shortage&&x.rate.direction==='up'))}</strong></p>
    {entries.some(x=>!x.comparable)&&<p>{tr('Incomplete evidence. Both conditions cannot be assessed at','Nedovoljno podataka za provjeru oba uvjeta')}: {list(entries.filter(x=>!x.comparable))}</p>}
    <ul>{entries.map(({location,rate,minimum,shortage,target})=><li key={location}><strong>{location}</strong> · {rate.reason
      ?tr('Daily comparison unavailable','Dnevna usporedba nedostupna')+' ('+reasons[rate.reason]+')'
      :<>{rate.previous} → {rate.selected} {rate.unit}/{tr('day','dan')} · {rate.direction==='up'?tr('increase','rast'):rate.direction==='down'?tr('decrease','pad'):tr('unchanged','bez promjene')} · {rate.percent===null?tr('Percentage undefined (zero baseline)','Postotak nije definiran (osnovica je nula)'):(rate.direction==='up'&&!rate.percent.startsWith('<')?'+':'')+rate.percent+'%'}</>}
      {' · '}{minimum?<>{tr('Usable / minimum','Uporabljivo / minimum')}: {minimum.usable} / {minimum.minimum} {minimum.unit} · {shortage?tr('Shortage','Manjak')+': '+minimum.shortage+' '+minimum.unit:tr('At or above minimum','Na minimumu ili iznad njega')}{rate.unit&&rate.unit!==minimum.unit&&tr(' (current unit differs)',' (aktualna jedinica se razlikuje)')}</>:tr('Current stock unknown','Aktualna zaliha nepoznata')}
      <br/>{evidenceLink(target,periods.previousStart,periods.previousEnd,tr('Reference movements','Kretanja u referentnom razdoblju'))}
      {' · '}{evidenceLink(target,periods.start,periods.end,tr('Selected movements','Kretanja u odabranom razdoblju'))}</li>)}</ul>
    <small>{tr('Reference → selected. Recorded net consumption per calendar day, rounded to four decimals. Changes use unrounded rates. Current usable stock follows the dashboard, excluding expected deliveries.','Referentno → odabrano. Evidentirana neto potrošnja po kalendarskom danu prikazana je na najviše četiri decimale. Promjene koriste nezaokružene stope. Uporabljiva zaliha slijedi nadzornu ploču i ne uključuje očekivane isporuke.')}</small>
  </div>;
}

function renderConsumptionComparison(c:ConsumptionComparison,hr:boolean){
  const tr=(en:string,cro:string)=>hr?cro:en;
  const key=(g:PeriodConsumption['by_unit'][number])=>JSON.stringify([g.unit,g.unit_source]);
  const days=(a:string,b:string)=>(Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/86400000;
  const referenceDays=days(c.previousStart,c.previousEnd),selectedDays=days(c.start,c.end);
  const overlaps=!c.referenceLocation&&c.previousStart<c.end&&c.start<c.previousEnd;
  const adjacentPrevious=c.previousEnd===c.start&&referenceDays===selectedDays;
  const groups=new Map([...c.previous.by_unit,...c.selected.by_unit].map(g=>[key(g),g]));
  const net=(g:PeriodConsumption['by_unit'][number]|undefined)=>g?recordedDelta(g.inbound,g.outbound).replace(/^\+/,''):null;
  return <div><p><strong>{tr('Recorded consumption comparison','Usporedba evidentirane potrošnje')}</strong></p><p>{tr('Reference','Referentno')}{c.referenceLocation?` (${c.referenceLocation})`:''}: {c.previousStart} — {c.previousEnd} · {tr('Selected','Odabrano')}{c.selectedLocation?` (${c.selectedLocation})`:''}: {c.start} — {c.end} ({tr('end exclusive, UTC','kraj isključiv, UTC')})</p><p>{tr('Days (reference / selected)','Dani (referentno / odabrano)')}: {referenceDays} / {selectedDays}. {!c.matrix&&referenceDays!==selectedDays&&tr('Different durations: total difference only, not a daily-rate comparison.','Različito trajanje: samo razlika ukupnih količina, ne usporedba dnevne stope.')} {overlaps&&tr('Periods overlap; shared dates are included in both totals.','Razdoblja se preklapaju; zajednički datumi uključeni su u oba zbroja.')}</p><p>{tr('Classified records (reference / selected)','Klasificirani zapisi (referentno / odabrano)')}: {c.previous.matched_rows} / {c.selected.matched_rows} · {tr('Excluded unclassified','Isključeni neklasificirani')}: {c.previous.unclassified_rows} / {c.selected.unclassified_rows} · {tr('Separate reversal records','Zasebni storno zapisi')}: {c.previous.reversal_rows} / {c.selected.reversal_rows}</p>
    {groups.size?<ul>{[...groups].map(([k,g])=>{const before=net(c.previous.by_unit.find(x=>key(x)===k)),after=net(c.selected.by_unit.find(x=>key(x)===k));return <li key={k}>{g.unit} · {g.unit_source==='historical_snapshot'?tr('Historical unit','Povijesna jedinica'):tr('Current catalog fallback','Zamjenska jedinica aktualnog kataloga')} · {(adjacentPrevious?tr('Net previous','Neto prethodno'):tr('Net reference','Neto referentno'))}: {before??tr('unavailable','nedostupno')} · {tr('Net selected','Neto odabrano')}: {after??tr('unavailable','nedostupno')} · {c.referenceLocation?tr('Difference (selected minus reference)','Razlika (odabrano minus referentno)'):tr('Change','Promjena')}: {before!==null&&after!==null&&g.unit_source==='historical_snapshot'?recordedDelta(before,after):tr('not comparable','nije usporedivo')}</li>;})}</ul>:<p>{tr('No classified groups in either period; actual use is unknown.','Nema klasificiranih skupina ni u jednom razdoblju; stvarna potrošnja nije poznata.')}</p>}
    <p>{tr('Recorded net consumption only; separate usage reversals are not deducted. Historical activity is context for the separate current stock and procurement review, not a forecast or purchase quantity.','Samo neto evidentirana potrošnja; zasebni storno zapisi se ne oduzimaju. Povijesna aktivnost služi kao kontekst zasebnog pregleda aktualne zalihe i nabave, ne kao prognoza ili količina za nabavu.')}</p></div>;
}
function renderPeriodConsumption(c:PeriodConsumption,hr:boolean){
  const tr=(en:string,cro:string)=>hr?cro:en;
  return <div><p><strong>{tr('Recorded consumption — full selected period','Evidentirana potrošnja — cijelo odabrano razdoblje')}</strong></p><p>{tr('Classified consumption records','Zapisi klasificirani kao potrošnja')}: {c.matched_rows} · {tr('Unclassified records (excluded)','Neklasificirani zapisi (isključeni)')}: {c.unclassified_rows}</p>{c.by_unit.length?<ul>{c.by_unit.map((g,i)=><li key={i}>{g.unit} · {g.unit_source==='historical_snapshot'?tr('Historical unit','Povijesna jedinica'):tr('Current catalog fallback','Zamjenska jedinica aktualnog kataloga')} · {tr('Consumption issues','Izdavanja za potrošnju')}: {g.outbound} · {tr('Positive classified changes','Pozitivne klasificirane promjene')}: {g.inbound} · {tr('Net recorded consumption','Neto evidentirana potrošnja')}: {recordedDelta(g.inbound,g.outbound)}</li>)}</ul>:<p>{tr('No classified consumption records in this period; not proof of no actual use.','Nema zapisa klasificiranih kao potrošnja u razdoblju; to nije dokaz da stvarne potrošnje nije bilo.')}</p>}<p><strong>{tr('Separately recorded usage reversals','Zasebno evidentirani storno zapisi potrošnje')}</strong> · {c.reversal_rows} · {tr('Other adjustment records','Ostale korekcije')}: {c.other_adjustment_rows}</p>{c.reversal_by_unit.length?<ul>{c.reversal_by_unit.map((g,i)=><li key={i}>{g.unit} · {g.unit_source==='historical_snapshot'?tr('Historical unit','Povijesna jedinica'):tr('Current catalog fallback','Zamjenska jedinica aktualnog kataloga')} · {tr('Restored quantity recorded as usage reversal','Vraćena količina evidentirana kao storno potrošnje')}: {g.quantity}</li>)}</ul>:<p>{tr('No matching classified usage reversal records.','Nema odgovarajućih klasificiranih storno zapisa potrošnje.')}</p>}<p>{tr('Positive classified changes are not necessarily verified returns. Usage reversals are positive ledger adjustments explicitly marked usage_reversal; original issue linkage and actual returns are not verified. They are separate from net classified consumption. Receipts, transfers, counts, other adjustments and unclassified changes are excluded from consumption. Unit sources are separate. Historical consumption is context, not a forecast or purchase quantity; do not subtract it again from current stock or shortage.','Pozitivne klasificirane promjene nisu nužno potvrđeni povrati. Storno su pozitivne korekcije s izričitom oznakom usage_reversal; veza s izvornim izdavanjem i stvarni povrati nisu provjereni. Storno je odvojen od neto klasificirane potrošnje. Primitci, transferi, inventura, ostale korekcije i neklasificirane promjene nisu uključeni u potrošnju. Izvori jedinica su odvojeni. Povijesna potrošnja je kontekst, ne prognoza ili količina za nabavu; ne oduzimaj je ponovno od aktualne zalihe ili manjka.') }</p></div>;
}
function validFocusedActivityRows(answer:Extract<OperationalAnswer,{status:'ok'}>,draft:FocusActivityDraft):boolean{
  const start=Date.parse(draft.start+'T00:00:00Z'),end=Date.parse(draft.end+'T00:00:00Z');
  const inPeriod=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&Date.parse(v)>=start&&Date.parse(v)<end;
  const label=(v:unknown)=>typeof v==='string'&&v.trim().length>0;
  return answer.sections.every(s=>s.kind==='movements'?s.rows.every(r=>inPeriod(r[0])&&['consumption','receipt','transfer_out','transfer_in','count_reconciliation','adjustment','unclassified'].includes(String(r[1]))&&validRecordedDecimal(r[2])&&label(r[3])&&['historical_snapshot','current_catalog'].includes(String(r[4]))):s.kind==='transfers'?s.rows.every(r=>inPeriod(r[0])&&['incoming','outgoing'].includes(String(r[1]))&&['draft','executed','cancelled'].includes(String(r[2]))&&(r[3]===null||label(r[3]))&&(r[4]===null||label(r[4]))&&validRecordedDecimal(r[5])&&!r[5].startsWith('-')&&/[1-9]/.test(r[5])&&(r[6]===null||label(r[6]))):true);
}
function renderFocusedConsumption(answer:OperationalAnswer,hr:boolean){
  if(answer.status!=='ok')return null;
  const movement=answer.sections.find(s=>s.kind==='movements');if(!movement)return null;
  const tr=(en:string,cro:string)=>hr?cro:en;
  const rows=movement.rows.filter(r=>r[1]==='consumption');
  const complete=answer.sections.find(s=>s.kind==='movement_totals')?.consumption;
  return <div><p><strong>{tr('Recorded consumption in displayed movement details','Evidentirana potrošnja u prikazanim detaljima kretanja')}</strong></p><p>{complete?tr('Only details from the latest 20 records; full-period classified totals are shown separately.','Samo detalji posljednjih 20 zapisa; potpuni klasificirani zbrojevi prikazani su odvojeno.'):tr('Only explicitly classified consumption rows; not all outbound movements. No full-period consumption total is available from this reader.','Samo stavke izričito klasificirane kao potrošnja; ne sva izlazna kretanja. Ovaj čitač ne daje ukupnu potrošnju cijelog razdoblja.')}</p>{rows.length?<ul>{rows.map((r,i)=><li key={i}>{r[0]} · {tr('Recorded signed change','Evidentirana predznačena promjena')}: {r[2]} {r[3]} · {r[4]==='historical_snapshot'?tr('Historical unit','Povijesna jedinica'):tr('Current catalog unit','Jedinica aktualnog kataloga')}</li>)}</ul>:<p>{tr('No classified consumption in displayed details.','Nema klasificirane potrošnje u prikazanim detaljima.')}</p>}{movement.truncated&&!complete&&<p>{tr('Movement details are truncated; consumption outside them is unknown.','Detalji kretanja su ograničeni; potrošnja izvan njih nije poznata.')}</p>}</div>;
}
function renderInternalTransferReview(answers:OperationalAnswer[],hr:boolean){
  const tr=(en:string,cro:string)=>hr?cro:en;
  const scopes=answers.flatMap(a=>a.status==='ok'&&a.location?[a]:[]);
  if(scopes.length!==answers.length||scopes.length<2)return null;
  const identity=(a:typeof scopes[number])=>a.sections.find(s=>s.kind==='transfers')?.transfer_identity;
  const identities=scopes.map(identity);
  const verified=identities.every(t=>!!t)&&new Set(identities.map(t=>t?.product_id)).size===1&&new Set(identities.map(t=>t?.storage_location_id)).size===scopes.length;
  if(!verified)return <div><strong>{tr('Internal transfer review (read only)','Pregled internih transfera (samo čitanje)')}</strong><p>{tr('Exact warehouse and product identities could not be established across all reads; pair details are unavailable.','Nije potvrđen točan identitet svih skladišta i proizvoda; detalji parova nisu dostupni.')}</p></div>;
  const pairs=scopes.flatMap(source=>scopes.filter(target=>target!==source).map(target=>({source,target})));
  return <div><strong>{tr('Internal transfer review (read only)','Pregled internih transfera (samo čitanje)')}</strong><p>{tr('Compare current available stock and minimum at possible source and destination; one read-only snapshot, not a transfer recommendation or transferable quantity.','Usporedi aktualnu raspoloživu zalihu i minimum mogućeg izvora i odredišta; jedna read-only snimka, ne preporuka transfera ni prenosiva količina.')}</p>{pairs.map(({source,target})=>{
    const from=source.sections.find(s=>s.kind==='current_stock')?.rows[0],to=target.sections.find(s=>s.kind==='current_stock')?.rows[0];
    const section=source.sections.find(s=>s.kind==='transfers')!,src=identity(source)!,dst=identity(target)!;
    const rows=section.rows.flatMap((r,i)=>{const l=src.lines[i];return r[1]==='outgoing'&&l.from_storage_location_id===src.storage_location_id&&l.to_storage_location_id===dst.storage_location_id?[{r,l}]:[];});
    const balance=(r:NonNullable<typeof from>)=>validRecordedDecimal(r[3])&&validRecordedDecimal(r[4])?recordedDelta(r[4],r[3]):null;
    return <div key={JSON.stringify([src.storage_location_id,dst.storage_location_id])}><p><strong>{source.location} → {target.location}</strong></p>{from&&to&&from[0]===to[0]?<><p>{tr('Source available / minimum','Izvor raspoloživo / minimum')}: {from[3]} / {from[4]} {from[0]} · {tr('Destination available / minimum','Odredište raspoloživo / minimum')}: {to[3]} / {to[4]} {to[0]}</p>{balance(from)!==null&&balance(to)!==null&&<p>{tr('Available minus minimum (source / destination)','Raspoloživo minus minimum (izvor / odredište)')}: {balance(from)} / {balance(to)} {from[0]}</p>}</>:<p>{tr('Current units not comparable.','Aktualne jedinice nisu usporedive.')}</p>}<p>{tr('Recorded outgoing transfer lines in selected period (not summed)','Evidentirane odlazne stavke transfera u razdoblju (bez zbrajanja)')}: {rows.length}</p>{rows.map(({r,l})=><p key={l.line_id}>{r[0]} · {r[2]} · {r[5]} {r[6]??tr('Unknown unit','Nepoznata jedinica')} · <Link to={`/stock-transfers?transfer_id=${encodeURIComponent(l.transfer_id)}`}>{tr('Open transfer','Otvori transfer')}</Link></p>)}</div>;
  })}<p>{tr('Pairs use exact warehouse IDs, not historical names. Observed internal transfer legs agree within the shared snapshot. No matching line is not proof of no transfer. Drafts are not commitments; executed transfers are already reflected in stock. No transfer is created.','Parovi koriste točne ID-jeve skladišta, ne povijesne nazive. Opažene obje strane internih transfera podudaraju se unutar zajedničke snimke. Izostanak odgovarajuće stavke nije dokaz da transfera nije bilo. Nacrti nisu obveze; izvršeni transferi već su uključeni u zalihu. Transfer se ne kreira.')}</p></div>;
}
function renderOperationalAnswer(answer:OperationalAnswer,hr:boolean){
  const tr=(en:string,cro:string)=>hr?cro:en;
  const labels:Record<string,[string,string]>={current_stock:['Current stock (not historical)','Trenutačna zaliha (nije povijesna)'],reserved:['Reserved','Rezervirano'],usable_free:['Available','Raspoloživo'],minimum:['Minimum','Minimum'],shipment_totals:['Shipment totals by recorded unit','Zbrojevi isporuka po evidentiranoj jedinici'],overdue_quantity:['Overdue open quantity','Zakašnjela otvorena količina'],linked_receipts:['Linked shipment receipts (cumulative)','Povezani primitci pošiljki (kumulativno)'],order_totals:['Known order totals by unit','Poznati zbrojevi narudžbenica po jedinici'],known_received:['Known received','Poznato primljeno'],known_remaining:['Known remaining','Poznato preostalo'],known_open_commitment:['Known approved commitment','Poznata odobrena obveza'],unknown_balance_rows:['Unknown balance lines','Stavke nepoznatog salda'],storage_location_name:['Warehouse','Skladište'],movement_totals:['Full selected-period movement totals by unit and source','Zbrojevi kretanja cijelog razdoblja po jedinici i izvoru'],transfer_totals:['Transfer totals by status, direction and recorded unit','Zbrojevi transfera po statusu, smjeru i evidentiranoj jedinici'],inbound:['Inbound movements','Ulazna kretanja'],outbound:['Outbound movements','Izlazna kretanja'],net:['Net movement','Neto promjena'],rows:['Records','Zapisi'],movements:['Recent stock movements','Nedavna kretanja zaliha'],shipments:['Recent shipment lines','Nedavne stavke isporuka'],transfers:['Stock transfers at the location','Transferi zaliha na lokaciji'],orders:['Purchase order lines (all statuses)','Stavke narudžbenica (svi statusi)'],product:['Product catalog','Katalog proizvoda'],related_products:['Related products','Povezani proizvodi'],suppliers:['Supplier catalog relationships','Veze u katalogu dobavljača'],legacy_supplier:['Existing supplier relationship','Postojeća veza dobavljača'],warehouse:['Warehouse replenishment — first page','Potreba skladišta za nabavom — prva stranica'],created_at:['Recorded at','Evidentirano'],movement_kind:['Movement type','Vrsta kretanja'],change:['Change','Promjena'],unit:['Unit','Jedinica'],unit_source:['Unit source','Izvor jedinice'],supplier_name:['Supplier','Dobavljač'],status:['Status','Status'],delivery_date:['Delivery date','Datum isporuke'],ordered:['Ordered','Naručeno'],received:['Received','Primljeno'],open_quantity:['Open quantity','Otvorena količina'],direction:['Direction','Smjer'],from_location_name:['From','Iz'],to_location_name:['To','U'],quantity:['Quantity','Količina'],po_number:['Order number','Broj narudžbenice'],expected_date:['Expected date','Očekivani datum'],remaining:['Remaining','Preostalo'],open_commitment:['Approved open commitment','Odobrena otvorena obveza'],name:['Name','Naziv'],sku:['SKU','Šifra'],category:['Category','Kategorija'],relation:['Relationship','Veza'],active:['Active','Aktivan'],preferred:['Preferred','Preferiran'],lead_time_days:['Lead time (days)','Rok isporuke (dani)'],min_order_quantity:['Minimum order','Minimalna narudžba'],allowed:['Allowed','Dopušteno'],source:['Source','Izvor'],product_name:['Product','Proizvod'],planning_free_quantity:['Planning free stock','Slobodna zaliha za planiranje'],minimum_gap_now:['Current minimum gap','Trenutni manjak'],known_location_open_inbound:['Known incoming','Poznata otvorena isporuka'],minimum_gap_if_inbound_arrives:['Gap if inbound arrives','Manjak ako isporuke stignu'],priority:['Priority','Prioritet']};
  const title=(key:string)=>labels[key]?tr(...labels[key]):key;
  const values:Record<string,string>={pending:'Na čekanju',partial:'Djelomično',received:'Zaprimljeno',draft:'Nacrt',submitted:'Predano',approved:'Odobreno',completed:'Završeno',cancelled:'Otkazano',executed:'Izvršeno',incoming:'Dolazni',outgoing:'Odlazni',historical_snapshot:'Povijesna jedinica',current_catalog:'Aktualni katalog',parent:'Nadređeni proizvod',variant:'Varijanta',reservation_deficit:'Manjak zbog rezervacija',remaining_gap:'Preostali manjak',uncertain_inbound:'Neizvjesna isporuka',conditional_coverage:'Uvjetno pokriveno',at_minimum:'Na minimumu ili iznad'};
  const cell=(key:string,v:string|number|boolean|null)=>v===null?tr('Unknown / not recorded','Nepoznato / nije evidentirano'):typeof v==='boolean'?(v?tr('Yes','Da'):tr('No','Ne')):hr&&typeof v==='string'&&['status','direction','unit_source','relation','priority'].includes(key)&&Object.hasOwn(values,v)?values[v]:String(v);
  return <div className="sm-agent-turn" role="status"><strong>{tr('Local operational answer','Lokalni poslovni odgovor')}</strong>{answer.commercial&&<p>{answer.operation==='read_shipment_lines'?tr('Planned delivery date filter (UTC)','Filtar planiranog datuma isporuke (UTC)'):tr('Order expected-date filter (UTC)','Filtar očekivanog datuma narudžbenice (UTC)')}: {answer.commercial.from_date?`${answer.commercial.from_date} – ${answer.commercial.through_date}`:tr('All dates (including undated)','Svi datumi (uključujući bez datuma)')} · {tr('Status','Status')}: {cell('status',answer.commercial.status)} · {answer.commercial.supplier??tr('All suppliers','Svi dobavljači')}</p>}{answer.history&&<p>{tr('Selected period (inclusive, UTC)','Odabrano razdoblje (uključivo, UTC)')}: {answer.history.start_date} – {new Date(Date.parse(answer.history.end_date_exclusive+'T00:00:00Z')-86400000).toISOString().slice(0,10)}{answer.operation==='read_stock_transfers'&&<> · {tr('Status','Status')}: {answer.history.status==='all'?tr('All','Svi'):cell('status',answer.history.status)} · {tr('Direction','Smjer')}: {answer.history.direction==='all'?tr('All','Svi'):cell('direction',answer.history.direction)}</>}</p>}{answer.status==='ok'?<>
    <p>{answer.product??answer.location} · {answer.location??tr('organization scope / recorded locations','opseg organizacije / evidentirane lokacije')} · {answer.as_of} (UTC)</p>
    {!answer.sections.length&&<p>{tr('No matching recorded lines in the visible scope.','Nema odgovarajućih evidentiranih stavki u vidljivom opsegu.')}</p>}
    {answer.sections.map((s,i)=><div key={i}><strong>{answer.history&&s.kind==='movements'?tr('Movement details (latest 20 in period)','Detalji kretanja (posljednjih 20 u razdoblju)'):answer.commercial&&s.kind==='shipments'?tr('Filtered shipment lines','Filtrirane stavke isporuka'):answer.commercial&&s.kind==='orders'?tr('Filtered purchase order lines','Filtrirane stavke narudžbenica'):answer.operation==='stock_activity'&&s.kind==='shipments'?tr('Shipment lines by planned delivery date','Stavke isporuka prema planiranom datumu'):title(s.kind)}{s.location?` — ${s.location}`:''}</strong><p>{tr('Displayed lines','Prikazane stavke')}: {s.rows.length}</p>{s.matched_rows!==undefined&&<p>{tr('Matched records','Odgovarajući zapisi')}: {s.matched_rows}</p>}{s.unknown_unit_rows!==undefined&&<p>{tr('Records with unknown unit (excluded from totals)','Zapisi s nepoznatom jedinicom (nisu zbrojeni)')}: {s.unknown_unit_rows}</p>}{s.rows.length?<ul>{s.rows.map((r,j)=><li key={j}>{r.map((v,k)=><span key={k}>{k?' · ':''}{title(s.columns[k])}: {cell(s.columns[k],v)}</span>)}</li>)}</ul>:<p>{tr('No matching lines.','Nema odgovarajućih stavki.')}</p>}{s.truncated&&<p>{answer.history&&s.kind==='movements'?tr('Only latest details are shown; the separate movement totals include all matching rows.','Prikazani su samo posljednji detalji; zasebni zbrojevi kretanja obuhvaćaju sve odgovarajuće zapise.'):tr('Limited display; not a complete list or total.','Ograničen prikaz; nije potpuni popis ni ukupan zbroj.')}</p>}</div>)}
    {answer.history&&answer.sections.map((s,i)=>s.kind==='movement_totals'?<div key={`consumption-${i}`}>{s.consumption?renderPeriodConsumption(s.consumption,hr):<p>{tr('Full-period classified consumption is not available in this response.','Potrošnja klasificirana za cijelo razdoblje nije dostupna u ovom odgovoru.')}</p>}</div>:null)}
    {(answer.operation==='catalog_and_orders'||answer.operation==='read_product_procurement_context')&&<p>{tr('Catalog relationships are not purchase commitments.','Veze u katalogu nisu obveze nabave.')}</p>}
    {answer.history&&(answer.operation==='read_stock_transfers'||answer.operation==='movement_and_transfers'||answer.operation==='stock_activity')&&<p>{tr('Transfer period uses creation date, not execution date. Transfer totals and movement totals are separate; do not add them.','Razdoblje transfera koristi datum kreiranja, ne datum izvršenja. Zbrojevi transfera i kretanja su odvojeni; ne pribrajaju se jedan drugome.')}</p>}{(answer.operation==='read_stock_transfers'||answer.operation==='movement_and_transfers'||answer.operation==='stock_activity')&&<p>{tr('Executed transfers are already reflected in stock; draft transfers are not commitments.','Izvršeni transferi već su uključeni u zalihu; nacrti nisu obveze.')}</p>}
    {answer.operation==='stock_activity'&&<p>{tr('Current stock is as of today, not the end of the selected period. Shipments are selected by planned delivery date; received quantities are cumulative on those lines, not receipts within the period. Undated shipments are excluded. Do not add shipments or transfers to current stock or movement totals.','Trenutačna zaliha je današnje stanje, ne stanje na kraju odabranog razdoblja. Isporuke su odabrane prema planiranom datumu isporuke; primljene količine su kumulativne za te stavke, ne primitci unutar razdoblja. Isporuke bez datuma nisu uključene. Ne pribrajaj isporuke ni transfere trenutačnoj zalihi ili zbrojevima kretanja.')}</p>}
    {answer.commercial&&answer.operation==='read_shipment_lines'&&<p>{tr('Planned delivery dates, not actual receipt dates. Received quantities are cumulative on selected lines. Unknown units are excluded from comparable totals. Open quantities are not guaranteed arrivals.','Planirani datumi isporuke, ne stvarni datumi primitka. Primljene količine su kumulativne za odabrane stavke. Nepoznate jedinice isključene su iz usporedivih zbrojeva. Otvorene količine nisu zajamčeni dolasci.')}</p>}{answer.commercial&&answer.operation!=='read_shipment_lines'&&<p>{tr('Orders cover the organization. Linked receipts are cumulative for the selected orders, not receipts within the date interval. Do not add them to order totals. Unknown balances are excluded from known subtotals; catalog settings are not purchase commitments.','Narudžbenice obuhvaćaju organizaciju. Povezani primitci su kumulativni za odabrane narudžbenice, a ne primitci unutar razdoblja. Ne pribrajaju se zbrojevima narudžbenica. Nepoznati saldi isključeni su iz poznatih međuzbrojeva; postavke kataloga nisu obveze nabave.')}</p>}{answer.operation==='read_warehouse_replenishment'&&<p>{tr('Conditional calculation, not a confirmed arrival or an order recommendation.','Uvjetni obračun, nije potvrđen dolazak ni preporuka narudžbe.')}</p>}
  </>:<p>{({not_found:tr('No exact product or location found.','Nema točnog proizvoda ili lokacije.'),not_found_product:tr('No exact product found. Reply with “product NAME or SKU”.','Nema točnog proizvoda. Odgovori „proizvod NAZIV ili ŠIFRA”.'),not_found_location:tr('No exact location found. Reply with “in warehouse NAME”.','Nema točne lokacije. Odgovori „u skladištu NAZIV”.'),not_found_supplier:tr('No exact supplier found. Reply with “from supplier NAME”.','Nema točnog dobavljača. Odgovori „od dobavljača NAZIV”.'),ambiguous_supplier:tr('Several suppliers match. Specify an exact unique supplier name.','Odgovara više dobavljača. Navedi točan jedinstveni naziv dobavljača.'),too_many_records:tr('Too many records for this period. Reply with a shorter period; no partial totals were returned.','Previše zapisa za ovo razdoblje. Odgovori kraćim razdobljem; nepotpuni zbrojevi nisu vraćeni.'),position_missing:tr('No current stock position for this transfer scope. Choose another warehouse or ask only for stock movements. No partial totals were returned.','Nema aktualne pozicije zalihe za ovaj opseg transfera. Navedi drugo skladište ili pitaj samo za kretanja zaliha. Nepotpuni zbrojevi nisu vraćeni.'),ambiguous_product:tr('Several products match. Give the exact product code.','Odgovara više proizvoda. Navedi točnu šifru proizvoda.'),ambiguous_location:tr('Several locations match. Specify the exact location.','Odgovara više lokacija. Navedi točnu lokaciju.'),location_required:tr('Which location? Reply with “in warehouse NAME”.','Koja lokacija? Odgovori „u skladištu NAZIV”.'),too_many_locations:tr('More than five recorded locations match. Reply with “in warehouse NAME”; no partial report is shown.','Odgovara više od pet evidentiranih lokacija. Odgovori „u skladištu NAZIV”; djelomični izvještaj nije prikazan.')})[answer.status]}</p>}
  <small>{tr('Local result; not sent to AI or saved in history.','Lokalni rezultat; nije poslan AI modelu ni spremljen u povijest.')}</small></div>;
}

// An approved plan can only use the exact same deterministic readers as a single
// local answer. Never concatenate model-provided URLs, IDs or arbitrary filters.
// Explicitly separate complete local questions, not arbitrary conjunctions in
// names or existing filter grammar. A malformed component blocks the whole plan.
// Only complete supported dependent requests, never a partial match that could
// discard a warehouse/date/supplier restriction or authorize a write.
const conditionalSuffix=/ (?:and calculate conditional replenishment need|i izra[čc]unaj uvjetnu potrebu za nabavom)$/iu;
function conditionalShortageSuffix(question:string){return conditionalSuffix.test(question.trim().normalize('NFC').replace(/\s+/g,' ').replace(/[?!.]+$/,''));}
function dependentShortageQuestion(question:string):DependentScope|null{
  let q=question.trim().normalize('NFC').replace(/\s+/g,' ').replace(/[?!.]+$/,'');
  const filters:DependentScope={};
  if(conditionalSuffix.test(q)){filters.conditional_need='1';q=q.replace(conditionalSuffix,'');}
  const dates=q.match(/ (?:from|od) (\d{4}-\d{2}-\d{2}) (?:to|do) (\d{4}-\d{2}-\d{2})$/iu);
  if(dates){if(!shipmentDateValid(dates[1])||!shipmentDateValid(dates[2])||dates[1]>dates[2]||Date.parse(dates[2])-Date.parse(dates[1])>366*86400000)return null;filters.from_date=dates[1];filters.through_date=dates[2];q=q.slice(0,dates.index);}
  // Suffix applies only to the two open-document reports, never to the seed.
  const supplier=q.match(/(purchase orders|narud[žz]benice) (?:from supplier|od dobavlja[čc]a) (.+)$/iu);
  if(supplier){filters.supplier=supplier[2];q=q.slice(0,supplier.index!+supplier[1].length);}
  const en=q.match(/^(?:which products (?:are|have stock) below (?:the )?minimum(?: stock(?: levels?)?)?|(?:find|show|list) (?:me )?(?:all )?products below (?:the )?minimum)(?: for product (.+?))?(?: in warehouse (.+?))?[?,;]? (?:and|then|and then) (?:check|show|review|find) (?:their|the corresponding) open shipments and (?:open|existing) purchase orders$/iu);
  const hr=q.match(/^(?:koji su proizvodi ispod minimuma|koji proizvodi (?:trenutno )?imaju zalih[eu] ispod minimalne koli[čc]ine|prona[đd]i proizvode ispod minimuma|prika[žz]i proizvode ispod minimuma)(?: za proizvod (.+?))?(?: u skladi[šs]tu (.+?))?[?,;]? (?:i|zatim|pa|i zatim) (?:provjeri|prika[žz]i|prona[đd]i) njihove otvorene (?:isporuke|po[šs]iljke) i (?:otvorene|postoje[ćc]e) narud[žz]benice$/iu);
  const match=en??hr;if(!match)return null;
  const [product,warehouse]=[match[1],match[2]];
  const name=(v:string)=>v.trim()===v&&v.length>=2&&v.length<=100&&!/[%_\\\p{Cc}]/u.test(v);
  if([product,warehouse,filters.supplier].some(v=>v!==undefined&&!name(v)))return null;
  return {...filters,...(product?{product}:{}),...(warehouse?{warehouse}:{})};
}
// Scope-only continuation of the last completed dependent report. Explicit removal
// is the only way to widen a filter; unsupported clauses never fall through to AI.
function dependentShortageFollowUp(question:string,previous:DependentScope|null):{kind:'clarify';scope?:undefined}|{kind:'read';scope:DependentScope}|null{
  const q=question.trim().normalize('NFC').replace(/\s+/g,' ').replace(/[?!.]+$/,'');
  const match=q.match(/^(?:same shortage report|isti pregled manjka|ponovi pregled manjka|repeat shortage report)(?=$|[ ;])(?:[ ;]+(.*))?$/iu);
  const shorthand=q.match(/^(?:same report|isti pregled|repeat report|ponovi pregled)(?=$|[ ;])(?:[ ;]+(.*))?$/iu);
  const direct=previous?q.match(/^(?:and|a|i|sada|now) ((?:for product|za proizvod|for warehouse|in warehouse|u skladi[šs]tu|za skladi[šs]te|from supplier|od dobavlja[čc]a|from \d{4}-|od \d{4}-).*)$/iu):null;
  const found=match??shorthand??direct;
  if(!found)return null;
  if(!previous)return {kind:'clarify'};
  const scope={...previous};const seen=new Set<string>();
  const claim=(key:string)=>{if(seen.has(key))return false;seen.add(key);return true;};
  const suffix=found[1];if(!suffix)return {kind:'read',scope};
  const name=(v:string)=>v.trim()===v&&v.length>=2&&v.length<=100&&!/[%_\\\p{Cc}]/u.test(v);
  for(const raw of suffix.split(';')){
    const clause=raw.trim();let m:RegExpMatchArray|null;
    if(/^(?:with conditional replenishment need|s uvjetnom potrebom za nabavom)$/iu.test(clause)){if(!claim('conditional'))return {kind:'clarify'};scope.conditional_need='1';}
    else if(/^(?:without conditional replenishment need|bez uvjetne potrebe za nabavom)$/iu.test(clause)){if(!claim('conditional'))return {kind:'clarify'};delete scope.conditional_need;}
    else if(/^(?:all products|svi proizvodi|za sve proizvode)$/iu.test(clause)){if(!claim('product'))return {kind:'clarify'};delete scope.product;}
    else if(/^(?:all warehouses|all locations|sva skladi[šs]ta|u svim skladi[šs]tima|sve lokacije)$/iu.test(clause)){if(!claim('warehouse'))return {kind:'clarify'};delete scope.warehouse;}
    else if(/^(?:all suppliers|from all suppliers|svi dobavlja[čc]i|od svih dobavlja[čc]a)$/iu.test(clause)){if(!claim('supplier'))return {kind:'clarify'};delete scope.supplier;}
    else if(/^(?:all expected dates|svi o[čc]ekivani datumi|bez datumskog filtra)$/iu.test(clause)){if(!claim('dates'))return {kind:'clarify'};delete scope.from_date;delete scope.through_date;}
    else if((m=clause.match(/^(?:from|od) (\d{4}-\d{2}-\d{2}) (?:to|do) (\d{4}-\d{2}-\d{2})$/iu))){if(!claim('dates')||!shipmentDateValid(m[1])||!shipmentDateValid(m[2])||m[1]>m[2]||Date.parse(m[2])-Date.parse(m[1])>366*86400000)return {kind:'clarify'};scope.from_date=m[1];scope.through_date=m[2];}
    else if((m=clause.match(/^(?:for product|za proizvod) (.+)$/iu))){if(!claim('product')||!name(m[1]))return {kind:'clarify'};scope.product=m[1];}
    else if((m=clause.match(/^(?:for warehouse|in warehouse|u skladi[šs]tu|za skladi[šs]te) (.+)$/iu))){if(!claim('warehouse')||!name(m[1]))return {kind:'clarify'};scope.warehouse=m[1];}
    else if((m=clause.match(/^(?:from supplier|od dobavlja[čc]a) (.+)$/iu))){if(!claim('supplier')||!name(m[1]))return {kind:'clarify'};scope.supplier=m[1];}
    else return {kind:'clarify'};
  }
  return {kind:'read',scope};
}
// Compare dimensionless relative gaps exactly; never rank raw quantities across units.
function rankShortagePositions(rows:ShortageRow[]):ShortageRow[]{
  const scaled=(v:string)=>{const [w,f='']=v.replace(/^-/,'').split('.');return BigInt(w+f.padEnd(64,'0'))*(v.startsWith('-')?-1n:1n);};
  return rows.map((row,index)=>({row,index,gap:scaled(row.shortage),minimum:scaled(row.minimum)})).sort((a,b)=>{
    if(a.minimum<=0n||b.minimum<=0n)return a.minimum>0n?-1:b.minimum>0n?1:a.index-b.index;
    const diff=b.gap*a.minimum-a.gap*b.minimum;
    return diff>0n?1:diff<0n?-1:a.index-b.index;
  }).map(({row})=>row);
}
function validateDependentAnswer(result:DependentAnswer,scope:DependentScope):{shortages:ShortageRow[];answers:SequenceResult[];productSummary:DependentProductSummary[];conditionalNeeds:{product:string;location:string;unit:string;need:ConditionalNeed}[]}|null{
  if(!result||result.scope!=='shortage_procurement'||result.status!=='ok'||!Array.isArray(result.positions)||result.positions.length>64||!Array.isArray(result.orders)||result.orders.length>64)return null;
  if(new TextEncoder().encode(JSON.stringify(result)).byteLength>256*1024)return null;
  const name=(v:unknown):v is string=>typeof v==='string'&&v.trim()===v&&v.length>=2&&v.length<=100&&!/[%_\\\p{Cc}]/u.test(v);
  const {warehouse,product,supplier,from_date,through_date}=scope;
  for(const key of ['warehouse','product'] as const){if(scope[key]?(!name(result[key])||result[key]!.toLocaleLowerCase()!==scope[key]!.toLocaleLowerCase()):result[key]!==undefined)return null;}
  if(result.supplier!==supplier||result.from_date!==from_date||result.through_date!==through_date||result.conditional_need!==scope.conditional_need)return null;
  const commercial:CommercialFilter={commercial_status:'open',commercial_period:from_date?'fixed':'all',...(supplier?{supplier}:{}),...(from_date&&through_date?{from_date,through_date}:{})};
  const conditionalNeeds:{product:string;location:string;unit:string;need:ConditionalNeed}[]=[];
  const shortages:ShortageRow[]=[],answers:SequenceResult[]=[],products=new Set<string>(),pairs=new Set<string>();
  for(const row of result.positions){
    if(!row||!name(row.product_name)||!name(row.storage_location_name)||typeof row.unit!=='string'||!row.unit.trim()||row.unit.length>512||![row.quantity,row.minimum,row.shortage].every(validRecordedDecimal)||row.shortage.startsWith('-')||!/[1-9]/.test(row.shortage))return null;
    if(warehouse&&row.storage_location_name!==result.warehouse||product&&row.product_name!==result.product)return null;
    const key=JSON.stringify([row.product_name,row.storage_location_name]);if(pairs.has(key))return null;pairs.add(key);products.add(row.product_name);
    const answer=row.shipments;
    if(!answer||answer.status!=='ok'||answer.product!==row.product_name||answer.location!==row.storage_location_name||!validOperationalAnswer(answer,'read_shipment_lines',undefined,commercial)||answer.sections.some(s=>s.truncated)||answer.sections.find(s=>s.kind==='shipment_totals')?.unknown_unit_rows!==0)return null;
    const {shipments,conditional_need:need,...shortage}=row;
    if(scope.conditional_need){if(!validConditionalNeed(need)||need.supplier!==supplier||need.from_date!==from_date||need.through_date!==through_date)return null;conditionalNeeds.push({product:row.product_name,location:row.storage_location_name,unit:row.unit,need});}
    else if(need!==undefined)return null;
    shortages.push(shortage);
    answers.push({read:{step:{operation:'read_shipment_lines',question:`${row.product_name} — ${row.storage_location_name}`},kind:'report',path:'',commercial,product:row.product_name,location:row.storage_location_name},answer});
  }
  if(products.size!==result.orders.length)return null;
  for(const answer of result.orders){
    if(!answer||answer.status!=='ok'||!answer.product||!products.delete(answer.product)||answer.location!==null||!validOperationalAnswer(answer,'read_purchase_order_lines',undefined,commercial)||answer.sections.some(s=>s.truncated)||answer.sections.find(s=>s.kind==='order_totals')?.unknown_unit_rows!==0||answer.sections.find(s=>s.kind==='order_totals')?.rows.some(r=>r[5]!==0)||answer.sections.find(s=>s.kind==='orders')?.rows.some(r=>!['draft','submitted','approved'].includes(String(r[2]))||supplier&&String(r[1]).toLowerCase()!==supplier.toLowerCase()||from_date&&(typeof r[3]!=='string'||r[3]<from_date||r[3]>through_date!)||r[5]===null||r[6]===null||r[8]===null))return null;
    answers.push({read:{step:{operation:'read_purchase_order_lines',question:answer.product},kind:'report',path:'',commercial,product:answer.product},answer});
  }
  const productSummary=dependentProductSummary(result.positions,result.orders);
  return productSummary?{shortages,answers,productSummary,conditionalNeeds}:null;
}
// Validate the canonical scenario independently of earlier seed/document values.
function validConditionalNeed(n:ConditionalNeed|undefined):n is ConditionalNeed{
  if(!n||!shipmentDateValid(n.as_of)||!validRecordedDecimal(n.planning_free)||!(n.known_inbound===null?n.unknown_inbound_rows>0:validRecordedDecimal(n.known_inbound)&&!n.known_inbound.startsWith('-'))||![n.minimum,n.gap_now].every(v=>validRecordedDecimal(v)&&!v.startsWith('-'))||!Number.isSafeInteger(n.unknown_inbound_rows)||n.unknown_inbound_rows<0)return false;
  const clamp=(a:string,b:string)=>{const d=recordedDelta(a,b);return d.startsWith('-')?'0':d.replace(/^\+/,'');};
  if(recordedDelta(n.gap_now,clamp(n.planning_free,n.minimum))!=='0')return false;
  return n.unknown_inbound_rows>0?n.gap_if_inbound===null:n.known_inbound!==null&&validRecordedDecimal(n.gap_if_inbound)&&!n.gap_if_inbound.startsWith('-')&&recordedDelta(n.gap_if_inbound,clamp(n.known_inbound,n.gap_now))==='0';
}
// All shortage positions originate from one dashboard SELECT. Only those may
// be added across locations. Shipments and commitments remain independent.
function dependentProductSummary(positions:(ShortageRow&{shipments:OperationalAnswer})[],orders:OperationalAnswer[]):DependentProductSummary[]|null {
  const groups=new Map<string,DependentProductSummary>(), names=new Set<string>();
  const nonnegative=(v:unknown):v is string=>validRecordedDecimal(v)&&!v.startsWith('-');
  const add=(a:string,b:string)=>recordedDelta('-'+a,b).replace(/^\+/,'');
  const equal=(a:string,b:string)=>recordedDelta(a,b)==='0';
  // Verify a canonical per-unit subtotal against the matching detail rows. Do
  // not equate missing unit evidence with zero, even when other units exist.
  const subtotal=(report:OperationalAnswer,unit:string,kind:'shipment'|'order'):{ok:boolean;value:string|null}=>{
    if(report.status!=='ok')return {ok:false,value:null};
    const detail=report.sections.find(s=>s.kind===(kind==='shipment'?'shipments':'orders'))!,totals=report.sections.find(s=>s.kind===(kind==='shipment'?'shipment_totals':'order_totals'))!;
    const unitIndex=kind==='shipment'?6:8,amountIndex=kind==='shipment'?5:7,totalIndex=kind==='shipment'?3:4;
    const sums=new Map<string,string>();
    for(const row of detail.rows){const u=row[unitIndex],v=row[amountIndex];if(typeof u!=='string'||!u.trim()||!nonnegative(v))return {ok:false,value:null};
      if(kind==='order'&&row[2]!=='approved'&&!equal(v,'0'))return {ok:false,value:null};
      sums.set(u,add(sums.get(u)??'0',v));}
    if(sums.size!==totals.rows.length||totals.rows.some(row=>typeof row[0]!=='string'||!sums.has(row[0])||!nonnegative(row[totalIndex])||!equal(sums.get(row[0])!,row[totalIndex])))return {ok:false,value:null};
    // A genuinely empty report is zero within its reviewed filter. If some
    // lines use another unit, the current catalog-unit quantity is unknown.
    return {ok:true,value:sums.size===0?'0':sums.size===1&&sums.has(unit)?sums.get(unit)!:null};
  };
  for(const row of positions){
    if(!equal(recordedDelta(row.quantity,row.minimum).replace(/^\+/,''),row.shortage))return null;
    let g=groups.get(row.product_name);
    if(!g){const key=row.product_name.toLowerCase();if(names.has(key))return null;names.add(key);g={product:row.product_name,unit:row.unit,shortage:'0',locations:[],approved:null};groups.set(row.product_name,g);}
    if(g.unit!==row.unit)return null;
    const inbound=subtotal(row.shipments,row.unit,'shipment');if(!inbound.ok)return null;
    g.shortage=add(g.shortage,row.shortage);g.locations.push({name:row.storage_location_name,shortage:row.shortage,open:inbound.value});
  }
  for(const report of orders){if(report.status!=='ok'||!report.product)return null;const g=groups.get(report.product);if(!g)return null;const commitment=subtotal(report,g.unit,'order');if(!commitment.ok)return null;g.approved=commitment.value;}
  return [...groups.values()];
}
function explicitSequenceReads(question:string,allowed:readonly Operation[]):SequenceRead[]|null|undefined{
  const parts=question.split(/(?:[;,]\s*|\s+)(?:and separately|i zasebno|separately|zasebno)\s+/iu);
  if(parts.length===1)return undefined;
  if(parts.length>3)return null;
  const steps:ProposalStep[]=[];
  for(const raw of parts){
    const q=raw.trim();const procurement=naturalProcurementPlan(q,allowed,null);
    if(procurement){if(procurement.kind!=='read')return null;steps.push({operation:'procurement_window',question:q});continue;}
    const report=naturalOperationalPlan(q,allowed,null);
    if(report){if(report.kind!=='report')return null;steps.push({operation:report.operation,question:q});continue;}
    const stock=naturalStockAgentPlan(q,allowed);
    if(stock.kind!=='lookup'||stock.operation!=='read_stock_position'||stock.filters.kind!=='none')return null;
    steps.push({operation:'read_stock_position',question:q});
  }
  return sequenceReads({scope:'natural_question_proposal',operation:'read_sequence',question,steps},allowed);
}
function sequenceReads(proposal:NaturalProposal,allowed:readonly Operation[]):SequenceRead[]|null{
  const steps=proposal.steps;
  if(proposal.operation!=='read_sequence'||!Array.isArray(steps)||steps.length<2||steps.length>3||steps.some(step=>!step||Object.keys(step).length!==2||typeof step.question!=='string'||step.question.length<2||step.question.length>500||step.question.trim()!==step.question||/\p{Cc}/u.test(step.question))||new Set(steps.map(step=>step.question.toLowerCase())).size!==steps.length)return null;
  const reads:SequenceRead[]=[];
  for(const step of steps){
    if(step.operation==='clarify'||step.operation==='location_shortages'||step.operation==='read_replenishment_need')return null;
    const procurement=naturalProcurementPlan(step.question,allowed,null);
    if(procurement){
      if(step.operation!=='procurement_window'||procurement.kind!=='read'||!procurement.query.location)return null;
      const q=procurement.query;reads.push({step,kind:'procurement',path:`${BASE}/natural-replenishment?${new URLSearchParams({product:q.product,period:q.period,location:q.location!,...(q.from?{from:q.from}:{}),...(q.through?{through:q.through}:{})})}`,product:q.product,location:q.location,period:q});continue;
    }
    const report=naturalOperationalPlan(step.question,allowed,null);
    if(report){
      if(report.kind!=='report'||report.operation!==step.operation||!report.location&&['read_stock_movements','read_stock_transfers','read_shipment_lines','movement_and_transfers','stock_activity','read_warehouse_replenishment'].includes(report.operation))return null;
      const params=new URLSearchParams({operation:report.operation,...(report.product?{product:report.product}:{}),...(report.location?{location:report.location}:{}),...(report.commercial?{...report.commercial}:{}),...(report.history?{period:report.history.period,...(report.history.start_date?{start_date:report.history.start_date}:{}),...(report.history.end_date_exclusive?{end_date_exclusive:report.history.end_date_exclusive}:{}),...(report.history.direction?{direction:report.history.direction}:{}),...(report.history.status?{status:report.history.status}:{})}:{})});
      reads.push({step,kind:'report',path:`${BASE}/natural-operations?${params}`,product:report.product,location:report.location,history:report.history,commercial:report.commercial});continue;
    }
    const stock=naturalStockAgentPlan(step.question,allowed);
    if(step.operation!=='read_stock_position'||stock.kind!=='lookup'||stock.operation!=='read_stock_position'||stock.filters.kind!=='none')return null;
    reads.push({step,kind:'stock',path:`${BASE}/natural-stock?${new URLSearchParams({product:stock.lookup.term,...(stock.locationTerm?{location:stock.locationTerm}:{})})}`,product:stock.lookup.term,location:stock.locationTerm});
  }
  // Duplicate normalized reads are not a plan even if the wording differs.
  return new Set(reads.map(r=>r.path)).size===reads.length?reads:null;
}
function validSequenceAnswer(read:SequenceRead,answer:SequenceResult['answer']):boolean{
  if(!answer||answer.status!=='ok')return false;
  const same=(a:unknown,b:unknown)=>typeof a==='string'&&typeof b==='string'&&a.trim().toLowerCase()===b.trim().toLowerCase();
  if(read.kind==='report')return answer.scope==='natural_operational_read'&&validOperationalAnswer(answer,read.step.operation,read.history,read.commercial)&&(!read.location||same(answer.location,read.location))&&answer.sections.every(s=>!s.truncated||s.kind==='movements'&&!!read.history);
  if(read.kind==='procurement'){
    if(answer.scope!=='natural_procurement'||!validProcurementAnswer(answer)||!same(answer.location,read.location)||!read.period)return false;
    const {as_of,from,through}=answer.period,p=read.period;
    const start=new Date(as_of+'T00:00:00Z'),end=new Date(start);
    if(p.period==='fixed')return from===p.from&&through===p.through;
    if(p.period==='through_date')return from===as_of&&through===p.through;
    if(p.period==='week_end')end.setUTCDate(end.getUTCDate()+(7-end.getUTCDay())%7);
    else if(p.period==='next_week'){start.setUTCDate(start.getUTCDate()+(7-start.getUTCDay())%7+1);end.setTime(start.getTime());end.setUTCDate(end.getUTCDate()+6);}
    else if(p.period==='month_end')end.setUTCMonth(end.getUTCMonth()+1,0);
    else return false;
    return from===start.toISOString().slice(0,10)&&through===end.toISOString().slice(0,10);
  }
  const text=(v:unknown)=>typeof v==='string'&&v.trim().length>0&&v.length<=512;
  if(answer.scope!=='natural_stock'||answer.need||answer.multi_need||!text(answer.product_name)||!answer.totals||!Array.isArray(answer.rows)||!answer.rows.length||answer.rows.length>50||read.location&&!same(answer.location,read.location)||!read.location&&answer.location!==null)return false;
  const t=answer.totals;
  if(!text(t.unit)||![t.quantity,t.reserved,t.usable_free].every(validRecordedDecimal)||!answer.rows.every(row=>row&&text(row.storage_location_name)&&row.unit===t.unit&&(!read.location||same(row.storage_location_name,read.location))&&[row.quantity,row.reserved,row.usable_free,row.minimum].every(validRecordedDecimal))||new Set(answer.rows.map(row=>row.storage_location_name)).size!==answer.rows.length)return false;
  // Reconcile each displayed total with the returned location rows exactly,
  // using integer decimals rather than floating-point approximations.
  const equalSum=(values:string[],total:string)=>{const all=[...values,total],scale=Math.max(...all.map(v=>v.split('.')[1]?.length??0));const scaled=(v:string)=>{const [w,f='']=v.replace(/^-/,'').split('.');return BigInt(w+f.padEnd(scale,'0'))*(v.startsWith('-')?-1n:1n);};return values.reduce((n,v)=>n+scaled(v),0n)===scaled(total);};
  return equalSum(answer.rows.map(r=>r.quantity),t.quantity)&&equalSum(answer.rows.map(r=>r.reserved),t.reserved)&&equalSum(answer.rows.map(r=>r.usable_free),t.usable_free);
}
function proposalMatchesNatural(proposal:NaturalProposal,allowed:readonly Operation[]):boolean{
  if(proposal.operation==='read_sequence')return !!sequenceReads(proposal,allowed);
  if(proposal.steps!==undefined&&(!Array.isArray(proposal.steps)||proposal.steps.length))return false;
  const procurement=naturalProcurementPlan(proposal.question,allowed,null);
  if(procurement)return procurement.kind==='read'&&proposal.operation==='procurement_window';
  if(proposal.operation==='procurement_window')return false;
  const report=naturalOperationalPlan(proposal.question,allowed,null);
  if(report)return report.kind==='report'&&report.operation===proposal.operation;
  const plan=naturalStockAgentPlan(proposal.question,allowed);
  return plan.kind==='shortages'&&proposal.operation==='location_shortages'||plan.kind==='lookup'&&plan.operation===proposal.operation;
}

function validProcurementAnswer(a:ProcurementAnswer):boolean {
  const text=(v:unknown)=>typeof v==='string'&&v.trim().length>0&&v.length<=512;
  const nullableText=(v:unknown)=>v===null||text(v);
  const decimal=(v:unknown)=>v===null||validRecordedDecimal(v);
  const count=(v:unknown)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
  if(!a||a.scope!=='natural_procurement'||!a.period||!shipmentDateValid(a.period.as_of)||!shipmentDateValid(a.period.from)||!shipmentDateValid(a.period.through)||a.period.from>a.period.through||!['ok','not_found_product','ambiguous_product','not_found_location','ambiguous_location','too_many_locations'].includes(a.status))return false;
  if(a.status!=='ok')return (a.product_name===undefined||text(a.product_name))&&(a.location===undefined||nullableText(a.location));
  return text(a.product_name)&&nullableText(a.location)&&a.order_scope==='organization_all_open'&&nullableText(a.commitment_unit)&&decimal(a.known_approved)&&count(a.unknown_approved_rows)&&Array.isArray(a.locations)&&a.locations.length<=5&&(!a.location||a.locations.length===1&&a.locations[0].location===a.location)&&a.locations.every(l=>l&&text(l.location)&&nullableText(l.unit)&&[l.on_hand,l.reserved,l.available,l.planning_free,l.minimum,l.gap_now,l.known_scheduled,l.conditional_available,l.gap_after].every(decimal)&&count(l.uncertain_rows)&&count(l.undated_rows)&&count(l.overdue_rows)&&l.undated_rows+l.overdue_rows<=l.uncertain_rows&&Array.isArray(l.shipments)&&l.shipments.length<=50&&l.shipments.every(r=>r&&text(r.supplier)&&['pending','partial'].includes(r.status)&&(r.date===null||shipmentDateValid(r.date))&&nullableText(r.unit)&&validRecordedDecimal(r.remaining)&&['scheduled','overdue','undated','outside_period'].includes(r.timing)))&&Array.isArray(a.orders)&&a.orders.length<=50&&a.orders.every(r=>r&&text(r.number)&&text(r.supplier)&&['draft','submitted','approved'].includes(r.status)&&(r.date===null||shipmentDateValid(r.date))&&nullableText(r.unit)&&validRecordedDecimal(r.ordered)&&[r.received,r.remaining,r.approved_commitment].every(decimal));
}
function renderProcurementAnswer(a:ProcurementAnswer,hr:boolean){
  const tr=(en:string,hrText:string)=>hr?hrText:en;
  const value=(v:string|null)=>v??tr('Unknown','Nepoznato');
  const timing:Record<string,string>={scheduled:tr('scheduled in period','planirano u razdoblju'),overdue:tr('overdue, arrival uncertain','kasni, dolazak neizvjestan'),undated:tr('date unknown','datum nepoznat'),outside_period:tr('outside period','izvan razdoblja')};
  const status:Record<string,string>={draft:tr('draft','nacrt'),submitted:tr('submitted','predana'),approved:tr('approved','odobrena'),pending:tr('pending','na čekanju'),partial:tr('partial','djelomična')};
  return <div className="sm-agent-turn" role="status"><strong>{tr('Procurement overview','Pregled nabave')} {a.product_name??''}</strong><p>{tr('Scheduled delivery period','Razdoblje planiranih isporuka')}: {a.period.from} – {a.period.through} · {tr('Stock as of','Zalihe na datum')} {a.period.as_of} (UTC)</p>
  {a.status!=='ok'?<p>{a.status==='too_many_locations'?tr('More than five recorded locations match. No partial total or company-wide recommendation. Specify a warehouse.','Odgovara više od pet evidentiranih lokacija. Nema nepotpunog zbroja ni preporuke za cijelu tvrtku. Navedi skladište.'):a.status==='not_found_product'||a.status==='ambiguous_product'?tr('Which exact product? Reply with “product NAME”.','Koji točan proizvod? Odgovori „proizvod NAZIV“.'):tr('Which exact warehouse? Reply with “in warehouse NAME”.','Koje točno skladište? Odgovori „u skladištu NAZIV“.')}</p>:<>
  <p>{a.location??tr('Recorded stock and relevant open delivery locations','Evidentirane lokacije zaliha i relevantnih otvorenih isporuka')}</p>
  {!a.locations.length&&<p>{tr('No recorded stock or assigned open deliveries; quantities are unknown, not zero.','Nema evidentirane zalihe ni dodijeljenih otvorenih isporuka; količine su nepoznate, ne nula.')}</p>}
  {a.locations.map((l,i)=><div key={i}><strong>{l.location} {l.unit??''}</strong><p>{tr('On hand','Fizička zaliha')}: {value(l.on_hand)} · {tr('Reserved','Rezervirano')}: {value(l.reserved)} · {tr('Available','Raspoloživo')}: {value(l.available)} · {tr('Minimum','Minimum')}: {value(l.minimum)} · {tr('Conservative free for planning','Konzervativno slobodno za planiranje')}: {value(l.planning_free)}</p>
    <p>{tr('Known scheduled inbound (subtotal)','Poznate planirane isporuke (međuzbroj)')}: {value(l.known_scheduled)} · {tr('Current minimum gap','Trenutni manjak do minimuma')}: {value(l.gap_now)} · {tr('Conditional available if scheduled inbound arrives','Uvjetno raspoloživo ako planirane isporuke stignu')}: {value(l.conditional_available)} · {tr('Gap after scheduled inbound','Manjak nakon planiranih isporuka')}: {value(l.gap_after)}</p>
    {l.uncertain_rows>0&&<p>{tr('Uncertain dates/units or overdue lines prevent a complete projection.','Nepoznati datumi/jedinice ili zakašnjele isporuke onemogućuju potpuni izračun.')} ({l.uncertain_rows}) · {tr('Undated','Bez datuma')}: {l.undated_rows} · {tr('Overdue','Kasne')}: {l.overdue_rows}</p>}
    <p>{l.gap_after===null?tr('Cannot determine additional need reliably.','Dodatnu potrebu nije moguće pouzdano odrediti.'):Number(l.gap_after)>0?tr('A minimum gap remains under this scenario; check unassigned commitments before ordering.','U ovom scenariju ostaje manjak do minimuma; prije narudžbe provjeri nedodijeljene obveze.'):tr('The minimum is covered in this scenario, not a confirmed arrival.','U ovom scenariju minimum je pokriven, dolazak nije potvrđen.')}</p>
    <ul>{l.shipments.map((r,j)=><li key={j}>{r.supplier} · {status[r.status]} · {value(r.date)} · {r.remaining} {value(r.unit)} · {timing[r.timing]}</li>)}</ul>{!l.shipments.length&&<p>{tr('No recorded open shipment lines scheduled in this period.','Nema evidentiranih otvorenih stavki isporuke planiranih u ovom razdoblju.')}</p>}</div>)}
  <strong>{tr('All open purchase orders for this product — organization scope','Sve otvorene narudžbenice za proizvod — opseg organizacije')}</strong>
  <p>{tr('The selected period filters scheduled arrivals only; open orders are not date-filtered. Stock is current, not a balance at the start of the selected period.','Odabrano razdoblje filtrira samo planirane dolaske; otvorene narudžbenice nisu filtrirane datumom. Zaliha je trenutačna, nije stanje na početku odabranog razdoblja.')}</p>
  <p>{tr('Orders are not assigned to a warehouse by this calculation and may already be represented by shipments. Do not add them to scheduled inbound.','Narudžbenice u ovom obračunu nisu dodijeljene skladištu i mogu već biti zastupljene isporukama. Ne pribrajaju se očekivanim isporukama.')}</p>
  <p>{tr('Known approved commitment (separate subtotal)','Poznato odobreno naručeno (zaseban međuzbroj)')}: {value(a.known_approved)} {a.commitment_unit??''} · {tr('Unknown approved lines','Nepoznate odobrene stavke')}: {a.unknown_approved_rows}</p>
  <ul>{a.orders.map((r,i)=><li key={i}>{r.number} · {r.supplier} · {status[r.status]} · {value(r.date)} · {tr('Ordered','Naručeno')}: {r.ordered} {value(r.unit)} · {tr('Received','Primljeno')}: {value(r.received)} · {tr('Remaining','Preostalo')}: {value(r.remaining)}</li>)}</ul>{!a.orders.length&&<p>{tr('No recorded open order lines.','Nema evidentiranih otvorenih stavki narudžbenica.')}</p>}
  <small>{tr('Conditional per-location calculation only, not a company-wide purchase recommendation. Local read; no AI transmission or history write.','Samo uvjetni obračun po lokaciji, nije preporuka narudžbe za cijelu tvrtku. Lokalno čitanje; nema slanja AI modelu ni zapisa u povijest.')}</small></>}
  </div>;
}
