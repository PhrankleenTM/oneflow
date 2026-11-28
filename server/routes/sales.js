const express = require("express");
const router = express.Router();
const { query, withTransaction } = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { logAudit, recordStatus } = require("../utils/audit");
const { nextDocumentNumber } = require("../utils/documents");
const { generateDocPdf } = require("../services/pdf");
const { postMovement, adjustReservation, roundQty } = require("../services/stock");

function bad(msg,status=400){ const e=new Error(msg); e.status=status; return e; }
function money(v){ return Math.round(Number(v)||0); }
function num(v,d=0){ const n=Number(v); return Number.isFinite(n)?n:d; }
function calcLines(lines){ let subtotal=0,discount=0,tax=0; const out=[];
  for(const l of (lines||[])){
    const qty=num(l.quantity); const unit=money(l.unitPriceCents); const discPct=num(l.discountPercent); const taxPct=num(l.taxPercent);
    if(!l.productId||qty<=0||unit<0) throw bad('Invalid line item');
    const gross=money(qty*unit); const disc=money(gross*discPct/100); const net=gross-disc; const t=money(net*taxPct/100);
    subtotal+=gross; discount+=disc; tax+=t; out.push({...l,qty,unit,discPct,taxPct,lineSubtotal:gross,lineDiscount:disc,lineTax:t,lineTotal:net+t});
  }
  if(!out.length) throw bad('At least one line required');
  return {lines:out,subtotal,discount,tax,total:subtotal-discount+tax};
}

async function loadOrder(c, companyId, id){
  const o=await c.query(`SELECT so.*, c.name customer_name, w.name warehouse_name FROM sales_orders so JOIN customers c ON c.id=so.customer_id LEFT JOIN warehouses w ON w.id=so.warehouse_id WHERE so.company_id=$1 AND so.id=$2`,[companyId,id]);
  if(!o.rows[0]) throw bad('Sales order not found',404);
  const lines=await c.query(`SELECT sol.*, p.name product_name, p.sku, p.track_inventory FROM sales_order_lines sol JOIN products p ON p.id=sol.product_id WHERE sol.company_id=$1 AND sol.sales_order_id=$2 ORDER BY sol.id`,[companyId,id]);
  return {...o.rows[0], lines:lines.rows};
}

router.get('/summary', requireAuth, async (req,res,next)=>{ try{
  const cid=req.auth.companyId;
  const [q,o,d,inv,rec,po]=await Promise.all([
    query('SELECT COUNT(*)::int c FROM sales_quotes WHERE company_id=$1',[cid]),
    query("SELECT COUNT(*)::int c FROM sales_orders WHERE company_id=$1 AND status NOT IN ('Closed','Cancelled')",[cid]),
    query("SELECT COUNT(*)::int c FROM delivery_notes WHERE company_id=$1 AND status='Posted'",[cid]),
    query("SELECT COALESCE(SUM(balance_due_cents),0)::bigint t, COUNT(*) FILTER (WHERE balance_due_cents>0)::int c FROM sales_invoices WHERE company_id=$1 AND status NOT IN ('Void')",[cid]),
    query("SELECT COALESCE(SUM(amount_cents),0)::bigint t FROM sales_payments WHERE company_id=$1",[cid]).catch(()=>({rows:[{t:0}]})),
    query("SELECT COUNT(*)::int c FROM purchase_orders WHERE company_id=$1 AND status IN ('Draft','Confirmed','Partially Received')",[cid]).catch(()=>({rows:[{c:0}] })),
  ]);
  res.json({quotesTotal:q.rows[0].c,ordersOpen:o.rows[0].c,deliveriesToInvoice:d.rows[0].c,receivablesCents:Number(inv.rows[0].t),openInvoices:inv.rows[0].c,paymentsTotalCents:Number(rec.rows[0].t),openPurchaseOrders:po.rows[0].c});
}catch(e){next(e);}});

router.get('/customers', requireAuth, async (req,res,next)=>{ try{ const r=await query('SELECT * FROM customers WHERE company_id=$1 ORDER BY name',[req.auth.companyId]); res.json({customers:r.rows}); }catch(e){next(e);} });
router.post('/customers', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const b=req.body||{}; if(!String(b.name||'').trim()) throw bad('Name required');
  const name=String(b.name||'').trim(), email=String(b.email||'').trim().toLowerCase(), phone=String(b.phone||'').replace(/\s+/g,'').trim();
  const dup=await query(`SELECT id,name,email,phone FROM customers WHERE company_id=$1 AND deleted_at IS NULL AND (
    lower(name)=lower($2)
    OR ($3<>'' AND lower(email)=$3)
    OR ($4<>'' AND regexp_replace(coalesce(phone,''),'\\s+','','g')=$4)
  ) LIMIT 1`,[req.auth.companyId,name,email,phone]);
  if(dup.rows[0]) throw bad('Customer with same name, email, or phone already exists',409);
  const r=await query(`INSERT INTO customers (company_id,name,email,phone,billing_address,shipping_address,payment_terms,credit_limit_cents,is_active)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[req.auth.companyId,name,String(b.email||'').trim(),String(b.phone||'').trim(),b.billingAddress||b.address||'',b.shippingAddress||'',b.paymentTerms||'Due on receipt',money(b.creditLimitCents),b.isActive!==false]);
  res.status(201).json({customer:r.rows[0]});
}catch(e){next(e);}});
router.put('/customers/:id', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid customer id');
  const b=req.body||{}; if(!String(b.name||'').trim()) throw bad('Name required');
  const r=await query(`UPDATE customers SET name=$3,email=$4,phone=$5,billing_address=$6,shipping_address=$7,payment_terms=$8,credit_limit_cents=$9,is_active=$10,updated_at=NOW()
    WHERE company_id=$1 AND id=$2 RETURNING *`,[req.auth.companyId,id,String(b.name).trim(),b.email||'',b.phone||'',b.billingAddress||b.address||'',b.shippingAddress||'',b.paymentTerms||'Due on receipt',money(b.creditLimitCents),b.isActive!==false]);
  if(!r.rows[0]) throw bad('Customer not found',404);
  res.json({customer:r.rows[0]});
}catch(e){next(e);}});
router.delete('/customers/:id', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid customer id');
  try{
    const r=await query('DELETE FROM customers WHERE company_id=$1 AND id=$2 RETURNING id',[req.auth.companyId,id]);
    if(!r.rows[0]) throw bad('Customer not found',404);
    res.json({ok:true});
  }catch(err){
    if(err.code==='23503') throw bad('Customer has linked records and cannot be deleted. Deactivate instead.',409);
    throw err;
  }
}catch(e){next(e);}});

router.get('/pricelists', requireAuth, async (req,res,next)=>{ try{ const r=await query('SELECT * FROM pricelists WHERE company_id=$1 ORDER BY name',[req.auth.companyId]); res.json({pricelists:r.rows}); }catch(e){next(e);} });
router.post('/pricelists', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const b=req.body||{}; if(!String(b.name||'').trim()) throw bad('Name required');
  const r=await query(`INSERT INTO pricelists (company_id,name,currency,is_active) VALUES ($1,$2,$3,$4) RETURNING *`,[req.auth.companyId,String(b.name).trim(),b.currency||'USD',b.isActive!==false]);
  res.status(201).json({pricelist:r.rows[0]});
}catch(e){next(e);}});

async function insertDocLines(c, companyId, table, fk, docId, lines){
  for(const l of lines){ await c.query(`INSERT INTO ${table} (company_id,${fk},product_id,description,quantity,unit_price_cents,discount_percent,tax_percent,line_subtotal_cents,line_discount_cents,line_tax_cents,line_total_cents)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[companyId,docId,l.productId,l.description||'',l.qty,l.unit,l.discPct,l.taxPct,l.lineSubtotal,l.lineDiscount,l.lineTax,l.lineTotal]); }
}

router.get('/quotes', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT q.*, c.name customer_name FROM sales_quotes q JOIN customers c ON c.id=q.customer_id WHERE q.company_id=$1 ORDER BY q.created_at DESC, q.id DESC LIMIT 200`,[req.auth.companyId]); res.json({quotes:r.rows});
}catch(e){next(e);}});
router.get('/quotes/:id', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid quote id');
  const data=await withTransaction(async c=>{
    const q=await c.query('SELECT q.*, c.name customer_name, c.email customer_email, c.phone customer_phone, c.billing_address customer_billing_address FROM sales_quotes q JOIN customers c ON c.id=q.customer_id WHERE q.company_id=$1 AND q.id=$2',[req.auth.companyId,id]);
    if(!q.rows[0]) throw bad('Quote not found',404);
    const quote=q.rows[0];
    const [lines,orders,history,audit]=await Promise.all([
      c.query('SELECT ql.*, p.sku, p.name product_name FROM sales_quote_lines ql JOIN products p ON p.id=ql.product_id WHERE ql.company_id=$1 AND ql.quote_id=$2 ORDER BY ql.id',[req.auth.companyId,id]),
      c.query('SELECT id,order_number,status,order_date,total_cents FROM sales_orders WHERE company_id=$1 AND quote_id=$2 ORDER BY created_at DESC, id DESC',[req.auth.companyId,id]),
      c.query("SELECT id,from_status,to_status,reason,metadata,changed_by,changed_at FROM document_status_history WHERE company_id=$1 AND entity_type='sales_quote' AND entity_id=$2 ORDER BY changed_at ASC, id ASC",[req.auth.companyId,String(id)]),
      c.query("SELECT al.id,al.action,al.old_values,al.new_values,al.metadata,al.created_at,u.name user_name FROM audit_logs al LEFT JOIN users u ON u.id=al.user_id WHERE al.company_id=$1 AND al.entity_type='sales_quote' AND al.entity_id=$2 ORDER BY al.created_at ASC, al.id ASC",[req.auth.companyId,String(id)]),
    ]);
    return {...quote, lines:lines.rows, orders:orders.rows, history:history.rows, audit:audit.rows};
  });
  res.json({quote:data});
}catch(e){next(e);}});

router.get('/quotes/:id/pdf', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid quote id');
  const {doc,company}=await withTransaction(async c=>{
    const q=await c.query('SELECT q.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address customer_billing_address FROM sales_quotes q JOIN customers c ON c.id=q.customer_id WHERE q.company_id=$1 AND q.id=$2',[req.auth.companyId,id]);
    if(!q.rows[0]) throw bad('Quote not found',404);
    const lines=await c.query('SELECT ql.*, p.sku,p.name product_name FROM sales_quote_lines ql JOIN products p ON p.id=ql.product_id WHERE ql.company_id=$1 AND ql.quote_id=$2 ORDER BY ql.id',[req.auth.companyId,id]);
    const co=await c.query('SELECT * FROM company_settings WHERE id=$1',[req.auth.companyId]);
    return {doc:{...q.rows[0], lines:lines.rows}, company:co.rows[0]||{}};
  });
  await generateDocPdf({type:'quote',company,doc,res});
}catch(e){next(e);}});
router.post('/quotes', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const b=req.body||{}; const customerId=Number(b.customerId); if(!customerId) throw bad('Customer required');
  const calc=calcLines(b.lines);
  const q=await withTransaction(async c=>{
    const cust=await c.query('SELECT id FROM customers WHERE id=$1 AND company_id=$2',[customerId,req.auth.companyId]); if(!cust.rows[0]) throw bad('Customer not found',404);
    for(const l of calc.lines){ const p=await c.query('SELECT id,name FROM products WHERE id=$1 AND company_id=$2',[Number(l.productId),req.auth.companyId]); if(!p.rows[0]) throw bad('Product not found',404); l.description=l.description||p.rows[0].name; }
    const number=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'SQ'});
    const qr=await c.query(`INSERT INTO sales_quotes (company_id,quote_number,customer_id,status,quote_date,expiry_date,currency,notes,subtotal_cents,discount_cents,tax_cents,total_cents,created_by)
      VALUES ($1,$2,$3,'Draft',COALESCE($4::date,CURRENT_DATE),$5::date,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,[req.auth.companyId,number,customerId,b.quoteDate||null,b.expiryDate||null,b.currency||'USD',b.notes||'',calc.subtotal,calc.discount,calc.tax,calc.total,req.auth.userId]);
    await insertDocLines(c,req.auth.companyId,'sales_quote_lines','quote_id',qr.rows[0].id,calc.lines);
    return qr.rows[0];
  }); res.status(201).json({quote:q});
}catch(e){next(e);}});
router.post('/quotes/:id/status', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); const status=String(req.body?.status||''); const allowed=['Draft','Sent','Accepted','Rejected','Expired'];
  if(!allowed.includes(status)) throw bad('Invalid status');
  const r=await query('UPDATE sales_quotes SET status=$1,updated_at=NOW() WHERE company_id=$2 AND id=$3 RETURNING *',[status,req.auth.companyId,id]);
  if(!r.rows[0]) throw bad('Quote not found',404); res.json({quote:r.rows[0]});
}catch(e){next(e);}});
router.put('/quotes/:id', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid quote id');
  const b=req.body||{}; const customerId=Number(b.customerId); if(!customerId) throw bad('Customer required');
  const calc=calcLines(b.lines);
  const out=await withTransaction(async c=>{
    const existing=await c.query('SELECT * FROM sales_quotes WHERE company_id=$1 AND id=$2 FOR UPDATE',[req.auth.companyId,id]);
    if(!existing.rows[0]) throw bad('Quote not found',404);
    const before=existing.rows[0];
    if(before.status==='Converted') throw bad('Converted quotes cannot be edited. Revert the sales order to quotation first.',409);
    const cust=await c.query('SELECT id FROM customers WHERE id=$1 AND company_id=$2',[customerId,req.auth.companyId]); if(!cust.rows[0]) throw bad('Customer not found',404);
    for(const l of calc.lines){ const p=await c.query('SELECT id,name FROM products WHERE id=$1 AND company_id=$2',[Number(l.productId),req.auth.companyId]); if(!p.rows[0]) throw bad('Product not found',404); l.description=l.description||p.rows[0].name; }
    const qr=await c.query(`UPDATE sales_quotes SET customer_id=$3,quote_date=COALESCE($4::date,quote_date),expiry_date=$5::date,currency=$6,notes=$7,subtotal_cents=$8,discount_cents=$9,tax_cents=$10,total_cents=$11,updated_at=NOW()
      WHERE company_id=$1 AND id=$2 RETURNING *`,[req.auth.companyId,id,customerId,b.quoteDate||null,b.expiryDate||null,b.currency||before.currency||'USD',b.notes||'',calc.subtotal,calc.discount,calc.tax,calc.total]);
    await c.query('DELETE FROM sales_quote_lines WHERE company_id=$1 AND quote_id=$2',[req.auth.companyId,id]);
    await insertDocLines(c,req.auth.companyId,'sales_quote_lines','quote_id',id,calc.lines);
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_quote',entityId:id,action:'update',oldValues:{customer_id:before.customer_id,status:before.status,total_cents:before.total_cents,currency:before.currency,notes:before.notes},newValues:{customer_id:customerId,status:qr.rows[0].status,total_cents:calc.total,currency:qr.rows[0].currency,notes:qr.rows[0].notes,lineCount:calc.lines.length},client:c});
    return qr.rows[0];
  });
  res.json({quote:out});
}catch(e){next(e);}});
router.post('/quotes/:id/convert', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id);
  const out=await withTransaction(async c=>{
    const q=await c.query('SELECT * FROM sales_quotes WHERE company_id=$1 AND id=$2',[req.auth.companyId,id]); if(!q.rows[0]) throw bad('Quote not found',404);
    const quote=q.rows[0]; if(quote.status==='Converted') throw bad('Quote already converted');
    const lines=await c.query('SELECT * FROM sales_quote_lines WHERE company_id=$1 AND quote_id=$2',[req.auth.companyId,id]);
    const existing=await c.query("SELECT * FROM sales_orders WHERE company_id=$1 AND quote_id=$2 AND status!='Cancelled' ORDER BY id DESC LIMIT 1 FOR UPDATE",[req.auth.companyId,id]);
    let soRow;
    if(existing.rows[0]){
      const ex=existing.rows[0];
      if(ex.status!=='Quotation') throw bad('Quote already has an active sales order',409);
      await c.query("UPDATE sales_reservations SET status='Released',updated_at=NOW() WHERE company_id=$1 AND sales_order_id=$2 AND status='Active'",[req.auth.companyId,ex.id]);
      await c.query('DELETE FROM sales_order_lines WHERE company_id=$1 AND sales_order_id=$2',[req.auth.companyId,ex.id]);
      for(const l of lines.rows){ await c.query(`INSERT INTO sales_order_lines (company_id,sales_order_id,product_id,description,quantity,unit_price_cents,discount_percent,tax_percent,line_subtotal_cents,line_discount_cents,line_tax_cents,line_total_cents)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[req.auth.companyId,ex.id,l.product_id,l.description,l.quantity,l.unit_price_cents,l.discount_percent,l.tax_percent,l.line_subtotal_cents,l.line_discount_cents,l.line_tax_cents,l.line_total_cents]); }
      const up=await c.query(`UPDATE sales_orders SET customer_id=$1,currency=$2,notes=$3,subtotal_cents=$4,discount_cents=$5,tax_cents=$6,total_cents=$7,status='Draft',updated_at=NOW() WHERE company_id=$8 AND id=$9 RETURNING *`,[quote.customer_id,quote.currency,quote.notes||'',quote.subtotal_cents,quote.discount_cents,quote.tax_cents,quote.total_cents,req.auth.companyId,ex.id]);
      soRow=up.rows[0];
      await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_order',entityId:ex.id,fromStatus:'Quotation',toStatus:'Draft',userId:req.auth.userId,reason:'Converted from quote '+quote.quote_number,metadata:{quoteId:quote.id,quoteNumber:quote.quote_number}});
      await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_order',entityId:ex.id,action:'convert_from_quote',oldValues:{status:'Quotation'},newValues:{status:'Draft',quote_id:quote.id,quote_number:quote.quote_number},client:c});
    } else {
      const wh=await c.query('SELECT id FROM warehouses WHERE company_id=$1 ORDER BY id LIMIT 1',[req.auth.companyId]); if(!wh.rows[0]) throw bad('Warehouse required',400);
      const suffix=String(quote.quote_number||'').replace(/^[A-Z]+-/, '');
      const number=suffix ? 'SO-'+suffix : await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'SO'});
      const so=await c.query(`INSERT INTO sales_orders (company_id,order_number,customer_id,quote_id,warehouse_id,status,order_date,currency,payment_terms,notes,subtotal_cents,discount_cents,tax_cents,total_cents,created_by)
        VALUES ($1,$2,$3,$4,$5,'Draft',CURRENT_DATE,$6,'Due on receipt',$7,$8,$9,$10,$11,$12) RETURNING *`,[req.auth.companyId,number,quote.customer_id,quote.id,wh.rows[0].id,quote.currency,quote.notes||'',quote.subtotal_cents,quote.discount_cents,quote.tax_cents,quote.total_cents,req.auth.userId]);
      soRow=so.rows[0];
      for(const l of lines.rows){ await c.query(`INSERT INTO sales_order_lines (company_id,sales_order_id,product_id,description,quantity,unit_price_cents,discount_percent,tax_percent,line_subtotal_cents,line_discount_cents,line_tax_cents,line_total_cents)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,[req.auth.companyId,soRow.id,l.product_id,l.description,l.quantity,l.unit_price_cents,l.discount_percent,l.tax_percent,l.line_subtotal_cents,l.line_discount_cents,l.line_tax_cents,l.line_total_cents]); }
      await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_order',entityId:soRow.id,fromStatus:null,toStatus:'Draft',userId:req.auth.userId,reason:'Converted from quote '+quote.quote_number,metadata:{quoteId:quote.id,quoteNumber:quote.quote_number}});
      await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_order',entityId:soRow.id,action:'convert_from_quote',newValues:{quote_id:quote.id,quote_number:quote.quote_number,order_number:soRow.order_number},client:c});
    }
    await c.query("UPDATE sales_quotes SET status='Converted',updated_at=NOW() WHERE id=$1",[id]);
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_quote',entityId:quote.id,fromStatus:quote.status,toStatus:'Converted',userId:req.auth.userId,reason:'Converted to sales order '+soRow.order_number,metadata:{orderId:soRow.id,orderNumber:soRow.order_number}});
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_quote',entityId:quote.id,action:'convert_to_order',oldValues:{status:quote.status},newValues:{status:'Converted',order_id:soRow.id,order_number:soRow.order_number},client:c});
    return loadOrder(c,req.auth.companyId,soRow.id);
  }); res.status(201).json({order:out});
}catch(e){next(e);}});

router.get('/orders', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT so.*, c.name customer_name, w.name warehouse_name,
    EXISTS(SELECT 1 FROM sales_invoices si WHERE si.company_id=so.company_id AND si.sales_order_id=so.id) has_invoice
    FROM sales_orders so JOIN customers c ON c.id=so.customer_id LEFT JOIN warehouses w ON w.id=so.warehouse_id
    WHERE so.company_id=$1 AND so.status!='Quotation' ORDER BY so.created_at DESC, so.id DESC LIMIT 200`,[req.auth.companyId]); res.json({orders:r.rows});
}catch(e){next(e);}});
router.get('/orders/:id', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid order id');
  const data=await withTransaction(async c=>{
    const o=await loadOrder(c,req.auth.companyId,id);
    const [cust,quote,dns,invs,pays,history,audit]=await Promise.all([
      c.query('SELECT id,name,email,phone,billing_address,shipping_address,payment_terms,credit_limit_cents,is_active FROM customers WHERE company_id=$1 AND id=$2',[req.auth.companyId,o.customer_id]),
      o.quote_id ? c.query('SELECT id,quote_number,status,quote_date,expiry_date,total_cents FROM sales_quotes WHERE company_id=$1 AND id=$2',[req.auth.companyId,o.quote_id]) : Promise.resolve({rows:[]}),
      c.query('SELECT id,delivery_number,status,delivery_date,created_at FROM delivery_notes WHERE company_id=$1 AND sales_order_id=$2 ORDER BY created_at DESC, id DESC',[req.auth.companyId,id]),
      c.query('SELECT id,invoice_number,status,invoice_date,due_date,total_cents,balance_due_cents,created_at FROM sales_invoices WHERE company_id=$1 AND sales_order_id=$2 ORDER BY created_at DESC, id DESC',[req.auth.companyId,id]),
      c.query('SELECT sp.id,sp.payment_number,sp.amount_cents,sp.payment_date,sp.method,sp.reference,sp.created_at FROM sales_payments sp WHERE sp.company_id=$1 AND EXISTS (SELECT 1 FROM payment_allocations pa JOIN sales_invoices si ON si.id=pa.invoice_id WHERE pa.payment_id=sp.id AND si.sales_order_id=$2) ORDER BY sp.created_at DESC, sp.id DESC',[req.auth.companyId,id]).catch(()=>({rows:[]})),
      c.query("SELECT id,from_status,to_status,reason,metadata,changed_by,changed_at FROM document_status_history WHERE company_id=$1 AND entity_type='sales_order' AND entity_id=$2 ORDER BY changed_at ASC, id ASC",[req.auth.companyId,String(id)]),
      c.query("SELECT al.id,al.action,al.old_values,al.new_values,al.metadata,al.created_at,al.user_id,u.name user_name FROM audit_logs al LEFT JOIN users u ON u.id=al.user_id WHERE al.company_id=$1 AND al.entity_type='sales_order' AND al.entity_id=$2 ORDER BY al.created_at ASC, al.id ASC",[req.auth.companyId,String(id)]),
    ]);
    return {order:{...o, customer:cust.rows[0]||null, quote:quote.rows[0]||null, deliveries:dns.rows, invoices:invs.rows, payments:pays.rows, history:history.rows, audit:audit.rows}};
  });
  res.json(data);
}catch(e){next(e);}});

router.get('/orders/:id/pdf', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid order id');
  const {doc,company}=await withTransaction(async c=>{
    const o=await c.query('SELECT so.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address customer_billing_address,c.payment_terms customer_payment_terms,w.name warehouse_name FROM sales_orders so JOIN customers c ON c.id=so.customer_id LEFT JOIN warehouses w ON w.id=so.warehouse_id WHERE so.company_id=$1 AND so.id=$2',[req.auth.companyId,id]);
    if(!o.rows[0]) throw bad('Sales order not found',404);
    const lines=await c.query('SELECT sol.*, p.sku,p.name product_name FROM sales_order_lines sol JOIN products p ON p.id=sol.product_id WHERE sol.company_id=$1 AND sol.sales_order_id=$2 ORDER BY sol.id',[req.auth.companyId,id]);
    const co=await c.query('SELECT * FROM company_settings WHERE id=$1',[req.auth.companyId]);
    return {doc:{...o.rows[0], payment_terms:o.rows[0].payment_terms||o.rows[0].customer_payment_terms, lines:lines.rows}, company:co.rows[0]||{}};
  });
  await generateDocPdf({type:'order',company,doc,res});
}catch(e){next(e);}});
router.post('/orders', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const b=req.body||{}; const customerId=Number(b.customerId); const warehouseId=Number(b.warehouseId); if(!customerId||!warehouseId) throw bad('Customer and warehouse required');
  const calc=calcLines(b.lines);
  const order=await withTransaction(async c=>{
    const cust=await c.query('SELECT id FROM customers WHERE id=$1 AND company_id=$2',[customerId,req.auth.companyId]); if(!cust.rows[0]) throw bad('Customer not found',404);
    const wh=await c.query('SELECT id FROM warehouses WHERE id=$1 AND company_id=$2',[warehouseId,req.auth.companyId]); if(!wh.rows[0]) throw bad('Warehouse not found',404);
    for(const l of calc.lines){ const p=await c.query('SELECT id,name,can_be_sold FROM products WHERE id=$1 AND company_id=$2',[Number(l.productId),req.auth.companyId]); if(!p.rows[0]) throw bad('Product not found',404); if(p.rows[0].can_be_sold===false) throw bad('Product not sellable'); l.description=l.description||p.rows[0].name; }
    const number=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'SO'});
    const r=await c.query(`INSERT INTO sales_orders (company_id,order_number,customer_id,warehouse_id,status,order_date,currency,payment_terms,notes,subtotal_cents,discount_cents,tax_cents,total_cents,created_by)
      VALUES ($1,$2,$3,$4,'Draft',COALESCE($5::date,CURRENT_DATE),$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,[req.auth.companyId,number,customerId,warehouseId,b.orderDate||null,b.currency||'USD',b.paymentTerms||'Due on receipt',b.notes||'',calc.subtotal,calc.discount,calc.tax,calc.total,req.auth.userId]);
    await insertDocLines(c,req.auth.companyId,'sales_order_lines','sales_order_id',r.rows[0].id,calc.lines);
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_order',entityId:r.rows[0].id,fromStatus:null,toStatus:'Draft',userId:req.auth.userId});
    return loadOrder(c,req.auth.companyId,r.rows[0].id);
  }); res.status(201).json({order});
}catch(e){next(e);}});
router.put('/orders/:id', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid order id');
  const b=req.body||{}; const customerId=Number(b.customerId); const warehouseId=Number(b.warehouseId); if(!customerId||!warehouseId) throw bad('Customer and warehouse required');
  const calc=calcLines(b.lines);
  const out=await withTransaction(async c=>{
    const before=await loadOrder(c,req.auth.companyId,id);
    if(before.status!=='Quotation') throw bad('Only quotation-status sales orders can be edited. Revert to quotation first.',409);
    const blocked=await c.query(`SELECT
      EXISTS(SELECT 1 FROM delivery_notes WHERE company_id=$1 AND sales_order_id=$2) has_delivery,
      EXISTS(SELECT 1 FROM sales_invoices WHERE company_id=$1 AND sales_order_id=$2) has_invoice`,[req.auth.companyId,id]);
    const bl=blocked.rows[0]||{}; if(bl.has_delivery||bl.has_invoice) throw bad('Cannot edit order with deliveries or invoices',409);
    const cust=await c.query('SELECT id FROM customers WHERE id=$1 AND company_id=$2',[customerId,req.auth.companyId]); if(!cust.rows[0]) throw bad('Customer not found',404);
    const wh=await c.query('SELECT id FROM warehouses WHERE id=$1 AND company_id=$2',[warehouseId,req.auth.companyId]); if(!wh.rows[0]) throw bad('Warehouse not found',404);
    for(const l of calc.lines){ const p=await c.query('SELECT id,name,can_be_sold FROM products WHERE id=$1 AND company_id=$2',[Number(l.productId),req.auth.companyId]); if(!p.rows[0]) throw bad('Product not found',404); if(p.rows[0].can_be_sold===false) throw bad('Product not sellable'); l.description=l.description||p.rows[0].name; }
    await c.query(`UPDATE sales_orders SET customer_id=$3,warehouse_id=$4,order_date=COALESCE($5::date,order_date),currency=$6,payment_terms=$7,notes=$8,subtotal_cents=$9,discount_cents=$10,tax_cents=$11,total_cents=$12,updated_at=NOW()
      WHERE company_id=$1 AND id=$2`,[req.auth.companyId,id,customerId,warehouseId,b.orderDate||null,b.currency||before.currency||'USD',b.paymentTerms||'Due on receipt',b.notes||'',calc.subtotal,calc.discount,calc.tax,calc.total]);
    await c.query("UPDATE sales_reservations SET status='Released',updated_at=NOW() WHERE company_id=$1 AND sales_order_id=$2 AND status='Active'",[req.auth.companyId,id]);
    await c.query('DELETE FROM sales_order_lines WHERE company_id=$1 AND sales_order_id=$2',[req.auth.companyId,id]);
    await insertDocLines(c,req.auth.companyId,'sales_order_lines','sales_order_id',id,calc.lines);
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_order',entityId:id,action:'update',oldValues:{customer_id:before.customer_id,warehouse_id:before.warehouse_id,status:before.status,total_cents:before.total_cents,currency:before.currency,notes:before.notes},newValues:{customer_id:customerId,warehouse_id:warehouseId,status:'Quotation',total_cents:calc.total,currency:b.currency||before.currency||'USD',notes:b.notes||'',lineCount:calc.lines.length},client:c});
    return loadOrder(c,req.auth.companyId,id);
  });
  res.json({order:out});
}catch(e){next(e);}});

router.post('/orders/:id/confirm', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id);
  const order=await withTransaction(async c=>{
    const o=await loadOrder(c,req.auth.companyId,id); if(!['Draft','Quotation'].includes(o.status)) throw bad('Only draft or quotation orders can be confirmed');
    for(const l of o.lines){ if(l.track_inventory===false) continue; const resv=await c.query("SELECT COALESCE(SUM(quantity),0) q FROM sales_reservations WHERE company_id=$1 AND sales_order_id=$2 AND product_id=$3 AND status='Active'",[req.auth.companyId,id,l.product_id]);
      const reserved=roundQty(Number(resv.rows[0].q||0)); const need=roundQty(Number(l.quantity)-Number(l.delivered_qty)-reserved); if(need<=0) continue;
      const stock=await c.query('SELECT on_hand,reserved FROM stock_levels WHERE company_id=$1 AND product_id=$2 AND warehouse_id=$3 FOR UPDATE',[req.auth.companyId,l.product_id,o.warehouse_id]);
      const onHand=Number(stock.rows[0]?.on_hand||0), resNow=Number(stock.rows[0]?.reserved||0), avail=roundQty(onHand-resNow);
      const take=roundQty(Math.max(0,Math.min(need,avail)));
      if(take>0){
        await c.query(`INSERT INTO sales_reservations (company_id,sales_order_id,sales_order_line_id,product_id,warehouse_id,quantity,status) VALUES ($1,$2,$3,$4,$5,$6,'Active')`,[req.auth.companyId,id,l.id,l.product_id,o.warehouse_id,take]);
        await adjustReservation({companyId:req.auth.companyId,productId:l.product_id,warehouseId:o.warehouse_id,delta:take,client:c});
        await c.query('UPDATE sales_order_lines SET reserved_qty=reserved_qty+$1 WHERE id=$2',[take,l.id]);
      }
    }
    await c.query("UPDATE sales_orders SET status='Confirmed',updated_at=NOW() WHERE company_id=$1 AND id=$2",[req.auth.companyId,id]);
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_order',entityId:id,fromStatus:o.status,toStatus:'Confirmed',userId:req.auth.userId,reason:'Order confirmed'});
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_order',entityId:id,action:'confirm',oldValues:{status:o.status},newValues:{status:'Confirmed'},client:c});
    return loadOrder(c,req.auth.companyId,id);
  }); res.json({order});
}catch(e){next(e);}});
router.post('/orders/:id/revert-to-quotation', requireAuth, requireRole('Admin','Manager','Sales'), async (req,res,next)=>{ try{
  const id=Number(req.params.id);
  const out=await withTransaction(async c=>{
    const o=await loadOrder(c,req.auth.companyId,id);
    if(['Delivered','Partially Invoiced','Invoiced','Closed','Cancelled'].includes(o.status)) throw bad('Only undelivered sales orders can be reverted to quotation');
    const blocked=await c.query(`SELECT
      EXISTS(SELECT 1 FROM delivery_notes WHERE company_id=$1 AND sales_order_id=$2) has_delivery,
      EXISTS(SELECT 1 FROM sales_invoices WHERE company_id=$1 AND sales_order_id=$2) has_invoice`,[req.auth.companyId,id]);
    const b=blocked.rows[0]||{};
    if(b.has_delivery) throw bad('Cannot revert: order already has deliveries',409);
    if(b.has_invoice) throw bad('Cannot revert: order already has invoices',409);
    await c.query("UPDATE sales_reservations SET status='Released',updated_at=NOW() WHERE company_id=$1 AND sales_order_id=$2 AND status='Active'",[req.auth.companyId,id]);
    await c.query("UPDATE sales_orders SET status='Quotation',updated_at=NOW() WHERE company_id=$1 AND id=$2",[req.auth.companyId,id]);
    if(o.quote_id){
      await c.query("UPDATE sales_quotes SET status='Accepted',updated_at=NOW() WHERE company_id=$1 AND id=$2 AND status='Converted'",[req.auth.companyId,o.quote_id]);
      await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_quote',entityId:o.quote_id,fromStatus:'Converted',toStatus:'Accepted',userId:req.auth.userId,reason:'Sales order '+o.order_number+' reverted to quotation',metadata:{orderId:id,orderNumber:o.order_number}});
      await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_quote',entityId:o.quote_id,action:'revert_from_order',oldValues:{status:'Converted'},newValues:{status:'Accepted',order_id:id,order_number:o.order_number},client:c});
    }
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_order',entityId:id,fromStatus:o.status,toStatus:'Quotation',userId:req.auth.userId,reason:'Reverted to quotation for editing'});
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'sales_order',entityId:id,action:'revert_to_quotation',oldValues:{status:o.status},newValues:{status:'Quotation'},client:c});
    return loadOrder(c,req.auth.companyId,id);
  });
  res.json({order:out});
}catch(e){next(e);}});

router.get('/deliveries', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT dn.*, c.name customer_name, so.order_number so_number, w.name warehouse_name FROM delivery_notes dn JOIN customers c ON c.id=dn.customer_id JOIN sales_orders so ON so.id=dn.sales_order_id JOIN warehouses w ON w.id=dn.warehouse_id WHERE dn.company_id=$1 ORDER BY dn.created_at DESC, dn.id DESC LIMIT 200`,[req.auth.companyId]); res.json({deliveries:r.rows});
}catch(e){next(e);}});
router.get('/deliveries/:id', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid delivery id');
  const data=await withTransaction(async c=>{
    const d=await c.query(`SELECT dn.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address customer_billing_address, so.order_number so_number, so.quote_id, sq.quote_number, w.name warehouse_name
      FROM delivery_notes dn JOIN customers c ON c.id=dn.customer_id JOIN sales_orders so ON so.id=dn.sales_order_id LEFT JOIN sales_quotes sq ON sq.id=so.quote_id JOIN warehouses w ON w.id=dn.warehouse_id
      WHERE dn.company_id=$1 AND dn.id=$2`,[req.auth.companyId,id]);
    if(!d.rows[0]) throw bad('Delivery not found',404);
    const [lines,history,audit,order]=await Promise.all([
      c.query(`SELECT dnl.*, p.sku,p.name product_name, sol.quantity ordered_qty, sol.delivered_qty FROM delivery_note_lines dnl JOIN products p ON p.id=dnl.product_id LEFT JOIN sales_order_lines sol ON sol.id=dnl.sales_order_line_id WHERE dnl.company_id=$1 AND dnl.delivery_note_id=$2 ORDER BY dnl.id`,[req.auth.companyId,id]),
      c.query("SELECT id,from_status,to_status,reason,metadata,changed_by,changed_at FROM document_status_history WHERE company_id=$1 AND entity_type='delivery_note' AND entity_id=$2 ORDER BY changed_at ASC, id ASC",[req.auth.companyId,String(id)]),
      c.query("SELECT al.id,al.action,al.old_values,al.new_values,al.metadata,al.created_at,u.name user_name FROM audit_logs al LEFT JOIN users u ON u.id=al.user_id WHERE al.company_id=$1 AND al.entity_type='delivery_note' AND al.entity_id=$2 ORDER BY al.created_at ASC, al.id ASC",[req.auth.companyId,String(id)]),
      c.query('SELECT id,order_number,status,fulfillment_status,order_date,total_cents FROM sales_orders WHERE company_id=$1 AND id=$2',[req.auth.companyId,d.rows[0].sales_order_id])
    ]);
    return {...d.rows[0], lines:lines.rows, history:history.rows, audit:audit.rows, order:order.rows[0]||null};
  });
  res.json({delivery:data});
}catch(e){next(e);}});

router.get('/deliveries/:id/pdf', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid delivery id');
  const showPrices = String(req.query.showPrices||'').toLowerCase()==='1' || String(req.query.showPrices||'').toLowerCase()==='true';
  const {doc,company}=await withTransaction(async c=>{
    const d=await c.query('SELECT dn.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address customer_billing_address, so.order_number so_number, w.name warehouse_name FROM delivery_notes dn JOIN customers c ON c.id=dn.customer_id JOIN sales_orders so ON so.id=dn.sales_order_id JOIN warehouses w ON w.id=dn.warehouse_id WHERE dn.company_id=$1 AND dn.id=$2',[req.auth.companyId,id]);
    if(!d.rows[0]) throw bad('Delivery not found',404);
    const lines=await c.query('SELECT dnl.*, p.sku,p.name product_name, sol.unit_price_cents,sol.discount_percent,sol.tax_percent,sol.line_subtotal_cents,sol.line_discount_cents,sol.line_tax_cents,sol.line_total_cents, sol.quantity ordered_qty, sol.delivered_qty FROM delivery_note_lines dnl JOIN products p ON p.id=dnl.product_id LEFT JOIN sales_order_lines sol ON sol.id=dnl.sales_order_line_id WHERE dnl.company_id=$1 AND dnl.delivery_note_id=$2 ORDER BY dnl.id',[req.auth.companyId,id]);
    const co=await c.query('SELECT * FROM company_settings WHERE id=$1',[req.auth.companyId]);
    const doc={...d.rows[0], lines:lines.rows};
    if(showPrices){
      let subtotal=0, discount=0, tax=0, total=0;
      for(const l of lines.rows){
        const ord=Math.max(0, Number(l.ordered_qty)||0); const del=Math.max(0, Number(l.quantity)||0);
        const ratio = ord>0 ? Math.min(1, del/ord) : 1;
        const lineSub = Math.round((Number(l.line_subtotal_cents)||0) * ratio);
        const lineDisc = Math.round((Number(l.line_discount_cents)||0) * ratio);
        const lineTax = Math.round((Number(l.line_tax_cents)||0) * ratio);
        const lineTotal = Math.round((Number(l.line_total_cents)||0) * ratio);
        l.line_subtotal_cents=lineSub; l.line_discount_cents=lineDisc; l.line_tax_cents=lineTax; l.line_total_cents=lineTotal;
        subtotal+=lineSub; discount+=lineDisc; tax+=lineTax; total+=lineTotal;
      }
      doc.subtotal_cents=subtotal; doc.discount_cents=discount; doc.tax_cents=tax; doc.total_cents=total;
    }
    return {doc, company:co.rows[0]||{}};
  });
  await generateDocPdf({type:'delivery',company,doc,res,showPrices});
}catch(e){next(e);}});
router.post('/deliveries', requireAuth, requireRole('Admin','Manager','Sales','Inventory'), async (req,res,next)=>{ try{
  const b=req.body||{}; const orderId=Number(b.salesOrderId); const items=Array.isArray(b.lines)?b.lines:[];
  if(!orderId||!items.length) throw bad('salesOrderId and lines required');
  const out=await withTransaction(async c=>{
    const o=await loadOrder(c,req.auth.companyId,orderId); if(!['Confirmed','Partially Delivered'].includes(o.status)) throw bad('Order not deliverable');
    const whId=Number(b.warehouseId)||o.warehouse_id; const byLine=new Map(o.lines.map(l=>[l.id,l])); const picks=[];
    for(const it of items){ const line=byLine.get(Number(it.salesOrderLineId||it.lineId)); if(!line) throw bad('Invalid order line');
      const remain=roundQty(Number(line.quantity)-Number(line.delivered_qty)); const qty=roundQty(num(it.quantity)); if(qty<=0||qty>remain+0.0001) throw bad(`Invalid delivery qty for ${line.sku}`); picks.push({line,qty}); }
    const number=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'DN'});
    const dn=await c.query(`INSERT INTO delivery_notes (company_id,delivery_number,sales_order_id,customer_id,warehouse_id,status,delivery_date,notes,created_by,posted_by,posted_at)
      VALUES ($1,$2,$3,$4,$5,'Posted',COALESCE($6::date,CURRENT_DATE),$7,$8,$8,NOW()) RETURNING *`,[req.auth.companyId,number,o.id,o.customer_id,whId,b.deliveryDate||null,b.notes||'',req.auth.userId]);
    for(const p of picks){
      await c.query(`INSERT INTO delivery_note_lines (company_id,delivery_note_id,sales_order_line_id,product_id,quantity,unit_cost_cents) VALUES ($1,$2,$3,$4,$5,0)`,[req.auth.companyId,dn.rows[0].id,p.line.id,p.line.product_id,p.qty]);
      await c.query('UPDATE sales_order_lines SET delivered_qty=delivered_qty+$1 WHERE id=$2',[p.qty,p.line.id]);
      if(p.line.track_inventory!==false){
        const res=await c.query("SELECT id,quantity FROM sales_reservations WHERE company_id=$1 AND sales_order_line_id=$2 AND status='Active' ORDER BY id FOR UPDATE",[req.auth.companyId,p.line.id]);
        let left=p.qty; for(const rr of res.rows){ if(left<=0) break; const take=Math.min(left,Number(rr.quantity)); if(take<=0) continue; const rem=roundQty(Number(rr.quantity)-take); await c.query('UPDATE sales_reservations SET quantity=$1,status=$2,updated_at=NOW() WHERE id=$3',[rem, rem<=0.0001?'Released':'Active', rr.id]); await adjustReservation({companyId:req.auth.companyId,productId:p.line.product_id,warehouseId:whId,delta:-take,client:c}); left=roundQty(left-take); }
        await postMovement({companyId:req.auth.companyId,userId:req.auth.userId,productId:p.line.product_id,warehouseId:whId,movementType:'Sales Issue',quantity:-p.qty,unitCostCents:money(p.line.unit_cost_cents||0),referenceType:'delivery_note',referenceId:dn.rows[0].id,reasonCode:'sales_delivery',client:c});
        await c.query('UPDATE sales_order_lines SET reserved_qty=GREATEST(0,reserved_qty-$1) WHERE id=$2',[p.qty,p.line.id]);
      }
    }
    const updated=await loadOrder(c,req.auth.companyId,o.id);
    const allDone=updated.lines.every(l=>roundQty(Number(l.delivered_qty))>=roundQty(Number(l.quantity))-0.0001);
    const anyDone=updated.lines.some(l=>Number(l.delivered_qty)>0);
    const status=allDone?'Delivered':anyDone?'Partially Delivered':updated.status;
    if(status!==updated.status){ await c.query('UPDATE sales_orders SET status=$1, fulfillment_status=$2, updated_at=NOW() WHERE id=$3',[status, allDone?'Fulfilled':'Partially Fulfilled', o.id]); await recordStatus({client:c,companyId:req.auth.companyId,entityType:'sales_order',entityId:o.id,fromStatus:updated.status,toStatus:status,userId:req.auth.userId}); }
    return {delivery:dn.rows[0], order:await loadOrder(c,req.auth.companyId,o.id)};
  }); res.status(201).json(out);
}catch(e){next(e);}});

router.get('/invoices', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT i.*, c.name customer_name, so.order_number so_number FROM sales_invoices i JOIN customers c ON c.id=i.customer_id LEFT JOIN sales_orders so ON so.id=i.sales_order_id WHERE i.company_id=$1 ORDER BY i.created_at DESC, i.id DESC LIMIT 200`,[req.auth.companyId]); res.json({invoices:r.rows});
}catch(e){next(e);}});
router.get('/invoices/:id', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid invoice id');
  const data=await withTransaction(async c=>{
    const inv=await c.query(`SELECT i.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address customer_billing_address, so.order_number so_number, so.quote_id, sq.quote_number
      FROM sales_invoices i JOIN customers c ON c.id=i.customer_id LEFT JOIN sales_orders so ON so.id=i.sales_order_id LEFT JOIN sales_quotes sq ON sq.id=so.quote_id
      WHERE i.company_id=$1 AND i.id=$2`,[req.auth.companyId,id]);
    if(!inv.rows[0]) throw bad('Invoice not found',404);
    const [lines,allocs,payments,history,audit,order]=await Promise.all([
      c.query(`SELECT il.*, p.sku,p.name product_name FROM sales_invoice_lines il JOIN products p ON p.id=il.product_id WHERE il.company_id=$1 AND il.invoice_id=$2 ORDER BY il.id`,[req.auth.companyId,id]),
      c.query(`SELECT pa.*, sp.payment_number,sp.payment_date,sp.method FROM payment_allocations pa JOIN sales_payments sp ON sp.id=pa.payment_id WHERE pa.company_id=$1 AND pa.invoice_id=$2 ORDER BY pa.created_at ASC, pa.id ASC`,[req.auth.companyId,id]).catch(()=>({rows:[]})),
      c.query(`SELECT sp.id,sp.payment_number,sp.amount_cents,sp.payment_date,sp.method,sp.reference FROM sales_payments sp WHERE sp.company_id=$1 AND EXISTS (SELECT 1 FROM payment_allocations pa WHERE pa.payment_id=sp.id AND pa.invoice_id=$2) ORDER BY sp.created_at DESC`,[req.auth.companyId,id]).catch(()=>({rows:[]})),
      c.query("SELECT id,from_status,to_status,reason,metadata,changed_by,changed_at FROM document_status_history WHERE company_id=$1 AND entity_type='sales_invoice' AND entity_id=$2 ORDER BY changed_at ASC, id ASC",[req.auth.companyId,String(id)]),
      c.query("SELECT al.id,al.action,al.old_values,al.new_values,al.metadata,al.created_at,u.name user_name FROM audit_logs al LEFT JOIN users u ON u.id=al.user_id WHERE al.company_id=$1 AND al.entity_type='sales_invoice' AND al.entity_id=$2 ORDER BY al.created_at ASC, al.id ASC",[req.auth.companyId,String(id)]),
      inv.rows[0].sales_order_id ? c.query('SELECT id,order_number,status,fulfillment_status,order_date,total_cents FROM sales_orders WHERE company_id=$1 AND id=$2',[req.auth.companyId,inv.rows[0].sales_order_id]) : Promise.resolve({rows:[]})
    ]);
    return {...inv.rows[0], lines:lines.rows, allocations:allocs.rows, payments:payments.rows, history:history.rows, audit:audit.rows, order:order.rows[0]||null};
  });
  res.json({invoice:data});
}catch(e){next(e);}});

router.get('/invoices/:id/pdf', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid invoice id');
  const {doc,company}=await withTransaction(async c=>{
    const inv=await c.query('SELECT i.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address customer_billing_address,c.payment_terms customer_payment_terms, so.order_number so_number FROM sales_invoices i JOIN customers c ON c.id=i.customer_id LEFT JOIN sales_orders so ON so.id=i.sales_order_id WHERE i.company_id=$1 AND i.id=$2',[req.auth.companyId,id]);
    if(!inv.rows[0]) throw bad('Invoice not found',404);
    const lines=await c.query('SELECT il.*, p.sku,p.name product_name FROM sales_invoice_lines il JOIN products p ON p.id=il.product_id WHERE il.company_id=$1 AND il.invoice_id=$2 ORDER BY il.id',[req.auth.companyId,id]);
    const co=await c.query('SELECT * FROM company_settings WHERE id=$1',[req.auth.companyId]);
    return {doc:{...inv.rows[0], payment_terms:inv.rows[0].payment_terms||inv.rows[0].customer_payment_terms, lines:lines.rows}, company:co.rows[0]||{}};
  });
  await generateDocPdf({type:'invoice',company,doc,res});
}catch(e){next(e);}});
router.post('/invoices', requireAuth, requireRole('Admin','Manager','Finance'), async (req,res,next)=>{ try{
  const b=req.body||{}; const orderId=Number(b.salesOrderId);
  const out=await withTransaction(async c=>{
    let customerId=Number(b.customerId), lines=[], so=null;
    if(orderId){
      const existing=await c.query('SELECT id,invoice_number FROM sales_invoices WHERE company_id=$1 AND sales_order_id=$2 LIMIT 1',[req.auth.companyId,orderId]);
      if(existing.rowCount) throw bad('Invoice already exists for this sales order',409);
      so=await loadOrder(c,req.auth.companyId,orderId); customerId=so.customer_id;
      for(const l of so.lines){ const remain=roundQty(Number(l.delivered_qty)-Number(l.invoiced_qty)); if(remain<=0) continue; lines.push({productId:l.product_id,description:l.description,qty:remain,unit:money(l.unit_price_cents),discPct:num(l.discount_percent),taxPct:num(l.tax_percent),lineSubtotal:money(remain*money(l.unit_price_cents)),lineDiscount:0,lineTax:0,lineTotal:money(remain*money(l.unit_price_cents)),solId:l.id}); }
      lines=calcLines(lines.map(l=>({productId:l.productId,description:l.description,quantity:l.qty,unitPriceCents:l.unit,discountPercent:l.discPct,taxPercent:l.taxPct}))).lines;
      for(let i=0;i<lines.length;i++) lines[i].solId=so.lines.filter(x=>roundQty(Number(x.delivered_qty)-Number(x.invoiced_qty))>0)[i]?.id;
    } else { lines=calcLines(b.lines).lines; }
    if(!customerId) throw bad('Customer required');
    const calc={subtotal:lines.reduce((a,l)=>a+l.lineSubtotal,0),discount:lines.reduce((a,l)=>a+l.lineDiscount,0),tax:lines.reduce((a,l)=>a+l.lineTax,0),total:lines.reduce((a,l)=>a+l.lineTotal,0)};
    const number=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'INV'});
    const co=await c.query('SELECT invoice_due_days,currency FROM company_settings WHERE id=$1',[req.auth.companyId]);
    const invDate=b.invoiceDate?new Date(b.invoiceDate):new Date();
    const baseDate=Number.isNaN(invDate.getTime())?new Date():invDate;
    const dueDays=Math.max(0,Math.min(3650,parseInt(co.rows[0]?.invoice_due_days??30,10)||0));
    const due=new Date(baseDate); due.setDate(due.getDate()+dueDays);
    const dueDate=b.dueDate||due.toISOString().slice(0,10);
    const inv=await c.query(`INSERT INTO sales_invoices (company_id,invoice_number,sales_order_id,customer_id,status,invoice_date,due_date,currency,notes,subtotal_cents,discount_cents,tax_cents,total_cents,amount_paid_cents,balance_due_cents,created_by,posted_by,posted_at)
      VALUES ($1,$2,$3,$4,'Posted',COALESCE($5::date,CURRENT_DATE),$6::date,$7,$8,$9,$10,$11,$12,0,$12,$13,$13,NOW()) RETURNING *`,[req.auth.companyId,number,orderId||null,customerId,b.invoiceDate||null,dueDate,b.currency||so?.currency||co.rows[0]?.currency||'USD',b.notes||'',calc.subtotal,calc.discount,calc.tax,calc.total,req.auth.userId]);
    for(const l of lines){ await c.query(`INSERT INTO sales_invoice_lines (company_id,invoice_id,sales_order_line_id,product_id,description,quantity,unit_price_cents,discount_percent,tax_percent,line_subtotal_cents,line_discount_cents,line_tax_cents,line_total_cents)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,[req.auth.companyId,inv.rows[0].id,l.solId||null,l.productId,l.description||'',l.qty,l.unit,l.discPct,l.taxPct,l.lineSubtotal,l.lineDiscount,l.lineTax,l.lineTotal]); if(l.solId) await c.query('UPDATE sales_order_lines SET invoiced_qty=invoiced_qty+$1 WHERE id=$2',[l.qty,l.solId]); }
    if(orderId){ const so2=await loadOrder(c,req.auth.companyId,orderId); const allInv=so2.lines.every(l=>roundQty(Number(l.invoiced_qty))>=roundQty(Number(l.quantity))-0.0001); const anyInv=so2.lines.some(l=>Number(l.invoiced_qty)>0); const st=allInv?'Invoiced':anyInv?'Partially Invoiced':so2.status; if(st!==so2.status) await c.query('UPDATE sales_orders SET status=$1,updated_at=NOW() WHERE id=$2',[st,orderId]); }
    return inv.rows[0];
  }); res.status(201).json({invoice:out});
}catch(e){next(e);}});

router.get('/payments', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT sp.*, c.name customer_name FROM sales_payments sp JOIN customers c ON c.id=sp.customer_id WHERE sp.company_id=$1 ORDER BY sp.created_at DESC, sp.id DESC LIMIT 200`,[req.auth.companyId]).catch(()=>({rows:[]}));
  res.json({payments:r.rows});
}catch(e){next(e);}});

router.get('/payments/:id', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid payment id');
  const data=await withTransaction(async c=>{
    const p=await c.query(`SELECT sp.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address,c.shipping_address
      FROM sales_payments sp JOIN customers c ON c.id=sp.customer_id WHERE sp.company_id=$1 AND sp.id=$2`,[req.auth.companyId,id]);
    if(!p.rows[0]) throw notFound('Payment not found');
    const allocs=await c.query(`SELECT pa.*, i.invoice_number,i.status invoice_status,i.total_cents invoice_total_cents,i.balance_due_cents invoice_balance_due_cents
      FROM payment_allocations pa JOIN sales_invoices i ON i.id=pa.invoice_id WHERE pa.company_id=$1 AND pa.payment_id=$2 ORDER BY pa.id`,[req.auth.companyId,id]);
    const invoiceIds=allocs.rows.map(a=>a.invoice_id);
    let order=null;
    if(invoiceIds.length){ const o=await c.query(`SELECT so.id,so.order_number,so.so_number,so.status FROM sales_orders so JOIN sales_invoices i ON i.sales_order_id=so.id WHERE i.company_id=$1 AND i.id=$2 LIMIT 1`,[req.auth.companyId,invoiceIds[0]]).catch(()=>({rows:[]})); order=o.rows[0]||null; }
    return {payment:{...p.rows[0], allocations:allocs.rows, order}};
  });
  res.json(data);
}catch(e){next(e);}});

router.get('/payments/:id/pdf', requireAuth, async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid payment id');
  const {doc,company}=await withTransaction(async c=>{
    const p=await c.query(`SELECT sp.*, c.name customer_name,c.email customer_email,c.phone customer_phone,c.billing_address,c.shipping_address
      FROM sales_payments sp JOIN customers c ON c.id=sp.customer_id WHERE sp.company_id=$1 AND sp.id=$2`,[req.auth.companyId,id]);
    if(!p.rows[0]) throw notFound('Payment not found');
    const allocs=await c.query(`SELECT pa.*, i.invoice_number FROM payment_allocations pa JOIN sales_invoices i ON i.id=pa.invoice_id WHERE pa.company_id=$1 AND pa.payment_id=$2 ORDER BY pa.id`,[req.auth.companyId,id]);
    const co=await c.query('SELECT * FROM company_settings WHERE id=$1',[req.auth.companyId]);
    const pay=p.rows[0];
    return {doc:{
      ...pay,
      lines: allocs.rows.length ? allocs.rows.map(a=>({description:'Payment allocation - '+(a.invoice_number||'Invoice'), reference:a.invoice_number||'', amount_cents:a.amount_cents})) : [{description:'Payment received', reference:pay.reference||'', amount_cents:pay.amount_cents}],
      allocated_cents: allocs.rows.reduce((s,a)=>s+Number(a.amount_cents||0),0),
      invoice_number: allocs.rows[0]?.invoice_number || null
    }, company:co.rows[0]||{}};
  });
  await generateDocPdf({type:'payment',company,doc,res});
}catch(e){next(e);}});

router.post('/payments', requireAuth, requireRole('Admin','Manager','Finance'), async (req,res,next)=>{ try{
  const b=req.body||{}; const invoiceId=Number(b.invoiceId); const amount=money(b.amountCents);
  if(!invoiceId || amount<=0) throw bad('Invoice and positive amount required');
  const out=await withTransaction(async c=>{
    const invR=await c.query(`SELECT * FROM sales_invoices WHERE company_id=$1 AND id=$2 FOR UPDATE`,[req.auth.companyId,invoiceId]);
    if(!invR.rowCount) throw notFound('Invoice not found');
    const inv=invR.rows[0];
    if(['Void','Cancelled','Draft'].includes(String(inv.status))) throw bad('Invoice cannot receive payment');
    const balance=money(inv.balance_due_cents); if(amount>balance) throw bad('Amount exceeds invoice balance');
    const number=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'RCPT'});
    const payR=await c.query(`INSERT INTO sales_payments (company_id,payment_number,customer_id,invoice_id,payment_date,amount_cents,unapplied_cents,currency,method,provider,provider_ref,status,reference,notes,created_by)
      VALUES ($1,$2,$3,$4,COALESCE($5::date,CURRENT_DATE),$6,0,$7,$8,'Manual',$9,'Posted',$10,$11,$12) RETURNING *`,
      [req.auth.companyId,number,inv.customer_id,inv.id,b.paymentDate||null,amount,b.currency||inv.currency||'USD',b.method||'Bank Transfer',b.providerRef||'',b.reference||'',b.notes||'',req.auth.userId]);
    const pay=payR.rows[0];
    await c.query(`INSERT INTO payment_allocations (company_id,payment_id,invoice_id,amount_cents,created_by) VALUES ($1,$2,$3,$4,$5)`,[req.auth.companyId,pay.id,inv.id,amount,req.auth.userId]);
    const paid=money(inv.amount_paid_cents)+amount; const bal=Math.max(0,money(inv.total_cents)-paid);
    const status=bal<=0?'Paid':paid>0?'Partially Paid':'Posted';
    await c.query(`UPDATE sales_invoices SET amount_paid_cents=$1,balance_due_cents=$2,status=$3,updated_at=NOW() WHERE company_id=$4 AND id=$5`,[paid,bal,status,req.auth.companyId,inv.id]);
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'invoice',entityId:inv.id,fromStatus:inv.status,toStatus:status,changedBy:req.auth.userId,reason:'Payment allocated',metadata:{paymentId:pay.id,paymentNumber:pay.payment_number,amountCents:amount}});
    return pay;
  });
  res.status(201).json({payment:out});
}catch(e){next(e);}});

router.get('/rmas', requireAuth, async (req,res,next)=>{ try{ const r=await query('SELECT * FROM rmas WHERE company_id=$1 ORDER BY created_at DESC, id DESC LIMIT 200',[req.auth.companyId]).catch(()=>({rows:[]})); res.json({rmas:r.rows}); }catch(e){next(e);} });
router.get('/credit-notes', requireAuth, async (req,res,next)=>{ try{ const r=await query('SELECT * FROM credit_notes WHERE company_id=$1 ORDER BY created_at DESC, id DESC LIMIT 200',[req.auth.companyId]).catch(()=>({rows:[]})); res.json({creditNotes:r.rows}); }catch(e){next(e);} });

module.exports = router;
