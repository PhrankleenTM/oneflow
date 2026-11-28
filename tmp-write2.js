const fs=require('fs'); const p='C:/Users/DELL/OneDrive/Cloud Backup/OneFlow/ERP.md';
let s=fs.readFileSync(p,'utf8');
s=s.replace(
`### 5.2 In progress (active now)
- **Slice 2 (approved)**: backend baseline rebuild/alignment to D2a schema, core controls (RBAC, audit/status history hooks, credit/approval/reservation/invoicing/payment allocation invariants), smoke test, and ERP.md update.`,
`### 5.2 In progress (active now)
- **Slice 2 verification**: server restart required (old PID 6512 running pre-Slice2 code), smoke/regression tests against new schema, fix regressions, finalize ERP.md.`
);
s=s.replace(
`- Initial MVP scaffold and Sales/Inventory baseline existed (pre-D2a).
- **Slice 1 (approved, D2a) completed**: destructive schema rebuild in \`db/schema.sql\`; \`npm run db:init\` + \`npm run db:seed\` executed successfully after BOM fix.
- DB foundation now includes: company/users/auth tables, audit log with metadata/IP, document status history, document sequences, UoM/warehouses/products/stock levels/movements, customers/contacts/addresses, pricelists/items, sales quotes/orders/approvals/reservations, delivery notes, sales invoices/payments/allocations, credit notes, RMAs, integration config/event/webhook tables, email/eSign/carrier/EDI/ecommerce tables.
- Seeded: \`OneFlow Demo Co.\` (USD), admin \`admin@oneflow.local\` / \`Admin123!\`, default \`Main Warehouse\`.`,
`- **Slice 1 (approved, D2a)**: destructive schema rebuild in \`db/schema.sql\`; db:init/db:seed succeeded; seeded OneFlow Demo Co./admin/Main Warehouse.
- **Slice 2 (backend code applied)**: R1 clarified; rebuilt core/utils/auth/stock and routes for D2a schema with audit/status history, credit checks, reservations, delivered-qty invoicing, payment allocations/unapplied, basic RMA/credit notes. \`node --check\` passed on touched JS.`
);
fs.writeFileSync(p,s); console.log('ok');

