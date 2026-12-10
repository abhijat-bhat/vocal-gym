param([string]$deck, [string]$outDir, [string]$only = "")
New-Item -ItemType Directory -Force $outDir | Out-Null
$pp = New-Object -ComObject PowerPoint.Application
$p = $pp.Presentations.Open($deck, $true, $false, $false)
$n = $p.Slides.Count
$want = @()
if ($only -ne "") { $want = $only.Split(",") | ForEach-Object { [int]$_ } }
for ($i = 1; $i -le $n; $i++) {
  if ($want.Count -gt 0 -and -not ($want -contains $i)) { continue }
  $f = Join-Path $outDir ("s{0:D2}.png" -f $i)
  $p.Slides.Item($i).Export($f, "PNG", 1600, 900)
}
$p.Close()
$pp.Quit()
"slides: $n"
