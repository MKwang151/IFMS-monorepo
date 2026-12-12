param(
    [Parameter(Mandatory=$true)][ValidatePattern('^(IFMSdb|ifms_enterprise_trial_[a-z0-9]+)$')][string]$Database,
    [Parameter(Mandatory=$true)][string]$Evidence,
    [string]$Backup,
    [ValidateRange(1024,65535)][int]$Port=8188,
    [string]$RedisUrl='redis://127.0.0.1:6379/11',
    [string]$RabbitVirtualHost='ifms_enterprise_demo'
)
$ErrorActionPreference='Stop'
if (!$env:IFMS_ENTERPRISE_PASSWORD -or !$env:IFMS_ENTERPRISE_PIN) { throw 'Load demo login and Accountant PIN in the local process first.' }
$demo=$PSScriptRoot.Replace([char]92,[char]47)
$repo=(Resolve-Path "$demo/../..").Path
$backend="$repo/backend"
$evidencePath=[IO.Path]::GetFullPath($Evidence)
$work=Split-Path -Parent $evidencePath
if (!(Test-Path -LiteralPath $work)) { New-Item -ItemType Directory -Path $work -Force | Out-Null }
$work=$work.Replace([char]92,[char]47)
$yaml=[IO.File]::ReadAllText("$backend/docker-compose.yml")
function ConfigVal([string]$name){([regex]::Match($yaml,"(?m)^\s*${name}:\s*(\S+)")).Groups[1].Value.Trim([char]34,[char]39)}
$env:DATABASE_URL="jdbc:postgresql://127.0.0.1:5433/$Database"
$env:DB_USERNAME=ConfigVal 'POSTGRES_USER'
$env:DB_PASSWORD=ConfigVal 'POSTGRES_PASSWORD'
$ru=[uri]::EscapeDataString((ConfigVal 'RABBITMQ_DEFAULT_USER'))
$rp=[uri]::EscapeDataString((ConfigVal 'RABBITMQ_DEFAULT_PASS'))
$vh=[uri]::EscapeDataString($RabbitVirtualHost)
$env:RABBITMQ_PRIVATE_URL="amqp://${ru}:${rp}@127.0.0.1:5672/$vh"
$env:REDIS_URL=$RedisUrl
$env:JWT_SECRET_KEY=[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(64))
$env:PORT=[string]$Port
$env:SERVER_ADDRESS='127.0.0.1'
$env:IFMS_ENTERPRISE_LOCAL_DEMO='true'
$env:IFMS_ENTERPRISE_IDENTITY_TOKEN=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
$env:AI_ENABLED='false'
$env:CHATBOT_ENABLED='false'
$env:SPRING_DEVTOOLS_RESTART_ENABLED='false'
$env:NOTIFICATION_CLEANUP_CRON='-'
$env:LOGGING_LEVEL_ROOT='WARN'
$env:LOGGING_LEVEL_ORG_HIBERNATE_SQL='OFF'
$env:LOGGING_LEVEL_ORG_HIBERNATE_ORM_JDBC_BIND='OFF'
$env:LOGGING_LEVEL_ORG_SPRINGFRAMEWORK_WEB='OFF'
if ($Database -eq 'IFMSdb' -and (!(Test-Path -LiteralPath $Backup -PathType Leaf))) {throw 'The original IFMSdb requires a verified backup'}
if (Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue) {throw 'Enterprise demo API port is already in use'}
[xml]$report=Get-Content -Raw "$backend/target/surefire-reports/TEST-com.mkwang.backend.accounting.FinancialWorkflowIntegrationTest.xml"
$cp=($report.testsuite.properties.property | Where-Object name -eq 'java.class.path').value
$cp='target/classes;'+(($cp.Split(';') | Select-Object -Skip 2) -join ';')
$javaHome=if ($env:JAVA_HOME) {$env:JAVA_HOME} else {'C:/Program Files/Java/jdk-21'}
$java=Join-Path $javaHome 'bin/java.exe'
Copy-Item -LiteralPath "$demo/EnterpriseDemoApplication.java" -Destination "$work/EnterpriseDemoApplication.java"
@('-Dspring.devtools.restart.enabled=false','-Duser.timezone=Asia/Ho_Chi_Minh','-cp',
  ('"'+$cp.Replace([char]92,[char]47)+'"'),('"'+$work+'/EnterpriseDemoApplication.java"')) |
    Set-Content -Encoding utf8NoBOM "$work/enterprise-java.args"
$proc=Start-Process $java -ArgumentList ('"@'+$work+'/enterprise-java.args"') -WorkingDirectory $backend -WindowStyle Hidden -PassThru -RedirectStandardOutput "$work/enterprise-backend.log" -RedirectStandardError "$work/enterprise-backend.err"
try {
    for($i=0;$i -lt 75;$i++){
        if($proc.HasExited){throw "Enterprise demo backend exited. Check $work/enterprise-backend.err"}
        $ready=Get-NetTCPConnection -State Listen -LocalPort $Port -OwningProcess $proc.Id -ErrorAction SilentlyContinue
        if($ready){break}
        Start-Sleep -Seconds 1
    }
    if(!$ready){throw 'Temporary enterprise backend did not reach port'}
    $argsSeed=@('-3.12','-X','utf8',"$demo/seed.py",'--apply','--database',$Database,'--port',[string]$Port,'--evidence',$evidencePath)
    if($Backup){$argsSeed+=@('--backup',$Backup)}
    & py @argsSeed
    $result=$LASTEXITCODE
} finally {
    if(!$proc.HasExited){Stop-Process -Id $proc.Id}
}
exit $result
