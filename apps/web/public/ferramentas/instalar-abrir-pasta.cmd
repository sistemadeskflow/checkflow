@echo off
rem ============================================================================
rem  CheckFlow - "abridor de pastas": faz o botao "Abrir" do CheckFlow abrir a
rem  pasta do trabalho no Explorer (link checkflow:abrir?caminho=...).
rem  So abre PASTAS: nunca executa arquivos.
rem
rem  Uso:
rem    instalar-abrir-pasta.cmd                  so este usuario (sem administrador)
rem    instalar-abrir-pasta.cmd /todos           todos os usuarios do computador (administrador)
rem    instalar-abrir-pasta.cmd /todos /silencioso   para GPO / implantacao automatica
rem    instalar-abrir-pasta.cmd /remover [/todos]    desinstala
rem
rem  GPO (todos os computadores do dominio de uma vez):
rem    Configuracao do Computador > Politicas > Configuracoes do Windows > Scripts >
rem    Inicializacao > adicionar este arquivo com os parametros: /todos /silencioso
rem    (copie o arquivo para o compartilhamento NETLOGON ou outra pasta de rede lida
rem    pelos computadores). Rodar de novo apenas atualiza.
rem ============================================================================
setlocal
set "CF_ARGS=%*"
powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-Expression ((Get-Content -LiteralPath '%~f0' -Raw -Encoding UTF8) -split '#PS#')[2]"
set "CF_SAIDA=%ERRORLEVEL%"
echo %CF_ARGS% | find /i "/silencioso" >nul || pause
exit /b %CF_SAIDA%
#PS#
$ErrorActionPreference = 'Stop'
$opcoes = "$env:CF_ARGS".ToLower()
$todos = $opcoes -match '/todos'
$silencioso = $opcoes -match '/silencioso'
$remover = $opcoes -match '/remover'
function Avisar([string]$texto, [string]$cor = 'Gray') { if (-not $silencioso) { Write-Host $texto -ForegroundColor $cor } }

if ($todos) {
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $admin) { Avisar 'Para instalar para TODOS os usuarios, execute como administrador (ou via GPO).' 'Red'; exit 1 }
  $pasta = Join-Path $env:ProgramData 'CheckFlow'
  $chave = 'HKLM:\Software\Classes\checkflow'
} else {
  $pasta = Join-Path $env:LOCALAPPDATA 'CheckFlow'
  $chave = 'HKCU:\Software\Classes\checkflow'
}
$script = Join-Path $pasta 'abrir-pasta.ps1'

if ($remover) {
  if (Test-Path $chave) { Remove-Item -Path $chave -Recurse -Force }
  if (Test-Path -LiteralPath $script) { Remove-Item -LiteralPath $script -Force }
  Avisar 'Abridor de pastas do CheckFlow removido.' 'Green'
  exit 0
}

New-Item -ItemType Directory -Force $pasta | Out-Null
$conteudo = @'
# CheckFlow - abre no Explorer a pasta de um link checkflow:abrir?caminho=<caminho codificado>
param([string]$url)
$texto = $url -replace '^checkflow:(//)?(abrir)?/?\??', ''
$valor = ($texto -split '&' | Where-Object { $_ -like 'caminho=*' } | Select-Object -First 1)
if (-not $valor) { exit 1 }
$caminho = [Uri]::UnescapeDataString($valor.Substring(8)).Trim()
# so pastas de rede (\\servidor\...) ou de disco (C:\...); nada de comandos ou URLs
if ($caminho -notmatch '^(\\\\[^\\/:*?"<>|]+\\[^:*?"<>|]+|[A-Za-z]:\\[^:*?"<>|]*)$') { exit 1 }
function Abrir([string]$pasta) { Start-Process -FilePath 'explorer.exe' -ArgumentList ('"{0}"' -f $pasta); exit 0 }
if (Test-Path -LiteralPath $caminho -PathType Container) { Abrir $caminho }
# Prinergy e afins nomeiam a pasta como "OP_DESCRICAO" (ex.: Jobs\P26657_CATALOGO INPOL), e
# isso pode estar em QUALQUER trecho do caminho (ex.: Jobs\P26657\UserDefinedFolders\...).
# Percorre trecho a trecho: o que nao existir com o nome exato vira a pasta irma que comeca com
# ele seguido de _ - . ou espaco. (Split-Path -LiteralPath -Parent nao existe no PS 5.1.)
$semBarra = $caminho.TrimEnd('\')
function Resolver([string]$c) {
  if ($c -match '^(\\\\[^\\]+\\[^\\]+)(.*)$') { $atual = $Matches[1]; $resto = $Matches[2] }
  elseif ($c -match '^([A-Za-z]:\\)(.*)$') { $atual = $Matches[1]; $resto = $Matches[2] }
  else { return $null }
  if (-not (Test-Path -LiteralPath $atual -PathType Container)) { return $null }
  foreach ($trecho in ($resto -split '\\' | Where-Object { $_ })) {
    $script:parcial = $atual
    $proximo = [IO.Path]::Combine($atual, $trecho)
    if (Test-Path -LiteralPath $proximo -PathType Container) { $atual = $proximo; continue }
    $padrao = '^' + [regex]::Escape($trecho) + '([\s_.\-]|$)'
    $achada = Get-ChildItem -LiteralPath $atual -Directory -Filter ($trecho + '*') -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match $padrao } | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $achada) { return $null }
    $atual = $achada.FullName
  }
  return $atual
}
$resolvida = Resolver $semBarra
if ($resolvida) { Abrir $resolvida }
# a pasta ainda nao existe: abre ate onde deu para chegar (ou a mais proxima que existir) e avisa
$pai = $script:parcial
if (-not $pai) {
  $pai = $semBarra
  for ($i = 0; $i -lt 30 -and $pai -and -not (Test-Path -LiteralPath $pai -PathType Container); $i++) { $pai = [IO.Path]::GetDirectoryName($pai) }
  if ($pai -and -not (Test-Path -LiteralPath $pai -PathType Container)) { $pai = $null }
}
if ($pai) { Start-Process -FilePath 'explorer.exe' -ArgumentList ('"{0}"' -f $pai) }
Add-Type -AssemblyName PresentationFramework
[System.Windows.MessageBox]::Show("Pasta nao encontrada:`n$caminho", 'CheckFlow') | Out-Null
'@
Set-Content -LiteralPath $script -Value $conteudo -Encoding UTF8

New-Item -Path $chave -Force | Out-Null
Set-ItemProperty -Path $chave -Name '(default)' -Value 'URL:CheckFlow'
Set-ItemProperty -Path $chave -Name 'URL Protocol' -Value ''
# conhost --headless: roda o PowerShell sem abrir (nem piscar) janela; Windows antigo sem
# esse recurso usa so o -WindowStyle Hidden
$ps = '"{0}\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{1}" "%1"' -f $env:SystemRoot, $script
$conhost = Join-Path $env:SystemRoot 'System32\conhost.exe'
$semJanela = [Environment]::OSVersion.Version.Build -ge 18362 -and (Test-Path -LiteralPath $conhost)
$comando = if ($semJanela) { '"{0}" --headless {1}' -f $conhost, $ps } else { $ps }
New-Item -Path "$chave\shell\open\command" -Force | Out-Null
Set-ItemProperty -Path "$chave\shell\open\command" -Name '(default)' -Value $comando

Avisar ''
Avisar ('Pronto! O botao "Abrir" do CheckFlow agora abre as pastas no Explorer' + $(if ($todos) { ' (todos os usuarios deste computador).' } else { '.' })) 'Green'
Avisar 'Na primeira vez o navegador pergunta se pode abrir o CheckFlow: marque "sempre permitir".'
exit 0
