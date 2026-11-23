# Renders FavBro's toolbar/store icons (original artwork) to icons/*.png.
# One-off helper, not a build step: the generated PNGs are committed.
# Usage (PowerShell, from the repo root):  .\tools\make-icons.ps1
Add-Type -AssemblyName System.Drawing

$outDir = Join-Path $PSScriptRoot '..\icons'
New-Item -ItemType Directory -Force $outDir | Out-Null

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $p = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = 2 * $r
    $p.AddArc($x, $y, $d, $d, 180, 90)
    $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $p.CloseFigure()
    return $p
}

foreach ($size in 16, 32, 48, 128) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::Transparent)
    $s = $size / 16.0

    # Tile
    $tile = New-RoundedRect (0.5 * $s) (0.5 * $s) (15 * $s) (15 * $s) (3.2 * $s)
    $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 37, 99, 175))), $tile)

    # The "bar": a light strip across the upper half
    $bar = New-RoundedRect (2.5 * $s) (3.5 * $s) (11 * $s) (4.2 * $s) (1.2 * $s)
    $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 235, 243, 255))), $bar)

    # Two items on the bar, and a separator between them
    $item = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 190, 60))
    $g.FillEllipse($item, 3.6 * $s, 4.6 * $s, 2 * $s, 2 * $s)
    $g.FillEllipse($item, 10.4 * $s, 4.6 * $s, 2 * $s, 2 * $s)
    $penW = [Math]::Max(1.0, 0.9 * $s)
    $sep = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(255, 37, 99, 175)), $penW
    $g.DrawLine($sep, 8 * $s, 4.3 * $s, 8 * $s, 6.9 * $s)

    # A small folder below the bar (dropdown hint)
    $fold = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 255, 202, 80))
    $tab = New-RoundedRect (4 * $s) (9 * $s) (3.4 * $s) (2 * $s) (0.6 * $s)
    $g.FillPath($fold, $tab)
    $body = New-RoundedRect (4 * $s) (10 * $s) (8 * $s) (4.2 * $s) (0.8 * $s)
    $g.FillPath($fold, $body)

    $g.Dispose()
    $path = Join-Path $outDir "icon$size.png"
    $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Output "wrote $path"
}
