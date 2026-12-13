// An ephemeral pointer is enough to return to a recorded answer. Never put
// conversation data, questions, consent or a thread ID in router state/storage.
import {useEffect,useRef} from 'react';
export type SourceKind='order'|'receipt'|'shipment'|'transfer';
export type SourcePointer={id:string;version:number;index:number;kind:SourceKind;line:string;record:string};
export type SourceOpen=(kind:SourceKind,line:string,record:string)=>void;
export type SourceFilter={status:string;direction?:string;as_of?:string;supplier_id?:string;from_date?:string;through_date?:string;start_date?:string;end_date_exclusive?:string};
type Values=Record<string,string|null>;
export type SourceProof={scope:string;version:number;turn_index:number;kind:SourceKind;line_id:string;record_id:string};
export type SourceAnswer=SourceProof&{checked_at:string;filter:SourceFilter|null;outcome:'matched'|'outside_filter'|'outside_window';current?:Values;recorded?:Values};
export const matchesSource=(p:SourcePointer,r:SourceProof)=>r?.scope==='private_evidence_source'&&r.version===p.version&&r.turn_index===p.index&&r.kind===p.kind&&r.line_id===p.line&&r.record_id===p.record;
export function sourcePath(p:SourcePointer,mode:'open'|'resume'|'read',changes:Partial<Pick<SourceFilter,'direction'|'status'>>={}){
  const params=new URLSearchParams({expected_version:String(p.version),turn_index:String(p.index),kind:p.kind,line_id:p.line,mode,...changes});
  return '/stock-agent/conversations/'+p.id+'/source?'+params;
}
export function documentPath(kind:SourceKind,record:string,line:string){
  if(kind==='order')return '/purchase-orders?purchaseOrderId='+encodeURIComponent(record);
  if(kind==='transfer')return '/stock-transfers?transfer_id='+encodeURIComponent(record);
  return '/shipments?source=stock-agent&shipmentId='+encodeURIComponent(record)+'&agentLineId='+encodeURIComponent(line);
}

const orders=['all','open','overdue','draft','submitted','approved','completed','cancelled'];
const arrivals=['all','open','overdue','pending','partial','received'];
const transfers=['all','draft','executed','cancelled'];
const directions=['all','incoming','outgoing'];
const numbers:Record<SourceKind,string[]>={
  order:['ordered','received','remaining','open_commitment'],receipt:['received','order_remaining'],
  shipment:['ordered','received','open_quantity'],transfer:['quantity']
};
const labels:Record<string,[string,string]>={
  order:['Purchase order','Narudžbenica'],shipment:['Shipment','Pošiljka'],receipt:['Linked shipment line','Povezana stavka pošiljke'],transfer:['Transfer','Transfer'],
  ordered:['Ordered','Naručeno'],received:['Received','Zaprimljeno'],remaining:['Remaining','Preostalo'],open_commitment:['Open commitment','Otvorena obveza'],
  order_remaining:['Remaining on the order','Preostalo na narudžbenici'],order_status:['Order status','Status narudžbenice'],open_quantity:['Open quantity','Otvorena količina'],
  quantity:['Quantity','Količina'],all:['All','Sve'],open:['Open','Otvoreno'],overdue:['Overdue','U kašnjenju'],approved:['Approved','Odobreno'],
  completed:['Completed','Završeno'],draft:['Draft','Nacrt'],submitted:['Submitted','Podneseno'],cancelled:['Cancelled','Otkazano'],executed:['Executed','Izvršeno'],
  pending:['Pending','Očekivano'],partial:['Partial','Djelomično'],incoming:['Incoming','Ulazno'],outgoing:['Outgoing','Izlazno']
};
function validValues(kind:SourceKind,row?:Values){
  if(!row||!numbers[kind].every(key=>row[key]===null||typeof row[key]==='string'&&/^\d+(?:\.\d+)?$/.test(row[key]!)))return false;
  const states=kind==='shipment'?arrivals.slice(3):kind==='transfer'?transfers.slice(1):orders.slice(3);
  if(!states.includes((kind==='receipt'?row.order_status:row.status)??''))return false;
  if(kind==='transfer'&&!directions.slice(1).includes(row.direction??''))return false;
  return (kind==='receipt'?['unit','order_unit']:['unit']).every(k=>row[k]===null||typeof row[k]==='string'&&row[k]!.trim().length>0);
}
export function completeSourceAnswer(p:SourcePointer,r:SourceAnswer,filter:SourceFilter|null){
  if(!matchesSource(p,r)||!Number.isFinite(Date.parse(r.checked_at)))return false;
  if(filter===null?r.filter!==null:(!r.filter||Object.keys(filter).length!==Object.keys(r.filter).length||
    Object.entries(filter).some(([k,v])=>r.filter?.[k as keyof SourceFilter]!==v)))return false;
  if(r.outcome==='matched'){
    if(!validValues(p.kind,r.current)||!validValues(p.kind,r.recorded)||!r.current)return false;
    const state=p.kind==='receipt'?r.current.order_status:r.current.status;
    if(filter?.direction&&filter.direction!=='all'&&filter.direction!==r.current.direction)return false;
    if(!filter||filter.status==='all')return true;
    if(filter.status==='open'||filter.status==='overdue'){
      if(p.kind==='shipment')return state!=='received'&&!!r.current.open_quantity&&/[1-9]/.test(r.current.open_quantity);
      return filter.status==='overdue'?state==='approved':['draft','submitted','approved'].includes(state??'');
    }
    return state===filter.status;
  }
  if(r.outcome==='outside_window'&&(p.kind!=='shipment'||filter!==null))return false;
  return (r.outcome==='outside_filter'||r.outcome==='outside_window')&&!r.current&&!r.recorded;
}

// Only explicit references to the returned line may use this context.
// Unknown modifiers must not fall through to a broader product query.
export function lineQuestion(text:string,kind:SourceKind,filter:SourceFilter|null):SourceFilter|null|'clarify'|undefined{
  const q=text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/[?.!]+$/,'').replace(/\s+/g,' ');
  if(!/\b(?:ovu stavku|ovoj stavci|ova stavka|ovog transfera|ovaj transfer|this line|this transfer)\b/.test(q))return undefined;
  if(/^(?:provjeri (?:ponovno )?ovu stavku|sto se promijenilo (?:na|u) ovoj stavci|(?:recheck|refresh|check) this line(?: again)?|what changed (?:on|for) this line)$/.test(q))return filter;
  if(kind!=='transfer'&&/^(?:koliko je (?:sada )?(?:zaprimljeno|primljeno) na ovoj stavci|how much (?:was|has been) received (?:on|for) this line(?: now)?)$/.test(q))return filter;
  if(['order','shipment'].includes(kind)&&/^(?:koliko je (?:sada )?(?:preostalo|ostalo) na ovoj stavci|how much (?:remains|is left) on this line)$/.test(q))return filter;
  if(!filter)return 'clarify';
  if(kind==='transfer'){
    const m=/^(?:prikazi ovaj transfer samo ako je (ulazni|izlazni|izvrsen|otkazan|nacrt)|show this transfer only if (?:it is |it's )?(incoming|outgoing|draft|executed|cancelled))$/.exec(q);
    if(!m)return 'clarify';
    const value=m[1]||m[2];
    const key=({ulazni:'incoming',izlazni:'outgoing',izvrsen:'executed',otkazan:'cancelled',nacrt:'draft'} as Record<string,string>)[value]??value;
    return directions.includes(key)?{...filter,direction:key}:{...filter,status:key};
  }
  const m=/^(?:prikazi ovu stavku samo ako je (narudzbenica|posiljka) (odobrena|otvorena|zavrsena|otkazana|zaprimljena|djelomicno zaprimljena)|show this line only if the (order|shipment) is (approved|open|completed|cancelled|received|partial))$/.exec(q);
  if(!m||(['posiljka','shipment'].includes(m[1]||m[3]))!==(kind==='shipment'))return 'clarify';
  const value=m[2]||m[4];
  const status=({odobrena:'approved',otvorena:'open',zavrsena:'completed',otkazana:'cancelled',zaprimljena:'received','djelomicno zaprimljena':'partial'} as Record<string,string>)[value]??value;
  return (kind==='shipment'?arrivals:orders).includes(status)?{...filter,status}:'clarify';
}

export function SourceReview({pointer,hr,busy,filter,answer,change,check}:{
  pointer:SourcePointer;hr:boolean;busy:boolean;filter:SourceFilter|null;answer:SourceAnswer|null;change:(filter:SourceFilter)=>void;check:(filter:SourceFilter|null)=>void
}){
  const {kind}=pointer;
  const focus=useRef<HTMLDivElement>(null);
  const outcome=useRef<HTMLDivElement>(null);
  useEffect(()=>{focus.current?.focus();},[]);
  useEffect(()=>{if(answer)outcome.current?.focus();},[answer]);
  const tr=(en:string,hrText:string)=>hr?hrText:en;
  const word=(key:string)=>labels[key]?.[hr?1:0]??key;
  const states=kind==='transfer'?transfers:kind==='shipment'?arrivals:orders;

  const fields=(row:Values)=>{
    const state=kind==='receipt'?row.order_status:row.status;
    return <>{kind==='receipt'&&word('order_status')+' · '}{word(state!)}{row.direction&&' · '+word(row.direction)}
      {numbers[kind].map(k=>{
        const unit=k==='order_remaining'?row.order_unit:row.unit;
        return <span key={k}><br/>{word(k)} · {row[k]===null||!unit?tr('Unknown / incomparable','Nepoznato / neusporedivo'):row[k]+' '+unit}</span>;
      })}</>;
  };
  return <div ref={focus} tabIndex={-1} className="sm-agent-note" data-source-review={kind}>
    <strong>{word(kind)} · {tr('Step','Korak')} {pointer.index+1}</strong>
    <p>{tr('Check this line again using the saved scope. No AI request or history change.','Ponovno provjeri ovu stavku uz spremljeni opseg. Bez AI zahtjeva i izmjene povijesti.')}</p>
    {kind==='shipment'&&!filter&&<p>{tr('Latest lines only. Each read uses the catalog base unit at that time.','Samo posljednje stavke. Svako čitanje koristi tadašnju osnovnu jedinicu kataloga.')}</p>}
    {filter&&<label>{kind==='receipt'?word('order_status'):tr('Status','Status')}
      <select value={filter.status} disabled={busy} onChange={e=>change({...filter,status:e.target.value})}>{states.map(v=><option key={v} value={v}>{word(v)}</option>)}</select></label>}
    {filter?.direction&&<label>{tr('Direction','Smjer')}<select value={filter.direction} disabled={busy} onChange={e=>change({...filter,direction:e.target.value})}>
      {directions.map(v=><option key={v} value={v}>{word(v)}</option>)}</select></label>}
    {filter?.supplier_id&&<p>{tr('Original supplier retained','Zadržan je izvorni dobavljač')}</p>}
    {filter?.as_of&&<p>{tr('Due date reference','Referentni datum dospijeća')} · {filter.as_of}</p>}
    {(filter?.from_date||filter?.through_date)&&<p>{filter.from_date??'…'} – {filter.through_date??'…'}</p>}
    {filter?.start_date&&<p>{filter.start_date} – {filter.end_date_exclusive} {tr('(end excluded)','(bez zadnjeg datuma)')}</p>}
    <button type="button" disabled={busy} onClick={()=>check(filter)}>{tr('Check current line','Provjeri aktualnu stavku')}</button>
    {answer&&<div ref={outcome} tabIndex={-1} role="status" data-source-outcome={answer.outcome}>
      {answer.outcome==='matched'&&answer.recorded&&answer.current?<><p><strong>{tr('Recorded','Spremljeno')}</strong><br/>{fields(answer.recorded)}</p>
        <p><strong>{tr('Current','Sada')} · {new Date(answer.checked_at).toLocaleString(hr?'hr-HR':'en-GB')}</strong><br/>{fields(answer.current)}</p>
        {kind==='transfer'&&<p>{tr('Only executed transfers affect stock.','Samo izvršeni transferi utječu na zalihu.')}</p>}</>:
        answer.outcome==='outside_window'?tr('Line outside the latest results. Current quantity unknown.','Stavka je izvan posljednjih rezultata. Aktualna količina je nepoznata.'):
        tr('This line does not match these filters. No quantity inferred.','Stavka ne odgovara ovim filtrima. Količina se ne može zaključiti.')}
    </div>}
  </div>;
}
