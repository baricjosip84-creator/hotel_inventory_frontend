// Test only: called by the local, disposable PostgreSQL activity harness.
// The real app runs in Vite development mode. No synthetic API responses. One request is deliberately interrupted.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createServer} from 'vite';
export async function checkBrowser({base,token,locale,revoke,restore,receive,thread,po,sh,tr,prepareQuestion,verifyQuestion}){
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
    console.log('2CP Chromium '+browser.version()+' /stock private conversation to real document routes, Vite development + signed HTTP');
    for(const hr of [false,true]){
      await locale(hr?'hr-HR':'en-GB');
      const page=await browser.newPage({viewport:hr?{width:390,height:844}:{width:1366,height:900},isMobile:hr,hasTouch:hr,locale:hr?'hr-HR':'en-GB',serviceWorkers:'block'});
      page.setDefaultTimeout(12500);
      const writes=[],errors=[],seen=[];
      let interrupt=false;
      page.on('pageerror',err=>errors.push(err.message));
      page.on('request',req=>{
        const url=new URL(req.url());
        if(url.pathname.startsWith('/api/')&&!['GET','OPTIONS','HEAD'].includes(req.method()))writes.push(req.method()+' '+url.pathname);
      });
      page.on('response',response=>{
        const url=new URL(response.url());
        if(url.pathname.endsWith('/source')||response.status()>=400)seen.push([url.pathname.replace(/[a-f0-9-]{36}/g,'ID'),url.searchParams.get('mode'),response.status()]);
      });
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(interrupt&&url.pathname.endsWith('/source')&&url.searchParams.get('mode')==='resume'){
          interrupt=false;return route.abort('connectionreset');
        }
        return url.origin===origin?route.continue():route.abort();
      });
      await page.addInitScript(({token,hr})=>{
        localStorage.setItem('inventory_access_token',token);
        localStorage.setItem('inventory_locale',hr?'hr-HR':'en-GB');
      },{token,hr});
      const panel=page.locator('.sm-agent-panel'),launch=page.locator('.sm-agent-launch'),history=panel.locator('.sm-agent-history article');
      const waitPanel=()=>page.locator('.sm-agent-panel[aria-busy="false"]').waitFor();
      const pick=async()=>{
        const details=panel.locator('details.sm-agent-advanced').first();
        if(!(await details.evaluate(x=>x.open)))await details.locator('summary').click();
        await details.locator('select').first().selectOption(thread.id);
        await history.nth(4).waitFor();
        await waitPanel();
        assert.equal(await history.count(),5);
      };
      const req=path=>page.waitForResponse(r=>new URL(r.url()).pathname===path&&r.request().method()==='GET');
      const fetchSource=mode=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock-agent/conversations/'+thread.id+'/source'&&new URL(r.url()).searchParams.get('mode')===mode);
      const enter=async(index,kind)=>{
        const id=kind==='order'?po.purchase_order_id:kind==='transfer'?tr.transfer_id:sh.shipment_id;
        const path=kind==='order'?'/purchase-orders':kind==='transfer'?'/stock-transfers':'/shipments';
        const [proof,detail,items]=await Promise.all([fetchSource('open'),req('/api'+path+'/'+id),path==='/shipments'?req('/api/shipment-items/'+id):null,
          history.nth(index).locator('[data-open-source="'+kind+'"]').first().click({timeout:5000})]);
        assert.equal(proof.status(),200);
        assert.equal((await proof.json()).record_id,id);
        assert.equal(detail.status(),200);
        const data=await detail.json();
        assert.equal((data.shipment??data.purchase_order??data.transfer??data).id,id);
        await launch.waitFor();
        assert.equal(await launch.textContent(),hr?'Povratak u razgovor':'Return to conversation');
        assert.equal(await history.count(),0);
        const url=new URL(page.url());
        assert.equal(url.pathname,path);assert.ok(!url.href.includes(thread.id));
        if(items){
          assert.equal(items.status(),200);
          assert.ok((await items.json()).some(item=>item.id===sh.id&&item.shipment_id===id));
          const item=page.locator('#shipment-line-'+sh.id);
          await item.waitFor();
          await page.waitForURL(u=>u.pathname==='/shipments'&&!u.search);
          assert.match(await item.innerText(),/Ručnici/);
          assert.doesNotMatch(await page.locator('body').innerText(),/Scanned Match|opened from scanner|otvoren[a]? iz skenera/i);
        }else{
          assert.equal(url.searchParams.get(kind==='order'?'purchaseOrderId':'transfer_id'),id);
          if(kind==='order'){
            assert.ok(data.items.some(i=>i.id===po.id));
            await page.getByText('PO-2CO',{exact:false}).filter({visible:true}).first().waitFor();
          }else{
            assert.ok(data.items.some(i=>i.id===tr.id&&Number(i.quantity)===2));
            await page.locator('td strong').filter({hasText:'Ručnici'}).first().waitFor();
          }
        }
      };
      const resume=async(index,kind)=>{
        let response;
        if(!hr&&kind==='order'){
          interrupt=true;
          await launch.click();
          await panel.locator('.sm-agent-error').waitFor();
          await waitPanel();assert.ok(!interrupt);assert.equal(await history.count(),0);
          [response]=await Promise.all([fetchSource('resume'),panel.getByRole('button',{name:'Reload history'}).click()]);
          console.log('2CP PASS interrupted return shows no recorded data and reload retries only the authorized source GET');
        }else [response]=await Promise.all([fetchSource('resume'),launch.click()]);
        assert.equal(response.status(),200);
        const review=history.nth(index).locator('[data-source-review="'+kind+'"]');
        await review.waitFor();await waitPanel();
        assert.equal(await panel.locator('[data-source-review]').count(),1);
        assert.equal(await panel.locator('textarea').first().inputValue(),'');
        return review;
      };
      const check=async(review,outcome='matched')=>{
        const [res]=await Promise.all([fetchSource('read'),review.locator('button').click()]);
        assert.equal(res.status(),200);
        await waitPanel();
        const block=review.locator('[data-source-outcome="'+outcome+'"]');
        await block.waitFor();
        return block.innerText();
      };
      const askLine=async(review,text,outcome='matched')=>{
        await panel.locator('textarea').fill(text);
        const [response]=await Promise.all([fetchSource('read'),panel.locator('button.sm-agent-send[type=button]').first().click()]);
        assert.equal(response.status(),200);
        await waitPanel();
        return review.locator('[data-source-outcome="'+outcome+'"]').innerText();
      };
      try{
        // Initial cold Vite module compilation only. Keep the existing interaction,
        // HTTP, and all subsequent navigation deadlines unchanged.
        await page.goto(origin+'/stock',{waitUntil:'domcontentloaded',timeout:60000});
        await launch.click({timeout:40000});await waitPanel();await pick();
        await enter(0,'order');
        const order=await resume(0,'order');
        assert.equal(await order.locator('select').inputValue(),'open');
        assert.match(await order.innerText(),/2026-12-01 – 2026-12-10/);
        assert.match(await check(order),/7 kom/);
        await order.locator('select').selectOption('completed');
        assert.equal(await order.locator('[data-source-outcome]').count(),0);
        assert.doesNotMatch(await check(order,'outside_filter'),/\d+ kom/);
        await order.locator('select').selectOption('approved');
        assert.match(await check(order),/10 kom/);
        console.log('2CP PASS '+(hr?'HR mobile':'EN desktop')+' earlier order in mixed history, exact document, return, supplier/date scope, change filter and recover');
        await enter(0,'receipt');await receive(5);
        const receipt=await resume(0,'receipt');
        const changed=await check(receipt);
        assert.match(changed,/3 kom/);assert.match(changed,/5 kom/);assert.match(changed,/7 kom/);
        await enter(1,'shipment');
        const shipment=await resume(1,'shipment');
        assert.match(await check(shipment),/8 kom/);
        await shipment.locator('select').selectOption('received');
        assert.doesNotMatch(await check(shipment,'outside_filter'),/\d+ kom/);
        await receive(3);
        console.log('2CP PASS linked receipt vs filtered shipment, exact item on same page, fresh cumulative receipt and no scanner handoff');
        await enter(4,'transfer');
        const transfer=await resume(4,'transfer');
        assert.equal(await transfer.locator('select').nth(1).inputValue(),'outgoing');
        assert.match(await check(transfer),/2 kom/);
        await transfer.locator('select').nth(1).selectOption('incoming');
        assert.doesNotMatch(await check(transfer,'outside_filter'),/\d+ kom/);
        await transfer.locator('select').nth(1).selectOption('all');
        assert.match(await check(transfer),/2 kom/);
        assert.doesNotMatch(await askLine(transfer,hr?'Prikaži ovaj transfer samo ako je ulazni.':'Show this transfer only if incoming.','outside_filter'),/\d+ kom/);
        assert.equal(await transfer.locator('select').nth(1).inputValue(),'incoming');
        assert.equal(await transfer.locator('select').first().inputValue(),'draft');
        assert.match(await askLine(transfer,hr?'Prikaži ovaj transfer samo ako je izlazni.':'Show this transfer only if outgoing.'),/2 kom/);
        console.log('2CP PASS exact transfer, draft status and date range retained across direction change');
        await enter(2,'receipt');await revoke();
        const [denied]=await Promise.all([fetchSource('resume'),launch.click()]);
        assert.equal(denied.status(),404);
        await waitPanel();
        assert.equal(await history.count(),0);assert.doesNotMatch(await panel.innerText(),/Tekstil|PO-2CO|Ručnici/);
        await restore();
        await panel.getByRole('button',{name:hr?'Učitaj povijest':'Reload history',exact:true}).click();
        await waitPanel();await pick();
        await enter(3,'shipment');
        const latest=await resume(3,'shipment');
        assert.equal(await latest.locator('select').count(),0);
        assert.match(await check(latest),/3 kom/);
        const storage=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,window.history.state]));
        assert.ok(!storage.includes(thread.id)&&!storage.includes(thread.turns[0].question));
        assert.deepEqual(errors,[]);
        assert.deepEqual(writes.filter(w=>/\/api\/(stock-agent|stock-transfers|shipments|shipment-items|purchase-orders|stock)(\/|$)/.test(w)),[]);
        console.log('2CP PASS denied return discards history, restored role and latest line rechecked. No document, inventory or agent write. Other page mutations '+JSON.stringify([...new Set(writes)]));
        if(hr){
          // Do this last. From here one intentional private history POST is
          // expected, captured by the isolated provider transport on the server.
          const details=panel.locator('details.sm-agent-advanced');
          if(!(await details.first().evaluate(x=>x.open)))await details.first().locator('summary').click();
          await details.first().locator('select').first().selectOption('');
          await waitPanel();await details.first().locator('summary').click();
          const search=details.nth(1);
          if(!(await search.evaluate(x=>x.open)))await search.locator('summary').click();
          await search.locator('input[maxlength="100"]').fill('Tekstil');
          await search.getByRole('button',{name:/Pretraži proizvode narudžbenica/}).click();
          await waitPanel();
          const pid=thread.turns[0].selection.product_id;
          await panel.locator('select').filter({has:page.locator('option[value="'+pid+':null"]')}).selectOption(pid+':null');
          const advanced=details.last();
          if(!(await advanced.evaluate(x=>x.open)))await advanced.locator('summary').click();
          await advanced.getByRole('button',{name:'Učitaj dobavljače narudžbenica'}).click();
          await waitPanel();
          await advanced.locator('select').filter({has:page.locator('option[value="'+po.supplier_id+'"]')}).selectOption(po.supplier_id);
          for(const [i,d] of ['2026-12-13','2026-12-01','2026-12-10'].entries())await advanced.locator('input[type=date]').nth(i).fill(d);
          await panel.locator('textarea').fill('Koliko je ručnika još na narudžbenici?');
          const manual=panel.getByRole('button',{name:'Postavi filtre ručno'});
          if(await manual.isVisible())await manual.click();
          const confirm=panel.getByRole('button',{name:'Potvrdi razjašnjeni opseg'});
          if(await confirm.isVisible())await confirm.click();
          const submit=panel.locator('button.sm-agent-send[type=submit]');
          assert.ok(await submit.isDisabled());
          await panel.locator('.sm-agent-consent input[type=checkbox]').check();
          assert.ok(await submit.isEnabled(),(await panel.innerText()).slice(-720));
          await prepareQuestion();
          const [response]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/stock-agent/conversations'&&r.request().method()==='POST'),submit.click()]);
          assert.equal(response.status(),200);
          const fresh=await response.json();
          assert.equal(fresh.version,1);assert.notEqual(fresh.id,thread.id);
          assert.deepEqual(fresh.turns[0].evidence.filter,thread.turns[0].evidence.filter);
          assert.equal(fresh.turns[0].evidence.rows[0].id,po.id);
          thread=fresh; await waitPanel();
          await enter(0,'receipt');await receive(5);
          const source=await resume(0,'receipt');
          assert.match(await askLine(source,'Koliko je sada zaprimljeno na ovoj stavci?'),/5 kom/);
          assert.match(await askLine(source,'Prikaži ovu stavku samo ako je narudžbenica odobrena.'),/5 kom/);
          assert.equal(await source.locator('select').inputValue(),'approved');
          const before=seen.length;
          await panel.locator('textarea').fill('Provjeri ovu stavku i promijeni skladište u Spa.');
          await panel.locator('button.sm-agent-send[type=button]').first().click();
          await panel.getByText(/Odaberi filtre na vraćenoj stavci/).waitFor();
          assert.equal(await source.locator('[data-source-outcome]').count(),0);
          assert.equal(seen.length,before);
          assert.deepEqual(writes,['POST /api/stock-agent/conversations']);
          assert.deepEqual(errors,[]);
          await receive(3);await verifyQuestion(thread);
          console.log('2CP PASS HR question entered in Chromium, searched supplier and product, explicit consent once, new saved answer, exact linked item, typed cumulative receipt + order filter, unsupported modifier clarified without fallback or extra provider call');
        }
      }catch(err){
        console.error('2CP browser stage',new URL(page.url()).pathname,seen.slice(-6),errors.slice(-2), (await panel.count())? (await panel.innerText()).slice(0,200):'closed',writes.slice(-5));
        throw err;
      }finally{await restore();await receive(3);await page.close();}
    }
  }finally{await browser?.close();await server?.close();process.chdir(cwd);}
}
