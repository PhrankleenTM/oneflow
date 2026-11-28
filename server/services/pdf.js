const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');

const BRAND = {
  primary:'#35606A', primarySoft:'#DCE8EB', primaryDark:'#10201F',
  ink:'#10201F', muted:'#5A6A6E', line:'#D3DEE1', bg:'#F3F6F7', white:'#FFFFFF',
  ok:'#1F7A5A', warn:'#A46A1F', danger:'#B44A4A', headerText:'#FFFFFF', headerMuted:'#DCE8EB'
};
const money = (cents, currency='USD') => new Intl.NumberFormat('en-US',{style:'currency',currency}).format((Number(cents)||0)/100);
const qty = n => Number(n||0).toLocaleString('en-US',{maximumFractionDigits:3});
const dt = d => { if(!d) return '-'; const x=new Date(d); return Number.isNaN(x.getTime())?'-':x.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'2-digit'}); };
const safe = v => (v==null?'':String(v)).trim();

function logoPath(company){
  const p=safe(company?.logo_path);
  if(p){ const rel=p.replace(/^\/+/, ''); const abs=path.resolve(process.cwd(), rel); if(fs.existsSync(abs)) return abs; }
  const fallback=path.resolve(process.cwd(),'public/icons/icon-light-bg.png');
  return fs.existsSync(fallback)?fallback:null;
}

function docMeta(type){
  return ({quote:{title:'QUOTATION',numberKey:'quote_number',dateKey:'quote_date',dateLabel:'Quote Date',refLabel:'Valid Until',refKey:'expiry_date'},
    order:{title:'SALES ORDER',numberKey:'so_number',numberAlt:'order_number',dateKey:'order_date',dateLabel:'Order Date',refLabel:'Status',refKey:'status'},
    delivery:{title:'DELIVERY / WAYBILL',numberKey:'delivery_number',dateKey:'delivery_date',dateLabel:'Delivery Date',refLabel:'Sales Order',refKey:'so_number'},
    invoice:{title:'INVOICE',numberKey:'invoice_number',dateKey:'invoice_date',dateLabel:'Invoice Date',refLabel:'Due Date',refKey:'due_date'},
    payment:{title:'PAYMENT RECEIPT',numberKey:'payment_number',dateKey:'payment_date',dateLabel:'Payment Date',refLabel:'Method',refKey:'method'}
  })[type] || {title:String(type||'DOCUMENT').toUpperCase(),numberKey:'number',dateKey:'created_at',dateLabel:'Date'};
}

function statusColor(s){ s=String(s||'').toLowerCase(); if(/paid|delivered|confirmed|accepted|posted|fulfilled|complete/.test(s)) return BRAND.ok; if(/draft|sent|pending|partial/.test(s)) return BRAND.warn; if(/cancel|void|reject|overdue|fail/.test(s)) return BRAND.danger; return BRAND.muted; }

async function generateDocPdf({type, company, doc, res, showPrices=false}){
  const meta=docMeta(type);
  const docNo=safe(doc[meta.numberKey]||doc[meta.numberAlt]||'-');
  const currency=safe(doc.currency||company?.currency||'NGN') || 'NGN';
  const hidePrices = type==='delivery' && !showPrices;
  const pdf=new PDFDocument({size:'A4',margin:36,bufferPages:true,info:{Title: meta.title + ' ' + docNo, Author:safe(company?.name||'OneFlow')}});
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition','attachment; filename="' + meta.title.toLowerCase().replace(/[^a-z0-9]+/g,'-') + '-' + docNo.replace(/[^a-zA-Z0-9-]+/g,'_') + '.pdf"');
  pdf.pipe(res);

  const pageW=pdf.page.width, pageH=pdf.page.height, m=36, contentW=pageW-m*2;
  const logo=logoPath(company);
  const headerH=84;
  pdf.rect(0,headerH-2,pageW,2).fill(BRAND.primary);
  if(logo){ try{ pdf.image(logo,m,18,{fit:[38,38]}); }catch{} }
  const nameX = logo ? m+48 : m;
  pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(18).text(safe(company?.name||'OneFlow'), nameX, 18, {width:280,lineBreak:false,ellipsis:true});
  pdf.font('Helvetica').fontSize(8.5).fillColor(BRAND.muted).text([company?.legal_name, company?.address, company?.email_from].map(safe).filter(Boolean).join('  •  '), nameX, 40, {width:300,lineBreak:false,ellipsis:true});
  pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(20).text(meta.title, pageW-m-250, 18, {width:250,align:'right',lineBreak:false,ellipsis:true});
  pdf.font('Helvetica').fontSize(9.5).fillColor(BRAND.muted).text(docNo, pageW-m-250, 42, {width:250,align:'right',lineBreak:false,ellipsis:true});
  const st=safe(doc.status||'');
  if(st){ const sw=pdf.widthOfString(st)+14; pdf.roundedRect(pageW-m-sw,60,sw,18,9).fill(statusColor(st)); pdf.fillColor(BRAND.white).font('Helvetica-Bold').fontSize(8.5).text(st,pageW-m-sw,65,{width:sw,align:'center',lineBreak:false,ellipsis:true}); }

  let y=headerH+14;
  const card=(x,yy,w,h,title)=>{ pdf.roundedRect(x,yy,w,h,8).fillAndStroke(BRAND.bg,BRAND.line); pdf.fillColor(BRAND.primary).font('Helvetica-Bold').fontSize(8).text(title.toUpperCase(),x+12,yy+10,{width:w-24}); };
  const field=(label,value,x,yy,w)=>{ pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(8).text(label,x,yy,{width:w,lineBreak:false,ellipsis:true}); pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(9.5).text(safe(value)||'-',x,yy+11,{width:w,lineBreak:false,ellipsis:true}); };
  const leftW=(contentW-12)*0.56, rightW=contentW-12-leftW;
  const rightRows = 2 + ((type==='invoice'||type==='delivery') ? 1 : 0);
  const cardH = Math.max(104, 28 + rightRows*32 + 18);
  card(m,y,leftW,cardH,'Bill To / Customer');
  const custName=safe(doc.customer_name||doc.customer?.name);
  pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(11).text(custName||'-',m+12,y+24,{width:leftW-24,lineBreak:false,ellipsis:true});
  pdf.font('Helvetica').fontSize(9).fillColor(BRAND.muted).text([doc.customer_email,doc.customer_phone,doc.billing_address||doc.customer_billing_address||doc.shipping_address].map(safe).filter(Boolean).join('\n'), m+12,y+40,{width:leftW-24,height:cardH-56,ellipsis:true});
  card(m+leftW+12,y,rightW,cardH,'Document Details');
  field(meta.dateLabel, dt(doc[meta.dateKey]||doc.created_at), m+leftW+24, y+24, rightW-36);
  const refVal = meta.refKey==='status' ? safe(doc.status) : (meta.refKey==='so_number' ? safe(doc.so_number||doc.order?.order_number) : dt(doc[meta.refKey]));
  field(meta.refLabel, refVal, m+leftW+24, y+56, rightW-36);
  if(type==='invoice') field('Balance Due', money(doc.balance_due_cents ?? doc.balance_cents, currency), m+leftW+24, y+88, rightW-36);
  if(type==='delivery') field('Warehouse', safe(doc.warehouse_name), m+leftW+24, y+88, rightW-36);
  y+=cardH+14;

  const refs=[];
  if(doc.so_number && type!=='delivery') refs.push(['Sales Order',doc.so_number]);
  if(doc.quote_number) refs.push(['Quote',doc.quote_number]);
  if(type==='payment' && doc.invoice_number) refs.push(['Invoice',doc.invoice_number]);
  if(type==='payment' && doc.reference) refs.push(['Reference',doc.reference]);
  if(doc.payment_terms && type!=='payment') refs.push(['Payment Terms',doc.payment_terms]);
  if(refs.length){ pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(8).text(refs.map(r=>r[0]+': '+safe(r[1])).join('    |    '), m, y, {width:contentW}); y+=16; }

  const cols = type==='payment'
    ? [{k:'item',l:'Description',w:290},{k:'ref',l:'Reference',w:110},{k:'total',l:'Amount',w:123,a:'right'}]
    : hidePrices
    ? [{k:'item',l:'Item',w:250},{k:'sku',l:'SKU',w:90},{k:'qty',l:'Qty',w:70,a:'right'},{k:'note',l:'Notes',w:113}]
    : [{k:'item',l:'Item / Description',w:230},{k:'qty',l:'Qty',w:50,a:'right'},{k:'unit',l:'Unit Price',w:80,a:'right'},{k:'tax',l:'Tax',w:55,a:'right'},{k:'total',l:'Line Total',w:108,a:'right'}];
  const sumW=cols.reduce((a,c)=>a+c.w,0); cols.forEach(c=>c.w=c.w/sumW*contentW);
  const drawHead=()=>{ pdf.rect(m,y,contentW,24).fill(BRAND.primaryDark); let x=m+8; pdf.fillColor(BRAND.headerText).font('Helvetica-Bold').fontSize(8.5); cols.forEach(c=>{ pdf.text(c.l,x,y+8,{width:c.w-12,align:c.a||'left'}); x+=c.w; }); y+=24; };
  drawHead();
  const lines=Array.isArray(doc.lines)?doc.lines:[];
  lines.forEach((l,i)=>{
    const rowH=22; if(y+rowH>pageH-130){ pdf.addPage(); y=m; drawHead(); }
    if(i%2===0) pdf.rect(m,y,contentW,rowH).fill('#FBFDFD');
    let x=m+8;
    const vals = type==='payment'
      ? [safe(l.description||l.product_name||'Payment'), safe(l.reference||doc.reference||'-'), money(l.amount_cents ?? doc.amount_cents,currency)]
      : hidePrices
      ? [safe(l.product_name||l.description||'-'), safe(l.sku||'-'), qty(l.quantity), safe(l.notes||l.line_note||'')]
      : [safe((l.sku?l.sku+' - ':'')+(l.product_name||l.description||'-')), qty(l.quantity), money(l.unit_price_cents,currency), (Number(l.tax_percent||0)?Number(l.tax_percent)+'%':money(l.line_tax_cents,currency)), money(l.line_total_cents,currency)];
    cols.forEach((c,ci)=>{ pdf.fillColor(ci===0?BRAND.ink:BRAND.muted); if(ci===cols.length-1 && type!=='delivery') pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(9); else pdf.font(ci===0?'Helvetica-Bold':'Helvetica').fontSize(9); pdf.text(String(vals[ci]??''),x,y+7,{width:c.w-12,align:c.a||'left',lineBreak:false,ellipsis:true}); x+=c.w; });
    pdf.strokeColor(BRAND.line).lineWidth(0.5).moveTo(m,y+rowH).lineTo(m+contentW,y+rowH).stroke();
    y+=rowH;
  });
  if(!lines.length){ pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(9).text(type==='payment'?'No payment lines.':'No line items.',m+8,y+8); y+=28; }

  y+=12; if(y>pageH-150){ pdf.addPage(); y=m; }
  if(!hidePrices || type==='payment'){
    const boxW=210, boxX=m+contentW-boxW;
    const rows = type==='payment'
      ? [['Amount Received',money(doc.amount_cents,currency)],['Allocated',money(doc.allocated_cents ?? doc.amount_cents,currency)],['Unapplied',money(doc.unapplied_cents,currency)]]
      : [['Subtotal',money(doc.subtotal_cents,currency)],['Discount',money(doc.discount_cents,currency)],['Tax',money(doc.tax_cents,currency)],['Total',money(doc.total_cents,currency)]];
    if(type==='invoice'){ rows.push(['Amount Paid',money(doc.amount_paid_cents,currency)]); rows.push(['Balance Due',money(doc.balance_due_cents ?? doc.balance_cents,currency)]); }
    const bh=rows.length*20+16; pdf.roundedRect(boxX,y,boxW,bh,8).fillAndStroke(BRAND.bg,BRAND.line);
    rows.forEach((r,i)=>{ const yy=y+10+i*20; const last=i===rows.length-1 || (type!=='payment' && i>=rows.length-(type==='invoice'?3:1)); pdf.fillColor(last?BRAND.ink:BRAND.muted).font(last?'Helvetica-Bold':'Helvetica').fontSize(last?10:9).text(r[0],boxX+12,yy,{width:90}); pdf.fillColor(last?BRAND.primary:BRAND.ink).font(last?'Helvetica-Bold':'Helvetica').fontSize(last?10:9).text(r[1],boxX+100,yy,{width:boxW-112,align:'right'}); });
  } else {
    pdf.roundedRect(m,y,contentW,74,8).stroke(BRAND.line);
    pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(8).text('Received By (Name / Signature)',m+12,y+12,{width:220});
    pdf.moveTo(m+12,y+52).lineTo(m+240,y+52).strokeColor(BRAND.line).stroke();
    pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(8).text('Date Received',m+280,y+12,{width:120});
    pdf.moveTo(m+280,y+52).lineTo(m+420,y+52).strokeColor(BRAND.line).stroke();
    pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(8).text('Notes / Condition',m+12,y+58,{width:contentW-24});
  }

  const notes=safe(doc.notes);
  if(notes){ const ny = hidePrices ? y+86 : y; if(ny<pageH-90){ pdf.fillColor(BRAND.ink).font('Helvetica-Bold').fontSize(9).text('Notes',m,ny,{width:250}); pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(9).text(notes,m,ny+14,{width:hidePrices?contentW:contentW-240}); }}

  const range = pdf.bufferedPageRange();
  for(let i=0;i<range.count;i++){ pdf.switchToPage(i); pdf.strokeColor(BRAND.line).lineWidth(0.5).moveTo(m,pageH-34).lineTo(pageW-m,pageH-34).stroke(); pdf.fillColor(BRAND.muted).font('Helvetica').fontSize(8).text(safe(company?.name||'OneFlow') + ' • ' + meta.title + ' ' + docNo, m, pageH-24, {width:contentW-80}); pdf.text('Page ' + (i+1) + ' of ' + range.count, pageW-m-80, pageH-24, {width:80,align:'right'}); }
  pdf.end();
}

module.exports = { generateDocPdf };
