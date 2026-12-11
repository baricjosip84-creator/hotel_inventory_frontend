// Preserve only the explicit, non-authorizing pilot setup intent across tenant login.
// Never forward arbitrary return URLs, account selectors or other query values.
export function tenantLoginDestination(pathname: string, search: string): string {
  return pathname === '/dashboard' && new URLSearchParams(search).get('agentPilotSetup') === '1'
    ? '/login?agentPilotSetup=1' : '/login';
}

export function tenantPostLoginDestination(search: string): string {
  return new URLSearchParams(search).get('agentPilotSetup') === '1'
    ? '/dashboard?agentPilotSetup=1' : '/dashboard';
}
