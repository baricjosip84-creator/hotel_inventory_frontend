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
