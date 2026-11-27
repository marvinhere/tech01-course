@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel% equ 0 (
  py -3 iniciar-curso.py
  pause
  exit /b
)
where python >nul 2>nul
if %errorlevel% equ 0 (
  python iniciar-curso.py
  pause
  exit /b
)
echo Para iniciar el curso necesitas Python 3. Tambien puedes abrir index.html y usar los enlaces a YouTube.
pause
