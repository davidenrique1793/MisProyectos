::[Bat To Exe Converter]
::
::YAwzoRdxOk+EWAjk
::fBw5plQjdCyDJGyX8VAjFB9RRRKLAE+/Fb4I5/jHzviCrExdZOMxbIrJ5uDWd7BLshe9Iql8hCgIyZ9YVE8MKkD5PVtl/D994zLTZ5fP4121HhzetxxpTTQk3lzewiI4b7M=
::YAwzuBVtJxjWCl3EqQJgSA==
::ZR4luwNxJguZRRnk
::Yhs/ulQjdF+5
::cxAkpRVqdFKZSDk=
::cBs/ulQjdF+5
::ZR41oxFsdFKZSDk=
::eBoioBt6dFKZSDk=
::cRo6pxp7LAbNWATEpCI=
::egkzugNsPRvcWATEpCI=
::dAsiuh18IRvcCxnZtBJQ
::cRYluBh/LU+EWAnk
::YxY4rhs+aU+JeA==
::cxY6rQJ7JhzQF1fEqQJQ
::ZQ05rAF9IBncCkqN+0xwdVs0
::ZQ05rAF9IAHYFVzEqQJQ
::eg0/rx1wNQPfEVWB+kM9LVsJDGQ=
::fBEirQZwNQPfEVWB+kM9LVsJDGQ=
::cRolqwZ3JBvQF1fEqQJQ
::dhA7uBVwLU+EWDk=
::YQ03rBFzNR3SWATElA==
::dhAmsQZ3MwfNWATElA==
::ZQ0/vhVqMQ3MEVWAtB9wSA==
::Zg8zqx1/OA3MEVWAtB9wSA==
::dhA7pRFwIByZRRnk
::Zh4grVQjdCyDJGyX8VAjFB9RRRKLAE+/Fb4I5/jHyOOdr0ItVewrfZ3n+6aLLuFT2kTqYZM/lklfit0FCBRKPiWubEExsWsi
::YB416Ek+ZG8=
::
::
::978f952a14a936cc963da21a135fa983
@echo off
title Arena Panter - Panel de Control

:: Guardar directorio actual (del .exe)
set "EXE_DIR=%cd%"

:: Ir al directorio del .bat (funciona al ejecutar .bat directamente)
cd /d "%~dp0"

:: Si panel.js no esta aqui, estamos en la carpeta temporal de BatToExe
:: Volver al directorio del .exe donde estan los archivos reales
if not exist "panel.js" cd /d "%EXE_DIR%"

:: DESACTIVAR QUICKEDIT
powershell -NoProfile -Command "try { $sig = '[DllImport(\"kernel32.dll\")] public static extern bool SetConsoleMode(IntPtr h, int m); [DllImport(\"kernel32.dll\")] public static extern IntPtr GetStdHandle(int n);'; $t = Add-Type -MemberDefinition $sig -Name 'CM' -Namespace 'W' -PassThru -ErrorAction SilentlyStop; if ($t) { $h = [W.CM]::GetStdHandle(-10); [W.CM]::SetConsoleMode($h, 23) } } catch {}"

:: VERIFICAR NODE
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js no encontrado
    pause
    exit /b 1
)

:: VERIFICAR DEPENDENCIAS
if not exist "node_modules" call npm install
if not exist "panel.js" (echo [ERROR] panel.js no encontrado & pause & exit /b 1)
if not exist "panel.html" (echo [ERROR] panel.html no encontrado & pause & exit /b 1)

:: MATAR PROCESOS ANTERIORES EN PUERTO 5000
for /f "tokens=5" %%p in ('netstat -aon ^| findstr :5000 ^| findstr LISTENING') do taskkill /PID %%p /F >nul 2>&1

:: INICIAR SERVIDOR EN SEGUNDO PLANO
start /b node panel.js

:: ESPERAR A QUE EL SERVIDOR ESTE LISTO
:wait
timeout /t 1 /nobreak >nul
netstat -aon | findstr :5000 | findstr LISTENING >nul 2>&1
if %errorlevel% neq 0 goto wait

:: ABRIR COMO APLICACION (sin barra de navegador)
start msedge --app=http://localhost:5000 --new-window
if %errorlevel% neq 0 (
    start chrome --app=http://localhost:5000 --new-window
    if %errorlevel% neq 0 (
        start "" http://localhost:5000
    )
)

:: MANTENER BAT ABIERTO HASTA QUE SE CIERRE EL SERVIDOR
:loop
timeout /t 3 /nobreak >nul
netstat -aon | findstr :5000 | findstr LISTENING >nul 2>&1
if %errorlevel% equ 0 goto loop

:: SERVIDOR DETENIDO - CERRAR
exit
