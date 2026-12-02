$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.Encoding]::UTF8
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics,ContentType=WindowsRuntime]
$asTask=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'})[0]
function Await($op,$t){$task=$asTask.MakeGenericMethod($t).Invoke($null,@($op));$task.Wait();$task.Result}
$null=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]
$e=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if(-not $e){$e=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new('en-US'))}
Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int p); [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p); public struct RECT { public int L, T, R, B; } public struct POINT { public int X, Y; }'
[Console]::Out.WriteLine('{"ready":true}');[Console]::Out.Flush()
while(($path=[Console]::In.ReadLine()) -ne $null){
  if($path -eq '::rect'){
    $h=[W.U]::GetForegroundWindow();$r=New-Object W.U+RECT;$pt=New-Object W.U+POINT
    [void][W.U]::GetClientRect($h,[ref]$r);[void][W.U]::ClientToScreen($h,[ref]$pt)
    $o=@{lines=@("$($pt.X),$($pt.Y),$($r.R),$($r.B)")}
    [Console]::Out.WriteLine((ConvertTo-Json $o -Compress));[Console]::Out.Flush();continue
  }
  if($path -eq '::fg'){
    $p=0;[void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(),[ref]$p)
    $o=@{lines=@((Get-Process -Id $p -ErrorAction SilentlyContinue).ProcessName)}
    [Console]::Out.WriteLine((ConvertTo-Json $o -Compress));[Console]::Out.Flush();continue
  }
  try{
    if(-not $e){throw 'No Windows OCR language available: install the English (en-US) language pack in Windows settings'}
    $f=Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($path)) ([Windows.Storage.StorageFile])
    $s=Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $d=Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $b=Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $r=Await ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
    $o=@{lines=@($r.Lines|%{$_.Text})}
  }catch{ $o=@{error=$_.Exception.Message;lines=@()} }
  [Console]::Out.WriteLine((ConvertTo-Json $o -Compress));[Console]::Out.Flush()
}
