@echo off
SETLOCAL
echo [1/4] Cleaning up...
IF EXIST node_modules (
    echo Deleting node_modules (this may take time)...
    rmdir /s /q node_modules
)
IF EXIST package-lock.json del /f /q package-lock.json

echo [2/4] Clearing npm cache...
call npm cache clean --force

echo [3/4] Installing dependencies (Asynchronous SQLite mode)...
:: We are now using sqlite3 instead of better-sqlite3 for better compatibility
call npm install

echo [4/4] Finalizing...
if not exist node_modules\express (
    echo.
    echo ERROR: Installation failed. This is likely a OneDrive permission issue.
    echo PLEASE MOVE THE FOLDER TO C:\Projects\nexus-social AND TRY AGAIN.
) else (
    echo.
    echo SUCCESS: All modules installed.
    echo You can now run the project using: npm start
)

pause
ENDLOCAL