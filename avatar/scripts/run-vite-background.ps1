$ErrorActionPreference = "Stop"
$avatarRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $avatarRoot
& corepack pnpm dev