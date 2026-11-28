const { withTransaction } = require("../db");

function toNum(v){ const n=Number(v); return Number.isFinite(n)?n:NaN; }
function roundQty(n){ return Math.round((n + Number.EPSILON) * 1000) / 1000; }

async function ensureStockRow(client, companyId, productId, warehouseId) {
  await client.query(
    `INSERT INTO stock_levels (company_id, product_id, warehouse_id, on_hand, reserved, available)
     VALUES ($1,$2,$3,0,0,0)
     ON CONFLICT (product_id, warehouse_id) DO NOTHING`,
    [companyId, productId, warehouseId]
  );
}

async function getStockRowForUpdate(client, companyId, productId, warehouseId) {
  await ensureStockRow(client, companyId, productId, warehouseId);
  const r = await client.query(
    `SELECT * FROM stock_levels WHERE company_id=$1 AND product_id=$2 AND warehouse_id=$3 FOR UPDATE`,
    [companyId, productId, warehouseId]
  );
  return r.rows[0];
}

async function postMovement({ companyId, userId, productId, warehouseId, movementType, quantity, unitCostCents = 0, referenceType = null, referenceId = null, reasonCode = null, notes = null, client: externalClient }) {
  const qty = toNum(quantity);
  if (!Number.isFinite(qty) || qty === 0) throw Object.assign(new Error("Quantity must be non-zero"), { status: 400 });
  const run = async (client) => {
    const row = await getStockRowForUpdate(client, companyId, productId, warehouseId);
    const onHand = roundQty(Number(row.on_hand) + qty);
    const reserved = roundQty(Number(row.reserved));
    const incoming = roundQty(Number(row.incoming || 0));
    if (onHand < 0) throw Object.assign(new Error("Insufficient on-hand stock"), { status: 400 });
    if (reserved > onHand) throw Object.assign(new Error("Reserved stock exceeds on-hand"), { status: 400 });
    const available = roundQty(onHand - reserved);
    await client.query(
      `UPDATE stock_levels SET on_hand=$1, reserved=$2, available=$3, incoming=$4, version=version+1, updated_at=NOW() WHERE id=$5`,
      [onHand, reserved, available, incoming, row.id]
    );
    const m = await client.query(
      `INSERT INTO stock_movements (company_id,product_id,warehouse_id,movement_type,quantity,unit_cost_cents,reference_type,reference_id,reason_code,notes,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [companyId, productId, warehouseId, movementType, qty, Math.trunc(toNum(unitCostCents)||0), referenceType, referenceId ? String(referenceId) : null, reasonCode, notes, userId || null]
    );
    return { stock: { ...row, on_hand:onHand, reserved, available, incoming }, movement: m.rows[0] };
  };
  return externalClient ? run(externalClient) : withTransaction(run);
}

async function adjustReservation({ companyId, productId, warehouseId, delta, client }) {
  const d = toNum(delta);
  if (!Number.isFinite(d) || d === 0) return null;
  const row = await getStockRowForUpdate(client, companyId, productId, warehouseId);
  const reserved = roundQty(Number(row.reserved) + d);
  const onHand = roundQty(Number(row.on_hand));
  if (reserved < 0) throw Object.assign(new Error("Reservation cannot be negative"), { status: 400 });
  if (reserved > onHand) throw Object.assign(new Error("Insufficient available stock to reserve"), { status: 400 });
  const available = roundQty(onHand - reserved);
  await client.query(
    `UPDATE stock_levels SET reserved=$1, available=$2, version=version+1, updated_at=NOW() WHERE id=$3`,
    [reserved, available, row.id]
  );
  return { onHand, reserved, available };
}

async function getAvailable({ companyId, productId, warehouseId, client }) {
  const row = await getStockRowForUpdate(client, companyId, productId, warehouseId);
  return { onHand: Number(row.on_hand), reserved: Number(row.reserved), available: Number(row.available), incoming: Number(row.incoming || 0) };
}

module.exports = { postMovement, adjustReservation, ensureStockRow, roundQty, getAvailable };
