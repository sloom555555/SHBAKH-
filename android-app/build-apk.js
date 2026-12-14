const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const APP_DIR = __dirname;
const ROOT_DIR = path.join(APP_DIR, '..');
const BUILD_DIR = path.join(APP_DIR, 'build');
const SRC_MAIN = path.join(APP_DIR, 'src', 'main');
const ASSETS_DIR = path.join(SRC_MAIN, 'assets');
const OUT_APK = path.join(ROOT_DIR, 'SHBAKH-Android.apk');
const KEYSTORE_PATH = path.join(APP_DIR, 'shbakh-release.p12');

const SDK_ROOT = process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk');
const BUILD_TOOLS = path.join(SDK_ROOT, 'build-tools', '34.0.0');
const PLATFORM_JAR = path.join(SDK_ROOT, 'platforms', 'android-34', 'android.jar');

function run(bin, args, opts = {}) {
  return execFileSync(bin, args, { stdio: 'pipe', encoding: 'utf8', windowsHide: true, ...opts });
}

function collectFiles(dir, ext) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...collectFiles(p, ext));
    else if (!ext || p.toLowerCase().endsWith(ext)) out.push(p);
  }
  return out;
}

function main() {
  if (!fs.existsSync(PLATFORM_JAR)) throw new Error('Missing android.jar at ' + PLATFORM_JAR);

  // Note: Use C:\temp staging directory if workspace path has Arabic characters so aapt2/d8 ASCII path parsers never choke!
  const STAGE = path.join(process.env.TEMP || 'C:\\Windows\\Temp', 'shbakh_apk_build');
  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });

  // Sync shared zero-emoji CSS, SVG icons, and emblem into assets/
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  fs.copyFileSync(path.join(ROOT_DIR, 'public', 'css', 'app.css'), path.join(ASSETS_DIR, 'app.css'));
  fs.copyFileSync(path.join(ROOT_DIR, 'public', 'js', 'icons.js'), path.join(ASSETS_DIR, 'icons.js'));
  fs.copyFileSync(path.join(ROOT_DIR, 'public', 'icon.svg'), path.join(ASSETS_DIR, 'icon.svg'));

  // Ensure legacy PNG launcher icon exists for pre-Android 8 devices
  const xxhdpiDir = path.join(SRC_MAIN, 'res', 'mipmap-xxhdpi');
  fs.mkdirSync(xxhdpiDir, { recursive: true });
  const pubPng = path.join(ROOT_DIR, 'public', 'icon-256.png');
  if (!fs.existsSync(pubPng)) {
    // Generate icon via build-exe icon generator if not generated yet
    const ps = `
      Add-Type -AssemblyName System.Drawing
      $bmp = New-Object System.Drawing.Bitmap(192, 192)
      $g = [System.Drawing.Graphics]::FromImage($bmp)
      $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
      $rect = New-Object System.Drawing.Rectangle(0, 0, 192, 192)
      $bg = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.Color]::FromArgb(255,29,78,216), [System.Drawing.Color]::FromArgb(255,11,18,34), 45.0)
      $g.FillRectangle($bg, $rect)
      $pts = @(
        (New-Object System.Drawing.PointF(96, 32)),
        (New-Object System.Drawing.PointF(152, 52)),
        (New-Object System.Drawing.PointF(152, 98)),
        (New-Object System.Drawing.PointF(96, 162)),
        (New-Object System.Drawing.PointF(40, 98)),
        (New-Object System.Drawing.PointF(40, 52))
      )
      $shPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(240,96,165,250), 8)
      $g.DrawPolygon($shPen, $pts)
      $wPen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, 10)
      $wPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
      $wPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
      $g.DrawArc($wPen, 58, 68, 76, 76, 218, 104)
      $dot = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255,16,185,129))
      $g.FillEllipse($dot, 85, 108, 22, 22)
      $bmp.Save('${path.join(xxhdpiDir, 'ic_launcher.png').replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)
      $g.Dispose(); $bmp.Dispose()
    `;
    run('powershell.exe', ['-NoProfile', '-Command', ps]);
  } else {
    fs.copyFileSync(pubPng, path.join(xxhdpiDir, 'ic_launcher.png'));
  }

  // Copy src/main into ASCII staging folder so Windows aapt2/d8/zipalign handle all paths cleanly
  const copyRec = (s, d) => {
    fs.mkdirSync(d, { recursive: true });
    for (const ent of fs.readdirSync(s, { withFileTypes: true })) {
      const sp = path.join(s, ent.name);
      const dp = path.join(d, ent.name);
      if (ent.isDirectory()) copyRec(sp, dp);
      else fs.copyFileSync(sp, dp);
    }
  };
  const stageSrc = path.join(STAGE, 'main');
  copyRec(SRC_MAIN, stageSrc);

  const resZip = path.join(STAGE, 'compiled_res.zip');
  const genJavaDir = path.join(STAGE, 'gen');
  const classesDir = path.join(STAGE, 'classes');
  const dexDir = path.join(STAGE, 'dex');
  const unsignedApk = path.join(STAGE, 'unsigned.apk');
  const alignedApk = path.join(STAGE, 'aligned.apk');
  const signedApk = path.join(STAGE, 'signed.apk');
  for (const d of [genJavaDir, classesDir, dexDir]) fs.mkdirSync(d, { recursive: true });

  console.log('[1/5] Compiling Android resources with aapt2...');
  run(path.join(BUILD_TOOLS, 'aapt2.exe'), ['compile', '--dir', path.join(stageSrc, 'res'), '-o', resZip]);
  run(path.join(BUILD_TOOLS, 'aapt2.exe'), [
    'link',
    '-I', PLATFORM_JAR,
    '--manifest', path.join(stageSrc, 'AndroidManifest.xml'),
    '-A', path.join(stageSrc, 'assets'),
    '--java', genJavaDir,
    '--auto-add-overlay',
    '-o', unsignedApk,
    resZip
  ]);

  console.log('[2/5] Compiling Java sources with javac...');
  const javaFiles = [...collectFiles(path.join(stageSrc, 'java'), '.java'), ...collectFiles(genJavaDir, '.java')];
  run('javac', [
    '--release', '8',
    '-encoding', 'UTF-8',
    '-cp', PLATFORM_JAR,
    '-d', classesDir,
    ...javaFiles
  ]);

  console.log('[3/5] Converting bytecode to Dalvik DEX with d8...');
  const classFiles = collectFiles(classesDir, '.class');
  run('cmd.exe', [
    '/c',
    path.join(BUILD_TOOLS, 'd8.bat'),
    '--min-api', '24',
    '--lib', PLATFORM_JAR,
    '--output', dexDir,
    ...classFiles
  ]);

  // Add classes.dex to root of unsigned.apk using .NET ZipFile (both assemblies loaded)
  const addDexPs = `
    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::Open('${unsignedApk.replace(/'/g, "''")}', [System.IO.Compression.ZipArchiveMode]::Update)
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, '${path.join(dexDir, 'classes.dex').replace(/'/g, "''")}', 'classes.dex') | Out-Null
    $zip.Dispose()
  `;
  run('powershell.exe', ['-NoProfile', '-Command', addDexPs]);

  console.log('[4/5] Aligning APK on 4-byte boundaries with zipalign...');
  run(path.join(BUILD_TOOLS, 'zipalign.exe'), ['-f', '-p', '4', unsignedApk, alignedApk]);

  const stageKeystore = path.join(STAGE, 'shbakh.p12');
  if (!fs.existsSync(KEYSTORE_PATH)) {
    run('keytool', [
      '-genkeypair',
      '-keystore', stageKeystore,
      '-storetype', 'PKCS12',
      '-storepass', 'shbakh2026',
      '-keypass', 'shbakh2026',
      '-alias', 'shbakh',
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-dname', 'CN=SHBAKH Network Control, OU=Engineering, O=SHBAKH, L=Riyadh, C=SA'
    ]);
    fs.copyFileSync(stageKeystore, KEYSTORE_PATH);
  } else {
    fs.copyFileSync(KEYSTORE_PATH, stageKeystore);
  }

  console.log('[5/5] Signing APK (V1 + V2 + V3) & Verifying with apksigner...');
  run('cmd.exe', [
    '/c',
    path.join(BUILD_TOOLS, 'apksigner.bat'),
    'sign',
    '--ks', stageKeystore,
    '--ks-pass', 'pass:shbakh2026',
    '--key-pass', 'pass:shbakh2026',
    '--out', signedApk,
    alignedApk
  ]);

  const verifyOut = run('cmd.exe', [
    '/c',
    path.join(BUILD_TOOLS, 'apksigner.bat'),
    'verify',
    '--verbose',
    signedApk
  ]);

  fs.copyFileSync(signedApk, OUT_APK);
  fs.mkdirSync(BUILD_DIR, { recursive: true });
  fs.copyFileSync(signedApk, path.join(BUILD_DIR, 'SHBAKH-Android.apk'));

  const sizeKB = Math.round(fs.statSync(OUT_APK).size / 1024);
  console.log('====================================================');
  console.log('SUCCESS! Built & Signed Standalone Android APK:');
  console.log('Path :', OUT_APK);
  console.log('Size :', sizeKB, 'KB');
  console.log(verifyOut.trim());
  console.log('====================================================');
}

main();
