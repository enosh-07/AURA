@echo off
title AURA Mobile - Live USB Phone Deployment
echo ========================================================
echo    AURA Mobile - Live USB Phone Deployment
echo ========================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0android\RUN-ON-PHONE.ps1"
pause
