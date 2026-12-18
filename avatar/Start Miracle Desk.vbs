Set objShell = CreateObject("WScript.Shell")
strPath = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
objShell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & strPath & "scripts\start-hidden.ps1""", 1, False