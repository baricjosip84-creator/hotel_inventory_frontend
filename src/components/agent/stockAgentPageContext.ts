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
