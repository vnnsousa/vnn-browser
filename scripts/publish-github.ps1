<#
.SYNOPSIS
  Publica este repositório no GitHub com GitHub CLI, de forma explícita e segura.

.DESCRIPTION
  Não armazena tokens. Exige que `gh auth login` já tenha sido feito pelo dono
  da conta. Cria o repositório se ainda não existir e envia a branch atual.

.EXAMPLE
  pwsh ./scripts/publish-github.ps1 -Owner meu-usuario -Visibility public

.EXAMPLE
  pwsh ./scripts/publish-github.ps1 -Owner minha-org -Repo vnn-browser -SkipChecks
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$')]
  [string]$Owner,

  [ValidatePattern('^[A-Za-z0-9._-]+$')]
  [string]$Repo = 'vnn-browser',

  [ValidateSet('public', 'private')]
  [string]$Visibility = 'public',

  [switch]$SkipChecks
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location -LiteralPath $root

function Stop-WithMessage([string]$Message) {
  Write-Error $Message
  exit 1
}

if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
  Stop-WithMessage 'GitHub CLI (gh) não encontrado. Instale em https://cli.github.com/ e execute: gh auth login'
}
& gh auth status *> $null
if ($LASTEXITCODE -ne 0) {
  Stop-WithMessage 'Nenhuma sessão autenticada do GitHub CLI. Execute primeiro: gh auth login'
}

if (-not (Test-Path -LiteralPath (Join-Path $root '.git'))) {
  & git init -b main | Out-Null
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Não foi possível inicializar o repositório Git.' }
}

if (-not $SkipChecks) {
  Write-Host 'Executando lint e testes antes de publicar...'
  & npm run check
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'As verificações falharam. Corrija antes de publicar.' }
}

$fullName = "$Owner/$Repo"
$description = 'Navegador desktop open source inspirado no Vivaldi, com identidade e código próprios.'
& gh repo view $fullName *> $null
$repoExists = ($LASTEXITCODE -eq 0)

if ($repoExists) {
  $originUrl = & git remote get-url origin 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $originUrl) {
    & git remote add origin "https://github.com/$fullName.git"
  }
  & git push -u origin HEAD
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Falha ao enviar a branch para o GitHub.' }
} else {
  & gh repo create $fullName "--$Visibility" --source . --remote origin --push --description $description
  if ($LASTEXITCODE -ne 0) { Stop-WithMessage 'Não foi possível criar ou enviar o repositório.' }
}

Write-Host ''
Write-Host "Publicado: https://github.com/$fullName"
Write-Host 'Próximos passos sugeridos:'
Write-Host '  1. Revise descrição, tópicos e About no GitHub.'
Write-Host '  2. Ative Private vulnerability reporting em Security.'
Write-Host '  3. Crie a tag v0.1.0 se quiser disparar o workflow de release.'
