@echo off
rem Build KXDecrypt.exe and assemble the portable dist folder.
rem Dev machine only: needs Windows csc.exe (.NET Framework) and Node.
setlocal
cd /d "%~dp0"
set CSC=%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe
set DIST=..\dist

taskkill /F /IM KXReader.exe >nul 2>&1

"%CSC%" /nologo /win32icon:"%~dp0src\app.ico" /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll /optimize+ /target:winexe /out:"%~dp0src\KXDecrypt.exe" "%~dp0src\Launcher.cs" "%~dp0src\Ui.cs" "%~dp0src\AssemblyInfo.cs"
if errorlevel 1 goto :fail

if not exist "%DIST%" mkdir "%DIST%"
if exist "%DIST%\KXReader" rd /s /q "%DIST%\KXReader"
if exist "%DIST%\bin" rd /s /q "%DIST%\bin"
xcopy /E /I /Q /Y "%~dp0KXReader" "%DIST%\KXReader" >nul
xcopy /E /I /Q /Y "%~dp0bin" "%DIST%\bin" >nul
copy /Y "%~dp0src\KXDecrypt.exe" "%DIST%\KXDecrypt.exe" >nul
copy /Y "%~dp0README.dist.txt" "%DIST%\README.txt" >nul

rem Trim: everyone but zh-CN / en-US, swiftshader (we run with --disable-gpu), junk tools
del /Q "%DIST%\KXReader\LICENSES.chromium.html" "%DIST%\KXReader\LICENSE.electron.txt" 2>nul
del /Q "%DIST%\KXReader\d3dcompiler_47.dll" "%DIST%\KXReader\vulkan-1.dll" "%DIST%\KXReader\vk_swiftshader.dll" "%DIST%\KXReader\vk_swiftshader_icd.json" "%DIST%\KXReader\libEGL.dll" "%DIST%\KXReader\libGLESv2.dll" 2>nul
for %%f in ("%DIST%\KXReader\locales\*.pak") do if /I not "%%~nxf"=="zh-CN.pak" if /I not "%%~nxf"=="en-US.pak" del /Q "%%f"
del /Q "%DIST%\bin\qpdf\zlib-flate.exe" "%DIST%\bin\qpdf\fix-qdf.exe" 2>nul
for %%f in ("%DIST%\bin\poppler\*.exe") do if /I not "%%~nxf"=="pdftotext.exe" del /Q "%%f"
del /Q "%DIST%\bin\poppler\cairo.dll" "%DIST%\bin\poppler\pixman-1-0.dll" "%DIST%\bin\poppler\charset.dll" "%DIST%\bin\poppler\expat.dll" "%DIST%\bin\poppler\fontconfig-1.dll" "%DIST%\bin\poppler\iconv.dll" "%DIST%\bin\poppler\libexpat.dll" "%DIST%\bin\poppler\poppler-cpp.dll" "%DIST%\bin\poppler\poppler-glib.dll" "%DIST%\bin\poppler\libssl3.dll" 2>nul
rd /S /Q "%DIST%\bin\poppler\share" 2>nul

rem Patch diff is carried in KXReader\resources\app.asar; repack it from edit\
set ASAR=0
:pack
del /Q "%DIST%\KXReader\resources\app.asar" 2>nul
node "%~dp0node_modules\asar\bin\asar.js" pack "%~dp0edit" "%DIST%\KXReader\resources\app.asar"
if not errorlevel 1 goto :packed
set /a ASAR+=1
if %ASAR% GEQ 8 goto :fail
echo app.asar locked, retry %ASAR%
timeout /t 2 >nul
goto :pack
:packed

echo Built "%DIST%".
goto :eof

:fail
echo BUILD FAILED (if app.asar is locked, close the program holding it, e.g. VS Code)
exit /b 1
