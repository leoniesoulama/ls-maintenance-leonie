@echo off
rem Met en ligne la correction des courses de l Abidjanaise (Koffi) dans l appli LS
cd /d "%~dp0"
git add -A
git commit -m "Coursiers : courses de l Abidjanaise visibles malgre le quota"
call deploie.cmd /auto
echo.
echo ===== Termine : vous pouvez fermer cette fenetre =====
pause
