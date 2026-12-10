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
  if (operation==='read_purchase_order_lines') return location ? null : {term,route:'purchase-order-products?q=',kind:'position',supplierFilter:supplier};
  if (operation==='read_shipment_lines') return {term,route:'shipment-positions?q=',kind:'position',supplierFilter:supplier};
  if (supplier) return null;
  return {term,route:operation==='read_stock_movements'?'historical-positions?q=':'positions?q=',kind:'position',supplierFilter:false};
}
