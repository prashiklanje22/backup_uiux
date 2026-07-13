@echo off
echo Starting GFP Platform...

REM Start Backend (FastAPI/uvicorn) in a new window
start "GFP Backend" cmd /k "cd /d D:\claude\gfp\backend && call venv\Scripts\activate.bat && uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload"

REM Start Frontend (Vite) in a new window
start "GFP Frontend" cmd /k "cd /d D:\claude\gfp\frontend && npm run dev -- --host 0.0.0.0 --port 5174"

echo Both servers are starting in separate windows...
echo Backend : http://localhost:8000
echo Frontend: http://localhost:5174
