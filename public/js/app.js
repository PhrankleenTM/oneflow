const $=id=>document.getElementById(id);
const $$=s=>Array.from(document.querySelectorAll(s));
const S={user:null,company:null,route:{name:'dashboard',module:null,tab:null},cache:{}};
const fmtMoney=(c,cur=S.company?.currency||'USD')=>new Intl.NumberFormat(undefined,{style:'currency',currency:cur}).format((Number(c)||0)/100);
function moneyToCents(v){ const n=Number(String(v??'').replace(/,/g,'').replace(/[^0-9.-]/g,'')); return Number.isFinite(n)?Math.round(n*100):0; }
function numVal(v){ const n=Number(String(v??'').replace(/,/g,'').trim()); return Number.isFinite(n)?n:0; }
function fmtNumInput(v,decimals){ const raw=typeof v==='number'?v:Number(String(v??'').replace(/,/g,'').trim()); if(!Number.isFinite(raw)) return ''; const neg=raw<0?'-':''; const abs=Math.abs(raw); const dec=Number.isInteger(decimals)?Math.max(0,decimals):(String(abs).includes('.')?String(abs).split('.')[1].length:0); const fixed=dec>0?abs.toFixed(dec).replace(/\.?0+$/,''):String(Math.round(abs)); const parts=fixed.split('.'); parts[0]=parts[0].replace(/\B(?=(\d{3})+(?!\d))/g,','); return neg+parts.join('.'); }
function fmtMoneyInput(v){ const raw=typeof v==='number'?v:Number(String(v??'').replace(/,/g,'').replace(/[^0-9.-]/g,'')); if(!Number.isFinite(raw)) return ''; const neg=raw<0?'-':''; const abs=Math.abs(raw); const parts=abs.toFixed(2).split('.'); parts[0]=parts[0].replace(/\B(?=(\d{3})+(?!\d))/g,','); return neg+(parts[1]==='00'?parts[0]:parts.join('.')); }
function bindNumericInputs(root=document){ root.querySelectorAll('input[type="number"],input[data-numeric],input[data-money]').forEach(inp=>{ if(inp.dataset.numBound) return; inp.dataset.numBound='1';
  if(inp.type==='number'){ inp.type='text'; inp.inputMode='decimal'; }
  const isMoney=inp.hasAttribute('data-money');
  const maxDec=isMoney?2:(inp.step && inp.step!=='any' && String(inp.step).includes('.') ? String(inp.step).split('.')[1].length : 6);
  const allowNeg=String(inp.min||'').startsWith('-') || inp.name==='quantity' && inp.closest('#adj-f');
  const formatLive=()=>{ let cur=String(inp.value||''); let s=cur.replace(allowNeg?/[^0-9.,-]/g:/[^0-9.,]/g,''); if(allowNeg){ s=s.replace(/(?!^)-/g,''); }
    const dot=s.indexOf('.'); if(dot!==-1) s=s.slice(0,dot+1)+s.slice(dot+1).replace(/\./g,'');
    s=s.replace(/,/g,''); const neg=s.startsWith('-')?'-':''; s=s.replace(/-/g,'');
    const [iRaw,dRaw='']=s.split('.'); const iFmt=(iRaw||'').replace(/^0+(?=\d)/,'').replace(/\B(?=(\d{3})+(?!\d))/g,','); const d=dRaw.slice(0,maxDec); let next=neg+(iFmt||(s.startsWith('.')||d?'0':'')); if(dot!==-1||s.includes('.')) next+='.'+d; else if(d) next+='.'+d; if(cur!==next) inp.value=next;
  };
  const formatFinal=()=>{ const raw=String(inp.value||'').trim(); if(!raw){ inp.value=''; return; } const n=Number(raw.replace(/,/g,'')); if(!Number.isFinite(n)) return; inp.value=isMoney?fmtMoneyInput(n):fmtNumInput(n,maxDec); };
  inp.addEventListener('focus',()=>{ inp.value=String(inp.value||'').replace(/,/g,''); try{ inp.select(); }catch{} });
  inp.addEventListener('input',formatLive);
  inp.addEventListener('blur',formatFinal);
  inp.addEventListener('change',formatFinal);
  formatFinal();
}); }
function bindMoneyInputs(root=document){ bindNumericInputs(root); }
const fmtQty=n=>Number(n||0).toLocaleString(undefined,{maximumFractionDigits:3});
const fmtDate=d=>{ if(!d) return '-'; const dt=new Date(d); return Number.isNaN(dt.getTime())?'-':dt.toLocaleString(undefined,{year:'numeric',month:'short',day:'2-digit',hour:'2-digit','minute':'2-digit'}); };
const CURRENCIES = (()=>{ try{ const codes=Intl.supportedValuesOf('currency'); const dn=new Intl.DisplayNames(['en'],{type:'currency'}); return codes.map(c=>({code:c,name:dn.of(c)||c})).sort((a,b)=>a.code.localeCompare(b.code)); }catch{ return [{code:'USD',name:'US Dollar'},{code:'NGN',name:'Nigerian Naira'},{code:'EUR',name:'Euro'},{code:'GBP','name':'British Pound'}]; } })();
function currencyOptions(sel){ return CURRENCIES.map(c=>'<option value="'+esc(c.code)+'"'+(c.code===sel?' selected':'')+'>'+esc(c.code+' - '+c.name)+'</option>').join(''); }
function loadingBlock(label='Loading...'){ return '<div class="panel section loading-block"><span class="spinner" aria-hidden="true"></span><span>'+esc(label)+'</span></div>'; }
function pageLoading(show,label='Loading...'){ const el=$('page-loading'), t=$('page-loading-text'); if(!el) return; if(t) t.textContent=label; el.classList.toggle('hidden',!show); el.setAttribute('aria-hidden', show?'false':'true'); }
function setBusy(btn,busy,label){ if(!btn) return ()=>{}; if(busy){ if(!btn.dataset.orig) btn.dataset.orig=btn.innerHTML; btn.disabled=true; btn.setAttribute('aria-busy','true'); btn.innerHTML='<span class="loading-inline"><span class="spinner spinner-sm" aria-hidden="true"></span><span>'+esc(label||'Loading...')+'</span></span>'; icons(); }
  else { btn.disabled=false; btn.removeAttribute('aria-busy'); if(btn.dataset.orig){ btn.innerHTML=btn.dataset.orig; delete btn.dataset.orig; icons(); } }
  return ()=>setBusy(btn,false); }
async function withLoading(fn,label){ pageLoading(true,label); try{ return await fn(); } finally { pageLoading(false); } }
async function downloadDoc(path, filename){
  try{
    pageLoading(true,'Generating PDF...');
    const headers={}; const token=API.getToken(); if(token) headers.Authorization='Bearer '+token;
    const res=await fetch(path,{headers});
    if(!res.ok){ let msg='Download failed'; try{ const j=await res.json(); msg=j.error||msg; }catch{} throw new Error(msg); }
    const blob=await res.blob(); const url=URL.createObjectURL(blob);
    const a=document.createElement('a'); a.href=url; a.download=filename||'document.pdf'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}


const esc=(s='')=>String(s).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const icon=(n,c='')=>'<i data-lucide="'+esc(n)+'"'+(c?' class="'+esc(c)+'"':'')+'></i>';
function icons(){ if(window.lucide) window.lucide.createIcons({attrs:{'stroke-width':1.8}}); }
function toast(msg,err){ const t=$('toast'); t.textContent=msg; t.className='toast'+(err?' error':''); t.classList.remove('hidden'); clearTimeout(toast._t); toast._t=setTimeout(()=>t.classList.add('hidden'),2800); }
function pill(s){ const v=String(s||'-'); const k=v.toLowerCase(); const cls=/paid|posted|received|confirmed|active|accepted|delivered|fulfilled|complete/.test(k)?' pill-ok':/draft|pending|partial|sent|processing/.test(k)?' pill-warn':/cancel|void|reject|overdue|inactive|fail|error/.test(k)?' pill-danger':' pill-neutral'; return '<span class="pill'+cls+'"><span>'+esc(v)+'</span></span>'; }
function modal(title,body){ $('modal-card').innerHTML='<div class="modal-head"><h3>'+esc(title)+'</h3><button class="icon-btn" id="modal-x" aria-label="Close dialog">'+icon('x')+'</button></div><div>'+body+'</div>'; $('modal').classList.remove('hidden'); bindNumericInputs($('modal-card')); icons(); $('modal-x').onclick=closeModal; $('modal').onclick=e=>{ if(e.target.id==='modal') closeModal(); }; document.addEventListener('keydown', modal._esc = function(e){ if(e.key==='Escape') closeModal(); }, {once:true}); }
function closeModal(){ $('modal').classList.add('hidden'); $('modal-card').innerHTML=''; document.removeEventListener('keydown', modal._esc||(()=>{})); }
function confirmDialog({title='Confirm',message='Are you sure?',okText='OK',cancelText='Cancel',danger=false}={}){
  return new Promise(resolve=>{
    const root=$('dialog'), card=$('dialog-card');
    const done=v=>{ root.classList.add('hidden'); card.innerHTML=''; root.onclick=null; document.removeEventListener('keydown',onEsc); resolve(v); };
    const onEsc=e=>{ if(e.key==='Escape') done(false); };
    card.innerHTML='<div class="modal-head"><h3>'+esc(title)+'</h3><button class="icon-btn" id="dialog-x" aria-label="Close dialog">'+icon('x')+'</button></div><p class="dialog-body">'+esc(message)+'</p><div class="dialog-actions"><button class="btn" id="dialog-cancel">'+esc(cancelText)+'</button><button class="btn '+(danger?'btn-danger':'btn-primary')+'" id="dialog-ok">'+esc(okText)+'</button></div>';
    root.classList.remove('hidden'); icons();
    $('dialog-x').onclick=$('dialog-cancel').onclick=()=>done(false);
    $('dialog-ok').onclick=()=>done(true);
    root.onclick=e=>{ if(e.target.id==='dialog') done(false); };
    document.addEventListener('keydown',onEsc);
    setTimeout(()=>{ const ok=$('dialog-ok'); if(ok) ok.focus(); },0);
  });
}

const MODULES=[
  {key:'sales',label:'Sales',icon:'trending-up',desc:'Quotes, orders, deliveries, invoices, payments, customers, and pricing.',tabs:[
    {key:'overview',label:'Overview',icon:'layout-dashboard'},{key:'quotes',label:'Quotations',icon:'file-text'},{key:'orders',label:'Sales Orders',icon:'clipboard-list'},
    {key:'deliveries',label:'Deliveries',icon:'truck'},{key:'invoices',label:'Invoices',icon:'receipt'},{key:'payments',label:'Payments',icon:'banknote'},
    {key:'customers',label:'Customers',icon:'contact'},{key:'pricelists',label:'Pricelists',icon:'tags'}
  ]},
  {key:'inventory',label:'Inventory',icon:'boxes',desc:'Products, stock levels, warehouses, receipts, adjustments, and movements.',tabs:[
    {key:'overview',label:'Overview',icon:'layout-dashboard'},{key:'products',label:'Products',icon:'package'},{key:'stock',label:'Stock Levels',icon:'layers'},
    {key:'receipts',label:'Receipts',icon:'package-plus'},{key:'deliveries',label:'Delivery Ops',icon:'package-check'},{key:'adjustments',label:'Adjustments',icon:'sliders-horizontal'},
    {key:'movements',label:'Movements',icon:'history'},{key:'import',label:'Import Stock',icon:'upload'},{key:'warehouses',label:'Warehouses',icon:'warehouse'}
  ]},
  {key:'purchase',label:'Purchase',icon:'shopping-cart',desc:'Suppliers, purchase orders, goods receipts, and reorder planning.',tabs:[
    {key:'overview',label:'Overview',icon:'layout-dashboard'},{key:'orders',label:'Purchase Orders',icon:'shopping-bag'},{key:'reorder',label:'Reorder List',icon:'refresh-cw'},{key:'receipts',label:'Goods Receipts',icon:'package-check'},
    {key:'suppliers',label:'Suppliers',icon:'building'}
  ]},
  {key:'manufacturing',label:'Manufacturing',icon:'factory',desc:'Bills of materials, work orders, and production planning.',tabs:[
    {key:'overview',label:'Overview',icon:'layout-dashboard'},{key:'boms',label:'Bills of Materials',icon:'git-branch'},{key:'workorders',label:'Work Orders',icon:'hammer'},
    {key:'planning',label:'Planning',icon:'calendar-clock'}
  ]},
  {key:'reports',label:'Reports',icon:'chart-column',desc:'Sales, inventory, purchasing, and operational reports.',tabs:[
    {key:'overview',label:'Overview',icon:'layout-dashboard'},{key:'sales',label:'Sales Reports',icon:'trending-up'},{key:'inventory',label:'Inventory Reports',icon:'boxes'},
    {key:'purchase',label:'Purchase Reports',icon:'shopping-cart'}
  ]}
];

function getModule(k){ return MODULES.find(m=>m.key===k); }
function logoForTheme(t){ return t==='dark' ? '/icons/icon-dark-bg.png' : '/icons/icon-light-bg.png'; }
function syncThemeLogos(t){ document.querySelectorAll('[data-logo]').forEach(img=>{ img.src=logoForTheme(t); }); }
function applyTheme(t){ document.getElementById('app').dataset.theme=t; syncThemeLogos(t); }
function preferredTheme(){ const saved=localStorage.getItem('oneflow-theme'); if(saved==='light'||saved==='dark') return saved; return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
function setTheme(t,save=true){ applyTheme(t); if(save) localStorage.setItem('oneflow-theme',t); icons(); }
function initTheme(){
  applyTheme(preferredTheme()); icons();
  const mq=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
  if(mq) mq.addEventListener('change',e=>{ if(!localStorage.getItem('oneflow-theme')) applyTheme(e.matches?'dark':'light'); });
  $('theme-toggle').onclick=()=>{ const cur=document.getElementById('app').dataset.theme; setTheme(cur==='dark'?'light':'dark',true); };
}

async function refreshCompany(){ try{ const r=await API.get('/api/company'); if(r.company) S.company=r.company; }catch{} }
async function boot(){
  initTheme(); bind();
  if(!API.getToken()){ $('login-view').classList.remove('hidden'); icons(); return; }
  pageLoading(true,'Loading workspace...');
  try{
    const me=await API.get('/api/auth/me'); S.user=me.user; S.company=me.company;
    await refreshCompany();
    $('login-view').classList.add('hidden'); $('shell-view').classList.remove('hidden');
    $('user-name').textContent=S.user.fullName; $('user-role').textContent=S.user.role; $('user-avatar').textContent=(S.user.fullName||'U').slice(0,1).toUpperCase();
    const r=parseHash(); if(r.name==='module') routeTo('module',{module:r.module,tab:r.tab}); else if(r.name==='settings') routeTo('settings',r.tab); else routeTo('dashboard');
  }catch{ API.setToken(null); $('login-view').classList.remove('hidden'); icons(); }
  finally{ pageLoading(false); }
}

function bind(){
  $('login-form').onsubmit=async e=>{ e.preventDefault(); $('login-error').classList.add('hidden'); const fd=new FormData(e.target); const btn=e.target.querySelector('button[type="submit"]'); setBusy(btn,true,'Signing in...');
    try{ const r=await API.post('/api/auth/login',{email:fd.get('email'),password:fd.get('password')}); API.setToken(r.token); await boot(); }
    catch(err){ $('login-error').textContent=err.message; $('login-error').classList.remove('hidden'); }
    finally{ setBusy(btn,false); }
  };
  $('home-btn').onclick=()=>$('dashboard-view').classList.contains('hidden')?routeTo('dashboard'):null;
  $('back-dashboard').onclick=()=>routeTo('dashboard');
  $('back-settings').onclick=()=>routeTo('dashboard');
  $('logout-btn').onclick=()=>{ API.setToken(null); location.reload(); };
  const menu=$('user-menu'), btn=$('user-menu-btn'), dd=$('user-dropdown');
  btn.onclick=e=>{ e.stopPropagation(); dd.classList.toggle('hidden'); btn.setAttribute('aria-expanded', dd.classList.contains('hidden')?'false':'true'); };
  document.addEventListener('click',e=>{ if(!menu.contains(e.target)){ dd.classList.add('hidden'); btn.setAttribute('aria-expanded','false'); } });
  dd.querySelectorAll('[data-settings]').forEach(b=>b.onclick=()=>{ dd.classList.add('hidden'); routeTo('settings',b.dataset.settings); });
  document.addEventListener('click',e=>{ const dl=e.target.closest('[data-dl]'); if(!dl) return; e.preventDefault(); e.stopPropagation(); downloadDoc(dl.dataset.dl, dl.dataset.dlname); });
  window.addEventListener('hashchange',()=>{ if(!API.getToken()||$('shell-view').classList.contains('hidden')) return; const r=parseHash(); if(r.name==='module') routeTo('module',{module:r.module,tab:r.tab},{fromHash:true}); else if(r.name==='settings') routeTo('settings',r.tab,{fromHash:true}); else routeTo('dashboard',null,{fromHash:true}); });
}

function routeHash(r){
  if(!r||r.name==='dashboard') return '#dashboard';
  if(r.name==='module') return '#module/'+encodeURIComponent(r.module||'')+'/'+encodeURIComponent(r.tab||'');
  if(r.name==='settings') return '#settings/'+encodeURIComponent(r.tab||'company');
  return '#dashboard';
}
function parseHash(){
  const h=(location.hash||'').replace(/^#/,'');
  if(!h || h==='dashboard') return {name:'dashboard'};
  const p=h.split('/').map(x=>{ try{return decodeURIComponent(x)}catch{return x} });
  if(p[0]==='module'&&p[1]){ const m=getModule(p[1]); if(m) return {name:'module',module:p[1],tab:p[2]&&m.tabs.find(t=>t.key===p[2])?p[2]:m.tabs[0].key}; }
  if(p[0]==='settings'){ const tab=['company','users','roles','audit'].includes(p[1])?p[1]:'company'; return {name:'settings',tab}; }
  return {name:'dashboard'};
}
function routeTo(name,arg,opts={}){
  const next={name,module:name==='module'?arg?.module:null,tab:name==='module'?arg?.tab:name==='settings'?arg:null};
  S.route=next;
  const hash=routeHash(next);
  if(!opts.fromHash && location.hash!==hash) location.hash=hash;
  ['dashboard-view','module-view','settings-view'].forEach(id=>$(id).classList.add('hidden'));
  if(name==='dashboard'){ $('dashboard-view').classList.remove('hidden'); renderDashboard(); }
  if(name==='module'){ $('module-view').classList.remove('hidden'); renderModule(arg.module,arg.tab); }
  if(name==='settings'){ $('settings-view').classList.remove('hidden'); renderSettings(arg); }
  icons();
}

async function renderDashboard(){
  const counts=await getCounts();
  $('module-grid').innerHTML=MODULES.map(m=>{
    const c=counts[m.key]; const foot=c?c:'Open module';
    return '<button type="button" class="module-card panel" data-module="'+m.key+'"><div class="module-card-icon">'+icon(m.icon)+'</div><h3>'+esc(m.label)+'</h3><p>'+esc(m.desc)+'</p><div class="module-card-foot">'+icon('arrow-right')+'<span>'+esc(foot)+'</span></div></button>';
  }).join('');
  $('module-grid').querySelectorAll('[data-module]').forEach(el=>el.onclick=()=>routeTo('module',{module:el.dataset.module,tab:getModule(el.dataset.module).tabs[0].key}));
  icons();
}

async function getCounts(){
  try{
    const [s,so,st,po]=await Promise.all([API.get('/api/sales/summary').catch(()=>null),API.get('/api/sales/orders').catch(()=>({orders:[]})),API.get('/api/inventory/stock').catch(()=>({stock:[]})),API.get('/api/purchase/orders').catch(()=>({orders:[]}))]);
    const low=(st.stock||[]).filter(x=>Number(x.available_qty??x.available??0)<=0).length;
    return {sales:(s?.ordersOpen??(so.orders||[]).length)+' open orders',inventory:(st.stock||[]).length+' stock rows, '+low+' low',purchase:(po.orders||[]).filter(p=>['Draft','Confirmed','Partially Received'].includes(p.status)).length+' open POs',manufacturing:'Planned',reports:'View reports'};
  }catch{return {};}
}

async function renderModule(key,tab){
  const m=getModule(key); if(!m) return routeTo('dashboard');
  const t=m.tabs.find(x=>x.key===tab)?tab:m.tabs[0].key;
  S.route={name:'module',module:key,tab:t};
  $('module-eyebrow').textContent='Module'; $('module-title').textContent=m.label;
  $('module-nav').innerHTML=m.tabs.map(x=>'<button class="nav-item '+(x.key===t?'active':'')+'" data-tab="'+x.key+'">'+icon(x.icon)+'<span>'+esc(x.label)+'</span></button>').join('');
  $('module-nav').querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>renderModule(key,b.dataset.tab));
  $('module-head-actions').innerHTML='';
  const c=$('module-content'); c.innerHTML=loadingBlock('Loading '+esc(m.label)+'...'); icons();
  try{
    if(key==='sales') await renderSales(t,c);
    else if(key==='inventory') await renderInventory(t,c);
    else if(key==='purchase') await renderPurchase(t,c);
    else if(key==='manufacturing') await renderManufacturing(t,c);
    else if(key==='reports') await renderReports(t,c);
    bindNumericInputs(c);
    icons();
  }catch(e){ c.innerHTML='<div class="panel section"><div class="empty">'+esc(e.message)+'</div></div>'; toast(e.message,1); }
}

async function renderSales(tab,c){
  if(tab==='overview'){
    const [sum,orders]=await Promise.all([API.get('/api/sales/summary'),API.get('/api/sales/orders')]);
    c.innerHTML='<div class="stats">'+stat('Open orders',sum.ordersOpen||0,'Orders in progress')+stat('Quotes',sum.quotesTotal||0,'All quotations')+stat('Receivables',fmtMoney(sum.receivablesCents||0),'Outstanding balance')+stat('Deliveries',sum.deliveriesToInvoice||0,'Posted deliveries')+'</div><div class="panel section"><div class="content-head"><h2>Recent Sales Orders</h2><div class="muted">Click a row for details</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>'+tbl((orders.orders||[]).slice(0,8),o=>'<tr class="clickable" data-view-so="'+o.id+'"><td><code>'+esc( (o.so_number||o.order_number) )+'</code></td><td>'+esc(o.customer_name)+'</td><td>'+fmtDate(o.order_date||o.created_at)+'</td><td>'+pill(o.status)+'</td><td class="right">'+fmtMoney(o.total_cents)+'</td></tr>',5)+'</tbody></table></div></div>';
    c.querySelectorAll('[data-view-so]').forEach(r=>r.onclick=()=>openOrderDetail(Number(r.dataset.viewSo)));
    return;
  }
  if(tab==='quotes') return salesQuotes(c);
  if(tab==='orders') return salesOrders(c);
  if(tab==='deliveries') return salesDeliveries(c);
  if(tab==='invoices') return salesInvoices(c);
  if(tab==='payments') return salesPayments(c);
  if(tab==='customers') return salesCustomers(c);
  if(tab==='pricelists') return salesPricelists(c);
}
function stat(l,v,s){ return '<div class="stat panel"><div class="stat-label">'+esc(l)+'</div><div class="stat-value">'+esc(String(v))+'</div><div class="stat-sub">'+esc(s||'')+'</div></div>'; }
function tbl(rows,fn,n){ return rows.length?rows.map(fn).join(''):'<tr><td colspan="'+n+'" class="empty">No records found.</td></tr>'; }

async function salesCustomers(c){
  const r=await API.get('/api/sales/customers'); const rows=r.customers||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="add-cust">'+icon('plus')+'New Customer</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Customers</h2><div class="muted">'+rows.length+' records - click a row to edit</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Terms</th><th>Status</th></tr></thead><tbody>'+tbl(rows,x=>'<tr class="clickable" data-edit-cust="'+x.id+'"><td><strong>'+esc(x.name)+'</strong></td><td>'+esc(x.email||'-')+'</td><td>'+esc(x.phone||'-')+'</td><td>'+esc(x.payment_terms||'-')+'</td><td>'+pill(x.is_active===false?'Inactive':'Active')+'</td></tr>',5)+'</tbody></table></div></div>';
  const openCust=(cust)=>{
    const isEdit=!!cust;
    modal(isEdit?'Edit Customer':'New Customer','<form id="cust-f" class="form-grid"><label class="field"><span>Name</span><input name="name" required value="'+esc(cust?.name||'')+'"></label><label class="field"><span>Email</span><input name="email" value="'+esc(cust?.email||'')+'"></label><label class="field"><span>Phone</span><input name="phone" value="'+esc(cust?.phone||'')+'"></label><label class="field"><span>Payment terms</span><input name="paymentTerms" value="'+esc(cust?.payment_terms||'Due on receipt')+'"></label><label class="field full"><span>Billing address</span><textarea name="billingAddress" rows="2">'+esc(cust?.billing_address||'')+'</textarea></label><label class="field full"><span>Shipping address</span><textarea name="shippingAddress" rows="2">'+esc(cust?.shipping_address||'')+'</textarea></label><label class="field"><span>Status</span><select name="isActive"><option value="true"'+(cust?.is_active!==false?' selected':'')+'>Active</option><option value="false"'+(cust?.is_active===false?' selected':'')+'>Inactive</option></select></label><div class="full toolbar">'+(isEdit?'<button class="btn btn-danger" type="button" id="cust-del">Delete</button>':'')+'<span style="flex:1"></span><button class="btn btn-primary" type="submit">Save</button></div></form>');
    setTimeout(()=>{ const f=$('cust-f'); if(!f) return;
      if(isEdit){ const del=$('cust-del'); if(del) del.onclick=async()=>{ if(!await confirmDialog({title:'Delete Customer',message:'Delete this customer? This cannot be undone.',okText:'Delete',danger:true})) return; setBusy(del,true,'Deleting...'); try{ await API.del('/api/sales/customers/'+cust.id); closeModal(); toast('Customer deleted'); renderModule('sales','customers'); }catch(err){toast(err.message,1)} finally{ setBusy(del,false); } }; }
      f.onsubmit=async e=>{ e.preventDefault(); if(f.dataset.submitting) return; f.dataset.submitting='1'; const btn=f.querySelector('button[type="submit"]'); const fd=Object.fromEntries(new FormData(f).entries()); fd.isActive=fd.isActive==='true'; setBusy(btn,true,'Saving...'); try{ if(isEdit) await API.put('/api/sales/customers/'+cust.id,fd); else await API.post('/api/sales/customers',fd); closeModal(); toast(isEdit?'Customer updated':'Customer created'); renderModule('sales','customers'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); } };
    },0);
  };
  $('add-cust').onclick=()=>openCust(null);
  c.querySelectorAll('[data-edit-cust]').forEach(tr=>tr.onclick=()=>{ const id=Number(tr.dataset.editCust); const cust=rows.find(x=>Number(x.id)===id); if(cust) openCust(cust); });
}

async function salesPricelists(c){
  const r=await API.get('/api/sales/pricelists'); const rows=r.pricelists||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="add-pl">'+icon('plus')+'New Pricelist</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Pricelists</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Currency</th><th>Status</th></tr></thead><tbody>'+tbl(rows,x=>'<tr><td><strong>'+esc(x.name)+'</strong></td><td>'+esc(x.currency)+'</td><td>'+pill(x.is_active===false?'Inactive':'Active')+'</td></tr>',3)+'</tbody></table></div></div>';
  $('add-pl').onclick=()=>{ modal('New Pricelist','<form id="pl-f" class="form-grid"><label class="field"><span>Name</span><input name="name" required></label><label class="field"><span>Currency</span><input name="currency" value="USD"></label><div class="full"><button class="btn btn-primary">Save</button></div></form>'); setTimeout(()=>{ const f=$('pl-f'); if(f) f.onsubmit=async e=>{e.preventDefault(); const fd=new FormData(f); try{await API.post('/api/sales/pricelists',Object.fromEntries(fd.entries())); closeModal(); toast('Pricelist created'); renderModule('sales','pricelists');}catch(err){toast(err.message,1)}} },0); };
}

async function salesQuotes(c){
  const [qR,cR,pR]=await Promise.all([API.get('/api/sales/quotes'),API.get('/api/sales/customers'),API.get('/api/inventory/products')]);
  const quotes=qR.quotes||[], customers=cR.customers||[], products=(pR.products||[]).filter(p=>p.can_be_sold!==false);
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="new-quote">'+icon('plus')+'New Quotation</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Quotations</h2><div class="muted">'+quotes.length+' records - click a row for details</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Quote</th><th>Customer</th><th>Date</th><th>Status</th><th class="right">Total</th><th></th></tr></thead><tbody>'+tbl(quotes,q=>'<tr class="clickable" data-view-quote="'+q.id+'"><td><code>'+esc(q.quote_number)+'</code></td><td>'+esc(q.customer_name)+'</td><td>'+fmtDate(q.quote_date||q.created_at)+'</td><td>'+pill(q.status)+'</td><td class="right">'+fmtMoney(q.total_cents)+'</td><td class="row-actions">'+(q.status!=='Converted'?'<button class="btn btn-sm btn-ghost" data-edit-q="'+q.id+'">Edit</button>':'')+(q.status==='Draft'?'<button class="btn btn-sm" data-accept-q="'+q.id+'">Accept</button>':'')+(q.status!=='Converted'?'<button class="btn btn-sm btn-primary" data-convert-q="'+q.id+'">To Order</button>':'')+'</td></tr>',6)+'</tbody></table></div></div>';
  $('new-quote').onclick=()=>openQuoteModal(customers,products);
  c.querySelectorAll('[data-edit-q]').forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); try{ const qr=await API.get('/api/sales/quotes/'+b.dataset.editQ); openQuoteModal(customers,products,qr.quote||qr); }catch(err){toast(err.message,1)} });
  c.querySelectorAll('[data-accept-q]').forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); try{await API.post('/api/sales/quotes/'+b.dataset.acceptQ+'/status',{status:'Accepted'}); toast('Quote accepted'); renderModule('sales','quotes');}catch(err){toast(err.message,1)} });
  c.querySelectorAll('[data-convert-q]').forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); try{await API.post('/api/sales/quotes/'+b.dataset.convertQ+'/convert',{}); toast('Converted to sales order'); renderModule('sales','orders');}catch(err){toast(err.message,1)} });
  c.querySelectorAll('[data-view-quote]').forEach(r=>r.onclick=(e)=>{ if(e.target.closest('button')) return; openQuoteDetail(Number(r.dataset.viewQuote)); });
}
function customerPicker(customers, inputId, hiddenId, boxId, newWrapId, detailsId){
  const list=Array.isArray(customers)?customers.slice():[];
  const wrap=(id,ph,v='')=>'<label class="field"><span>'+esc(ph)+'</span><input id="'+id+'" value="'+esc(v)+'"></label>';
  const detail=(label,id)=>'<label class="field"><span>'+esc(label)+'</span><input id="'+id+'" readonly tabindex="-1"></label>';
  const fillDetails=c=>{ if(!detailsId) return; const m={email:'email',phone:'phone',billing:'billing_address',shipping:'shipping_address',terms:'payment_terms'}; Object.entries(m).forEach(([k,src])=>{ const el=$(detailsId+'-'+k); if(el) el.value=c?.[src]||''; }); const wrapEl=$(detailsId); if(wrapEl) wrapEl.style.display=c?'grid':'none'; };
  const showNew=(show,name)=>{ const nw=$(newWrapId), ni=$(newWrapId+'-name'); if(!nw) return; nw.style.display=show?'grid':'none'; if(ni){ ni.required=!!show; if(name && !ni.value) ni.value=name; } if(show) fillDetails(null); if(!show){ ['email','phone','terms'].forEach(k=>{const el=$(newWrapId+'-'+k); if(el) el.value=k==='terms'?'Due on receipt':'';}); if(ni) ni.value=''; } };
  return {
    html:'<div class="field full"><span>Customer</span><input id="'+inputId+'" autocomplete="off" placeholder="Search existing or type new customer name" required><input type="hidden" id="'+hiddenId+'"><div id="'+boxId+'" class="panel" style="display:none;margin-top:4px;max-height:220px;overflow:auto;padding:6px;width:100%"></div></div>'
      +(detailsId?'<div id="'+detailsId+'" class="form-grid full" style="display:none;margin-top:-4px">'+detail('Email',detailsId+'-email')+detail('Phone',detailsId+'-phone')+detail('Payment terms',detailsId+'-terms')+detail('Billing address',detailsId+'-billing')+detail('Shipping address',detailsId+'-shipping')+'</div>':'')
      +'<div id="'+newWrapId+'" class="form-grid full" style="display:none;margin-top:-4px">'+wrap(newWrapId+'-name','Customer name')+wrap(newWrapId+'-email','Email')+wrap(newWrapId+'-phone','Phone')+wrap(newWrapId+'-terms','Payment terms','Due on receipt')+'</div>',
    bind(){
      const inp=$(inputId), hid=$(hiddenId), box=$(boxId);
      const pick=v=>{ if(v==='__new__'){ hid.value=''; fillDetails(null); showNew(true,inp.value.trim()); box.style.display='none'; return; } const c=list.find(x=>String(x.id)===String(v)); hid.value=v; inp.value=c?c.name:''; showNew(false); fillDetails(c||null); box.style.display='none'; };
      const render=q=>{ const ql=(q||'').toLowerCase().trim(); const matches=list.filter(c=>!ql||String(c.name||'').toLowerCase().includes(ql)).slice(0,8);
        box.innerHTML=matches.map(c=>'<button type="button" class="nav-item" style="width:100%;justify-content:flex-start" data-pick-cust="'+c.id+'">'+esc(c.name)+'</button>').join('')
          +'<button type="button" class="nav-item" style="width:100%;justify-content:flex-start" data-pick-cust="__new__">'+icon('plus')+'<span>Add new customer'+(ql?': '+esc(q):'')+'</span></button>';
        box.style.display='block'; icons();
      };
      box.onmousedown=e=>{ if(e.target.closest('[data-pick-cust]')) e.preventDefault(); };
      box.onclick=e=>{ const b=e.target.closest('[data-pick-cust]'); if(b) pick(b.dataset.pickCust); };
      inp.onfocus=()=>render(inp.value); inp.oninput=()=>{ hid.value=''; fillDetails(null); showNew(false); render(inp.value); }; inp.onblur=()=>setTimeout(()=>{ if(box) box.style.display='none'; },220);
    },
    async resolve(){
      const hid=$(hiddenId), inp=$(inputId); if(hid.value) return Number(hid.value);
      const typed=(inp.value||'').trim(); const nw=$(newWrapId); if(nw.style.display!=='grid') showNew(true,typed);
      const name=($(newWrapId+'-name')?.value||typed).trim(); if(!name) throw new Error('Customer name required');
      const payload={name,email:($(newWrapId+'-email')?.value||'').trim(),phone:($(newWrapId+'-phone')?.value||'').trim(),paymentTerms:($(newWrapId+'-terms')?.value||'').trim()||'Due on receipt'};
      const r=await API.post('/api/sales/customers',payload); const c=r.customer||r; if(!c?.id) throw new Error('Customer create failed');
      list.push(c); hid.value=c.id; inp.value=c.name; showNew(false); fillDetails(c); return Number(c.id);
    }
  };
}
function openQuoteModal(customers,products,quote){
  const cp=customerPicker(customers,'q-cust','q-cust-id','q-cust-box','q-cust-new','q-cust-det');
  const line=(quote?.lines||[])[0]||{};
  const defaultExpiry=()=>{ const days=Number(S.company?.quote_validity_days??30); if(!Number.isFinite(days)||days<0) return ''; const d=new Date(); d.setDate(d.getDate()+Math.floor(days)); return d.toISOString().slice(0,10); };
  modal((quote?'Edit Quotation':'New Quotation'),'<form id="q-f" class="stack"><div class="form-grid">'+cp.html+'<label class="field"><span>Expiry</span><input type="date" name="expiryDate" value="'+esc((quote?.expiry_date||'').slice(0,10) || (!quote?defaultExpiry():''))+'"></label></div><div class="form-grid"><label class="field"><span>Product</span><select name="productId" required>'+products.map(p=>'<option value="'+p.id+'" data-price="'+(p.list_price_cents||p.sale_price_cents||0)+'" data-cost="'+(p.avg_cost_cents??p.cost_cents??0)+'"'+(Number(line.product_id)===Number(p.id)?' selected':'')+'>'+esc(p.sku+' - '+p.name)+'</option>').join('')+'</select></label><label class="field"><span>Qty</span><input name="quantity" type="number" min="0.001" step="0.001" value="'+esc(line.quantity??1)+'"></label><label class="field"><span>Unit price ('+esc(curLabel())+')</span><input name="unitPrice" type="text" inputmode="decimal" data-money="1" value="'+esc(fmtMoneyInput((Number(line.unit_price_cents||0))/100))+'"></label><label class="field"><span>Tax %</span><input name="taxPercent" type="number" min="0" step="0.01" value="'+esc(line.tax_percent??0)+'"></label></div><label class="field"><span>Notes</span><textarea name="notes" rows="2">'+esc(quote?.notes||'')+'</textarea></label><div class="toolbar"><button class="btn btn-primary">'+(quote?'Save Quotation':'Create Quotation')+'</button></div></form>');
  setTimeout(()=>{ const f=$('q-f'); if(!f) return; bindMoneyInputs(f); cp.bind();
    if(quote?.customer_id){ const cust=customers.find(c=>Number(c.id)===Number(quote.customer_id)); if(cust){ $('q-cust-id').value=cust.id; $('q-cust').value=cust.name; cp.bind(); /* fill details */ const det=$('q-cust-det'); if(det){ det.style.display='grid'; [['email','email'],['phone','phone'],['billing','billing_address'],['shipping','shipping_address'],['terms','payment_terms']].forEach(([k,src])=>{ const el=$('q-cust-det-'+k); if(el) el.value=cust[src]||''; }); } } }
    if(!quote) { f.productId.onchange=()=>{const o=f.productId.selectedOptions[0]; if(o){ f.unitPrice.value=fmtMoneyInput((Number(o.dataset.cost||o.dataset.price||0))/100); bindMoneyInputs(f); }}; f.productId.dispatchEvent(new Event('change')); }
    f.onsubmit=async e=>{e.preventDefault(); if(f.dataset.submitting==='1') return; f.dataset.submitting='1'; const btn=f.querySelector('button'); const fd=new FormData(f); setBusy(btn,true,quote?'Saving...':'Creating...'); try{ const customerId=await cp.resolve(); const payload={customerId,expiryDate:fd.get('expiryDate')||null,notes:fd.get('notes')||'',lines:[{productId:Number(fd.get('productId')),quantity:numVal(fd.get('quantity')),unitPriceCents:moneyToCents(fd.get('unitPrice')),discountPercent:0,taxPercent:numVal(fd.get('taxPercent'))}]}; if(quote) await API.put('/api/sales/quotes/'+quote.id,payload); else await API.post('/api/sales/quotes',payload); closeModal(); toast(quote?'Quotation updated':'Quotation created'); renderModule('sales','quotes'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); if(f.dataset.submitting) f.dataset.submitting=''; } };
  },0);
}

async function salesOrders(c){
  const [oR,cR,pR,wR]=await Promise.all([API.get('/api/sales/orders'),API.get('/api/sales/customers'),API.get('/api/inventory/products'),API.get('/api/inventory/warehouses')]);
  const orders=oR.orders||[], customers=cR.customers||[], products=(pR.products||[]).filter(p=>p.can_be_sold!==false), warehouses=wR.warehouses||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="new-so">'+icon('plus')+'New Sales Order</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Sales Orders</h2><div class="muted">'+orders.length+' records - click a row for details</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Order</th><th>Customer</th><th>Warehouse</th><th>Date</th><th>Status</th><th class="right">Total</th><th></th></tr></thead><tbody>'+tbl(orders,o=>'<tr class="clickable" data-view-so="'+o.id+'"><td><code>'+esc(o.so_number||o.order_number)+'</code></td><td>'+esc(o.customer_name)+'</td><td>'+esc(o.warehouse_name||'-')+'</td><td>'+fmtDate(o.order_date||o.created_at)+'</td><td>'+pill(o.status)+'</td><td class="right">'+fmtMoney(o.total_cents)+'</td><td class="row-actions">'+(o.status==='Draft'?'<button class="btn btn-sm btn-ghost" data-confirm-so="'+o.id+'">Confirm</button>':'')+(['Draft','Confirmed','Partially Delivered'].includes(o.status)?'<button class="btn btn-sm btn-ghost" data-revert-so="'+o.id+'">Revert to Quotation</button>':'')+(['Confirmed','Partially Delivered'].includes(o.status)?'<button class="btn btn-sm btn-ghost" data-deliver-so="'+o.id+'">Deliver</button>':'')+'</td></tr>',7)+'</tbody></table></div></div>';
  $('new-so').onclick=()=>openSOModal(customers,products,warehouses);
  c.querySelectorAll('[data-confirm-so]').forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); try{ await API.post('/api/sales/orders/'+b.dataset.confirmSo+'/confirm',{}); toast('Order confirmed'); renderModule('sales','orders'); }catch(err){toast(err.message,1)} });
  c.querySelectorAll('[data-revert-so]').forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); if(!await confirmDialog({title:'Revert to Quotation',message:'Revert this sales order to quotation for editing?',okText:'Revert',danger:true})) return; try{ await API.post('/api/sales/orders/'+b.dataset.revertSo+'/revert-to-quotation',{}); toast('Reverted to quotation'); renderModule('sales','orders'); }catch(err){toast(err.message,1)} });
  c.querySelectorAll('[data-deliver-so]').forEach(b=>b.onclick=(e)=>{ e.stopPropagation(); quickDeliver(Number(b.dataset.deliverSo)); });
  c.querySelectorAll('[data-view-so]').forEach(r=>r.onclick=(e)=>{ if(e.target.closest('button')) return; openOrderDetail(Number(r.dataset.viewSo)); });
}
function openSOModal(customers,products,warehouses,order){
  const cp=customerPicker(customers,'so-cust','so-cust-id','so-cust-box','so-cust-new','so-cust-det');
  const line=(order?.lines||[])[0]||{};
  modal((order?'Edit Sales Order':'New Sales Order'),'<form id="so-f" class="stack"><div class="form-grid">'+cp.html+'<label class="field"><span>Warehouse</span><select name="warehouseId" required>'+warehouses.map(w=>'<option value="'+w.id+'"'+(Number(order?.warehouse_id)===Number(w.id)?' selected':'')+'>'+esc(w.name)+'</option>').join('')+'</select></label></div><div class="form-grid"><label class="field"><span>Product</span><select name="productId" required>'+products.map(p=>'<option value="'+p.id+'" data-price="'+(p.list_price_cents||p.sale_price_cents||0)+'"'+(Number(line.product_id)===Number(p.id)?' selected':'')+'>'+esc(p.sku+' - '+p.name)+'</option>').join('')+'</select></label><label class="field"><span>Qty</span><input name="quantity" type="number" min="0.001" step="0.001" value="'+esc(line.quantity??1)+'"></label><label class="field"><span>Unit price ('+esc(curLabel())+')</span><input name="unitPrice" type="text" inputmode="decimal" data-money="1" value="'+esc(fmtMoneyInput((Number(line.unit_price_cents||0))/100))+'"></label><label class="field"><span>Tax %</span><input name="taxPercent" type="number" min="0" step="0.01" value="'+esc(line.tax_percent??0)+'"></label></div><div class="toolbar"><button class="btn btn-primary">'+(order?'Save Sales Order':'Create Sales Order')+'</button></div></form>');
  setTimeout(()=>{ const f=$('so-f'); if(!f) return; bindMoneyInputs(f); cp.bind();
    if(order?.customer_id){ const cust=customers.find(c=>Number(c.id)===Number(order.customer_id)); if(cust){ $('so-cust-id').value=cust.id; $('so-cust').value=cust.name; const det=$('so-cust-det'); if(det){ det.style.display='grid'; [['email','email'],['phone','phone'],['billing','billing_address'],['shipping','shipping_address'],['terms','payment_terms']].forEach(([k,src])=>{ const el=$('so-cust-det-'+k); if(el) el.value=cust[src]||''; }); } } }
    if(!order){ f.productId.onchange=()=>{const o=f.productId.selectedOptions[0]; if(o){ f.unitPrice.value=fmtMoneyInput((Number(o.dataset.price||0))/100); bindMoneyInputs(f); }}; f.productId.dispatchEvent(new Event('change')); }
    f.onsubmit=async e=>{e.preventDefault(); if(f.dataset.submitting==='1') return; f.dataset.submitting='1'; const btn=f.querySelector('button'); const fd=new FormData(f); setBusy(btn,true,order?'Saving...':'Creating...'); try{ const customerId=await cp.resolve(); const payload={customerId,warehouseId:Number(fd.get('warehouseId')),lines:[{productId:Number(fd.get('productId')),quantity:numVal(fd.get('quantity')),unitPriceCents:moneyToCents(fd.get('unitPrice')),discountPercent:0,taxPercent:numVal(fd.get('taxPercent'))}]}; if(order) await API.put('/api/sales/orders/'+order.id,payload); else await API.post('/api/sales/orders',payload); closeModal(); toast(order?'Sales order updated':'Sales order created'); renderModule('sales','orders'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); if(f.dataset.submitting) f.dataset.submitting=''; } };
  },0);
}

function buildStory(hist=[],audit=[],extras=[]){
  return [...hist.map(h=>({at:h.changed_at||h.created_at,type:'Status',text:(h.from_status?esc(h.from_status)+' ? ':'')+esc(h.to_status||'-')+(h.reason?'<div class="muted">'+esc(h.reason)+'</div>':''),raw:new Date(h.changed_at||h.created_at||0).getTime()})),
    ...audit.map(a=>({at:a.created_at,type:'Audit',text:esc(a.action||'event')+(a.user_name?'<div class="muted">by '+esc(a.user_name)+'</div>':''),raw:new Date(a.created_at||0).getTime()})),
    ...extras
  ].sort((a,b)=>a.raw-b.raw);
}
function storyTable(items){ return '<div class="panel section"><div class="content-head"><h2>Order Story</h2><div class="muted">Status, conversion, posting, and linked activity</div></div><div class="table-wrap"><table class="table"><thead><tr><th>When</th><th>Type</th><th>Event</th></tr></thead><tbody>'+tbl(items,ev=>'<tr><td>'+fmtDate(ev.at)+'</td><td>'+pill(ev.type)+'</td><td>'+ev.text+'</td></tr>',3)+'</tbody></table></div></div>'; }
function detailCard(title,body){ return '<div class="panel section"><div class="content-head"><h2>'+esc(title)+'</h2></div>'+body+'</div>'; }
function openOrderRef(id,label){ if(!id) return ''; return '<button class="btn btn-sm" data-open-order="'+Number(id)+'">'+esc(label||'Open Sales Order')+'</button>'; }
async function openPODetail(id){
  pageLoading(true,'Loading purchase order...');
  try{
    const r=await API.get('/api/purchase/orders/'+id); const o=r.order||r;
    const lines=o.lines||[];
    modal('Purchase Order '+esc(o.po_number||''), '<div class="stack"><div class="form-grid">'
      +detailCard('Supplier','<div><strong>'+esc(o.supplier_name||'-')+'</strong></div><div class="muted">Warehouse: '+esc(o.warehouse_name||'-')+'</div>')
      +detailCard('Status','<div>'+pill(o.status)+'</div><div class="muted" style="margin-top:8px">Order date: '+fmtDate(o.order_date||o.created_at)+'</div><div class="muted">Expected: '+fmtDate(o.expected_date)+'</div>')
      +'</div><div class="panel section"><div class="content-head"><h2>Lines</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="right">Ordered</th><th class="right">Received</th><th class="right">Unit cost</th><th class="right">Total</th></tr></thead><tbody>'+tbl(lines,l=>'<tr><td><strong>'+esc(l.sku||'')+'</strong><div class="muted">'+esc(l.product_name||'-')+'</div></td><td class="right">'+fmtQty(l.quantity)+'</td><td class="right">'+fmtQty(l.received_qty||0)+'</td><td class="right">'+fmtMoney(l.unit_cost_cents)+'</td><td class="right">'+fmtMoney(l.line_total_cents)+'</td></tr>',5)+'</tbody></table></div><div style="display:flex;justify-content:flex-end;margin-top:12px"><div class="muted">Total: <strong style="color:var(--text)">'+fmtMoney(o.total_cents)+'</strong></div></div></div>'
      +((o.receipts||[]).length?'<div class="panel section"><div class="content-head"><h2>Receipts</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>GRN</th><th>Date</th><th>Status</th></tr></thead><tbody>'+tbl(o.receipts,gr=>'<tr><td><code>'+esc(gr.grn_number)+'</code></td><td>'+fmtDate(gr.receipt_date||gr.created_at)+'</td><td>'+pill(gr.status||'Posted')+'</td></tr>',3)+'</tbody></table></div></div>':'')
      +'</div>');
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}

async function openQuoteDetail(id){
  pageLoading(true,'Loading quote...');
  try{
    const r=await API.get('/api/sales/quotes/'+id); const q=r.quote||r;
    const story=buildStory(q.history||[],q.audit||[],(q.orders||[]).map(o=>({at:o.order_date||o.created_at,type:'Order',text:'<button class="btn btn-sm" data-open-order="'+o.id+'">'+esc(o.order_number)+'</button> ��� '+esc(o.status||'-')+' ��� '+fmtMoney(o.total_cents),raw:new Date(o.order_date||o.created_at||0).getTime()})));
    modal('Quotation '+esc(q.quote_number||''), '<div class="stack"><div class="toolbar" style="justify-content:flex-end"><button class="btn" data-dl="/api/sales/quotes/'+q.id+'/pdf" data-dlname="quotation-'+esc(q.quote_number||q.id)+'.pdf">'+icon('download')+'PDF</button></div><div class="form-grid">'+detailCard('Customer','<div><strong>'+esc(q.customer_name||'-')+'</strong></div><div class="muted">'+esc(q.customer_email||'-')+' ��� '+esc(q.customer_phone||'-')+'</div><div class="muted">'+esc(q.customer_billing_address||'-')+'</div>')+detailCard('Status','<div>'+pill(q.status)+'</div><div class="muted" style="margin-top:8px">Date: '+fmtDate(q.quote_date||q.created_at)+'</div><div class="muted">Expiry: '+fmtDate(q.expiry_date)+'</div>')+'</div><div class="panel section"><div class="content-head"><h2>Lines</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="right">Qty</th><th class="right">Unit</th><th class="right">Total</th></tr></thead><tbody>'+tbl(q.lines||[],l=>'<tr><td>'+esc(l.sku||'')+' '+esc(l.product_name||l.description||'-')+'</td><td class="right">'+fmtQty(l.quantity)+'</td><td class="right">'+fmtMoney(l.unit_price_cents)+'</td><td class="right">'+fmtMoney(l.line_total_cents)+'</td></tr>',4)+'</tbody></table></div><div style="display:flex;justify-content:flex-end;margin-top:12px"><div class="muted">Total: <strong style="color:var(--text)">'+fmtMoney(q.total_cents)+'</strong></div></div></div>'+storyTable(story)+'</div>');
    bindDetailLinks();
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}
async function openDeliveryDetail(id){
  pageLoading(true,'Loading delivery...');
  try{
    const r=await API.get('/api/sales/deliveries/'+id); const d=r.delivery||r;
    const story=buildStory(d.history||[],d.audit||[],d.order?[{at:d.order.order_date||d.created_at,type:'Order',text:openOrderRef(d.order.id,d.order.order_number)+' � '+esc(d.order.status||'-'),raw:new Date(d.order.order_date||d.created_at||0).getTime()}]:[]);
    modal('Delivery '+esc(d.delivery_number||''), '<div class="stack"><div class="toolbar" style="justify-content:flex-end;gap:8px"><button class="btn" data-dl="/api/sales/deliveries/'+d.id+'/pdf" data-dlname="waybill-'+esc(d.delivery_number||d.id)+'.pdf">'+icon('download')+'Waybill PDF</button><button class="btn" data-dl="/api/sales/deliveries/'+d.id+'/pdf?showPrices=1" data-dlname="delivery-'+esc(d.delivery_number||d.id)+'-prices.pdf">'+icon('download')+'PDF w/ Prices</button></div><div class="form-grid">'+detailCard('Customer','<div><strong>'+esc(d.customer_name||'-')+'</strong></div><div class="muted">'+esc(d.customer_email||'-')+' � '+esc(d.customer_phone||'-')+'</div>')+detailCard('Status','<div>'+pill(d.status)+'</div><div class="muted" style="margin-top:8px">Order: '+openOrderRef(d.sales_order_id,d.so_number||d.order?.order_number)+'</div><div class="muted">Quote: '+esc(d.quote_number||'-')+'</div><div class="muted">Warehouse: '+esc(d.warehouse_name||'-')+'</div><div class="muted">Date: '+fmtDate(d.delivery_date||d.created_at)+'</div>')+'</div><div class="panel section"><div class="content-head"><h2>Lines</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="right">Delivered</th><th class="right">Ordered</th></tr></thead><tbody>'+tbl(d.lines||[],l=>'<tr><td>'+esc(l.sku||'')+' '+esc(l.product_name||l.description||'-')+'</td><td class="right">'+fmtQty(l.quantity)+'</td><td class="right">'+fmtQty(l.ordered_qty||0)+'</td></tr>',3)+'</tbody></table></div></div>'+storyTable(story)+'</div>');
    bindDetailLinks();
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}
async function openInvoiceDetail(id){
  pageLoading(true,'Loading invoice...');
  try{
    const r=await API.get('/api/sales/invoices/'+id); const inv=r.invoice||r;
    const story=buildStory(inv.history||[],inv.audit||[],[
      ...(inv.order?[{at:inv.order.order_date||inv.created_at,type:'Order',text:openOrderRef(inv.order.id,inv.order.order_number)+' � '+esc(inv.order.status||'-'),raw:new Date(inv.order.order_date||inv.created_at||0).getTime()}]:[]),
      ...(inv.payments||[]).map(p=>({at:p.payment_date||p.created_at,type:'Payment',text:esc(p.payment_number)+' � '+fmtMoney(p.amount_cents)+' � '+esc(p.method||'-'),raw:new Date(p.payment_date||p.created_at||0).getTime()}))
    ]);
    modal('Invoice '+esc(inv.invoice_number||''), '<div class="stack"><div class="toolbar" style="justify-content:flex-end"><button class="btn" data-dl="/api/sales/invoices/'+inv.id+'/pdf" data-dlname="invoice-'+esc(inv.invoice_number||inv.id)+'.pdf">'+icon('download')+'PDF</button></div><div class="form-grid">'+detailCard('Customer','<div><strong>'+esc(inv.customer_name||'-')+'</strong></div><div class="muted">'+esc(inv.customer_email||'-')+' � '+esc(inv.customer_phone||'-')+'</div>')+detailCard('Status','<div>'+pill(inv.status)+'</div><div class="muted" style="margin-top:8px">Order: '+openOrderRef(inv.sales_order_id,inv.so_number||inv.order?.order_number)+'</div><div class="muted">Quote: '+esc(inv.quote_number||'-')+'</div><div class="muted">Due: '+fmtDate(inv.due_date)+'</div><div class="muted">Balance: '+fmtMoney(inv.balance_due_cents||inv.balance_cents||0)+'</div>')+'</div><div class="panel section"><div class="content-head"><h2>Lines</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="right">Qty</th><th class="right">Unit</th><th class="right">Total</th></tr></thead><tbody>'+tbl(inv.lines||[],l=>'<tr><td>'+esc(l.sku||'')+' '+esc(l.product_name||l.description||'-')+'</td><td class="right">'+fmtQty(l.quantity)+'</td><td class="right">'+fmtMoney(l.unit_price_cents)+'</td><td class="right">'+fmtMoney(l.line_total_cents)+'</td></tr>',4)+'</tbody></table></div><div style="display:flex;justify-content:flex-end;margin-top:12px"><div class="muted">Total: <strong style="color:var(--text)">'+fmtMoney(inv.total_cents)+'</strong></div></div></div>'+storyTable(story)+'</div>');
    bindDetailLinks();
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}
function bindDetailLinks(){
  document.querySelectorAll('#modal-root [data-open-order]').forEach(b=>b.onclick=(e)=>{ e.preventDefault(); e.stopPropagation(); openOrderDetail(Number(b.dataset.openOrder)); });
  document.querySelectorAll('#modal-root [data-open-pay]').forEach(b=>b.onclick=(e)=>{ e.preventDefault(); e.stopPropagation(); openPaymentDetail(Number(b.dataset.openPay)); });
}
async function openPaymentDetail(id){
  pageLoading(true,'Loading payment...');
  try{
    const r=await API.get('/api/sales/payments/'+id); const p=r.payment||r; const allocs=p.allocations||[];
    const lines=allocs.length?allocs.map(a=>'<tr><td>'+esc(a.invoice_number||'-')+'</td><td>'+pill(a.invoice_status||'-')+'</td><td class="right">'+fmtMoney(a.amount_cents)+'</td></tr>'):'<tr><td colspan="3" class="muted">No allocations</td></tr>';
    modal('Payment '+esc(p.payment_number||''), '<div class="stack"><div class="toolbar" style="justify-content:flex-end"><button class="btn" data-dl="/api/sales/payments/'+p.id+'/pdf" data-dlname="receipt-'+esc(p.payment_number||p.id)+'.pdf">'+icon('download')+'Receipt PDF</button></div><div class="form-grid">'+detailCard('Customer','<div><strong>'+esc(p.customer_name||'-')+'</strong></div><div class="muted">'+esc(p.customer_email||'-')+' • '+esc(p.customer_phone||'-')+'</div><div class="muted">'+esc(p.billing_address||'-')+'</div>')+detailCard('Payment','<div>'+pill(p.status||'-')+'</div><div class="muted" style="margin-top:8px">Date: '+fmtDate(p.payment_date||p.created_at)+'</div><div class="muted">Method: '+esc(p.method||'-')+'</div><div class="muted">Reference: '+esc(p.reference||'-')+'</div><div class="muted">Amount: <strong style="color:var(--text)">'+fmtMoney(p.amount_cents)+'</strong></div>')+'</div><div class="panel section"><div class="content-head"><h2>Allocations</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Invoice</th><th>Status</th><th class="right">Allocated</th></tr></thead><tbody>'+lines+'</tbody></table></div></div>'+(p.notes?detailCard('Notes','<div>'+esc(p.notes)+'</div>'):'')+'</div>');
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}

async function openOrderDetail(id){
  pageLoading(true,'Loading sales order...');
  try{
    const r=await API.get('/api/sales/orders/'+id); const o=r.order||r; const cust=o.customer||{};
    const lines=o.lines||[], hist=o.history||[], audit=o.audit||[], dns=o.deliveries||[], invs=o.invoices||[], pays=o.payments||[];
    const pdfBtn='<button class="btn" data-dl="/api/sales/orders/'+o.id+'/pdf" data-dlname="sales-order-'+esc(o.order_number||o.id)+'.pdf">'+icon('download')+'PDF</button>';
    const story=buildStory(hist,audit,[
      ...dns.map(d=>({at:d.created_at||d.delivery_date,type:'Delivery',text:esc(d.delivery_number)+' • '+esc(d.status||'-'),raw:new Date(d.created_at||d.delivery_date||0).getTime()})),
      ...invs.map(i=>({at:i.created_at||i.invoice_date,type:'Invoice',text:esc(i.invoice_number)+' • '+esc(i.status||'-')+' • '+fmtMoney(i.total_cents),raw:new Date(i.created_at||i.invoice_date||0).getTime()})),
      ...pays.map(p=>({at:p.created_at||p.payment_date,type:'Payment',text:'<button class="btn btn-sm" data-open-pay="'+p.id+'">'+esc(p.payment_number)+'</button> • '+fmtMoney(p.amount_cents)+' • '+esc(p.method||'-'),raw:new Date(p.created_at||p.payment_date||0).getTime()}))
    ]);
    const canEdit=o.status==='Quotation'; const canRevert=['Draft','Confirmed','Partially Delivered'].includes(o.status);
    modal('Sales Order '+esc(o.so_number||o.order_number||''), '<div class="stack">'
      +'<div class="toolbar" style="justify-content:flex-end;gap:8px">'+(canEdit?'<button class="btn" id="edit-so-detail">Edit</button>':'')+(canRevert?'<button class="btn" id="revert-so-detail">Revert to Quotation</button>':'')+pdfBtn+'</div>'
      +'<div class="form-grid">'
      +detailCard('Customer','<div><strong>'+esc(cust.name||o.customer_name||'-')+'</strong></div><div class="muted">'+esc(cust.email||'-')+' • '+esc(cust.phone||'-')+'</div><div class="muted">'+esc(cust.billing_address||'-')+'</div>')
      +detailCard('Status','<div>'+pill(o.status)+'</div><div class="muted" style="margin-top:8px">Fulfillment: '+pill(o.fulfillment_status||'-')+'</div><div class="muted" style="margin-top:8px">Warehouse: '+esc(o.warehouse_name||'-')+'</div><div class="muted">Date: '+fmtDate(o.order_date||o.created_at)+'</div><div class="muted">Quote: '+esc(o.quote?.quote_number||'-')+'</div>')
      +'</div>'
      +'<div class="panel section"><div class="content-head"><h2>Lines</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="right">Qty</th><th class="right">Delivered</th><th class="right">Unit</th><th class="right">Total</th></tr></thead><tbody>'+tbl(lines,l=>'<tr><td>'+esc(l.sku||'')+' '+esc(l.product_name||l.description||'-')+'</td><td class="right">'+fmtQty(l.quantity)+'</td><td class="right">'+fmtQty(l.delivered_qty||0)+'</td><td class="right">'+fmtMoney(l.unit_price_cents)+'</td><td class="right">'+fmtMoney(l.line_total_cents)+'</td></tr>',5)+'</tbody></table></div><div style="display:flex;justify-content:flex-end;margin-top:12px"><div class="muted">Total: <strong style="color:var(--text)">'+fmtMoney(o.total_cents)+'</strong></div></div></div>'
      +storyTable(story)
      +'</div>');
    bindDetailLinks();
    if(canEdit){ const eb=$('edit-so-detail'); if(eb) eb.onclick=async()=>{ try{ const [cR,pR,wR]=await Promise.all([API.get('/api/sales/customers'),API.get('/api/inventory/products'),API.get('/api/inventory/warehouses')]); closeModal(); openSOModal(cR.customers||[],(pR.products||[]).filter(p=>p.can_be_sold!==false),wR.warehouses||[],o); }catch(err){toast(err.message,1)} }; }
    if(canRevert){ const rb=$('revert-so-detail'); if(rb) rb.onclick=async()=>{ if(!await confirmDialog({title:'Revert to Quotation',message:'Revert this sales order to quotation for editing?',okText:'Revert',danger:true})) return; try{ await API.post('/api/sales/orders/'+o.id+'/revert-to-quotation',{}); closeModal(); toast('Reverted to quotation'); renderModule('sales','orders'); }catch(err){toast(err.message,1)} }; }
  }catch(e){ toast(e.message,1); } finally { pageLoading(false); }
}
async function quickDeliver(orderId){
  try{
    const o=(await API.get('/api/sales/orders/'+orderId)).order; const lines=o.lines.map(l=>({salesOrderLineId:l.id,quantity:Math.max(0,Number(l.quantity)-Number(l.delivered_qty||0))})).filter(l=>l.quantity>0);
    if(!lines.length) return toast('Nothing to deliver',1);
    await API.post('/api/sales/deliveries',{salesOrderId:orderId,warehouseId:o.warehouse_id,lines}); toast('Delivery posted, stock issued'); renderModule('sales','deliveries');
  }catch(e){toast(e.message,1)}
}

async function salesDeliveries(c){
  const r=await API.get('/api/sales/deliveries'); const rows=r.deliveries||[];
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Deliveries</h2><div class="muted">'+rows.length+' records - click a row for details</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Delivery</th><th>Order</th><th>Customer</th><th>Warehouse</th><th>Date</th><th>Status</th></tr></thead><tbody>'+tbl(rows,d=>'<tr class="clickable" data-view-delivery="'+d.id+'"><td><code>'+esc(d.delivery_number)+'</code></td><td>'+esc(d.so_number||'-')+'</td><td>'+esc(d.customer_name||'-')+'</td><td>'+esc(d.warehouse_name||'-')+'</td><td>'+fmtDate(d.delivery_date||d.created_at)+'</td><td>'+pill(d.status)+'</td></tr>',6)+'</tbody></table></div></div>'; c.querySelectorAll('[data-view-delivery]').forEach(r=>r.onclick=()=>openDeliveryDetail(Number(r.dataset.viewDelivery)));
}
async function salesInvoices(c){
  const [iR,oR]=await Promise.all([API.get('/api/sales/invoices'),API.get('/api/sales/orders')]);
  const rows=iR.invoices||[], orders=(oR.orders||[]).filter(o=>!['Draft','Cancelled'].includes(o.status) && !o.has_invoice);
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="new-inv">'+icon('plus')+'New Invoice</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Invoices</h2><div class="muted">'+rows.length+' records - click a row for details</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Invoice</th><th>Order</th><th>Customer</th><th>Due</th><th>Status</th><th class="right">Total</th><th class="right">Balance</th></tr></thead><tbody>'+tbl(rows,i=>'<tr class="clickable" data-view-invoice="'+i.id+'"><td><code>'+esc(i.invoice_number)+'</code></td><td>'+esc(i.so_number||'-')+'</td><td>'+esc(i.customer_name||'-')+'</td><td>'+fmtDate(i.due_date)+'</td><td>'+pill(i.status)+'</td><td class="right">'+fmtMoney(i.total_cents)+'</td><td class="right">'+fmtMoney(i.balance_cents ?? i.balance_due_cents ?? 0)+'</td></tr>',7)+'</tbody></table></div></div>'; c.querySelectorAll('[data-view-invoice]').forEach(r=>r.onclick=()=>openInvoiceDetail(Number(r.dataset.viewInvoice)));
  $('new-inv').onclick=()=>{ modal('New Invoice','<form id="inv-f" class="stack"><label class="field"><span>Sales Order</span><select name="salesOrderId" required>'+orders.map(o=>'<option value="'+o.id+'">'+esc( (o.so_number||o.order_number) +' - '+o.customer_name)+'</option>').join('')+'</select></label><div class="muted">Due date is set automatically from Company Settings.</div><div><button class="btn btn-primary">Create Invoice</button></div></form>'); setTimeout(()=>{ const f=$('inv-f'); if(f) f.onsubmit=async e=>{e.preventDefault(); if(f.dataset.submitting==='1') return; f.dataset.submitting='1'; const btn=f.querySelector('button'); const fd=new FormData(f); setBusy(btn,true,'Creating...'); try{ await API.post('/api/sales/invoices',{salesOrderId:Number(fd.get('salesOrderId'))}); closeModal(); toast('Invoice created'); renderModule('sales','invoices'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); if(f.dataset.submitting) f.dataset.submitting=''; } }; },0); };
}
async function salesPayments(c){
  const [pR,iR]=await Promise.all([API.get('/api/sales/payments'),API.get('/api/sales/invoices')]);
  const rows=pR.payments||[], invoices=(iR.invoices||[]).map(i=>({...i,balance_cents:Number(i.balance_cents ?? i.balance_due_cents ?? 0)})).filter(i=>i.balance_cents>0 && !['Void','Cancelled','Draft'].includes(String(i.status)));
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="new-pay">'+icon('plus')+'Record Payment</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Payments</h2><div class="muted">'+rows.length+' records - click a row for details</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Payment</th><th>Customer</th><th>Date</th><th>Method</th><th class="right">Amount</th></tr></thead><tbody>'+tbl(rows,p=>'<tr class="clickable" data-view-pay="'+p.id+'"><td><code>'+esc(p.payment_number)+'</code></td><td>'+esc(p.customer_name||'-')+'</td><td>'+fmtDate(p.payment_date||p.created_at)+'</td><td>'+esc(p.method||'-')+'</td><td class="right">'+fmtMoney(p.amount_cents)+'</td></tr>',5)+'</tbody></table></div></div>';
  c.querySelectorAll('[data-view-pay]').forEach(r=>r.onclick=()=>openPaymentDetail(Number(r.dataset.viewPay)));
  $('new-pay').onclick=()=>{ modal('Record Payment','<form id="pay-f" class="stack"><label class="field"><span>Invoice</span><select name="invoiceId" required><option value="">Select invoice...</option>'+invoices.map(i=>'<option value="'+i.id+'">'+esc((i.invoice_number||'INV')+' - '+(i.customer_name||'')+' - Bal '+fmtMoney(i.balance_cents))+'</option>').join('')+'</select></label><div class="form-grid"><label class="field"><span>Amount</span><input name="amount" type="text" inputmode="decimal" data-money="1" required></label><label class="field"><span>Date</span><input name="paymentDate" type="date"></label></div><div class="form-grid"><label class="field"><span>Method</span><select name="method"><option>Bank Transfer</option><option>Cash</option><option>Card</option><option>Check</option><option>Other</option></select></label><label class="field"><span>Reference</span><input name="reference"></label></div><label class="field"><span>Notes</span><textarea name="notes" rows="2"></textarea></label><div><button class="btn btn-primary">Record Payment</button></div></form>'); setTimeout(()=>{ const f=$('pay-f'); if(!f) return; bindMoneyInputs(f); const invSel=f.querySelector('[name="invoiceId"]'), amt=f.querySelector('[name="amount"]'); invSel.onchange=()=>{ const inv=invoices.find(x=>String(x.id)===invSel.value); if(inv){ amt.value=fmtMoneyInput((Number(inv.balance_cents||0)/100)); bindMoneyInputs(f); } };     f.onsubmit=async e=>{e.preventDefault(); if(f.dataset.submitting==='1') return; f.dataset.submitting='1'; const btn=f.querySelector('button'); const fd=new FormData(f); setBusy(btn,true,'Recording...'); try{ await API.post('/api/sales/payments',{invoiceId:Number(fd.get('invoiceId')),amountCents:moneyToCents(fd.get('amount')),paymentDate:fd.get('paymentDate')||null,method:fd.get('method')||'Bank Transfer',reference:fd.get('reference')||'',notes:fd.get('notes')||''}); closeModal(); toast('Payment recorded'); renderModule('sales','payments'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); if(f.dataset.submitting) f.dataset.submitting=''; } }; },0); };
}

async function renderInventory(tab,c){
  if(tab==='overview'){
    const [p,st,m]=await Promise.all([API.get('/api/inventory/products'),API.get('/api/inventory/stock'),API.get('/api/inventory/movements')]);
    const low=(st.stock||[]).filter(x=>Number(x.available_qty??x.available??0)<=0).length;
    c.innerHTML='<div class="stats">'+stat('Products',(p.products||[]).length,'Active catalog')+stat('Stock Rows',(st.stock||[]).length,'Per warehouse/product')+stat('Low Stock',low,'At or below zero available')+stat('Movements',(m.movements||[]).length,'Recent ledger entries')+'</div>'+stockTable(st.stock||[]); bindStockToggles(c);
    return;
  }
  if(tab==='products') return invProducts(c);
  if(tab==='stock'){ const st=await API.get('/api/inventory/stock'); c.innerHTML=stockTable(st.stock||[]); bindStockToggles(c); return; }
  if(tab==='receipts') return invOps(c,'Receipt');
  if(tab==='deliveries') return invOps(c,'Issue');
  if(tab==='adjustments') return invAdjust(c);
  if(tab==='movements') return invMoves(c);
  if(tab==='import') return invImport(c);
  if(tab==='warehouses') return invWarehouses(c);
}
function stockTable(rows){
  const map=new Map();
  (rows||[]).forEach(r=>{ const key=String(r.product_id||r.sku||r.product_name||''); if(!map.has(key)) map.set(key,{sku:r.sku||'',name:r.product_name||r.name||'',reorder:r.reorder_point??0,rows:[],on:0,res:0,av:0}); const g=map.get(key); const on=Number(r.on_hand_qty??r.on_hand??0), resv=Number(r.reserved_qty??r.reserved??0), av=Number(r.available_qty??r.available??0); g.on+=on; g.res+=resv; g.av+=av; g.rows.push({...r,on_hand:on,reserved:resv,available:av}); });
  const groups=[...map.values()];
  const body=groups.length?groups.map((g,i)=>{ const id='stk-'+i+'-'+Math.random().toString(36).slice(2,7); const wh=g.rows.length>1?('<span class="muted">'+g.rows.length+' warehouses</span>'):esc(g.rows[0]?.warehouse_name||'-'); const detail=g.rows.map(r=>'<tr class="stock-detail" data-parent="'+id+'" style="display:none;background:rgba(127,127,127,.04)"><td style="padding-left:28px" class="muted">↳ '+esc(r.warehouse_name||'-')+'</td><td></td><td class="right">'+fmtQty(r.on_hand)+'</td><td class="right">'+fmtQty(r.reserved)+'</td><td class="right">'+fmtQty(r.available)+'</td><td class="right"></td></tr>').join(''); return '<tr class="click-row stock-group" data-stock-toggle="'+id+'"><td><strong>'+esc(g.sku)+'</strong><div class="muted">'+esc(g.name)+'</div></td><td>'+wh+' <span class="muted stock-caret" data-caret="'+id+'">▸</span></td><td class="right">'+fmtQty(g.on)+'</td><td class="right">'+fmtQty(g.res)+'</td><td class="right">'+fmtQty(g.av)+'</td><td class="right">'+fmtQty(g.reorder)+'</td></tr>'+detail; }).join(''):'<tr><td colspan="6" class="muted">No records found.</td></tr>';
  return '<div class="panel section"><div class="content-head"><h2>Stock Levels</h2><div class="muted">Click a product to view warehouse breakdown</div></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th>Warehouse</th><th class="right">On Hand</th><th class="right">Reserved</th><th class="right">Available</th><th class="right">Reorder Level</th></tr></thead><tbody>'+body+'</tbody></table></div></div>';
}
function bindStockToggles(root=document){ root.querySelectorAll('[data-stock-toggle]').forEach(tr=>{ tr.onclick=()=>{ const id=tr.dataset.stockToggle; const open=tr.dataset.open==='1'; tr.dataset.open=open?'0':'1'; const caret=root.querySelector('[data-caret="'+id+'"]'); if(caret) caret.textContent=open?'▸':'▾'; root.querySelectorAll('[data-parent="'+id+'"]').forEach(r=>r.style.display=open?'none':'table-row'); }; }); }


function curLabel(){ return S.company?.currency||'USD'; }
async function invProducts(c){
  const r=await API.get('/api/inventory/products'); const rows=r.products||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="add-prod">'+icon('plus')+'New Product</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Products</h2><div class="muted">'+rows.length+' records. Click a product to edit. Qty is adjusted via stock adjustments.</div></div><div class="table-wrap"><table class="table"><thead><tr><th>SKU</th><th>Name</th><th>Type</th><th class="right">Unit price</th><th class="right">Reorder level</th><th>Status</th></tr></thead><tbody>'+tbl(rows,p=>'<tr class="click-row" data-edit-prod="'+p.id+'"><td><code>'+esc(p.sku)+'</code></td><td><strong>'+esc(p.name)+'</strong></td><td>'+esc(p.type||p.product_type||'-')+'</td><td class="right">'+fmtMoney(p.list_price_cents??0)+'</td><td class="right">'+fmtQty(p.reorder_point??0)+'</td><td>'+pill(p.is_active===false?'Inactive':'Active')+'</td></tr>',6)+'</tbody></table></div></div>';
  const openProd=(prod=null)=>{
    const isEdit=!!prod;
    modal(isEdit?'Edit Product':'New Product','<form id="prod-f" class="form-grid"><label class="field"><span>SKU</span><input name="sku" required value="'+esc(prod?.sku||'')+'"></label><label class="field"><span>Name</span><input name="name" required value="'+esc(prod?.name||'')+'"></label><label class="field"><span>Type</span><select name="type">'+['Finished Good','Raw Material','Semi-Finished','Service','Non-Inventory'].map(t=>'<option value="'+t+'"'+((prod?.type||'Finished Good')===t?' selected':'')+'>'+t+'</option>').join('')+'</select></label><label class="field"><span>Category</span><input name="category" value="'+esc(prod?.category||'')+'"></label><label class="field"><span>Unit price ('+esc(curLabel())+')</span><input name="unitPrice" type="text" inputmode="decimal" data-money="1" value="'+fmtMoneyInput(prod?.list_price_cents??0)+'"></label><label class="field"><span>Reorder level</span><input name="reorderPoint" type="text" inputmode="decimal" data-num="1" data-places="3" value="'+fmtNumInput(prod?.reorder_point??0,3)+'"></label><label class="field"><span>Status</span><select name="isActive"><option value="true"'+(prod?.is_active!==false?' selected':'')+'>Active</option><option value="false"'+(prod?.is_active===false?' selected':'')+'>Inactive</option></select></label><div class="full" style="display:flex;gap:16px;flex-wrap:wrap;color:#fff"><label style="color:#fff"><input type="checkbox" name="canBeSold"'+(prod?.can_be_sold!==false?' checked':'')+'> Can be sold</label><label style="color:#fff"><input type="checkbox" name="canBePurchased"'+(prod?.can_be_purchased!==false?' checked':'')+'> Can be purchased</label><label style="color:#fff"><input type="checkbox" name="trackInventory"'+(prod?.track_inventory!==false?' checked':'')+'> Track inventory</label></div><div class="full toolbar"><span class="muted" style="margin-right:auto">'+(isEdit?'Quantity is managed by stock adjustments.':'')+'</span><button class="btn btn-primary" type="submit">Save</button></div></form>');
    setTimeout(()=>{ const f=$('prod-f'); if(!f) return; bindNumericInputs(f); f.onsubmit=async e=>{e.preventDefault(); if(f.dataset.submitting==='1') return; f.dataset.submitting='1'; const btn=f.querySelector('button[type="submit"]'); setBusy(btn,true,'Saving...'); const fd=new FormData(f); const type=fd.get('type'); const payload={sku:fd.get('sku'),name:fd.get('name'),type,category:fd.get('category')||'',listPriceCents:moneyToCents(fd.get('unitPrice')),reorderPoint:numVal(fd.get('reorderPoint')),isActive:fd.get('isActive')==='true',canBeSold:fd.get('canBeSold')==='on',canBePurchased:fd.get('canBePurchased')==='on',trackInventory:fd.get('trackInventory')==='on'}; try{ if(isEdit) await API.put('/api/inventory/products/'+prod.id,payload); else await API.post('/api/inventory/products',{...payload,unitCostCents:0}); closeModal(); toast(isEdit?'Product updated':'Product created'); renderModule('inventory','products'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); } }; },0);
  };
  $('add-prod').onclick=()=>openProd(null);
  c.querySelectorAll('[data-edit-prod]').forEach(tr=>tr.onclick=()=>{ const id=Number(tr.dataset.editProd); const p=rows.find(x=>Number(x.id)===id); if(p) openProd(p); });
}
async function invMoves(c){
  const r=await API.get('/api/inventory/movements'); const rows=r.movements||[];
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Stock Movements</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Type</th><th>Product</th><th>Warehouse</th><th class="right">Qty</th><th>Ref</th></tr></thead><tbody>'+tbl(rows,m=>'<tr><td>'+fmtDate(m.created_at||m.posted_at)+'</td><td>'+pill(m.movement_type)+'</td><td>'+esc(m.sku||'')+' '+esc(m.product_name||'')+'</td><td>'+esc(m.warehouse_name||'-')+'</td><td class="right">'+fmtQty(m.quantity)+'</td><td>'+esc(m.source_type||'-')+' '+esc(m.source_id||'')+'</td></tr>',6)+'</tbody></table></div></div>';
}
async function invImport(c){
  const wr=await API.get('/api/inventory/warehouses'); const warehouses=wr.warehouses||[]; const def=warehouses.find(w=>/main/i.test(w.name||''))||warehouses[0];
  c.innerHTML='<div class="panel section"><div class="content-head"><div><h2>Import Stock (CSV)</h2><div class="muted">CSV columns: sku, name, category, quantity, unit_price, reorder_level. Quantity is added to selected warehouse. Existing SKU updates name/category/unit price/reorder level and adds stock. Missing SKU auto-creates Finished Good. Blank unit_price/reorder_level keeps existing value (new defaults to 0).</div></div></div>'
    +'<div class="form-grid" style="margin-bottom:16px"><label class="field"><span>Warehouse</span><select id="imp-wh">'+warehouses.map(w=>'<option value="'+w.id+'"'+(def&&w.id===def.id?' selected':'')+'>'+esc(w.name)+'</option>').join('')+'</select></label>'
    +'<label class="field"><span>CSV File</span><input id="imp-file" type="file" accept=".csv,text/csv"></label>'
    +'<div class="full toolbar"><button class="btn btn-primary" id="imp-run">'+icon('upload')+'Import</button><button class="btn" id="imp-sample">Download Sample</button></div></div>'
    +'<div id="imp-res" class="empty">Upload a CSV file to preview/import results.</div></div>';
  $('imp-sample').onclick=()=>{ const csv='sku,name,category,quantity,unit_price,reorder_level\nSKU-001,Sample Product,General,10,1500,5\nSKU-002,Another Product,Parts,5,,2\n'; const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'})); a.download='stock-import-sample.csv'; a.click(); URL.revokeObjectURL(a.href); };
  $('imp-run').onclick=async()=>{
    const f=$('imp-file').files[0]; if(!f) return toast('Select a CSV file',1);
    const text=await f.text(); const rows=parseCsv(text);
    if(!rows.length) return toast('No rows found in CSV',1);
    $('imp-run').disabled=true; $('imp-run').textContent='Importing...';
    try{
      const r=await API.post('/api/inventory/import-csv',{warehouseId:Number($('imp-wh').value),rows});
      const rs=r.rows||[];
      $('imp-res').innerHTML='<div class="stats" style="margin-bottom:16px">'+stat('Imported',r.imported||0,'Rows successful')+stat('Failed',r.failed||0,'Rows with errors')+stat('Warehouse',esc(r.warehouse?.name||'-'),'Target warehouse')+'</div>'
        +'<div class="table-wrap"><table class="table"><thead><tr><th>Row</th><th>SKU</th><th>Name</th><th>Category</th><th class="right">Qty</th><th>Status</th><th>Action/Error</th></tr></thead><tbody>'
        +rs.map(x=>'<tr><td>'+x.row+'</td><td><code>'+esc(x.sku||'')+'</code></td><td>'+esc(x.name||'')+'</td><td>'+esc(x.category||'')+'</td><td class="right">'+esc(String(x.quantity??''))+'</td><td>'+pill(x.status==='ok'?'Posted':'Error')+'</td><td>'+esc(x.status==='ok'?(x.action||'ok'):(x.error||'error'))+'</td></tr>').join('')
        +'</tbody></table></div>';
      toast('Import complete: '+(r.imported||0)+' ok, '+(r.failed||0)+' failed', r.failed?1:0);
    }catch(err){ toast(err.message,1); }
    finally{ const b=$('imp-run'); if(b){b.disabled=false; b.innerHTML=icon('upload')+'Import';} }
  };
}
function parseCsv(text){
  const rows=[]; let i=0, field='', row=[], inQ=false;
  const pushField=()=>{ row.push(field); field=''; };
  const pushRow=()=>{ if(row.length===1 && row[0]==='') { row=[]; return; } rows.push(row); row=[]; };
  while(i<text.length){
    const ch=text[i];
    if(inQ){ if(ch==='"' && text[i+1]==='"'){ field+='"'; i+=2; continue; } if(ch==='"'){ inQ=false; i++; continue; } field+=ch; i++; continue; }
    if(ch==='"'){ inQ=true; i++; continue; }
    if(ch===','){ pushField(); i++; continue; }
    if(ch==='\n'){ pushField(); pushRow(); i++; continue; }
    if(ch==='\r'){ i++; continue; }
    field+=ch; i++;
  }
  if(field.length||row.length){ pushField(); pushRow(); }
  if(!rows.length) return [];
  const headers=rows[0].map(h=>String(h||'').trim().toLowerCase());
  const idx={sku:headers.indexOf('sku'),name:headers.indexOf('name'),category:headers.indexOf('category'),quantity:headers.indexOf('quantity'),unit_cost:headers.indexOf('unit_cost'),reorder_level:headers.indexOf('reorder_level')};
  return rows.slice(1).filter(r=>r.some(c=>String(c||'').trim()!=='')).map(r=>({
    sku:String(r[idx.sku]??'').trim(), name:String(r[idx.name]??'').trim(), category:String(r[idx.category]??'').trim(), quantity:String(r[idx.quantity]??'').trim(), unit_cost:idx.unit_cost>=0?String(r[idx.unit_cost]??'').trim():undefined, reorder_level:idx.reorder_level>=0?String(r[idx.reorder_level]??'').trim():undefined
  }));
}
async function invWarehouses(c){
  const r=await API.get('/api/inventory/warehouses'); const rows=r.warehouses||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="add-wh">'+icon('plus')+'New Warehouse</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Warehouses</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Name</th><th>Status</th></tr></thead><tbody>'+tbl(rows,w=>'<tr><td><code>'+esc(w.code)+'</code></td><td><strong>'+esc(w.name)+'</strong></td><td>'+pill(w.is_active===false?'Inactive':'Active')+'</td></tr>',3)+'</tbody></table></div></div>';
  $('add-wh').onclick=()=>{ modal('New Warehouse','<form id="wh-f" class="form-grid"><label class="field"><span>Code</span><input name="code" required></label><label class="field"><span>Name</span><input name="name" required></label><div class="full"><button class="btn btn-primary">Save</button></div></form>'); setTimeout(()=>{ const f=$('wh-f'); if(f) f.onsubmit=async e=>{e.preventDefault(); const fd=new FormData(f); try{ await API.post('/api/inventory/warehouses',Object.fromEntries(fd.entries())); closeModal(); toast('Warehouse created'); renderModule('inventory','warehouses'); }catch(err){toast(err.message,1)} }; },0); };
}

async function invOps(c, kind){
  const [pR,wR]=await Promise.all([API.get('/api/inventory/products'),API.get('/api/inventory/warehouses')]);
  const products=pR.products||[], warehouses=wR.warehouses||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="inv-op">'+icon(kind==='Receipt'?'package-plus':'package-check')+esc(kind==='Receipt'?'New Receipt':'New Issue')+'</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>'+esc(kind==='Receipt'?'Inventory Receipts':'Inventory Deliveries')+'</h2><div class="muted">Post stock '+(kind==='Receipt'?'into':'out of')+' a warehouse.</div></div><div class="empty">Use the action button to post a stock '+(kind==='Receipt'?'receipt':'issue')+'. Recent movements are available in Movements.</div></div>';
  $('inv-op').onclick=()=>{ modal(kind==='Receipt'?'New Receipt':'New Issue','<form id="op-f" class="form-grid"><label class="field"><span>Warehouse</span><select name="warehouseId">'+warehouses.map(w=>'<option value="'+w.id+'">'+esc(w.name)+'</option>').join('')+'</select></label><label class="field"><span>Product</span><select name="productId">'+products.map(p=>'<option value="'+p.id+'">'+esc(p.sku+' - '+p.name)+'</option>').join('')+'</select></label><label class="field"><span>Quantity</span><input name="quantity" type="number" min="0.001" step="0.001" value="1"></label><label class="field"><span>Note</span><input name="note" value="'+esc(kind)+'"></label><div class="full"><button class="btn btn-primary">Post</button></div></form>'); setTimeout(()=>{ const f=$('op-f'); if(!f) return; bindNumericInputs(f); f.onsubmit=async e=>{e.preventDefault(); const fd=new FormData(f); try{ const path=kind==='Receipt'?'/api/inventory/receipts':'/api/inventory/deliveries'; await API.post(path,{warehouseId:Number(fd.get('warehouseId')),lines:[{productId:Number(fd.get('productId')),quantity:numVal(fd.get('quantity'))}],note:fd.get('note')||kind}); closeModal(); toast(kind+' posted'); renderModule('inventory','movements'); }catch(err){toast(err.message,1)} }; },0); };
}
async function invAdjust(c){
  const [pR,wR]=await Promise.all([API.get('/api/inventory/products'),API.get('/api/inventory/warehouses')]);
  const products=pR.products||[], warehouses=wR.warehouses||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="inv-adj">'+icon('sliders-horizontal')+'New Adjustment</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Adjustments</h2></div><div class="empty">Post a positive or negative adjustment. Use negative quantity to reduce stock.</div></div>';
  $('inv-adj').onclick=()=>{ modal('New Adjustment','<form id="adj-f" class="form-grid"><label class="field"><span>Warehouse</span><select name="warehouseId">'+warehouses.map(w=>'<option value="'+w.id+'">'+esc(w.name)+'</option>').join('')+'</select></label><label class="field"><span>Product</span><select name="productId">'+products.map(p=>'<option value="'+p.id+'">'+esc(p.sku+' - '+p.name)+'</option>').join('')+'</select></label><label class="field"><span>Quantity (+/-)</span><input name="quantity" type="number" step="0.001" value="1"></label><label class="field"><span>Reason</span><input name="reason" value="Manual adjustment"></label><div class="full"><button class="btn btn-primary">Post Adjustment</button></div></form>'); setTimeout(()=>{ const f=$('adj-f'); if(!f) return; bindNumericInputs(f); f.onsubmit=async e=>{e.preventDefault(); const fd=new FormData(f); try{ await API.post('/api/inventory/adjustments',{warehouseId:Number(fd.get('warehouseId')),reason:fd.get('reason')||'Adjustment',lines:[{productId:Number(fd.get('productId')),quantity:numVal(fd.get('quantity'))}]}); closeModal(); toast('Adjustment posted'); renderModule('inventory','movements'); }catch(err){toast(err.message,1)} }; },0); };
}

async function renderPurchase(tab,c){
  if(tab==='overview'){
    const [oR,rR,sR,reR]=await Promise.all([API.get('/api/purchase/orders'),API.get('/api/purchase/receipts'),API.get('/api/purchase/suppliers'),API.get('/api/inventory/reorder')]);
    const open=(oR.orders||[]).filter(o=>['Draft','Confirmed','Partially Received'].includes(o.status)).length;
    const reorder=(reR.items||[]).length;
    c.innerHTML='<div class="stats">'+stat('Open POs',open,'Awaiting receipt')+stat('Below Reorder',reorder,'Need replenishment')+stat('Receipts',(rR.receipts||[]).length,'Goods receipts')+stat('Suppliers',(sR.suppliers||[]).length,'Active suppliers')+'</div><div class="panel section"><div class="content-head"><h2>Recent Purchase Orders</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>PO</th><th>Supplier</th><th>Date</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>'+tbl((oR.orders||[]).slice(0,8),o=>'<tr class="click-row" data-view-po="'+o.id+'"><td><code>'+esc(o.po_number)+'</code></td><td>'+esc(o.supplier_name||'-')+'</td><td>'+fmtDate(o.order_date||o.created_at)+'</td><td>'+pill(o.status)+'</td><td class="right">'+fmtMoney(o.total_cents)+'</td></tr>',5)+'</tbody></table></div></div>';
    c.querySelectorAll('[data-view-po]').forEach(tr=>tr.onclick=()=>openPODetail(Number(tr.dataset.viewPo)));
    return;
  }
  if(tab==='orders') return purchaseOrders(c);
  if(tab==='receipts') return purchaseReceipts(c);
  if(tab==='suppliers') return purchaseSuppliers(c);
  if(tab==='reorder') return purchaseReorder(c);
}

async function purchaseSuppliers(c){
  const r=await API.get('/api/purchase/suppliers'); const rows=r.suppliers||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="add-sup">'+icon('plus')+'New Supplier</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Suppliers</h2><p class="muted">Click a supplier to edit or delete.</p></div><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Status</th></tr></thead><tbody>'+tbl(rows,s=>'<tr class="click-row" data-edit-sup="'+s.id+'"><td><strong>'+esc(s.name)+'</strong></td><td>'+esc(s.email||'-')+'</td><td>'+esc(s.phone||'-')+'</td><td>'+pill(s.is_active===false?'Inactive':'Active')+'</td></tr>',4)+'</tbody></table></div></div>';
  const openSup=(sup=null)=>{
    const isEdit=!!sup;
    modal(isEdit?'Edit Supplier':'New Supplier','<form id="sup-f" class="form-grid"><label class="field"><span>Name</span><input name="name" required value="'+esc(sup?.name||'')+'"></label><label class="field"><span>Contact name</span><input name="contactName" value="'+esc(sup?.contact_name||'')+'"></label><label class="field"><span>Email</span><input name="email" value="'+esc(sup?.email||'')+'"></label><label class="field"><span>Phone</span><input name="phone" value="'+esc(sup?.phone||'')+'"></label><label class="field"><span>Payment terms</span><input name="paymentTerms" value="'+esc(sup?.payment_terms||'Due on receipt')+'"></label><label class="field"><span>Status</span><select name="isActive"><option value="true"'+(sup?.is_active!==false?' selected':'')+'>Active</option><option value="false"'+(sup?.is_active===false?' selected':'')+'>Inactive</option></select></label><label class="field full"><span>Address</span><textarea name="address" rows="2">'+esc(sup?.address||'')+'</textarea></label><div class="full toolbar">'+(isEdit?'<button class="btn btn-danger" type="button" id="sup-del">Delete</button>':'')+'<span style="flex:1"></span><button class="btn btn-primary" type="submit">Save</button></div></form>');
    setTimeout(()=>{ const f=$('sup-f'); if(!f) return;
      if(isEdit){ const del=$('sup-del'); if(del) del.onclick=async()=>{ if(!await confirmDialog({title:'Delete Supplier',message:'Delete this supplier? This cannot be undone.',okText:'Delete',danger:true})) return; setBusy(del,true,'Deleting...'); try{ await API.del('/api/purchase/suppliers/'+sup.id); closeModal(); toast('Supplier deleted'); renderModule('purchase','suppliers'); }catch(err){toast(err.message,1)} finally{ setBusy(del,false); } }; }
      f.onsubmit=async e=>{ e.preventDefault(); if(f.dataset.submitting) return; f.dataset.submitting='1'; const btn=f.querySelector('button[type="submit"]'); const fd=Object.fromEntries(new FormData(f).entries()); fd.isActive=fd.isActive==='true'; setBusy(btn,true,'Saving...'); try{ if(isEdit) await API.put('/api/purchase/suppliers/'+sup.id,fd); else await API.post('/api/purchase/suppliers',fd); closeModal(); toast(isEdit?'Supplier updated':'Supplier created'); renderModule('purchase','suppliers'); }catch(err){f.dataset.submitting=''; toast(err.message,1)} finally{ setBusy(btn,false); } };
    },0);
  };
  $('add-sup').onclick=()=>openSup(null);
  c.querySelectorAll('[data-edit-sup]').forEach(tr=>tr.onclick=()=>{ const id=Number(tr.dataset.editSup); const sup=rows.find(x=>Number(x.id)===id); if(sup) openSup(sup); });
}

async function purchaseOrders(c){
  const [oR,sR,pR,wR]=await Promise.all([API.get('/api/purchase/orders'),API.get('/api/purchase/suppliers'),API.get('/api/inventory/products'),API.get('/api/inventory/warehouses')]);
  const orders=oR.orders||[], suppliers=sR.suppliers||[], products=pR.products||[], warehouses=wR.warehouses||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="new-po">'+icon('plus')+'New Purchase Order</button>';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Purchase Orders</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>PO</th><th>Supplier</th><th>Warehouse</th><th>Date</th><th>Status</th><th class="right">Total</th><th></th></tr></thead><tbody>'+tbl(orders,o=>'<tr class="click-row" data-view-po="'+o.id+'"><td><code>'+esc(o.po_number)+'</code></td><td>'+esc(o.supplier_name||'-')+'</td><td>'+esc(o.warehouse_name||'-')+'</td><td>'+fmtDate(o.order_date||o.created_at)+'</td><td>'+pill(o.status)+'</td><td class="right">'+fmtMoney(o.total_cents)+'</td><td class="right">'+(o.status==='Draft'?'<button class="btn btn-sm" data-confirm-po="'+o.id+'">Confirm</button> ':'')+(['Confirmed','Partially Received'].includes(o.status)?'<button class="btn btn-sm" data-receive-po="'+o.id+'">Receive</button>':'')+'</td></tr>',7)+'</tbody></table></div></div>';
  $('new-po').onclick=()=>openPOModal(suppliers,products,warehouses);
  c.querySelectorAll('[data-view-po]').forEach(tr=>tr.onclick=(e)=>{ if(e.target.closest('button')) return; openPODetail(Number(tr.dataset.viewPo)); });
  c.querySelectorAll('[data-confirm-po]').forEach(b=>b.onclick=async(e)=>{ e.stopPropagation(); try{ await API.post('/api/purchase/orders/'+b.dataset.confirmPo+'/confirm',{}); toast('PO confirmed'); renderModule('purchase','orders'); }catch(err){toast(err.message,1)} });
  c.querySelectorAll('[data-receive-po]').forEach(b=>b.onclick=(e)=>{ e.stopPropagation(); receivePO(Number(b.dataset.receivePo)); });
}
function openPOModal(suppliers,products,warehouses){
  modal('New Purchase Order','<form id="po-f" class="stack"><div class="form-grid"><label class="field"><span>Supplier</span><select name="supplierId" required>'+suppliers.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('')+'</select></label><label class="field"><span>Warehouse</span><select name="warehouseId" required>'+warehouses.map(w=>'<option value="'+w.id+'">'+esc(w.name)+'</option>').join('')+'</select></label><label class="field"><span>Product</span><select name="productId" required>'+products.map(p=>'<option value="'+p.id+'">'+esc(p.sku+' - '+p.name)+'</option>').join('')+'</select></label><label class="field"><span>Qty</span><input name="quantity" type="number" min="0.001" step="0.001" value="1"></label><label class="field"><span>Unit cost ('+esc(curLabel())+')</span><input name="unitCost" type="text" inputmode="decimal" data-money="1" value="0"></label></div><div><button class="btn btn-primary">Create PO</button></div></form>');
  setTimeout(()=>{ const f=$('po-f'); if(!f) return; bindNumericInputs(f); f.onsubmit=async e=>{e.preventDefault(); const fd=new FormData(f); try{ await API.post('/api/purchase/orders',{supplierId:Number(fd.get('supplierId')),warehouseId:Number(fd.get('warehouseId')),lines:[{productId:Number(fd.get('productId')),quantity:numVal(fd.get('quantity')),unitCostCents:moneyToCents(fd.get('unitCost'))}]}); closeModal(); toast('Purchase order created'); renderModule('purchase','orders'); }catch(err){toast(err.message,1)} }; },0);
}
async function receivePO(id){
  try{
    const o=(await API.get('/api/purchase/orders/'+id)).order; const items=o.lines.map(l=>({lineId:l.id,quantity:Math.max(0,Number(l.quantity)-Number(l.received_qty||0))})).filter(l=>l.quantity>0);
    if(!items.length) return toast('Nothing to receive',1);
    await API.post('/api/purchase/orders/'+id+'/receive',{warehouseId:o.warehouse_id,items}); toast('Goods received, stock increased'); renderModule('purchase','receipts');
  }catch(e){toast(e.message,1)}
}
async function purchaseReceipts(c){
  const r=await API.get('/api/purchase/receipts'); const rows=r.receipts||[];
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Goods Receipts</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Receipt</th><th>PO</th><th>Supplier</th><th>Warehouse</th><th>Date</th><th>Status</th></tr></thead><tbody>'+tbl(rows,r=>'<tr class="click-row" data-view-po="'+r.purchase_order_id+'"><td><code>'+esc(r.grn_number)+'</code></td><td>'+esc(r.po_number||'-')+'</td><td>'+esc(r.supplier_name||'-')+'</td><td>'+esc(r.warehouse_name||'-')+'</td><td>'+fmtDate(r.receipt_date||r.created_at)+'</td><td>'+pill(r.status)+'</td></tr>',6)+'</tbody></table></div></div>';
  c.querySelectorAll('[data-view-po]').forEach(tr=>tr.onclick=()=>openPODetail(Number(tr.dataset.viewPo)));
}
async function purchaseReorder(c){
  const [reR,sR,wR]=await Promise.all([API.get('/api/inventory/reorder'),API.get('/api/purchase/suppliers'),API.get('/api/inventory/warehouses')]);
  const rows=(reR.items||[]).map(x=>({...x,_selected:false,_qty:Math.max(0,Number(x.reorder_point||0)-Number(x.available_qty||0))||1}));
  const suppliers=(sR.suppliers||[]).filter(s=>s.is_active!==false), warehouses=wR.warehouses||[];
  $('module-head-actions').innerHTML='<button class="btn btn-primary" id="reorder-create">Create Draft PO</button>';
  const render=()=>{
    c.innerHTML='<div class="panel section"><div class="content-head"><div><h2>Reorder List</h2><p class="muted">Products where total available &lt;= reorder level. Select items, choose supplier/warehouse, create one draft PO.</p></div></div>'
      +'<div class="form-grid" style="margin-bottom:16px"><label class="field"><span>Supplier</span><select id="re-sup">'+suppliers.map(s=>'<option value="'+s.id+'">'+esc(s.name)+'</option>').join('')+'</select></label><label class="field"><span>Warehouse</span><select id="re-wh">'+warehouses.map(w=>'<option value="'+w.id+'">'+esc(w.name)+'</option>').join('')+'</select></label></div>'
      +'<div class="table-wrap"><table class="table"><thead><tr><th></th><th>Product</th><th class="right">On Hand</th><th class="right">Reserved</th><th class="right">Available</th><th class="right">Reorder Level</th><th class="right">Order Qty</th></tr></thead><tbody>'+tbl(rows,r=>'<tr><td><input type="checkbox" data-re-sel="'+r.id+'"'+(r._selected?' checked':'')+'></td><td><strong>'+esc(r.sku)+'</strong><div class="muted">'+esc(r.name)+'</div></td><td class="right">'+fmtQty(r.on_hand_qty)+'</td><td class="right">'+fmtQty(r.reserved_qty)+'</td><td class="right">'+fmtQty(r.available_qty)+'</td><td class="right">'+fmtQty(r.reorder_point)+'</td><td class="right"><input data-re-qty="'+r.id+'" type="text" inputmode="decimal" data-num="1" data-places="3" value="'+fmtNumInput(r._qty,3)+'" style="width:110px;text-align:right"></td></tr>',7)+'</tbody></table></div></div>';
    bindNumericInputs(c);
    c.querySelectorAll('[data-re-sel]').forEach(cb=>cb.onchange=()=>{ const row=rows.find(x=>String(x.id)===String(cb.dataset.reSel)); if(row) row._selected=cb.checked; });
    c.querySelectorAll('[data-re-qty]').forEach(inp=>inp.onchange=()=>{ const row=rows.find(x=>String(x.id)===String(inp.dataset.reQty)); if(row) row._qty=numVal(inp.value); });
    const create=$('reorder-create'); if(create) create.onclick=async()=>{
      const sel=rows.filter(r=>r._selected);
      if(!sel.length) return toast('Select at least one product',1);
      if(!suppliers.length||!warehouses.length) return toast('Supplier and warehouse required',1);
      const supplierId=Number($('re-sup').value), warehouseId=Number($('re-wh').value);
      const lines=sel.map(r=>({productId:Number(r.id),quantity:Math.max(0.001,numVal(r._qty)),unitCostCents:Math.max(0,Math.trunc(Number(r.avg_cost_cents||0)))}));
      if(lines.some(l=>!(l.quantity>0))) return toast('Order quantity must be > 0',1);
      setBusy(create,true,'Creating...');
      try{ await API.post('/api/purchase/orders',{supplierId,warehouseId,lines}); toast('Draft PO created'); renderModule('purchase','reorder'); }
      catch(err){ toast(err.message,1); } finally{ setBusy(create,false); }
    };
  };
  render();
}

async function renderManufacturing(tab,c){
  $('module-head-actions').innerHTML='';
  const msg={overview:'Manufacturing module shell is ready. BOM, production, and work order flows can be expanded next.',boms:'Bills of Materials will define components and quantities for manufactured products.',workorders:'Work Orders will track production execution and component consumption.',planning:'Planning will schedule production based on demand and stock.'};
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>'+esc(getModule('manufacturing').tabs.find(t=>t.key===tab)?.label||'Manufacturing')+'</h2></div><div class="empty">'+esc(msg[tab]||msg.overview)+'</div></div>';
}
function reportState(tab){ S.reports=S.reports||{}; return S.reports[tab]||(S.reports[tab]={period:'30d',from:'',to:''}); }
function reportRangeParams(st){ const p=new URLSearchParams({period:st.period||'30d'}); if(st.period==='custom'){ if(st.from) p.set('from',st.from); if(st.to) p.set('to',st.to); } return p.toString(); }
function reportFilterBar(tab){
  const st=reportState(tab); const opts=[['24h','24 hrs'],['3d','3 days'],['7d','7 days'],['30d','30 days'],['3mo','3 months'],['6mo','6 months'],['1y','1 year'],['custom','Custom']];
  return '<div class="panel section report-filter"><div class="toolbar" style="justify-content:space-between;align-items:end"><div class="toolbar" style="align-items:end"><label class="field" style="min-width:180px;margin:0"><span>Time interval</span><select id="report-period">'+opts.map(o=>'<option value="'+o[0]+'"'+(st.period===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select></label><label class="field report-custom" style="min-width:170px;margin:0;'+(st.period==='custom'?'':'display:none')+'"><span>From</span><input id="report-from" type="date" value="'+esc(st.from||'')+'"></label><label class="field report-custom" style="min-width:170px;margin:0;'+(st.period==='custom'?'':'display:none')+'"><span>To</span><input id="report-to" type="date" value="'+esc(st.to||'')+'"></label><button class="btn btn-primary" id="report-apply">Apply</button></div><div class="muted" id="report-range-label"></div></div></div>';
}
function wireReportFilter(tab,rerender){ const st=reportState(tab); const p=$('report-period'),f=$('report-from'),t=$('report-to'),a=$('report-apply');
  const syncCustom=()=>{ const custom=p?.value==='custom'; $$('.report-custom').forEach(el=>el.style.display=custom?'':'none'); };
  if(p) p.onchange=()=>{ st.period=p.value; syncCustom(); if(st.period!=='custom') rerender(); };
  if(a) a.onclick=()=>{ st.period=p.value; st.from=f?.value||''; st.to=t?.value||''; if(st.period==='custom'&&(!st.from||!st.to)) return toast('Select from and to dates',1); rerender(); };
  syncCustom();
}
function setReportRangeLabel(from,to){ const el=$('report-range-label'); if(el) el.textContent=fmtDate(from)+' — '+fmtDate(to); }
function destroyReportCharts(){ (S.reportCharts||[]).forEach(ch=>{ try{ ch.destroy(); }catch{} }); S.reportCharts=[]; }
function chartCanvas(id,height=280){ return '<div class="chart-box" style="height:'+height+'px"><canvas id="'+id+'"></canvas></div>'; }
function makeChart(id,type,data,options={}){
  const el=document.getElementById(id); if(!el || !window.Chart) return null;
  const isDark=document.documentElement.getAttribute('data-theme')==='dark';
  const grid=isDark?'rgba(255,255,255,.08)':'rgba(20,23,24,.08)';
  const text=isDark?'#ffffff':'#5f6f75';
  const base={responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},plugins:{legend:{labels:{color:text,usePointStyle:true}}},scales:(type==='pie'||type==='doughnut')?{}:{x:{ticks:{color:text},grid:{color:grid}},y:{ticks:{color:text},grid:{color:grid}}}};
  const cfg={type,data,options:deepMergeChart(base,options)};
  const ch=new Chart(el,cfg); (S.reportCharts=S.reportCharts||[]).push(ch); return ch;
}
function deepMergeChart(a,b){ const o=Array.isArray(a)?a.slice():{...a}; for(const k of Object.keys(b||{})){ const bv=b[k]; if(bv && typeof bv==='object' && !Array.isArray(bv) && a[k] && typeof a[k]==='object' && !Array.isArray(a[k])) o[k]=deepMergeChart(a[k],bv); else o[k]=bv; } return o; }
function shortDay(v){ const d=new Date(v); return Number.isNaN(d.getTime())?'':d.toLocaleDateString(undefined,{month:'short',day:'numeric'}); }
function itemsSummary(items){ return (items||[]).map(i=>esc(i.sku)+' '+esc(i.name)+' x'+fmtQty(i.quantity)).join('<br>'); }

async function renderReports(tab,c){
  $('module-head-actions').innerHTML=''; destroyReportCharts();
  const t=(tab==='overview'||!tab)?'overview':tab;
  c.innerHTML=reportFilterBar(t)+'<div id="report-body">'+loadingBlock('Loading report...')+'</div>';
  wireReportFilter(t,()=>renderReports(t,c));
  const body=$('report-body'); const st=reportState(t);
  try{
    if(t==='overview'){
      const qs=reportRangeParams(st);
      const [sales,inv,pur]=await Promise.all([API.get('/api/reports/sales?'+qs),API.get('/api/reports/inventory?'+qs),API.get('/api/reports/purchase?'+qs)]);
      const from=sales.from||inv.from||pur.from, to=sales.to||inv.to||pur.to; setReportRangeLabel(from,to);
      return renderOverviewReport(body,{sales,inv,pur});
    }
    const data=await API.get('/api/reports/'+t+'?'+reportRangeParams(st));
    setReportRangeLabel(data.from,data.to);
    if(t==='inventory') return renderInventoryReport(body,data);
    if(t==='purchase') return renderPurchaseReport(body,data);
    return renderSalesReport(body,data);
  }catch(e){ body.innerHTML='<div class="panel section"><div class="form-error">'+esc(e.message)+'</div></div>'; }
}

function renderOverviewReport(c,d){
  const sales=d.sales||{}, inv=d.inv||{}, pur=d.pur||{};
  const salesRows=sales.activity||[], invRows=inv.movements||[], purRows=pur.activity||[];
  const salesTotal=salesRows.reduce((a,r)=>a+Number(r.total_cents||0),0);
  const purTotal=purRows.reduce((a,r)=>a+Number(r.total_cents||0),0);
  const invIn=invRows.filter(r=>Number(r.quantity)>0).reduce((a,r)=>a+Number(r.quantity||0),0);
  const invOut=invRows.filter(r=>Number(r.quantity)<0).reduce((a,r)=>a+Math.abs(Number(r.quantity||0)),0);
  c.innerHTML='<div class="stats">'+stat('Sales Orders',salesRows.length,fmtMoney(salesTotal))+stat('Inventory Movements',invRows.length,'In '+fmtQty(invIn)+' / Out '+fmtQty(invOut))+stat('Purchase Orders',purRows.length,fmtMoney(purTotal))+stat('Activity',salesRows.length+invRows.length+purRows.length,'Across all modules')+'</div>'
    +'<div class="grid-3 section-gap"><div class="panel section"><div class="content-head"><h2>Sales Trend</h2></div>'+chartCanvas('ov-sales',220)+'</div><div class="panel section"><div class="content-head"><h2>Inventory Movement</h2></div>'+chartCanvas('ov-inv',220)+'</div><div class="panel section"><div class="content-head"><h2>Purchase Spend</h2></div>'+chartCanvas('ov-pur',220)+'</div></div>'
    +'<div class="grid-3 section-gap"><div class="panel section"><div class="content-head"><h2>Sales Status</h2></div>'+chartCanvas('ov-sales-status',220)+'</div><div class="panel section"><div class="content-head"><h2>Movement Types</h2></div>'+chartCanvas('ov-inv-types',220)+'</div><div class="panel section"><div class="content-head"><h2>Purchase Status</h2></div>'+chartCanvas('ov-pur-status',220)+'</div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Recent Sales Activity</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Customer</th><th>What</th><th>Where</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>'+tbl(salesRows.slice(0,8),r=>'<tr><td>'+fmtDate(r.order_date)+'</td><td>'+esc(r.customer_name||'-')+'</td><td>'+itemsSummary(r.items)+'</td><td>'+esc(r.warehouse_name||'-')+'</td><td>'+pill(r.status)+'</td><td class="right">'+fmtMoney(r.total_cents)+'</td></tr>',6)+'</tbody></table></div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Recent Inventory Movements</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Product</th><th>Warehouse</th><th>Type</th><th class="right">Qty</th><th>User</th></tr></thead><tbody>'+tbl(invRows.slice(0,8),r=>{ const q=Number(r.quantity||0); return '<tr><td>'+fmtDate(r.created_at)+'</td><td><strong>'+esc(r.sku)+'</strong> '+esc(r.product_name||'')+'</td><td>'+esc(r.warehouse_name||'-')+'</td><td>'+pill(r.movement_type)+'</td><td class="right" style="color:'+(q<0?'var(--danger)':'var(--success)')+'">'+(q>0?'+':'')+fmtQty(q)+'</td><td>'+esc(r.user_name||'-')+'</td></tr>'; },6)+'</tbody></table></div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Recent Purchase Activity</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Supplier</th><th>What</th><th>Where</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>'+tbl(purRows.slice(0,8),r=>'<tr class="click-row" data-view-po="'+r.id+'"><td>'+fmtDate(r.order_date)+'</td><td>'+esc(r.supplier_name||'-')+'</td><td>'+itemsSummary(r.items)+'</td><td>'+esc(r.warehouse_name||'-')+'</td><td>'+pill(r.status)+'</td><td class="right">'+fmtMoney(r.total_cents)+'</td></tr>',6)+'</tbody></table></div></div>';
  c.querySelectorAll('[data-view-po]').forEach(tr=>tr.onclick=()=>openPODetail(Number(tr.dataset.viewPo)));
  makeChart('ov-sales','bar',{labels:(sales.trend||[]).map(x=>shortDay(x.day)),datasets:[{label:'Sales',data:(sales.trend||[]).map(x=>Number(x.total_cents||0)/100),backgroundColor:'rgba(15,118,110,.55)',borderColor:'#0f766e'}]});
  makeChart('ov-inv','line',{labels:(inv.trend||[]).map(x=>shortDay(x.day)),datasets:[{label:'In',data:(inv.trend||[]).map(x=>Number(x.qty_in||0)),borderColor:'#2563eb',backgroundColor:'rgba(37,99,235,.12)',fill:true,tension:.3},{label:'Out',data:(inv.trend||[]).map(x=>Number(x.qty_out||0)),borderColor:'#dc2626',backgroundColor:'rgba(220,38,38,.1)',fill:true,tension:.3}]});
  makeChart('ov-pur','line',{labels:(pur.trend||[]).map(x=>shortDay(x.day)),datasets:[{label:'Spend',data:(pur.trend||[]).map(x=>Number(x.total_cents||0)/100),borderColor:'#7c3aed',backgroundColor:'rgba(124,58,237,.12)',fill:false,tension:.3,pointRadius:3}]});
  makeChart('ov-sales-status','doughnut',{labels:(sales.statuses||[]).map(x=>x.status),datasets:[{data:(sales.statuses||[]).map(x=>Number(x.count||0)),backgroundColor:['#0f766e','#2563eb','#d97706','#dc2626','#7c3aed','#64748b']}]},{scales:{}});
  makeChart('ov-inv-types','bar',{labels:(inv.movementTypes||[]).map(x=>x.movement_type),datasets:[{label:'Count',data:(inv.movementTypes||[]).map(x=>Number(x.count||0)),backgroundColor:'rgba(37,99,235,.55)',borderColor:'#2563eb'}]},{indexAxis:'y'});
  makeChart('ov-pur-status','doughnut',{labels:(pur.statuses||[]).map(x=>x.status),datasets:[{data:(pur.statuses||[]).map(x=>Number(x.count||0)),backgroundColor:['#0f766e','#2563eb','#d97706','#dc2626','#7c3aed','#64748b']}]},{scales:{}});
}
function renderInventoryReport(c,d){
  const rows=d.movements||[], trend=d.trend||[], types=d.movementTypes||[], top=d.topProducts||[], stock=d.stock||[];
  const inTotal=rows.filter(r=>Number(r.quantity)>0).reduce((a,r)=>a+Number(r.quantity||0),0);
  const outTotal=rows.filter(r=>Number(r.quantity)<0).reduce((a,r)=>a+Math.abs(Number(r.quantity||0)),0);
  c.innerHTML='<div class="stats">'+stat('Movements',rows.length,'In selected period')+stat('Qty In',fmtQty(inTotal),'Received/positive')+stat('Qty Out',fmtQty(outTotal),'Issued/negative')+stat('Products Tracked',stock.filter(s=>s.track_inventory!==false).length,'Inventory products')+'</div>'
    +'<div class="grid-2 section-gap"><div class="panel section"><div class="content-head"><h2>Stock Movement Trend</h2></div>'+chartCanvas('inv-trend')+'</div><div class="panel section"><div class="content-head"><h2>Movement Types</h2></div>'+chartCanvas('inv-types')+'</div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Top Moved Products</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Product</th><th class="right">Qty In</th><th class="right">Qty Out</th><th class="right">Movements</th></tr></thead><tbody>'+tbl(top,r=>'<tr><td><strong>'+esc(r.sku)+'</strong><div class="muted">'+esc(r.product_name)+'</div></td><td class="right">'+fmtQty(r.qty_in)+'</td><td class="right">'+fmtQty(r.qty_out)+'</td><td class="right">'+esc(r.movement_count)+'</td></tr>',4)+'</tbody></table></div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Movement History</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Product</th><th>Warehouse</th><th>Type</th><th class="right">Qty</th><th>Reference</th><th>User</th><th>Notes</th></tr></thead><tbody>'+tbl(rows,r=>{ const q=Number(r.quantity||0); return '<tr><td>'+fmtDate(r.created_at)+'</td><td><strong>'+esc(r.sku)+'</strong><div class="muted">'+esc(r.product_name)+'</div></td><td>'+esc(r.warehouse_name||'-')+'</td><td>'+pill(r.movement_type)+'</td><td class="right" style="color:'+(q<0?'var(--danger)':'var(--success)')+'">'+(q>0?'+':'')+fmtQty(q)+'</td><td>'+esc([r.reference_type,r.reference_id].filter(Boolean).join(' #')||'-')+'</td><td>'+esc(r.user_name||'-')+'</td><td>'+esc(r.notes||r.reason_code||'-')+'</td></tr>'; },8)+'</tbody></table></div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Stock Snapshot</h2></div>'+stockTable(stock).replace('<div class="panel section"><div class="content-head"><h2>Stock Levels</h2></div>','').replace(/<\/div>$/,'')+'</div>';
  makeChart('inv-trend','line',{labels:trend.map(x=>shortDay(x.day)),datasets:[{label:'Qty In',data:trend.map(x=>Number(x.qty_in||0)),borderColor:'#0f766e',backgroundColor:'rgba(15,118,110,.12)',tension:.3},{label:'Qty Out',data:trend.map(x=>Number(x.qty_out||0)),borderColor:'#dc2626',backgroundColor:'rgba(220,38,38,.08)',tension:.3},{label:'Adjusted',data:trend.map(x=>Number(x.qty_adjusted||0)),borderColor:'#d97706',backgroundColor:'rgba(217,119,6,.08)',tension:.3}]});
  makeChart('inv-types','doughnut',{labels:types.map(x=>x.movement_type),datasets:[{data:types.map(x=>Number(x.count||0)),backgroundColor:['#0f766e','#2563eb','#d97706','#dc2626','#7c3aed','#64748b','#0891b2','#65a30d']}]},{scales:{}});
  bindStockToggles(c);
}

function renderSalesReport(c,d){
  const rows=d.activity||[], trend=d.trend||[], topC=d.topCustomers||[], topP=d.topProducts||[], statuses=d.statuses||[];
  const total=rows.reduce((a,r)=>a+Number(r.total_cents||0),0);
  c.innerHTML='<div class="stats">'+stat('Orders',rows.length,'In selected period')+stat('Sales Total',fmtMoney(total),'Order totals')+stat('Customers',topC.length,'Top active')+stat('Products Sold',topP.length,'Top products')+'</div>'
    +'<div class="grid-2 section-gap"><div class="panel section"><div class="content-head"><h2>Sales Trend</h2></div>'+chartCanvas('sales-trend')+'</div><div class="panel section"><div class="content-head"><h2>Order Status</h2></div>'+chartCanvas('sales-status')+'</div></div>'
    +'<div class="grid-2 section-gap"><div class="panel section"><div class="content-head"><h2>Top Customers</h2></div>'+chartCanvas('sales-customers')+'</div><div class="panel section"><div class="content-head"><h2>Top Products</h2></div>'+chartCanvas('sales-products')+'</div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Sales Activity</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Customer</th><th>What was sold</th><th>Where</th><th>References</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>'+tbl(rows,r=>'<tr><td>'+fmtDate(r.order_date)+'</td><td><strong>'+esc(r.customer_name||'-')+'</strong><div class="muted">'+esc(r.created_by_name||'')+'</div></td><td>'+itemsSummary(r.items)+'</td><td><div><strong>Warehouse:</strong> '+esc(r.warehouse_name||'-')+'</div><div class="muted"><strong>Ship:</strong> '+esc(r.shipping_address||'-')+'</div><div class="muted"><strong>Bill:</strong> '+esc(r.billing_address||'-')+'</div></td><td><div><code>'+esc(r.order_number)+'</code></div><div class="muted">'+esc(r.invoice_numbers||'')+'</div><div class="muted">'+esc(r.delivery_numbers||'')+'</div></td><td>'+pill(r.status)+'</td><td class="right">'+fmtMoney(r.total_cents)+'</td></tr>',7)+'</tbody></table></div></div>';
  makeChart('sales-trend','bar',{labels:trend.map(x=>shortDay(x.day)),datasets:[{label:'Sales',data:trend.map(x=>Number(x.total_cents||0)/100),backgroundColor:'rgba(15,118,110,.55)',borderColor:'#0f766e'},{label:'Paid',data:trend.map(x=>Number(x.paid_cents||0)/100),backgroundColor:'rgba(37,99,235,.45)',borderColor:'#2563eb'}]});
  makeChart('sales-status','doughnut',{labels:statuses.map(x=>x.status),datasets:[{data:statuses.map(x=>Number(x.count||0)),backgroundColor:['#0f766e','#2563eb','#d97706','#dc2626','#7c3aed','#64748b']}]},{scales:{}});
  makeChart('sales-customers','bar',{labels:topC.map(x=>x.customer_name),datasets:[{label:'Total',data:topC.map(x=>Number(x.total_cents||0)/100),backgroundColor:'rgba(15,118,110,.55)'}]},{indexAxis:'y'});
  makeChart('sales-products','bar',{labels:topP.map(x=>x.sku||x.product_name),datasets:[{label:'Qty',data:topP.map(x=>Number(x.qty||0)),backgroundColor:'rgba(217,119,6,.55)'}]},{indexAxis:'y'});
}

function renderPurchaseReport(c,d){
  const rows=d.activity||[], trend=d.trend||[], topS=d.topSuppliers||[], topP=d.topProducts||[], statuses=d.statuses||[];
  const total=rows.reduce((a,r)=>a+Number(r.total_cents||0),0);
  c.innerHTML='<div class="stats">'+stat('Purchase Orders',rows.length,'In selected period')+stat('Spend Total',fmtMoney(total),'PO totals')+stat('Suppliers',topS.length,'Top suppliers')+stat('Products Bought',topP.length,'Top products')+'</div>'
    +'<div class="grid-2 section-gap"><div class="panel section"><div class="content-head"><h2>Purchase Spend Trend</h2></div>'+chartCanvas('pur-trend')+'</div><div class="panel section"><div class="content-head"><h2>PO Status</h2></div>'+chartCanvas('pur-status')+'</div></div>'
    +'<div class="grid-2 section-gap"><div class="panel section"><div class="content-head"><h2>Top Suppliers</h2></div>'+chartCanvas('pur-suppliers')+'</div><div class="panel section"><div class="content-head"><h2>Top Products</h2></div>'+chartCanvas('pur-products')+'</div></div>'
    +'<div class="panel section"><div class="content-head"><h2>Purchase Activity</h2></div><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Supplier</th><th>What was bought</th><th>Where</th><th>References</th><th>Status</th><th class="right">Total</th></tr></thead><tbody>'+tbl(rows,r=>'<tr class="click-row" data-view-po="'+r.id+'"><td>'+fmtDate(r.order_date)+'</td><td><strong>'+esc(r.supplier_name||'-')+'</strong><div class="muted">'+esc(r.created_by_name||'')+'</div></td><td>'+itemsSummary((r.items||[]).map(i=>({...i,quantity:i.quantity})))+'</td><td><div><strong>Warehouse:</strong> '+esc(r.warehouse_name||'-')+'</div><div class="muted"><strong>Supplier:</strong> '+esc(r.supplier_address||'-')+'</div></td><td><div><code>'+esc(r.po_number)+'</code></div><div class="muted">'+esc(r.grn_numbers||'')+'</div></td><td>'+pill(r.status)+'</td><td class="right">'+fmtMoney(r.total_cents)+'</td></tr>',7)+'</tbody></table></div></div>';
  c.querySelectorAll('[data-view-po]').forEach(tr=>tr.onclick=()=>openPODetail(Number(tr.dataset.viewPo)));
  makeChart('pur-trend','bar',{labels:trend.map(x=>shortDay(x.day)),datasets:[{label:'Spend',data:trend.map(x=>Number(x.total_cents||0)/100),backgroundColor:'rgba(37,99,235,.5)',borderColor:'#2563eb'}]});
  makeChart('pur-status','doughnut',{labels:statuses.map(x=>x.status),datasets:[{data:statuses.map(x=>Number(x.count||0)),backgroundColor:['#0f766e','#2563eb','#d97706','#dc2626','#7c3aed','#64748b']}]},{scales:{}});
  makeChart('pur-suppliers','bar',{labels:topS.map(x=>x.supplier_name),datasets:[{label:'Total',data:topS.map(x=>Number(x.total_cents||0)/100),backgroundColor:'rgba(37,99,235,.55)'}]},{indexAxis:'y'});
  makeChart('pur-products','bar',{labels:topP.map(x=>x.sku||x.product_name),datasets:[{label:'Qty',data:topP.map(x=>Number(x.qty||0)),backgroundColor:'rgba(124,58,237,.5)'}]},{indexAxis:'y'});
}
async function renderSettings(tab){
  const t=tab==='users'?'users':'company';
  S.route={name:'settings',module:null,tab:t};
  $('settings-title').textContent=t==='users'?'User Management':'Company Settings';
  $('settings-nav').innerHTML=[{k:'company',l:'Company Settings',i:'building-2'},{k:'users',l:'User Management',i:'users'}].map(x=>'<button class="nav-item '+(x.k===t?'active':'')+'" data-stab="'+x.k+'">'+icon(x.i)+'<span>'+x.l+'</span></button>').join('');
  $('settings-nav').querySelectorAll('[data-stab]').forEach(b=>b.onclick=()=>renderSettings(b.dataset.stab));
  const c=$('settings-content'); c.innerHTML=loadingBlock('Loading settings...'); icons();
  try{
    if(t==='company') return await settingsCompany(c);
    return await settingsUsers(c);
  }catch(e){ c.innerHTML='<div class="panel section"><div class="form-error">'+esc(e.message)+'</div></div>'; icons(); }
}
async function settingsCompany(c){
  const r=await API.get('/api/company').catch(()=>({company:S.company||{}})); const co=r.company||S.company||{};
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Company</h2></div><form id="co-f" class="form-grid"><label class="field"><span>Name</span><input name="name" value="'+esc(co.name||'')+'"></label><label class="field"><span>Currency</span><select name="currency">'+currencyOptions(co.currency||S.company?.currency||'USD')+'</select></label><label class="field"><span>Quote validity (days)</span><input name="quote_validity_days" type="number" min="0" max="3650" step="1" value="'+esc(co.quote_validity_days??30)+'"></label><label class="field"><span>Invoice due (days)</span><input name="invoice_due_days" type="number" min="0" max="3650" step="1" value="'+esc(co.invoice_due_days??30)+'"></label><label class="field full"><span>Address</span><textarea name="address" rows="2">'+esc(co.address||'')+'</textarea></label><div class="full"><button class="btn btn-primary">Save Company</button></div></form></div>';
  bindNumericInputs(c);
  const f=$('co-f'); if(f) f.onsubmit=async e=>{e.preventDefault(); const btn=f.querySelector('button'); const fd=new FormData(f); setBusy(btn,true,'Saving...'); try{ const res=await API.put('/api/company',{name:fd.get('name'),currency:fd.get('currency'),address:fd.get('address'),quote_validity_days:parseInt(String(fd.get('quote_validity_days')||'30').replace(/,/g,''),10),invoice_due_days:parseInt(String(fd.get('invoice_due_days')||'30').replace(/,/g,''),10)}); S.company=res.company||{...S.company,...res.company}; toast('Company updated'); renderSettings('company'); }catch(err){toast(err.message,1)} finally{ setBusy(btn,false); } };
}
async function settingsUsers(c){
  const r=await API.get('/api/users').catch(()=>({users:[]})); const rows=r.users||[];
  $('module-head-actions').innerHTML='';
  c.innerHTML='<div class="panel section"><div class="content-head"><h2>Users</h2><button class="btn btn-primary" id="add-user">'+icon('plus')+'New User</button></div><div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th></tr></thead><tbody>'+tbl(rows,u=>'<tr><td><strong>'+esc(u.full_name||u.fullName||'')+'</strong></td><td>'+esc(u.email||'')+'</td><td>'+esc(u.role||'-')+'</td><td>'+pill(u.is_active===false?'Inactive':'Active')+'</td></tr>',4)+'</tbody></table></div></div>';
  const b=$('add-user'); if(b) b.onclick=()=>{ modal('New User','<form id="u-f" class="form-grid"><label class="field"><span>Full name</span><input name="fullName" required></label><label class="field"><span>Email</span><input name="email" type="email" required></label><label class="field"><span>Password</span><input name="password" type="password" required></label><label class="field"><span>Role</span><select name="role"><option>Admin</option><option>Sales</option><option>Inventory</option><option>Purchase</option><option>Finance</option></select></label><div class="full"><button class="btn btn-primary">Create User</button></div></form>'); setTimeout(()=>{ const f=$('u-f'); if(f) f.onsubmit=async e=>{e.preventDefault(); const btn=f.querySelector('button'); const fd=new FormData(f); setBusy(btn,true,'Creating...'); try{ await API.post('/api/users',Object.fromEntries(fd.entries())); closeModal(); toast('User created'); renderSettings('users'); }catch(err){toast(err.message,1)} finally{ setBusy(btn,false); } }; },0); };
}

boot();
