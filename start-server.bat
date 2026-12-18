@echo off
cd /d "%~dp0"
echo Starting Silenced Voices Stage Projection Server on http://localhost:3030 ...
start "" http://localhost:3030/operator.html
python -m http.server 3030 --directory "%~dp0"
pause
