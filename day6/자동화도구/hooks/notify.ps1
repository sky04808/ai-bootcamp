# Claude Code Hook: 작업이 끝나거나(Stop) 내 입력·승인이 필요할 때(Notification) Windows 알림을 띄운다.
# 사용: powershell -File notify.ps1 <Stop|Notification>   (stdin으로 Hook JSON을 받음)
# 스크립트 안에서 claude -p 를 여러 번 부를 때는 CLAUDE_HOOK_QUIET=1 로 알림을 끈다.
param([string]$Event = "Stop")

if ($env:CLAUDE_HOOK_QUIET -eq "1") { exit 0 }
[Console]::InputEncoding = [Text.Encoding]::UTF8

# Hook이 넘겨 준 JSON에서 메시지 꺼내기 (없으면 기본 문구)
$raw = [Console]::In.ReadToEnd()
$msg = $null
try { $msg = ($raw | ConvertFrom-Json).message } catch {}
if (-not $msg) {
    $msg = if ($Event -eq "Notification") { "입력이나 승인이 필요합니다." } else { "작업이 끝났습니다." }
}
$title = if ($Event -eq "Notification") { "Claude Code - 확인 필요" } else { "Claude Code - 완료" }

# 알림 표시는 별도 창 없는 프로세스로 넘겨서 Hook이 기다리지 않게 한다.
# 제목과 문구는 스크립트 글자 안에 끼워 넣지 않고 환경변수로 넘긴다.
# (문구에 따옴표가 섞여 있어도 명령으로 실행될 수 없게 하기 위함)
$env:CLAUDE_NOTIFY_TITLE = $title
$env:CLAUDE_NOTIFY_MSG = $msg
$script = @'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$n = New-Object System.Windows.Forms.NotifyIcon
$n.Icon = [System.Drawing.SystemIcons]::Information
$n.Visible = $true
$n.ShowBalloonTip(5000, $env:CLAUDE_NOTIFY_TITLE, $env:CLAUDE_NOTIFY_MSG, 'Info')
[System.Media.SystemSounds]::Asterisk.Play()
Start-Sleep -Seconds 6
$n.Dispose()
'@
$b64 = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($script))
Start-Process powershell -WindowStyle Hidden -ArgumentList "-NoProfile", "-EncodedCommand", $b64
