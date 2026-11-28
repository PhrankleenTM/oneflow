$lines = Get-Content "C:\Users\DELL\OneDrive\Cloud Backup\ForgeERP\public\css\styles.css"
for($i=0;$i -lt $lines.Count;$i++){ if($lines[$i] -match '\.module-tabs'){ for($j=$i;$j -lt [Math]::Min($i+20,$lines.Count);$j++){ "{0}:{1}" -f ($j+1),$lines[$j] } break } }
