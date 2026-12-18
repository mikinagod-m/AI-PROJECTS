@echo off
setlocal
set "REAL=%LOCALAPPDATA%\cursor-agent\agent.cmd"
if not exist "%REAL%" (
  echo Cursor Agent CLI is not installed.
  echo Install: irm 'https://cursor.com/install?win32=true' ^| iex
  exit /b 1
)
call "%REAL%" %*