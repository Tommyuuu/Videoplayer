#!/usr/bin/env node
// Removes the ELECTRON_RUN_AS_NODE environment variable (cross-env can only
// set to empty, but Electron treats empty as set) and execs the rest of argv.
// On Windows, .cmd shims require shell:true, so we pass a single quoted
// command string to avoid the Node 20+ deprecation warning that fires when
// shell:true is combined with an args array.

import { spawn } from 'node:child_process'

const [, , cmd, ...args] = process.argv
if (!cmd) {
  console.error('Usage: run-without-run-as-node.mjs <command> [args...]')
  process.exit(2)
}

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const isWindows = process.platform === 'win32'
const quote = (s) => (isWindows ? `"${String(s).replace(/"/g, '\\"')}"` : s)
const fullCommand = [cmd, ...args].map(quote).join(' ')

const child = spawn(fullCommand, { env, stdio: 'inherit', shell: true })

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 0)
})
