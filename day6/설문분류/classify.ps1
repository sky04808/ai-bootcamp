# 설문 응답(응답\*.txt)을 claude -p 로 하나씩 긍정/부정/기타로 분류하고 한 줄 요약해 결과.csv 로 모은다.
#
# 사용법 (이 폴더에서)
#   powershell -ExecutionPolicy Bypass -File classify.ps1 -Limit 3   # 먼저 3개만 시험
#   powershell -ExecutionPolicy Bypass -File classify.ps1            # 전체
#
# - claude 에게 도구를 하나도 주지 않는다 (--tools=, 빈 값): 응답 글을 읽고 답만 한다.
# - 파일 하나가 실패해도 '실패'로 적고 나머지는 계속한다.
# - 실행하는 동안 작업 완료 알림 Hook 은 끈다 (파일마다 알림이 오지 않게).
param(
    [int]$Limit = 0,
    [string]$InputDir = "응답",
    [string]$OutFile = "결과.csv"
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
# 한글이 깨지지 않게 claude 와 주고받는 글자를 UTF-8 로 맞춘다
$OutputEncoding = New-Object System.Text.UTF8Encoding $false
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
$env:CLAUDE_HOOK_QUIET = "1"

$prompt = "이 설문 응답을 긍정/부정/기타 중 하나로 분류하고 한 줄로 요약해. " +
          "불만이나 개선 요청이 중심이면 부정, 칭찬이나 만족이 중심이면 긍정, 수업과 관계없거나 의견이 없으면 기타. " +
          "형식: 분류|요약 (다른 말 없이 한 줄만)"
$allowed = @("긍정", "부정", "기타")

$files = Get-ChildItem -Path $InputDir -Filter *.txt | Sort-Object Name
if ($Limit -gt 0) { $files = $files | Select-Object -First $Limit }

# 엑셀은 = + - @ (와 탭·줄바꿈)으로 시작하는 칸을 수식으로 실행하므로, 그런 값 앞에 ' 를 붙여 글자로 남긴다
function Protect-Cell([string]$s) {
    if ($s -match '^[=+\-@\t\r]') { return "'" + $s }
    return $s
}

$rows = @()
$i = 0
foreach ($f in $files) {
    $i++
    $text = ""
    $label = "실패"; $summary = ""
    try {
        # 빈 파일이면 Get-Content 가 $null 을 주므로 문자열로 바꾼 뒤 다듬는다
        $text = "$(Get-Content $f.FullName -Raw -Encoding UTF8)".Trim()
        if (-not $text) { $label = "기타"; $summary = "(빈 응답)"; throw [System.OperationCanceledException]::new() }
        $out = $text | claude -p $prompt "--tools=" 2>$null
        if ($LASTEXITCODE -ne 0) { throw "claude 종료 코드 $LASTEXITCODE" }
        $line = ($out | Where-Object { $_ -match '\|' } | Select-Object -First 1)
        if (-not $line) { throw "형식에 맞는 답이 없음: $out" }
        $parts = $line.Split('|', 2)
        $label = $parts[0].Trim()
        $summary = $parts[1].Trim()
        if ($allowed -notcontains $label) { $summary = "[확인 필요: 분류값 '$label'] $summary"; $label = "확인필요" }
    } catch [System.OperationCanceledException] {
        # 빈 응답: claude 를 부르지 않고 넘어감
    } catch {
        $summary = "오류: $($_.Exception.Message)"
    }
    Write-Host ("[{0}/{1}] {2} -> {3}" -f $i, $files.Count, $f.Name, $label)
    $rows += [pscustomobject]@{ 파일 = $f.Name; 분류 = $label; 요약 = (Protect-Cell $summary); 원문 = (Protect-Cell $text) }
}

# 엑셀에서 한글이 깨지지 않게 BOM 이 있는 UTF-8 로 저장
$rows | Export-Csv -Path $OutFile -NoTypeInformation -Encoding UTF8
Write-Host ""
Write-Host "저장: $OutFile ($($rows.Count)건)"
$rows | Group-Object 분류 | Sort-Object Name | ForEach-Object { Write-Host ("  {0}: {1}건" -f $_.Name, $_.Count) }
