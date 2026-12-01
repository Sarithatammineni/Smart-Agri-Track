$c = Get-NetTCPConnection -LocalPort 5000 -State Listen -ErrorAction SilentlyContinue
if ($c) {
  $c.OwningProcess | Select-Object -Unique | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 2
$log = Join-Path (Get-Location) "..\.freebuff\api.log"
$err = Join-Path (Get-Location) "..\.freebuff\api.log.err"
$p = (Start-Process -FilePath "npm.cmd" -ArgumentList "start" -RedirectStandardOutput $log -RedirectStandardError $err -WindowStyle Hidden -PassThru).Id
Start-Sleep -Seconds 5
Write-Output "PID=$p"
Get-Process -Id $p | Select-Object Id, ProcessName | Format-Table -AutoSize
