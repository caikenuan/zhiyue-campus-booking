@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0.."

echo ============================================
echo   智约 · 本地演示一键启动
echo   老师现场观看版：不需要服务器和域名
echo ============================================
echo.

echo [1/5] 检查并启动 MySQL...
call scripts\start-mysql.bat
if errorlevel 1 (
  echo [错误] MySQL 启动失败。
  pause
  exit /b 1
)
echo.

echo [2/5] 重置为干净的演示数据（6 场地 / 14 预约）...
pushd backend
call npm run db:init
if errorlevel 1 (
  echo [错误] 数据库初始化失败，请检查 MySQL 是否已启动。
  popd
  pause
  exit /b 1
)
echo.
echo 创建一条“5 分钟前开始”的预约，用于现场演示签到...
call npm run demo:checkin
popd
echo.

echo [3/5] 检查后端端口 3000...
netstat -ano | findstr ":3000" | findstr "LISTENING" >nul
if errorlevel 1 (
  start "智约-后端" cmd /k "%~dp0start-backend.bat"
  echo 后端启动中...
) else (
  echo 后端已在运行，跳过启动。
)
echo.

echo [4/5] 等待后端健康检查...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ok=$false; for($i=0;$i -lt 40;$i++){ try { $r=Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:3000/api/health' -TimeoutSec 2; if($r.StatusCode -eq 200){$ok=$true;break} } catch {}; Start-Sleep -Milliseconds 500 }; if($ok){exit 0}else{exit 1}"
if errorlevel 1 (
  echo [错误] 后端 20 秒内未就绪，请查看“智约-后端”窗口的报错。
  pause
  exit /b 1
)
echo 后端健康检查通过：http://localhost:3000/api/health
echo.

echo [5/5] 启动管理端...
netstat -ano | findstr ":5173" | findstr "LISTENING" >nul
if errorlevel 1 (
  start "智约-管理端" cmd /k "%~dp0start-admin.bat"
  echo 管理端启动中：http://localhost:5173
) else (
  echo 管理端已在运行：http://localhost:5173
)
echo.

echo 等待管理端编译...
timeout /t 8 /nobreak >nul
start "" http://localhost:5173
echo.
echo ============================================
echo   启动完成
echo   管理端：http://localhost:5173
echo   后端：  http://localhost:3000/api/health
echo   账号：admin / admin123（学院管理员）
echo         manager / manager123（场地管理员）
echo         2024030202003 / 123456（学生 蔡珂暖）
echo   小程序：用微信开发者工具打开 frontend\mini-program
echo ============================================
echo 关闭“智约-后端”和“智约-管理端”窗口即可停止服务。
pause
