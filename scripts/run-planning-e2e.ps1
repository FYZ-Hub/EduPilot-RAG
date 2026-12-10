# 阶段 11「聊天页确定性学业规划」浏览器 E2E 的隔离运行脚本。
#
# 设计要点：
# - 唯一 Compose project name：`edupilot-e2e-plan-<run-id>`，容器 / 网络都按项目隔离；
# - 数据与产物只写 `.tmp/e2e-plan/<run-id>/`，overlay 用 `!override` 整体替换基础文件的
#   `./data`，默认数据目录完全不参与；
# - `--env-file` 指向本次隔离目录里的空文件，避免 docker compose 读取仓库 `.env`；
# - 不打印解析后的 Compose 配置，不对默认项目执行 up / down / force-recreate / down -v；
# - `-Spec` 指定多个场景文件时按传入顺序**逐个**调用 playwright（不合并成一次），
#   因为 Playwright 会按文件名排序，把假设空知识库的 stage8 排到会导入文档的场景之后。
#
# 清理边界：
# - 前置校验发现同名项目已有容器时立即退出（退出码 2）：不创建目录、不创建资源、
#   绝不进入 finally 的 down 分支；
# - 只有本脚本确实开始创建项目资源（调用 `up`）之后，finally 才允许对本项目执行 down；
# - down 失败或按 project 标签仍有残留时，退出码为 3，隔离目录与日志一律保留，
#   即使传入 -CleanArtifacts 也不删除；
# - `-CleanArtifacts` 仅在主流程成功、down 成功、无残留时生效；
# - 删除前用解析后的绝对路径校验：父目录必须等于 `.tmp/e2e-plan/`，目录名必须等于 RunId。
#
# 退出码：0 成功；1 主流程失败；2 前置校验失败（项目已有容器）；3 清理失败/有残留；
#         4 参数错误或 Docker 查询不可用。
#
# -DockerCommand 仅用于“不启动服务的清理分支自测”，正常使用不要传。
[CmdletBinding()]
param(
  [string]$RunId,
  [switch]$SkipBuild,
  [switch]$CleanArtifacts,
  [string]$DockerCommand = 'docker',
  # 要执行的 Playwright 场景文件；默认只跑本功能的 planning.spec.ts。
  [string[]]$Spec = @('e2e/planning.spec.ts')
)

$ErrorActionPreference = 'Continue'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

if ([string]::IsNullOrWhiteSpace($RunId)) {
  $RunId = Get-Date -Format 'yyyyMMdd-HHmmss'
}
if ($RunId -notmatch '^[a-z0-9][a-z0-9-]{2,40}$') {
  Write-Host "!! RunId 只允许小写字母、数字与连字符（3-41 字符）：$RunId"
  exit 4
}

$project = "edupilot-e2e-plan-$RunId"
$runRoot = Join-Path '.tmp/e2e-plan' $RunId
$dataDir = Join-Path $runRoot 'data'
$nollmDir = Join-Path $runRoot 'data-nollm'
$resultsDir = Join-Path $runRoot 'test-results'
$logDir = Join-Path $runRoot 'logs'

function Write-Step {
  param([string]$Text)
  Write-Host "== $Text"
}

function Get-ProjectContainers {
  $raw = @(& $DockerCommand ps -a --filter "label=com.docker.compose.project=$project" --format '{{.Names}}' 2>$null)
  $names = @($raw | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
  return @{ Exit = $LASTEXITCODE; Names = $names }
}

# 0. 前置校验：同名项目不允许已有容器。
#    该分支在任何目录/资源创建之前退出，也不会进入 finally 的 down 分支。
Write-Step "前置校验：项目 $project 不应已有容器"
$pre = Get-ProjectContainers
if ($pre.Exit -ne 0) {
  Write-Host "!! 无法查询 Docker（退出码 $($pre.Exit)）；未做任何修改，不会执行 down"
  exit 4
}
if ($pre.Names.Count -gt 0) {
  Write-Host "!! 项目 $project 已存在容器：$($pre.Names -join ', ')"
  Write-Host '!! 本脚本未创建任何资源，不会执行 down；请更换 RunId，或人工确认后先处理这些容器'
  exit 2
}

New-Item -ItemType Directory -Force -Path $dataDir, $nollmDir, $resultsDir, $logDir | Out-Null

# 空的 env 文件：既避免读取仓库 .env，也让变量插值完全由本脚本显式注入。
$envFile = Join-Path $runRoot 'empty.env'
Set-Content -Path $envFile -Value '' -Encoding ascii

$env:E2E_PLAN_RUN = $RunId
$env:E2E_DATA_DIR = (Resolve-Path $dataDir).Path.Replace('\', '/')
$env:E2E_PLAN_NOLLM_DATA = (Resolve-Path $nollmDir).Path.Replace('\', '/')
$env:E2E_RESULTS_DIR = (Resolve-Path $resultsDir).Path.Replace('\', '/')

$compose = @(
  '-p', $project,
  '--env-file', $envFile,
  '-f', 'docker-compose.yml',
  '-f', 'docker-compose.e2e.yml',
  '-f', 'docker-compose.e2e-planning.yml'
)

function Invoke-ComposeStep([string[]]$Arguments, [string]$LogName) {
  $logPath = Join-Path $logDir $LogName
  $output = & $DockerCommand compose @compose @Arguments 2>&1
  $code = $LASTEXITCODE
  $output | Out-Host
  # 无论命令是否有输出都落盘，保证清理失败时日志一定存在。
  Set-Content -LiteralPath $logPath -Value ($output -join "`r`n") -Encoding utf8
  return $code
}

Write-Step "E2E run id: $RunId"
Write-Step "Compose project: $project"
Write-Step "Data dir: $dataDir"
Write-Step "No-LLM data dir: $nollmDir"
Write-Step "Results dir: $resultsDir"

$created = $false
$mainOk = $false
$cleanupOk = $true

try {
  # 1. 用当前工作区源码构建（镜像 tag 带本轮唯一后缀，不覆盖共享镜像）
  if (-not $SkipBuild) {
    Write-Step '构建当前源码镜像'
    if ((Invoke-ComposeStep @('build', 'backend', 'frontend', 'backend-nollm') 'build.log') -ne 0) {
      throw '镜像构建失败'
    }
  }

  # 2. 启动隔离环境（不发布宿主端口；--wait 等 healthcheck）
  Write-Step '启动隔离服务'
  # `up` 可能部分创建容器/网络；从这里开始，本项目资源才允许被 finally 清理。
  $created = $true
  if ((Invoke-ComposeStep @('up', '-d', '--no-build', '--wait', '--wait-timeout', '300') 'up.log') -ne 0) {
    throw '隔离环境启动失败'
  }

  # 3. 只跑指定场景（默认本功能的 planning.spec.ts；合入回归时传多个文件）。
  #    逐个文件调用，保持传入顺序：stage8 场景 1 假设起始是空知识库，
  #    若与会导入学业文档的场景一起传给 Playwright，会因文件名排序先跑 planning。
  foreach ($item in $Spec) {
    if ($item -notmatch '^e2e/[a-z0-9-]+\.spec\.ts$') {
      throw "非法的场景文件参数：$item"
    }
  }
  foreach ($item in $Spec) {
    $specName = [IO.Path]::GetFileNameWithoutExtension($item)
    Write-Step "运行 $item"
    $playwrightArgs = @('exec', '-T', 'frontend', 'pnpm', 'exec', 'playwright', 'test', $item)
    if ((Invoke-ComposeStep $playwrightArgs "playwright-$specName.log") -ne 0) {
      throw "Playwright 场景失败：$item（详见 logs/playwright-$specName.log）"
    }
  }

  $mainOk = $true
} catch {
  Write-Host "!! 主流程失败：$($_.Exception.Message)"
} finally {
  # 4. 只停本项目；绝不带 -v，绝不操作默认项目；未创建资源时什么都不做
  if ($created) {
    Write-Step "停止 $project"
    $downExit = Invoke-ComposeStep @('down', '--remove-orphans') 'down.log'
    $left = Get-ProjectContainers

    if ($downExit -ne 0) {
      $cleanupOk = $false
      Write-Host "!! down 退出码 $downExit；隔离目录与日志保留"
    }
    if ($left.Exit -ne 0) {
      $cleanupOk = $false
      Write-Host "!! 无法确认容器残留（查询退出码 $($left.Exit)）；隔离目录与日志保留"
    } elseif ($left.Names.Count -gt 0) {
      $cleanupOk = $false
      Write-Host "!! 项目容器未清理干净：$($left.Names -join ', ')；隔离目录与日志保留"
    }
    if ($cleanupOk) {
      Write-Step "已清理项目 $project 的容器与网络（数据在 $runRoot）"
    }
  } else {
    Write-Step '未创建项目资源，跳过 down'
  }
}

# 5. 汇总退出码
if ($mainOk -and $cleanupOk) {
  $exitCode = 0
} elseif (-not $mainOk) {
  $exitCode = 1
} else {
  $exitCode = 3
}

# 6. 产物清理：默认保留；仅当主流程成功、down 成功、无残留时才允许删除本轮隔离目录
$artifactsRemoved = $false
if ($CleanArtifacts) {
  if ($exitCode -ne 0) {
    Write-Host '!! -CleanArtifacts 已忽略：主流程或清理未成功，隔离目录与日志保留'
  } else {
    $expectedRoot = [System.IO.Path]::GetFullPath((Join-Path $repo '.tmp/e2e-plan'))
    $resolved = [System.IO.Path]::GetFullPath($runRoot)
    $parent = Split-Path $resolved -Parent
    $leaf = Split-Path $resolved -Leaf
    if ($leaf -eq $RunId -and
        [string]::Equals($parent, $expectedRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
      Write-Step "删除隔离目录 $resolved"
      Remove-Item -LiteralPath $resolved -Recurse -Force
      $artifactsRemoved = $true
    } else {
      Write-Host '!! 拒绝清理：目标不是本轮 .tmp/e2e-plan/<run-id> 目录'
    }
  }
}

if ($exitCode -eq 0) {
  if ($artifactsRemoved) {
    Write-Host "完成：隔离目录已按 -CleanArtifacts 删除（$runRoot）"
  } else {
    Write-Host "完成：runDir=$runRoot"
  }
  exit 0
}
Write-Host "未通过（exit=$exitCode）：产物保留在 $runRoot"
exit $exitCode
