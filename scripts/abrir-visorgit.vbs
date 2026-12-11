Option Explicit

Dim shell, files, project, wsl
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
project = files.GetParentFolderName(files.GetParentFolderName(WScript.ScriptFullName))
wsl = shell.ExpandEnvironmentStrings("%SystemRoot%\System32\wsl.exe")

shell.Run """" & wsl & """ --cd """ & project & """ --exec bash -ic ""npm start""", 0, False
