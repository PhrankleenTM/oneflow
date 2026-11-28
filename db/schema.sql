DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

CREATE TABLE company_settings (
  id SERIAL PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  legal_name VARCHAR(255) NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  billing_address TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  tax_rate NUMERIC(7,4) NOT NULL DEFAULT 0,
  logo_path TEXT,
  email_from VARCHAR(255) NOT NULL DEFAULT '',
  email_reply_to VARCHAR(255) NOT NULL DEFAULT '',
  timezone VARCHAR(100) NOT NULL DEFAULT 'UTC',
  fiscal_year_start_month INTEGER NOT NULL DEFAULT 1,
  quote_validity_days INTEGER NOT NULL DEFAULT 30,
  invoice_due_days INTEGER NOT NULL DEFAULT 30,
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  name VARCHAR(200) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(50) NOT NULL CHECK (role IN ('Admin','Sales','Inventory','Purchase','Production','Finance','Viewer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX users_company_email_active_idx ON users(company_id, lower(email)) WHERE deleted_at IS NULL;

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER REFERENCES company_settings(id),
  user_id INTEGER REFERENCES users(id),
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  action VARCHAR(50) NOT NULL,
  old_values JSONB,
  new_values JSONB,
  metadata JSONB,
  ip_address VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX audit_logs_entity_idx ON audit_logs(entity_type, entity_id);
CREATE INDEX audit_logs_company_created_idx ON audit_logs(company_id, created_at DESC);

CREATE TABLE document_status_history (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  from_status VARCHAR(50),
  to_status VARCHAR(50) NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  metadata JSONB,
  changed_by INTEGER REFERENCES users(id),
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX document_status_history_entity_idx ON document_status_history(entity_type, entity_id, changed_at DESC);

CREATE TABLE document_sequences (
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  doc_type VARCHAR(50) NOT NULL,
  next_value INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (company_id, doc_type)
);

CREATE TABLE units_of_measure (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  name VARCHAR(50) NOT NULL,
  symbol VARCHAR(20) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE warehouses (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  name VARCHAR(200) NOT NULL,
  code VARCHAR(50),
  address TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  sku VARCHAR(100) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category VARCHAR(100) NOT NULL DEFAULT '',
  uom_id INTEGER REFERENCES units_of_measure(id),
  type VARCHAR(30) NOT NULL CHECK (type IN ('Raw Material','Finished Good','Semi-Finished','Service','Non-Inventory')),
  costing_method VARCHAR(30) NOT NULL DEFAULT 'Weighted Average',
  avg_cost_cents BIGINT NOT NULL DEFAULT 0,
  list_price_cents BIGINT NOT NULL DEFAULT 0,
  reorder_point NUMERIC(14,3) NOT NULL DEFAULT 0,
  safety_stock NUMERIC(14,3) NOT NULL DEFAULT 0,
  lead_time_days INTEGER NOT NULL DEFAULT 0,
  preferred_supplier_id INTEGER,
  track_inventory BOOLEAN NOT NULL DEFAULT TRUE,
  can_be_sold BOOLEAN NOT NULL DEFAULT FALSE,
  can_be_purchased BOOLEAN NOT NULL DEFAULT FALSE,
  can_be_manufactured BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX products_company_sku_active_idx ON products(company_id, lower(sku)) WHERE deleted_at IS NULL;

CREATE TABLE stock_levels (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  on_hand NUMERIC(14,3) NOT NULL DEFAULT 0,
  reserved NUMERIC(14,3) NOT NULL DEFAULT 0,
  available NUMERIC(14,3) NOT NULL DEFAULT 0,
  incoming NUMERIC(14,3) NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, warehouse_id),
  CONSTRAINT stock_levels_non_negative CHECK (on_hand >= 0 AND reserved >= 0 AND available >= 0 AND incoming >= 0)
);

CREATE TABLE stock_movements (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  movement_type VARCHAR(50) NOT NULL CHECK (movement_type IN (
    'Purchase Receipt','Sales Issue','Manufacturing Issue','Manufacturing Receipt','Adjustment','Transfer','RMA Receipt','Credit Note Return'
  )),
  quantity NUMERIC(14,3) NOT NULL,
  unit_cost_cents BIGINT NOT NULL DEFAULT 0,
  reference_type VARCHAR(50),
  reference_id VARCHAR(100),
  reason_code VARCHAR(100),
  notes TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX stock_movements_product_idx ON stock_movements(product_id, created_at DESC);
CREATE INDEX stock_movements_reference_idx ON stock_movements(reference_type, reference_id);

CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  code VARCHAR(50),
  name VARCHAR(255) NOT NULL,
  legal_name VARCHAR(255) NOT NULL DEFAULT '',
  email VARCHAR(255),
  phone VARCHAR(100),
  website VARCHAR(255),
  tax_id VARCHAR(100),
  billing_address TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  payment_terms VARCHAR(100) NOT NULL DEFAULT 'Due on receipt',
  credit_limit_cents BIGINT NOT NULL DEFAULT 0,
  credit_hold BOOLEAN NOT NULL DEFAULT FALSE,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  price_tier VARCHAR(50) NOT NULL DEFAULT 'Standard',
  default_pricelist_id INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX customers_company_idx ON customers(company_id) WHERE deleted_at IS NULL;

CREATE TABLE customer_contacts (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(255),
  phone VARCHAR(100),
  role VARCHAR(100) NOT NULL DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE customer_addresses (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('Billing','Shipping','Other')),
  label VARCHAR(100) NOT NULL DEFAULT '',
  line1 TEXT NOT NULL DEFAULT '',
  line2 TEXT NOT NULL DEFAULT '',
  city VARCHAR(100) NOT NULL DEFAULT '',
  state VARCHAR(100) NOT NULL DEFAULT '',
  postal_code VARCHAR(50) NOT NULL DEFAULT '',
  country VARCHAR(100) NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE pricelists (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  name VARCHAR(150) NOT NULL,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from DATE,
  valid_to DATE,
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE pricelist_items (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  pricelist_id INTEGER NOT NULL REFERENCES pricelists(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  min_qty NUMERIC(14,3) NOT NULL DEFAULT 1,
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  discount_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  start_date DATE,
  end_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT pricelist_items_qty_check CHECK (min_qty > 0),
  CONSTRAINT pricelist_items_price_check CHECK (unit_price_cents >= 0),
  CONSTRAINT pricelist_items_discount_check CHECK (discount_percent >= 0 AND discount_percent <= 100)
);
CREATE INDEX pricelist_items_lookup_idx ON pricelist_items(pricelist_id, product_id, min_qty DESC);

CREATE TABLE sales_quotes (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  quote_number VARCHAR(50) NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  contact_id INTEGER REFERENCES customer_contacts(id),
  pricelist_id INTEGER REFERENCES pricelists(id),
  opportunity_name VARCHAR(255) NOT NULL DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Sent','Accepted','Rejected','Expired','Converted','Cancelled')),
  quote_date DATE NOT NULL DEFAULT CURRENT_DATE,
  expiry_date DATE,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  payment_terms VARCHAR(100) NOT NULL DEFAULT 'Due on receipt',
  billing_address TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  terms TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  discount_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents BIGINT NOT NULL DEFAULT 0,
  shipping_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL DEFAULT 0,
  margin_cents BIGINT NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  parent_quote_id INTEGER REFERENCES sales_quotes(id),
  converted_sales_order_id INTEGER,
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  esign_status VARCHAR(30) NOT NULL DEFAULT 'Not Requested',
  esign_envelope_id VARCHAR(255),
  portal_token VARCHAR(255),
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, quote_number)
);

CREATE TABLE sales_quote_lines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  quote_id INTEGER NOT NULL REFERENCES sales_quotes(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  description TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14,3) NOT NULL,
  uom VARCHAR(50) NOT NULL DEFAULT '',
  unit_cost_cents BIGINT NOT NULL DEFAULT 0,
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  discount_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  tax_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  line_subtotal_cents BIGINT NOT NULL DEFAULT 0,
  line_discount_cents BIGINT NOT NULL DEFAULT 0,
  line_tax_cents BIGINT NOT NULL DEFAULT 0,
  line_total_cents BIGINT NOT NULL DEFAULT 0,
  is_optional BOOLEAN NOT NULL DEFAULT FALSE,
  accepted_optional BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT sales_quote_lines_qty_check CHECK (quantity > 0)
);

CREATE TABLE sales_orders (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  order_number VARCHAR(50) NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  quote_id INTEGER REFERENCES sales_quotes(id),
  warehouse_id INTEGER REFERENCES warehouses(id),
  pricelist_id INTEGER REFERENCES pricelists(id),
  status VARCHAR(30) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Quotation','Draft','Confirmed','Partially Delivered','Delivered','Partially Invoiced','Invoiced','Closed','Cancelled')),
  order_date DATE NOT NULL DEFAULT CURRENT_DATE,
  requested_date DATE,
  promised_date DATE,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  payment_terms VARCHAR(100) NOT NULL DEFAULT 'Due on receipt',
  billing_address TEXT NOT NULL DEFAULT '',
  shipping_address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  internal_notes TEXT NOT NULL DEFAULT '',
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  discount_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents BIGINT NOT NULL DEFAULT 0,
  shipping_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL DEFAULT 0,
  amount_invoiced_cents BIGINT NOT NULL DEFAULT 0,
  amount_paid_cents BIGINT NOT NULL DEFAULT 0,
  balance_due_cents BIGINT NOT NULL DEFAULT 0,
  credit_check_status VARCHAR(30) NOT NULL DEFAULT 'Not Checked',
  reservation_status VARCHAR(30) NOT NULL DEFAULT 'Not Reserved',
  approval_status VARCHAR(30) NOT NULL DEFAULT 'Not Required',
  fulfillment_status VARCHAR(30) NOT NULL DEFAULT 'Unfulfilled',
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, order_number)
);

CREATE TABLE sales_order_lines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  sales_order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  description TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14,3) NOT NULL,
  delivered_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  invoiced_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  reserved_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  uom VARCHAR(50) NOT NULL DEFAULT '',
  unit_cost_cents BIGINT NOT NULL DEFAULT 0,
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  discount_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  tax_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  line_subtotal_cents BIGINT NOT NULL DEFAULT 0,
  line_discount_cents BIGINT NOT NULL DEFAULT 0,
  line_tax_cents BIGINT NOT NULL DEFAULT 0,
  line_total_cents BIGINT NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT sales_order_lines_qty_check CHECK (quantity > 0),
  CONSTRAINT sales_order_lines_delivered_check CHECK (delivered_qty >= 0 AND delivered_qty <= quantity),
  CONSTRAINT sales_order_lines_invoiced_check CHECK (invoiced_qty >= 0 AND invoiced_qty <= quantity),
  CONSTRAINT sales_order_lines_reserved_check CHECK (reserved_qty >= 0)
);

CREATE TABLE sales_approvals (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  entity_type VARCHAR(50) NOT NULL,
  entity_id INTEGER NOT NULL,
  approval_type VARCHAR(50) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Approved','Rejected','Cancelled')),
  requested_by INTEGER REFERENCES users(id),
  approver_id INTEGER REFERENCES users(id),
  reason TEXT NOT NULL DEFAULT '',
  decision_notes TEXT NOT NULL DEFAULT '',
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  metadata JSONB
);
CREATE INDEX sales_approvals_entity_idx ON sales_approvals(entity_type, entity_id, status);

CREATE TABLE sales_reservations (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  sales_order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  sales_order_line_id INTEGER NOT NULL REFERENCES sales_order_lines(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  quantity NUMERIC(14,3) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Active' CHECK (status IN ('Active','Released','Fulfilled','Cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sales_reservations_qty_check CHECK (quantity >= 0)
);
CREATE INDEX sales_reservations_order_idx ON sales_reservations(sales_order_id, status);

CREATE TABLE delivery_notes (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  delivery_number VARCHAR(50) NOT NULL,
  sales_order_id INTEGER NOT NULL REFERENCES sales_orders(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  status VARCHAR(30) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Posted','Cancelled')),
  delivery_date DATE NOT NULL DEFAULT CURRENT_DATE,
  carrier_name VARCHAR(100),
  tracking_number VARCHAR(100),
  shipping_label_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  posted_by INTEGER REFERENCES users(id),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, delivery_number)
);

CREATE TABLE delivery_note_lines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  delivery_note_id INTEGER NOT NULL REFERENCES delivery_notes(id) ON DELETE CASCADE,
  sales_order_line_id INTEGER NOT NULL REFERENCES sales_order_lines(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity NUMERIC(14,3) NOT NULL,
  unit_cost_cents BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT delivery_note_lines_qty_check CHECK (quantity > 0)
);

CREATE TABLE sales_invoices (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  invoice_number VARCHAR(50) NOT NULL,
  sales_order_id INTEGER REFERENCES sales_orders(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  status VARCHAR(30) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Posted','Partially Paid','Paid','Void','Overdue')),
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  payment_terms VARCHAR(100) NOT NULL DEFAULT 'Due on receipt',
  billing_address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  discount_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents BIGINT NOT NULL DEFAULT 0,
  shipping_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL DEFAULT 0,
  amount_paid_cents BIGINT NOT NULL DEFAULT 0,
  balance_due_cents BIGINT NOT NULL DEFAULT 0,
  void_reason TEXT,
  external_payment_ref VARCHAR(255),
  created_by INTEGER REFERENCES users(id),
  posted_by INTEGER REFERENCES users(id),
  posted_at TIMESTAMPTZ,
  voided_by INTEGER REFERENCES users(id),
  voided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, invoice_number)
);

CREATE TABLE sales_invoice_lines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id) ON DELETE CASCADE,
  sales_order_line_id INTEGER REFERENCES sales_order_lines(id),
  delivery_note_line_id INTEGER REFERENCES delivery_note_lines(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  description TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14,3) NOT NULL,
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  discount_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  tax_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  line_subtotal_cents BIGINT NOT NULL DEFAULT 0,
  line_discount_cents BIGINT NOT NULL DEFAULT 0,
  line_tax_cents BIGINT NOT NULL DEFAULT 0,
  line_total_cents BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT sales_invoice_lines_qty_check CHECK (quantity > 0)
);

CREATE TABLE sales_payments (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  payment_number VARCHAR(50) NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_id INTEGER REFERENCES sales_invoices(id),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount_cents BIGINT NOT NULL,
  unapplied_cents BIGINT NOT NULL DEFAULT 0,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  method VARCHAR(50) NOT NULL DEFAULT 'Bank Transfer',
  provider VARCHAR(50) NOT NULL DEFAULT 'Manual',
  provider_ref VARCHAR(255),
  status VARCHAR(30) NOT NULL DEFAULT 'Posted' CHECK (status IN ('Pending','Posted','Failed','Refunded','Cancelled')),
  reference VARCHAR(100),
  notes TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT sales_payments_amount_check CHECK (amount_cents > 0),
  CONSTRAINT sales_payments_unapplied_check CHECK (unapplied_cents >= 0 AND unapplied_cents <= amount_cents),
  UNIQUE(company_id, payment_number)
);

CREATE TABLE payment_allocations (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  payment_id INTEGER NOT NULL REFERENCES sales_payments(id) ON DELETE CASCADE,
  invoice_id INTEGER NOT NULL REFERENCES sales_invoices(id),
  amount_cents BIGINT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payment_allocations_amount_check CHECK (amount_cents > 0)
);
CREATE INDEX payment_allocations_invoice_idx ON payment_allocations(invoice_id);
CREATE INDEX payment_allocations_payment_idx ON payment_allocations(payment_id);

CREATE TABLE credit_notes (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  credit_note_number VARCHAR(50) NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  invoice_id INTEGER REFERENCES sales_invoices(id),
  rma_id INTEGER,
  status VARCHAR(30) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft','Posted','Applied','Void')),
  reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents BIGINT NOT NULL DEFAULT 0,
  total_cents BIGINT NOT NULL DEFAULT 0,
  applied_cents BIGINT NOT NULL DEFAULT 0,
  balance_cents BIGINT NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  posted_by INTEGER REFERENCES users(id),
  posted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, credit_note_number)
);

CREATE TABLE credit_note_lines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  credit_note_id INTEGER NOT NULL REFERENCES credit_notes(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  description TEXT NOT NULL DEFAULT '',
  quantity NUMERIC(14,3) NOT NULL DEFAULT 1,
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  tax_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  line_total_cents BIGINT NOT NULL DEFAULT 0,
  CONSTRAINT credit_note_lines_qty_check CHECK (quantity > 0)
);

CREATE TABLE rma_requests (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  rma_number VARCHAR(50) NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  sales_order_id INTEGER REFERENCES sales_orders(id),
  invoice_id INTEGER REFERENCES sales_invoices(id),
  status VARCHAR(30) NOT NULL DEFAULT 'Requested' CHECK (status IN ('Requested','Approved','Received','Inspected','Credited','Replaced','Closed','Cancelled')),
  reason TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  requested_by INTEGER REFERENCES users(id),
  approved_by INTEGER REFERENCES users(id),
  received_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, rma_number)
);

CREATE TABLE rma_lines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  rma_id INTEGER NOT NULL REFERENCES rma_requests(id) ON DELETE CASCADE,
  sales_order_line_id INTEGER REFERENCES sales_order_lines(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  quantity NUMERIC(14,3) NOT NULL,
  received_qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  disposition VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (disposition IN ('Pending','Restock','Scrap','Replace','Credit')),
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  reason TEXT NOT NULL DEFAULT '',
  CONSTRAINT rma_lines_qty_check CHECK (quantity > 0),
  CONSTRAINT rma_lines_received_check CHECK (received_qty >= 0 AND received_qty <= quantity)
);

CREATE TABLE integration_configs (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  provider VARCHAR(50) NOT NULL,
  name VARCHAR(150) NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_tested_at TIMESTAMPTZ,
  last_test_status VARCHAR(30),
  last_error TEXT,
  created_by INTEGER REFERENCES users(id),
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(company_id, provider, name)
);

CREATE TABLE integration_events (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  provider VARCHAR(50) NOT NULL,
  direction VARCHAR(20) NOT NULL CHECK (direction IN ('Outbound','Inbound')),
  entity_type VARCHAR(100),
  entity_id VARCHAR(100),
  event_type VARCHAR(100) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Processing','Sent','Received','Failed','Skipped')),
  request_payload JSONB,
  response_payload JSONB,
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX integration_events_company_idx ON integration_events(company_id, provider, created_at DESC);

CREATE TABLE webhook_events (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER REFERENCES company_settings(id),
  provider VARCHAR(50) NOT NULL,
  external_id VARCHAR(255),
  event_type VARCHAR(100) NOT NULL,
  signature_valid BOOLEAN NOT NULL DEFAULT FALSE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(30) NOT NULL DEFAULT 'Received' CHECK (status IN ('Received','Processed','Ignored','Failed')),
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX webhook_events_provider_idx ON webhook_events(provider, received_at DESC);

CREATE TABLE email_messages (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  provider VARCHAR(50) NOT NULL DEFAULT 'SMTP',
  to_email VARCHAR(255) NOT NULL,
  cc TEXT NOT NULL DEFAULT '',
  bcc TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  body_text TEXT NOT NULL DEFAULT '',
  body_html TEXT NOT NULL DEFAULT '',
  status VARCHAR(30) NOT NULL DEFAULT 'Queued' CHECK (status IN ('Queued','Sent','Failed','Skipped')),
  entity_type VARCHAR(100),
  entity_id VARCHAR(100),
  provider_message_id VARCHAR(255),
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);

CREATE TABLE esign_envelopes (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  provider VARCHAR(50) NOT NULL DEFAULT 'DocuSign',
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  envelope_id VARCHAR(255),
  status VARCHAR(50) NOT NULL DEFAULT 'Created',
  signer_email VARCHAR(255),
  signer_name VARCHAR(255),
  subject TEXT NOT NULL DEFAULT '',
  payload JSONB,
  response_payload JSONB,
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE carrier_shipments (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  provider VARCHAR(50) NOT NULL DEFAULT 'EasyPost',
  delivery_note_id INTEGER REFERENCES delivery_notes(id),
  external_shipment_id VARCHAR(255),
  tracking_number VARCHAR(255),
  label_url TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'Created',
  rate_cents BIGINT,
  currency VARCHAR(10) NOT NULL DEFAULT 'USD',
  payload JSONB,
  response_payload JSONB,
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE edi_documents (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  direction VARCHAR(20) NOT NULL CHECK (direction IN ('Outbound','Inbound')),
  standard VARCHAR(20) NOT NULL DEFAULT 'X12',
  transport VARCHAR(20) NOT NULL DEFAULT 'SFTP',
  document_type VARCHAR(50) NOT NULL,
  status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Sent','Received','Failed','Acknowledged')),
  file_path TEXT,
  external_ref VARCHAR(255),
  payload JSONB,
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE ecommerce_sync_events (
  id BIGSERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES company_settings(id),
  platform VARCHAR(50) NOT NULL DEFAULT 'Shopify',
  direction VARCHAR(20) NOT NULL CHECK (direction IN ('Outbound','Inbound')),
  entity_type VARCHAR(100) NOT NULL,
  entity_id VARCHAR(100),
  external_id VARCHAR(255),
  status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending','Processed','Failed','Skipped')),
  payload JSONB,
  response_payload JSONB,
  error_message TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ
);
