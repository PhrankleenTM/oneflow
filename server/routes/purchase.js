const express = require("express");
const router = express.Router();
const { query, withTransaction } = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { logAudit, recordStatus } = require("../utils/audit");
const { nextDocumentNumber } = require("../utils/documents");
const { postMovement, roundQty } = require("../services/stock");

function toNum(v,d=0){ const n=Number(v); return Number.isFinite(n)?n:d; }
function money(v){ return Math.round(toNum(v,0)); }
function calcLine(q,uc,tax){ const sub=money(q*uc); const t=money(sub*toNum(tax,0)/100); return {sub,total:sub+t}; }
function bad(msg, status=400){ const e=new Error(msg); e.status=status; return e; }

async function loadPO(client, companyId, id){
  const po=await client.query(`SELECT po.*, s.name supplier_name, w.name warehouse_name FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id LEFT JOIN warehouses w ON w.id=po.warehouse_id WHERE po.company_id=$1 AND po.id=$2`,[companyId,id]);
  if(!po.rows[0]) throw bad('Purchase order not found',404);
  const lines=await client.query(`SELECT pol.*, p.name product_name, p.sku, p.track_inventory FROM purchase_order_lines pol JOIN products p ON p.id=pol.product_id WHERE pol.company_id=$1 AND pol.purchase_order_id=$2 ORDER BY pol.id`,[companyId,id]);
  return {...po.rows[0], lines:lines.rows};
}

router.get('/suppliers', requireAuth, async (req,res,next)=>{ try{ const r=await query('SELECT * FROM suppliers WHERE company_id=$1 ORDER BY name',[req.auth.companyId]); res.json({suppliers:r.rows}); }catch(e){next(e);} });
router.post('/suppliers', requireAuth, requireRole('Admin','Manager'), async (req,res,next)=>{ try{
  const b=req.body||{}; if(!String(b.name||'').trim()) throw bad('Supplier name required');
  const name=String(b.name||'').trim(), email=String(b.email||'').trim().toLowerCase(), phone=String(b.phone||'').replace(/\s+/g,'').trim();
  const dup=await query(`SELECT id,name,email,phone FROM suppliers WHERE company_id=$1 AND (
    lower(name)=lower($2)
    OR ($3<>'' AND lower(email)= $3)
    OR ($4<>'' AND regexp_replace(coalesce(phone,''),'\\s+','','g')=$4)
  ) LIMIT 1`,[req.auth.companyId,name,email,phone]);
  if(dup.rows[0]) throw bad('Supplier with same name, email, or phone already exists',409);
  const r=await query(`INSERT INTO suppliers (company_id,name,contact_name,email,phone,address,payment_terms,tax_id,is_active)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[req.auth.companyId,name,b.contactName||'',String(b.email||'').trim(),String(b.phone||'').trim(),b.address||'',b.paymentTerms||'Due on receipt',b.taxId||'',b.isActive!==false]);
  await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'supplier',entityId:r.rows[0].id,action:'create',newValues:r.rows[0],ipAddress:req.ip});
  res.status(201).json({supplier:r.rows[0]});
}catch(e){next(e);}});
router.put('/suppliers/:id', requireAuth, requireRole('Admin','Manager'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid supplier id');
  const b=req.body||{}; if(!String(b.name||'').trim()) throw bad('Supplier name required');
  const name=String(b.name||'').trim(), email=String(b.email||'').trim().toLowerCase(), phone=String(b.phone||'').replace(/\s+/g,'').trim();
  const dup=await query(`SELECT id FROM suppliers WHERE company_id=$1 AND id<>$2 AND (
    lower(name)=lower($3)
    OR ($4<>'' AND lower(email)=$4)
    OR ($5<>'' AND regexp_replace(coalesce(phone,''),'\\s+','','g')=$5)
  ) LIMIT 1`,[req.auth.companyId,id,name,email,phone]);
  if(dup.rows[0]) throw bad('Supplier with same name, email, or phone already exists',409);
  const r=await query(`UPDATE suppliers SET name=$3,contact_name=$4,email=$5,phone=$6,address=$7,payment_terms=$8,tax_id=$9,is_active=$10,updated_at=NOW()
    WHERE company_id=$1 AND id=$2 RETURNING *`,[req.auth.companyId,id,name,b.contactName||'',String(b.email||'').trim(),String(b.phone||'').trim(),b.address||'',b.paymentTerms||'Due on receipt',b.taxId||'',b.isActive!==false]);
  if(!r.rows[0]) throw bad('Supplier not found',404);
  await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'supplier',entityId:id,action:'update',newValues:r.rows[0],ipAddress:req.ip});
  res.json({supplier:r.rows[0]});
}catch(e){next(e);}});
router.delete('/suppliers/:id', requireAuth, requireRole('Admin','Manager'), async (req,res,next)=>{ try{
  const id=Number(req.params.id); if(!id) throw bad('Invalid supplier id');
  try{
    const r=await query('DELETE FROM suppliers WHERE company_id=$1 AND id=$2 RETURNING id',[req.auth.companyId,id]);
    if(!r.rows[0]) throw bad('Supplier not found',404);
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'supplier',entityId:id,action:'delete',ipAddress:req.ip});
    res.json({ok:true});
  }catch(err){
    if(err.code==='23503') throw bad('Supplier has linked records and cannot be deleted. Deactivate instead.',409);
    throw err;
  }
}catch(e){next(e);}});

router.get('/orders', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT po.*, s.name supplier_name, w.name warehouse_name, COALESCE((SELECT SUM(quantity-received_qty) FROM purchase_order_lines pol WHERE pol.purchase_order_id=po.id),0) open_qty
    FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id LEFT JOIN warehouses w ON w.id=po.warehouse_id WHERE po.company_id=$1 ORDER BY po.created_at DESC, po.id DESC LIMIT 200`,[req.auth.companyId]);
  res.json({orders:r.rows});
}catch(e){next(e);}});

router.get('/orders/:id', requireAuth, async (req,res,next)=>{ try{
  const po=await withTransaction(c=>loadPO(c,req.auth.companyId,req.params.id)); res.json({order:po});
}catch(e){next(e);}});

router.post('/orders', requireAuth, requireRole('Admin','Manager'), async (req,res,next)=>{ try{
  const b=req.body||{}; const supplierId=Number(b.supplierId); const warehouseId=Number(b.warehouseId);
  const lines=Array.isArray(b.lines)?b.lines:[]; if(!supplierId||!warehouseId) throw bad('Supplier and warehouse required'); if(!lines.length) throw bad('At least one line required');
  const result=await withTransaction(async c=>{
    const sup=await c.query('SELECT id FROM suppliers WHERE id=$1 AND company_id=$2',[supplierId,req.auth.companyId]); if(!sup.rows[0]) throw bad('Supplier not found',404);
    const wh=await c.query('SELECT id FROM warehouses WHERE id=$1 AND company_id=$2',[warehouseId,req.auth.companyId]); if(!wh.rows[0]) throw bad('Warehouse not found',404);
    let subtotal=0,tax=0; const prepared=[];
    for(const l of lines){
      const pid=Number(l.productId); const qty=roundQty(toNum(l.quantity)); const uc=money(l.unitCostCents); const tp=toNum(l.taxPercent,0);
      if(!pid||qty<=0||uc<0) throw bad('Invalid line'); const p=await c.query('SELECT id,name,sku,track_inventory,can_be_purchased FROM products WHERE id=$1 AND company_id=$2',[pid,req.auth.companyId]);
      if(!p.rows[0]) throw bad('Product not found',404); if(p.rows[0].can_be_purchased===false) throw bad(`${p.rows[0].sku} cannot be purchased`);
      const cals=calcLine(qty,uc,tp); subtotal+=cals.sub; tax+=cals.total-cals.sub; prepared.push({pid,desc:l.description||p.rows[0].name,qty,uc,tp,total:cals.total});
    }
    const poNumber=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'PO'});
    const po=await c.query(`INSERT INTO purchase_orders (company_id,po_number,supplier_id,warehouse_id,status,order_date,expected_date,currency,notes,subtotal_cents,tax_cents,total_cents,created_by)
      VALUES ($1,$2,$3,$4,'Draft',COALESCE($5::date,CURRENT_DATE),$6::date,$7,$8,$9,$10,$11,$12) RETURNING *`,
      [req.auth.companyId,poNumber,supplierId,warehouseId,b.orderDate||null,b.expectedDate||null,b.currency||'USD',b.notes||'',subtotal,tax,subtotal+tax,req.auth.userId]);
    for(const l of prepared){ await c.query(`INSERT INTO purchase_order_lines (company_id,purchase_order_id,product_id,description,quantity,unit_cost_cents,tax_percent,line_total_cents)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[req.auth.companyId,po.rows[0].id,l.pid,l.desc,l.qty,l.uc,l.tp,l.total]); }
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'purchase_order',entityId:po.rows[0].id,fromStatus:null,toStatus:'Draft',userId:req.auth.userId});
    return loadPO(c,req.auth.companyId,po.rows[0].id);
  });
  await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'purchase_order',entityId:result.id,action:'create',newValues:{status:result.status,total_cents:result.total_cents},ipAddress:req.ip});
  res.status(201).json({order:result});
}catch(e){next(e);}});

router.post('/orders/:id/confirm', requireAuth, requireRole('Admin','Manager'), async (req,res,next)=>{ try{
  const result=await withTransaction(async c=>{
    const po=await loadPO(c,req.auth.companyId,req.params.id); if(po.status!=='Draft') throw bad('Only draft POs can be confirmed');
    await c.query("UPDATE purchase_orders SET status='Confirmed',updated_at=NOW() WHERE id=$1",[po.id]);
    await recordStatus({client:c,companyId:req.auth.companyId,entityType:'purchase_order',entityId:po.id,fromStatus:'Draft',toStatus:'Confirmed',userId:req.auth.userId});
    return loadPO(c,req.auth.companyId,po.id);
  }); res.json({order:result});
}catch(e){next(e);}});

router.post('/orders/:id/receive', requireAuth, requireRole('Admin','Manager','Inventory','Purchasing'), async (req,res,next)=>{ try{
  const b=req.body||{}; const items=Array.isArray(b.items)?b.items:[];
  const result=await withTransaction(async c=>{
    const po=await loadPO(c,req.auth.companyId,req.params.id);
    if(!['Confirmed','Partially Received'].includes(po.status)) throw bad('PO not receivable in current status');
    const byLine=new Map(po.lines.map(l=>[l.id,l])); const recvItems=[];
    for(const it of items){
      const line=byLine.get(Number(it.lineId)); if(!line) throw bad('Invalid PO line');
      const qty=roundQty(toNum(it.quantity)); const remaining=roundQty(Number(line.quantity)-Number(line.received_qty));
      if(qty<=0||qty>remaining+0.0001) throw bad(`Invalid receipt qty for ${line.sku}`);
      recvItems.push({line,qty}); await c.query('UPDATE purchase_order_lines SET received_qty=received_qty+$1 WHERE id=$2',[qty,line.id]);
    }
    if(!recvItems.length) throw bad('No receipt items');
    const grnNumber=await nextDocumentNumber({client:c,companyId:req.auth.companyId,docType:'GRN'});
    const whId=Number(b.warehouseId)||po.warehouse_id; const grn=await c.query(`INSERT INTO goods_receipts (company_id,grn_number,purchase_order_id,supplier_id,warehouse_id,status,receipt_date,notes,created_by)
      VALUES ($1,$2,$3,$4,$5,'Posted',COALESCE($6::date,CURRENT_DATE),$7,$8) RETURNING *`,[req.auth.companyId,grnNumber,po.id,po.supplier_id,whId,b.receiptDate||null,b.notes||'',req.auth.userId]);
    for(const r of recvItems){
      await c.query(`INSERT INTO goods_receipt_lines (company_id,goods_receipt_id,purchase_order_line_id,product_id,quantity,unit_cost_cents)
        VALUES ($1,$2,$3,$4,$5,$6)`,[req.auth.companyId,grn.rows[0].id,r.line.id,r.line.product_id,r.qty,money(r.line.unit_cost_cents)]);
      if(r.line.track_inventory!==false) await postMovement({companyId:req.auth.companyId,userId:req.auth.userId,productId:r.line.product_id,warehouseId:whId,movementType:'Purchase Receipt',quantity:r.qty,unitCostCents:money(r.line.unit_cost_cents),referenceType:'goods_receipt',referenceId:grn.rows[0].id,reasonCode:'po_receive',client:c});
    }
    const updated=await loadPO(c,req.auth.companyId,po.id);
    const allRecv=updated.lines.every(l=>roundQty(Number(l.received_qty))>=roundQty(Number(l.quantity))-0.0001);
    const anyRecv=updated.lines.some(l=>Number(l.received_qty)>0);
    const newStatus=allRecv?'Received':anyRecv?'Partially Received':updated.status;
    if(newStatus!==updated.status){ await c.query('UPDATE purchase_orders SET status=$1,updated_at=NOW() WHERE id=$2',[newStatus,updated.id]); await recordStatus({client:c,companyId:req.auth.companyId,entityType:'purchase_order',entityId:updated.id,fromStatus:updated.status,toStatus:newStatus,userId:req.auth.userId}); }
    return {order:await loadPO(c,req.auth.companyId,po.id), receipt:grn.rows[0]};
  });
    await logAudit({companyId:req.auth.companyId,userId:req.auth.userId,entityType:'goods_receipt',entityId:result.receipt.id,action:'create',newValues:{po_id:result.order.id},ipAddress:req.ip});
  res.status(201).json(result);
}catch(e){next(e);}});

router.get('/receipts', requireAuth, async (req,res,next)=>{ try{
  const r=await query(`SELECT gr.*, s.name supplier_name, po.po_number, w.name warehouse_name FROM goods_receipts gr JOIN suppliers s ON s.id=gr.supplier_id JOIN purchase_orders po ON po.id=gr.purchase_order_id JOIN warehouses w ON w.id=gr.warehouse_id WHERE gr.company_id=$1 ORDER BY gr.created_at DESC, gr.id DESC LIMIT 200`,[req.auth.companyId]);
  res.json({receipts:r.rows});
}catch(e){next(e);}});

module.exports = router;
