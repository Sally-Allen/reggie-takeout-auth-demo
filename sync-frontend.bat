@echo off
setlocal
title Sync frontend to Spring Boot static resources

REM The page lives in frontend\, but the running server serves it from
REM src\main\resources\static\. Run this after editing frontend\ files.

set "ROOT=%~dp0"
set "SRC=%ROOT%frontend"
set "DST=%ROOT%src\main\resources\static"
set "IDEA_MVN=D:\IntelliJ IDEA 2026.1.3\plugins\maven\lib\maven3\bin\mvn.cmd"

if not exist "%DST%" mkdir "%DST%"
copy /Y "%SRC%\index.html" "%DST%\" >nul
copy /Y "%SRC%\styles.css" "%DST%\" >nul
copy /Y "%SRC%\app.js" "%DST%\" >nul
echo [1/2] Frontend files copied to src\main\resources\static\

if exist "%IDEA_MVN%" (
    call "%IDEA_MVN%" -f "%ROOT%pom.xml" package -DskipTests
) else (
    call "%ROOT%mvnw.cmd" -f "%ROOT%pom.xml" package -DskipTests
)
if errorlevel 1 (
    echo.
    echo Build FAILED - old jar is unchanged. Nothing was broken.
    pause
    exit /b 1
)

echo.
echo [2/2] Build OK.
echo Restart the service (run.bat) to apply the new page.
echo Tip: frontend\index.html can also be opened directly in a browser.
echo      Then open http://localhost:8090 to check the backend.
pause
