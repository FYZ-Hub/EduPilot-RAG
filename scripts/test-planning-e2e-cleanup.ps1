# 不启动任何服务的清理边界自测：用 stub 替换 docker，模拟三个必测分支
# （同名项目已存在 / down 失败 / 正常退出）与两个补充分支（up 失败 / build 失败）。
#
# 只验证 scripts/run-planning-e2e.ps1 的控制流与清理边界：
# - 不启动容器、不拉镜像、不访问网络、不读写项目 data 目录；
# - 所有 docker 调用都指向本脚本生成的 stub，真实 docker 完全不会被调用；
# - 自测产物只写 .tmp/e2e-plan/selftest-<stamp>/ 与 .tmp/e2e-plan/<run-id>/。
[CmdletBinding()]
param(
  [switch]$KeepArtifacts
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$main = Join-Path $PSScriptRoot 'run-planning-e2e.ps1'
if (-not (Test-Path -LiteralPath $main)) {
  Write-Host "!! 找不到 $main"
  exit 1
}

$stamp = Get-Date -Format 'yyyyMMddHHmmss'
$base = Join-Path $repo ".tmp/e2e-plan/selftest-$stamp"
New-Item -ItemType Directory -Force -Path $base | Out-Null

$stub = Join-Path $base 'stub-docker.ps1'
$stubText = @'
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Rest)

$mode = $env:STUB_MODE
$log = $env:STUB_LOG
if ($log) {
  $line = '[' + $mode + '] ' + ($Rest -join ' ')
  Add-Content -LiteralPath $log -Value $line -Encoding utf8
}

$verb = if ($Rest.Count -gt 0) { $Rest[0] } else { '' }

if ($verb -eq 'ps') {
  if ($mode -eq 'precheck') { Write-Output 'pre-existing-container'; exit 0 }
  if ($mode -eq 'downfail' -and (Test-Path -LiteralPath $env:STUB_DOWN_MARKER)) { Write-Output 'leftover-container'; exit 0 }
  exit 0
}

if ($verb -eq 'compose') {
  $sub = ''
  foreach ($a in $Rest) {
    if ($a -eq 'build' -or $a -eq 'up' -or $a -eq 'exec' -or $a -eq 'down' -or $a -eq 'config') { $sub = $a; break }
  }
  if ($sub -eq 'build') { if ($mode -eq 'buildfail') { exit 1 }; exit 0 }
  if ($sub -eq 'up')    { if ($mode -eq 'upfail')    { exit 1 }; exit 0 }
  if ($sub -eq 'exec')  { exit 0 }
  if ($sub -eq 'down') {
    Set-Content -LiteralPath $env:STUB_DOWN_MARKER -Value '1' -Encoding ascii
    if ($mode -eq 'downfail') { exit 1 }
    exit 0
  }
  exit 0
}

exit 0
'@
Set-Content -LiteralPath $stub -Value $stubText -Encoding utf8

$hostExe = (Get-Process -Id $PID).Path
$failures = New-Object System.Collections.Generic.List[string]

function Check([bool]$Condition, [string]$Message) {
  if ($Condition) {
    Write-Host "PASS $Message"
  } else {
    Write-Host "FAIL $Message"
    $failures.Add($Message)
  }
}

function Run-Case {
  param(
    [string]$Name,
    [string]$Mode,
    [string]$RunId,
    [string[]]$Extra = @()
  )
  $log = Join-Path $base "$Name.stub.log"
  $marker = Join-Path $base "$Name.down.marker"
  Remove-Item -LiteralPath $log, $marker -Force -ErrorAction SilentlyContinue
  $env:STUB_MODE = $Mode
  $env:STUB_LOG = $log
  $env:STUB_DOWN_MARKER = $marker

  $arguments = @('-NoProfile', '-File', $main, '-RunId', $RunId, '-DockerCommand', $stub) + $Extra
  $output = & $hostExe @arguments 2>&1 | ForEach-Object { "$_" }
  $code = $LASTEXITCODE
  $output | Set-Content -LiteralPath (Join-Path $base "$Name.stdout.log") -Encoding utf8

  $logText = if (Test-Path -LiteralPath $log) { Get-Content -LiteralPath $log -Raw -Encoding utf8 } else { '' }
  return @{
    Name = $Name
    Code = $code
    RunDir = Join-Path $repo ".tmp/e2e-plan/$RunId"
    Log = $log
    LogText = $logText
    Marker = $marker
    Stdout = $output
  }
}

$results = @()
$results += Run-Case -Name 'precheck' -Mode 'precheck' -RunId "selftest-pre-$stamp"
$results += Run-Case -Name 'downfail' -Mode 'downfail' -RunId "selftest-downfail-$stamp" -Extra @('-CleanArtifacts')
$results += Run-Case -Name 'normal' -Mode 'normal' -RunId "selftest-ok-$stamp" -Extra @('-CleanArtifacts')
$results += Run-Case -Name 'upfail' -Mode 'upfail' -RunId "selftest-upfail-$stamp" -Extra @('-CleanArtifacts')
$results += Run-Case -Name 'buildfail' -Mode 'buildfail' -RunId "selftest-buildfail-$stamp" -Extra @('-CleanArtifacts')

foreach ($r in $results) {
  Write-Host ''
  Write-Host "---- $($r.Name) (exit=$($r.Code)) ----"
  $r.Stdout | ForEach-Object { Write-Host "  $_" }
}

# 每个 compose 调用都必须带本项目名，且不得出现 down -v
foreach ($r in $results) {
  $composeLines = @($r.LogText -split "`r?`n" | Where-Object { $_ -match '\] compose' })
  foreach ($line in $composeLines) {
    Check ($line -match '-p edupilot-e2e-plan-') "$($r.Name): compose 只操作本项目"
  }
  Check ($r.LogText -notmatch 'down --remove-orphans -v') "$($r.Name): 未执行 down -v"
}

$pre = $results[0]
Check ($pre.Code -eq 2) 'precheck: 退出码 2'
Check (-not (Test-Path -LiteralPath $pre.RunDir)) 'precheck: 未创建隔离目录'
Check ($pre.LogText -match '\] ps') 'precheck: 执行过容器查询'
Check ($pre.LogText -notmatch '\] compose') 'precheck: 完全没有调用 compose（不会 down 已存在的项目）'

$down = $results[1]
Check ($down.Code -eq 3) 'downfail: 退出码 3（清理失败）'
Check (Test-Path -LiteralPath $down.RunDir) 'downfail: 隔离目录保留'
Check (Test-Path -LiteralPath (Join-Path $down.RunDir 'logs/down.log')) 'downfail: down.log 保留'
Check (Test-Path -LiteralPath $down.Marker) 'downfail: 确实尝试过 down'
Check ($down.LogText -match '\[downfail\] compose .*down') 'downfail: 记录到 down 调用'
Check (-not (($down.Stdout -join "`n").Contains('已删除隔离目录'))) 'downfail: -CleanArtifacts 未删除产物'

$ok = $results[2]
Check ($ok.Code -eq 0) 'normal: 退出码 0'
Check (-not (Test-Path -LiteralPath $ok.RunDir)) 'normal: -CleanArtifacts 删除了本轮目录'
Check ($ok.LogText -match '\[normal\] compose .*down') 'normal: 执行过 down'

$up = $results[3]
Check ($up.Code -eq 1) 'upfail: 退出码 1（主流程失败）'
Check (Test-Path -LiteralPath $up.RunDir) 'upfail: 主流程失败时保留隔离目录'
Check ($up.LogText -match '\[upfail\] compose .*up') 'upfail: 记录到 up 调用'
Check ($up.LogText -match '\[upfail\] compose .*down') 'upfail: 创建资源后仍尝试清理'

$build = $results[4]
Check ($build.Code -eq 1) 'buildfail: 退出码 1'
Check (Test-Path -LiteralPath $build.RunDir) 'buildfail: 保留隔离目录'
Check ($build.LogText -match '\[buildfail\] compose .*build') 'buildfail: 记录到 build 调用'
Check ($build.LogText -notmatch '\] compose .*down') 'buildfail: 未创建资源时绝不执行 down'

Write-Host ''
if ($failures.Count -gt 0) {
  Write-Host "自测失败：$($failures.Count) 项"
  Write-Host "证据保留在 $base"
  exit 1
}
Write-Host '自测全部通过'
if (-not $KeepArtifacts) {
  # 只删除本次自测生成的 run 目录与证据目录（均在 .tmp/e2e-plan 下）
  foreach ($r in $results) {
    if (Test-Path -LiteralPath $r.RunDir) {
      $parent = [System.IO.Path]::GetFullPath((Split-Path $r.RunDir -Parent))
      $expected = [System.IO.Path]::GetFullPath((Join-Path $repo '.tmp/e2e-plan'))
      if ([string]::Equals($parent, $expected, [System.StringComparison]::OrdinalIgnoreCase)) {
        Remove-Item -LiteralPath $r.RunDir -Recurse -Force
      }
    }
  }
  $baseParent = [System.IO.Path]::GetFullPath((Split-Path $base -Parent))
  $expectedBase = [System.IO.Path]::GetFullPath((Join-Path $repo '.tmp/e2e-plan'))
  if ([string]::Equals($baseParent, $expectedBase, [System.StringComparison]::OrdinalIgnoreCase)) {
    Remove-Item -LiteralPath $base -Recurse -Force
  }
  Write-Host '已清理自测产物'
} else {
  Write-Host "证据保留在 $base"
}
exit 0
