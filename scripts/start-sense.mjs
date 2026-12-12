import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const envFile = new URL('.env', root)
if (existsSync(envFile)) loadEnvFile(envFile)

const windows = process.platform === 'win32'
const venvPython = fileURLToPath(new URL(windows ? '.venv/Scripts/python.exe' : '.venv/bin/python', root))
const systemPython = windows ? 'python' : 'python3'
const python = process.env.SENSE_PYTHON || (existsSync(venvPython) ? venvPython : systemPython)

const sense = spawn(python, ['-m', 'uvicorn', 'sense.app:app', '--host', '127.0.0.1', '--port', '8765'], {
  cwd: root,
  stdio: 'inherit',
})
sense.on('error', (error) => {
  console.error(`Could not start Sense with ${python}: ${error.message}`)
  process.exitCode = 1
})
sense.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal === 'SIGINT' ? 130 : 1)
})
