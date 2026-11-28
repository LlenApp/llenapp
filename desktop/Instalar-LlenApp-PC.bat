@echo off
chcp 65001 >nul
echo Instalando LlenApp en tu Escritorio y Menu Inicio...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Instalar-LlenApp-PC.ps1"
