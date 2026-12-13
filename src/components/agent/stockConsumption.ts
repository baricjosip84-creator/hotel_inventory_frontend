import { validMovementRange } from './stockAgentPageContext';

export type Periods = {start:string; end:string; previousStart:string; previousEnd:string};
export type DailyScope = {product:string; locations:string[] | null; periods?:Periods};
export type Minimum = {product_id:string; storage_location_id:string; unit:string; usable:string; minimum:string; shortage:string};
type Evidence = {matched_rows:number; unclassified_rows:number; by_unit:{unit:string;unit_source:string;inbound:string;outbound:string}[]};

const clean = (s:string) => s.normalize('NFC').trim().toLocaleLowerCase('hr');
const name = (s:string) => s.length >= 2 && s.length <= 100 && !/[%_\\\p{Cc};]/u.test(s);
const lead = /^(?:(?:usporedi|prika[žz]i) dnevnu potro[šs]nju|(?:compare|show) daily consumption|u kojim (?:je )?skladi[šs]tima (?:je )?dnevna potro[šs]nja|(?:in |at )?which warehouses? (?:(?:had|saw|have) (?:increased|higher|an increase in)|did) daily consumption|where (?:did|has) daily consumption)\b/iu;
export function isDailyQuestion(s:string) { return lead.test(s.trim()); }
export function sameProduct(requested:string,actual:string) {
  const term=clean(requested), v=clean(actual);
  return v===term || (/nika$/u.test(term) && (v===term.slice(0,-1)||v===term.slice(0,-2)+'ci')) ||
    (/nike$/u.test(term)&&v===term.slice(0,-2)+'ci');
}
function inclusive(a:string,b:string) {
  const t=Date.parse(b+'T00:00:00Z');
  if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==b||b>='9999-12-31')return null;
  const end=new Date(t+86400000).toISOString().slice(0,10);
  return validMovementRange(a,end)?[a,end]:null;
}
type DailyPlan = {kind:'invalid'} | {kind:'review';scope:DailyScope};
// A missing time window is a clarification, never an implicit rolling period.
// A follow-up changes only explicit fields. Names are resolved by the server.
export function dailyPlan(input:string, prior?:DailyScope):DailyPlan|null {
  let s=input.trim().replace(/[?!.]$/u,'').trim();
  const invalid:DailyPlan={kind:'invalid'};
  const initial=isDailyQuestion(s);
  if(!initial&&!prior)return null;
  const both=s.match(/(?:^|\s)(?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2}) (?:s|sa|u odnosu na|with|versus|vs\.?) (?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2})$/iu);
  let periods=prior?.periods;
  if(both){
    const sel=inclusive(both[1],both[2]),ref=inclusive(both[3],both[4]);
    if(!sel||!ref)return invalid;
    periods={start:sel[0],end:sel[1],previousStart:ref[0],previousEnd:ref[1]};
    s=s.slice(0,both.index).trim();
  }
  let locations=prior?.locations??null, product=prior?.product??'';
  if(initial) {
    const hr=s.match(/^u kojim (?:je )?skladi[šs]tima (?:je )?dnevna potro[šs]nja (.+?) (?:porasla|rasla)(?: i gdje (?:smo |je zaliha )?(?:sada |sad )?ispod (?:minimalne zalihe|minimuma))?$/iu);
    const en=s.match(/^(?:(?:in |at )?which warehouses? did|where (?:did|has)) daily consumption (?:of|for) (.+?) increase(?:d)?(?: and (?:where |which warehouses? )?(?:are we |are )?(?:now )?below (?:the )?minimum(?: stock(?: level)?)?(?: now)?)?$/iu)
      ??s.match(/^which warehouses? (?:had|saw|have) (?:increased|higher|an increase in) daily consumption (?:of|for) (.+?)(?: and (?:are )?(?:now )?below (?:the )?minimum(?: stock)?)?$/iu);
    const direct=s.match(/^(?:(?:usporedi|prika[žz]i) dnevnu potro[šs]nju za|(?:compare|show) daily consumption (?:for|of)) (.+?)(?: (?:u skladi[šs]t(?:u|ima)|in warehouses?) (.+))?$/iu);
    const match=hr??en??direct;
    if(!match)return invalid;
    product=match[1].trim();
    if(!prior||!sameProduct(product,prior.product)){
      locations=null;
      if(!both)periods=undefined;
    }
    if(direct?.[2])locations=direct[2].split(';').map(v=>v.trim());
  } else {
    s=s.replace(/^(?:a |and )?(?:samo |only )?/iu,'').replace(/^(?:compare consumption|usporedi potro[šs]nju)(?: |$)/iu,'');
    if((!s&&!both)||/^(?:only|samo|and|a)$/iu.test(s))return invalid;
    const one=s.match(/^(odabrano|referentno|selected|reference) (?:od|from) (\d{4}-\d{2}-\d{2}) (?:do|to|through) (\d{4}-\d{2}-\d{2})$/iu);
    const names=s.match(/^(?:u skladi[šs]t(?:u|ima)|in warehouses?|skladi[šs]ta|warehouses):? (.+)$/iu);
    const target=s.match(/^(?:za proizvod|for product) (.+)$/iu);
    if(one){
      const range=inclusive(one[2],one[3]);if(!periods||!range||both)return invalid;
      periods=/^(?:odabrano|selected)$/iu.test(one[1])?{...periods,start:range[0],end:range[1]}:{...periods,previousStart:range[0],previousEnd:range[1]};
    } else if(/^(?:u svim skladi[šs]tima|sva skladi[šs]ta|(?:in )?all warehouses)$/iu.test(s))locations=null;
    else if(names)locations=names[1].split(';').map(v=>v.trim());
    else if(target)product=target[1].trim();
    else if(!both&&!/^(?:ponovi|isto|repeat|same comparison|ista usporedba)$/iu.test(s) )return null;
    else if(both&&s!=='')return invalid;
  }
  if(!name(product)||locations&&(!locations.length||locations.length>4||!locations.every(name)||new Set(locations.map(clean)).size!==locations.length))return invalid;
  return {kind:'review',scope:{product,locations,periods}};
}

// Divide last. Changing precision for display cannot change a sign or a ranking.
function ratio(n:bigint,d:bigint,places:number) {
  if(n===0n)return '0';
  const scale=10n**BigInt(places), magnitude=n<0n?-n:n;
  const rounded=(magnitude*scale*2n+d)/(2n*d);
  const digits=rounded.toString().padStart(places+1,'0');
  if(!rounded)return (n<0n?'>−':'<')+'0.'+'0'.repeat(places-1)+'1';
  return (n<0n?'-':'')+digits.slice(0,-places)+('.'+digits.slice(-places)).replace(/0+$/,'').replace(/\.$/,'');
}
export function dailyRates(p:Periods,previous:Evidence,selected:Evidence,asOf:string) {
  if(!validMovementRange(p.start,p.end)||!validMovementRange(p.previousStart,p.previousEnd)||
      p.end>asOf||p.previousEnd>asOf)return {reason:'unfinished'} as const;
  if(p.previousEnd>p.start)return {reason:'order'} as const;
  if(!previous.matched_rows||!selected.matched_rows||previous.unclassified_rows||selected.unclassified_rows)return {reason:'missing'} as const;
  const [a]=previous.by_unit,[b]=selected.by_unit;
  if(previous.by_unit.length!==1||selected.by_unit.length!==1||a.unit!==b.unit||
      a.unit_source!=='historical_snapshot'||b.unit_source!=='historical_snapshot')return {reason:'units'} as const;
  const digits=Math.max(...[a,b].flatMap(g=>[g.outbound,g.inbound].map(v=>v.split('.')[1]?.length??0)));
  const scale=10n**BigInt(digits);
  const integer=(s:string)=>{const [w,f='']=s.split('.');return BigInt(w+f.padEnd(digits,'0'));};
  const days=(start:string,end:string)=>BigInt((Date.parse(end)-Date.parse(start))/86400000);
  const refDays=days(p.previousStart,p.previousEnd),selDays=days(p.start,p.end);
  const ref=integer(a.outbound)-integer(a.inbound),sel=integer(b.outbound)-integer(b.inbound);
  if(ref<0n||sel<0n)return {reason:'negative'} as const;
  const difference=sel*refDays-ref*selDays;
  return {unit:a.unit,previous:ratio(ref,scale*refDays,4),selected:ratio(sel,scale*selDays,4),
    direction:difference>0n?'up':difference<0n?'down':'same',
    percent:ref===0n?null:ratio(difference*100n,ref*selDays,2)} as const;
}
