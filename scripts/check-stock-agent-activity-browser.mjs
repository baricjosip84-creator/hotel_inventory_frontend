// Test only: called by the local, disposable PostgreSQL activity harness.
// The real app runs in Vite development mode. No intercepted API responses.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createServer} from 'vite';
export async function checkBrowser({base,token,locale,revoke,productId,annexId}){
  assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
  const root=fileURLToPath(new URL('../',import.meta.url));
  const cwd=process.cwd();
  process.chdir(root);
  let browser,server;
  try {
    server=await createServer({root,logLevel:'error',server:{host:'127.0.0.1',port:0,open:false,proxy:{'/api':{target:base,changeOrigin:true}}}});
    await server.listen();
    const origin='http://127.0.0.1:'+server.httpServer.address().port;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,headless:true});
    console.log('2CO Chromium '+browser.version()+' /stock Vite dev + real signed API, synthetic fixtures');
    for(const hr of [true,false]){
      await locale(hr?"hr-HR":"en-GB");
      const page=await browser.newPage({viewport:hr?{width:1366,height:900}:{width:390,height:844},isMobile:!hr,hasTouch:!hr,locale:hr?'hr-HR':'en-GB',serviceWorkers:'block'});
      page.setDefaultTimeout(9500);
      const operations=[],other=[],errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      page.on('request',req=>{
        const url=new URL(req.url());
        if(url.pathname==='/api/stock-agent/natural-operations')operations.push(url.searchParams);
        if(url.pathname.startsWith('/api/stock-agent/')&&req.method()!=='GET')other.push(req.method()+' '+url.pathname);
      });
      // Allow only the local test origin. All API requests still hit Express.
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      await page.addInitScript(({token,hr})=>{
        localStorage.setItem('inventory_access_token',token);
        localStorage.setItem('inventory_locale',hr?'hr-HR':'en-GB');
      },{token,hr});
      try{
        // Initial cold Vite module compilation only. Keep the existing interaction,
        // HTTP, and all subsequent navigation deadlines unchanged.
        await page.goto(origin+'/stock',{waitUntil:'domcontentloaded',timeout:60000});
        const panel=page.locator('.sm-agent-panel');
        const ask=async text=>{
          await panel.locator('textarea').fill(text);
          await panel.locator('button.sm-agent-send').filter({hasText:hr?'Pronađi odgovor':'Find answer'}).click();
        };
        const approve=async()=>panel.getByRole('button',{name:hr?'Pokreni odobrenu prirodnu usporedbu':'Run approved natural comparison',exact:true}).click();
        await page.locator('.sm-agent-launch').click({timeout:30000});
        const question=hr?'U kojim je skladištima dnevna potrošnja ručnika porasla i gdje smo sada ispod minimalne zalihe?':'In which warehouses did daily consumption of Ručnici increase and where are we now below minimum stock?';
        await ask(question);
        await panel.getByText(hr?'Koja dva razdoblja?':'Which two periods?',{exact:false}).first().waitFor();
        assert.equal(operations.length,0);
        await ask(hr?'Od 2026-12-01 do 2026-12-10 s od 2026-11-01 do 2026-11-05':'From 2026-12-01 to 2026-12-10 with from 2026-11-01 to 2026-11-05');
        assert.equal(operations.length,0);
        await approve();
        const both=hr?'Oba uvjeta potvrđena: Glavno':'Both confirmed: Glavno';
        await panel.getByText(both,{exact:true}).waitFor();
        const first=await panel.innerText();
        for(const text of ['2 → 3 kom/', '+50%', '-75%',hr?'osnovica je nula':'zero baseline',hr?'Aktualna zaliha nepoznata':'Current stock unknown'])assert.ok(first.includes(text),text);
        assert.equal(operations.length,1);assert.equal(operations[0].get('locations'),'all_active');
        console.log('2CO BROWSER PASS '+(hr?'HR 1366x900':'EN mobile emulation 390x844')+' '+question);
        console.log(first.slice(first.indexOf(hr?'Dnevna potrošnja i aktualni minimum':'Daily consumption and current minimum')).split(hr?'Referentno →':'Reference →')[0].slice(0,1200));
        await ask(hr?'A samo u skladištu Pomoćno?':'Only in warehouse Pomoćno');
        assert.equal(operations.length,1);assert.equal(await panel.getByText(both,{exact:true}).count(),0);
        await approve();
        await panel.getByText(hr?'Oba uvjeta potvrđena: nema potvrđenih':'Both confirmed: none confirmed',{exact:true}).waitFor();
        assert.equal(operations.length,2);
        assert.deepEqual(JSON.parse(operations[1].get('locations')),['Pomoćno']);
        for(const key of ['start_date','end_date_exclusive','reference_start_date','reference_end_date_exclusive'])assert.equal(operations[1].get(key),operations[0].get(key));
        await ask(hr?'Referentno od 2026-11-01 do 2026-11-03':'Reference from 2026-11-01 to 2026-11-03');
        assert.equal(operations.length,2);await approve();
        await panel.getByText(hr?'Oba uvjeta potvrđena: nema potvrđenih':'Both confirmed: none confirmed',{exact:true}).waitFor();
        assert.equal(operations.length,3);assert.equal(operations[2].get('reference_end_date_exclusive'),'2026-11-04');
        assert.equal(operations[2].get('locations'),operations[1].get('locations'));
        assert.deepEqual(other,[]);assert.deepEqual(errors,[]);
        console.log('2CO BROWSER PASS narrowed to Pomoćno, reference date changed, consent renewed, three GETs, no agent POST');
        if(hr){
          // Inspect the links after BOTH filters changed. Open each real
          // movement page and verify its own API response against the seed.
          const links=await panel.locator('a[href^="/stock-movements?"]').evaluateAll(nodes=>nodes.map(a=>a.href));
          assert.equal(links.length,2);
          for(const [index,url] of links.entries()){
            const params=new URL(url).searchParams;
            assert.equal(params.get('product_id'),productId);assert.equal(params.get('storage_location_id'),annexId);
            assert.equal(params.get('start_date'),index?'2026-12-01':'2026-11-01');
            assert.equal(params.get('end_date'),index?'2026-12-10':'2026-11-03');
            const records=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock/movements');
            if(!index)await panel.getByRole('link',{name:'Kretanja u referentnom razdoblju'}).click();
            else await page.goto(url,{waitUntil:'domcontentloaded'});
            const response=await records;assert.equal(response.status(),200);
            const query=new URL(response.url()).searchParams;
            for(const [k,v] of params)assert.equal(query.get(k),v);
            const payload=await response.json(),rows=Array.isArray(payload)?payload:payload.data;
            assert.equal(rows.length,index?1:2);
            assert.ok(rows.every(r=>r.product_id===productId&&r.storage_location_id===annexId));
            assert.equal(rows.reduce((n,r)=>n+Number(r.change),0),index?-20:0);
            await page.getByText('Ručnici',{exact:false}).first().waitFor({state:'attached'});
          }
          console.log('2CO BROWSER PASS both movement links reach real page + signed GET, exact product, location, inclusive dates and quantities after narrowing');
          assert.deepEqual(other,[]);assert.deepEqual(errors,[]);
        }
        if(!hr){
          const visible=async text=>panel.getByText(text,{exact:false}).first().waitFor();
          await ask('Stock and activity for Ručnici in warehouse Glavno from 2026-12-01 to 2026-12-10');
          await visible('Current stock (not historical)');
          assert.equal(operations.at(-1).get('location'),'Glavno');
          const start=operations.length;
          await ask('And purchase orders?');await visible('Purchase orders are organization-wide');
          assert.equal(operations.length,start);
          await ask('across the organization');await visible('Linked shipment receipts (cumulative)');
          assert.equal(operations.length,start+1);
          const order=operations.at(-1);
          assert.equal(order.get('operation'),'read_purchase_order_lines');assert.ok(!order.has('location'));
          assert.equal(order.get('from_date'),'2026-12-01');assert.equal(order.get('through_date'),'2026-12-10');
          assert.ok((await panel.innerText()).includes('PO-2CO'));
          await ask('And only approved purchase orders?');await visible('PO-2CO');
          assert.equal(operations.at(-1).get('commercial_status'),'approved');
          assert.equal(operations.at(-1).get('through_date'),'2026-12-10');
          console.log('2CO BROWSER PASS dated stock activity and transfer, organization clarification before order read, dates preserved on status change');
          await ask('What is coming for Ručnici in warehouse Glavno from 2026-12-01 to 2026-12-10?');
          await visible('Filtered shipment lines');await visible('Tekstil');
          await ask('And procurement overview for the same period?');await visible('Procurement overview');
          await ask('Suppliers, purchase orders and linked receipts for Ručnici from supplier Tekstil from 2026-12-01 to 2026-12-10 only open purchase orders');
          await visible('Linked shipment receipts (cumulative)');await visible('Known order totals by unit');
          await ask('And only approved purchase orders?');await visible('PO-2CO');
          assert.equal(operations.at(-1).get('supplier'),'Tekstil');assert.equal(operations.at(-1).get('commercial_status'),'approved');
          console.log('2CO BROWSER PASS scheduled vs actual delivery, procurement bridge, linked receipt, supplier and dates preserved');
          await ask('How many Ručnici in warehouse Glavno? and separately Purchase orders for Ručnici');
          await visible('Review local read scopes');await visible('Orders cover the organization');
          await panel.getByRole('button',{name:'Run approved reads',exact:true}).click();
          await visible('Completed read plan');await visible('PO-2CO');
          await ask('Which products are below the minimum and check their open shipments and open purchase orders?');
          await visible('Review dependent read scopes');
          await panel.getByRole('button',{name:'Run approved dependent reads',exact:true}).click();
          await visible('Completed read plan');await visible('PO-2CO');await visible('Tekstil');
          console.log('2CO BROWSER PASS independent and dependent plans, organization scope confirmed, evidence shown at end');
          await ask('Replenishment need for Ručnici in warehouse Glavno');await visible('Current replenishment calculation');
          await ask('Warehouse shortages in Glavno');await visible('Warehouse replenishment');
          await visible('Displayed lines: 15');await visible('Limited display; not a complete list or total.');
          console.log('2CO BROWSER PASS current replenishment and explicit truncation of 15 visible rows on a large warehouse');
          await ask('Compare daily consumption for Ručnici in warehouse Glavno from 2026-12-01 to 2026-12-10 with from 2026-11-01 to 2026-11-05');
          const approval=panel.getByRole('button',{name:'Run approved natural comparison',exact:true});await approval.waitFor();
          await revoke();
          const denied=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock-agent/natural-operations');
          await approval.click();const response=await denied;
          assert.equal(response.status(),403);assert.ok(!(await response.text()).includes('reports'));
          await panel.waitFor({state:'hidden'});
          assert.equal(await page.getByText('Daily consumption and current minimum',{exact:true}).count(),0);
          console.log('2CO BROWSER PASS live role change after review but before GET returns 403, closes panel and shows no report');
          assert.deepEqual(other,[]);assert.deepEqual(errors,[]);
        }
      }catch(err){
        console.error('Browser context',new URL(page.url()).pathname,errors,(await page.locator('body').innerText()).slice(-1800));
        throw err;
      }finally{await page.close();}
    }
  }finally{await browser?.close();await server?.close();process.chdir(cwd);}
}
