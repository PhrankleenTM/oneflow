const fs = require('fs');
const path = require('path');
const { pool } = require('../db');

async function initDb() {
  const schemaPath = path.join(__dirname, '..', '..', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  console.log('Database schema initialized.');
}

initDb()
  .catch((err) => {
    console.error('DB init failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
