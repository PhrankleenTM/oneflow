const fs=require('fs'); const p='C:/Users/DELL/OneDrive/Cloud Backup/OneFlow/public/css/styles.css'; let s=fs.readFileSync(p,'utf8');
s=s.replace('.module-card{padding:24px;cursor:pointer;transition:border-color .12s,background-color .12s,transform .12s;min-height:172px;display:flex;flex-direction:column;background:var(--surface)}',
'.module-card{appearance:none;width:100%;text-align:left;font:inherit;color:inherit;padding:24px;cursor:pointer;transition:border-color .12s,background-color .12s,transform .12s;min-height:172px;display:flex;flex-direction:column;background:var(--surface)}');
if(!s.includes('.table td.right, .table th.right')) s=s.replace('.table th.num,.table td.num,.table .right{text-align:right;font-variant-numeric:tabular-nums}', '.table th.num,.table td.num,.table .right,.table td.right,.table th.right{text-align:right;font-variant-numeric:tabular-nums}');
fs.writeFileSync(p,s); console.log('ok');

