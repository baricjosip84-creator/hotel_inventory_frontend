/**
 * B248: synthetic, browser-only identity for UI contract verification.
 * NEVER connects to a real API or grants a real user any permissions.
 * These results are NOT proof of actual backend authorization.
 */
import { test, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const HOME = 'http://127.0.0.1:5173';
const API = 'http://127.0.0.1:59999'; // intentionally NO service on this port

// B251: match the current application's operational navigation response contract.
// A generic {} fixture (or a partial list of section names) makes AppLayout
// throw before the original UI tests reach the page being checked.
// Read source shipped in the same GitHub commit: never assume a stale shape.
const operationalAttentionFields = (() => {
  const layoutFile = path.resolve(process.cwd(), '../src/layouts/AppLayout.tsx');
  const layout = fs.readFileSync(layoutFile, 'utf8');
  const contract = layout.match(/type\s+NavOperationalAttentionSummary\s*=\s*\{([\s\S]*?)^\};/m)?.[1];
  if (!contract) throw new Error('B251: AppLayout operational attention contract missing; refusing incomplete fixture');
  const fields = [...contract.matchAll(/^  ([a-z][a-z0-9_]*):\s*\{/gm)].map(match => match[1]);
  if (fields.length < 10 || !fields.includes('usage_ledger') || !fields.includes('reservations')) {
    throw new Error(`B251: AppLayout operational attention fields incomplete (${fields.join(',')}); refusing fixture`);
  }
  return fields;
})();
const allPermissions: string[] = (() => {
  const file = path.resolve(process.cwd(), '../src/lib/permissions.ts');
  const source = fs.readFileSync(file, 'utf8');
  const catalog = source.match(/export const TENANT_PERMISSIONS = Object\.freeze\(\{([\s\S]*?)\}\s*as const\)/)?.[1];
  if (!catalog) throw new Error('B248: cannot read application permission catalog; refusing mock session');
  const result = [...catalog.matchAll(/^\s*[A-Z][A-Z_]*:\s*'([^']+)'/gm)].map(x => x[1]);
  if (result.length < 110) throw new Error(`B248: incomplete application permission catalog (${result.length}); refusing`);
  return result;
})();

// B253: the first full simulated-role run (177 PASS / 51 FAIL) showed
// that the original broad all-permissions default accidentally granted
// actions to several specifically restricted identities. Each entry below
// models the withheld permission named in its ORIGINAL test scenario.
// This is *only* a GitHub-local UI fixture, not real authorization proof.
const specialExclusions: Record<string, string[]> = {
  PW_ADMIN_MANAGE_ALERTS: ['alerts.override'],
  PW_ADMIN_DIAG_ONLY: ['alerts.write','alerts.override'],
  PW_ADMIN_NO_STATUS: ['system_status.read'],
  PW_ADMIN_NO_DIAGNOSTICS: ['tenant_diagnostics.read'],
  PW_CROSS_READER: ['decision_intelligence.govern','decision_intelligence.review_override','inventory_optimization.create','inventory_optimization.govern','control_tower.create','control_tower.govern'],
  // The comparison wizard requires governance; only the separate optimization
  // source-builder permission is withheld in this original role scenario.
  PW_CROSS_GOVERNOR_SOURCE_READ_ONLY: ['inventory_optimization.create','inventory_optimization.govern'],
  PW_GOVERNOR: ['decision_intelligence.review_override'],
  PW_ET_READ_ONLY: ['execution_tasks.assign','execution_tasks.complete'],
  // B255: an assigned worker needs update AND complete (TaskActions.canWorkTask).
  PW_ET_ASSIGNEE: ['execution_tasks.create','execution_tasks.assign','execution_tasks.cancel'],
  PW_REQ_READ_ONLY: ['inventory_requisitions.cancel_own','inventory_requisitions.cancel_any'],
  PW_CROSS_GOVERNOR_NO_SOURCE_READ: ['inventory_optimization.read'],
  PW_COL_NO_READ: ['operational_action_center.read'],
  PW_DT_NO_INTELLIGENCE: ['decision_intelligence.read'],
  PW_DT_NO_ACTION: ['operational_action_center.read'],
  PW_RC_NO_ACTION: ['operational_action_center.read'],
  PW_RC_NO_READ: ['platform_reliability.read'],
  PW_FORECAST_READER: ['decision_intelligence.govern','tenant_diagnostics.read','operational_action_center.read'],
  PW_EI_NO_APPROVAL: ['approvals.execute'],
  PW_EI_CATALOG_READ_ONLY: ['supplier_catalog.write'],
  PW_EI_INVOICE_NO_MATCH: ['invoices.match'],
  PW_EI_INVOICE_NO_PAY: ['invoices.mark_paid'],
  PW_EI_LABEL_READ_ONLY: ['barcode_labels.write'],
  PW_EI_NOTIFY_READ_ONLY: ['notifications.write'],
  PW_ICAP_MOBILE_NO_ACTION: ['operational_action_center.read'],
  PW_ICAP_NO_INTEGRATIONS: ['enterprise_integrations.read'],
  PW_ICAP_SCOPE_LIMITED: ['suppliers.write','reports.read'],
  PW_ICAP_NO_ADJUST: ['stock.adjust'],
  PW_ICAP_CUSTOM_PRODUCT_ONLY: [
    'suppliers.read','storage_locations.read','stock.read','shipments.read',
    'customers.read','tenant.read','users.read',
    'inventory_reservations.read','purchase_orders.read'
  ],
  PW_RSV_CANCEL_OWN: ['inventory_reservations.cancel_any'],
  PW_OUT_NO_CUSTOMER_RETURN: ['customers.read','customers.write','customer_returns.read','customer_returns.create','customer_returns.receive','customer_returns.cancel'],
  PW_REPORTS_NO_INSIGHTS: ['insights.read'],
  PW_SCAN_NO_RECEIVE: ['shipments.receive'],
  PW_SHP_OPERATIONS: ['shipments.write','shipments.send','shipments.receive','shipments.finalize','shipments.auto_reorder'],
  PW_SHP_RECEIVE_ONLY: ['shipments.write','shipments.send','shipments.finalize','shipments.auto_reorder'],
  PW_SC_VIEW_ONLY: ['decision_intelligence.govern'],
  PW_SC_NO_REVIEW: ['execution_requests.create'],
  PW_STOCK_NO_READ: ['stock.read'],
  PW_STOCK_READ_ONLY: ['stock.consume','stock.adjust','stock.count','inventory_usage.read','stock_movements.read'],
  PW_RESTRICTED: ['decision_intelligence.govern','decision_intelligence.review_override','tenant_diagnostics.read','insights.read','execution_requests.create'],
};
// Refuse any typo in a locally modeled permission; failing a CI setup check is
// preferable to silently testing a user who accidentally has extra rights.
const missingMockPermissions = [...new Set(Object.values(specialExclusions).flat())]
  .filter(permission => !allPermissions.includes(permission));
if (missingMockPermissions.length) {
  throw new Error(`B253: unknown permission names in simulated role fixture: ${missingMockPermissions.join(', ')}`);
}

const noCategory: Record<string, string[]> = {
  'DIAGNOSTICS': ['tenant_diagnostics.read'],
  'STATUS': ['system_status.read'],
  'STOCK': ['stock.read','stock.consume','stock.count','stock.adjust'],
  'PRODUCTS': ['products.read','products.write'],
  'SUPPLIERS': ['suppliers.read','suppliers.write'],
  'SHIPMENTS': ['shipments.read','shipments.write','shipments.receive','shipments.finalize'],
  'TRANSFERS': ['stock_transfers.read','stock_transfers.create','stock_transfers.execute'],
  'INTELLIGENCE': ['decision_intelligence.read','decision_intelligence.govern','insights.read'],
  'READ': [],
  'ADJUST': ['stock.adjust'],
  'RECEIVE': ['shipments.receive'],
  'INSIGHTS': ['insights.read'],
  'PAY': ['invoices.mark_paid'],
  'MATCH': ['invoices.match'],
  'ACTION': ['execution_requests.execute','execution_requests.submit','stock.consume'],
  'ALERTS': ['alerts.read','alerts.write','alerts.override'],
  'REVIEW': ['decision_intelligence.govern','inventory_usage.review'],
  'APPROVE': ['inventory_requisitions.approve','purchase_orders.approve'],
  'FULFILL': ['inventory_requisitions.fulfill'],
  'ALLOCATE': ['inventory_reservations.allocate'],
  'DISPATCH': ['outbound_orders.dispatch','supplier_returns.dispatch'],
  'INVOICE_MATCH': ['invoices.match'],
  'INVOICE_PAY': ['invoices.mark_paid'],
  'TASK': ['execution_tasks.create','execution_tasks.complete'],
  'RECONCILE': ['stock.adjust','stock.count'],
  'VIEW': ['execution_requests.view'],
  'ATTACHMENTS': ['attachments.read','attachments.write'],
  'CUSTOMER_RETURN': ['customer_returns.read','customer_returns.create','customer_returns.receive'],
  'ITEMS': ['shipment_items.read','shipment_items.write'],
  'PO': ['purchase_orders.read','purchase_orders.create'],
  'SOURCE_READ': ['inventory_optimization.read'],
};
const categoryAliases: Record<string, string> = {
  PW_TSET:'tenant', PW_SC:'system_context', PW_ERQ:'execution_requests', PW_EI:'enterprise_integrations',
  PW_ICAP:'enterprise_integrations', PW_RPL:'inventory_optimization', PW_DT:'decision_intelligence',
  PW_RC:'platform_reliability', PW_SHP:'shipments', PW_PO:'purchase_orders', PW_SMV:'stock_movements',
  PW_ET:'execution_tasks', PW_AS:'automation_schedules', PW_RSV:'inventory_reservations',
  PW_REQ:'inventory_requisitions', PW_USAGE:'inventory_usage', PW_OUT:'outbound_orders',
  PW_AUDIT:'audit', PW_REPORTS:'reports', PW_USERS:'users', PW_STOCK:'stock', PW_COL:'decision_intelligence',
  PW_TRANSFER:'stock_transfers', PW_SCAN:'stock', PW_STORAGE:'storage_locations',
  PW_INS:'insights', PW_ADMIN:'system_status', PW_CROSS:'decision_intelligence',
};
function simulatedPermissions(profile: string): string[] {
  const permissions = new Set(allPermissions);
  if (profile === 'PW_RESTRICTED') for(const p of specialExclusions.PW_RESTRICTED) permissions.delete(p);
  // B254: source-read-only is NOT decision-intelligence-read-only.
  if ((profile.includes('READ_ONLY') || profile.includes('VIEW_ONLY')) && profile !== 'PW_CROSS_GOVERNOR_SOURCE_READ_ONLY') {
    const prefix = Object.keys(categoryAliases).find(p => profile.startsWith(p+'_'));
    const scope = prefix ? categoryAliases[prefix] : '';
    for (const p of allPermissions) if ((!scope || p.startsWith(scope+'.')) && /\.(?:write|create|update|delete|govern|record|reverse|approve|submit|execute|cancel|dispatch|consume|adjust|count|fulfill|receive|send|override|manage|review|release|allocate|finalize|pause|resume|disable|close_period|bulk_record|run_scheduled|mark_paid|match)$/.test(p)) permissions.delete(p);
  }
  for (const p of specialExclusions[profile]??[]) permissions.delete(p);
  const suffix = profile.split('_NO_')[1];
  // The mobile restriction is specifically Action Center read, not unrelated stock/execute grants.
  if (suffix && profile !== 'PW_ICAP_MOBILE_NO_ACTION') {
    const excluded = noCategory[suffix] ?? [];
    for(const p of excluded)permissions.delete(p);
    if (suffix === 'READ') {
      const prefix = Object.keys(categoryAliases).find(p => profile.startsWith(p+'_'));
      if(prefix){const scope=categoryAliases[prefix];for(const p of allPermissions)if(p.startsWith(scope+'.')&&p.endsWith('.read'))permissions.delete(p);}
    }
  }
  return [...permissions];
}
function syntheticToken(role: 'admin'|'staff', userId: string): string {
  const data = (body: object) => Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${data({alg:'none',typ:'JWT'})}.${data({id:userId,user_id:userId,tenant_id:'b248-local-browser-tenant',role,exp:Math.floor(Date.now()/1000)+7200})}.not-signed`;
}
const json = (route: Route, body: unknown, status=200) => route.fulfill({
  status,contentType:'application/json',headers:{'access-control-allow-origin':HOME,'access-control-allow-credentials':'true','access-control-allow-headers':'authorization,content-type,x-csrf-token','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'},body:JSON.stringify(body)
});
const fencedPages = new WeakSet<Page>();
const b255Remaining = new Set(['TADM-027','TADM-028','TAS-050','TDLF-036','TEI-084','TET-043','TICAP-161','TICAP-043','TICAP-069','TRPT-022','TST-038','TSC-042']);
const b255CaseId = () => test.info().title.match(/\bT[A-Z0-9]+-\d{3}\b/)?.[0] || 'unknown';
export async function openSimulatedSession(page:Page, profile='PW_TENANT_DEFAULT'):Promise<void> {
  if(process.env.PW_B248_SIMULATED_ROLES!=='YES' || process.env.PW_BASE_URL!==HOME || process.env.PW_TEST_ENVIRONMENT!=='b248-local')throw new Error('B248 browser mock enabled ONLY on the local GitHub runner');
  // Original multi-role tests can create additional browser contexts. Apply
  // the same local-only fence before their first navigation, too.
  await installSimulatedNetworkFence(page);
  const staff = profile.includes('READ_ONLY') || profile.includes('VIEW_ONLY') || profile.includes('_NO_') ||
    profile.endsWith('_READER') || profile.endsWith('_OPERATIONS') ||
    profile==='PW_RESTRICTED' || profile==='PW_ET_ASSIGNEE' || profile==='PW_RSV_CANCEL_OWN' || profile==='PW_SHP_RECEIVE_ONLY';
  const role = staff?'staff':'admin';
  const userId=`b248-${profile.toLowerCase().replace(/[^a-z0-9]/g,'-')}`;
  const jwt=syntheticToken(role,userId);
  const permissions=simulatedPermissions(profile);
  await page.addInitScript(({token})=>{
    // Do not overwrite tokens changed by an individual original assertion (e.g. TSES-047).
    if (!localStorage.getItem('inventory_access_token')) localStorage.setItem('inventory_access_token',token);
    localStorage.setItem('inventory_locale','en-GB');
  },{token:jwt});
  await page.route('**/permissions/me',route=>{
    // Use the active browser token's synthetic tenant identity. TSES-047
    // deliberately replaces the token with a support-session claim.
    let tenantId='b248-local-browser-tenant';
    let activeUserId=userId;
    try {
      const token=(route.request().headers()['authorization']||'').replace(/^Bearer\s+/i,'');
      const raw=JSON.parse(Buffer.from(token.split('.')[1]||'', 'base64url').toString('utf8'));
      if(typeof raw.tenant_id==='string')tenantId=raw.tenant_id;
      if(typeof raw.id==='string')activeUserId=raw.id;
    } catch { /* The unverified browser claim is only a local UI fixture. */ }
    return json(route,{scope:'tenant',tenant_id:tenantId,user_id:activeUserId,role,permissions,custom_role_id:null,custom_role_name:null});
  });
  await page.goto('/dashboard');
  // Wait for the REAL frontend to consume the local /permissions/me response
  // before the still-failing tests navigate again. Do not inject a permission
  // snapshot or force an application success. Restrict the change to B255's
  // outstanding IDs to avoid changing previously passing login flows.
  const caseId = b255CaseId();
  if (['TICAP-161','TICAP-069'].includes(caseId)) {
    try {
    await page.waitForFunction(({expectedUser,expectedRole,expectedPermissions}) => {
      try {
        const snapshot = JSON.parse(localStorage.getItem('inventory_tenant_effective_permissions') || 'null');
        return snapshot?.tenant_id === 'b248-local-browser-tenant' &&
          snapshot.user_id === expectedUser && snapshot.role === expectedRole &&
          Array.isArray(snapshot.permissions) && snapshot.permissions.length === expectedPermissions.length &&
          expectedPermissions.every(p => snapshot.permissions.includes(p));
      } catch { return false; }
    }, {expectedUser:userId,expectedRole:role,expectedPermissions:permissions}, {timeout:5000});
    console.log(`[B255 ${caseId}] SESSION_READY ${profile} ${permissions.length} permissions`);
    } catch {
      console.log(`[B255 ${caseId}] SESSION_SNAPSHOT_NOT_CONFIRMED ${profile}; original test continues`);
    }
  }
  // The actual original test will assert each page and permission behavior.
}

/** No real API is reachable: VITE_API_BASE_URL is a dead loopback port. */
export async function installSimulatedNetworkFence(page:Page):Promise<void>{
  if(process.env.PW_B248_SIMULATED_ROLES!=='YES')throw new Error('Mock fence outside B248 run');
  if(process.env.PW_BASE_URL!==HOME || process.env.VITE_API_BASE_URL!==API)throw new Error('B248 endpoints must be two fixed localhost ports');
  if (fencedPages.has(page)) return;
  const id = b255CaseId();
  const diagnose = b255Remaining.has(id);
  if (diagnose) {
    if (['TADM-027','TADM-028','TDLF-036','TET-043','TAS-050','TICAP-069'].includes(id)) {
      await page.addInitScript(() => {
        document.addEventListener('click', event => {
          const element = event.target instanceof Element ? event.target.closest('button') : null;
          if (element) console.log('[B256 interaction] '+JSON.stringify({button:element.textContent?.trim().slice(0,100),trusted:event.isTrusted,disabled:element.disabled}));
        }, true);
      });
      page.on('console', message => {if (message.text().startsWith('[B256 interaction]')) console.log(`[B256 ${id}] ${message.text()}`);});
    }
    page.on('pageerror', error => console.log(`[B255 ${id}] PAGE_ERROR ${error.message}`));
    page.on('console', message => {
      if (['error','warning'].includes(message.type())) console.log(`[B255 ${id}] CONSOLE ${message.type()} ${message.text().slice(0,600)}`);
    });
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.origin === API && !['GET','HEAD','OPTIONS'].includes(request.method())) {
        console.log(`[B255 ${id}] MUTATION_REQUEST ${request.method()} ${url.pathname}`);
      }
    });
    page.on('framenavigated', frame => {
      if (frame === page.mainFrame()) {
        const url = new URL(frame.url());
        if (url.origin === HOME) console.log(`[B255 ${id}] NAVIGATION ${url.pathname}${url.search}`);
      }
    });
    page.on('requestfailed', request => {
      const url = new URL(request.url());
      if (url.origin === API) console.log(`[B255 ${id}] REQUEST_FAILED ${request.method()} ${url.pathname} ${request.failure()?.errorText || ''}`);
    });
    page.on('response', response => {
      const url = new URL(response.url());
      if (url.origin === API && (response.status() >= 400 || response.request().method() !== 'GET')) {
        console.log(`[B255 ${id}] RESPONSE ${response.request().method()} ${url.pathname} ${response.status()}`);
      }
    });
  }
  await page.context().route('**/*',async route=>{
    const req=route.request(),method=req.method().toUpperCase(),url=new URL(req.url());
    if (url.origin===HOME && ['GET','HEAD'].includes(method))return route.continue();
    if (url.origin===API) {
      if(method==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':HOME,'access-control-allow-credentials':'true','access-control-allow-headers':'authorization,content-type,x-csrf-token,idempotency-key,x-idempotency-key,if-match-version','access-control-allow-methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS'}});
      if(method==='GET') {
        // B254: the fallback must respect concrete frontend response types.
        // Page-level original fixtures always run before these defaults. All
        // values below are empty local-only datasets, not asserted outcomes.
        if (url.pathname === '/dashboard/summary') return json(route, {
          master_data:{total_products:0,total_suppliers:0,total_storage_locations:0},
          shipments:{total_shipments:0,pending_shipments:0,partial_shipments:0,received_shipments:0},
          alerts:{total_alerts:0,unresolved_alerts:0,critical_unresolved_alerts:0,unacknowledged_alerts:0},
          stock:{total_stock_rows:0,low_stock_rows:0},
        });
        if (url.pathname === '/dashboard/setup-checklist') return json(route, {
          complete:false,completed_steps:0,total_steps:0,steps:[],
        });
        if (url.pathname === '/outbound/summary') return json(route, {
          open_orders:0,packed_orders:0,partially_dispatched_orders:0,units_waiting:0,pending_customer_returns:0,
        });
        if (['/dashboard/low-stock','/dashboard/overdue-shipments','/dashboard/unresolved-alerts',
             '/dashboard/recent-activity','/dashboard/supplier-performance','/stock/movements','/stock/usage',
             '/enterprise-inventory/department-options'].includes(url.pathname)) return json(route, []);
        if (['/inventory-insights/depletion-risk','/reorder-insights/recommendations',
             '/operational-insights/anomalies'].includes(url.pathname)) return json(route, {rows:[]});
        // Without evidence, do not manufacture a healthy operational score or
        // a product's base unit. Let the real UI display its unavailable state.
        if (url.pathname === '/operational-insights/health-score' ||
            /^\/inventory-capabilities\/products\/[^/]+\/uom$/.test(url.pathname)) {
          return json(route, {message:'No matching synthetic reference data'}, 404);
        }

        // B252: the current AppLayout reads tenantSubscriptionAccess?.tenant.name,
        // tenantSubscriptionAccess.write_access.allowed and the plan limit arrays.
        // Returning a generic {} from this local mock crashes all three B249
        // screens. Follow the established original suite's subscription fixture
        // contract; NEVER call an external server or grant a real account access.
        if (/\/tenants\/subscription-access\/?$/.test(url.pathname)) {
          return json(route, {
            tenant: {
              id:'b248-local-browser-tenant',
              name:'B248 GitHub-only simulated tenant',
              status:'active', billing_status:'active',
              plan_code:'b248-simulated',
              trial_ends_at:null, current_period_ends_at:null,
            },
            write_access:{allowed:true, blocker:null},
            plan_usage:[],
            plan_limit_blocked_resources:[],
            feature_blocked_resources:[],
            feature_entitlements:[],
          });
        }
        // B250: the real frontend requires structured attention summaries in
        // AppLayout. An untyped {} previously crashed the entire UI before
        // original assertions could run. These are LOCAL read-only fixtures.
        if (/\/(?:attention-summary|escalation-attention-summary)(?:\/)?$/.test(url.pathname)
            || /\/navigation-attention\/operational-summary\/?$/.test(url.pathname)) {
          const idle = {requires_attention:false, attention_count:0, unresolved_count:0,
            pending_count:0, total_count:0, count:0};
          const names = [
            'execution_requests', 'executionRequests', 'recommendations', 'reorder_insights',
            'reorderRecommendations', 'decision_intelligence_feedback', 'decisionFeedback',
            'human_in_loop_ai_reviews', 'humanInLoopAiReviews', 'escalations', 'action_center',
            'actionCenter', 'operational_action_center', 'navigation', 'alerts', 'reviews',
            'requests', 'approvals', 'tasks', 'stock', 'shipments', 'outbound', 'workflow',
            'overview', 'operations', 'insights', 'feedback', 'policy', 'adaptive_policy',
          ];
          // Include EVERY current typed operational-summary section, not just
          // the guessed generic names used by B250. They must be present in
          // JSON because React renders section.requires_attention directly.
          const categories = Object.fromEntries(
            [...new Set([...names, ...operationalAttentionFields])].map(name => [name, {
              ...idle, actionable_count:0, pending_review_count:0,
              follow_up_required_count:0, approval_count:0, fulfillment_count:0,
              expiration_count:0, conflict_requires_attention:false,
              review_count:0, draft_creation_count:0,
              replenishment_execute_count:0, submission_count:0,
              ready_finalize_count:0, due_receive_count:0,
              update_queue_count:0, dispatch_queue_count:0,
              approval_queue_count:0,
            }])
          );
          return json(route, {
            ...idle, ...categories,
            summary: {...idle, ...categories},
            attention: {...idle, ...categories},
            data: {...idle, ...categories},
            operational_summary: {...idle, ...categories},
            items: [], badges: [], sections: [], groups: [],
          });
        }
        if (diagnose) console.log(`[B255 ${id}] UNMODELED_GET ${url.pathname}`);
        return json(route,{});
      }
    }
    if (diagnose && url.origin === API) console.log(`[B255 ${id}] BLOCKED_UNMOCKED ${method} ${url.pathname}`);
    return route.abort('blockedbyclient');
  });
  // A page.route() handler may fulfill a locally mocked mutation; an unmocked
  // mutation may NEVER bypass the fence with route.continue().
  const original=page.route.bind(page);
  page.route=(async (url: Parameters<Page['route']>[0],handler: Parameters<Page['route']>[1],options?: Parameters<Page['route']>[2])=>original(
    // TET-043/050 use the dev-proxy /api prefix in their glob. The B248 API
    // uses a bare loopback origin. Both handlers already normalize /api.
    url === '**/api/execution-tasks**' ? `${API}/execution-tasks**` : url,
    route=>{
    // B253: some original API fixture globs also match SPA document URLs
    // (for example **/inventory-requisitions**). Never let a JSON fixture
    // replace the frontend HTML; let Vite serve the real local UI instead.
    const request = route.request();
    const requestOrigin = new URL(request.url()).origin;
    // B255: API fixture globs such as **/reports/** also match Vite module
    // files (src/components/reports/ReportPicker.tsx). Never feed JSON into
    // the SPA's HTML, script, stylesheet or asset requests. The local Vite
    // origin and fake API origin are deliberately distinct.
    if (requestOrigin === HOME && ['GET','HEAD'].includes(request.method())) {
      return route.fallback();
    }
    // Let the loopback fence handle preflight, not scenario mutation handlers.
    if (requestOrigin === API && request.method() === 'OPTIONS') return route.fallback();
    const readOnly=['GET','HEAD','OPTIONS'].includes(request.method().toUpperCase());
    const proxied=new Proxy(route,{get(target,prop){
      if(prop==='continue')return async (...args: Parameters<Route['continue']>) => {
        // B250: route.continue() bypasses all other Playwright routes. The
        // original tests' catch-all GET handlers therefore bypassed the
        // synthetic /permissions/me login route. Use fallback(), which invokes
        // earlier page handlers and then the context-level network fence.
        if(readOnly)return target.fallback(...args);
        await target.abort('blockedbyclient');
        throw new Error('B248 refused to send an unmocked write');
      };
      if(prop==='fetch' && !readOnly)return async()=>{
        await target.abort('blockedbyclient');
        throw new Error('B250 refused an unmocked write via route.fetch');
      };
      const value=Reflect.get(target,prop);return typeof value==='function'?value.bind(target):value;
    }});
    return handler(proxied);
  },options)) as typeof page.route;
  fencedPages.add(page);
}
