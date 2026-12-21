@echo off
chcp 65001 >nul
title Lustyx - %~nx1
"%~dp0lustyx.exe" %*
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if not "%EXIT_CODE%"=="0" (
    echo [Lustyx] Process exited with code %EXIT_CODE%.
) else (
    echo [Lustyx] Execution finished.
)
pause
exit /b %EXIT_CODE%
