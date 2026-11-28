const bcrypt = require('bcryptjs');
const { pool, withTransaction } = require('../db');

async function seed() {
  await withTransaction(async (client) => {
    const existing = await client.query('SELECT id FROM company_settings LIMIT 1');
    let companyId;
    if (existing.rowCount === 0) {
      const company = await client.query(
        `INSERT INTO company_settings (name, address, currency, tax_rate)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        ['OneFlow Demo Co.', '100 Industrial Way, Demo City', 'USD', 0]
      );
      companyId = company.rows[0].id;
    } else {
      companyId = existing.rows[0].id;
    }

    const adminEmail = 'admin@oneflow.local';
    const admin = await client.query(
      'SELECT id FROM users WHERE company_id = $1 AND lower(email) = $2',
      [companyId, adminEmail]
    );

    if (admin.rowCount === 0) {
      const hash = await bcrypt.hash('Admin123!', 10);
      await client.query(
        `INSERT INTO users (company_id, name, email, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, 'Admin', true)`,
        [companyId, 'System Admin', adminEmail, hash]
      );
      console.log('Seeded admin user: admin@oneflow.local / Admin123!');
    } else {
      console.log('Admin user already exists.');
    }

    const wh = await client.query(
      'SELECT id FROM warehouses WHERE company_id = $1 LIMIT 1',
      [companyId]
    );
    if (wh.rowCount === 0) {
      await client.query(
        `INSERT INTO warehouses (company_id, name, code, is_default)
         VALUES ($1, 'Main Warehouse', 'MAIN', true)`,
        [companyId]
      );
      console.log('Seeded default warehouse.');
    }
  });

  console.log('Seed complete.');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
