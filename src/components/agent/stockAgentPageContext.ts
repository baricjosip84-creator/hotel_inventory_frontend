// Only existing allowlisted tenant-page filters are recognized. No arbitrary
// query strings, page contents, or credentials are forwarded to the agent.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// These are existing URL filters, not selected rows or permission claims.
// A transfer's from/to location is intentionally not interpreted as one stock
// location; the user must select the intended position.
export function stockAgentPageContext(pathname: string, search: string): string {
  const route = pathname.replace(/\/$/, '');
  const allowed: Record<string, readonly string[]> = {
    '/stock': ['stock_id', 'product_id'],
    '/products': ['product_id'],
    '/purchase-orders': ['product_id'],
    '/procurement-recommendations': ['product_id'],
    '/stock-transfers': ['product_id'],
    '/stock-movements': ['product_id', 'storage_location_id']
  };
  if (!Object.prototype.hasOwnProperty.call(allowed, route)) return '';
  const params = new URLSearchParams(search);
  const result = new URLSearchParams();
  for (const key of allowed[route]) {
    // StockMovements supports both spellings. Reject ambiguous combinations
    // rather than selecting a different filter than the existing page.
    const aliases = route === '/stock-movements' && key === 'product_id' ? ['productId'] :
      route === '/stock-movements' && key === 'storage_location_id' ? ['storageLocationId'] : [];
    const values = [key, ...aliases].flatMap(name => params.getAll(name));
    if (!values.length) continue;
    if (values.length !== 1 || !UUID.test(values[0])) return '';
    result.set(key, values[0].toLowerCase());
  }
  return result.toString();
}

// Include the route in the local identity, but never send it to the API.
export function stockAgentContextKey(pathname: string, query: string): string {
  return query ? `${pathname.replace(/\/$/, '')}?${query}` : '';
}

// Explicit opaque key bypasses the shared API's JSON-body fingerprint cache
// while preserving server-side idempotency and the internal auth-refresh retry.
// Do not use a predictable key or fall back to storing private question text.
export function privateAgentMutationKey(cryptoApi: Pick<Crypto, 'randomUUID'> | undefined = globalThis.crypto): string {
  if (typeof cryptoApi?.randomUUID !== 'function') throw new Error('Secure request identity unavailable');
  const key = cryptoApi.randomUUID();
  if (!UUID.test(key)) throw new Error('Secure request identity unavailable');
  return key;
}

// Use a time-limited UUIDv7 for agent runs only. Other private mutations
// retain their existing random UUID keys. No question text is included.
export function freshAgentRequestKey(cryptoApi: Pick<Crypto, 'randomUUID'> | undefined = globalThis.crypto, now = Date.now()): string {
  const random = privateAgentMutationKey(cryptoApi).toLowerCase();
  if (!Number.isSafeInteger(now) || now < 0 || now > 0xffffffffffff) throw new Error('Secure request identity unavailable');
  const stamp = now.toString(16).padStart(12, '0');
  return `${stamp.slice(0, 8)}-${stamp.slice(8)}-7${random.slice(15)}`;
}

// A single complete result can be proposed, but ambiguous or truncated
// results always require an explicit choice by the employee.
export function uniquePagePosition<T>(result: { positions: T[]; truncated: boolean }): T | null {
  return result.positions.length === 1 && !result.truncated ? result.positions[0] : null;
}

// Use only the already supported Stock page product filter. This is a product
// link, not an exact stock-row link; the page performs its own authorization.
export function stockAgentProductLink(productId: unknown): string | null {
  return typeof productId === 'string' && UUID.test(productId)
    ? `/stock?product_id=${productId.toLowerCase()}` : null;
}

// A lookup result belongs to the exact submitted question; editing that question
// invalidates the proposed position and its consent.
export function questionPositionIsStale(source: string | null, question: string): boolean {
  return source !== null && source !== question.trim();
}

// Older history has only quantity_on_hand. Never invent zero for a field
// that was not recorded at the time, and retain exact numeric strings.
export function stockEvidenceMetrics(position: {
  quantity_on_hand: string; reserved_quantity?: string; projected_free_quantity?: string;
  usable_lot_quantity?: string; usable_free_quantity?: string; effective_min_quantity?: string;
}) {
  const fields = [
    ['quantity_on_hand', 'Recorded on-hand', 'Evidentirana zaliha'],
    ['reserved_quantity', 'Open reservations', 'Otvorene rezervacije'],
    ['projected_free_quantity', 'Recorded free stock', 'Evidentirana slobodna zaliha'],
    ['usable_lot_quantity', 'Usable lot stock', 'Uporabiva zaliha po lotovima'],
    ['usable_free_quantity', 'Usable free stock', 'Uporabiva slobodna zaliha'],
    ['effective_min_quantity', 'Configured minimum', 'Postavljena minimalna zaliha']
  ] as const;
  return fields.flatMap(([key, en, hr]) => {
    const value = position[key];
    return typeof value === 'string' && value.length <= 64 && /^-?\d+(?:\.\d+)?$/.test(value) ? [{key, en, hr, value}] : [];
  });
}

// Actual StockMovementsPage supports these exact two URL filters.
export function stockAgentMovementLink(productId: unknown, locationId: unknown): string | null {
  return typeof productId === 'string' && UUID.test(productId) && typeof locationId === 'string' && UUID.test(locationId)
    ? `/stock-movements?product_id=${productId.toLowerCase()}&storage_location_id=${locationId.toLowerCase()}` : null;
}

// Must match the server's date-only, half-open, at-most-366-day contract.
export function validMovementRange(start: string, end: string): boolean {
  const parse=(v:string)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1900-01-01'||v>'9999-12-31') return NaN;
    const d=new Date(v+'T00:00:00Z');
    return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?d.getTime():NaN;
  };
  const duration=parse(end)-parse(start);
  return duration>0&&duration<=366*86400000;
}

// Local, advisory vocabulary only. Never resolves IDs, dates, quantities or
// permission claims, never calls a provider, and never executes an operation.
export const stockAgentReadSuggestions = [
  { id: 'read_stock_position', en: 'Current stock', hr: 'Trenutna zaliha', pattern: /\b(?:current stock|available stock|stock on hand|free stock|how many|trenutna zalih\w*|raspoloziv\w* zalih\w*|slobodn\w* zalih\w*|koliko imamo)\b/u },
  { id: 'read_stock_movements', en: 'Stock movements', hr: 'Kretanja zaliha', pattern: /\b(?:stock movements?|movement history|kretanj\w* zalih\w*|povijest kretanja|promet zalih\w*)\b/u },
  { id: 'read_shipment_lines', en: 'Shipment analysis', hr: 'Analiza pošiljki', pattern: /\b(?:shipments?|deliveries|late delivery|posilj\w*|isporuk\w*|dostav\w*)\b/u },
  { id: 'read_purchase_order_lines', en: 'Purchase order analysis', hr: 'Analiza narudžbenica', pattern: /\b(?:purchase orders?|narudzbenic\w*)\b/u },
  { id: 'read_replenishment_need', en: 'Replenishment need analysis', hr: 'Analiza potrebe za nabavom', pattern: /\b(?:replenishment need|what should we order|what to order|minimum gap for|potreb\w* za nabav\w*|sto trebamo naruciti|sto naruciti|manjak proizvoda)\b/u },
  { id: 'read_warehouse_replenishment', en: 'Warehouse minimum-gap analysis', hr: 'Analiza manjka cijelog skladišta', pattern: /\b(?:warehouse shortages?|warehouse minimum gaps?|low stock in warehouse|manjk\w* u skladist\w*|manjak cijelog skladista|manjk\w* cijelog skladista)\b/u },
  { id: 'read_stock_transfers', en: 'Recorded stock transfers', hr: 'Evidentirani transferi zaliha', pattern: /\b(?:stock transfers?|recorded transfers?|transferi? zalih\w*|transfer\w*|prijenos\w* zalih\w*)\b/u },
  { id: 'read_product_procurement_context', en: 'Product and supplier catalog', hr: 'Katalog proizvoda i dobavljača', pattern: /\b(?:supplier catalog|product catalog|which supplier|catalog suppliers?|katalog\w*|koji dobavljac|koji dobavljaci|varijant\w* proizvoda)\b/u }
] as const;
export type StockAgentReadOperation = typeof stockAgentReadSuggestions[number]['id'];
export function suggestStockAgentRead(question: string, allowed: readonly StockAgentReadOperation[]) {
  // Treat quoted names as names, not intent keywords. Only one well-formed
  // quoted target can be offered as a search term; never as a selected record.
  const quoted = [...question.matchAll(/"([^"\r\n]+)"|“([^”\r\n]+)”|„([^“”\r\n]+)[“”]/gu)];
  const target = quoted.length === 1 ? (quoted[0][1] ?? quoted[0][2] ?? quoted[0][3]).trim() : '';
  const normalized = question.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu, ' ').normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase().replace(/\s+/gu,' ').trim();
  // Suppress suggestions for recognizable commands to change business data.
  // This is advisory, not a security boundary or general language classifier.
  const writeLike = /\b(?:create|delete|approve|cancel|execute|update|submit|modify|send|place an order|izradi|kreiraj|napravi|obrisi|odobri|otkazi|izvrsi|azuriraj|promijeni|posalji|naruci)\b/u.test(normalized);
  const matches = writeLike ? [] : stockAgentReadSuggestions.filter(item => item.pattern.test(normalized));
  return {
    writeLike,
    // Do not turn a mixed authorized/unauthorized question into a single
    // seemingly complete answer. No forbidden operation label is returned.
    ambiguous: matches.length > 1,
    unavailableTopic: matches.some(item => !allowed.includes(item.id)),
    recognized: matches.length > 0,
    options: matches.filter(item => allowed.includes(item.id)).map(({id,en,hr})=>({id,en,hr})),
    target: target.length >= 2 && target.length <= 100 && !/[%_\\\p{Cc}]/u.test(target) ? target : ''
  };
}


// A narrow, advisory grammar, not general NLP. Only one explicit target is
// carried into an existing tenant-scoped lookup; never synthesize IDs or dates.
export type GuidedAgentLookup = { term: string; route: string; kind: 'position'|'product'|'warehouse'|'supplier'; supplierFilter: boolean };
export function validGuidedLookupTerm(term: string): boolean {
  const trimmed=term.trim();
  return trimmed.length>=2 && term.length<=100 && !/[%_\\\p{Cc}]/u.test(term);
}
export function guidedStockAgentLookup(question: string, operation: StockAgentReadOperation): GuidedAgentLookup | null {
  const compound=stockAgentCompoundCommercial(question,operation);
  const filters = suggestStockAgentFilters(question, operation);
  if (filters.kind === 'manual') return null;
  question = filters.kind === 'suggested' ? filters.targetQuestion : compound?.question??question;
  const hint = suggestStockAgentRead(question, [operation]);
  if (hint.writeLike || hint.ambiguous || hint.options.length !== 1) return null;
  const quoted = [...question.matchAll(/"([^"\r\n]+)"|“([^”\r\n]+)”|„([^“”\r\n]+)[“”]/gu)];
  if (quoted.length > 1 || (quoted.length === 1 && !hint.target)) return null;
  const fold = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase();
  const labels = /(?:^|[\s;])(?:product|proizvod|warehouse|skladište|skladiste|location|lokacija|supplier|dobavljač|dobavljac)\s*:/giu;
  const explicit = [...question.matchAll(labels)].filter(marker => !quoted.some(q => marker.index! >= q.index! && marker.index! < q.index! + q[0].length));
  if (explicit.length > 1) return null;
  let kind = '';
  let term = '';
  if (explicit.length === 1) {
    const marker = explicit[0];
    kind = fold(marker[0].trim().replace(/:$/,'').trim());
    const rest = question.slice(marker.index! + marker[0].length).trim().replace(/\?$/,'').trim();
    // Quoted names must be the whole target, not one of several constraints.
    if (quoted.length && !/^(?:"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”])$/u.test(rest)) return null;
    term = quoted.length ? hint.target : rest;
  } else if (quoted.length === 1) {
    term = hint.target;
    const before = question.slice(0,quoted[0].index).trim();
    if (/\b(?:supplier|dobavljac|dobavljaca|dobavljacu)\s*$/u.test(fold(before))) kind='supplier';
    else if (/\b(?:warehouse|skladiste|skladista|skladistu|location|lokacija|lokaciji)\s*$/u.test(fold(before))) kind='warehouse';
  } else {
    // Conservative single-name suffixes: no dates, amounts, multiple targets
    // or filters are interpreted. Croatian inflection may need manual editing.
    const q=question.trim().replace(/\?$/,'').trim();
    const patterns = [/^(?:current stock|available stock|stock on hand|free stock|stock movements?|movement history|purchase orders?|shipments?|deliveries|recorded transfers?|stock transfers?|replenishment need|product catalog|supplier catalog)\s+(?:for|of)\s+(.+)$/iu,
      /^(?:how many|koliko imamo|trenutna zaliha|povijest kretanja zaliha)\s+(.+)$/iu,
      /^(?:warehouse shortages?)\s+(?:in|for)\s+(.+)$/iu,
      /^(?:manjak cijelog skladišta|manjak u skladištu)\s+(.+)$/iu];
    const m=patterns.map(r=>q.match(r)).find(Boolean);
    if (!m) return null;
    term=m[1].trim();
  }
  if (!validGuidedLookupTerm(term)) return null;
  if (!quoted.length && (!/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(term) || /\b(?:and|or|in|from|to|with|between|since|today|yesterday|tomorrow|last|this|overdue|late|open|pending|received|approved|cancelled|i|ili|u|od|do|za|sa|s|danas|jucer|sutra|prosli|kasne|otvorene)\b/u.test(fold(term)) || /\d{4}-\d{2}-\d{2}/u.test(term))) return null;
  const supplier = ['supplier','dobavljac'].includes(kind);
  const location = ['warehouse','skladiste','location','lokacija'].includes(kind);
  const product = ['product','proizvod'].includes(kind);
  if (operation==='read_warehouse_replenishment') return supplier||product ? null : {term,route:'entities?kind=warehouse&q=',kind:'warehouse',supplierFilter:false};
  if (operation==='read_product_procurement_context') return location ? null : {term,route:supplier?'entities?kind=supplier&q=':'entities?kind=product&q=',kind:supplier?'supplier':'product',supplierFilter:false};
  if (operation==='read_purchase_order_lines') return location ? null : {term,route:'purchase-order-products?q=',kind:'position',supplierFilter:supplier||!!compound};
  if (operation==='read_shipment_lines') return {term,route:'shipment-positions?q=',kind:'position',supplierFilter:supplier||!!compound};
  if (supplier) return null;
  return {term,route:operation==='read_stock_movements'?'historical-positions?q=':'positions?q=',kind:'position',supplierFilter:false};
}


// 02AB: explicit, local filter clarification. No reference date is derived
// from the device clock; no guessed date ranges or arbitrary filter values.
// A semicolon separates clauses only outside quoted business names.
export type GuidedAgentFilters = {
  status?: string; direction?: string; asOf?: string;
  from?: string; through?: string; start?: string; endExclusive?: string;
};
type FilterHint = {kind:'none'|'manual'} | {kind:'suggested'; filters:GuidedAgentFilters; targetQuestion:string};
const foldFilter = (s:string) => s.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/gi,'d').toLowerCase().trim().replace(/\s+/gu,' ');
function explicitFilterDate(value:string):boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value<'1900-01-01' || value>'9999-12-31') return false;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===value;
}
function nextFilterDay(value:string):string {
  const d=new Date(value+'T00:00:00Z'); d.setUTCDate(d.getUTCDate()+1);
  return d.toISOString().slice(0,10);
}
const filterStatuses: Partial<Record<StockAgentReadOperation,Record<string,readonly string[]>>> = {
  read_shipment_lines: { all:['all','svi','sve'], pending:['pending','ocekivana','ocekivane','ocekivani','na cekanju'], partial:['partial','djelomicna','djelomicne','djelomicni'], received:['received','zaprimljena','zaprimljene','zaprimljeni'], open:['open','otvorena','otvorene','otvoreni'], overdue:['overdue','late','zakasnjela','zakasnjele','kasne'] },
  read_purchase_order_lines: { all:['all','svi','sve'], open:['open','otvorena','otvorene','otvoreni'], draft:['draft','nacrt','nacrti'], submitted:['submitted','podnesena','podnesene'], approved:['approved','odobrena','odobrene'], completed:['completed','zavrsena','zavrsene'], cancelled:['cancelled','canceled','otkazana','otkazane'], overdue:['overdue','late','zakasnjela','zakasnjele'] },
  read_stock_transfers: { all:['all','svi','sve'], draft:['draft','nacrt','nacrti'], executed:['executed','izvrsen','izvrseni'], cancelled:['cancelled','canceled','otkazan','otkazani'] }
};
const filterDirections: Record<string,readonly string[]> = { all:['all','svi','sve'], incoming:['incoming','inbound','dolazni','ulazni'], outgoing:['outgoing','outbound','odlazni','izlazni'] };
function matchFilterValue(map:Record<string,readonly string[]>|undefined, value:string):string|undefined {
  return Object.keys(map??{}).find(key=>map![key].includes(foldFilter(value)));
}
// Preserve quoted separators, reject unmatched quotes and empty clauses.
function splitAgentClauses(question:string):string[]|null {
  const pieces:string[]=[];let offset=0;
  for(const token of question.matchAll(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]|;/gu)) {
    if(token[0]===';'){pieces.push(question.slice(offset,token.index).trim());offset=token.index!+1;}
  }
  pieces.push(question.slice(offset).trim().replace(/\?$/u,'').trim());
  return pieces.some(p=>!p||/["“”„]/u.test(p.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu,'')))?null:pieces;
}
function explicitAgentName(raw:string):string|null {
  const v=raw.trim();const quoted=v.match(/^(?:"([^"\r\n]+)"|“([^”\r\n]+)”|„([^“”\r\n]+)[“”])$/u);
  const term=quoted?(quoted[1]??quoted[2]??quoted[3]).trim():v;
  if(!validGuidedLookupTerm(term)||(!quoted&&(!/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(term)||/\b(?:and|or|from|to|last|previous|with|i|ili|od|do|zadnjih|prosli)\b/u.test(foldFilter(term)))))return null;
  return term;
}
// Commercial requests may name a product and a separate supplier. Strip only
// the validated supplier clause for existing target/filter parsing. No ID is
// synthesized; the original question still controls permission and review.
export function stockAgentCompoundCommercial(question:string,operation:StockAgentReadOperation):{question:string;supplier:string}|null {
  if(operation!=='read_shipment_lines'&&operation!=='read_purchase_order_lines')return null;
  const intent=suggestStockAgentRead(question,[operation]);
  if(intent.writeLike||intent.ambiguous||intent.options.length!==1)return null;
  const clauses=splitAgentClauses(question);if(!clauses||clauses.length<2)return null;
  let base=clauses[0],supplier:string|undefined,product:string|undefined;const filters:string[]=[];
  for(const clause of clauses.slice(1)){
    const m=clause.match(/^([^:]+):\s*(.+)$/u);if(!m)return null;
    const label=foldFilter(m[1]);
    if(label==='supplier'||label==='dobavljac') {if(supplier!==undefined)return null;const name=explicitAgentName(m[2]);if(!name)return null;supplier=name;}
    else if(label==='product'||label==='proizvod'){if(product!==undefined)return null;const name=explicitAgentName(m[2]);if(!name)return null;product=m[2];}
    else filters.push(clause);
  }
  if(!supplier)return null;
  if(product!==undefined){
    if(!/^(?:[\p{L}]+ )?(?:shipments?|deliveries|purchase orders?|posiljke|isporuke|narudzbenice)$/u.test(foldFilter(base)))return null;
    base+=' product: '+product;
  } else if(!/(?:\b(?:product|proizvod)\s*:|\b(?:for|of|za)\s+.+)/iu.test(base))return null;
  // Refuse another entity label in the base, even if a clause parsed correctly.
  const bare=base.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu,' ');
  if(/\b(?:supplier|dobavljac|warehouse|skladiste|location|lokacija)\s*:/u.test(foldFilter(bare)))return null;
  return {question:[base,...filters].join('; '),supplier};
}
export function suggestStockAgentFilters(question:string, operation:StockAgentReadOperation):FilterHint {
  const compound=stockAgentCompoundCommercial(question,operation);
  return parseStockAgentFilters(compound?.question??question,operation);
}
function parseStockAgentFilters(question:string, operation:StockAgentReadOperation):FilterHint {
  const intent=suggestStockAgentRead(question,[operation]);
  if (intent.writeLike || intent.ambiguous || intent.options.length!==1) return {kind:'none'};
  const commercial=operation==='read_shipment_lines'||operation==='read_purchase_order_lines';
  const range=operation==='read_stock_movements'||operation==='read_stock_transfers';
  const transfer=operation==='read_stock_transfers';
  // Preserve semicolons inside a well-formed quoted target. Reject malformed
  // quotes when parsing a clause rather than guessing what the user meant.
  const pieces:string[]=[]; let offset=0;
  for(const token of question.matchAll(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]|;/gu)) {
    if(token[0]===';') {pieces.push(question.slice(offset,token.index));offset=token.index!+1;}
  }
  pieces.push(question.slice(offset));
  let base=pieces[0].trim();
  const clauses=pieces.slice(1);
  const filters:GuidedAgentFilters={};
  const values:Record<string,string>={};
  // Natural single status/direction prefix only, never words inside a name.
  const prefix=base.match(/^([\p{L}]+)\s+(.+)$/u);
  const head=prefix&&foldFilter(prefix[2]);
  if(prefix&&head&&/^(?:shipments?|deliveries|purchase orders?|stock transfers?|recorded transfers?|posilj\w*|isporuk\w*|narudzbenic\w*|transfer\w*|prijenos\w*)\b/u.test(head)) {
    const status=matchFilterValue(filterStatuses[operation],prefix[1]);
    const direction=transfer?matchFilterValue(filterDirections,prefix[1]):undefined;
    if(status||direction) {if(status)values.status=status;else values.direction=direction!;base=prefix[2];}
  }
  if(commercial && /^(?:which (?:shipments|deliveries) are late|koje isporuke kasne)\??$/u.test(foldFilter(base)) && operation==='read_shipment_lines') values.status='overdue';
  if(!commercial&&!range) return {kind:'none'};
  // Recognize a single explicit ISO interval at the end of the question as
  // well as labelled clauses. Only remove the unquoted suffix; preserve names.
  const interval=base.match(/\s+(?:from|od)\s+(\d{4}-\d{2}-\d{2})\s+(?:through|to|do)\s+(\d{4}-\d{2}-\d{2})\??$/iu);
  if(interval) {
    if(!explicitFilterDate(interval[1])||!explicitFilterDate(interval[2])) return {kind:'manual'};
    values.from=interval[1];values.through=interval[2];base=base.slice(0,interval.index).trim();
  }
  const unquotedRelative=base.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu,' ');
  if(/\b(?:last (?:[0-9]+ days|week|month|year)|previous (?:week|month|year)|(?:zadnjih|posljednjih) [0-9]+ dana|prosl\w* (?:tjed\w*|mjesec\w*|godin\w*))\b/u.test(foldFilter(unquotedRelative)))return {kind:'manual'};
  if(!clauses.length && !Object.keys(values).length) {
    const unquoted=base.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu,' ');
    // Relative/ambiguous dates require manual clarification, not a local clock.
    return (commercial||range)&&(/\b(?:today|yesterday|tomorrow|last (?:week|month|year)|this (?:week|month|year)|danas|jucer|sutra|prosl\w* (?:tjed\w*|mjesec\w*|godin\w*)|ov\w* (?:tjed\w*|mjesec\w*|godin\w*))\b/u.test(foldFilter(unquoted))||/\d{4}-\d{2}-\d{2}/u.test(unquoted))?{kind:'manual'}:{kind:'none'};
  }
  const unquotedBase=base.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu,' ');
  if(/["“”„]/u.test(unquotedBase)||/\d{4}-\d{2}-\d{2}/u.test(unquotedBase)||/\b(?:today|yesterday|tomorrow|last (?:week|month|year)|this (?:week|month|year)|danas|jucer|sutra|prosl\w* (?:tjed\w*|mjesec\w*|godin\w*)|ov\w* (?:tjed\w*|mjesec\w*|godin\w*))\b/u.test(foldFilter(unquotedBase))) return {kind:'manual'};
  const labels:Record<string,string>={'status':'status','direction':'direction','smjer':'direction','as of':'asOf','reference date':'asOf','referentni datum':'asOf','from':'from','od':'from','through':'through','to':'through','do':'through','until exclusive':'exclusive','do iskljucivo':'exclusive'};
  for(const raw of clauses) {
    const m=raw.trim().replace(/\?$/u,'').match(/^([^:]+):\s*(.+)$/u);
    if(!m) return {kind:'manual'};
    const label=foldFilter(m[1]);
    if(!Object.prototype.hasOwnProperty.call(labels,label)) return {kind:'manual'};
    const key=labels[label];
    if(Object.prototype.hasOwnProperty.call(values,key)) return {kind:'manual'};
    if(key==='status'||key==='direction') {
      const val=key==='status'?matchFilterValue(filterStatuses[operation],m[2]):transfer?matchFilterValue(filterDirections,m[2]):undefined;
      if(!val) return {kind:'manual'}; values[key]=val;
    } else {
      const val=m[2].trim(); if(!explicitFilterDate(val)) return {kind:'manual'}; values[key]=val;
    }
  }
  if(values.status) filters.status=values.status;
  if(values.direction) filters.direction=values.direction;
  if(commercial) {
    if(values.exclusive||values.direction||values.from&&values.through&&values.from>values.through) return {kind:'manual'};
    if(values.asOf) filters.asOf=values.asOf;
    if(values.from) filters.from=values.from;
    if(values.through) filters.through=values.through;
  } else {
    if(values.asOf||values.through&&values.exclusive) return {kind:'manual'};
    if(values.from||values.through||values.exclusive) {
      const end=values.exclusive||(values.through?nextFilterDay(values.through):'');
      if(!values.from||!validMovementRange(values.from,end)) return {kind:'manual'};
      filters.start=values.from; filters.endExclusive=end;
    }
  }
  return Object.keys(filters).length?{kind:'suggested',filters,targetQuestion:base}:{kind:'none'};
}


// Explicit supplier labels survive failed filter parsing. No ID or permission
// is inferred, and labels inside quoted product names are not constraints.
export function explicitCommercialSupplier(question:string, operation:StockAgentReadOperation):boolean {
  if(operation!=='read_shipment_lines'&&operation!=='read_purchase_order_lines') return false;
  const unquoted=question.replace(/"[^"\r\n]+"|“[^”\r\n]+”|„[^“”\r\n]+[“”]/gu,' ');
  return /(?:^|[\s;])(?:supplier|dobavljac)\s*:/u.test(foldFilter(unquoted));
}

export type ClarificationInput = {
  question:string; permitted:boolean; operationChoice:boolean; targetReady:boolean;
  stale:boolean; supplierRequired:boolean; supplierReady:boolean; filteredModeRequired:boolean;
  referenceRequired:boolean; referenceValid:boolean; rangeInvalid:boolean;
  commercialRangeInvalid:boolean; warehouseInvalid:boolean; filtersNeedReview:boolean;
  explicitScopeNeeded:boolean; explicitScopeAccepted:boolean;
  writeLike?:boolean; unavailableTopic?:boolean; singleTopicChosen?:boolean;
};
// Ordered, local missing-information checklist, never a request or an auth gate
// replacement. The component uses the same checklist for UI and submit.
export function stockAgentClarification(input:ClarificationInput) {
  const issues: string[]=[];
  if(!input.question.trim()) issues.push('question');
  if(input.writeLike) issues.push('readOnly');
  if(!input.permitted||input.unavailableTopic) issues.push('permission');
  if(input.singleTopicChosen===false) issues.push('singleTopic');
  if(input.operationChoice) issues.push('operation');
  if(!input.targetReady||input.stale) issues.push('target');
  if(input.filtersNeedReview||input.filteredModeRequired) issues.push('filters');
  if(input.supplierRequired&&!input.supplierReady) issues.push('supplier');
  if(input.referenceRequired&&!input.referenceValid) issues.push('reference');
  if(input.rangeInvalid||input.commercialRangeInvalid) issues.push('range');
  if(input.warehouseInvalid) issues.push('warehouse');
  if(input.explicitScopeNeeded&&!input.explicitScopeAccepted) issues.push('scope');
  return issues;
}

// Follow-up reuse is deliberately narrow: a generic read question or an exact
// same-target phrase can offer the previous target, never a new named entity.
// This is an advisory UI rule, not authorization or general language parsing.
function ordinaryFollowUpHint(question:string, operation:StockAgentReadOperation):boolean {
  const filters=suggestStockAgentFilters(question,operation);
  if(filters.kind==='manual')return false;
  const base=filters.kind==='suggested'?filters.targetQuestion:question;
  if(/["“”„:;]/u.test(base))return false;
  const hint=suggestStockAgentRead(base,[operation]);
  if(hint.writeLike||hint.ambiguous)return false;
  const text=foldFilter(base).replace(/\?$/u,'').trim().replace(/^(?:and |what about |a sto je s |a )/u,'');
  const generic:Record<StockAgentReadOperation,readonly string[]>={
    read_stock_position:['current stock','available stock','stock on hand','free stock','trenutna zaliha','raspoloziva zaliha','slobodna zaliha','koliko imamo','now','sada'],
    read_stock_movements:['stock movements','movement history','kretanja zaliha','povijest kretanja zaliha','promet zaliha'],
    read_shipment_lines:['shipments','deliveries','posiljke','isporuke'],
    read_purchase_order_lines:['purchase orders','narudzbenice'],
    read_replenishment_need:['replenishment need','what should we order','potreba za nabavom','sto trebamo naruciti'],
    read_warehouse_replenishment:['warehouse shortages','warehouse minimum gaps','manjak cijelog skladista'],
    read_stock_transfers:['stock transfers','recorded transfers','transferi zaliha','evidentirani transferi zaliha'],
    read_product_procurement_context:['supplier catalog','product catalog','katalog dobavljaca','katalog proizvoda','koji dobavljac']
  };
  // Reuse always means the complete exact previous selection, not a projected
  // product or location. Do not interpret an arbitrary noun as an anaphor.
  const suffix=operation==='read_warehouse_replenishment'
    ? /(?: for the same warehouse| for same warehouse| za isto skladiste)$/u
    : /(?: for the same product and location| for the same product| for same product| za isti proizvod i lokaciju| za isti proizvod)$/u;
  const stripped=text.replace(suffix,'');
  return generic[operation].includes(stripped);
}

export function stockAgentFollowUpTarget(operation:StockAgentReadOperation, target:{product_id:string|null;storage_location_id:string|null}|undefined):boolean {
  if(!target)return false;
  const uuid=(v:string|null)=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu.test(v);
  const product=uuid(target.product_id), location=uuid(target.storage_location_id);
  if(operation==='read_purchase_order_lines')return product&&target.storage_location_id===null;
  if(operation==='read_warehouse_replenishment')return target.product_id===null&&location;
  if(operation==='read_product_procurement_context')return product&&(location||target.storage_location_id===null);
  return product&&location;
}

// 02AF: only an explicit same-target phrase can carry a new supplier or
// relative period into reuse. Never infer a supplier ID or use the device clock.
export type FollowUpPeriod = 'previous_month'|'previous_week'|'last_30_days'|'last_7_days';
const followPeriodSuffix = /\s+(last month|previous month|last week|previous week|last 30 days|last 7 days|prosli mjesec|proslog mjeseca|prosli tjedan|proslog tjedna|zadnjih 30 dana|posljednjih 30 dana|zadnjih 7 dana|posljednjih 7 dana)$/u;
const periodKeys:Record<string,FollowUpPeriod> = {'last month':'previous_month','previous month':'previous_month','prosli mjesec':'previous_month','proslog mjeseca':'previous_month','last week':'previous_week','previous week':'previous_week','prosli tjedan':'previous_week','proslog tjedna':'previous_week','last 30 days':'last_30_days','zadnjih 30 dana':'last_30_days','posljednjih 30 dana':'last_30_days','last 7 days':'last_7_days','zadnjih 7 dana':'last_7_days','posljednjih 7 dana':'last_7_days'};
export function stockAgentFollowUpClarification(question:string, operation:StockAgentReadOperation):{supplier?:string;period?:FollowUpPeriod;filters?:GuidedAgentFilters}|null {
  const commercial=operation==='read_shipment_lines'||operation==='read_purchase_order_lines';
  if(!commercial&&operation!=='read_stock_movements'&&operation!=='read_stock_transfers')return null;
  const intent=suggestStockAgentRead(question,[operation]);
  if(intent.writeLike||intent.ambiguous||intent.options.length!==1)return null;
  const clauses=splitAgentClauses(question);if(!clauses)return null;
  let supplier:string|undefined;const rest:string[]=[];
  for(const clause of clauses.slice(1)){
    const m=clause.match(/^([^:]+):\s*(.+)$/u);if(!m)return null;
    if(['supplier','dobavljac'].includes(foldFilter(m[1]))){
      if(!commercial||supplier!==undefined)return null;
      const name=explicitAgentName(m[2]);if(!name||name.includes(';'))return null;supplier=name;
    }else rest.push(clause);
  }
  let base=foldFilter(clauses[0]);
  const periodMatch=base.match(followPeriodSuffix);
  const period=periodMatch?periodKeys[periodMatch[1]]:undefined;
  if(periodMatch)base=base.slice(0,periodMatch.index).trim();
  if(!supplier&&!period)return null;
  // Relative periods cannot coexist with absolute dates or reference anchors.
  if(period&&rest.some(c=>! /^(?:status|direction|smjer)\s*:/u.test(foldFilter(c))))return null;
  const hint=parseStockAgentFilters([base,...rest].join('; '),operation);
  if(hint.kind==='manual')return null;
  const target=hint.kind==='suggested'?hint.targetQuestion:base;
  if(!/(?: for the same product and location| for the same product| for same product| za isti proizvod i lokaciju| za isti proizvod)$/u.test(target)||!ordinaryFollowUpHint(target,operation))return null;
  if(period&&hint.kind==='suggested'&&Object.keys(hint.filters).some(k=>k!=='status'&&k!=='direction'))return null;
  return {...(supplier?{supplier}:{}),...(period?{period}:{}),...(hint.kind==='suggested'?{filters:hint.filters}:{})};
}
export function stockAgentFollowUpHint(question:string,operation:StockAgentReadOperation):boolean {
  return ordinaryFollowUpHint(question,operation)||!!stockAgentFollowUpClarification(question,operation);
}
// Calendar calculations are based exclusively on an explicitly entered anchor.
// Rolling periods include the anchor day; previous week is Monday–Sunday.
export function stockAgentRelativeRange(period:FollowUpPeriod,anchor:string):{from:string;through:string;endExclusive:string}|null {
  if(!explicitFilterDate(anchor))return null;
  const start=new Date(anchor+'T00:00:00Z'),end=new Date(start.getTime());
  if(period==='previous_month') {end.setUTCDate(1);start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-1);}
  else if(period==='previous_week'){end.setUTCDate(end.getUTCDate()-((end.getUTCDay()+6)%7));start.setTime(end.getTime());start.setUTCDate(start.getUTCDate()-7);}
  else if(period==='last_30_days'||period==='last_7_days'){end.setUTCDate(end.getUTCDate()+1);start.setUTCDate(start.getUTCDate()-(period==='last_30_days'?29:6));}
  else return null;
  const from=start.toISOString().slice(0,10),endExclusive=end.toISOString().slice(0,10);
  const through=new Date(end.getTime()-86400000).toISOString().slice(0,10);
  return explicitFilterDate(from)&&explicitFilterDate(through)&&explicitFilterDate(endExclusive)&&validMovementRange(from,endExclusive)?{from,through,endExclusive}:null;
}

// 02AI: a fresh exact named target may carry a single explicitly requested
// relative period. Reuse existing guided lookup and filter grammar; never infer
// IDs, parse a quoted name as a date, or carry old scope into the fresh draft.
export function stockAgentNewTargetPeriod(question:string,operation:StockAgentReadOperation):{period:FollowUpPeriod;lookup:GuidedAgentLookup;filters?:GuidedAgentFilters}|null {
  if(!['read_stock_movements','read_stock_transfers','read_shipment_lines','read_purchase_order_lines'].includes(operation))return null;
  const intent=suggestStockAgentRead(question,[operation]);
  if(intent.writeLike||intent.ambiguous||intent.options.length!==1)return null;
  const clauses=splitAgentClauses(question);if(!clauses)return null;
  let base=clauses[0],period:FollowUpPeriod|undefined;const rest:string[]=[];
  // Match a suffix outside quoted names, preserving original case and accents.
  const suffix=base.match(/\s+(last month|previous month|last week|previous week|last 30 days|last 7 days|pro[sš]li mjesec|pro[sš]log mjeseca|pro[sš]li tjedan|pro[sš]log tjedna|zadnjih 30 dana|posljednjih 30 dana|zadnjih 7 dana|posljednjih 7 dana)$/iu);
  if(suffix){period=periodKeys[foldFilter(suffix[1])];base=base.slice(0,suffix.index).trim();}
  for(const clause of clauses.slice(1)){
    const m=clause.match(/^([^:]+):\s*(.+)$/u);if(!m)return null;
    const label=foldFilter(m[1]);
    if(label==='period'||label==='razdoblje'){if(period)return null;period=periodKeys[foldFilter(m[2])];if(!period)return null;}
    else if(['product','proizvod','supplier','dobavljac','status','direction','smjer'].includes(label))rest.push(clause);
    else return null;
  }
  if(!period||/(?: for (?:the )?same product(?: and location)?| za isti proizvod(?: i lokaciju)?)$/u.test(foldFilter(base)))return null;
  const stripped=[base,...rest].join('; ');
  const lookup=guidedStockAgentLookup(stripped,operation);
  if(!lookup)return null;
  const hint=suggestStockAgentFilters(stripped,operation);
  if(hint.kind==='manual'||(hint.kind==='suggested'&&Object.keys(hint.filters).some(k=>k!=='status'&&k!=='direction')))return null;
  return {period,lookup,...(hint.kind==='suggested'?{filters:hint.filters}:{})};
}

// Fresh warehouse reads deliberately allow an existing stock-position anchor;
// unlike historical reuse, this is an explicit current selection.
export function stockAgentExactReadTarget(operation:StockAgentReadOperation,target:{product_id:string|null;storage_location_id:string|null}|undefined):boolean {
  if(operation==='read_warehouse_replenishment'&&target?.product_id!==null)
    return stockAgentFollowUpTarget('read_stock_position',target);
  return stockAgentFollowUpTarget(operation,target);
}


// 02BD: bounded natural-question preparation. This is a local parser, not a
// model with permission to invent tools, IDs or filters. Unsupported or mixed
// questions must not be silently reduced to an unrelated read.
type NaturalPlan = {kind:'blocked'} | {kind:'clarify'} | {kind:'shortages'} | {kind:'lookup';operation:StockAgentReadOperation;lookup:GuidedAgentLookup;filters:Exclude<FilterHint,{kind:'manual'}>;locationTerm?:string};
export function naturalStockAgentPlan(question:string, allowed:readonly StockAgentReadOperation[]):NaturalPlan {
  const folded=foldFilter(question).replace(/[?!.]+$/u,'').trim();
  const suggestion=suggestStockAgentRead(question,allowed);
  if(suggestion.writeLike)return {kind:'blocked'};
  const compound=question.trim().replace(/\?$/u,'').match(/^(?:stock and replenishment(?: need)? for|zaliha i potreba za nabavom(?: proizvoda)?|trebamo li (?:nabaviti|naručiti|naruciti) još(?: proizvoda)?|trebamo li (?:nabaviti|naručiti|naruciti) jos(?: proizvoda)?|do we need to order more)\s+(.+)$/iu);
  if(compound){
    if(!allowed.includes('read_stock_position')||!allowed.includes('read_replenishment_need'))return {kind:'blocked'};
    return naturalStockAgentPlan(`Replenishment need for ${compound[1]}`,allowed);
  }
  if(suggestion.unavailableTopic)return {kind:'blocked'};
  // Match whole questions only; never ignore a requested warehouse or date.
  if(/^(?:koji proizvodi (?:trenutno )?imaju zalih[eu] ispod minimalne kolicine|koji su proizvodi ispod minimuma|koje (?:su )?zalihe (?:trenutno )?ispod minimuma|(?:which|what) products (?:are|have stock) below (?:the )?minimum(?: stock(?: level)?)?|(?:show|list) (?:me )?(?:all )?products below (?:the )?minimum)$/u.test(folded))return allowed.includes('read_stock_position')?{kind:'shortages'}:{kind:'blocked'};
  if(suggestion.ambiguous)return {kind:'clarify'};
  const op=suggestion.options[0]?.id;
  // One existing combined evidence operation covers current stock, minimum gap,
  // incoming shipments and approved commitments for an exact product/location.
  const need=question.trim().replace(/\?$/u,'').match(/^(?:replenishment need for|potreba za nabavom(?: proizvoda)?)\s+(.+?)\s+(?:in warehouse|in location|u skladištu|u skladistu|na lokaciji)\s+(.+)$/iu);
  if(need&&op==='read_replenishment_need'){
    const clean=(v:string)=>v.trim().replace(/^"([^"\r\n]+)"$/u,'$1');
    const term=clean(need[1]),locationTerm=clean(need[2]);
    if(!allowed.includes(op))return {kind:'blocked'};
    if([term,locationTerm].some(v=>!validGuidedLookupTerm(v)||!/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(v)||/\b(?:and|or|i|ili|od|do|from|through|last|yesterday|danas|jucer|prosli|in|u|at|na)\b/u.test(foldFilter(v))))return {kind:'clarify'};
    return {kind:'lookup',operation:op,lookup:{term,route:'positions?q=',kind:'position',supplierFilter:false},filters:{kind:'none'},locationTerm};
  }
  // Croatian and English everyday stock questions, with an optional exact
  // warehouse. Parse the entire target, including the location: a missing
  // requested warehouse must never become a different warehouse's balance.
  const basic=question.trim().replace(/\?$/u,'').match(/^(?:koliko\s+(?:imam|imamo|ima|je|ih ima)(?:\s+trenutno)?(?:\s+na zalihi)?(?:\s+proizvoda)?|koliko\s+(?:je\s+)?na zalihi|how many|how much (?:stock|inventory)(?: is there)?(?: of)?|what is the (?:current )?stock (?:of|for))\s+(.+)$/iu);
  if((!op||op==='read_stock_position')&&basic){
    const remainder=basic[1].trim();
    const location=remainder.match(/^(.*?)\s+(?:u skladištu|u skladistu|na lokaciji|at|in warehouse|in location)\s+(.+)$/iu);
    const productRaw=(location?location[1]:remainder).replace(/\s+(?:na zalihi|are in stock|is in stock)$/iu,'').trim();
    const clean=(v:string)=>v.trim().replace(/^(?:"([^"\r\n]+)"|“([^”\r\n]+)”|„([^“”\r\n]+)[“”])$/u,(_m,a,b,c)=>a??b??c);
    const product=clean(productRaw),place=location?clean(location[2]):undefined;
    const safe=(term:string)=>validGuidedLookupTerm(term)&&/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(term)&&!/\b(?:ispod|iznad|minimum\w*|sv[ei]|ukupno|zbroj|total|all|below|above|minimum|compare|usporedi|jucer|yesterday|prosli|last|between|izmedu|od|do|ili|or|and|i|u|at|in|na|today|danas|trenutno)\b/u.test(foldFilter(term));
    if(!allowed.includes('read_stock_position'))return {kind:'blocked'};
    if(!safe(product)||place!==undefined&&!safe(place))return {kind:'clarify'};
    return {kind:'lookup',operation:'read_stock_position',lookup:{term:product,route:'positions?q=',kind:'position',supplierFilter:false},filters:{kind:'none'},...(place?{locationTerm:place}:{})};
  }
  if(!op)return {kind:'clarify'};
  const operation=op;
  const filters=suggestStockAgentFilters(question,operation);
  if(filters.kind==='manual'||stockAgentNewTargetPeriod(question,operation)||stockAgentFollowUpClarification(question,operation)||explicitCommercialSupplier(question,operation))return {kind:'clarify'};
  let lookup=guidedStockAgentLookup(question,operation);
  if(!lookup){
    const source=(filters.kind==='suggested'?filters.targetQuestion:question).trim().replace(/\?$/u,'').trim();
    const match=source.match(/^(?:kretanja zaliha|povijest kretanja zaliha|pošiljke|posiljke|isporuke|narudžbenice|narudzbenice|potreba za nabavom|transferi zaliha|katalog proizvoda|katalog dobavljača|katalog dobavljaca|manjak u skladištu|manjak u skladistu)\s+(?:za\s+)?(.+)$/iu);
    if(match){const term=match[1].replace(/^"([^"\r\n]+)"$/u,'$1').trim();if(validGuidedLookupTerm(term)&&/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(term)&&!/\b(?:i|ili|od|do|u|danas|jucer|prosli|kasne|otvorene)\b/u.test(foldFilter(term))){
      const route=operation==='read_warehouse_replenishment'?'entities?kind=warehouse&q=':operation==='read_product_procurement_context'?'entities?kind=product&q=':operation==='read_purchase_order_lines'?'purchase-order-products?q=':operation==='read_shipment_lines'?'shipment-positions?q=':operation==='read_stock_movements'?'historical-positions?q=':'positions?q=';
      lookup={term,route,kind:operation==='read_warehouse_replenishment'?'warehouse':operation==='read_product_procurement_context'?'product':'position',supplierFilter:false};
    }}
  }
  if(!lookup||lookup.supplierFilter||lookup.kind==='supplier')return {kind:'clarify'};
  // The advisory grammar accepts quoted names even in free-form sentences.
  // For automatic preparation accept only a complete supported topic + name;
  // do not drop arbitrary words before/after a quoted target.
  const base=(filters.kind==='suggested'?filters.targetQuestion:question).trim().replace(/\?$/u,'').trim();
  const topic=stockAgentReadSuggestions.find(x=>x.id===operation)!;
  const quoted=[...base.matchAll(/"([^"\r\n]+)"|“([^”\r\n]+)”|„([^“”\r\n]+)[“”]/gu)];
  let head:string;
  if(quoted.length===1){const q=quoted[0];if(base.slice(q.index!+q[0].length).trim())return {kind:'clarify'};head=base.slice(0,q.index!).trim();}
  else {if(!foldFilter(base).endsWith(foldFilter(lookup.term)))return {kind:'clarify'};head=base.slice(0,base.length-lookup.term.length).trim();}
  head=foldFilter(head).replace(/(?:\s+(?:for|of|in|za|u))?\s*(?:(?:product|proizvod|warehouse|skladiste|location|lokacija)\s*:\s*)?$/u,'').trim();
  const match=head.match(topic.pattern);
  if(!match||match[0]!==head)return {kind:'clarify'};
  return {kind:'lookup',operation,lookup,filters};
}

// A lookup is not authority. Never guess a unique partial name or choose from
// a truncated result. Exact name/SKU matches can still have multiple locations.
export function naturalExactCandidates<T extends {product_name?:string;storage_location_name?:string;sku?:string|null}>(rows:readonly T[],term:string,kind:'position'|'product'|'warehouse',truncated:boolean,locationTerm?:string):T[] {
  if(truncated)return [];
  const key=foldFilter(term);
  return rows.filter(row=>(kind==='warehouse'?[row.storage_location_name]:[row.product_name,row.sku]).some(v=>typeof v==='string'&&foldFilter(v)===key)&&(!locationTerm||typeof row.storage_location_name==='string'&&foldFilter(row.storage_location_name)===foldFilter(locationTerm)));
}

// 02BF: the previous successful local answer is a name/scope hint only, not
// permission or cached evidence. Every follow-up is a fresh server read.
export type HistoryFilter={period:FollowUpPeriod|'fixed';start_date?:string;end_date_exclusive?:string;direction?:'all'|'incoming'|'outgoing';status?:'all'|'draft'|'executed'|'cancelled'};
export type HistoryAnchor={operation:'stock_activity'|'movement_and_transfers'|'read_stock_movements'|'read_stock_transfers';filter:HistoryFilter;pending?:boolean;scopeUnresolved?:boolean};
export type CommercialFilter={commercial_status:'all'|'open'|'overdue'|'draft'|'submitted'|'approved'|'completed'|'cancelled'|'pending'|'partial'|'received';commercial_period:FollowUpPeriod|'week_end'|'month_end'|'next_week'|'fixed'|'all';supplier?:string;from_date?:string;through_date?:string};
export type CommercialAnchor={filter:CommercialFilter;pending?:boolean;operation?:'catalog_and_orders'|'read_purchase_order_lines'};
export type NaturalReadAnchor={product:string;location?:string;history?:HistoryAnchor;commercial?:CommercialAnchor;shipment?:{filter:CommercialFilter;pending?:boolean};procurement?:ProcurementAnchor};
export function naturalFollowUpPlan(question:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):NaturalPlan|null {
  const q=foldFilter(question).replace(/[?!.]+$/u,'').trim();
  const stock=/^(?:a )?(?:koliko (?:ih )?je (?:raspolozivo|rezervirano|na zalihi)|koliko ih (?:imamo|ima)(?: sada)?|koliko (?:je )?slobodno|koliko ih je slobodno|koliko ih imamo na zalihi|(?:and )?how many (?:are )?(?:available|reserved|in stock)(?: now)?|(?:and )?how much is (?:available|reserved))(?: (?:na svim lokacijama|u svim skladistima|across all locations|in all warehouses))?$/u;
  const need=/^(?:a )?(?:sto (?:jos )?stize|koliko (?:ih )?stize|koliko (?:je )?naruceno|trebamo li (?:ga|ih|to) (?:jos )?(?:naruciti|nabaviti)|kolika je potreba za nabavom|(?:and )?what is (?:coming|on order)|(?:and )?how many are (?:incoming|on order)|(?:and )?do we need to order more)(?: (?:na svim lokacijama|u svim skladistima|across all locations|in all warehouses))?$/u;
  const op=stock.test(q)?'read_stock_position':need.test(q)?'read_replenishment_need':null;
  if(!op)return null;
  if(!allowed.includes(op))return {kind:'blocked'};
  if(!anchor||!validGuidedLookupTerm(anchor.product)||anchor.history?.pending||anchor.history?.scopeUnresolved||anchor.commercial?.pending||anchor.procurement?.pending||anchor.shipment?.pending)return {kind:'clarify'};
  // An undated fallback must not silently erase a previous dated or restricted procurement scope.
  if(op==='read_replenishment_need'&&(anchor.history||anchor.commercial||anchor.procurement||anchor.shipment))return {kind:'clarify'};
  const all=/(?:na svim lokacijama|u svim skladistima|across all locations|in all warehouses)$/u.test(q);
  return {kind:'lookup',operation:op,lookup:{term:anchor.product,route:'positions?q=',kind:'position',supplierFilter:false},filters:{kind:'none'},...(!all&&anchor.location?{locationTerm:anchor.location}:{})};
}

// 02BG: deterministic local operational reports. This is not a new model
// tool: the fixed combined catalog/order workflow requires BOTH permissions.
export type OperationalRead = Exclude<StockAgentReadOperation,'read_stock_position'|'read_replenishment_need'>|'catalog_and_orders'|'movement_and_transfers'|'stock_activity';
export type OperationalPlan = {kind:'blocked'}|{kind:'clarify';pending?:OperationalClarification}|{kind:'report';operation:OperationalRead;product?:string;location?:string;history?:HistoryFilter;commercial?:CommercialFilter};
const reportTopics:Record<OperationalRead,readonly StockAgentReadOperation[]>={
  stock_activity:['read_stock_position','read_stock_movements','read_stock_transfers','read_shipment_lines'],movement_and_transfers:['read_stock_movements','read_stock_transfers'],read_stock_movements:['read_stock_movements'],read_shipment_lines:['read_shipment_lines'],read_purchase_order_lines:['read_purchase_order_lines'],read_stock_transfers:['read_stock_transfers'],read_product_procurement_context:['read_product_procurement_context'],read_warehouse_replenishment:['read_warehouse_replenishment'],catalog_and_orders:['read_product_procurement_context','read_purchase_order_lines']
};
const reportLocationOps=new Set<OperationalRead>(['read_stock_movements','read_shipment_lines','read_stock_transfers']);
const safeReportTerm=(v:string)=>validGuidedLookupTerm(v)&&/^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(v)&&!/\b(?:and|or|i|ili|od|do|from|through|to|with|between|before|after|last|previous|next|yesterday|today|danas|jucer|prosli|zadnjih|posljednjih|in|u|at|na|only|samo|except|osim|open|otvorene|kasne|overdue|status|supplier|dobavljac|compare|usporedi)\b/u.test(foldFilter(v));
const reportHead:readonly [RegExp,OperationalRead][]=[
  [/^(?:suppliers and purchase orders for|purchase orders and suppliers for|dobavljači i narudžbenice za|dobavljaci i narudzbenice za|narudžbenice i dobavljači za|narudzbenice i dobavljaci za)\s+(.+)$/iu,'catalog_and_orders'],
  [/^(?:stock movements for|kretanja zaliha za|povijest kretanja zaliha za)\s+(.+)$/iu,'read_stock_movements'],
  [/^(?:shipments for|deliveries for|isporuke za|pošiljke za|posiljke za)\s+(.+)$/iu,'read_shipment_lines'],
  [/^(?:purchase orders for|narudžbenice za|narudzbenice za)\s+(.+)$/iu,'read_purchase_order_lines'],
  [/^(?:stock transfers for|transferi zaliha za|transferi za)\s+(.+)$/iu,'read_stock_transfers'],
  [/^(?:product catalog for|suppliers for|who supplies|katalog proizvoda za|dobavljači za|dobavljaci za|tko dobavlja)\s+(.+)$/iu,'read_product_procurement_context'],
  [/^(?:warehouse shortages in|manjak u skladištu|manjak u skladistu)\s+(.+)$/iu,'read_warehouse_replenishment']
];
// 02BL: an explicit topic change can carry the resolved calendar interval,
// never silently convert a warehouse report into an organization report or
// transfer an unrelated status/supplier filter. Existing readers do fresh reads.
// Only a resolved target can supply a prior calendar interval. Use inclusive
// dates for commercial/procurement queries and convert the historical end once.
function resolvedNaturalInterval(anchor:NaturalReadAnchor|null):{from:string;through:string}|null {
  if(!anchor||!safeReportTerm(anchor.product)||anchor.history?.pending||anchor.commercial?.pending||anchor.procurement?.pending||anchor.shipment?.pending)return null;
  const h=anchor.history?.filter,c=anchor.commercial?.filter??anchor.shipment?.filter;
  let from:string|undefined,through:string|undefined;
  if(h?.period==='fixed'&&h.start_date&&h.end_date_exclusive&&validMovementRange(h.start_date,h.end_date_exclusive)){
    from=h.start_date;through=new Date(Date.parse(h.end_date_exclusive+'T00:00:00Z')-86400000).toISOString().slice(0,10);
  }else if(c?.commercial_period==='fixed'){from=c.from_date;through=c.through_date;}
  else if(anchor.procurement){from=anchor.procurement.from;through=anchor.procurement.through;}
  return from&&through&&explicitFilterDate(from)&&explicitFilterDate(through)&&from<=through?{from,through}:null;
}
function naturalCrossTopicPlan(raw:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):OperationalPlan|null {
  const reply=raw.replace(/^(?:a|and)\s+/iu,'');
  const same=reply.match(/^(.+?)\s+(?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)$/iu);
  if(!same)return null;
  const topic=same[1].trim(),interval=resolvedNaturalInterval(anchor);
  if(!anchor||!interval)return {kind:'clarify'};
  const {from,through}=interval,c=anchor.commercial?.filter;
  const orders=foldFilter(topic).match(/^(?:(samo |only )?(otvorene|open|odobrene|approved|sve|all) )?(?:narudzbenice i povezani primitci|narudzbenice i primitci|purchase orders and linked receipts|dobavljaci,? narudzbenice i primitci|suppliers,? purchase orders and linked receipts) (?:na razini organizacije|across the organization)$/u);
  if(orders){
    if(!reportTopics.catalog_and_orders.every(x=>allowed.includes(x)))return {kind:'blocked'};
    const status=orders[2],commercial_status:CommercialFilter['commercial_status']=status==='open'||status==='otvorene'?'open':status==='approved'||status==='odobrene'?'approved':status==='all'||status==='sve'?'all':c?.commercial_status??(anchor.procurement?'open':'all');
    // An explicit switch from a warehouse to organization-wide order dates.
    return {kind:'report',operation:'catalog_and_orders',product:anchor.product,commercial:{commercial_status,commercial_period:'fixed',from_date:from,through_date:through,...(c?.supplier?{supplier:c.supplier}:{})}};
  }
  const activity=topic.match(/^(stanje i aktivnost zaliha|stock and activity|kretanja zaliha i transferi|stock movements and transfers|kretanja zaliha|stock movements)(?:\s+(?:u skladištu|u skladistu|in warehouse)\s+(.+))?$/iu);
  if(activity){
    const t=foldFilter(activity[1]);const operation:HistoryAnchor['operation']=/aktivnost|activity/u.test(t)?'stock_activity':/transfer/u.test(t)?'movement_and_transfers':'read_stock_movements';
    if(!reportTopics[operation].every(x=>allowed.includes(x)))return {kind:'blocked'};
    const location=activity[2]?.trim()??anchor.location;
    if(!location||!safeReportTerm(location))return {kind:'clarify'};
    const end=new Date(through+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+1);const exclusive=end.toISOString().slice(0,10);
    if(!validMovementRange(from,exclusive))return {kind:'clarify'};
    return {kind:'report',operation,product:anchor.product,location,history:{period:'fixed',start_date:from,end_date_exclusive:exclusive}};
  }
  return {kind:'clarify'};
}
// 02BN: a short switch to linked orders must not become an undated read.
// A warehouse-to-organization scope change is confirmed with a short reply;
// the pending request contains the complete fixed filter, never data or authority.
function datedCommercialContinuation(raw:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):OperationalPlan|null {
  const short=foldFilter(raw).replace(/ (?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)$/u,'');
  const match=short.match(/^(?:a |and )?(?:(?:samo |only )?(otvorene|open|odobrene|approved|sve|all) )?(narudzbenice(?: i (?:povezani )?primitci)?|purchase orders(?: and (?:linked )?receipts)?|dobavljaci,? narudzbenice i primitci|suppliers,? purchase orders and linked receipts)(?: (na razini organizacije|across the organization))?$/u);
  if(!match||!anchor?.history&&!anchor?.procurement&&!anchor?.commercial&&!anchor?.shipment)return null;
  // In an already commercial report, status-only replies use the current
  // report's existing operation (including catalog if it was requested).
  const plain=/^(?:narudzbenice|purchase orders)$/u.test(match[2]);
  if(anchor.commercial&&plain&&match[1])return null;
  const operation=plain?'read_purchase_order_lines':'catalog_and_orders';
  if(!reportTopics[operation].every(x=>allowed.includes(x)))return {kind:'blocked'};
  const interval=resolvedNaturalInterval(anchor);
  if(anchor.history?.scopeUnresolved||anchor.commercial?.pending||(!interval&&(anchor.commercial?.filter.commercial_period!=='all'||short!==foldFilter(raw))))return {kind:'clarify'};
  const old=anchor.commercial?.filter,status=match[1],supplier=old?.supplier??anchor.shipment?.filter.supplier;
  const commercial:CommercialFilter={commercial_status:status==='open'||status==='otvorene'?'open':status==='approved'||status==='odobrene'?'approved':status==='all'||status==='sve'?'all':old?.commercial_status??(anchor.procurement?'open':'all'),...(interval?{commercial_period:'fixed',from_date:interval.from,through_date:interval.through}:{commercial_period:'all'}),...(supplier?{supplier}:{})};
  if(!anchor.commercial&&!match[3])return {kind:'clarify',pending:{operation,product:anchor.product,reply:'organization',commercial}};
  return {kind:'report',operation,product:anchor.product,commercial};
}
export function naturalOperationalPlan(question:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):OperationalPlan|null {
  const raw=question.trim().replace(/\?$/u,'').trim(),folded=foldFilter(raw);
  if(suggestStockAgentRead(question,allowed).writeLike)return null;
  const shipment=naturalShipmentPlan(raw,allowed,anchor);if(shipment)return shipment;
  if(anchor?.shipment){const orders=datedCommercialContinuation(raw,allowed,anchor);if(orders)return orders;if(/^(?:a |and )/u.test(folded))return {kind:'clarify'};}
  const plainSame=/^(?:a |and )?(?:(?:samo |only )?(?:otvorene|open|odobrene|approved|sve|all) )?(?:narudzbenice|purchase orders)(?: (?:na razini organizacije|across the organization))? (?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)$/u.test(folded);
  if(plainSame){const dated=datedCommercialContinuation(raw,allowed,anchor);if(dated)return dated;}
  const cross=naturalCrossTopicPlan(raw,allowed,anchor);if(cross)return cross;
  const datedOrders=datedCommercialContinuation(raw,allowed,anchor);if(datedOrders)return datedOrders;
  const commercial=naturalCommercialPlan(raw,allowed,anchor);if(commercial)return commercial;
  const history=naturalHistoryPlan(raw,allowed,anchor);if(history)return history; // original blocked path
  const permitted=(op:OperationalRead)=>reportTopics[op].every(x=>allowed.includes(x));
  const result=(op:OperationalRead,product?:string,location?:string):OperationalPlan=>!permitted(op)?{kind:'blocked'}:{kind:'report',operation:op,...(product?{product}:{}),...(location?{location}:{})};
  const continuation:readonly [RegExp,OperationalRead][]=[
    [/^(?:a )?(?:kretanja zaliha|povijest kretanja|(?:and )?stock movements)$/u,'read_stock_movements'],
    [/^(?:a )?(?:isporuke|posiljke|(?:and )?shipments|(?:and )?deliveries)$/u,'read_shipment_lines'],
    [/^(?:a )?(?:transferi|(?:and )?stock transfers)$/u,'read_stock_transfers'],
    [/^(?:a )?(?:narudzbenice|(?:and )?purchase orders)(?: (?:na razini organizacije|across the organization))?$/u,'read_purchase_order_lines'],
    [/^(?:a )?(?:dobavljaci|tko ga dobavlja|tko ih dobavlja|(?:and )?suppliers|(?:and )?who supplies it)(?: (?:na razini organizacije|across the organization))?$/u,'read_product_procurement_context'],
    [/^(?:a )?(?:dobavljaci i narudzbenice|(?:and )?suppliers and purchase orders)(?: (?:na razini organizacije|across the organization))?$/u,'catalog_and_orders']
  ];
  for(const [re,op] of continuation)if(re.test(folded)){
    if(!permitted(op))return {kind:'blocked'};
    if(!anchor||!safeReportTerm(anchor.product)||anchor.history?.pending||anchor.history?.scopeUnresolved||anchor.commercial?.pending||anchor.procurement?.pending)return {kind:'clarify'};
    // The undated single-topic report cannot represent an existing dated or supplier-filtered scope.
    if(anchor.history||anchor.commercial||anchor.procurement||anchor.shipment)return {kind:'clarify'};
    if(anchor.location&&!reportLocationOps.has(op)&&!/(?:na razini organizacije|across the organization)$/u.test(folded))return {kind:'clarify',pending:{operation:op,product:anchor.product,reply:'organization'}};
    return result(op,anchor.product,reportLocationOps.has(op)?anchor.location:undefined);
  }
  for(const [re,op] of reportHead){const m=raw.match(re);if(!m)continue;
    const explicit=m[1].match(/^(.*?)\s+(?:in warehouse|in location|u skladištu|u skladistu|na lokaciji)\s+(.+)$/iu);
    const clean=(v:string)=>v.trim().replace(/^"([^"\r\n]+)"$/u,'$1');
    const term=clean(explicit?explicit[1]:m[1]),location=explicit?clean(explicit[2]):undefined;
    // Existing explicit filter grammar stays available. Do not silently drop
    // dates, suppliers, directions, or other unsupported modifiers.
    if(!safeReportTerm(term)||location!==undefined&&!safeReportTerm(location)||location&&!reportLocationOps.has(op))return null;
    return op==='read_warehouse_replenishment'?result(op,undefined,term):result(op,term,location);
  }
  // Reuse the already validated exact, unfiltered canonical lookup grammar.
  const plan=naturalStockAgentPlan(question,allowed);
  if(plan.kind!=='lookup'||plan.filters.kind!=='none'||!Object.hasOwn(reportTopics,plan.operation)||!safeReportTerm(plan.lookup.term))return null;
  const op=plan.operation as OperationalRead;
  return op==='read_warehouse_replenishment'?result(op,undefined,plan.lookup.term):result(op,plan.lookup.term,plan.locationTerm);
}

// The only retained clarification is a specific pending read in the current UI session.
export type OperationalClarification={operation:OperationalRead;product:string;reply:'organization'|'location';commercial?:CommercialFilter};
export function naturalOperationalReply(question:string,allowed:readonly StockAgentReadOperation[],pending:OperationalClarification|null):OperationalPlan|null{
  if(!pending)return null;
  const raw=question.trim().replace(/\?$/u,'').trim();
  let location:string|undefined;
  if(pending.reply==='organization'){if(!/^(?:na razini organizacije|across the organization)$/u.test(foldFilter(raw)))return null;}
  else{const m=raw.match(/^(?:u skladištu|u skladistu|na lokaciji|in warehouse|in location)\s+(.+)$/iu);if(!m)return null;location=m[1].trim().replace(/^"([^"\r\n]+)"$/u,'$1');if(!safeReportTerm(location)||!reportLocationOps.has(pending.operation))return {kind:'clarify'};}
  if(!reportTopics[pending.operation].every(x=>allowed.includes(x)))return {kind:'blocked'};
  if(!safeReportTerm(pending.product))return {kind:'clarify'};
  if(pending.commercial&&(!['catalog_and_orders','read_purchase_order_lines'].includes(pending.operation)||pending.reply!=='organization'||pending.commercial.commercial_period!=='fixed'||!pending.commercial.from_date||!pending.commercial.through_date||!explicitFilterDate(pending.commercial.from_date)||!explicitFilterDate(pending.commercial.through_date)||pending.commercial.from_date>pending.commercial.through_date||Date.parse(pending.commercial.through_date)-Date.parse(pending.commercial.from_date)>366*86400000))return {kind:'clarify'};
  return {kind:'report',operation:pending.operation,product:pending.product,...(location?{location}:{}),...(pending.commercial?{commercial:pending.commercial}:{})};
}

// 02BH: fixed procurement conversation. Preserve the resolved calendar range,
// product and identity-scoped location hint, never a cached business result.
export type ProcurementQuery={product:string;location?:string;period:'week_end'|'next_week'|'month_end'|'through_date'|'fixed';from?:string;through?:string};
export type ProcurementAnchor={from:string;through:string;pending?:'product'|'location'};
type ProcurementPlan={kind:'read';query:ProcurementQuery}|{kind:'blocked'|'clarify'};
export function naturalProcurementPlan(question:string,allowed:readonly StockAgentReadOperation[],anchor:(NaturalReadAnchor&{procurement?:ProcurementAnchor})|null):ProcurementPlan|null{
  const raw=question.trim().replace(/[?!.]+$/u,'').trim();
  const allowedRead=allowed.includes('read_replenishment_need')&&allowed.includes('read_shipment_lines')&&allowed.includes('read_purchase_order_lines');
  const finish=(query:ProcurementQuery):ProcurementPlan=>!allowedRead?{kind:'blocked'}:!safeReportTerm(query.product)||query.location!==undefined&&!safeReportTerm(query.location)||query.through!==undefined&&!explicitFilterDate(query.through)||query.from!==undefined&&!explicitFilterDate(query.from)||query.from!==undefined&&query.through!==undefined&&(query.from>query.through||Date.parse(query.through)-Date.parse(query.from)>366*86400000)?{kind:'clarify'}:{kind:'read',query};
  const fixed=anchor?.procurement;
  const parsePeriod=(time:string):Pick<ProcurementQuery,'period'|'from'|'through'>=>{
    const normalized=foldFilter(time),range=normalized.match(/^(?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2})$/u),explicit=normalized.match(/\d{4}-\d{2}-\d{2}$/u)?.[0];
    return range?{period:'fixed',from:range[1],through:range[2]}:explicit?{period:'through_date',through:explicit}:{period:/mjeseca|month/u.test(normalized)?'month_end':/sljedeci|next/u.test(normalized)?'next_week':'week_end'};
  };
  // Transition back to the full arrivals/open-orders/minimum-gap workflow.
  // Reuse a resolved warehouse, or require an explicit new warehouse/all
  // scope. A supplier or restrictive order-status filter may only be dropped
  // with an explicit request for all open orders from all suppliers.
  const same=raw.match(/^(?:(?:a|and)\s+)?(?:pregled nabave|procurement overview)(?:\s+(?:(?:u skladištu|u skladistu|in warehouse)\s+(.+?)|(na svim lokacijama|u svim skladištima|across all locations|in all warehouses)))?\s+(?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)(?:\s*,?\s+(za sve otvorene narudžbenice svih dobavljača|za sve otvorene narudzbenice svih dobavljaca|for all open orders from all suppliers))?$/iu);
  if(same){
    if(!allowedRead)return {kind:'blocked'};
    const interval=resolvedNaturalInterval(anchor);
    if(!anchor||!interval)return {kind:'clarify'};
    const commercial=anchor.commercial?.filter;
    const shipment=anchor.shipment?.filter;
    // The full procurement calculation cannot apply a supplier or restricted shipment status.
    if(shipment&&(shipment.supplier||!['all','open'].includes(shipment.commercial_status)))return {kind:'clarify'};
    if(commercial&&(commercial.supplier||!['all','open'].includes(commercial.commercial_status))&&!same[3])return {kind:'clarify'};
    const location=same[1]?.trim()??(!same[2]&&!anchor.history?.scopeUnresolved?anchor.location:undefined);
    if(!same[1]&&!same[2]&&!location&&!anchor.procurement)return {kind:'clarify'};
    return finish({product:anchor.product,...(location?{location}:{}),period:'fixed',...interval});
  }
  if(/^(?:(?:a|and)\s+)?(?:pregled nabave|procurement overview).*?(?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)/iu.test(raw))return {kind:allowedRead?'clarify':'blocked'};
  if(anchor&&fixed){
    const repeat=foldFilter(raw).match(/^(?:a |and )?(?:sto (?:jos )?stize|koliko (?:ih )?stize|trebamo li (?:ih |ga |to )?(?:jos )?(?:naruciti|nabaviti)|kolika je potreba za nabavom|pregled nabave|what is coming|how many are incoming|do we need to order more|procurement overview)$/u);
    if(repeat){if(fixed.pending)return {kind:'clarify'};return finish({product:anchor.product,...(anchor.location?{location:anchor.location}:{}),period:'fixed',from:fixed.from,through:fixed.through});}
    if(/^(?:a |and )?(?:na svim lokacijama|u svim skladistima|across all locations|in all warehouses)$/u.test(foldFilter(raw)))return finish({product:anchor.product,period:'fixed',from:fixed.from,through:fixed.through});
    const time=raw.match(/^(?:(?:a|and)\s+)?(do kraja tjedna|do kraja mjeseca|sljedeći tjedan|sljedeci tjedan|by the end of (?:this )?week|by the end of (?:this )?month|next week|(?:od|from)\s+\d{4}-\d{2}-\d{2}\s+(?:do|to|through)\s+\d{4}-\d{2}-\d{2}|(?:do|through|by)\s+\d{4}-\d{2}-\d{2})$/iu);
    if(time)return finish({product:anchor.product,...(anchor.location?{location:anchor.location}:{}),...parsePeriod(time[1])});
    const place=raw.match(/^(?:(?:a|and)\s+)?(?:u\s+(?:skladištu\s+|skladistu\s+)?|in\s+(?:warehouse\s+)?)(.+)$/iu);
    if(place){if(!safeReportTerm(place[1].trim()))return {kind:'clarify'};return finish({product:anchor.product,location:place[1].trim(),period:'fixed',from:fixed.from,through:fixed.through});}
    const product=raw.match(/^(?:proizvod|product)\s*:?\s+(.+)$/iu);
    if(product&&safeReportTerm(product[1].trim()))return finish({product:product[1].trim(),...(anchor.location?{location:anchor.location}:{}),period:'fixed',from:fixed.from,through:fixed.through});
  }
  // Recognize an explicit connected question rather than silently dropping a
  // date/status/supplier qualifier into the old unfiltered report grammar.
  const head=raw.match(/^(?:(?:što|sto) (?:nam )?(?:stiže|stize|dolazi|će stići|ce stici) za|what is arriving for|what is coming for)\s+(.+)$/iu);
  if(!head)return null;
  const match=head[1].match(/^(.+?)\s+(do kraja tjedna|do kraja mjeseca|sljedeći tjedan|sljedeci tjedan|by the end of (?:this )?week|by the end of (?:this )?month|next week|(?:od|from)\s+\d{4}-\d{2}-\d{2}\s+(?:do|to|through)\s+\d{4}-\d{2}-\d{2}|(?:do|through|by)\s+\d{4}-\d{2}-\d{2})\s*,?\s*(?:(?:i|and)\s+)?(koje su narudžbenice još otvorene|koje su narudzbenice jos otvorene|koje su narudžbenice otvorene|koje narudžbenice su još otvorene|koje narudzbenice su jos otvorene|which purchase orders are (?:still )?open)\s*(?:,?\s*(?:i|and)\s+)((?:trebamo|treba) li (?:ih )?još naručiti|(?:trebamo|treba) li (?:ih )?jos naruciti|(?:trebamo|treba) li (?:ih )?još nabaviti|do we need to order more)$/iu);
  if(!match){const shipment=naturalShipmentPlan(raw,allowed,anchor);if(shipment&&shipment.kind!=='clarify'&&!/(?:narudzbenic|purchase order|naruciti|nabaviti|order more)/u.test(foldFilter(raw)))return null;return /(?:do kraja|sljedeci tjedan|by the end|next week|narudzbenice|purchase orders|\d{4}-\d{2}-\d{2})/u.test(foldFilter(raw))?{kind:'clarify'}:null;}
  const target=match[1].trim(),split=target.match(/^(.+?)\s+(?:u skladištu|u skladistu|in warehouse)\s+(.+)$/iu);
  const product=(split?split[1]:target).trim(),location=split?.[2].trim();
  if(!safeReportTerm(product)||location&&!safeReportTerm(location))return {kind:'clarify'};
  return finish({product,...(location?{location}:{}),...parsePeriod(match[2])});
}

// 02BI: a bounded historical reconciliation workflow, not an unrestricted
// planner. Preserve exact date bounds across short follow-ups. No model call.
function naturalHistoryPlan(raw:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):OperationalPlan|null{
  const finish=(operation:HistoryAnchor['operation'],product:string,location:string|undefined,history:HistoryFilter):OperationalPlan=>!reportTopics[operation].every(x=>allowed.includes(x))?{kind:'blocked'}:!safeReportTerm(product)||location!==undefined&&!safeReportTerm(location)?{kind:'clarify'}:{kind:'report',operation,product,...(location?{location}:{}),history};
  const parseTime=(time:string):HistoryFilter|null=>{
    const normalized=foldFilter(time),relative=Object.hasOwn(periodKeys,normalized)?periodKeys[normalized]:undefined;if(relative)return {period:relative};
    const m=normalized.match(/^(?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2})$/u);if(!m||!explicitFilterDate(m[1])||!explicitFilterDate(m[2]))return null;
    const end=new Date(m[2]+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+1);const exclusive=end.toISOString().slice(0,10);
    return validMovementRange(m[1],exclusive)?{period:'fixed',start_date:m[1],end_date_exclusive:exclusive}:null;
  };
  const statuses:Record<string,'draft'|'executed'|'cancelled'>={izvrseni:'executed',otkazani:'cancelled',nacrti:'draft',draft:'draft',executed:'executed',cancelled:'cancelled'};
  const directions:Record<string,'incoming'|'outgoing'>={dolazni:'incoming',odlazni:'outgoing',incoming:'incoming',outgoing:'outgoing'};
  // Classified consumption is a dated ledger report, never a forecast or
  // an undated latest-20 answer. Reuse only a resolved historical interval.
  const consumptionReply=/^(?:a |and )?(?:evidentirana potrosnja|potrosnja|recorded consumption|consumption)$/u.test(foldFilter(raw));
  if(consumptionReply){
    if(!allowed.includes('read_stock_movements'))return {kind:'blocked'};
    if(!anchor?.history||anchor.history.pending||anchor.history.scopeUnresolved||!anchor.location)return {kind:'clarify'};
    const h=anchor.history.filter;
    if(h.period!=='fixed'||!h.start_date||!h.end_date_exclusive||!validMovementRange(h.start_date,h.end_date_exclusive))return {kind:'clarify'};
    return finish('read_stock_movements',anchor.product,anchor.location,{period:'fixed',start_date:h.start_date,end_date_exclusive:h.end_date_exclusive});
  }
  const consumption=raw.match(/^(?:(?:evidentirana )?potrošnja za|(?:evidentirana )?potrosnja za|(?:recorded )?consumption for)\s+(.+)$/iu);
  if(anchor?.history){
    const {operation,filter}=anchor.history,reply=raw.replace(/^(?:a|and)\s+/iu,'');
    const place=reply.match(/^(?:u\s+(?:skladištu\s+|skladistu\s+)?|in\s+(?:warehouse\s+)?)(.+)$/iu);
    if(place)return finish(operation,anchor.product,place[1].trim(),filter);
    const product=reply.match(/^(?:proizvod|product)\s*:?\s+(.+)$/iu);if(product)return finish(operation,product[1].trim(),anchor.location,filter);
    const period=parseTime(reply);if(period)return finish(operation,anchor.product,anchor.location,{...period,...(filter.direction?{direction:filter.direction}:{}),...(filter.status?{status:filter.status}:{})});
    // An explicit refinement applies to transfer records only, not the ledger.
    const t=foldFilter(reply).match(/^(?:samo |only )?(?:(izvrseni|otkazani|draft|executed|cancelled|nacrti) )?(?:(dolazni|odlazni|incoming|outgoing) )?(?:transferi|stock transfers|transfers)$/u);
    if(t){return finish('read_stock_transfers',anchor.product,anchor.location,{period:filter.period,...(filter.start_date?{start_date:filter.start_date,end_date_exclusive:filter.end_date_exclusive}:{}),status:t[1]?statuses[t[1]]:filter.status??'all',direction:t[2]?directions[t[2]]:filter.direction??'all'});}
    if(/^(?:svi transferi|all transfers|all stock transfers)$/u.test(foldFilter(reply)))return finish('read_stock_transfers',anchor.product,anchor.location,{period:filter.period,...(filter.start_date?{start_date:filter.start_date,end_date_exclusive:filter.end_date_exclusive}:{}),status:'all',direction:'all'});
    if(/^(?:kretanja zaliha|stock movements)$/u.test(foldFilter(reply)))return finish('read_stock_movements',anchor.product,anchor.location,{period:filter.period,...(filter.start_date?{start_date:filter.start_date,end_date_exclusive:filter.end_date_exclusive}:{})});
    if(/^(?:stanje i aktivnost zaliha|stock and activity)$/u.test(foldFilter(reply)))return finish('stock_activity',anchor.product,anchor.location,{period:filter.period,...(filter.start_date?{start_date:filter.start_date,end_date_exclusive:filter.end_date_exclusive}:{})});
    if(/^(?:kretanja zaliha i transferi|stock movements and transfers)$/u.test(foldFilter(reply)))return finish('movement_and_transfers',anchor.product,anchor.location,{period:filter.period,...(filter.start_date?{start_date:filter.start_date,end_date_exclusive:filter.end_date_exclusive}:{})});
  }
  const activity=raw.match(/^(?:stanje i aktivnost zaliha za|stanje, kretanja, transferi i isporuke za|stock and activity for|stock, movements, transfers and shipments for)\s+(.+)$/iu);
  const combined=raw.match(/^(?:kretanja zaliha i transferi za|stock movements and transfers for|stock movements and stock transfers for)\s+(.+)$/iu);
  const movements=consumption??raw.match(/^(?:kretanja zaliha za|stock movements for|povijest kretanja zaliha za)\s+(.+)$/iu);
  const transfers=raw.match(/^(?:(izvršeni|izvrseni|otkazani|nacrti|draft|executed|cancelled)\s+)?(?:(dolazni|odlazni|incoming|outgoing)\s+)?(?:transferi(?: zaliha)? za|(?:stock )?transfers for)\s+(.+)$/iu);
  const head=activity??combined??movements??transfers;if(!head)return null;
  const operation=activity?'stock_activity':combined?'movement_and_transfers':movements?'read_stock_movements':'read_stock_transfers';
  const body=activity?activity[1]:combined?combined[1]:movements?movements[1]:transfers![3];
  // The explicitly reviewed advanced semicolon filter grammar stays available.
  if(body.includes(';'))return activity||combined||consumption?{kind:'clarify'}:null;
  const m=body.match(/^(.+?)\s+(prošli tjedan|prosli tjedan|prošli mjesec|prosli mjesec|zadnjih (?:7|30) dana|posljednjih (?:7|30) dana|last (?:week|month|7 days|30 days)|previous (?:week|month)|(?:od|from) \d{4}-\d{2}-\d{2} (?:do|to|through) \d{4}-\d{2}-\d{2})$/iu);if(!m)return activity||combined||consumption||transfers&&(transfers[1]||transfers[2])?{kind:'clarify'}:null;
  const filter=parseTime(m[2]);if(!filter)return {kind:'clarify'};
  const target=m[1].match(/^(.+?)\s+(?:u skladištu|u skladistu|na lokaciji|in warehouse|in location)\s+(.+)$/iu);
  return finish(operation,(target?target[1]:m[1]).trim(),target?.[2].trim(),{...filter,...(transfers?{status:transfers[1]?statuses[foldFilter(transfers[1])]:'all',direction:transfers[2]?directions[foldFilter(transfers[2])]:'all'}:{})});
}

// 02BJ: exact commercial scope, all linked receipts are cumulative, not a
// receipt-date report. Unknown supplier or unsupported constraints never widen.
function naturalCommercialPlan(raw:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):OperationalPlan|null{
  const statuses:Record<string,CommercialFilter['commercial_status']>={all:'all',sve:'all',open:'open',otvorene:'open',overdue:'overdue',zakasnjele:'overdue',draft:'draft',nacrti:'draft',submitted:'submitted',predane:'submitted',approved:'approved',odobrene:'approved',completed:'completed',zavrsene:'completed',cancelled:'cancelled',otkazane:'cancelled'};
  const statusOf=(v:string)=>Object.hasOwn(statuses,foldFilter(v))?statuses[foldFilter(v)]:undefined;
  const periodOf=(v:string):Partial<CommercialFilter>|null=>{
    const k=foldFilter(v),relative=Object.hasOwn(periodKeys,k)?periodKeys[k]:undefined;
    if(relative)return {commercial_period:relative};
    const future:Record<string,'week_end'|'month_end'|'next_week'|'all'>={'do kraja tjedna':'week_end','through end of week':'week_end','do kraja mjeseca':'month_end','through end of month':'month_end','sljedeci tjedan':'next_week','next week':'next_week','sva razdoblja':'all','all dates':'all'};
    if(Object.hasOwn(future,k))return {commercial_period:future[k]};
    const m=k.match(/^(?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2})$/u);return m&&explicitFilterDate(m[1])&&explicitFilterDate(m[2])&&m[1]<=m[2]&&Date.parse(m[2])-Date.parse(m[1])<=366*86400000?{commercial_period:'fixed',from_date:m[1],through_date:m[2]}:null;
  };
  const name=(v:string)=>v.trim().replace(/^"([^"\r\n]+)"$/u,'$1');
  const finish=(product:string,commercial:CommercialFilter,operation:'catalog_and_orders'|'read_purchase_order_lines'=anchor?.commercial?.operation??'catalog_and_orders'):OperationalPlan=>!reportTopics[operation].every(x=>allowed.includes(x))?{kind:'blocked'}:!safeReportTerm(product)||commercial.supplier!==undefined&&(!validGuidedLookupTerm(commercial.supplier)||! /^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(commercial.supplier)||/\b(?:in|warehouse|skladistu|location|lokaciji|from|through|last|next|od|do|only|samo|and|or|i|ili)\b/u.test(foldFilter(commercial.supplier)))?{kind:'clarify'}:{kind:'report',operation,product,commercial};
  const reply=raw.replace(/^(?:a|and)\s+/iu,'');
  if(anchor?.commercial){const old=anchor.commercial.filter;
    const status=reply.match(/^(?:samo |only )?(sve|all|otvorene|open|zakašnjele|zakasnjele|overdue|nacrti|draft|predane|submitted|odobrene|approved|završene|zavrsene|completed|otkazane|cancelled) (?:narudžbenice|narudzbenice|purchase orders|orders)$/iu);if(status)return finish(anchor.product,{...old,commercial_status:statusOf(status[1])!});
    const supplier=reply.match(/^(?:samo |only )?(?:od dobavljača|od dobavljaca|from supplier|dobavljač|dobavljac|supplier)\s+(.+)$/iu);if(supplier)return finish(anchor.product,{...old,supplier:name(supplier[1])});
    if(/^(?:svi dobavljaci|all suppliers)$/u.test(foldFilter(reply))){const {supplier,...rest}=old;return finish(anchor.product,rest);}
    const product=reply.match(/^(?:proizvod|product)\s*:?\s+(.+)$/iu);if(product)return finish(name(product[1]),old);
    const period=periodOf(reply);if(period){const {from_date,through_date,...rest}=old;return finish(anchor.product,{...rest,...period});}
    if(/^(?:u |in |na lokaciji)/iu.test(reply))return {kind:'clarify'}; // orders are not warehouse allocations
  }
  const m=raw.match(/^(?:dobavljači,? (?:narudžbenice|narudzbenice) i (?:povezani )?primitci? za|dobavljaci,? narudzbenice i (?:povezani )?primitci? za|suppliers,? (?:purchase )?orders and (?:linked )?receipts for)\s+(.+)$/iu);
  const single=raw.match(/^(?:narudžbenice za|narudzbenice za|purchase orders for)\s+(.+)$/iu);
  if(!m&&!single)return null;
  let body=(m??single)![1].trim();let filter:CommercialFilter={commercial_status:'all',commercial_period:'all'};
  const status=body.match(/\s+(?:samo |only )?(sve|all|otvorene|open|zakašnjele|zakasnjele|overdue|nacrti|draft|predane|submitted|odobrene|approved|završene|zavrsene|completed|otkazane|cancelled) (?:narudžbenice|narudzbenice|purchase orders|orders)$/iu);if(status){filter.commercial_status=statusOf(status[1])!;body=body.slice(0,status.index).trim();}
  const date=body.match(/\s+(prošli tjedan|prosli tjedan|prošli mjesec|prosli mjesec|zadnjih (?:7|30) dana|posljednjih (?:7|30) dana|last (?:week|month|7 days|30 days)|previous (?:week|month)|do kraja tjedna|do kraja mjeseca|sljedeći tjedan|sljedeci tjedan|through end of week|through end of month|next week|(?:od|from) \d{4}-\d{2}-\d{2} (?:do|to|through) \d{4}-\d{2}-\d{2})$/iu);if(date){const period=periodOf(date[1]);if(!period)return {kind:'clarify'};filter={...filter,...period};body=body.slice(0,date.index).trim();}
  const supplier=body.match(/^(.+?)\s+(?:od dobavljača|od dobavljaca|from supplier)\s+(.+)$/iu);if(supplier){filter.supplier=name(supplier[2]);body=supplier[1];}
  if(single&&!m&&filter.commercial_status==='all'&&filter.commercial_period==='all'&&!filter.supplier&&!status)return null;
  return finish(name(body),filter,m?'catalog_and_orders':'read_purchase_order_lines');
}

// 02BO: a filtered shipment report uses only the existing shipment permissions.
// Dates are planned delivery dates, received quantities are cumulative on each line.
function naturalShipmentPlan(raw:string,allowed:readonly StockAgentReadOperation[],anchor:NaturalReadAnchor|null):OperationalPlan|null{
  const statuses:Record<string,CommercialFilter['commercial_status']>={all:'all',sve:'all',open:'open',otvorene:'open',overdue:'overdue',zakasnjele:'overdue',pending:'pending','na cekanju':'pending',partial:'partial',djelomicne:'partial',received:'received',primljene:'received'};
  const statusOf=(v:string)=>statuses[foldFilter(v)];
  const periodOf=(v:string):Partial<CommercialFilter>|null=>{
    const k=foldFilter(v),relative=Object.hasOwn(periodKeys,k)?periodKeys[k]:undefined;
    if(relative)return {commercial_period:relative};
    const future:Record<string,CommercialFilter['commercial_period']>={'do kraja tjedna':'week_end','by the end of week':'week_end','by the end of this week':'week_end','do kraja mjeseca':'month_end','by the end of month':'month_end','by the end of this month':'month_end','sljedeci tjedan':'next_week','next week':'next_week','sva razdoblja':'all','all dates':'all'};
    if(Object.hasOwn(future,k))return {commercial_period:future[k]};
    const m=k.match(/^(?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2})$/u);return m&&explicitFilterDate(m[1])&&explicitFilterDate(m[2])&&m[1]<=m[2]&&Date.parse(m[2])-Date.parse(m[1])<=366*86400000?{commercial_period:'fixed',from_date:m[1],through_date:m[2]}:null;
  };
  const name=(v:string)=>v.trim().replace(/^"([^"\r\n]+)"$/u,'$1');
  const finish=(product:string,location:string|undefined,commercial:CommercialFilter):OperationalPlan=>!allowed.includes('read_shipment_lines')?{kind:'blocked'}:!safeReportTerm(product)||location!==undefined&&!safeReportTerm(location)||commercial.supplier!==undefined&&(!validGuidedLookupTerm(commercial.supplier)||! /^[\p{L}\p{N}][\p{L}\p{N} .'-]*$/u.test(commercial.supplier)||/\b(?:in|warehouse|skladistu|location|lokaciji|from|through|last|next|od|do|only|samo|and|or|i|ili)\b/u.test(foldFilter(commercial.supplier)))?{kind:'clarify'}:{kind:'report',operation:'read_shipment_lines',product,...(location?{location}:{}),commercial};
  const reply=raw.replace(/^(?:a|and)\s+/iu,'');
  if(anchor?.shipment){const old=anchor.shipment.filter;
    if(/^(?:sto (?:jos )?stize|what is coming|what is arriving)$/u.test(foldFilter(reply)))return finish(anchor.product,anchor.location,{...old,commercial_status:'open'});
    if(/^(?:isporuke|posiljke|shipments|deliveries)$/u.test(foldFilter(reply)))return finish(anchor.product,anchor.location,old);
    const status=reply.match(/^(?:samo |only )?(sve|all|otvorene|open|zakašnjele|zakasnjele|overdue|pending|na čekanju|na cekanju|partial|djelomične|djelomicne|received|primljene) (?:isporuke|pošiljke|posiljke|shipments|deliveries)$/iu);if(status)return finish(anchor.product,anchor.location,{...old,commercial_status:statusOf(status[1])});
    const supplier=reply.match(/^(?:samo |only )?(?:od dobavljača|od dobavljaca|from supplier|dobavljač|dobavljac|supplier)\s+(.+)$/iu);if(supplier)return finish(anchor.product,anchor.location,{...old,supplier:name(supplier[1])});
    if(/^(?:svi dobavljaci|all suppliers)$/u.test(foldFilter(reply))){const {supplier,...rest}=old;return finish(anchor.product,anchor.location,rest);}
    const place=reply.match(/^(?:u skladištu|u skladistu|na lokaciji|in warehouse|in location)\s+(.+)$/iu);if(place)return finish(anchor.product,name(place[1]),old);
    const product=reply.match(/^(?:proizvod|product)\s*:?\s+(.+)$/iu);if(product)return finish(name(product[1]),anchor.location,old);
    const period=periodOf(reply);if(period){const {from_date,through_date,...rest}=old;return finish(anchor.product,anchor.location,{...rest,...period});}
  }
  if(anchor&&!anchor.shipment&&/^(?:isporuke|posiljke|shipments|deliveries) (?:u istom razdoblju|za isto razdoblje|in the same period|for the same period)$/u.test(foldFilter(reply))){
    const interval=resolvedNaturalInterval(anchor);if(!interval||anchor.history?.scopeUnresolved||anchor.commercial?.filter.supplier)return {kind:'clarify'};
    return finish(anchor.product,anchor.location,{commercial_status:'all',commercial_period:'fixed',from_date:interval.from,through_date:interval.through});
  }
  const head=raw.match(/^(?:(sve|all|otvorene|open|zakašnjele|zakasnjele|overdue|pending|na čekanju|na cekanju|partial|djelomične|djelomicne|received|primljene)\s+)?(?:isporuke za|pošiljke za|posiljke za|shipments for|deliveries for)\s+(.+)$/iu);const arriving=raw.match(/^(?:(?:što|sto) (?:nam )?(?:stiže|stize|dolazi|će stići|ce stici) za|what is arriving for|what is coming for)\s+(.+)$/iu);if(!head&&!arriving)return null;
  let body=(head?head[2]:arriving![1]).trim(),filter:CommercialFilter={commercial_status:arriving?'open':head?.[1]?statusOf(head[1]):'all',commercial_period:'all'};
  const date=body.match(/\s+(prošli tjedan|prosli tjedan|prošli mjesec|prosli mjesec|zadnjih (?:7|30) dana|posljednjih (?:7|30) dana|last (?:week|month|7 days|30 days)|previous (?:week|month)|do kraja tjedna|do kraja mjeseca|sljedeći tjedan|sljedeci tjedan|by the end of (?:this )?week|by the end of (?:this )?month|next week|(?:od|from) \d{4}-\d{2}-\d{2} (?:do|to|through) \d{4}-\d{2}-\d{2})$/iu);if(date){const period=periodOf(date[1]);if(!period)return {kind:'clarify'};filter={...filter,...period};body=body.slice(0,date.index).trim();}
  const supplier=body.match(/^(.+?)\s+(?:od dobavljača|od dobavljaca|from supplier)\s+(.+)$/iu);if(supplier){filter.supplier=name(supplier[2]);body=supplier[1];}
  const place=body.match(/^(.+?)\s+(?:u skladištu|u skladistu|na lokaciji|in warehouse|in location)\s+(.+)$/iu);
  if(!arriving&&!head?.[1]&&!date&&!supplier)return null;
  return finish(name(place?place[1]:body),place?name(place[2]):undefined,filter);
}
