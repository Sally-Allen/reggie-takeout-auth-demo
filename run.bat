@echo off
chcp 65001 >nul
title 注册登录教学示例

echo ============================================================
echo   注册与登录功能教学示例
echo ============================================================
echo.
echo 启动前请确认：
echo   1. MySQL 已启动
echo   2. 已执行 sql\auth.sql 建库
echo   3. application.yml 里的数据库账号密码正确
echo.
echo 接口地址：http://localhost:8090
echo 测试请求：用 IDEA 打开 api.http
echo.
echo ============================================================
echo.

REM 优先用 IntelliJ IDEA 自带 Maven（本机已装），否则回退到项目自带 Wrapper
set "IDEA_MVN=D:\IntelliJ IDEA 2026.1.3\plugins\maven\lib\maven3\bin\mvn.cmd"
if exist "%IDEA_MVN%" (
    echo 使用 IntelliJ IDEA 自带 Maven 启动 ...
    call "%IDEA_MVN%" -f "%~dp0pom.xml" spring-boot:run
) else (
    echo 使用项目自带 Maven Wrapper 启动 ...
    call "%~dp0mvnw.cmd" spring-boot:run
)

pause
