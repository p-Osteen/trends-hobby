@echo off
rem Opens the Trends Hobby Wiki at http://localhost:8000
rem (browsers block reading data/releases.json when index.html is opened straight from disk)
cd /d "%~dp0"
start "" http://localhost:8000
where python >nul 2>nul && (python -m http.server 8000 & goto :eof)
where py >nul 2>nul && (py -m http.server 8000 & goto :eof)
echo Python was not found. Install it from https://www.python.org/downloads/ and run this again.
pause
