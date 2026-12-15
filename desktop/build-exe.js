const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const { packager } = require('@electron/packager');

const ROOT = path.join(__dirname, '..');
const ICO_PATH = path.join(__dirname, 'app.ico');
const PUBLIC_ICON_PNG = path.join(ROOT, 'public', 'icon-256.png');

// Generate a sharp multi-resolution (256, 64, 48, 32, 16) Shield + 5G Wave Emblem Windows .ICO & PNG
function generateWindowsIco() {
  const ps = `
    Add-Type -AssemblyName System.Drawing

    function Render-Emblem([int]$sz) {
      $bmp = New-Object System.Drawing.Bitmap($sz, $sz)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

      $pad = [Math]::Max(1, [int]($sz * 0.045))
      $box = $sz - ($pad * 2)
      $rad = [Math]::Max(3, [int]($sz * 0.22))
      $rect = New-Object System.Drawing.Rectangle($pad, $pad, $box, $box)
      $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $rect,
        [System.Drawing.Color]::FromArgb(255, 29, 78, 216),
        [System.Drawing.Color]::FromArgb(255, 11, 18, 34),
        45.0
      )

      $rr = New-Object System.Drawing.Drawing2D.GraphicsPath
      $rr.AddArc($pad, $pad, $rad, $rad, 180, 90)
      $rr.AddArc($pad + $box - $rad, $pad, $rad, $rad, 270, 90)
      $rr.AddArc($pad + $box - $rad, $pad + $box - $rad, $rad, $rad, 0, 90)
      $rr.AddArc($pad, $pad + $box - $rad, $rad, $rad, 90, 90)
      $rr.CloseFigure()
      $g.FillPath($bgBrush, $rr)

      $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(95, 147, 197, 253), [Math]::Max(1.0, $sz * 0.016))
      $g.DrawPath($borderPen, $rr)

      # Geometric Shield Contour
      $shield = New-Object System.Drawing.Drawing2D.GraphicsPath
      $pts = @(
        (New-Object System.Drawing.PointF(($sz * 0.50), ($sz * 0.16))),
        (New-Object System.Drawing.PointF(($sz * 0.79), ($sz * 0.26))),
        (New-Object System.Drawing.PointF(($sz * 0.79), ($sz * 0.50))),
        (New-Object System.Drawing.PointF(($sz * 0.50), ($sz * 0.84))),
        (New-Object System.Drawing.PointF(($sz * 0.21), ($sz * 0.50))),
        (New-Object System.Drawing.PointF(($sz * 0.21), ($sz * 0.26)))
      )
      $shield.AddPolygon($pts)
      $shFill = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(52, 59, 130, 246))
      $g.FillPath($shFill, $shield)
      $shPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(235, 96, 165, 250), [Math]::Max(1.4, $sz * 0.042))
      $shPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
      $g.DrawPath($shPen, $shield)

      # 5G Signal Arcs inside Shield
      $wPen1 = New-Object System.Drawing.Pen([System.Drawing.Color]::White, [Math]::Max(1.4, $sz * 0.052))
      $wPen1.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
      $wPen1.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
      $g.DrawArc($wPen1, ($sz * 0.30), ($sz * 0.35), ($sz * 0.40), ($sz * 0.40), 218, 104)

      $wPen2 = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 191, 219, 254), [Math]::Max(1.3, $sz * 0.048))
      $wPen2.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
      $wPen2.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
      $g.DrawArc($wPen2, ($sz * 0.38), ($sz * 0.46), ($sz * 0.24), ($sz * 0.24), 218, 104)

      # Active Emerald Core Node
      $dotR = [Math]::Max(2.0, $sz * 0.11)
      $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
      $g.FillEllipse($dotBrush, ($sz * 0.50) - ($dotR / 2), ($sz * 0.60) - ($dotR / 2), $dotR, $dotR)

      $g.Dispose()
      return $bmp
    }

    $sizes = @(256, 64, 48, 32, 16)
    $pngBlobs = @()
    foreach ($s in $sizes) {
      $b = Render-Emblem $s
      if ($s -eq 256) {
        $b.Save('${PUBLIC_ICON_PNG.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
      }
      $ms = New-Object System.IO.MemoryStream
      $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
      $pngBlobs += ,@{ Size = $s; Bytes = $ms.ToArray() }
      $b.Dispose()
    }

    $ico = New-Object System.IO.MemoryStream
    $bw = New-Object System.IO.BinaryWriter($ico)
    $bw.Write([UInt16]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]$pngBlobs.Count)

    $offset = 6 + (16 * $pngBlobs.Count)
    foreach ($item in $pngBlobs) {
      $dimByte = if ($item.Size -ge 256) { [byte]0 } else { [byte]$item.Size }
      $bw.Write($dimByte)
      $bw.Write($dimByte)
      $bw.Write([byte]0)
      $bw.Write([byte]0)
      $bw.Write([UInt16]1)
      $bw.Write([UInt16]32)
      $bw.Write([UInt32]$item.Bytes.Length)
      $bw.Write([UInt32]$offset)
      $offset += $item.Bytes.Length
    }
    foreach ($item in $pngBlobs) {
      $bw.Write($item.Bytes)
    }
    $bw.Flush()
    [System.IO.File]::WriteAllBytes('${ICO_PATH.replace(/'/g, "''")}', $ico.ToArray())
  `;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true });
  console.log('Generated Multi-Size Windows ICO:', ICO_PATH, fs.statSync(ICO_PATH).size, 'bytes');
}

function copyDirRecursive(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, entry.name);
    const d = path.join(dstDir, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else if (entry.isFile()) fs.copyFileSync(s, d);
  }
}

function syncAppResourcesInPlace(releaseAppDir) {
  for (const d of ['server', 'public', 'desktop']) {
    copyDirRecursive(path.join(ROOT, d), path.join(releaseAppDir, d));
  }
  for (const f of ['package.json', 'README.md', 'SHBAKH-Android.apk']) {
    const src = path.join(ROOT, f);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(releaseAppDir, f));
  }
}

function isExeRunningLocked(filePath) {
  if (!fs.existsSync(filePath)) return false;
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', '(Get-Process SHBAKH -ErrorAction SilentlyContinue | Measure-Object).Count'], { windowsHide: true, encoding: 'utf8' });
    if (parseInt(out.trim(), 10) > 0) return true;
    const fd = fs.openSync(filePath, 'r+');
    fs.closeSync(fd);
    return false;
  } catch {
    return true;
  }
}

async function build() {
  generateWindowsIco();
  const existingExe = path.join(ROOT, 'release', 'SHBAKH-win32-x64', 'SHBAKH.exe');
  const existingAppDir = path.join(ROOT, 'release', 'SHBAKH-win32-x64', 'resources', 'app');
  if (fs.existsSync(existingExe) && fs.existsSync(existingAppDir)) {
    syncAppResourcesInPlace(existingAppDir);
    console.log('UPDATED_EXE_BUNDLE:', existingExe);
    return;
  }
  try {
    const appPaths = await packager({
      dir: ROOT,
      name: 'SHBAKH',
      platform: 'win32',
      arch: 'x64',
      out: path.join(ROOT, 'release'),
      overwrite: true,
      asar: false,
      icon: ICO_PATH,
      ignore: [
        /^\/release($|\/)/,
        /^\/android-app($|\/)/,
        /^\/\.git($|\/)/,
        /^\/\.github($|\/)/,
        /^\/public\/css\/liquid-glass\.css$/,
        /^\/public\/js\/atmosphere\.js$/
      ],
      win32metadata: {
        CompanyName: 'SHBAKH Systems',
        FileDescription: 'SHBAKH Router & Network Control',
        ProductName: 'SHBAKH',
        InternalName: 'SHBAKH',
        OriginalFilename: 'SHBAKH.exe',
        'requested-execution-level': 'asInvoker'
      }
    });
    console.log('PACKAGED_EXE_AT:', appPaths.join(', '));
  } catch (err) {
    if ((err.code === 'EBUSY' || err.code === 'EPERM') && fs.existsSync(existingExe) && fs.existsSync(existingAppDir)) {
      syncAppResourcesInPlace(existingAppDir);
      console.log('IN_PLACE_UPDATED_RUNNING_EXE:', existingExe);
    } else {
      throw err;
    }
  }
}

build().catch((err) => {
  console.error('BUILD_FAILED:', err);
  process.exit(1);
});
