const { execFile, exec } = require('child_process');
const path = require('path');

function runCmd(cmd) {
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '', err });
    });
  });
}

class PcAppBlocker {
  constructor(store, onEvent) {
    this.store = store;
    this.onEvent = onEvent;
    this.guardTimer = null;
    this.isAdmin = false;
  }

  async checkAdmin() {
    const res = await runCmd('net session');
    this.isAdmin = res.ok;
    return this.isAdmin;
  }

  async listPcApps() {
    const ps = `
      $procs = Get-Process | Where-Object { $_.Path -and $_.Path -notlike 'C:\\Windows\\*' } |
        Group-Object ProcessName | ForEach-Object {
          $p = $_.Group[0]
          [PSCustomObject]@{
            name = $p.ProcessName
            exeName = [System.IO.Path]::GetFileName($p.Path)
            exePath = $p.Path
            title = ($_.Group | Where-Object { $_.MainWindowTitle } | Select-Object -First 1).MainWindowTitle
            memMB = [math]::Round((($_.Group | Measure-Object WorkingSet64 -Sum).Sum) / 1MB, 1)
            running = $true
          }
        } | Sort-Object memMB -Descending | Select-Object -First 40
      $procs | ConvertTo-Json -Compress
    `;
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
        if (err || !stdout.trim()) return resolve([]);
        try {
          const parsed = JSON.parse(stdout.trim());
          resolve(Array.isArray(parsed) ? parsed : [parsed]);
        } catch {
          resolve([]);
        }
      });
    });
  }

  _fwRuleNames(id) {
    return {
      out: `SHBAKH_APP_OUT_${id}`,
      in: `SHBAKH_APP_IN_${id}`
    };
  }

  async syncFirewallForRule(rule) {
    await this.checkAdmin();
    const names = this._fwRuleNames(rule.id);
    await runCmd(`netsh advfirewall firewall delete rule name="${names.out}"`);
    await runCmd(`netsh advfirewall firewall delete rule name="${names.in}"`);

    if (rule.blockInternet) {
      if (!rule.exePath) {
        return { ok: false, error: 'يلزم تحديد المسار الكامل لملف البرنامج (.exe) لتطبيق حظر الإنترنت عبر جدار حماية ويندوز.' };
      }
      if (!this.isAdmin) {
        return { ok: false, needAdmin: true, error: 'يلزم تشغيل التطبيق بصلاحية المسؤول (Administrator) لتعديل قواعد جدار حماية ويندوز.' };
      }
      const cleanPath = rule.exePath.replace(/\//g, '\\');
      const r1 = await runCmd(`netsh advfirewall firewall add rule name="${names.out}" dir=out action=block program="${cleanPath}" enable=yes`);
      const r2 = await runCmd(`netsh advfirewall firewall add rule name="${names.in}" dir=in action=block program="${cleanPath}" enable=yes`);
      if (!r1.ok && !r2.ok) {
        return { ok: false, needAdmin: true, error: 'تعذر إضافة قاعدة جدار الحماية. تأكد من صحة المسار وصلاحية المسؤول.' };
      }
    }
    return { ok: true };
  }

  async syncAllFirewallRules() {
    await this.checkAdmin();
    for (const rule of this.store.data.pcAppRules) {
      if (rule.blockInternet) {
        await this.syncFirewallForRule(rule);
      }
    }
  }

  async removeRuleFirewall(rule) {
    const names = this._fwRuleNames(rule.id);
    await runCmd(`netsh advfirewall firewall delete rule name="${names.out}"`);
    await runCmd(`netsh advfirewall firewall delete rule name="${names.in}"`);
  }

  startProcessGuard() {
    if (this.guardTimer) clearInterval(this.guardTimer);
    this.guardTimer = setInterval(async () => {
      const activeKillRules = this.store.data.pcAppRules.filter((r) => r.blockRun && r.exeName);
      if (activeKillRules.length === 0) return;

      const res = await runCmd('tasklist /FO CSV /NH');
      if (!res.ok || !res.stdout) return;

      const runningExeSet = new Set();
      for (const line of res.stdout.split(/\r?\n/)) {
        const m = line.match(/^"([^"]+)"/);
        if (m) runningExeSet.add(m[1].toLowerCase());
      }

      for (const rule of activeKillRules) {
        const target = rule.exeName.toLowerCase();
        if (runningExeSet.has(target)) {
          const k = await runCmd(`taskkill /F /IM "${rule.exeName}"`);
          if (k.ok) {
            rule.killCount = (rule.killCount || 0) + 1;
            rule.lastKilledAt = Date.now();
            this.store.save();
            if (this.onEvent) {
              this.onEvent({
                type: 'pc-app-killed',
                name: rule.name,
                exeName: rule.exeName,
                killCount: rule.killCount,
                time: Date.now()
              });
            }
          }
        }
      }
    }, 1500);
  }

  normalizeExeInput({ name, exePath }) {
    const cleanPath = String(exePath || '').trim().replace(/^"+|"+$/g, '');
    const exeName = cleanPath ? path.basename(cleanPath) : (String(name || '').endsWith('.exe') ? name : `${name}.exe`);
    const display = name || exeName.replace(/\.exe$/i, '');
    return { name: display, exePath: cleanPath, exeName };
  }

  browseForExe() {
    const ps = `
      Add-Type -AssemblyName System.Windows.Forms
      $dlg = New-Object System.Windows.Forms.OpenFileDialog
      $dlg.Title = "اختر ملف البرنامج (.exe) المراد تقييده"
      $dlg.Filter = "Executable Files (*.exe)|*.exe|All Files (*.*)|*.*"
      $dlg.InitialDirectory = "C:\\Program Files"
      if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
        Write-Output $dlg.FileName
      }
    `;
    return new Promise((resolve) => {
      execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { windowsHide: true }, (err, stdout) => {
        const picked = (stdout || '').trim();
        if (err || !picked) return resolve({ cancelled: true });
        const norm = this.normalizeExeInput({ exePath: picked });
        resolve({ cancelled: false, ...norm });
      });
    });
  }

  getStartupPath() {
    return path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'SHBAKH_5G.lnk');
  }

  isStartupEnabled() {
    const fs = require('fs');
    try { return fs.existsSync(this.getStartupPath()); } catch { return false; }
  }

  async setStartupEnabled(enable) {
    const fs = require('fs');
    const lnk = this.getStartupPath();
    if (!enable) {
      try { if (fs.existsSync(lnk)) fs.unlinkSync(lnk); } catch {}
      return false;
    }
    const rootDir = path.join(__dirname, '..');
    const builtExe = path.join(rootDir, 'release', 'SHBAKH-win32-x64', 'SHBAKH.exe');
    const targetPath = process.env.SHBAKH_EXE_PATH || (fs.existsSync(builtExe) ? builtExe : path.join(rootDir, 'تشغيل_تطبيق_الكمبيوتر.bat'));
    const workDir = path.dirname(targetPath);
    const icoPath = path.join(rootDir, 'desktop', 'app.ico');
    const iconLoc = fs.existsSync(icoPath) ? icoPath : 'shell32.dll,18';
    const ps = `$ws=New-Object -ComObject WScript.Shell; $s=$ws.CreateShortcut('${lnk.replace(/'/g, "''")}'); $s.TargetPath='${targetPath.replace(/'/g, "''")}'; $s.WorkingDirectory='${workDir.replace(/'/g, "''")}'; $s.IconLocation='${iconLoc.replace(/'/g, "''")}'; $s.Save()`;
    await runCmd(`powershell -NoProfile -ExecutionPolicy Bypass -Command "${ps}"`);
    return this.isStartupEnabled();
  }
}

module.exports = { PcAppBlocker };

