# OneFlow (MVP)

OneFlow is a modular ERP MVP for manufacturing and trading companies.

**Tagline:** Forge connections. Control the flow.

## Current status (Step 1 scaffold)

Implemented in this pass:
- Project scaffolding (Express backend + vanilla HTML/CSS/JS frontend)
- Neon/Postgres connection layer (`pg`)
- DB schema foundation (`db/schema.sql`) including company, users, audit logs, and inventory foundation tables
- Custom JWT auth (`bcryptjs` + `jsonwebtoken`)
- Roles: Admin, Sales, Inventory, Purchase, Production, Viewer
- Company settings API + UI (including logo upload to `/uploads`)
- User management API + UI (Admin)
- Basic dark-mode shell/dashboard

## Tech stack (per PRD)

- Frontend: HTML, CSS, Vanilla JavaScript
- Backend: Node.js + Express
- Database: Neon PostgreSQL
- Auth: Custom JWT + bcrypt
- File storage: local `/uploads`
- Deployment target: Render or Railway

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   ```bash
   copy .env.example .env
   ```
   Edit `.env` and set:
   - `DATABASE_URL` - your Neon PostgreSQL connection string
   - `JWT_SECRET` - a long random secret

3. **Initialize database**
   ```bash
   npm run db:init
   npm run db:seed
   ```

4. **Run**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000

## Default seed login

- Email: `admin@oneflow.local`
- Password: `Admin123!`

Change this password immediately after first login.

## Project structure

```text
OneFlow/
  db/
    schema.sql
  public/
    css/styles.css
    js/api.js
    js/app.js
    index.html
  server/
    middleware/auth.js
    routes/auth.js
    routes/company.js
    routes/users.js
    utils/audit.js
    utils/init-db.js
    utils/seed-db.js
    utils/validate.js
    db.js
    index.js
  uploads/
  .env.example
  package.json
```

## Next implementation steps (from PRD)

1. Project scaffolding + Auth + Company settings + Roles âœ… (foundation)
2. Products + Warehouses + StockLevel + StockMovement foundation
3. Inventory adjustments + valuation
4. Customers + Sales Orders + Deliveries + basic Invoicing
5. Suppliers + Purchase Orders + Goods Receipts
6. BOM + Manufacturing Orders + Material Issue + Completion
7. Cross-module reservation logic and automated flows
8. Reports + Dashboard
9. Permissions hardening, seed data, polish, and documentation

## Notes

- `StockMovement` is treated as the inventory source of truth; do not update stock quantities outside controlled services.
- BOM must be snapshotted when a Manufacturing Order is created.
- Keep business logic in clear domain services as modules grow.

