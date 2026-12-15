// SHBAKH v6.2 — Zero-Drop High-Speed Gigabit + Low-Latency Gaming Optimizer
// Checks existing NIC/TCP/Firewall/Hosts state BEFORE changing anything so the connection never resets needlessly.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { exec } = require('child_process');

const PORTAL_DOMAINS = [
  'shbakh', 'www.shbakh', 'admin.shbakh',
  'my.shbakh', 'www.my.shbakh', 'me.shbakh', 'shbakh.lan', 'portal.shbakh', 'shbakh.local', 'my.shbakh.local'
];

function runCmd(cmd, timeout = 25000) {
  return new Promise((resolve) => {
    exec(cmd, { windowsHide: true, timeout }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

function runPs(script, timeout = 25000) {
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return runCmd(`powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encoded}`, timeout);
}

async function isProcessAdmin() {
  const res = await runCmd('net session');
  return res.ok;
}

async function runElevatedPs(psScript, tmpName = 'shbakh_elevated.ps1') {
  const adminNow = await isProcessAdmin();
  if (adminNow) {
    return runPs(psScript, 25000);
  }
  const tmpScript = path.join(os.tmpdir(), tmpName);
  fs.writeFileSync(tmpScript, '\uFEFF' + psScript + '\n', 'utf8');
  // Strict 25s timeout so a missed/hidden UAC dialog NEVER hangs the app!
  const r = await runPs(
    `try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -PassThru -Wait -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File "${tmpScript.replace(/"/g, '`"')}"'; if ($p) { exit $p.ExitCode } else { exit 1 } } catch { exit 1 }`,
    25000
  );
  return r;
}

async function checkPcNetworkHealth() {
  const ps = `
    $cfg = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null } | Select-Object -First 1
    if (-not $cfg) { Write-Output '{}'; exit 0 }
    $ipObj = $cfg.IPv4Address | Select-Object -First 1
    $adapter = Get-NetAdapter -InterfaceIndex $cfg.InterfaceIndex
    $dnsV4 = @()
    $dnsV6 = @()
    if ($cfg.DnsServer) {
      $dnsV4 = @($cfg.DnsServer | Where-Object { $_.AddressFamily -eq 2 } | Select-Object -ExpandProperty ServerAddresses)
      $dnsV6 = @($cfg.DnsServer | Where-Object { $_.AddressFamily -eq 23 } | Select-Object -ExpandProperty ServerAddresses)
    }
    $afd = Get-ItemProperty -Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\AFD\\Parameters' -ErrorAction SilentlyContinue
    $mm = Get-ItemProperty -Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile' -ErrorAction SilentlyContinue
    $im = Get-NetAdapterAdvancedProperty -Name $adapter.Name -RegistryKeyword '*InterruptModeration' -ErrorAction SilentlyContinue
    $eee = Get-NetAdapterAdvancedProperty -Name $adapter.Name -RegistryKeyword '*EEE' -ErrorAction SilentlyContinue
    $fwPortal = (netsh advfirewall firewall show rule name="SHBAKH_PORTAL_IN" 2>$null) -match 'SHBAKH_PORTAL_IN'
    $fwDns = (netsh advfirewall firewall show rule name="SHBAKH_DNS_IN_UDP" 2>$null) -match 'SHBAKH_DNS_IN_UDP'
    $hostsRaw = Get-Content 'C:\\Windows\\System32\\drivers\\etc\\hosts' -Raw -ErrorAction SilentlyContinue
    $hostsOk = ($hostsRaw -match '(?im)^\\s*(127\\.0\\.0\\.1|192\\.168\\.\\d+\\.\\d+)\\s+my\\.shbakh\\b') -and ($hostsRaw -match '(?im)^\\s*(127\\.0\\.0\\.1|192\\.168\\.\\d+\\.\\d+)\\s+shbakh\\b')
    [PSCustomObject]@{
      adapterName = $adapter.Name
      adapterDesc = $adapter.InterfaceDescription
      mac = ($adapter.MacAddress -replace '-', ':').ToUpper()
      linkSpeed = $adapter.LinkSpeed
      ip = $ipObj.IPAddress
      prefix = $ipObj.PrefixLength
      isStaticIp = ($ipObj.PrefixOrigin -eq 'Manual')
      isEthernet = ($adapter.Name -eq 'Ethernet')
      gateway = $cfg.IPv4DefaultGateway.NextHop
      dns = $dnsV4
      dnsV6 = $dnsV6
      hasIpv6DnsLeak = ($dnsV6.Count -gt 0)
      hasBrokenDns = ($dnsV4 -contains '8.8.4.3' -or ($afd.DefaultReceiveWindow -eq 65536))
      hasSlowGoogleDns = ($dnsV4 -contains '8.8.8.8')
      interruptModerationOn = ($im -and ($im.RegistryValue -contains '1' -or $im.RegistryValue -eq 1))
      eeeOn = ($eee -and ($eee.RegistryValue -contains '1' -or $eee.RegistryValue -eq 1))
      throttlingDisabled = ($mm -and $mm.NetworkThrottlingIndex -eq 4294967295)
      rscEnabled = $false
      portalFirewallOpen = [bool]($fwPortal -and $fwDns)
      portalHostsOk = [bool]$hostsOk
    } | ConvertTo-Json -Compress
  `;
  const r = await runPs(ps);
  try {
    return JSON.parse(r.stdout.trim() || '{}');
  } catch {
    return {};
  }
}

function buildPortalFirewallAndHostsPs() {
  const hostsEntries = PORTAL_DOMAINS.map((d) => `127.0.0.1 ${d}`).join("`r`n");
  return `
# Ensure Windows Firewall allows LAN phones to reach SHBAKH DNS (53), Portal (80/3888), and mDNS (5353)
$rules = @(
  @{ Name='SHBAKH_DNS_IN_UDP'; Args='dir=in action=allow protocol=UDP localport=53 profile=any enable=yes' },
  @{ Name='SHBAKH_DNS_IN_TCP'; Args='dir=in action=allow protocol=TCP localport=53 profile=any enable=yes' },
  @{ Name='SHBAKH_PORTAL_IN';  Args='dir=in action=allow protocol=TCP localport=80,3888,3890,3891 profile=any enable=yes' },
  @{ Name='SHBAKH_MDNS_IN';    Args='dir=in action=allow protocol=UDP localport=5353 profile=any enable=yes' }
)
foreach ($r in $rules) {
  $exists = (netsh advfirewall firewall show rule name="$($r.Name)" 2>$null) -match $r.Name
  if (-not $exists) {
    Start-Process -FilePath 'netsh.exe' -ArgumentList "advfirewall firewall add rule name=\`"$($r.Name)\`" $($r.Args)" -WindowStyle Hidden -Wait
  }
}

# Ensure Windows hosts maps my.shbakh -> 127.0.0.1 so PC always opens http://my.shbakh even if DHCP IP changes
$hostsPath = 'C:\\Windows\\System32\\drivers\\etc\\hosts'
$raw = if (Test-Path $hostsPath) { Get-Content $hostsPath -Raw -Encoding UTF8 } else { '' }
$startTag = '# >>> SHBAKH_PORTAL_START >>>'
$endTag = '# <<< SHBAKH_PORTAL_END <<<'
$pattern = [regex]::Escape($startTag) + '[\\s\\S]*?' + [regex]::Escape($endTag) + '\\r?\\n?'
$cleaned = [regex]::Replace($raw, $pattern, '').TrimEnd()
$block = "$startTag\`r\`n${hostsEntries}\`r\`n$endTag"
$finalHosts = "$cleaned\`r\`n\`r\`n$block\`r\`n"
[System.IO.File]::WriteAllText($hostsPath, $finalHosts, (New-Object System.Text.UTF8Encoding($false)))
ipconfig /flushdns | Out-Null
`;
}

async function ensurePortalFirewallAndHosts() {
  const before = await checkPcNetworkHealth().catch(() => ({}));
  if (before.portalFirewallOpen && before.portalHostsOk) {
    return { ok: true, changed: false, pcHealth: before };
  }
  const ps = `$ErrorActionPreference = 'SilentlyContinue'\n${buildPortalFirewallAndHostsPs()}`;
  const res = await runElevatedPs(ps, 'shbakh_portal_fix.ps1');
  const after = await checkPcNetworkHealth().catch(() => ({}));
  return {
    ok: !!(after.portalFirewallOpen && after.portalHostsOk),
    changed: true,
    uacCancelled: !res.ok && !(after.portalFirewallOpen && after.portalHostsOk),
    pcHealth: after
  };
}

async function optimizeWindowsNetwork(localDnsRunning = false, upstreamDns = null, options = {}) {
  const actions = [];
  const before = await checkPcNetworkHealth().catch(() => ({}));

  const ups = Array.isArray(upstreamDns) && upstreamDns.length >= 2 && upstreamDns.every((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d))
    ? upstreamDns
    : ['84.235.6.55', '84.235.57.230'];
  const dnsServers = localDnsRunning
    ? `'127.0.0.1', '${ups[0]}', '${ups[1]}'`
    : `'${ups[0]}', '${ups[1]}'`;

  // NOTE: We NEVER call Set-NetAdapterAdvancedProperty unless the current value differs,
  // and by default (zeroDrop=true) we skip NIC-restarting properties so the internet NEVER drops!
  const allowNicReset = !!options.allowNicReset;

  const psScript = `
$ErrorActionPreference = 'SilentlyContinue'

# 1. Remove any 64KB Winsock AFD cap (zero drop)
$afd = 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\AFD\\Parameters'
if (Test-Path $afd) {
  Remove-ItemProperty -Path $afd -Name 'DefaultReceiveWindow' -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $afd -Name 'DefaultSendWindow' -ErrorAction SilentlyContinue
  Remove-ItemProperty -Path $afd -Name 'FastSendDatagramThreshold' -ErrorAction SilentlyContinue
}

# 2. Gaming / low-latency multimedia scheduler (zero drop)
$mm = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile'
if (Test-Path $mm) {
  New-ItemProperty -Path $mm -Name 'NetworkThrottlingIndex' -Value 0xffffffff -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $mm -Name 'SystemResponsiveness' -Value 0 -PropertyType DWord -Force | Out-Null
}
$gamesTask = 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games'
if (Test-Path $gamesTask) {
  New-ItemProperty -Path $gamesTask -Name 'GPU Priority' -Value 8 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $gamesTask -Name 'Priority' -Value 6 -PropertyType DWord -Force | Out-Null
  New-ItemProperty -Path $gamesTask -Name 'Scheduling Category' -Value 'High' -PropertyType String -Force | Out-Null
}

# 3. Ethernet interface tuning (check-before-write so it NEVER drops active connection needlessly!)
$eth = Get-NetAdapter -Name 'Ethernet' -ErrorAction SilentlyContinue
if ($eth -and $eth.Status -eq 'Up') {
  $guid = $eth.InterfaceGuid
  if ($guid) {
    $ifReg = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\$guid"
    if (Test-Path $ifReg) {
      Remove-ItemProperty -Path $ifReg -Name 'TcpAckFrequency' -ErrorAction SilentlyContinue
      New-ItemProperty -Path $ifReg -Name 'TCPNoDelay' -Value 1 -PropertyType DWord -Force | Out-Null
    }
  }

  $ipIf = Get-NetIPInterface -InterfaceIndex $eth.InterfaceIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue
  if ($ipIf -and $ipIf.InterfaceMetric -ne 5) {
    Set-NetIPInterface -InterfaceIndex $eth.InterfaceIndex -AddressFamily IPv4 -InterfaceMetric 5
  }
  Set-DnsClientServerAddress -InterfaceIndex $eth.InterfaceIndex -ServerAddresses @(${dnsServers})

  ${allowNicReset ? `
  $desiredProps = @{
    '*EEE' = '0'
    'AdvancedEEE' = '0'
    'PowerSavingMode' = '0'
    '*InterruptModeration' = '0'
  }
  foreach ($k in $desiredProps.Keys) {
    $cur = Get-NetAdapterAdvancedProperty -Name 'Ethernet' -RegistryKeyword $k -ErrorAction SilentlyContinue
    if ($cur -and ($cur.RegistryValue -ne $desiredProps[$k])) {
      Set-NetAdapterAdvancedProperty -Name 'Ethernet' -RegistryKeyword $k -RegistryValue $desiredProps[$k]
    }
  }
  ` : ''}
}

$wifi = Get-NetAdapter -Name 'Wi-Fi' -ErrorAction SilentlyContinue
if ($wifi) {
  Set-NetIPInterface -InterfaceIndex $wifi.InterfaceIndex -AddressFamily IPv4 -InterfaceMetric 500
  Set-DnsClientServerAddress -InterfaceIndex $wifi.InterfaceIndex -ServerAddresses @(${dnsServers})
}

# 4. Windows TCP stack tuning (instant, zero drop)
netsh int tcp set global autotuninglevel=normal | Out-Null
netsh int tcp set global rss=enabled | Out-Null
netsh int tcp set global rsc=disabled | Out-Null
netsh int tcp set global timestamps=disabled | Out-Null
netsh int tcp set global ecncapability=disabled | Out-Null
netsh int tcp set global initialRto=300 | Out-Null

# 5. Firewall & hosts for http://my.shbakh
${buildPortalFirewallAndHostsPs()}
`;

  const res = await runElevatedPs(psScript, 'shbakh_safe_boost.ps1');
  const after = await checkPcNetworkHealth().catch(() => before);

  if (res.ok || (after.throttlingDisabled && after.portalHostsOk)) {
    actions.push(`ضبط كرت الشبكة (${after.linkSpeed || '1 Gbps'}) بدون قطع اتصال: TCPNoDelay + إلغاء خنق الألعاب + تعطيل ECN/RSC`);
    actions.push(`ضبط DNS الكمبيوتر على الأسرع قياساً (${localDnsRunning ? '127.0.0.1 ← ' : ''}${ups[0]} / ${ups[1]})`);
    if (after.portalFirewallOpen && after.portalHostsOk) {
      actions.push('فتح جدار الحماية (منافذ 53 و 80 و 3888) وتسجيل نطاق my.shbakh على الكمبيوتر بنجاح');
    }
  } else {
    actions.push('تعذر تعديل إعدادات ويندوز (يلزم الموافقة على صلاحية المسؤول UAC لفتح جدار الحماية وتسجيل my.shbakh)');
  }

  return { actions, pcHealth: after, elevatedOk: res.ok };
}

// 100% Non-Disruptive Router Fast-Path (checks before writing; NEVER restarts Wi-Fi or drops WAN!)
async function optimizeRouterFastPath(huawei, localIp = '192.168.8.126', _localMac = '', keepCustomDns = false) {
  const actions = [];
  const cur = await huawei.getWifiAndSecurity(localIp).catch(() => null);
  const changed = [];

  if (!cur || !cur.security?.coneNat) {
    await huawei.updateSecuritySetting('nat', { coneNat: true }, localIp).catch(() => {});
    changed.push('Cone NAT');
  }
  if (!cur || !cur.security?.upnpEnabled) {
    await huawei.updateSecuritySetting('upnp', { enabled: true }, localIp).catch(() => {});
    changed.push('UPnP');
  }
  if (!cur || !cur.security?.dmzEnabled || cur.security?.dmzIp !== localIp) {
    await huawei.updateSecuritySetting('dmz', { enabled: true, ip: localIp }, localIp).catch(() => {});
    changed.push(`DMZ→${localIp}`);
  }
  if (!cur || cur.security?.sipAlgEnabled) {
    await huawei.updateSecuritySetting('sip', { enabled: false, port: '5060' }, localIp).catch(() => {});
    changed.push('تعطيل SIP ALG');
  }

  if (changed.length) {
    actions.push(`تفعيل Open NAT للألعاب (${changed.join(' + ')}) بدون أي انقطاع`);
  } else {
    actions.push(`إعدادات Open NAT للألعاب سليمة ومفعلة أصلاً (Cone NAT + UPnP + DMZ على ${localIp} + SIP ALG معطل)`);
  }

  if (!keepCustomDns) {
    await huawei.restoreDhcpDefaultDns().catch(() => {});
  }
  return actions;
}

// Safe 5G check kept for backward compatibility
async function autoTuneBest5GBands(huawei, store = null) {
  const cur = await huawei.getFullTelemetry();
  if (cur.is5G && (cur.rf.nrsinr ?? 0) >= 12 && cur.rf.band4G !== '40' && cur.rf.band4G !== '28') {
    return {
      chosen: {
        label: `إشارة الجيل الخامس ممتازة ومستقرة (Band ${cur.rf.band4G} + 5G)`,
        hex: cur.bandConfig.lteBandHex || '1',
        has5G: true,
        nrRsrp: cur.rf.nrrsrp,
        nrSinr: cur.rf.nrsinr,
        nrBw: parseInt(cur.rf.nrdlbandwidth || '80', 10),
        lteSinr: cur.rf.sinr,
        hasCa: !!cur.rf.sccPci
      },
      telemetry: cur
    };
  }

  const finalTel = await huawei.setBands({ networkMode: '00', rawHex: '1' });
  if (store && store.data && store.data.watchdog) {
    store.data.watchdog.enabled = true;
    store.data.watchdog.preferredNetworkMode = '00';
    store.data.watchdog.preferredLteBand = '1';
    store.save();
  }
  return {
    chosen: {
      label: 'تثبيت آمن Band 1 (2100 MHz + 5G n40)',
      hex: '1',
      has5G: finalTel.is5G,
      nrRsrp: finalTel.rf.nrrsrp,
      nrSinr: finalTel.rf.nrsinr,
      nrBw: parseInt(finalTel.rf.nrdlbandwidth || '80', 10),
      lteSinr: finalTel.rf.sinr,
      hasCa: !!finalTel.rf.sccPci
    },
    telemetry: finalTel
  };
}

module.exports = {
  checkPcNetworkHealth,
  ensurePortalFirewallAndHosts,
  optimizeWindowsNetwork,
  optimizeRouterFastPath,
  autoTuneBest5GBands
};
