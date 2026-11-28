const base='http://localhost:3000';
async function j(path, opts={}){
  const r=await fetch(base+path,{...opts, headers:{'Content-Type':'application/json', ...(opts.headers||{})}});
  const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t}
  if(!r.ok) throw new Error(path+' '+r.status+' '+t);
  return d;
}
(async()=>{
  const login=await j('/api/auth/login',{method:'POST',body:JSON.stringify({email:'admin@oneflow.local',password:'Admin123!'})});
  const h={Authorization:'Bearer '+login.token};
  const wh=await j('/api/inventory/warehouses',{headers:h});
  const warehouseId=wh.warehouses[0].id;
  let p;
  try{ p=await j('/api/inventory/products',{method:'POST',headers:h,body:JSON.stringify({sku:'FG-100',name:'Widget A',type:'Finished Good',avgCostCents:500,canBeSold:true,trackInventory:true})}); }
  catch(e){ if(String(e).includes('409')){ const ps=await j('/api/inventory/products',{headers:h}); p={product:ps.products.find(x=>x.sku==='FG-100')}; } else throw e; }
  const c=await j('/api/sales/customers',{method:'POST',headers:h,body:JSON.stringify({name:'Acme Inc',email:'buyer@acme.test',creditLimitCents:1000000})});
  const q=await j('/api/sales/quotes',{method:'POST',headers:h,body:JSON.stringify({customerId:c.customer.id,lines:[{productId:p.product.id,quantity:2,unitPriceCents:1200,taxPercent:0}]})});
  await j('/api/sales/quotes/'+q.quote.id+'/status',{method:'POST',headers:h,body:JSON.stringify({status:'Accepted'})});
  const soConv=await j('/api/sales/quotes/'+q.quote.id+'/convert',{method:'POST',headers:h,body:JSON.stringify({})});
  const so=await j('/api/sales/orders',{method:'POST',headers:h,body:JSON.stringify({customerId:c.customer.id,warehouseId,lines:[{productId:p.product.id,quantity:2,unitPriceCents:1200}]})});
  await j('/api/sales/orders/'+so.order.id+'/confirm',{method:'POST',headers:h,body:JSON.stringify({})});
  const det=await j('/api/sales/orders/'+so.order.id,{headers:h});
  const dn=await j('/api/sales/deliveries',{method:'POST',headers:h,body:JSON.stringify({salesOrderId:so.order.id,lines:det.lines.map(l=>({salesOrderLineId:l.id,quantity:Number(l.quantity)}))})});
  await j('/api/sales/deliveries/'+dn.delivery.id+'/post',{method:'POST',headers:h,body:JSON.stringify({})});
  const inv=await j('/api/sales/invoices',{method:'POST',headers:h,body:JSON.stringify({salesOrderId:so.order.id,invoiceAllDelivered:true})});
  await j('/api/sales/invoices/'+inv.invoice.id+'/post',{method:'POST',headers:h,body:JSON.stringify({})});
  await j('/api/sales/payments',{method:'POST',headers:h,body:JSON.stringify({customerId:c.customer.id,invoiceId:inv.invoice.id,amountCents:inv.invoice.total_cents,method:'Cash'})});
  const sum=await j('/api/sales/summary',{headers:h});
  console.log(JSON.stringify({ok:true,quote:q.quote.quote_number,convertedSO:soConv.salesOrder.order_number,so:so.order.order_number,delivery:dn.delivery.delivery_number,invoice:inv.invoice.invoice_number,summary:sum.summary}));
})().catch(e=>{console.error(e.stack||e.message); process.exit(1)});

