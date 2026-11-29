const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();
function parseDate(v){ if(!v) return null; const d=new Date(v); return Number.isNaN(d.getTime())?null:d; }
function range(req){
  const period = String(req.query.period||'30d');
  const now = new Date();
  let end = parseDate(req.query.to) || now;
  let start = parseDate(req.query.from);
  if(!start){
    start = new Date(end);
    const map={ '24h':[1,'h'],'3d':[3,'d'],'7d':[7,'d'],'30d':[30,'d'],'3mo':[3,'mo'],'6mo':[6,'mo'],'1y':[1,'y'] };
    const p=map[period]||[30,'d'];
    if(p[1]==='h') start.setHours(start.getHours()-p[0]);
    else if(p[1]==='mo') start.setMonth(start.getMonth()-p[0]);
    else if(p[1]==='y') start.setFullYear(start.getFullYear()-p[0]);
    else start.setDate(start.getDate()-p[0]);
  }
  if(start>end){ const t=start; start=end; end=t; }
  const from = start.toISOString();
  const to = new Date(end.getTime() + (String(req.query.to||'').length<=10 ? 24*3600*1000-1 : 0)).toISOString();
  return {period, from, to};
}
function dayExpr(col){ return "DATE_TRUNC('day', "+col+")"; }

router.get('/inventory', requireAuth, async (req,res,next)=>{ try{
  const cid=req.auth.companyId; const {from,to,period}=range(req);
  const params=[cid,from,to];
  const [moves,trend,types,top,stock]=await Promise.all([
    query(`SELECT sm.id, sm.created_at, sm.movement_type, sm.quantity, sm.unit_cost_cents, sm.reference_type, sm.reference_id, sm.reason_code, sm.notes,
      p.id product_id, p.sku, p.name product_name, w.id warehouse_id, w.name warehouse_name, u.name user_name
      FROM stock_movements sm JOIN products p ON p.id=sm.product_id JOIN warehouses w ON w.id=sm.warehouse_id LEFT JOIN users u ON u.id=sm.created_by
      WHERE sm.company_id=$1 AND sm.created_at >= $2::timestamptz AND sm.created_at <= $3::timestamptz
      ORDER BY sm.created_at DESC, sm.id DESC LIMIT 500`, params),
    query(`SELECT ${dayExpr('sm.created_at')} AS day,
      COALESCE(SUM(CASE WHEN sm.quantity>0 THEN sm.quantity ELSE 0 END),0) qty_in,
      COALESCE(SUM(CASE WHEN sm.quantity<0 THEN ABS(sm.quantity) ELSE 0 END),0) qty_out,
      COALESCE(SUM(CASE WHEN sm.movement_type='Adjustment' THEN ABS(sm.quantity) ELSE 0 END),0) qty_adjusted,
      COUNT(*) movement_count
      FROM stock_movements sm WHERE sm.company_id=$1 AND sm.created_at >= $2::timestamptz AND sm.created_at <= $3::timestamptz
      GROUP BY 1 ORDER BY 1 ASC`, params),
    query(`SELECT sm.movement_type, COUNT(*) count, COALESCE(SUM(ABS(sm.quantity)),0) qty
      FROM stock_movements sm WHERE sm.company_id=$1 AND sm.created_at >= $2::timestamptz AND sm.created_at <= $3::timestamptz
      GROUP BY sm.movement_type ORDER BY count DESC`, params),
    query(`SELECT p.sku, p.name product_name, COALESCE(SUM(CASE WHEN sm.quantity>0 THEN sm.quantity ELSE 0 END),0) qty_in,
      COALESCE(SUM(CASE WHEN sm.quantity<0 THEN ABS(sm.quantity) ELSE 0 END),0) qty_out, COUNT(*) movement_count
      FROM stock_movements sm JOIN products p ON p.id=sm.product_id
      WHERE sm.company_id=$1 AND sm.created_at >= $2::timestamptz AND sm.created_at <= $3::timestamptz
      GROUP BY p.id,p.sku,p.name ORDER BY movement_count DESC, qty_out DESC LIMIT 10`, params),
    query(`SELECT p.id,p.sku,p.name,p.reorder_point,p.track_inventory,p.is_active,
      COALESCE(SUM(sl.on_hand),0) on_hand, COALESCE(SUM(sl.reserved),0) reserved, COALESCE(SUM(sl.available),0) available
      FROM products p LEFT JOIN stock_levels sl ON sl.product_id=p.id AND sl.company_id=p.company_id
      WHERE p.company_id=$1 GROUP BY p.id ORDER BY p.name ASC LIMIT 500`, [cid])
  ]);
  res.json({period,from,to,movements:moves.rows,trend:trend.rows,movementTypes:types.rows,topProducts:top.rows,stock:stock.rows});
}catch(e){next(e)}});

router.get('/sales', requireAuth, async (req,res,next)=>{ try{
  const cid=req.auth.companyId; const {from,to,period}=range(req);
  const params=[cid,from,to];
  const [trend,topCust,topProd,activity,status]=await Promise.all([
    query(`SELECT ${dayExpr('so.order_date::timestamp')} AS day,
      COUNT(*) orders, COALESCE(SUM(so.total_cents),0) total_cents, COALESCE(SUM(so.amount_paid_cents),0) paid_cents
      FROM sales_orders so WHERE so.company_id=$1 AND so.order_date >= $2::date AND so.order_date <= $3::date AND so.status!='Quotation'
      GROUP BY 1 ORDER BY 1 ASC`, params),
    query(`SELECT c.name customer_name, COUNT(DISTINCT so.id) orders, COALESCE(SUM(so.total_cents),0) total_cents
      FROM sales_orders so JOIN customers c ON c.id=so.customer_id
      WHERE so.company_id=$1 AND so.order_date >= $2::date AND so.order_date <= $3::date AND so.status!='Quotation'
      GROUP BY c.id,c.name ORDER BY total_cents DESC LIMIT 10`, params),
    query(`SELECT p.sku, p.name product_name, COALESCE(SUM(sol.quantity),0) qty, COALESCE(SUM(sol.line_subtotal_cents),0) total_cents
      FROM sales_order_lines sol JOIN sales_orders so ON so.id=sol.sales_order_id JOIN products p ON p.id=sol.product_id
      WHERE so.company_id=$1 AND so.order_date >= $2::date AND so.order_date <= $3::date AND so.status!='Quotation'
      GROUP BY p.id,p.sku,p.name ORDER BY total_cents DESC LIMIT 10`, params),
    query(`SELECT so.id, so.order_number, so.status, so.order_date, so.total_cents, so.currency, so.billing_address, so.shipping_address,
      c.name customer_name, w.name warehouse_name, u.name created_by_name,
      COALESCE(json_agg(json_build_object('sku',p.sku,'name',p.name,'quantity',sol.quantity,'unitPriceCents',sol.unit_price_cents,'lineTotalCents',sol.line_subtotal_cents) ORDER BY sol.id) FILTER (WHERE sol.id IS NOT NULL),'[]') items,
      (SELECT string_agg(si.invoice_number, ', ' ORDER BY si.id) FROM sales_invoices si WHERE si.sales_order_id=so.id AND si.company_id=so.company_id) invoice_numbers,
      (SELECT string_agg(dn.delivery_number, ', ' ORDER BY dn.id) FROM delivery_notes dn WHERE dn.sales_order_id=so.id AND dn.company_id=so.company_id) delivery_numbers
      FROM sales_orders so JOIN customers c ON c.id=so.customer_id LEFT JOIN warehouses w ON w.id=so.warehouse_id LEFT JOIN users u ON u.id=so.created_by
      LEFT JOIN sales_order_lines sol ON sol.sales_order_id=so.id AND sol.company_id=so.company_id LEFT JOIN products p ON p.id=sol.product_id
      WHERE so.company_id=$1 AND so.order_date >= $2::date AND so.order_date <= $3::date AND so.status!='Quotation'
      GROUP BY so.id,c.name,w.name,u.name ORDER BY so.order_date DESC, so.id DESC LIMIT 300`, params),
    query(`SELECT so.status, COUNT(*) count, COALESCE(SUM(so.total_cents),0) total_cents
      FROM sales_orders so WHERE so.company_id=$1 AND so.order_date >= $2::date AND so.order_date <= $3::date AND so.status!='Quotation'
      GROUP BY so.status ORDER BY count DESC`, params)
  ]);
  res.json({period,from,to,trend:trend.rows,topCustomers:topCust.rows,topProducts:topProd.rows,activity:activity.rows,statuses:status.rows});
}catch(e){next(e)}});

router.get('/purchase', requireAuth, async (req,res,next)=>{ try{
  const cid=req.auth.companyId; const {from,to,period}=range(req);
  const params=[cid,from,to];
  const [trend,topSupp,topProd,activity,status]=await Promise.all([
    query(`SELECT ${dayExpr('po.order_date::timestamp')} AS day,
      COUNT(*) orders, COALESCE(SUM(po.total_cents),0) total_cents
      FROM purchase_orders po WHERE po.company_id=$1 AND po.order_date >= $2::date AND po.order_date <= $3::date
      GROUP BY 1 ORDER BY 1 ASC`, params),
    query(`SELECT s.name supplier_name, COUNT(DISTINCT po.id) orders, COALESCE(SUM(po.total_cents),0) total_cents
      FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id
      WHERE po.company_id=$1 AND po.order_date >= $2::date AND po.order_date <= $3::date
      GROUP BY s.id,s.name ORDER BY total_cents DESC LIMIT 10`, params),
    query(`SELECT p.sku, p.name product_name, COALESCE(SUM(pol.quantity),0) qty, COALESCE(SUM(pol.line_total_cents),0) total_cents
      FROM purchase_order_lines pol JOIN purchase_orders po ON po.id=pol.purchase_order_id JOIN products p ON p.id=pol.product_id
      WHERE po.company_id=$1 AND po.order_date >= $2::date AND po.order_date <= $3::date
      GROUP BY p.id,p.sku,p.name ORDER BY total_cents DESC LIMIT 10`, params),
    query(`SELECT po.id, po.po_number, po.status, po.order_date, po.total_cents, po.currency, po.expected_date,
      s.name supplier_name, s.address supplier_address, w.name warehouse_name, u.name created_by_name,
      COALESCE(json_agg(json_build_object('sku',p.sku,'name',p.name,'quantity',pol.quantity,'receivedQty',pol.received_qty,'unitCostCents',pol.unit_cost_cents,'lineTotalCents',pol.line_total_cents) ORDER BY pol.id) FILTER (WHERE pol.id IS NOT NULL),'[]') items,
      (SELECT string_agg(gr.grn_number, ', ' ORDER BY gr.id) FROM goods_receipts gr WHERE gr.purchase_order_id=po.id AND gr.company_id=po.company_id) grn_numbers
      FROM purchase_orders po JOIN suppliers s ON s.id=po.supplier_id LEFT JOIN warehouses w ON w.id=po.warehouse_id LEFT JOIN users u ON u.id=po.created_by
      LEFT JOIN purchase_order_lines pol ON pol.purchase_order_id=po.id AND pol.company_id=po.company_id LEFT JOIN products p ON p.id=pol.product_id
      WHERE po.company_id=$1 AND po.order_date >= $2::date AND po.order_date <= $3::date
      GROUP BY po.id,s.name,s.address,w.name,u.name ORDER BY po.order_date DESC, po.id DESC LIMIT 300`, params),
    query(`SELECT po.status, COUNT(*) count, COALESCE(SUM(po.total_cents),0) total_cents
      FROM purchase_orders po WHERE po.company_id=$1 AND po.order_date >= $2::date AND po.order_date <= $3::date
      GROUP BY po.status ORDER BY count DESC`, params)
  ]);
  res.json({period,from,to,trend:trend.rows,topSuppliers:topSupp.rows,topProducts:topProd.rows,activity:activity.rows,statuses:status.rows});
}catch(e){next(e)}});

module.exports = router;
