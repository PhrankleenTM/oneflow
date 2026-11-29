const express = require("express");
const { query, withTransaction } = require("../db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { cleanString, parseId, toNum } = require("../utils/validate");
const { logAudit } = require("../utils/audit");
const { postMovement } = require("../services/stock");

const router = express.Router();
const canWrite = requireRole("Admin","Inventory","Purchase","Production");
const allowedTypes = ["Raw Material","Finished Good","Semi-Finished","Service","Non-Inventory"];

router.get("/products", requireAuth, async (req,res,next)=>{ try{
  const q = cleanString(req.query.q,100).toLowerCase(); const params=[req.user.company_id];
  let where="WHERE company_id=$1";
  if(q){ params.push(`%${q}%`); where += ` AND (lower(sku) LIKE $2 OR lower(name) LIKE $2 OR lower(category) LIKE $2)`; }
  const r = await query(`SELECT * FROM products ${where} ORDER BY id DESC LIMIT 300`, params);
  res.json({products:r.rows});
}catch(e){next(e)}});

router.post("/products", requireAuth, canWrite, async (req,res,next)=>{ try{
  const b=req.body; const sku=cleanString(b.sku,100), name=cleanString(b.name,255), type=cleanString(b.type,30);
  if(!sku||!name||!allowedTypes.includes(type)) return res.status(400).json({error:"sku, name, valid type required"});
  const unitCost = Math.max(0, Math.trunc(toNum(b.unitCostCents!==undefined?b.unitCostCents:b.avgCostCents,0)));
  const track = b.trackInventory!==undefined ? !!b.trackInventory : !['Service','Non-Inventory'].includes(type);
  const canBeSold = b.canBeSold!==undefined ? !!b.canBeSold : true;
  const canBePurchased = b.canBePurchased!==undefined ? !!b.canBePurchased : true;
  const r = await query(
    `INSERT INTO products (company_id,sku,name,description,category,uom_id,type,costing_method,avg_cost_cents,list_price_cents,reorder_point,safety_stock,lead_time_days,track_inventory,can_be_sold,can_be_purchased,can_be_manufactured,is_active,created_by,updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'Weighted Average',$8,$9,$10,$11,$12,$13,$14,$15,$16,true,$17,$17) RETURNING *`,
    [req.user.company_id, sku, name, cleanString(b.description,2000), cleanString(b.category,100), parseId(b.uomId), type, unitCost, Math.max(0,Math.trunc(toNum(b.listPriceCents,0))), toNum(b.reorderPoint,0), toNum(b.safetyStock,0), Math.max(0,Math.trunc(toNum(b.leadTimeDays,0))), track, canBeSold, canBePurchased, !!b.canBeManufactured, req.user.id]
  );
  await logAudit({companyId:req.user.company_id,userId:req.user.id,entityType:"product",entityId:r.rows[0].id,action:"create",newValues:r.rows[0]});
  res.status(201).json({product:r.rows[0]});
}catch(e){ if(e.code==='23505') return res.status(409).json({error:"SKU already exists"}); next(e)}});

router.put("/products/:id", requireAuth, canWrite, async (req,res,next)=>{ try{
  const id=parseId(req.params.id); if(!id) return res.status(400).json({error:"Invalid id"});
  const cur=await query("SELECT * FROM products WHERE id=$1 AND company_id=$2",[id,req.user.company_id]);
  if(!cur.rowCount) return res.status(404).json({error:"Product not found"});
  const p=cur.rows[0], b=req.body; const type=b.type?cleanString(b.type,30):p.type;
  if(!allowedTypes.includes(type)) return res.status(400).json({error:"Invalid type"});
  const unitCost = b.unitCostCents!==undefined ? Math.max(0,Math.trunc(toNum(b.unitCostCents,0))) : (b.avgCostCents!==undefined?Math.max(0,Math.trunc(toNum(b.avgCostCents,0))):p.avg_cost_cents);
  const r=await query(
    `UPDATE products SET sku=$1,name=$2,description=$3,category=$4,type=$5,avg_cost_cents=$6,list_price_cents=$7,reorder_point=$8,safety_stock=$9,lead_time_days=$10,track_inventory=$11,can_be_sold=$12,can_be_purchased=$13,can_be_manufactured=$14,is_active=$15,updated_by=$16,updated_at=NOW()
     WHERE id=$17 AND company_id=$18 RETURNING *`,
    [cleanString(b.sku,100)||p.sku, cleanString(b.name,255)||p.name, b.description!==undefined?cleanString(b.description,2000):p.description, b.category!==undefined?cleanString(b.category,100):p.category, type, unitCost, b.listPriceCents!==undefined?Math.max(0,Math.trunc(toNum(b.listPriceCents,0))):p.list_price_cents, b.reorderPoint!==undefined?Math.max(0,toNum(b.reorderPoint,0)):p.reorder_point, b.safetyStock!==undefined?toNum(b.safetyStock,0):p.safety_stock, b.leadTimeDays!==undefined?Math.max(0,Math.trunc(toNum(b.leadTimeDays,0))):p.lead_time_days, b.trackInventory!==undefined?!!b.trackInventory:p.track_inventory, b.canBeSold!==undefined?!!b.canBeSold:p.can_be_sold, b.canBePurchased!==undefined?!!b.canBePurchased:p.can_be_purchased, b.canBeManufactured!==undefined?!!b.canBeManufactured:p.can_be_manufactured, b.isActive!==undefined?!!b.isActive:p.is_active, req.user.id, id, req.user.company_id]
  );
  await logAudit({companyId:req.user.company_id,userId:req.user.id,entityType:"product",entityId:id,action:"update",oldValues:p,newValues:r.rows[0]});
  res.json({product:r.rows[0]});
}catch(e){ if(e.code==='23505') return res.status(409).json({error:"SKU already exists"}); next(e)}});

router.get("/warehouses", requireAuth, async (req,res,next)=>{ try{
  const r=await query("SELECT * FROM warehouses WHERE company_id=$1 ORDER BY id ASC",[req.user.company_id]);
  res.json({warehouses:r.rows});
}catch(e){next(e)}});

router.post("/warehouses", requireAuth, canWrite, async (req,res,next)=>{ try{
  const name=cleanString(req.body.name,200); if(!name) return res.status(400).json({error:"Name required"});
  const r=await query(`INSERT INTO warehouses (company_id,name,code,address,is_active) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.user.company_id,name,cleanString(req.body.code,50)||null,cleanString(req.body.address,1000),req.body.isActive!==false]);
  const wh=r.rows[0];
  res.status(201).json({warehouse:wh});
}catch(e){next(e)}});

router.get("/stock", requireAuth, async (req,res,next)=>{ try{
  const params=[req.user.company_id]; let where="WHERE sl.company_id=$1";
  const wid=parseId(req.query.warehouseId); if(wid){params.push(wid); where+=` AND sl.warehouse_id=${params.length}`;}
  const r=await query(
    `SELECT sl.*, p.sku, p.name AS product_name, p.type AS product_type, p.reorder_point, w.name AS warehouse_name,
            COALESCE(rv.reserved,0) reserved_qty, GREATEST(sl.on_hand-COALESCE(rv.reserved,0),0) available_qty
     FROM stock_levels sl JOIN products p ON p.id=sl.product_id JOIN warehouses w ON w.id=sl.warehouse_id
     LEFT JOIN (SELECT warehouse_id,product_id,SUM(quantity) reserved FROM sales_reservations WHERE company_id=$1 AND status='Active' GROUP BY 1,2) rv ON rv.warehouse_id=sl.warehouse_id AND rv.product_id=sl.product_id
     ${where} ORDER BY p.name ASC LIMIT 1000`, params);
  res.json({stock:r.rows});
}catch(e){next(e)}});

router.get("/reorder", requireAuth, async (req,res,next)=>{ try{
  const r=await query(
    `SELECT p.id,p.sku,p.name,p.type,p.reorder_point,p.avg_cost_cents,p.list_price_cents,
            COALESCE(SUM(sl.on_hand),0) on_hand_qty,
            COALESCE(SUM(rv.reserved),0) reserved_qty,
            COALESCE(SUM(sl.on_hand),0)-COALESCE(SUM(rv.reserved),0) available_qty
     FROM products p
     LEFT JOIN stock_levels sl ON sl.company_id=p.company_id AND sl.product_id=p.id
     LEFT JOIN (SELECT product_id,SUM(quantity) reserved FROM sales_reservations WHERE company_id=$1 AND status='Active' GROUP BY product_id) rv ON rv.product_id=p.id
     WHERE p.company_id=$1 AND p.is_active=true AND p.track_inventory=true AND p.can_be_purchased=true AND COALESCE(p.reorder_point,0)>0
     GROUP BY p.id
     HAVING COALESCE(SUM(sl.on_hand),0)-COALESCE(SUM(rv.reserved),0) <= p.reorder_point
     ORDER BY p.name ASC`, [req.user.company_id]);
  res.json({items:r.rows});
}catch(e){next(e);}});

router.get("/movements", requireAuth, async (req,res,next)=>{ try{
  const params=[req.user.company_id]; let where="WHERE sm.company_id=$1";
  const pid=parseId(req.query.productId); if(pid){params.push(pid); where+=` AND sm.product_id=$${params.length}`;}
  const r=await query(
    `SELECT sm.*, p.sku,p.name AS product_name, w.name AS warehouse_name, u.name AS created_by_name
     FROM stock_movements sm JOIN products p ON p.id=sm.product_id JOIN warehouses w ON w.id=sm.warehouse_id LEFT JOIN users u ON u.id=sm.created_by
     ${where} ORDER BY sm.created_at DESC, sm.id DESC LIMIT 300`, params);
  res.json({movements:r.rows});
}catch(e){next(e)}});

router.post("/adjustments", requireAuth, canWrite, async (req,res,next)=>{ try{
  const b=req.body;
  const lines = Array.isArray(b.lines) ? b.lines : [{productId:b.productId,quantity:b.quantity,direction:b.direction,reasonCode:b.reasonCode,notes:b.notes,referenceId:b.referenceId}];
  const warehouseId = parseId(b.warehouseId);
  if(!warehouseId) return res.status(400).json({error:"warehouseId required"});
  const results=[];
  for(const l of lines){
    const productId=parseId(l.productId); const qty=toNum(l.quantity);
    const signed=(l.direction==='decrease' || qty<0) ? -Math.abs(qty) : Math.abs(qty);
    if(!productId||!Number.isFinite(qty)||qty===0) return res.status(400).json({error:"productId and non-zero quantity required"});
    const result = await postMovement({companyId:req.user.company_id,userId:req.user.id,productId,warehouseId,movementType:"Adjustment",quantity:signed,reasonCode:cleanString(l.reasonCode||b.reasonCode||b.reason,100)||null,notes:cleanString(l.notes||b.notes,500)||null,referenceType:"Adjustment",referenceId:cleanString(l.referenceId||b.referenceId,100)||null});
    await logAudit({companyId:req.user.company_id,userId:req.user.id,entityType:"stock_adjustment",entityId:result.movement.id,action:"create",newValues:{productId,warehouseId,quantity:signed}});
    results.push(result);
  }
  res.status(201).json({ok:true,results,count:results.length,movement:results[0]?.movement||null});
}catch(e){next(e)}});

router.post("/receipts", requireAuth, canWrite, async (req,res,next)=>{ try{
  const b=req.body; const warehouseId=parseId(b.warehouseId); const lines=Array.isArray(b.lines)?b.lines:[];
  if(!warehouseId||!lines.length) return res.status(400).json({error:"warehouseId and lines required"});
  const results=[];
  for(const l of lines){
    const productId=parseId(l.productId); const qty=toNum(l.quantity);
    if(!productId||!Number.isFinite(qty)||qty<=0) return res.status(400).json({error:"Valid productId and positive quantity required"});
    const r=await postMovement({companyId:req.user.company_id,userId:req.user.id,productId,warehouseId,movementType:"Inventory Receipt",quantity:Math.abs(qty),referenceType:"Inventory Receipt",reasonCode:"manual_receipt",notes:cleanString(b.note||b.notes,500)||null});
    results.push(r);
  }
  res.status(201).json({ok:true,results,count:results.length});
}catch(e){next(e)}});

router.post("/deliveries", requireAuth, canWrite, async (req,res,next)=>{ try{
  const b=req.body; const warehouseId=parseId(b.warehouseId); const lines=Array.isArray(b.lines)?b.lines:[];
  if(!warehouseId||!lines.length) return res.status(400).json({error:"warehouseId and lines required"});
  const results=[];
  for(const l of lines){
    const productId=parseId(l.productId); const qty=toNum(l.quantity);
    if(!productId||!Number.isFinite(qty)||qty<=0) return res.status(400).json({error:"Valid productId and positive quantity required"});
    const r=await postMovement({companyId:req.user.company_id,userId:req.user.id,productId,warehouseId,movementType:"Inventory Issue",quantity:-Math.abs(qty),referenceType:"Inventory Issue",reasonCode:"manual_issue",notes:cleanString(b.note||b.notes,500)||null});
    results.push(r);
  }
  res.status(201).json({ok:true,results,count:results.length});
}catch(e){next(e)}});

router.post('/import-csv', requireAuth, canWrite, async (req,res,next)=>{ try{
  const b=req.body; const warehouseId=parseId(b.warehouseId); const rows=Array.isArray(b.rows)?b.rows:[];
  if(!warehouseId) return res.status(400).json({error:'warehouseId required'});
  if(!rows.length) return res.status(400).json({error:'rows required'});
  if(rows.length>2000) return res.status(400).json({error:'Max 2000 rows'});
  const wh=await query('SELECT id,name FROM warehouses WHERE id=$1 AND company_id=$2',[warehouseId,req.user.company_id]);
  if(!wh.rowCount) return res.status(404).json({error:'Warehouse not found'});
  const report=[];
  for(let i=0;i<rows.length;i++){
    const row=rows[i]||{}; const rowNo=i+1;
    const sku=cleanString(row.sku,100); const name=cleanString(row.name,255); const category=cleanString(row.category,100);
    const qty=toNum(row.quantity);
    const rawUnitPrice = String(row.unit_price??row.unit_cost??'').trim().replace(/,/g,'');
    const hasUnitPrice = (row.unit_price!==undefined && row.unit_price!==null && String(row.unit_price).trim()!=='') || (row.unit_cost!==undefined && row.unit_cost!==null && String(row.unit_cost).trim()!=='');
    const unitPriceNum = hasUnitPrice ? Number(rawUnitPrice) : null;
    const unitPrice = hasUnitPrice ? Math.max(0, Math.trunc(unitPriceNum*100)) : null;
    const rawReorder = String(row.reorder_level??row.reorder_point??'').trim().replace(/,/g,'');
    const hasReorder = (row.reorder_level!==undefined && row.reorder_level!==null && rawReorder!=='') || (row.reorder_point!==undefined && row.reorder_point!==null && String(row.reorder_point).trim()!=='');
    const reorderNum = hasReorder ? Number(rawReorder) : null;
    const reorderPoint = hasReorder ? Math.max(0, toNum(reorderNum,0)) : null;
    if(!sku){ report.push({row:rowNo,sku,name,category,quantity:row.quantity,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'error',error:'sku required'}); continue; }
    if(!name){ report.push({row:rowNo,sku,name,category,quantity:row.quantity,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'error',error:'name required'}); continue; }
    if(!Number.isFinite(qty)||qty<=0){ report.push({row:rowNo,sku,name,category,quantity:row.quantity,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'error',error:'quantity must be > 0'}); continue; }
    if(hasUnitPrice && (!Number.isFinite(unitPriceNum) || unitPriceNum<0)){ report.push({row:rowNo,sku,name,category,quantity:row.quantity,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'error',error:'unit_price must be >= 0'}); continue; }
    if(hasReorder && (!Number.isFinite(reorderNum) || reorderNum<0)){ report.push({row:rowNo,sku,name,category,quantity:row.quantity,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'error',error:'reorder_level must be >= 0'}); continue; }
    try{
      await withTransaction(async client=>{
        let p=await client.query('SELECT * FROM products WHERE company_id=$1 AND lower(sku)=lower($2) LIMIT 1',[req.user.company_id,sku]);
        let action='updated';
        if(!p.rowCount){
          const ins=await client.query(
            "INSERT INTO products (company_id,sku,name,description,category,type,costing_method,avg_cost_cents,list_price_cents,reorder_point,safety_stock,lead_time_days,track_inventory,can_be_sold,can_be_purchased,can_be_manufactured,is_active,created_by,updated_by) VALUES ($1,$2,$3,'',$4,'Finished Good','Weighted Average',0,$5,$6,0,0,true,true,true,false,true,$7,$7) RETURNING *",
            [req.user.company_id,sku,name,category,unitPrice??0,reorderPoint??0,req.user.id]
          );
          p=ins; action='created';
          await logAudit({companyId:req.user.company_id,userId:req.user.id,entityType:'product',entityId:ins.rows[0].id,action:'create',newValues:{sku,name,category,list_price_cents:unitPrice??0,reorder_point:reorderPoint??0,source:'csv_import'}});
        } else {
          const cur=p.rows[0];
          const upd=await client.query('UPDATE products SET name=$1,category=$2,list_price_cents=COALESCE($3,list_price_cents),reorder_point=COALESCE($4,reorder_point),updated_by=$5,updated_at=NOW() WHERE id=$6 AND company_id=$7 RETURNING *',[name,category,unitPrice,reorderPoint,req.user.id,cur.id,req.user.company_id]);
          p=upd;
          await logAudit({companyId:req.user.company_id,userId:req.user.id,entityType:'product',entityId:cur.id,action:'update',oldValues:{name:cur.name,category:cur.category,list_price_cents:cur.list_price_cents,reorder_point:cur.reorder_point},newValues:{name,category,list_price_cents:upd.rows[0].list_price_cents,reorder_point:upd.rows[0].reorder_point,source:'csv_import'}});
        }
        const prod=p.rows[0];
        await postMovement({companyId:req.user.company_id,userId:req.user.id,productId:prod.id,warehouseId,movementType:'Adjustment',quantity:qty,referenceType:'CSV Import',referenceId:sku,reasonCode:'csv_import',notes:'CSV stock import',client});
        report.push({row:rowNo,sku,name,category,quantity:qty,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'ok',action,productId:prod.id});
      });
    }catch(err){
      report.push({row:rowNo,sku,name,category,quantity:row.quantity,unit_price:row.unit_price??row.unit_cost,reorder_level:row.reorder_level,status:'error',error:err.message||'failed'});
    }
  }
  const ok=report.filter(r=>r.status==='ok').length;
  res.status(201).json({ok:true,warehouse:wh.rows[0],imported:ok,failed:report.length-ok,rows:report});
}catch(e){next(e)}});

module.exports = router;
