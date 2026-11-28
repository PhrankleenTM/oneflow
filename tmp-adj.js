const base='http://localhost:3000';
async function j(path, opts={}){ const r=await fetch(base+path,{...opts, headers:{'Content-Type':'application/json', ...(opts.headers||{})}}); const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t} if(!r.ok) throw new Error(path+' '+r.status+' '+t); return d; }
(async()=>{
  const login=await j('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@oneflow.local',password:'Admin123!'})});
  const h={Authorization:'Bearer '+login.token};
  const ps=await j('/api/inventory/products',{headers:h}); const p=ps.products.find(x=>x.sku==='FG-100');
  const wh=await j('/api/inventory/warehouses',{headers:h}); const w=wh.warehouses[0];
  const adj=await j('/api/inventory/adjustments',{method:'POST',headers:h,body:JSON.stringify({productId:p.id,warehouseId:w.id,quantity:10,direction:'increase',reasonCode:'Seed'})});
  console.log(adj.stock?.on_hand ?? adj);
})().catch(e=>{console.error(e.message); process.exit(1)});

