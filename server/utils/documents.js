const { query } = require("../db");

const PREFIX = { SQ:'SQ-', SO:'SO-', DN:'DN-', INV:'INV-', RCPT:'RCPT-', RMA:'RMA-', CN:'CN-', PO:'PO-', GRN:'GRN-' };

async function nextDocumentNumber(arg1, companyId, docType, prefix) {
  let opts;
  if (arg1 && typeof arg1 === 'object' && !arg1.query) opts = arg1;
  else opts = { client: arg1, companyId, docType, prefix };
  const db = opts.client || { query };
  const type = opts.docType;
  const px = opts.prefix || PREFIX[type] || (type + '-');
  const r = await db.query(
    "INSERT INTO document_sequences (company_id, doc_type, next_value) VALUES ($1,$2,2) ON CONFLICT (company_id, doc_type) DO UPDATE SET next_value = document_sequences.next_value + 1 RETURNING next_value - 1 AS seq",
    [opts.companyId, type]
  );
  const seq = Number(r.rows[0].seq);
  return px + String(seq).padStart(5, "0");
}

module.exports = { nextDocumentNumber };
