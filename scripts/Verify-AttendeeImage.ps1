[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)][ValidatePattern('^[A-Za-z0-9][A-Za-z0-9._:/@-]*$')][string]$Image,
  [Parameter(Mandatory = $true)][ValidatePattern('^sha256:[0-9a-f]{64}$')][string]$ExpectedImageId,
  [Parameter(Mandatory = $true)][ValidateSet('linux/amd64', 'linux/arm64')][string]$Platform,
  [Parameter(Mandatory = $true)][string]$ReceiptPath
)
# Source-free machine check only. Never pulls, loads, builds, installs or scans.
$ErrorActionPreference = 'Stop'
$receiptFile = [IO.Path]::GetFullPath($ReceiptPath)
$logFile = $receiptFile + '.log'
if ([IO.File]::Exists($receiptFile) -or [IO.File]::Exists($logFile)) {
  throw 'Choose a new receipt path; an output file already exists.'
}
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'Docker CLI is required.' }
$phase = 'preflight'
$status = 'FAIL'
$cleanup = 'NOT_NEEDED'
$containerId = $null
$hostArch = 'unknown'
$engineArch = 'unknown'
$engineOs = 'unknown'
$runtimeArch = 'unknown'
$imageId = $null
$coldSeconds = 0
$restartSeconds = 0
$startedAt = [DateTime]::UtcNow.ToString('o')
$name = 'ptk-playground-machine-check-' + $PID + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
$failure = $null
function Invoke-Docker {
  param([string[]]$DockerArguments)
  $result = & docker @DockerArguments
  if ($LASTEXITCODE -ne 0) { throw "Docker command failed during $script:phase." }
  return (($result | ForEach-Object { [string]$_ }) -join [Environment]::NewLine).Trim()
}
function Normalize-Architecture {
  param([string]$Value)
  switch ($Value.ToLowerInvariant()) {
    { $_ -in @('x86_64', 'amd64', 'x64') } { return 'amd64' }
    { $_ -in @('aarch64', 'arm64') } { return 'arm64' }
    default { return 'unknown' }
  }
}
function Write-NewUtf8File {
  param([string]$File, [string]$Text)
  $stream = [IO.File]::Open($File, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
  $writer = New-Object IO.StreamWriter($stream, (New-Object Text.UTF8Encoding($false)))
  try { $writer.Write($Text) } finally { $writer.Dispose() }
}
function Wait-StrictHealth {
  $clock = [Diagnostics.Stopwatch]::StartNew()
  while ($clock.Elapsed.TotalSeconds -lt 90) {
    $health = Invoke-Docker -DockerArguments @('inspect', $script:containerId, '--format', '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}')
    if ($health -eq 'healthy') { return }
    if ($health -ne 'starting') { throw "Container health is $health during $script:phase." }
    Start-Sleep -Seconds 1
  }
  throw "Container did not become healthy within90seconds during $script:phase."
}
try {
  $expectedArch = $Platform.Split('/')[1]
  try { $hostArch = Normalize-Architecture ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString()) }
  catch {
    $nativeArch = $env:PROCESSOR_ARCHITEW6432
    if (-not $nativeArch) { $nativeArch = $env:PROCESSOR_ARCHITECTURE }
    $hostArch = Normalize-Architecture ([string]$nativeArch)
  }
  $endpoint = $env:DOCKER_HOST
  if (-not $endpoint) { $endpoint = Invoke-Docker -DockerArguments @('context', 'inspect', '--format', '{{.Endpoints.docker.Host}}') }
  if (-not ($endpoint.StartsWith('npipe://') -or $endpoint.StartsWith('unix://'))) {
    throw 'Use a local Docker engine for native-machine qualification.'
  }
  $engineOs = Invoke-Docker -DockerArguments @('info', '--format', '{{.OSType}}')
  $engineArch = Normalize-Architecture (Invoke-Docker -DockerArguments @('info', '--format', '{{.Architecture}}'))
  if ($engineOs -ne 'linux') { throw 'Docker must run Linux containers.' }
  if ($engineArch -ne $expectedArch -or $hostArch -ne $expectedArch) {
    throw 'Host, Docker engine and requested image must match for a native-machine check.'
  }
  $phase = 'image-identity'
  $imageInfo = Invoke-Docker -DockerArguments @('image', 'inspect', $Image, '--format', '{{json .}}') | ConvertFrom-Json
  $imageId = $imageInfo.Id
  if ($imageId -ne $ExpectedImageId) { throw 'Loaded image ID differs from release card.' }
  if (($imageInfo.Os + '/' + $imageInfo.Architecture) -ne $Platform) { throw 'Loaded image platform differs from release card.' }
  if ($imageInfo.Config.User -ne 'node') { throw 'Expected image USER node.' }
  $phase = 'create-isolated-container'
  $containerId = Invoke-Docker -DockerArguments @(
    'create', '--pull=never', '--name', $name, '--init', '--read-only',
    '--tmpfs', '/tmp:rw,size=16m,mode=1777', '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges:true',
    '--publish', '127.0.0.1:3080:3080', '--publish', '127.0.0.1:3443:3443',
    '--env', 'PTK_PLAYGROUND_HOST=0.0.0.0', '--env', 'PTK_PASSIVE_HTTP_PORT=3080',
    '--env', 'PTK_PASSIVE_HTTPS_PORT=3443', $Image
  )
  if ($containerId -notmatch '^[0-9a-f]{64}$') { $containerId = $null; throw 'Unexpected Docker create result.' }
  $phase = 'cold-health'
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $null = Invoke-Docker -DockerArguments @('start', $containerId)
  Wait-StrictHealth
  $coldSeconds = [Math]::Round($clock.Elapsed.TotalSeconds, 3)
  $null = Invoke-Docker -DockerArguments @('exec', $containerId, 'node', 'passive/healthcheck.mjs')
  $runtimeArch = Normalize-Architecture (Invoke-Docker -DockerArguments @('exec', $containerId, 'node', '-p', 'process.arch'))
  if ($runtimeArch -ne $expectedArch) { throw 'Runtime architecture differs from the selected native platform.' }
  $phase = 'isolation'
  $actual = Invoke-Docker -DockerArguments @('inspect', $containerId, '--format', '{{json .}}') | ConvertFrom-Json
  if ($actual.Config.User -ne 'node' -or -not $actual.HostConfig.Init -or -not $actual.HostConfig.ReadonlyRootfs -or $actual.HostConfig.Privileged) { throw 'Expected non-root/init/read-only/unprivileged controls are missing.' }
  if (@($actual.HostConfig.CapDrop).Count -ne 1 -or $actual.HostConfig.CapDrop[0] -ne 'ALL' -or ($actual.HostConfig.CapAdd -and @($actual.HostConfig.CapAdd).Count -gt 0)) { throw 'Capability controls differ.' }
  if (-not (@($actual.HostConfig.SecurityOpt) -contains 'no-new-privileges:true')) { throw 'no-new-privileges is missing.' }
  if ($actual.HostConfig.NetworkMode -eq 'host') { throw 'Host networking is not permitted.' }
  foreach ($mount in @($actual.Mounts | Where-Object { $null -ne $_ })) {
    if ($mount.Type -ne 'tmpfs' -or $mount.Destination -ne '/tmp') { throw 'Unexpected host/volume mount.' }
  }
  foreach ($port in @('3080/tcp', '3443/tcp')) {
    $bindings = @($actual.NetworkSettings.Ports.$port)
    if ($bindings.Count -ne 1 -or $bindings[0].HostIp -ne '127.0.0.1') { throw 'Expected loopback-only published ports.' }
  }
  $phase = 'restart-health'
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $null = Invoke-Docker -DockerArguments @('restart', '--time', '5', $containerId)
  Wait-StrictHealth
  $restartSeconds = [Math]::Round($clock.Elapsed.TotalSeconds, 3)
  $null = Invoke-Docker -DockerArguments @('exec', $containerId, 'node', 'passive/healthcheck.mjs')
  $phase = 'complete'
  $status = 'PASS'
} catch {
  $failure = $_.Exception.Message
} finally {
  if ($containerId) {
    try {
      $logs = (& docker logs $containerId 2>&1 | Out-String)
      Write-NewUtf8File -File $logFile -Text $logs
    } catch { $status = 'FAIL'; $failure = 'Could not write fresh diagnostic log.' }
    try {
      $null = & docker rm --force $containerId
      if ($LASTEXITCODE -ne 0) { throw 'Docker cleanup failed' }
      $cleanup = 'PASS'
    } catch { $cleanup = 'FAIL'; $status = 'FAIL'; $failure = 'Owned container cleanup failed.' }
  }
  $record = [ordered]@{
    schema = 'ptk-playground-machine-check/v1'
    status = $status
    phase = $phase
    startedAt = $startedAt
    finishedAt = [DateTime]::UtcNow.ToString('o')
    imageRef = $Image
    expectedImageId = $ExpectedImageId
    imageId = $imageId
    platform = $Platform
    hostArchitecture = $hostArch
    engineOs = $engineOs
    engineArchitecture = $engineArch
    runtimeArchitecture = $runtimeArch
    nativePlatformConsistency = $status
    coldHealthySeconds = $coldSeconds
    restartHealthySeconds = $restartSeconds
    waitBudgetSecondsPerStart = 90
    strictBothPortHealth = $status
    isolation = $status
    cleanup = $cleanup
    sourceCheckoutRequired = $false
    pullAttempted = $false
    loadAttempted = $false
    buildAttempted = $false
    dependencyInstallAttempted = $false
    browserJourney = 'NOT_RUN'
    ptkScan = 'NOT_RUN'
    offlineDisconnection = 'NOT_VERIFIED'
    failure = $failure
  }
  Write-NewUtf8File -File $receiptFile -Text ($record | ConvertTo-Json -Depth 5)
}
Write-Output "$status : $phase; receipt: $receiptFile"
if ($status -ne 'PASS') { exit 1 }
