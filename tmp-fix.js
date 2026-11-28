require('dotenv').config(); const {Pool}=require('pg');
const p=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false}});
(async()=>{
  const tables=['carrier_shipments','company_settings','customers','pricelists','purchase_orders','sales_invoices','sales_orders','sales_payments','sales_quotes'];
  const out=[];
  for(const t of tables){
    const r=await p.query(`UPDATE ${t} SET currency='NGN' WHERE currency IS DISTINCT FROM 'NGN' RETURNING id`);
    out.push({table:t,updated:r.rowCount});
  }
  console.log(out); process.exit(0);
})().catch(e=>{console.error(e.message); process.exit(1)});
