import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, dirname, extname, join } from 'node:path'

import type {
  LocalCommandProgress,
  LocalCommandRequest,
  LocalCommandResult,
  ViewModel,
} from '@rastrokit/application'
import { spawn } from 'cross-spawn'

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024
const MAX_CMD_WRAPPER_BYTES = 8192
const LOG_FLUSH_INTERVAL_MS = 100
const MAX_STREAM_LINE_CHARS = 16384

const WINDOWS_HIDE_SPAWN_PRELOAD = [
  "'use strict';",
  "const cp = require('node:child_process');",
  "const mod = require('node:module');",
  'function withHide(options) {',
  "  if (options && typeof options === 'object') {",
  '    if (options.windowsHide === undefined) return { ...options, windowsHide: true };',
  '    return options;',
  '  }',
  '  return { windowsHide: true };',
  '}',
  'const origSpawn = cp.spawn;',
  'cp.spawn = function(command, args, options) {',
  '  if (Array.isArray(args)) return origSpawn.call(this, command, args, withHide(options));',
  '  return origSpawn.call(this, command, withHide(args));',
  '};',
  'const origSpawnSync = cp.spawnSync;',
  'cp.spawnSync = function(command, args, options) {',
  '  if (Array.isArray(args)) return origSpawnSync.call(this, command, args, withHide(options));',
  '  return origSpawnSync.call(this, command, withHide(args));',
  '};',
  'const origExec = cp.exec;',
  'cp.exec = function(command, options, callback) {',
  "  if (typeof options === 'function') return origExec.call(this, command, withHide(undefined), options);",
  '  return origExec.call(this, command, withHide(options), callback);',
  '};',
  'const origExecSync = cp.execSync;',
  'cp.execSync = function(command, options) {',
  '  return origExecSync.call(this, command, withHide(options));',
  '};',
  'const origExecFile = cp.execFile;',
  'cp.execFile = function(file, args, options, callback) {',
  "  if (typeof args === 'function') return origExecFile.call(this, file, undefined, withHide(undefined), args);",
  '  if (Array.isArray(args)) {',
  "    if (typeof options === 'function') return origExecFile.call(this, file, args, withHide(undefined), options);",
  '    return origExecFile.call(this, file, args, withHide(options), callback);',
  '  }',
  '  return origExecFile.call(this, file, undefined, withHide(args), options);',
  '};',
  'const origExecFileSync = cp.execFileSync;',
  'cp.execFileSync = function(file, args, options) {',
  '  if (Array.isArray(args)) return origExecFileSync.call(this, file, args, withHide(options));',
  '  return origExecFileSync.call(this, file, undefined, withHide(args));',
  '};',
  'const origFork = cp.fork;',
  'cp.fork = function(modulePath, args, options) {',
  '  if (Array.isArray(args)) return origFork.call(this, modulePath, args, withHide(options));',
  '  return origFork.call(this, modulePath, withHide(args));',
  '};',
  "if (typeof mod.syncBuiltinESMExports === 'function') mod.syncBuiltinESMExports();",
].join('\n')

function readPathEnv(env: NodeJS.ProcessEnv): string {
  for (const [key, value] of Object.entries(env)) {
    if (key.toUpperCase() === 'PATH' && value) {
      return value
    }
  }

  return ''
}

function readPathExtEnv(env: NodeJS.ProcessEnv): readonly string[] {
  for (const [key, value] of Object.entries(env)) {
    if (key.toUpperCase() === 'PATHEXT' && value) {
      return value
        .split(';')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    }
  }

  return ['.COM', '.EXE', '.BAT', '.CMD']
}

function findCommandOnWindowsPath(
  executable: string,
  env: NodeJS.ProcessEnv,
): string | null {
  const hasDirSeparator = executable.includes('\\') || executable.includes('/')
  const pathExtensions = readPathExtEnv(env)
  const currentExt = extname(executable)

  if (hasDirSeparator) {
    if (currentExt && existsSync(executable)) return executable

    if (!currentExt) {
      for (const extension of pathExtensions) {
        const candidate = `${executable}${extension}`
        if (existsSync(candidate)) return candidate
      }
    }

    return null
  }

  const pathEntries = readPathEnv(env)
    .split(delimiter)
    .map((entry) => entry.trim().replace(/^"|"$/g, ''))
    .filter((entry) => entry.length > 0)

  for (const entry of pathEntries) {
    if (currentExt) {
      const exactCandidate = join(entry, executable)
      if (existsSync(exactCandidate)) return exactCandidate
      continue
    }

    for (const extension of pathExtensions) {
      const candidate = join(entry, `${executable}${extension}`)
      if (existsSync(candidate)) return candidate
    }
  }

  return null
}

function expandDp0Path(token: string, cmdDirectory: string): string {
  const trimmed = token.trim().replace(/^"|"$/g, '')
  const withoutPrefix = trimmed.replace(/^%~?dp0%\\?/i, '')
  return join(cmdDirectory, withoutPrefix)
}

async function resolveWindowsCmdTarget(
  cmdPath: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): Promise<{
  readonly executable: string
  readonly args: readonly string[]
} | null> {
  const content = await readFile(cmdPath, 'utf8').catch(() => null)

  if (content === null || content.length > MAX_CMD_WRAPPER_BYTES) {
    return null
  }

  const cmdDirectory = dirname(cmdPath)

  const directExeMatch =
    /(?:^|&\s*)"?(%~?dp0%\\[^"\r\n]+\.(?:exe|com))"?\s+%\*\s*$/im.exec(content)

  if (directExeMatch !== null) {
    const targetExe = expandDp0Path(directExeMatch[1], cmdDirectory)
    if (existsSync(targetExe)) {
      return { executable: targetExe, args }
    }
  }

  const nodeScriptMatch =
    /(?:^|&\s*)(?:"%_prog%"|"%~?dp0%\\node\.exe"|"?node(?:\.exe)?"?)\s+"?(%~?dp0%\\[^"\r\n]+\.(?:[cm]?js))"?\s+%\*\s*$/im.exec(
      content,
    )

  if (nodeScriptMatch === null) {
    return null
  }

  const scriptPath = expandDp0Path(nodeScriptMatch[1], cmdDirectory)
  if (!existsSync(scriptPath)) {
    return null
  }

  const localNodeExe = join(cmdDirectory, 'node.exe')
  let nodeExecutable = 'node'

  if (existsSync(localNodeExe)) {
    nodeExecutable = localNodeExe
  }

  if (!existsSync(localNodeExe)) {
    const pathNode = findCommandOnWindowsPath('node', env)

    if (pathNode !== null) {
      nodeExecutable = pathNode
    }
  }

  return {
    executable: nodeExecutable,
    args: [scriptPath, ...args],
  }
}

async function prepareWindowsExecution(
  request: LocalCommandRequest,
  preloadPath: string | null,
): Promise<{
  readonly executable: string
  readonly args: readonly string[]
  readonly env: NodeJS.ProcessEnv
}> {
  const env: NodeJS.ProcessEnv = { ...process.env }

  if (process.platform === 'win32' && preloadPath !== null) {
    const posixPreload = preloadPath.replace(/\\/g, '/')
    const existingNodeOptions = env.NODE_OPTIONS
    const preloadFlag = `--require "${posixPreload}"`
    env.NODE_OPTIONS = existingNodeOptions
      ? `${existingNodeOptions} ${preloadFlag}`
      : preloadFlag
  }

  if (process.platform !== 'win32') {
    return { executable: request.executable, args: request.args, env }
  }

  const resolvedPath = findCommandOnWindowsPath(request.executable, env)

  if (resolvedPath === null) {
    return { executable: request.executable, args: request.args, env }
  }

  const lowerExt = extname(resolvedPath).toLowerCase()

  if (lowerExt !== '.cmd' && lowerExt !== '.bat') {
    return { executable: resolvedPath, args: request.args, env }
  }

  const unwrapped = await resolveWindowsCmdTarget(
    resolvedPath,
    request.args,
    env,
  )

  if (unwrapped === null) {
    return { executable: request.executable, args: request.args, env }
  }

  return {
    executable: unwrapped.executable,
    args: unwrapped.args,
    env,
  }
}

function sanitizeStreamLine(rawLine: string): string {
  const cleaned = rawLine.replace(/\r$/, '')

  if (cleaned.length <= MAX_STREAM_LINE_CHARS) {
    return cleaned
  }

  return `${cleaned.slice(0, MAX_STREAM_LINE_CHARS)}…`
}

function execute(
  executable: string,
  args: readonly string[],
  displayExecutable: string,
  stdin: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  signal: AbortSignal,
  report: (stage: LocalCommandProgress['stage']) => void,
  onLogChunk?: (stream: 'stdout' | 'stderr', lines: readonly string[]) => void,
): Promise<ViewModel<LocalCommandResult>> {
  return new Promise((resolve) => {
    const child = spawn(executable, [...args], {
      cwd,
      env,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: false,
      windowsHide: true,
      signal,
    })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let outputBytes = 0
    let processError: Error | null = null
    let stdoutRemainder = ''
    let stderrRemainder = ''
    let stdoutPending: string[] = []
    let stderrPending: string[] = []
    let flushTimer: ReturnType<typeof setTimeout> | null = null

    function flushLogs() {
      if (flushTimer !== null) {
        clearTimeout(flushTimer)
        flushTimer = null
      }

      if (!onLogChunk) {
        stdoutPending = []
        stderrPending = []
        return
      }

      if (stdoutPending.length > 0) {
        const batch = stdoutPending
        stdoutPending = []
        onLogChunk('stdout', batch)
      }

      if (stderrPending.length > 0) {
        const batch = stderrPending
        stderrPending = []
        onLogChunk('stderr', batch)
      }
    }

    function enqueueLogChunk(streamName: 'stdout' | 'stderr', chunk: Buffer) {
      if (!onLogChunk || signal.aborted) return

      const text = chunk.toString('utf8')
      const combined =
        streamName === 'stdout'
          ? `${stdoutRemainder}${text}`
          : `${stderrRemainder}${text}`
      const parts = combined.split(/\r?\n/)
      const remainder = parts.pop()

      if (streamName === 'stdout') {
        stdoutRemainder = remainder === undefined ? '' : remainder
      }

      if (streamName === 'stderr') {
        stderrRemainder = remainder === undefined ? '' : remainder
      }

      const target = streamName === 'stdout' ? stdoutPending : stderrPending

      for (const rawLine of parts) {
        const sanitized = sanitizeStreamLine(rawLine)
        if (sanitized.length === 0) continue
        target.push(sanitized)
      }

      if (target.length === 0) return

      if (flushTimer === null) {
        flushTimer = setTimeout(flushLogs, LOG_FLUSH_INTERVAL_MS)
      }
    }

    function capture(
      chunk: Buffer,
      stream: Buffer[],
      streamName: 'stdout' | 'stderr',
    ) {
      if (outputBytes === 0) report('output')
      outputBytes += chunk.length

      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill()
        return
      }

      stream.push(chunk)
      enqueueLogChunk(streamName, chunk)
    }

    child.once('spawn', () => report('started'))
    child.once('error', (error) => {
      processError = error
    })

    const abortHandler = () => {
      if (process.platform === 'win32' && child.pid !== undefined) {
        const killer = spawn(
          'taskkill',
          ['/pid', String(child.pid), '/T', '/F'],
          {
            windowsHide: true,
            stdio: 'ignore',
            detached: false,
          },
        )
        killer.on('error', () => undefined)
      }

      child.kill()
    }

    signal.addEventListener('abort', abortHandler, { once: true })
    child.stdin.on('error', () => undefined)
    child.stdout.on('data', (chunk: Buffer) => capture(chunk, stdout, 'stdout'))
    child.stderr.on('data', (chunk: Buffer) => capture(chunk, stderr, 'stderr'))

    child.once('close', (exitCode) => {
      signal.removeEventListener('abort', abortHandler)
      const trailingStdout = sanitizeStreamLine(stdoutRemainder)
      const trailingStderr = sanitizeStreamLine(stderrRemainder)
      stdoutRemainder = ''
      stderrRemainder = ''

      if (trailingStdout.length > 0) stdoutPending.push(trailingStdout)
      if (trailingStderr.length > 0) stderrPending.push(trailingStderr)
      flushLogs()

      if (signal.aborted) {
        resolve({
          isSuccess: false,
          statusCode: 499,
          error: 'Execução cancelada.',
        })
        return
      }

      if (outputBytes > MAX_OUTPUT_BYTES) {
        resolve({
          isSuccess: false,
          statusCode: 413,
          error: 'A saída do comando excedeu o limite de 2 MB.',
        })
        return
      }

      if (processError) {
        if ('code' in processError && processError.code === 'ENOENT') {
          resolve({
            isSuccess: false,
            statusCode: 404,
            error: `Comando não encontrado no PATH: ${displayExecutable}.`,
          })
          return
        }

        resolve({
          isSuccess: false,
          statusCode: 502,
          error: processError.message,
        })
        return
      }

      resolve({
        isSuccess: true,
        statusCode: 200,
        data: {
          exitCode,
          stdout: Buffer.concat(stdout).toString('utf8'),
          stderr: Buffer.concat(stderr).toString('utf8'),
        },
      })
    })
    child.stdin.end(stdin)
  })
}

export async function runLocalCommand(
  request: LocalCommandRequest,
  signal: AbortSignal,
  report: (stage: LocalCommandProgress['stage']) => void,
  onLogChunk?: (stream: 'stdout' | 'stderr', lines: readonly string[]) => void,
): Promise<ViewModel<LocalCommandResult>> {
  const cwd = await mkdtemp(join(tmpdir(), 'rastro-command-')).catch(() => null)

  if (cwd === null) {
    return {
      isSuccess: false,
      statusCode: 500,
      error: 'Não foi possível preparar a pasta do comando.',
    }
  }

  const temporaryPaths: string[] = []
  let preloadDir: string | null = null
  let preloadPath: string | null = null

  try {
    if (process.platform === 'win32') {
      preloadDir = await mkdtemp(join(tmpdir(), 'rastro-hide-')).catch(
        () => null,
      )

      if (preloadDir !== null) {
        const candidatePath = join(preloadDir, 'win-hide.cjs')
        const preloadWritten = await writeFile(
          candidatePath,
          WINDOWS_HIDE_SPAWN_PRELOAD,
          'utf8',
        ).then(
          () => true,
          () => false,
        )

        if (preloadWritten) {
          preloadPath = candidatePath
        }
      }
    }

    if (request.files) {
      for (const file of request.files) {
        const path = join(cwd, file.name)
        temporaryPaths.push(path)
        const written = await writeFile(path, file.content, {
          flag: 'wx',
        }).then(
          () => true,
          () => false,
        )

        if (!written) {
          return {
            isSuccess: false,
            statusCode: 500,
            error: 'Não foi possível preparar um arquivo de entrada.',
          }
        }
      }
    }

    if (signal.aborted) {
      return { isSuccess: false, statusCode: 499, error: 'Execução cancelada.' }
    }

    const prepared = await prepareWindowsExecution(request, preloadPath)
    return await execute(
      prepared.executable,
      prepared.args,
      request.executable,
      request.stdin,
      cwd,
      prepared.env,
      signal,
      report,
      onLogChunk,
    )
  } finally {
    await Promise.all(
      temporaryPaths.map((path) => unlink(path).catch(() => undefined)),
    )
    await rmdir(cwd).catch(() => undefined)

    if (preloadPath !== null) {
      await unlink(preloadPath).catch(() => undefined)
    }

    if (preloadDir !== null) {
      await rmdir(preloadDir).catch(() => undefined)
    }
  }
}
