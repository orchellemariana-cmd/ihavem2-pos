/* iHAVEM2 POS
   Data lives in Supabase: `docs` (coll, id, data, updated_at) and `profiles` (users).
   Collections in docs: products, stock, sales, pays, expenses, config. */
'use strict';
const SB_URL='https://ylgyfguvcarpetlocgml.supabase.co';
const SB_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlsZ3lmZ3V2Y2FycGV0bG9jZ21sIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzMDA3OTQsImV4cCI6MjEwNzg3Njc5NH0.r8FBH2a_b_WbmzH0wZZvqo9DMAAif32HoUmsauoNRsk';

/* ================= helpers ================= */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const n0=n=>Math.round(Number(n)||0).toLocaleString('en-US');
const fmt=n=>n0(n)+' ₭';
const num=(n,c='')=>`<span class="num ${c}">${fmt(n)}</span>`;
const sum=(a,f)=>a.reduce((x,y)=>x+(Number(f(y))||0),0);
const z=x=>String(x).padStart(2,'0');
const dayKey=d=>{const x=new Date(d);return x.getFullYear()+'-'+z(x.getMonth()+1)+'-'+z(x.getDate())};
const dDate=d=>new Date(d).toLocaleDateString('en-GB');
const dTime=d=>new Date(d).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const dFull=d=>dDate(d)+' '+dTime(d);
const isToday=d=>dayKey(d)===dayKey(new Date());
const newId=()=>Date.now()+Math.random().toString(36).slice(2,6);
const money=el=>Number(String(el.value).replace(/\D/g,''))||0;
const setMoney=(el,v)=>{el.value=v?n0(v):''};
const lsGet=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
const script=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error(src))};document.head.append(s)});

// Money inputs show thousands separators while typing.
document.addEventListener('input',e=>{const t=e.target;if(!t.matches('[data-money]'))return;const tail=t.value.length-t.selectionEnd;setMoney(t,money(t));const p=Math.max(0,t.value.length-tail);t.setSelectionRange(p,p)},true);
const prepMoney=r=>$$('[data-money]',r).forEach(i=>{i.inputMode='numeric';i.autocomplete='off'});

function toast(m,bad){
  const t=$('#toast');t.textContent=m;t.classList.toggle('bad',!!bad);
  ($$('dialog[open]').pop()||document.body).append(t); // stay above an open dialog
  t.hidden=false;clearTimeout(toast.h);toast.h=setTimeout(()=>{t.hidden=true},bad?6000:2400);
}
const why=e=>!navigator.onLine||/fetch|network/i.test(e&&e.message||'')?'ບໍ່ມີອິນເຕີເນັດ':/row-level|permission|42501/i.test((e&&(e.message+e.code))||'')?'ບັນຊີນີ້ບໍ່ມີສິດ':(e&&(e.message||e.code))||'';
const fail=(e,m='ບັນທຶກບໍ່ສຳເລັດ')=>{console.error(e);toast(m+(why(e)?': '+why(e):''),true)};

/* Dialog. Closing it any way (button, Esc, backdrop) removes it and calls onClose. */
function sheet({title,body,cls='',onClose}){
  const d=document.createElement('dialog');d.className=cls;
  d.innerHTML=title==null?body:`<div class="d-head"><h2>${esc(title)}</h2><button type="button" class="ib" data-close aria-label="ປິດ">${ic('x')}</button></div><div class="d-body">${body}</div>`;
  document.body.append(d);prepMoney(d);
  d.addEventListener('close',()=>{if(d.contains($('#toast')))document.body.append($('#toast'));d.remove();onClose&&onClose(d.returnValue)});
  let down=null;d.addEventListener('pointerdown',e=>{down=e.target});
  d.addEventListener('click',e=>{if((e.target===d&&down===d&&!$('form',d))||e.target.closest('[data-close]'))d.close('')});
  d.showModal();return d;
}
const yes=(title,text='',ok='ຍືນຍັນ',danger)=>new Promise(r=>{
  const d=sheet({title,body:`<p>${esc(text)}</p><div class="d-foot"><button type="button" class="btn" data-close>ກັບຄືນ</button><button type="button" class="btn ${danger?'danger':'pri'}" id="ok">${esc(ok)}</button></div>`,onClose:v=>r(v==='ok')});
  $('#ok',d).onclick=()=>d.close('ok')});
/* Form dialog: save(data, form) may throw; the dialog then stays open with the input intact. */
function formSheet({title,body,ok='ບັນທຶກ',cls,save}){
  const d=sheet({title,cls,body:`<form class="stack">${body}<div class="d-foot"><button type="button" class="btn" data-close>ຍົກເລີກ</button><button class="btn pri" id="ok">${esc(ok)}</button></div></form>`});
  const f=$('form',d);
  f.onsubmit=async e=>{e.preventDefault();const b=$('#ok',d);if(b.disabled)return;b.disabled=true;try{if(await save(f)!==false)d.close('ok')}catch(x){fail(x)}finally{b.disabled=false}};
  return d;
}

/* ================= state ================= */
const C={products:new Map(),stock:new Map(),sales:new Map(),pays:new Map(),expenses:new Map()};
let SB,SESS=null,USERS=[],VIEW='sell',cart={},live=false,loaded=false,lastSync=0;
let SHOP={name:'iHAVEM2',tag:'SECOND HAND COMPUTERS',tel:'',addr:'',foot:'',low:2,...lsGet('pos_shop')};
let THEME={mode:'dark',i:0,...lsGet('pos_theme')};
const LOGO0='assets/logo.jpg';let LOGO=LOGO0,PAYQR='';
let P=[],S=[],PY=[],EX=[];
const admin=()=>!!SESS&&SESS.role==='admin';
const low=()=>Number.isFinite(SHOP.low)?SHOP.low:2;
const prod=id=>P.find(p=>String(p.id)===String(id));
const sale=no=>S.find(s=>s.no===no);
const profit=s=>s.total-sum(s.lines,l=>(l.cost||0)*l.q);
const CATS=[['laptop','ໂນດບຸກ'],['pc','ຄອມຕັ້ງໂຕະ'],['monitor','ຈໍ'],['phone','ໂທລະສັບ'],['part','ອຸປະກອນ']];
const catOf=p=>p.cat||(/iphone|ipad|galaxy|redmi|\b(oppo|vivo|realme|xiaomi|pixel|huawei|tablet)\b|ໂທລະສັບ/i.test(p.name)&&!/book|monitor/i.test(p.name)?'phone':/monitor|display|ຈໍ/i.test(p.name)?'monitor':/optiplex|prodesk|elitedesk|thinkcentre|\bsff\b|tower|desktop|\bpc\b/i.test(p.name)?'pc':/latitude|elitebook|probook|thinkpad|ideapad|macbook|inspiron|vostro|vivobook|zenbook|aspire|laptop|notebook|ໂນດບຸກ/i.test(p.name)?'laptop':'part');
const grade=g=>{const l=String(g||'').replace('ເກຣດ','').trim();return l?`<span class="grade ${esc(l)}" title="${esc(g)}">${esc(l)}</span>`:''};

/* ================= data ================= */
const ok=r=>{if(r.error)throw r.error;return r.data};
let newest='';const seen=r=>{if(r.updated_at>newest)newest=r.updated_at};
async function listAll(coll){ // the API returns at most 1000 rows per request
  const out=[];for(let o=0;;o+=1000){const d=ok(await SB.from('docs').select('id,data,updated_at').eq('coll',coll).order('id').range(o,o+999));d.forEach(seen);out.push(...d);if(d.length<1000)return out}
}
const row=(coll,id,data)=>({coll,id:String(id),data,updated_at:new Date().toISOString()});
async function put(coll,id,data){ok(await SB.from('docs').upsert(row(coll,id,data)));setLocal(coll,id,data)}
async function del(coll,id){ok(await SB.from('docs').delete().eq('coll',coll).eq('id',String(id)));setLocal(coll,id,null)}
function setLocal(coll,id,data){
  if(coll==='config')return applyConfig(id,data);
  const m=C[coll];if(!m)return;data==null?m.delete(String(id)):m.set(String(id),data);derive();
}
function derive(){
  P=[...C.products].map(([id,p])=>({...p,stock:C.stock.has(id)?C.stock.get(id).n:(p.stock||0)}));
  S=[...C.sales.values()].sort((a,b)=>a.date<b.date?1:-1); // newest first
  PY=[...C.pays.values()];EX=[...C.expenses.values()];
  if(loaded)for(const k in cart)if(!prod(k))delete cart[k];
  if(!derive.q){derive.q=true;requestAnimationFrame(()=>{derive.q=false;render()})}
}
/* Change stock by a delta. Uses the atomic SQL function when installed
   (supabase/hardening.sql); otherwise reads the current number first. */
let noRpc=false;
async function moveStock(id,delta){
  id=String(id);
  if(!noRpc){const r=await SB.rpc('adjust_stock',{p_id:id,p_delta:delta});
    if(!r.error)return setLocal('stock',id,{n:r.data});
    if(r.error.code!=='PGRST202')throw r.error;noRpc=true}
  const d=ok(await SB.from('docs').select('data').eq('coll','stock').eq('id',id).maybeSingle());
  const cur=d?d.data.n:((C.products.get(id)||{}).stock||0);
  await put('stock',id,{n:Math.max(0,cur+delta)});
}
let cfgOk=false; // true once the settings were read as a signed-in user
async function loadConfig(){
  const inside=!!SESS;
  try{ok(await SB.from('docs').select('id,data').eq('coll','config').in('id',['shop','theme','logo','payqr'])).forEach(r=>applyConfig(r.id,r.data));if(inside&&!cfgOk){cfgOk=true;fillShop()}}catch(e){console.warn('config',e)}
}
function applyConfig(id,d){
  if(id==='shop'&&d){SHOP={...SHOP,...d};lsSet('pos_shop',SHOP)}
  if(id==='theme'&&d){THEME={...THEME,...d};lsSet('pos_theme',THEME);applyTheme()}
  if(id==='logo')LOGO=d&&d.d||LOGO0;
  if(id==='payqr')PAYQR=d&&d.d||'';
  brand();if(SESS)render();
}
const missing=new Set(Object.keys(C)); // collections not loaded yet; sync() keeps retrying them
async function loadAll(names=Object.keys(C)){
  const t=Date.now(),res=await Promise.allSettled(names.map(listAll));
  names.forEach((n,i)=>{if(res[i].status==='fulfilled'){C[n]=new Map(res[i].value.map(r=>[r.id,r.data]));missing.delete(n)}else{missing.add(n);console.error(n,res[i].reason)}});
  if(!lastSync||names.length===Object.keys(C).length)lastSync=t;
  loaded=!missing.has('products');derive();
  const bad=res.find(r=>r.status==='rejected');if(bad)throw bad.reason;
}
async function loadUsers(){try{USERS=ok(await SB.from('profiles').select('id,email,name,role'));drawUsers();badge()}catch(e){console.warn('users',e)}}
/* Realtime pushes single changes. A light poll of recently changed rows covers dropped connections. */
function connect(){
  SB.channel('pos').on('postgres_changes',{event:'*',schema:'public',table:'docs'},p=>{
    const o=p.eventType==='DELETE'?p.old:p.new;if(!o||!o.coll)return;
    if(p.eventType!=='DELETE'&&o.data==null)return sync(); // row too big for a push
    setLocal(o.coll,o.id,p.eventType==='DELETE'?null:o.data);
  }).on('postgres_changes',{event:'*',schema:'public',table:'profiles'},loadUsers)
    .subscribe(st=>{live=st==='SUBSCRIBED';drawWho()});
  let n=0;setInterval(()=>{n++;if(document.hidden||(live&&n%3))return;sync(n%15===0)},20000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
  addEventListener('online',()=>sync());addEventListener('offline',drawWho);
}
let syncErr=false;
async function sync(prune){
  if(!SESS||sync.busy)return;sync.busy=true;
  try{
    if(!cfgOk)await loadConfig();
    if(missing.size)await loadAll([...missing]);
    {
      // Rows are stamped by whichever device wrote them, so start from the older of the two clocks.
      const t=Date.now(),since=new Date(Math.min(lastSync,Date.parse(newest)||lastSync)-3*60e3).toISOString();
      const d=ok(await SB.from('docs').select('coll,id,data,updated_at').in('coll',[...Object.keys(C),'config']).gt('updated_at',since).limit(1000));
      if(d.length===1000)await loadAll();else{d.forEach(r=>{seen(r);setLocal(r.coll,r.id,r.data)});lastSync=t}
      // Every few minutes compare ids too: finds deletions, and rows from a device whose clock is wrong.
      if(prune){await loadAll(['stock']);for(const c of['products','sales','pays','expenses']){const ids=new Set();
        for(let o=0;;o+=1000){const x=ok(await SB.from('docs').select('id').eq('coll',c).order('id').range(o,o+999));x.forEach(r=>ids.add(r.id));if(x.length<1000)break}
        for(const k of[...C[c].keys()])if(!ids.has(k))setLocal(c,k,null);
        const lack=[...ids].filter(k=>!C[c].has(k));for(let i=0;i<lack.length;i+=100)ok(await SB.from('docs').select('id,data').eq('coll',c).in('id',lack.slice(i,i+100))).forEach(r=>setLocal(c,r.id,r.data))}}
    }syncErr=false;
  }catch(e){syncErr=true;console.warn('sync',e)}finally{sync.busy=false;drawWho()}
}

/* A stock change that is safe to press twice: after a failed try it re-reads the count
   and does nothing if the first try did reach the server. */
function stockMover(id){
  id=String(id);let want=null;
  const read=async()=>{const d=ok(await SB.from('docs').select('data').eq('coll','stock').eq('id',id).maybeSingle());return d?d.data.n:((C.products.get(id)||{}).stock||0)};
  return async delta=>{const now=await read();if(want!==null&&now===want)return setLocal('stock',id,{n:now});want=Math.max(0,now+delta);await moveStock(id,delta)};
}

/* ================= theme, brand ================= */
// name, accent, background tint
const PRE=[['ຟ້າ','#1565ff','#071a3a'],['ມ່ວງ','#6d3bff','#1b0f3a'],['ຂຽວ','#12a37f','#06241d'],['ສົ້ມ','#ff7a2f','#2a1406'],['ແດງ','#ff3b5c','#22060f'],['ທອງ','#e0a100','#1f1603'],['ເທົາຖ່ານ','#6b7685','#0d1017'],['ຊົມພູ','#e8489a','#200812'],['ຟ້າຄາມ','#06b6d4','#04171c'],['ຂຽວໝາກໄມ້','#65a30d','#0f1a05']];
const rgb=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16));
const lum=c=>{const v=c.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
const cr=(a,b)=>{a=lum(a);b=lum(b);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
const mqDark=matchMedia('(prefers-color-scheme:dark)');
function applyTheme(){
  const p=PRE[THEME.i]||PRE[0],dark=THEME.mode==='auto'?mqDark.matches:THEME.mode!=='light',r=document.documentElement;
  r.dataset.theme=dark?'dark':'light';
  let ink=rgb(p[1]);const bg=dark?rgb('#141c2b'):rgb('#f1f3f7'),to=dark?255:0;
  for(let i=0;i<20&&cr(ink,bg)<4.6;i++)ink=ink.map(x=>Math.round(x+(to-x)*.1));
  r.style.setProperty('--acc',p[1]);r.style.setProperty('--tint',p[2]);
  r.style.setProperty('--acc-ink',`rgb(${ink})`);
  r.style.setProperty('--on',cr(rgb(p[1]),[255,255,255])>=4.5?'#fff':cr(rgb(p[1]),rgb('#0b0f18'))>cr(rgb(p[1]),[255,255,255])?'#0b0f18':'#fff');
  $('meta[name=theme-color]').content=p[2];barColor();
}
mqDark.addEventListener('change',applyTheme);
// The phone's own status bar follows our top bar, or the dark brand panel on the login page.
function barColor(){if(!$('#app').hidden)$('meta[name=theme-color]').content=getComputedStyle($('#rail')).backgroundColor}
/* Phones: the top and bottom bars leave while scrolling down and return on scrolling up. */
let barY=0;
const bars=on=>document.documentElement.classList.toggle('bars-off',!on);
addEventListener('scroll',()=>{
  // clamped, so the iPhone's bounce at either end does not count as a change of direction
  const max=document.documentElement.scrollHeight-innerHeight,y=Math.max(0,Math.min(scrollY,max));
  if(y<60){bars(true);barY=y}else if(Math.abs(y-barY)>8){bars(y<barY);barY=y}
},{passive:true});
$('#rail').addEventListener('focusin',()=>bars(true));
function brand(){$$('img.logo').forEach(i=>{if(i.getAttribute('src')!==LOGO)i.src=LOGO});$$('.shop').forEach(e=>e.textContent=SHOP.name);$('#lgtag').textContent=SHOP.tag||'';document.title=SHOP.name+' POS'}

/* ================= auth ================= */
let signup=false;
function lgMode(v){signup=v;$('#lnwrap').hidden=!v;$('#ln').required=v;$('#lp').autocomplete=v?'new-password':'current-password';
  $('#lgtitle').textContent=v?'ສ້າງບັນຊີໃໝ່':'ເຂົ້າສູ່ລະບົບ';$('#lgbtn').textContent=v?'ສ້າງບັນຊີ':'ເຂົ້າສູ່ລະບົບ';$('#lgnew').textContent=v?'ມີບັນຊີແລ້ວ? ເຂົ້າສູ່ລະບົບ':'ສ້າງບັນຊີໃໝ່ (ພະນັກງານ)';$('#lerr').textContent=''}
function authMsg(e){const m=(e&&e.message)||'';
  if(/invalid login/i.test(m))return'ອີເມວ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກຕ້ອງ';if(/already/i.test(m))return'ອີເມວນີ້ມີບັນຊີແລ້ວ ໃຫ້ເຂົ້າສູ່ລະບົບແທນ';
  if(/not confirmed/i.test(m))return'ກະລຸນາກົດລິ້ງຢືນຢັນໃນອີເມວກ່ອນ';if(/at least|weak|password should/i.test(m))return'ລະຫັດຜ່ານຕ້ອງມີຢ່າງໜ້ອຍ 6 ຕົວ';
  if(/valid.*email|invalid.*email/i.test(m))return'ຮູບແບບອີເມວບໍ່ຖືກຕ້ອງ';if(/rate limit|too many/i.test(m))return'ພະຍາຍາມຫຼາຍເກີນໄປ ກະລຸນາລອງໃໝ່ພາຍຫຼັງ';
  if(/fetch|network/i.test(m))return'ເຊື່ອມຕໍ່ບໍ່ໄດ້. ກວດອິນເຕີເນັດແລ້ວລອງໃໝ່';return'ເກີດຂໍ້ຜິດພາດ: '+m}
const linfo=m=>{$('#linfo').textContent=m||'';$('#linfo').hidden=!m};
$('#lgnew').onclick=()=>{linfo('');lgMode(!signup)};
$('#lgform').onsubmit=async e=>{e.preventDefault();const b=$('#lgbtn');if(b.disabled)return;b.disabled=true;$('#lerr').textContent='';linfo('');
  const email=$('#lu').value.trim().toLowerCase(),password=$('#lp').value;
  try{
    if(signup){const d=ok(await SB.auth.signUp({email,password,options:{data:{name:$('#ln').value.trim()}}}));if(!d.session){lgMode(false);linfo('ສ້າງບັນຊີແລ້ວ. ກວດອີເມວເພື່ອຢືນຢັນ ແລ້ວລໍຖ້າຜູ້ດູແລອະນຸມັດ.')}}
    else ok(await SB.auth.signInWithPassword({email,password}));
  }catch(x){$('#lerr').textContent=authMsg(x)}finally{b.disabled=false}};
function showLogin(){$('#boot').hidden=true;$('#app').hidden=true;$('#login').hidden=false;applyTheme()}
let entering=false;
async function enter(user){
  if(entering||SESS)return;entering=true;
  try{
    const get=async()=>ok(await SB.from('profiles').select('id,email,name,role').eq('id',user.id).maybeSingle());
    let d=await get();
    if(!d){const nm=(user.user_metadata&&user.user_metadata.name)||(user.email||'').split('@')[0];
      ok(await SB.from('profiles').upsert({id:user.id,email:user.email||null,name:nm,role:'pending'}));d=await get()}
    if(!d||(d.role!=='admin'&&d.role!=='staff')){await SB.auth.signOut();lgMode(false);showLogin();linfo('ບັນຊີນີ້ລໍຖ້າການອະນຸມັດ. ໃຫ້ຜູ້ດູແລກົດ “ອະນຸມັດ” ໃນ ຕັ້ງຄ່າ › ຜູ້ໃຊ້ງານ.');return}
    SESS={id:user.id,name:d.name||user.email,role:d.role,email:user.email};
    $('#boot').hidden=true;$('#login').hidden=true;$('#app').hidden=false;barColor();$('#lp').value='';
    $$('#nav button').forEach(b=>{b.hidden=!admin()&&!['sell','stock','cus'].includes(b.dataset.t)});
    go('sell');connect();
    const cfg=loadConfig();try{await loadAll()}catch(e){syncErr=true;fail(e,'ໂຫຼດຂໍ້ມູນບໍ່ຄົບ. ລະບົບຈະລອງໃໝ່ເອງ');render()}await cfg;
    drawWho();if(admin())loadUsers();
  }catch(e){showLogin();$('#lerr').textContent=authMsg(e)}finally{entering=false}
}
const signOut=async()=>{if(Object.keys(cart).length&&!await yes('ອອກຈາກລະບົບ?','ບິນທີ່ຍັງບໍ່ໄດ້ຊຳລະຈະຖືກລ້າງ.','ອອກຈາກລະບົບ'))return;
  // Offline, Supabase keeps the saved session, so remove it here or the next person would get back in.
  try{await SB.auth.signOut()}catch(e){}
  try{Object.keys(localStorage).filter(k=>k.startsWith('sb-')).forEach(k=>localStorage.removeItem(k))}catch(e){}
  location.reload()};
function drawWho(){if(!SESS)return;const off=!navigator.onLine||syncErr;
  $('#who').innerHTML=`<span class="ava">${esc((SESS.name||'?').replace(/^[ເແໂໃໄ]/,'').trim()[0]||'?')}<i class="dot ${off?'off':'on'}"></i></span><span class="wn">${esc(SESS.name)}</span>`;
  $('#who').setAttribute('aria-label','ບັນຊີ '+SESS.name+(off?', ບໍ່ໄດ້ເຊື່ອມຕໍ່':''))}
$('#who').onclick=()=>{const off=!navigator.onLine||syncErr;
  const d=sheet({title:SESS.name,body:`<div class="stack"><p class="mute">${esc(SESS.email||'')}</p><p><span class="pill">${admin()?'ຜູ້ດູແລ':'ພະນັກງານ'}</span> <span class="pill ${off?'bad':'ok'}">${off?'ບໍ່ໄດ້ເຊື່ອມຕໍ່':'ຂໍ້ມູນເປັນປັດຈຸບັນ'}</span></p><button type="button" class="btn" id="rf2">ໂຫຼດຂໍ້ມູນຄືນ</button><button type="button" class="btn danger" id="out">ອອກຈາກລະບົບ</button></div>`});
  $('#out',d).onclick=()=>{d.close();signOut()};
  $('#rf2',d).onclick=async()=>{d.close();try{await loadAll();syncErr=false;toast('ໂຫຼດຂໍ້ມູນຄືນແລ້ວ')}catch(e){syncErr=true;fail(e,'ໂຫຼດຂໍ້ມູນບໍ່ໄດ້')}drawWho()}};

/* ================= navigation ================= */
const VIEWS={sell:drawSell,stock:drawStock,hist:drawHist,cus:drawCus,rep:drawRep,set:drawSet};
function go(t){VIEW=t;for(const v in VIEWS)$('#'+v).hidden=v!==t;$$('#nav button').forEach(b=>b.dataset.t===t?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));$('#ticket').classList.remove('open');scrollTo(0,0);bars(true);barY=0;if(t==='set'){fillShop();loadUsers()}render()}
$('#nav').onclick=e=>{const b=e.target.closest('[data-t]');if(b)go(b.dataset.t)};
const render=()=>{if(SESS)VIEWS[VIEW]()};
const chips=(el,list,cur)=>{el.innerHTML=list.map(([v,l])=>`<button type="button" class="chip" data-v="${v}" aria-pressed="${v===cur}">${esc(l)}</button>`).join('')};
const empty=(icon,msg,extra='')=>`<div class="empty">${ic(icon)}<p>${msg}</p>${extra}</div>`;
const matches=(q,...f)=>{const h=f.join(' ').toLowerCase();return q.toLowerCase().split(/\s+/).every(w=>h.includes(w))};
const pmatch=(p,q)=>matches(q,p.name,p.spec||'',p.grade||'',p.code||'',p.sn||'');
const pic=(p,c)=>`<span class="${c}">${p.img?`<img class="${c==='thumb'?'thumb':''}" src="${esc(p.img)}" alt="" loading="lazy">`:ic(catOf(p))}</span>`;

/* ================= sell ================= */
let CAT='';
function drawSell(){
  const q=$('#q').value.trim(),used=CATS.filter(c=>P.some(p=>catOf(p)===c[0]));
  if(CAT&&!used.some(c=>c[0]===CAT))CAT='';
  $('#cats').hidden=used.length<2;chips($('#cats'),[['','ທັງໝົດ'],...used],CAT);
  const mine=S.filter(s=>!s.void&&isToday(s.date)&&(admin()||isMine(s)));
  $('#today').innerHTML=`<span class="small mute">${admin()?'ມື້ນີ້':'ຂ້ອຍຂາຍມື້ນີ້'} · ${mine.length} ບິນ</span><br>${num(sum(mine,s=>s.total))}`;
  const list=P.filter(p=>(!CAT||catOf(p)===CAT)&&(!q||pmatch(p,q))).sort((a,b)=>(b.stock>0)-(a.stock>0)||a.name.localeCompare(b.name));
  $('#grid').innerHTML=list.map(p=>`<button type="button" class="item ${cart[p.id]?'in':''}" data-id="${esc(p.id)}" ${p.stock<1?'disabled':''}>
    ${pic(p,'pic')}${grade(p.grade)}${cart[p.id]?`<span class="q num">${cart[p.id]}</span>`:''}
    <span class="b"><b class="n">${esc(p.name)}</b><span class="sp">${esc(p.spec)}</span><span class="price num">${fmt(p.price)}</span>
    <span class="m"><span>${p.stock<1?'ໝົດ':p.stock<=low()?`<b class="bad">ເຫຼືອ ${p.stock}</b>`:'ເຫຼືອ '+p.stock}</span><span>${p.warranty?`ປະກັນ ${p.warranty} ເດືອນ`:'ບໍ່ມີປະກັນ'}</span></span></span></button>`).join('');
  $('#grid').hidden=!list.length;let e=$('#gempty');if(!e){e=document.createElement('div');e.id='gempty';$('#grid').after(e)}
  e.innerHTML=list.length?'':!loaded?empty('box','ກຳລັງໂຫຼດສິນຄ້າ...'):P.length?empty('search','ບໍ່ພົບສິນຄ້າ. ລອງຄົ້ນຫາດ້ວຍຄຳອື່ນ.'):empty('box','ຍັງບໍ່ມີສິນຄ້າໃນສາງ.','<button type="button" class="btn pri" id="first">ເພີ່ມສິນຄ້າທຳອິດ</button>');
  $('#cl').innerHTML=customers().filter(c=>c.name).map(c=>`<option value="${esc(c.name)}">${esc(c.phone)}</option>`).join('');
  drawTicket();
}
const isMine=s=>s.byId?s.byId===SESS.id:s.by===SESS.name;
const payWay=()=>$('[name=pay]:checked').value;
const cartLines=()=>Object.entries(cart).map(([id,q])=>[prod(id),q]).filter(x=>x[0]);
const subTotal=()=>sum(cartLines(),([p,q])=>p.price*q);
const discount=()=>Math.min(money($('#disc')),subTotal());
const total=()=>subTotal()-discount();
function drawTicket(){
  const L=cartLines(),n=sum(L,x=>x[1]),t=total(),w=payWay(),r=money($('#rcv'));
  $('#cart').innerHTML=L.map(([p,q])=>`<div class="line"><b>${esc(p.name)}</b><button type="button" class="ib" data-rm="${esc(p.id)}" aria-label="ເອົາອອກ ${esc(p.name)}">${ic('x')}</button>
    <span class="step"><button type="button" data-m="${esc(p.id)}" aria-label="ຫຼຸດ">−</button><span class="num">${q}</span><button type="button" data-p="${esc(p.id)}" aria-label="ເພີ່ມ">+</button></span>${num(p.price*q)}</div>`).join('')||empty('bill','ແຕະສິນຄ້າ ຫຼື ສະແກນບາໂຄດ<br>ເພື່ອເລີ່ມບິນ');
  $('#tkform').hidden=!n;$('#clr').hidden=!n;
  $('#rcvw').hidden=w==='ໂອນ';$('#rcvl').textContent=w==='ຕິດໜີ້'?'ຈ່າຍກ່ອນ (₭)':'ເງິນທີ່ຮັບ (₭)';
  const up=s=>Math.ceil(t/s)*s;
  $('#quick').innerHTML=w==='ເງິນສົດ'&&t>0?[...new Set([t,up(50000),up(100000),up(500000),up(1000000)])].slice(0,4).map((v,i)=>`<button type="button" class="num" data-cash="${v}">${i?n0(v):'ພໍດີ'}</button>`).join(''):'';
  let h='';if(discount())h+=`<div class="sum"><span>ລວມກ່ອນຫຼຸດ</span>${num(subTotal())}</div><div class="sum"><span>ສ່ວນຫຼຸດ</span><span class="num">−${fmt(discount())}</span></div>`;
  if(n&&w==='ຕິດໜີ້')h+=`<div class="sum"><span>ຍັງຄ້າງ</span>${num(Math.max(0,t-r),'bad')}</div>`;
  else if(n&&w==='ເງິນສົດ'&&r)h+=`<div class="sum"><span>${r<t?'ຍັງຂາດ':'ເງິນທອນ'}</span>${num(Math.abs(r-t),r<t?'bad':'ok')}</div>`;
  $('#sums').innerHTML=h+`<div class="sum big"><span>ລວມ${n?` ${n} ເຄື່ອງ`:''}</span>${num(t)}</div>`;
  $('#pay-btn').disabled=!n||paying;$('#pay-btn').textContent=paying?'ກຳລັງບັນທຶກ...':w==='ໂອນ'?'ສະແດງ QR ໃຫ້ລູກຄ້າ':w==='ຕິດໜີ້'?'ບັນທຶກບິນຕິດໜີ້':'ຊຳລະເງິນ';
  $('#bar').hidden=!n;$('#bar').innerHTML=`${ic('cart')}<span>${n} ເຄື່ອງ</span>${num(t)}`;
}
const cartChanged=()=>{pending=null;drawSell()};
function addCart(p){
  if(paying)return;const q=cart[p.id]||0;
  if(q>=p.stock)return toast(p.stock?`ໃນສາງມີພຽງ ${p.stock} ເຄື່ອງ`:'ສິນຄ້ານີ້ໝົດແລ້ວ');
  cart[p.id]=q+1;cartChanged();return true;
}
const byCode=v=>{v=String(v).trim().toLowerCase();return v?P.find(p=>(p.code||'').toLowerCase()===v||(p.sn||'').toLowerCase()===v):null};
$('#q').oninput=drawSell;
$('#q').onkeydown=e=>{if(e.key!=='Enter')return;const v=$('#q').value.trim();if(!v)return;
  const hit=P.filter(p=>p.stock>0&&pmatch(p,v)),p=byCode(v)||(hit.length===1?hit[0]:null);if(p){$('#q').value='';addCart(p);drawSell()}else if(!hit.length)toast('ບໍ່ພົບສິນຄ້າ: '+v)};
// A USB scanner types like a keyboard: send those keys to the search box.
document.addEventListener('keydown',e=>{if(SESS&&VIEW==='sell'&&e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key!==' '&&!$('dialog[open]')&&!e.target.closest('input,select'))$('#q').focus()});
$('#cats').onclick=e=>{const b=e.target.closest('[data-v]');if(b){CAT=b.dataset.v;drawSell()}};
$('#sell').addEventListener('click',e=>{if(e.target.closest('#first'))return editProduct();const b=e.target.closest('.item');if(b){const p=prod(b.dataset.id);if(p)addCart(p)}});
$('#cart').onclick=e=>{const b=e.target.closest('button');if(!b||paying)return;const d=b.dataset;
  if(d.rm)delete cart[d.rm];if(d.p){const p=prod(d.p);return void addCart(p)}if(d.m&&--cart[d.m]<1)delete cart[d.m];cartChanged()};
$('#clr').onclick=async()=>{if(!paying&&await yes('ລ້າງບິນນີ້?','ສິນຄ້າໃນກະຕ່າຈະຖືກເອົາອອກທັງໝົດ.','ລ້າງບິນ',true))resetTicket()};
$('#tkform').addEventListener('input',e=>{pending=null;if(e.target.id==='cp')autoPhone='';drawTicket()});
// Fill in a known customer's phone only once the name is complete, and take it back if the name changes.
let autoPhone='';
$('#cn').onchange=()=>{const p=$('#cp');if(autoPhone&&p.value===autoPhone)p.value='';autoPhone='';const c=customers().find(x=>x.name===$('#cn').value.trim());if(c&&c.phone&&!p.value)p.value=autoPhone=c.phone;pending=null};
$('#quick').onclick=e=>{const b=e.target.closest('[data-cash]');if(b&&!paying){pending=null;setMoney($('#rcv'),+b.dataset.cash);drawTicket()}};
$('#bar').onclick=()=>$('#ticket').classList.add('open');$('#tkclose').onclick=()=>{$('#ticket').classList.remove('open');bars(true)};
function resetTicket(){cart={};pending=null;autoPhone='';['cn','cp','disc','rcv'].forEach(i=>$('#'+i).value='');$('[name=pay]').checked=true;$('#ticket').classList.remove('open');bars(true);drawSell()}
const showQr=amount=>new Promise(r=>{
  const d=sheet({title:'ໂອນເງິນ',body:`<div style="text-align:center"><div class="num" style="font-size:36px;line-height:1.3">${fmt(amount)}</div>${PAYQR?`<img class="qr" src="${esc(PAYQR)}" alt="QR ທະນາຄານ">`:'<p class="info" style="margin:12px 0">ຍັງບໍ່ໄດ້ຕັ້ງ QR ທະນາຄານ. ຜູ້ດູແລອັບໂຫຼດໄດ້ທີ່ ຕັ້ງຄ່າ.</p>'}<p class="small mute">ກວດໃນແອບທະນາຄານວ່າເງິນເຂົ້າແລ້ວ ກ່ອນກົດຢືນຢັນ</p></div><div class="d-foot"><button type="button" class="btn" data-close>ກັບຄືນ</button><button type="button" class="btn pri" id="ok">ເງິນເຂົ້າແລ້ວ</button></div>`,onClose:v=>r(v==='ok')});
  $('#ok',d).onclick=()=>d.close('ok')});

/* Checkout: save the bill first, then move stock. The cart is only cleared once the bill is stored,
   and a retry reuses the same bill number so it can never be stored twice. */
let paying=false,pending=null;
$('#pay-btn').onclick=async()=>{
  if(paying||!cartLines().length)return;
  const w=payWay(),r=w==='ໂອນ'?0:money($('#rcv'));
  if(w==='ຕິດໜີ້'&&!$('#cn').value.trim()&&!$('#cp').value.trim()){toast('ຕິດໜີ້ຕ້ອງໃສ່ຊື່ ຫຼື ເບີໂທລູກຄ້າ',true);return $('#cn').focus()}
  paying=true;drawTicket();
  try{
    if(!pending){
      const L=cartLines(),ids=L.map(x=>String(x[0].id));
      ok(await SB.from('docs').select('id,data').eq('coll','stock').in('id',ids)).forEach(d=>C.stock.set(d.id,d.data));derive();
      const short=L.map(([p,q])=>[prod(p.id),q]).find(([p,q])=>!p||p.stock<q);
      if(short){toast(short[0]?`${short[0].name} ເຫຼືອພຽງ ${short[0].stock} ເຄື່ອງ. ກະລຸນາປັບຈຳນວນ`:'ສິນຄ້າຖືກລຶບອອກຈາກສາງແລ້ວ',true);return}
      const n=new Date(),t=total();
      pending={no:'INV'+String(n.getFullYear()).slice(2)+z(n.getMonth()+1)+z(n.getDate())+'-'+z(n.getHours())+z(n.getMinutes())+z(n.getSeconds())+'-'+Math.random().toString(36).slice(2,4).toUpperCase(),
        date:n.toISOString(),cust:$('#cn').value.trim(),phone:$('#cp').value.trim(),
        lines:L.map(([p,q])=>({id:p.id,name:p.name,price:p.price,q,warranty:p.warranty||0,cost:p.cost||0,sn:p.sn||''})),
        disc:discount(),total:t,pay:w,by:SESS.name,byId:SESS.id,rcv:r,paid:w==='ຕິດໜີ້'?Math.min(r,t):t};
      // Stock is confirmed and the bill is fixed before the customer is asked to pay.
      // A retry after a failed save skips this, so nobody is asked to pay twice.
      const go=w==='ໂອນ'?await showQr(t):!(w==='ເງິນສົດ'&&r&&r<t)||await yes('ເງິນທີ່ຮັບໜ້ອຍກວ່າຍອດລວມ',`ຍັງຂາດ ${fmt(t-r)}. ບັນທຶກບິນຕໍ່ໄປບໍ່?`,'ບັນທຶກຕໍ່');
      if(!go){pending=null;return}
    }
    const s=pending,res=await SB.from('docs').insert(row('sales',s.no,s));
    if(res.error&&res.error.code!=='23505')throw res.error; // 23505: the first try did reach the server
    setLocal('sales',s.no,s);resetTicket();
    const moved=await Promise.allSettled(s.lines.map(l=>moveStock(l.id,-l.q)));
    receipt(s);
    if(moved.some(m=>m.status==='rejected'))toast('ບັນທຶກບິນແລ້ວ ແຕ່ຕັດສາງບໍ່ສຳເລັດ. ກະລຸນາກວດຈຳນວນໃນສາງ',true);else toast('ບັນທຶກບິນແລ້ວ');
  }catch(e){fail(e,'ບັນທຶກບິນບໍ່ສຳເລັດ ແລະ ກະຕ່າຍັງຢູ່. ກົດອີກຄັ້ງເພື່ອລອງໃໝ່')}
  finally{paying=false;drawTicket()}
};
$('#today').onclick=()=>{const L=S.filter(s=>isToday(s.date)&&(admin()||isMine(s)));
  const d=sheet({title:admin()?'ບິນມື້ນີ້':'ບິນຂອງຂ້ອຍມື້ນີ້',body:L.length?billRows(L):empty('bill','ຍັງບໍ່ມີບິນມື້ນີ້')});d.addEventListener('click',openBill)};
const billRows=L=>L.map(s=>`<div class="kv"><div><button type="button" class="link" data-bill="${esc(s.no)}">${esc(s.lines.map(l=>l.name+(l.q>1?' × '+l.q:'')).join(', '))}</button><br><span class="small mute">${esc(s.no)} · ${dFull(s.date)}</span> ${s.void?'<span class="pill bad">ຍົກເລີກ</span>':''}</div>${num(s.total)}</div>`).join('');
const openBill=e=>{const b=e.target.closest('[data-bill]');if(b)receipt(sale(b.dataset.bill))};

/* ================= camera scanner ================= */
$('#scan').onclick=async()=>{
  let cam=null,done=false;
  const d=sheet({title:'ສະແກນບາໂຄດ',body:'<div id="reader"></div><p class="small mute" style="margin-top:10px">ວາງບາໂຄດ ຫຼື QR ໄວ້ໃນກອບ</p>',onClose:()=>{done=true;stop()}});
  const stop=async()=>{const c=cam;cam=null;if(c)try{await c.stop()}catch(e){}};
  try{if(!window.Html5Qrcode)await script('assets/vendor/html5-qrcode.min.js')}catch(e){d.close();return toast('ໂຫຼດຕົວສະແກນບໍ່ໄດ້. ກວດອິນເຕີເນັດ',true)}
  if(done)return;
  try{const c=new Html5Qrcode('reader');
    await c.start({facingMode:'environment'},{fps:10,qrbox:(w,h)=>({width:Math.round(w*.85),height:Math.round(Math.min(h*.6,w*.5))})},code=>{
      if(done)return;done=true;d.close();const p=byCode(code);if(p){if(addCart(p))toast('ເພີ່ມ '+p.name)}else{$('#q').value=code;drawSell();toast('ບໍ່ພົບສິນຄ້າ: '+code)}},()=>{});
    cam=c;if(done)stop();
  }catch(e){if(!done){d.close();toast('ເປີດກ້ອງບໍ່ໄດ້. ກະລຸນາອະນຸຍາດການໃຊ້ກ້ອງ',true)}}
};

/* ================= stock ================= */
let SF='';
function drawStock(){
  const q=$('#sq').value.trim(),lo=P.filter(p=>p.stock>0&&p.stock<=low()).length,out=P.filter(p=>p.stock<1).length;
  chips($('#sfil'),[['',`ທັງໝົດ ${P.length}`],['low',`ໃກ້ໝົດ ${lo}`],['out',`ໝົດ ${out}`],...CATS.filter(c=>P.some(p=>catOf(p)===c[0]))],SF);
  const L=P.filter(p=>(!q||pmatch(p,q))&&(!SF||(SF==='low'?p.stock>0&&p.stock<=low():SF==='out'?p.stock<1:catOf(p)===SF))).sort((a,b)=>a.name.localeCompare(b.name)),A=admin();
  $('#stl').innerHTML=L.length?`<div class="list"><table class="t stk"><thead><tr><th>ສິນຄ້າ</th><th>Serial / ບາໂຄດ</th><th class="r">ລາຄາ</th>${A?'<th class="r">ຕົ້ນທຶນ</th>':''}<th class="r">ເຫຼືອ</th><th><span class="sr">ຈັດການ</span></th></tr></thead><tbody>${L.map(p=>`<tr>
    <td class="w"><div class="row">${pic(p,'thumb')}<div class="grow"><div class="name">${esc(p.name)}</div><div class="small mute">${esc(p.spec)}</div></div>${grade(p.grade)}</div></td>
    <td class="hidem small mute">${esc(p.sn||'-')}${p.code?'<br>'+esc(p.code):''}</td><td class="r price">${num(p.price)}</td>${A?`<td class="r hidem mute">${num(p.cost)}</td>`:''}
    <td class="r"><span class="pill ${p.stock<1?'bad':p.stock<=low()?'warn':''}">${p.stock<1?'ໝົດ':p.stock+' ເຄື່ອງ'}</span></td>
    <td><div class="acts"><button type="button" class="btn" data-in="${esc(p.id)}">${ic('plus')}ຮັບເຂົ້າ</button>${A?`<button type="button" class="ib" data-ed="${esc(p.id)}" aria-label="ແກ້ໄຂ ${esc(p.name)}" title="ແກ້ໄຂ">${ic('edit')}</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>`
    :!loaded?empty('box','ກຳລັງໂຫຼດສິນຄ້າ...'):P.length?empty('search','ບໍ່ມີສິນຄ້າທີ່ກົງກັບການຄົ້ນຫາ'):empty('box','ຍັງບໍ່ມີສິນຄ້າໃນສາງ. ກົດ “ເພີ່ມສິນຄ້າ” ເພື່ອເລີ່ມ.');
}
$('#sq').oninput=drawStock;$('#sfil').onclick=e=>{const b=e.target.closest('[data-v]');if(b){SF=b.dataset.v;drawStock()}};
$('#add').onclick=()=>editProduct();
$('#stl').onclick=e=>{const b=e.target.closest('button');if(!b)return;const p=prod(b.dataset.in||b.dataset.ed);if(!p)return;if(b.dataset.ed)return editProduct(p);
  const move=stockMover(p.id);
  formSheet({title:'ຮັບສິນຄ້າເຂົ້າສາງ',ok:'ຮັບເຂົ້າ',body:`<p><b>${esc(p.name)}</b><br><span class="mute">ໃນສາງຕອນນີ້ ${p.stock} ເຄື່ອງ</span></p><label class="f"><span>ຈຳນວນທີ່ຮັບເຂົ້າ</span><input name="n" type="number" min="1" step="1" inputmode="numeric" required autofocus></label>`,
    save:async f=>{await move(parseInt(f.elements.n.value));toast('ເພີ່ມເຂົ້າສາງແລ້ວ')}})};
function editProduct(p){
  const v=p||{},g=String(v.grade||'ເກຣດ A');let img=v.img||'',busy=null;const id=p?p.id:newId(),move=stockMover(id);
  const opt=(o,c)=>o.map(([a,b])=>`<option value="${esc(a)}" ${a===c?'selected':''}>${esc(b)}</option>`).join('');
  const d=formSheet({title:p?'ແກ້ໄຂສິນຄ້າ':'ເພີ່ມສິນຄ້າ',cls:'wide',body:`
    <div class="row"><span class="thumb" id="pv" style="width:84px;height:84px"></span><div class="row wrap"><label class="btn">ເລືອກ / ຖ່າຍຮູບ<input type="file" id="im" accept="image/*,.heic"></label><button type="button" class="link small bad" id="imx" style="min-height:44px">ເອົາຮູບອອກ</button></div></div>
    <div class="fields">
      <label class="f full"><span>ຊື່ລຸ້ນ</span><input name="name" value="${esc(v.name)}" placeholder="Dell Latitude 7490" required></label>
      <label class="f full"><span>ສະເປັກ</span><input name="spec" value="${esc(v.spec)}" placeholder="i5 / 8GB / SSD 256GB"></label>
      <label class="f"><span>ປະເພດ</span><select name="cat">${opt([...(p?[]:[['','ເລືອກອັດຕະໂນມັດ']]),...CATS],p?catOf(p):'')}</select></label>
      <label class="f"><span>ເກຣດ</span><select name="grade">${opt([...new Set(['ເກຣດ A','ເກຣດ B','ເກຣດ C',g])].map(x=>[x,x]),g)}</select></label>
      <label class="f"><span>ລາຄາຂາຍ (₭)</span><input name="price" data-money value="${v.price?n0(v.price):''}" required></label>
      <label class="f"><span>ຕົ້ນທຶນ (₭)</span><input name="cost" data-money value="${v.cost?n0(v.cost):''}"></label>
      <label class="f"><span>ຈຳນວນໃນສາງ</span><input name="stock" type="number" min="0" step="1" inputmode="numeric" value="${p?p.stock:1}" required></label>
      <label class="f"><span>ຮັບປະກັນ (ເດືອນ)</span><input name="warranty" type="number" min="0" step="1" inputmode="numeric" value="${v.warranty??3}"></label>
      <label class="f"><span>Serial (ຖ້າມີ)</span><input name="sn" value="${esc(v.sn)}" autocomplete="off"></label>
      <label class="f"><span>ບາໂຄດ / ລະຫັດ</span><input name="code" value="${esc(v.code)}" autocomplete="off"></label>
    </div>${p?`<button type="button" class="btn danger" id="pdel">${ic('trash')}ລຶບສິນຄ້ານີ້</button>`:''}`,
    save:async f=>{
      if(busy)await busy;const e=f.elements,t=k=>e[k].value.trim(),price=money(e.price),st=parseInt(e.stock.value)||0;
      if(!price){toast('ກະລຸນາໃສ່ລາຄາຂາຍ',true);return false}
      const code=t('code'),dup=code&&P.find(x=>x.code===code&&x.id!==id);if(dup){toast('ບາໂຄດນີ້ໃຊ້ກັບ '+dup.name+' ແລ້ວ',true);return false}
      const old=p?C.products.get(String(p.id)):{},o={...old,id,name:t('name'),spec:t('spec'),grade:t('grade'),price,cost:money(e.cost),warranty:parseInt(e.warranty.value)||0,sn:t('sn'),code,img};
      if(t('cat'))o.cat=t('cat');if(!p)o.stock=st;
      await put('products',id,o);
      // Only touch the count when it was edited, and as a difference, so a sale made meanwhile is kept.
      if(!p)await put('stock',id,{n:st});else if(st!==p.stock)await move(st-p.stock);
      toast('ບັນທຶກສິນຄ້າແລ້ວ')}});
  const pv=()=>{$('#pv',d).innerHTML=img?`<img src="${esc(img)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:8px">`:ic(p?catOf(p):'laptop');$('#imx',d).hidden=!img};pv();
  $('#im',d).onchange=e=>{const f=e.target.files[0];if(f)busy=shrink(f).then(r=>{if(r){img=r;pv()}else toast('ອ່ານຮູບບໍ່ໄດ້',true)})};
  $('#imx',d).onclick=()=>{img='';$('#im',d).value='';pv()};
  if(p)$('#pdel',d).onclick=async()=>{if(!await yes('ລຶບສິນຄ້ານີ້?',p.name+' ຈະຖືກເອົາອອກຈາກສາງ. ບິນເກົ່າຍັງຢູ່ຄືເດີມ.','ລຶບ',true))return;try{await del('products',p.id);await del('stock',p.id);d.close();toast('ລຶບແລ້ວ')}catch(x){fail(x,'ລຶບບໍ່ສຳເລັດ')}};
}
/* images are resized in the browser and stored as JPEG */
async function shrink(f,max=480,q=.76){
  if(/heic|heif/i.test(f.type)||/\.hei[cf]$/i.test(f.name)){try{if(!window.heic2any)await script('assets/vendor/heic2any.min.js');const o=await heic2any({blob:f,toType:'image/jpeg',quality:.85});f=Array.isArray(o)?o[0]:o}catch(e){return''}}
  const u=URL.createObjectURL(f);
  try{const i=new Image();i.src=u;await i.decode();const k=Math.min(1,max/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.round(i.width*k);c.height=Math.round(i.height*k);
    const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);return c.toDataURL('image/jpeg',q)}catch(e){return''}finally{URL.revokeObjectURL(u)}
}

/* ================= bills ================= */
let HF='',HN=60;
const smatch=(s,q)=>matches(q,s.no,s.cust||'',s.phone||'',s.by||'',s.lines.map(l=>l.name+' '+(l.sn||'')).join(' '));
const histList=()=>{const q=$('#hq').value.trim();return S.filter(s=>(!q||smatch(s,q))&&(!HF||(HF==='day'?isToday(s.date):HF==='void'?s.void:!s.void&&s.pay===HF)))};
const payPill=s=>s.void?'<span class="pill bad">ຍົກເລີກ</span>':`<span class="pill ${s.pay==='ຕິດໜີ້'?'warn':''}">${esc(s.pay)}</span>`;
function drawHist(){
  const n=new Date(),mo=S.filter(s=>{const d=new Date(s.date);return!s.void&&d.getMonth()===n.getMonth()&&d.getFullYear()===n.getFullYear()});
  $('#hsum').textContent=`ເດືອນນີ້ ${mo.length} ບິນ · ${fmt(sum(mo,s=>s.total))}`;
  chips($('#hfil'),[['','ທັງໝົດ'],['day','ມື້ນີ້'],['ເງິນສົດ','ເງິນສົດ'],['ໂອນ','ໂອນ'],['ຕິດໜີ້','ຕິດໜີ້'],['void','ຍົກເລີກ']],HF);
  const L=histList();
  $('#hl').innerHTML=L.length?`<div class="list"><table class="t"><thead><tr><th>ບິນ</th><th>ລູກຄ້າ</th><th>ພະນັກງານ</th><th>ຊຳລະ</th><th class="r">ລວມ</th></tr></thead><tbody>${L.slice(0,HN).map(s=>`<tr data-open="${esc(s.no)}" class="${s.void?'void':''}">
    <td><button type="button" class="link">${esc(s.lines.map(l=>l.name+(l.q>1?' × '+l.q:'')).join(', '))}</button><br><span class="small mute">${esc(s.no)} · ${dFull(s.date)}</span></td><td class="hidem">${esc(s.cust||'-')}<br><span class="small mute">${esc(s.phone)}</span></td><td class="hidem">${esc(s.by||'-')}</td><td class="hidem">${payPill(s)}</td><td class="r">${num(s.total)}</td></tr>`).join('')}</tbody></table></div>${L.length>HN?`<button type="button" class="btn block" id="more" style="margin-top:12px">ສະແດງຕື່ມ (ຍັງ ${L.length-HN} ບິນ)</button>`:''}`
    :empty('bill',S.length?'ບໍ່ມີບິນທີ່ກົງກັບການຄົ້ນຫາ':'ຍັງບໍ່ມີການຂາຍ. ບິນທຳອິດຈະສະແດງຢູ່ນີ້.');
}
$('#hq').oninput=()=>{HN=60;drawHist()};$('#hfil').onclick=e=>{const b=e.target.closest('[data-v]');if(b){HF=b.dataset.v;HN=60;drawHist()}};
$('#hl').onclick=e=>{if(e.target.closest('#more')){HN+=100;return drawHist()}const r=e.target.closest('[data-open]');if(r)receipt(sale(r.dataset.open))};
const until=(s,l)=>{const a=new Date(s.date),d=new Date(a);d.setMonth(a.getMonth()+(+l.warranty||0));if(d.getDate()!==a.getDate())d.setDate(0);return d}; // 31 Jan + 1 month = 28 Feb
const wText=(s,l)=>(+l.warranty?'ປະກັນເຖິງ '+dDate(until(s,l)):'ບໍ່ມີປະກັນ')+(l.sn?' · SN: '+l.sn:'');
function receipt(s){
  if(!s)return;const kv=(a,b,c='')=>`<div class="kv2 ${c}"><span>${a}</span>${num(b)}</div>`;
  const d=sheet({cls:'paper',body:`<div class="receipt"><div class="c"><img class="logo" src="${esc(LOGO)}" alt=""><h2>${esc(SHOP.name)}</h2><div class="small mute">${[SHOP.tag,SHOP.addr,SHOP.tel&&'ໂທ '+SHOP.tel].filter(Boolean).map(esc).join('<br>')}</div>${s.void?'<span class="stamp">ຍົກເລີກ</span>':''}</div><hr>
    <div class="small"><b>ໃບເສັດ ${esc(s.no)}</b><br>${dFull(s.date)}<br>ລູກຄ້າ: ${esc(s.cust||'-')}${s.phone?' · '+esc(s.phone):''}${s.by?'<br>ພະນັກງານ: '+esc(s.by):''}</div><hr>
    ${s.lines.map(l=>`<div style="margin-bottom:8px"><div class="kv2"><b>${esc(l.name)} × ${l.q}</b>${num(l.price*l.q)}</div><div class="small mute">${esc(wText(s,l))} ${+l.warranty&&!s.void?`<span class="noprint pill" style="background:${until(s,l)>new Date()?'#e2f5ec;color:#0b7a53':'#fdeaea;color:#b3262b'}">${until(s,l)>new Date()?'ຍັງຢູ່ໃນປະກັນ':'ໝົດປະກັນ'}</span>`:''}</div></div>`).join('')}<hr>
    ${s.disc?kv('ສ່ວນຫຼຸດ',s.disc):''}${kv('ລວມ ('+esc(s.pay)+')',s.total,'tot')}
    ${s.pay==='ຕິດໜີ້'?kv('ຊຳລະແລ້ວ',s.paid)+kv('<b>ຍັງຄ້າງ</b>',s.total-(s.paid||0)):s.rcv?kv('ຮັບເງິນ',s.rcv)+kv(s.rcv<s.total?'ຍັງຂາດ':'ເງິນທອນ',Math.abs(s.rcv-s.total)):''}<hr><div class="c">${esc(SHOP.foot||'ຂອບໃຈທີ່ອຸດໜູນ')}</div></div>
    <div class="r-acts noprint"><button type="button" class="btn pri" id="pr">${ic('print')}ພິມ</button><button type="button" class="btn" id="pdf">${ic('down')}PDF</button>${admin()&&!s.void&&VIEW==='hist'?'<button type="button" class="btn danger" id="vd">ຍົກເລີກບິນ</button>':''}<button type="button" class="btn ${admin()&&!s.void&&VIEW==='hist'?'':'full'}" data-close>ປິດ</button></div>`});
  $('#pr',d).onclick=()=>print();$('#pdf',d).onclick=()=>savePdf(s);
  const v=$('#vd',d);if(v)v.onclick=async()=>{
    if(!await yes('ຍົກເລີກບິນນີ້?','ສິນຄ້າຈະຖືກຄືນເຂົ້າສາງ. ບໍ່ສາມາດຍ້ອນກັບໄດ້.','ຍົກເລີກບິນ',true))return;v.disabled=true;
    try{const cur=ok(await SB.from('docs').select('data').eq('coll','sales').eq('id',s.no).maybeSingle());
      if(cur&&cur.data.void){setLocal('sales',s.no,cur.data);d.close();return toast('ບິນນີ້ຖືກຍົກເລີກແລ້ວ')}
      await put('sales',s.no,{...s,void:true,voidBy:SESS.name,voidAt:new Date().toISOString()});d.close();
      const r=await Promise.allSettled(s.lines.filter(l=>prod(l.id)).map(l=>moveStock(l.id,l.q)));
      r.some(x=>x.status==='rejected')?toast('ຍົກເລີກແລ້ວ ແຕ່ຄືນສາງບໍ່ສຳເລັດ. ກະລຸນາກວດຈຳນວນໃນສາງ',true):toast('ຍົກເລີກບິນແລ້ວ')}catch(e){v.disabled=false;fail(e,'ຍົກເລີກບິນບໍ່ສຳເລັດ')}};
}

/* ================= files ================= */
function saveFile(name,data,type){const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type}));a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000)}
// A leading = + - @ in text would run as a formula in Excel.
const cell=v=>{v=v??'';if(typeof v==='string'&&/^[=+\-@\t]/.test(v))v="'"+v;return'"'+String(v).replace(/"/g,'""')+'"'};
const saveCsv=(n,rows)=>saveFile(n,'\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
$('#ex').onclick=()=>saveCsv('sales-'+dayKey(new Date())+'.csv',[['ເລກບິນ','ວັນທີ','ລູກຄ້າ','ເບີໂທ','ສິນຄ້າ','ສ່ວນຫຼຸດ','ລວມ','ຊຳລະ','ພະນັກງານ','ສະຖານະ'],...histList().map(s=>[s.no,dFull(s.date),s.cust,s.phone,s.lines.map(l=>l.name+' x'+l.q).join('; '),s.disc||0,s.total,s.pay,s.by,s.void?'ຍົກເລີກ':''])]);
async function savePdf(s){
  try{
    const FF='"Lao Sans","Noto Sans Lao",sans-serif';await Promise.all(['ກ₭a','ກ₭a'].map((t,i)=>document.fonts.load((i?'700 ':'')+'19px "Lao Sans"',t)));
    const rows=[],add=(a,b='',o=0)=>rows.push([a,b,o]);
    add(SHOP.name,'',3);[SHOP.tag,SHOP.addr,SHOP.tel&&'ໂທ '+SHOP.tel].filter(Boolean).forEach(t=>add(t,'',2));add('---');add('ໃບເສັດ '+s.no+(s.void?' (ຍົກເລີກ)':''));add(dFull(s.date));add('ລູກຄ້າ: '+(s.cust||'-')+(s.phone?' · '+s.phone:''));if(s.by)add('ພະນັກງານ: '+s.by);add('---');
    s.lines.forEach(l=>{add(l.name+' × '+l.q,fmt(l.price*l.q));add('   '+wText(s,l))});add('---');
    if(s.disc)add('ສ່ວນຫຼຸດ',fmt(s.disc));add('ລວມ ('+s.pay+')',fmt(s.total),1);
    if(s.pay==='ຕິດໜີ້'){add('ຊຳລະແລ້ວ',fmt(s.paid));add('ຍັງຄ້າງ',fmt(s.total-(s.paid||0)),1)}else if(s.rcv){add('ຮັບເງິນ',fmt(s.rcv));add(s.rcv<s.total?'ຍັງຂາດ':'ເງິນທອນ',fmt(Math.abs(s.rcv-s.total)))}
    add('---');add(SHOP.foot||'ຂອບໃຈທີ່ອຸດໜູນ','',2);
    const W=520,LH=34,K=2,c=document.createElement('canvas'),x=c.getContext('2d'),font=b=>(b&1?'700 ':'400 ')+'19px '+FF,out=[];
    for(const[a,b,o]of rows){ // wrap text that would run into the price
      x.font=font(o);const max=W-40-(b?x.measureText(b).width+20:0);let cur='',first=true;const push=t=>{out.push([t,first?b:'',o]);first=false};
      for(const ch of (a.match(/[^ ]* |[^ ]+/g)||[''])){if(cur&&x.measureText(cur+ch).width>max){push(cur);cur=ch}else cur+=ch}push(cur)}
    let LG=new Image();try{LG.src=LOGO;await LG.decode()}catch(e){LG=null}
    const H0=LG?110:0,H=out.length*LH+40+H0;c.width=W*K;c.height=H*K;x.scale(K,K);x.fillStyle='#fff';x.fillRect(0,0,W,H);x.fillStyle='#000';if(LG)x.drawImage(LG,W/2-45,12,90,90);
    out.forEach((r,i)=>{const y=30+H0+i*LH;if(r[0]==='---')return x.fillRect(20,y-8,W-40,1);x.font=font(r[2]);x.textAlign=r[2]&2?'center':'left';x.fillText(r[0],r[2]&2?W/2:20,y);if(r[1]){x.textAlign='right';x.fillText(r[1],W-20,y)}});
    const im=new Uint8Array(await(await new Promise(r=>c.toBlob(r,'image/jpeg',.92))).arrayBuffer()),pw=W/2,ph=H/2,enc=new TextEncoder(),parts=[],off=[];let len=0;
    const raw=u=>{parts.push(u);len+=u.length},str=t=>raw(enc.encode(t)),obj=(n,b)=>{off[n]=len;str(n+' 0 obj\n'+b+'\nendobj\n')};
    str('%PDF-1.4\n');obj(1,'<</Type/Catalog/Pages 2 0 R>>');obj(2,'<</Type/Pages/Kids[3 0 R]/Count 1>>');obj(3,`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pw} ${ph}]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>`);
    off[4]=len;str(`4 0 obj\n<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${im.length}>>\nstream\n`);raw(im);str('\nendstream\nendobj\n');
    const cs=`q ${pw} 0 0 ${ph} 0 0 cm /I Do Q`;obj(5,`<</Length ${cs.length}>>\nstream\n${cs}\nendstream`);
    const xr=len;str('xref\n0 6\n0000000000 65535 f \n'+[1,2,3,4,5].map(n=>String(off[n]).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`);
    saveFile(s.no+'.pdf',new Blob(parts,{type:'application/pdf'}));toast('ບັນທຶກ PDF ແລ້ວ');
  }catch(e){fail(e,'ບັນທຶກ PDF ບໍ່ສຳເລັດ')}
}

/* ================= customers ================= */
const ckey=s=>(s.phone||s.cust||'').trim().toLowerCase();
function customers(){
  const m={};S.forEach(s=>{const k=ckey(s);if(!k||s.void)return;const c=m[k]||(m[k]={k,name:'',phone:'',n:0,tot:0,debt:0,last:s.date}); // S is newest first
    c.name=c.name||s.cust||'';c.phone=c.phone||s.phone||'';c.n++;c.tot+=s.total;if(s.pay==='ຕິດໜີ້')c.debt+=s.total-(s.paid||0)});
  PY.forEach(p=>{if(m[p.k])m[p.k].debt-=p.amount});return Object.values(m);
}
const owed=()=>sum(customers(),c=>Math.max(0,c.debt));
function drawCus(){
  const q=$('#cq').value.trim(),all=customers(),L=all.filter(c=>!q||matches(q,c.name,c.phone)).sort((a,b)=>Math.max(0,b.debt)-Math.max(0,a.debt)||(a.last<b.last?1:-1));
  $('#csum').textContent=`${all.length} ຄົນ · ໜີ້ຄ້າງຮັບ ${fmt(owed())}`;
  $('#cul').innerHTML=L.length?`<div class="list"><table class="t"><thead><tr><th>ລູກຄ້າ</th><th class="r">ບິນ</th><th class="r">ຊື້ທັງໝົດ</th><th class="r">ໜີ້ຄ້າງ</th></tr></thead><tbody>${L.slice(0,300).map(c=>`<tr data-open="${esc(c.k)}"><td><button type="button" class="link">${esc(c.name||c.phone)}</button><br><span class="small mute">${esc(c.name?c.phone:'')}</span></td><td class="r hidem">${c.n}</td><td class="r hidem">${num(c.tot)}</td><td class="r">${c.debt>0?num(c.debt,'bad'):'<span class="mute">-</span>'}</td></tr>`).join('')}</tbody></table></div>`
    :empty('users',all.length?'ບໍ່ພົບລູກຄ້າ':'ຍັງບໍ່ມີລູກຄ້າ. ເມື່ອໃສ່ຊື່ ຫຼື ເບີໂທຕອນຂາຍ ລະບົບຈະເກັບໃຫ້ອັດຕະໂນມັດ.');
}
$('#cq').oninput=drawCus;
$('#cul').onclick=e=>{const r=e.target.closest('[data-open]');if(r)customer(r.dataset.open)};
function customer(k){
  const c=customers().find(x=>x.k===k);if(!c)return;const pays=PY.filter(p=>p.k===k).sort((a,b)=>a.date<b.date?1:-1);
  const d=sheet({title:c.name||c.phone,cls:'wide',body:`<div class="stack"><p class="mute">${c.phone?`<a href="tel:${esc(c.phone.replace(/[^\d+]/g,''))}" style="color:var(--acc-ink)">${esc(c.phone)}</a> · `:''}${c.n} ບິນ · ${fmt(c.tot)}</p>
    ${c.debt>0?`<div class="card row between wrap"><div><span class="small mute">ໜີ້ຄ້າງ</span><br>${num(c.debt,'bad').replace('class="num','style="font-size:28px" class="num')}</div><button type="button" class="btn pri" id="payd">${ic('cash')}ຮັບຊຳລະ</button></div>`:''}
    ${pays.length?`<div><h3>ການຊຳລະໜີ້</h3>${pays.map(p=>`<div class="kv"><span>${dFull(p.date)} <span class="small mute">${esc(p.by)}</span></span>${num(p.amount,'ok')}</div>`).join('')}</div>`:''}
    <div><h3>ບິນ</h3>${billRows(S.filter(s=>ckey(s)===k))}</div></div>`});
  d.addEventListener('click',openBill);
  const b=$('#payd',d);if(b)b.onclick=()=>{d.close();const id=newId();
    const f=formSheet({title:'ຮັບຊຳລະໜີ້',ok:'ບັນທຶກການຊຳລະ',body:`<p><b>${esc(c.name||c.phone)}</b> ຄ້າງ ${num(c.debt,'bad')}</p><label class="f"><span>ຈຳນວນເງິນທີ່ຮັບ (₭)</span><input name="a" data-money required autofocus></label><button type="button" class="btn" id="full">ຈ່າຍໝົດ ${fmt(c.debt)}</button>`,
      save:async f=>{const a=Math.min(money(f.elements.a),c.debt);if(!a){toast('ກະລຸນາໃສ່ຈຳນວນເງິນ',true);return false}await put('pays',id,{id,k,amount:a,date:new Date().toISOString(),by:SESS.name});toast('ບັນທຶກການຊຳລະແລ້ວ')}});
    $('#full',f).onclick=()=>setMoney($('[name=a]',f),c.debt)};
}

/* ================= report ================= */
function range(){
  const v=$('#rpd').value,n=new Date(),D=(y,m,d)=>new Date(y,m,d),y=n.getFullYear(),m=n.getMonth(),d=n.getDate();let a,b=D(y,m,d+1);
  if(v==='m')a=D(y,m,1);else if(v==='y')a=D(y,0,1);
  else if(v==='c'){const p=(e,f)=>e.value?new Date(e.value+'T00:00'):f;a=p($('#rf'),D(y,m,d));const t=p($('#rt'),D(y,m,d));b=D(t.getFullYear(),t.getMonth(),t.getDate()+1);if(b<=a){const s=a;a=t;b=D(s.getFullYear(),s.getMonth(),s.getDate()+1)}}
  else a=D(y,m,d-Math.max(0,v-1));
  return[a,b];
}
const within=(d,a,b)=>{const x=new Date(d);return x>=a&&x<b};
const PAYS=['ເງິນສົດ','ໂອນ','ຕິດໜີ້'];
const short=v=>v>=1e6?+(v/1e6).toFixed(1)+'M':v>=1e3?Math.round(v/1e3)+'K':String(Math.round(v));
function drawRep(){
  const[a,b]=range(),ss=S.filter(s=>!s.void&&within(s.date,a,b)),ps=S.filter(s=>!s.void&&within(s.date,new Date(a-(b-a)),a)),ex=EX.filter(e=>within(e.date,a,b)).sort((x,y)=>x.date<y.date?1:-1);
  $('#rcus').hidden=$('#rpd').value!=='c';
  const tot=sum(ss,s=>s.total),prev=sum(ps,s=>s.total),pf=sum(ss,profit),ec=sum(ex,e=>e.amount),ch=prev?Math.round((tot-prev)/prev*100):null;
  const kpi=(l,v,s='')=>`<div class="kpi"><small>${l}</small>${num(v,v<0?'bad':'')}<small>${s}</small></div>`;
  const by=f=>{const o={};ss.forEach(s=>{const k=f(s);(o[k]=o[k]||{t:0,n:0}).t+=s.total;o[k].n++});return o};
  const pay=by(s=>s.pay),sel=Object.entries(by(s=>s.by||'-')).sort((x,y)=>y[1].t-x[1].t);
  const pm={};ss.forEach(s=>s.lines.forEach(l=>{const o=pm[l.name]||(pm[l.name]={q:0,r:0,p:0});o.q+=l.q;o.r+=l.price*l.q;o.p+=(l.price-(l.cost||0))*l.q}));
  const top=Object.entries(pm).sort((x,y)=>y[1].r-x[1].r).slice(0,8),lo=P.filter(p=>p.stock<=low()).sort((x,y)=>x.stock-y.stock),none='<p class="mute">ບໍ່ມີຂໍ້ມູນໃນໄລຍະນີ້</p>';
  $('#rv').innerHTML=`<div class="kpis">${kpi('ຍອດຂາຍ',tot,ch===null?'ບໍ່ມີຍອດໄລຍະກ່ອນໃຫ້ທຽບ':`<b class="${ch>=0?'ok':'bad'}">${ch>=0?'▲':'▼'} ${Math.abs(ch)}%</b> ທຽບໄລຍະກ່ອນ (${fmt(prev)})`)}${kpi('ກຳໄລຂັ້ນຕົ້ນ',pf,tot?Math.round(pf/tot*100)+'% ຂອງຍອດຂາຍ':'')}${kpi('ລາຍຈ່າຍ',ec,ex.length+' ລາຍການ')}${kpi('ກຳໄລສຸດທິ',pf-ec,'ຫຼັງຫັກລາຍຈ່າຍ')}</div>
  <div class="cols"><div class="card full"><h2>ຍອດຂາຍ<span id="cunit"></span></h2><div class="chart" id="chart"></div></div>
  <div class="stack"><div class="card"><h2>ວິທີຊຳລະ</h2>${tot?`<div class="split">${PAYS.map((k,i)=>pay[k]&&pay[k].t?`<i style="flex:${pay[k].t};background:var(--s${i+1})" title="${k}: ${fmt(pay[k].t)}"></i>`:'').join('')}</div><div class="leg">${PAYS.map((k,i)=>{const o=pay[k]||{t:0,n:0};return`<i style="background:var(--s${i+1})"></i><span>${k} <span class="mute small">${o.n} ບິນ</span></span>${num(o.t)}<span class="mute r">${Math.round(o.t/tot*100)}%</span>`}).join('')}</div>`:none}
    <h2 style="margin-top:20px">ພະນັກງານ</h2>${sel.map(([k,o])=>`<div class="kv"><span>${esc(k)} <span class="mute small">${o.n} ບິນ</span></span>${num(o.t)}</div>`).join('')||none}</div>
  <div class="card"><div class="row between"><h2>ລາຍຈ່າຍ</h2><button type="button" class="btn" id="eadd">${ic('plus')}ເພີ່ມ</button></div>${ex.map(e=>`<div class="kv" style="align-items:center"><span class="grow">${esc(e.note)}<br><span class="small mute">${dDate(e.date)}</span></span>${num(e.amount)}<button type="button" class="ib" data-xd="${esc(e.id)}" aria-label="ລຶບ ${esc(e.note)}">${ic('trash')}</button></div>`).join('')||'<p class="mute">ບໍ່ມີລາຍຈ່າຍໃນໄລຍະນີ້</p>'}</div></div>
  <div class="stack"><div class="card"><h2>ສິນຄ້າຂາຍດີ</h2>${top.map(([n,o])=>`<div class="hb"><div class="row between"><span class="name">${esc(n)}</span>${num(o.r)}</div><div class="track"><i style="width:${Math.max(1,o.r/(top[0][1].r||1)*100)}%"></i></div><div class="small mute">${o.q} ເຄື່ອງ · ກຳໄລ ${fmt(o.p)}</div></div>`).join('')||none}</div>
  <div class="card"><h2>ສາງ ແລະ ໜີ້</h2>${[['ມູນຄ່າສາງ (ຕົ້ນທຶນ)',sum(P,p=>(p.cost||0)*p.stock)],['ມູນຄ່າສາງ (ລາຄາຂາຍ)',sum(P,p=>p.price*p.stock)],['ໜີ້ຄ້າງຮັບ',owed()],['ສ່ວນຫຼຸດໃນໄລຍະນີ້',sum(ss,s=>s.disc)],['ສະເລ່ຍຕໍ່ບິນ',ss.length?tot/ss.length:0]].map(([l,v])=>`<div class="kv"><span>${l}</span>${num(v)}</div>`).join('')}
    ${lo.length?`<p class="small" style="margin-top:12px"><b class="bad">ໃກ້ໝົດ / ໝົດ:</b> ${lo.slice(0,15).map(p=>`${esc(p.name)} (${p.stock})`).join(', ')}</p>`:''}</div></div></div>`;
  drawChart(a,b,ss);
}
function drawChart(a,b,ss){
  const days=Math.round((b-a)/864e5),hourly=days===1,monthly=days>62,B=[];
  const kf=hourly?d=>new Date(d).getHours():monthly?d=>dayKey(d).slice(0,7):dayKey;
  if(hourly){const hs=ss.map(s=>kf(s.date)),f=Math.min(8,...hs),l=Math.max(18,...hs);for(let h=f;h<=l;h++)B.push([h,z(h)+':00'])}
  else for(let d=new Date(a);d<b&&B.length<400;d=monthly?new Date(d.getFullYear(),d.getMonth()+1,1):new Date(d.getFullYear(),d.getMonth(),d.getDate()+1))B.push([kf(d),monthly?z(d.getMonth()+1)+'/'+String(d.getFullYear()).slice(2):z(d.getDate())+'/'+z(d.getMonth()+1)]);
  $('#cunit').textContent=hourly?'ຕາມຊົ່ວໂມງ':monthly?'ລາຍເດືອນ':'ລາຍວັນ';
  const v={},c={},g={};ss.forEach(s=>{const k=kf(s.date);v[k]=(v[k]||0)+s.total;g[k]=(g[k]||0)+profit(s);c[k]=(c[k]||0)+1});
  const el=$('#chart'),W=Math.max(280,el.clientWidth),H=W<500?190:230,L=44,T=10,ih=H-T-26,iw=W-L;
  const raw=Math.max(1,...B.map(x=>v[x[0]]||0))/4,mag=10**Math.floor(Math.log10(raw)),step=[1,2,2.5,5,10].find(k=>k*mag>=raw)*mag,mx=step*4;
  const bw=iw/B.length,w=Math.min(28,Math.max(2,bw-2)),ev=Math.ceil(B.length/(W<500?6:12));
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="ຍອດຂາຍ ${fmt(sum(ss,s=>s.total))}">${[0,1,2,3,4].map(i=>{const y=T+ih-ih*i/4;return`<line x1="${L}" x2="${W}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${L-8}" y="${y+4}" text-anchor="end">${i?short(step*i):0}</text>`}).join('')}
    ${B.map(([k,l],i)=>{const x=L+bw*i,val=v[k]||0,h=val/mx*ih,r=Math.min(4,w/2,h),bx=x+(bw-w)/2,y=T+ih-h;return`<g data-i="${i}">${val?`<path class="bar" d="M${bx} ${T+ih}V${y+r}q0 ${-r} ${r} ${-r}h${w-2*r}q${r} 0 ${r} ${r}V${T+ih}z"/>`:''}<rect class="hit" x="${x}" y="${T}" width="${bw}" height="${ih}"/>${i%ev?'':`<text x="${x+bw/2}" y="${H-6}" text-anchor="middle">${l}</text>`}</g>`}).join('')}</svg><div id="tip" hidden></div>`;
  const tip=$('#tip'),show=e=>{const gx=e.target.closest('[data-i]');if(!gx){tip.hidden=true;return}const i=+gx.dataset.i,[k,l]=B[i],val=v[k]||0;tip.innerHTML=`<b>${l}</b> · ${c[k]||0} ບິນ<br>ຍອດ ${fmt(val)}<br>ກຳໄລ ${fmt(g[k]||0)}`;tip.hidden=false;const half=tip.offsetWidth/2;tip.style.left=Math.min(W-half,Math.max(half,L+bw*(i+.5)))+'px';tip.style.top=Math.max(tip.offsetHeight-20,T+ih-val/mx*ih-6)+'px'};
  el.onpointermove=el.onpointerdown=show;el.onpointerleave=()=>{tip.hidden=true};
}
let rz;addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(VIEW==='rep')render()},150)});
$('#rpd').onchange=$('#rf').onchange=$('#rt').onchange=drawRep;
$('#rv').onclick=async e=>{
  const id=newId();if(e.target.closest('#eadd'))return formSheet({title:'ເພີ່ມລາຍຈ່າຍ',body:`<div class="fields"><label class="f full"><span>ລາຍການ</span><input name="note" placeholder="ຄ່າເຊົ່າ, ໄຟຟ້າ..." required autofocus></label><label class="f"><span>ຈຳນວນເງິນ (₭)</span><input name="a" data-money required></label><label class="f"><span>ວັນທີ</span><input name="d" type="date" value="${dayKey(new Date())}" max="${dayKey(new Date())}" required></label></div>`,
    save:async f=>{const x=f.elements,a=money(x.a);if(!a){toast('ກະລຸນາໃສ່ຈຳນວນເງິນ',true);return false}const d=x.d.value===dayKey(new Date())?new Date():new Date(x.d.value+'T12:00');await put('expenses',id,{id,date:d.toISOString(),note:x.note.value.trim(),amount:a,by:SESS.name});toast('ເພີ່ມລາຍຈ່າຍແລ້ວ')}});
  const b=e.target.closest('[data-xd]');if(b&&await yes('ລຶບລາຍຈ່າຍນີ້?','','ລຶບ',true))try{await del('expenses',b.dataset.xd);toast('ລຶບແລ້ວ')}catch(x){fail(x,'ລຶບບໍ່ສຳເລັດ')}};
$('#rcsv').onclick=()=>{const[a,b]=range();saveCsv(`report-${dayKey(a)}_${dayKey(b-1)}.csv`,[['No','Date','Customer','Seller','Pay','Discount','Total','Profit'],...S.filter(s=>!s.void&&within(s.date,a,b)).map(s=>[s.no,dFull(s.date),s.cust,s.by,s.pay,s.disc||0,s.total,profit(s)])])};

/* ================= settings ================= */
function fillShop(){const e=$('#shopform').elements;['name','tel','tag','addr','foot'].forEach(k=>e[k].value=SHOP[k]||'');e.low.value=low()}
function drawSet(){
  $('#lgp').src=LOGO;$('#pqp').hidden=!PAYQR;if(PAYQR)$('#pqp').src=PAYQR;
  const m=$(`[name=tm][value=${CSS.escape(THEME.mode)}]`);if(m)m.checked=true;
  $('#th').innerHTML=PRE.map((p,i)=>`<button type="button" data-th="${i}" aria-pressed="${i===THEME.i}"><i style="background:linear-gradient(135deg,${p[1]} 50%,${p[2]} 50%)"></i>${p[0]}</button>`).join('');drawUsers();
}
const saveCfg=async(id,d,m='ບັນທຶກແລ້ວ')=>{try{await put('config',id,d);toast(m);return true}catch(e){fail(e);return false}};
$('#shopform').onsubmit=async e=>{e.preventDefault();if(!cfgOk){await loadConfig();return toast(cfgOk?'ໂຫຼດຂໍ້ມູນຮ້ານແລ້ວ. ກະລຸນາກວດ ແລະ ບັນທຶກອີກຄັ້ງ':'ໂຫຼດຂໍ້ມູນຮ້ານບໍ່ໄດ້. ກວດອິນເຕີເນັດແລ້ວລອງໃໝ່',true)}const x=e.target.elements,l=parseInt(x.low.value),o={...SHOP};['name','tel','tag','addr','foot'].forEach(k=>o[k]=x[k].value.trim());o.low=l>=0?l:2;await saveCfg('shop',o)};
const setTheme=async o=>{const old={...THEME};THEME={...THEME,...o};applyTheme();drawSet();if(!await saveCfg('theme',THEME,'ປ່ຽນຮູບແບບແລ້ວ')){THEME=old;applyTheme();drawSet()}};
$('#tm').onchange=e=>setTheme({mode:e.target.value});$('#th').onclick=e=>{const b=e.target.closest('[data-th]');if(b)setTheme({i:+b.dataset.th})};
const pickImg=(sel,id,max,q)=>{$(sel).onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const d=await shrink(f,max,q);d?saveCfg(id,{d}):toast('ອ່ານຮູບບໍ່ໄດ້',true)}};
pickImg('#lgf','logo',480,.85);pickImg('#pqf','payqr',900,.92);
$('#lgr').onclick=()=>saveCfg('logo',{d:''});
$('#dlicon').onclick=async()=>{try{const i=new Image();i.src=LOGO;await i.decode();const c=document.createElement('canvas');c.width=c.height=180;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,180,180);const k=Math.max(180/i.width,180/i.height);x.drawImage(i,(180-i.width*k)/2,(180-i.height*k)/2,i.width*k,i.height*k);c.toBlob(b=>saveFile('apple-touch-icon.png',b),'image/png')}catch(e){fail(e,'ດາວໂຫຼດບໍ່ໄດ້')}};
const ROLE={admin:'ຜູ້ດູແລ',staff:'ພະນັກງານ',pending:'ລໍຖ້າອະນຸມັດ'};
function drawUsers(){
  if(!admin()||VIEW!=='set')return;const o={pending:0,admin:1,staff:2};
  $('#ulist').innerHTML=[...USERS].sort((a,b)=>(o[a.role]??0)-(o[b.role]??0)).map(u=>{const me=u.id===SESS.id,pn=u.role!=='admin'&&u.role!=='staff';return`<div class="user"><div class="grow" style="min-width:160px"><span class="name">${esc(u.name||'-')}</span> ${me?'<span class="pill">ທ່ານ</span>':pn?'<span class="pill warn">ລໍຖ້າອະນຸມັດ</span>':''}<div class="small mute" style="overflow-wrap:anywhere">${esc(u.email)}</div></div>
    ${pn?`<button type="button" class="btn pri" data-ap="${esc(u.id)}">ອະນຸມັດ</button>`:me?`<span class="mute">${ROLE[u.role]}</span>`:`<select data-role="${esc(u.id)}" aria-label="ສິດຂອງ ${esc(u.name)}">${['staff','admin'].map(r=>`<option value="${r}" ${r===u.role?'selected':''}>${ROLE[r]}</option>`).join('')}</select>`}
    <button type="button" class="ib" data-pw="${esc(u.id)}" aria-label="ປ່ຽນລະຫັດຜ່ານ ${esc(u.name)}" title="ປ່ຽນລະຫັດຜ່ານ">${ic('key')}</button>${me?'':`<button type="button" class="ib" data-ud="${esc(u.id)}" aria-label="ລຶບ ${esc(u.name)}" title="ລຶບ">${ic('trash')}</button>`}</div>`}).join('')||'<p class="mute">ຍັງບໍ່ມີຜູ້ໃຊ້</p>';
}
function badge(){const n=USERS.filter(u=>u.role!=='admin'&&u.role!=='staff').length;$('#nav [data-t=set] span').textContent='ຕັ້ງຄ່າ'+(n?` (${n})`:'')}
async function adminCall(body){
  const s=ok(await SB.auth.getSession()).session,r=await fetch(SB_URL+'/functions/v1/admin-set-password',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(s&&s.access_token),apikey:SB_KEY},body:JSON.stringify(body)}),j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||'HTTP '+r.status);
}
const setRole=async(id,role)=>{try{ok(await SB.from('profiles').update({role}).eq('id',id));toast('ບັນທຶກສິດແລ້ວ')}catch(e){fail(e)}await loadUsers()};
$('#uadd').onclick=()=>formSheet({title:'ເພີ່ມຜູ້ໃຊ້',ok:'ສ້າງບັນຊີ',body:`<label class="f"><span>ຊື່ທີ່ສະແດງ</span><input name="name" required autofocus></label><label class="f"><span>ອີເມວ</span><input name="email" type="email" autocomplete="off" required></label><label class="f"><span>ລະຫັດຜ່ານ (ຢ່າງໜ້ອຍ 6 ຕົວ)</span><input name="password" type="password" minlength="6" autocomplete="new-password" required></label><label class="f"><span>ສິດ</span><select name="role"><option value="staff">ພະນັກງານ</option><option value="admin">ຜູ້ດູແລ</option></select></label>`,
  save:async f=>{const x=f.elements;await adminCall({action:'create',email:x.email.value.trim().toLowerCase(),password:x.password.value,name:x.name.value.trim(),role:x.role.value});toast('ສ້າງບັນຊີແລ້ວ');loadUsers()}});
$('#ulist').onchange=async e=>{const id=e.target.dataset.role;if(!id)return;const v=e.target.value,u=USERS.find(x=>x.id===id);if(v==='admin'&&!await yes('ໃຫ້ສິດຜູ້ດູແລ?',`${u.name||u.email} ຈະເຫັນກຳໄລ, ຍົກເລີກບິນ ແລະ ຈັດການຜູ້ໃຊ້ໄດ້.`,'ໃຫ້ສິດ'))return drawUsers();setRole(id,v)};
$('#ulist').onclick=async e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset,u=USERS.find(x=>x.id===(d.ap||d.pw||d.ud));if(!u)return;
  if(d.ap)setRole(u.id,'staff');
  if(d.pw)formSheet({title:'ປ່ຽນລະຫັດຜ່ານ',body:`<p>${esc(u.name||u.email)}</p><label class="f"><span>ລະຫັດຜ່ານໃໝ່ (ຢ່າງໜ້ອຍ 6 ຕົວ)</span><input name="p" type="password" minlength="6" autocomplete="new-password" required autofocus></label>`,save:async f=>{await adminCall({uid:u.id,password:f.elements.p.value});toast('ປ່ຽນລະຫັດແລ້ວ')}});
  if(d.ud&&await yes('ລຶບຜູ້ໃຊ້ນີ້?',`${u.name||u.email} ຈະເຂົ້າໃຊ້ລະບົບບໍ່ໄດ້ອີກ.`,'ລຶບ',true)){try{ok(await SB.from('profiles').delete().eq('id',u.id));toast('ລຶບແລ້ວ')}catch(x){fail(x,'ລຶບບໍ່ສຳເລັດ')}loadUsers()}};
$('#bk').onclick=async()=>{try{await loadAll();saveFile('pos-backup-'+dayKey(new Date())+'.json',JSON.stringify({products:P,sales:S,expenses:EX,pays:PY,shop:SHOP},null,1),'application/json');toast('ດາວໂຫຼດໄຟລ໌ສຳຮອງແລ້ວ')}catch(e){fail(e,'ສຳຮອງບໍ່ສຳເລັດ')}};
$('#rs').onclick=()=>$('#rsf').click();
$('#rsf').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f)return;let j;try{j=JSON.parse(await f.text())}catch(x){return toast('ໄຟລ໌ບໍ່ຖືກຕ້ອງ',true)}
  if(!j||!Array.isArray(j.products)||!Array.isArray(j.sales))return toast('ນີ້ບໍ່ແມ່ນໄຟລ໌ສຳຮອງຂອງລະບົບ',true);
  if(!await yes('ກູ້ຂໍ້ມູນຄືນ?',`${j.products.length} ສິນຄ້າ ແລະ ${j.sales.length} ບິນ. ຂໍ້ມູນ ແລະ ຈຳນວນສາງທີ່ມີລະຫັດດຽວກັນຈະຖືກແທນທີ່.`,'ກູ້ຄືນ',true))return;
  const rows=[...j.products.map(p=>row('products',p.id,p)),...j.products.map(p=>row('stock',p.id,{n:p.stock||0})),...j.sales.map(s=>row('sales',s.no,s)),...(j.expenses||[]).map(x=>row('expenses',x.id,x)),...(j.pays||[]).map(x=>row('pays',x.id,x))];
  if(j.shop)rows.push(row('config','shop',{...SHOP,...j.shop}));
  try{for(let i=0;i<rows.length;i+=50){toast(`ກຳລັງກູ້ຄືນ ${i}/${rows.length}`);ok(await SB.from('docs').upsert(rows.slice(i,i+50)))}await loadConfig();await loadAll();fillShop();toast('ກູ້ຄືນສຳເລັດ')}catch(x){fail(x,'ກູ້ຄືນບໍ່ຄົບ. ລອງໃໝ່ໄດ້ໂດຍບໍ່ຊ້ຳກັນ')}
};

/* ================= start ================= */
applyTheme();brand();prepMoney(document);
(async()=>{
  if(!window.supabase){$('#bootmsg').textContent='ໂຫຼດບໍ່ສຳເລັດ. ກວດອິນເຕີເນັດແລ້ວລອງໃໝ່';$('#bootretry').hidden=false;return}
  SB=window.supabase.createClient(SB_URL,SB_KEY);
  // Work is deferred out of this callback: calling Supabase inside it can deadlock.
  SB.auth.onAuthStateChange((ev,s)=>setTimeout(()=>{if(ev==='SIGNED_OUT'){if(SESS)location.reload();else showLogin()}else if(s)enter(s.user);else showLogin()}));
  loadConfig();
})();
