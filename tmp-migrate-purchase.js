
const {pool}=require('./server/db');
(async()=>{
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  await c.query(`CREATE TABLE IF NOT EXISTS suppliers (
    id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES company_settings(id),
    name VARCHAR(255) NOT NULL, contact_name VARCHAR(255) NOT NULL DEFAULT '', email VARCHAR(255) NOT NULL DEFAULT '',
    phone VARCHAR(50) NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', payment_terms VARCHAR(100) NOT NULL DEFAULT 'Due on receipt',
    tax_id VARCHAR(100) NOT NULL DEFAULT '', is_active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await c.query(`CREATE TABLE IF NOT EXISTS purchase_orders (
    id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES company_settings(id),
    po_number VARCHAR(50) NOT NULL, supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    warehouse_id INTEGER REFERENCES warehouses(id), status VARCHAR(30) NOT NULL DEFAULT 'Draft'
      CHECK (status IN ('Draft','Confirmed','Partially Received','Received','Cancelled','Closed')),
    order_date DATE NOT NULL DEFAULT CURRENT_DATE, expected_date DATE,
    currency VARCHAR(10) NOT NULL DEFAULT 'USD', notes TEXT NOT NULL DEFAULT '',
    subtotal_cents BIGINT NOT NULL DEFAULT 0, tax_cents BIGINT NOT NULL DEFAULT 0, total_cents BIGINT NOT NULL DEFAULT 0,
    created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, po_number)
  )`);
  await c.query(`CREATE TABLE IF NOT EXISTS purchase_order_lines (
    id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES company_settings(id),
    purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id), description TEXT NOT NULL DEFAULT '',
    quantity NUMERIC(14,3) NOT NULL, received_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
    unit_cost_cents BIGINT NOT NULL DEFAULT 0, tax_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
    line_total_cents BIGINT NOT NULL DEFAULT 0
  )`);
  await c.query(`CREATE TABLE IF NOT EXISTS goods_receipts (
    id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES company_settings(id),
    grn_number VARCHAR(50) NOT NULL, purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id),
    supplier_id INTEGER NOT NULL REFERENCES suppliers(id), warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
    status VARCHAR(30) NOT NULL DEFAULT 'Posted' CHECK (status IN ('Draft','Posted','Cancelled')),
    receipt_date DATE NOT NULL DEFAULT CURRENT_DATE, notes TEXT NOT NULL DEFAULT '',
    created_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(company_id, grn_number)
  )`);
  await c.query(`CREATE TABLE IF NOT EXISTS goods_receipt_lines (
    id SERIAL PRIMARY KEY, company_id INTEGER NOT NULL REFERENCES company_settings(id),
    goods_receipt_id INTEGER NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
    purchase_order_line_id INTEGER NOT NULL REFERENCES purchase_order_lines(id),
    product_id INTEGER NOT NULL REFERENCES products(id), quantity NUMERIC(14,3) NOT NULL, unit_cost_cents BIGINT NOT NULL DEFAULT 0
  )`);
  await c.query('COMMIT'); console.log('ok');
 }catch(e){ await c.query('ROLLBACK'); console.error(e); process.exit(1);} finally{ c.release(); await pool.end(); }
})();

