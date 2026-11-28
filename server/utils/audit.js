const { query } = require('../db');

async function logAudit({ companyId, userId, entityType, entityId, action, oldValues, newValues, metadata, ipAddress, client: externalClient }) {
  const run = externalClient ? externalClient.query.bind(externalClient) : query;
  try {
    await run(
      `INSERT INTO audit_logs (company_id, user_id, entity_type, entity_id, action, old_values, new_values, metadata, ip_address)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9)`,
      [
        companyId || null, userId || null, entityType, String(entityId), action,
        oldValues ? JSON.stringify(oldValues) : null,
        newValues ? JSON.stringify(newValues) : null,
        metadata ? JSON.stringify(metadata) : null,
        ipAddress || null
      ]
    );
  } catch (err) {
    console.error('Audit log failed:', err.message);
  }
}

async function recordStatus({ companyId, entityType, entityId, fromStatus, toStatus, reason = '', metadata, changedBy, client: externalClient }) {
  const run = externalClient ? externalClient.query.bind(externalClient) : query;
  await run(
    `INSERT INTO document_status_history (company_id, entity_type, entity_id, from_status, to_status, reason, metadata, changed_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)`,
    [companyId, entityType, String(entityId), fromStatus || null, toStatus, reason || '', metadata ? JSON.stringify(metadata) : null, changedBy || null]
  );
}

module.exports = { logAudit, recordStatus };
