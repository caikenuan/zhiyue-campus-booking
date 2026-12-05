@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0.."

echo 重置演示数据会将预约、签到、申诉、操作日志恢复为种子状态。
echo 演示前建议执行一次，保证“明天 10:00-11:00 已被占用”等场景存在。
echo.
set /p CONFIRM=确认重置？(y/N):
if /i not "%CONFIRM%"=="y" exit /b 0

call scripts\start-mysql.bat
if errorlevel 1 exit /b 1

pushd backend
call npm run db:init
set RESULT=%errorlevel%
popd

if not "%RESULT%"=="0" (
  echo [错误] 重置失败，请确认 MySQL 已启动。
  pause
  exit /b 1
)
echo.
echo 演示数据已重置。
pause
