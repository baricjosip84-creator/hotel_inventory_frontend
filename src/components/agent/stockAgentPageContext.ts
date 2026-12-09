// Only the existing Stock page deep-link fields are recognized. No arbitrary
// query strings, page contents, or credentials are forwarded to the agent.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function stockAgentPageContext(pathname: string, search: string): string {
  if (pathname !== '/stock' && pathname !== '/stock/') return '';
  const params = new URLSearchParams(search);
  const result = new URLSearchParams();
  for (const key of ['stock_id', 'product_id']) {
    const values = params.getAll(key);
    if (!values.length) continue;
    if (values.length !== 1 || !UUID.test(values[0])) return '';
    result.set(key, values[0].toLowerCase());
  }
  return result.toString();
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
