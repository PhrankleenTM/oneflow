const http=require('http');
async function j(method,path,body,token){
  const r=await fetch('http://localhost:3000'+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  const t=await r.text(); let d; try{d=JSON.parse(t)}catch{d=t}
  console.log(method,path,r.status, r.status>=400?JSON.stringify(d).slice(0,200):'ok');
  return d;
}
(async()=>{
  const login=await j('POST','/api/auth/login',{email:'admin@oneflow.local',password:'Admin123!'});
  const tok=login.token;
  await j('GET','/api/company',null,tok);
  await j('GET','/api/users',null,tok);
  await j('GET','/api/inventory/warehouses',null,tok);
  await j('GET','/api/inventory/products',null,tok);
  await j('GET','/api/inventory/stock',null,tok);
  await j('GET','/api/sales/summary',null,tok);
  await j('GET','/api/sales/customers',null,tok);
  await j('GET','/api/sales/pricelists',null,tok);
  await j('GET','/api/sales/quotes',null,tok);
  await j('GET','/api/sales/orders',null,tok);
  await j('GET','/api/sales/deliveries',null,tok);
  await j('GET','/api/sales/invoices',null,tok);
  await j('GET','/api/sales/payments',null,tok);
  await j('GET','/api/sales/rmas',null,tok);
  await j('GET','/api/sales/credit-notes',null,tok);
})().catch(e=>console.error(e));

