// Usage: npm run dev:debug
// `npm run dev` with the WebView2 debug port 9223 open (for playwright-cli attach), in any shell:
// the VAR=x prefix form only works in bash, not in PowerShell or cmd.
import { spawn } from 'node:child_process'

const child = spawn('npx', ['tauri', 'dev'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9223' }
})
child.on('exit', (code) => process.exit(code ?? 1))
