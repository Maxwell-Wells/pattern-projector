@echo off
rem One-time setup for Pattern Projector on Windows: installs, builds and
rem puts a "Pattern Projector" shortcut on the desktop and in the Start menu.
rem Double-click this file. No administrator rights are needed.
setlocal
title Pattern Projector setup
cd /d "%~dp0.."

set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE goto nonode

"%NODE%" "%~dp0setup.js" %*
if errorlevel 1 goto failed
echo.
pause
exit /b 0

:nonode
echo.
echo Node.js is not installed.
echo.
echo Opening https://nodejs.org/en/download in your browser.
echo Download the Windows Installer .msi for Node.js 22 LTS, install it with
echo the default options, then double-click this setup file again.
echo.
start "" "https://nodejs.org/en/download"
pause
exit /b 1

:failed
echo.
echo Setup did not finish. The messages above say why.
pause
exit /b 1
