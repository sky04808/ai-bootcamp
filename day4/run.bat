@echo off
rem Weekly run: collect -> report -> draft alert to personal channel
rem Sharing to the group channel is never automatic: run "python approve.py" after checking.
set PYTHONUTF8=1
cd /d "%~dp0"

echo ===== %date% %time% >> run_log.txt
python collect.py >> run_log.txt 2>&1 || goto :fail
python report.py >> run_log.txt 2>&1 || goto :fail
python notify.py >> run_log.txt 2>&1 || goto :fail
echo done >> run_log.txt
exit /b 0

:fail
echo FAILED - see the error above >> run_log.txt
exit /b 1
