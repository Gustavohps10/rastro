import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { runLocalCommand } from './run-local-command'

describe('runLocalCommand', () => {
  it('pipes stdin and returns stdout, stderr and the exit status without interpreting the output', async () => {
    const progress: string[] = []
    const script =
      "process.stdin.pipe(process.stdout); process.stderr.write('diagnóstico'); process.exitCode = 3"
    const result = await runLocalCommand(
      {
        runId: 'test',
        executable: process.execPath,
        args: ['-e', script],
        stdin: 'Entrada com acentuação',
      },
      new AbortController().signal,
      (stage) => progress.push(stage),
    )

    expect(result.data).toEqual({
      stdout: 'Entrada com acentuação',
      stderr: 'diagnóstico',
      exitCode: 3,
    })
    expect(progress).toEqual(['started', 'output'])
  })

  it('gives the command access to files staged in its temporary working directory', async () => {
    const result = await runLocalCommand(
      {
        runId: 'test',
        executable: process.execPath,
        args: [
          '-e',
          "process.stdout.write(require('fs').readFileSync('example.json'))",
        ],
        stdin: '',
        files: [{ name: 'example.json', content: '{"hello":"world"}' }],
      },
      new AbortController().signal,
      () => undefined,
    )
    expect(result.data?.stdout).toBe('{"hello":"world"}')
  })

  it.skipIf(process.platform !== 'win32')(
    'resolves a Windows command shim from PATH',
    async () => {
      const directory = await mkdtemp(join(tmpdir(), 'rastro-path-test-'))
      const wrapper = join(directory, 'rastro-test-command.cmd')

      try {
        await writeFile(
          wrapper,
          `@echo off\r\n"${process.execPath}" -e "process.stdin.pipe(process.stdout)"\r\n`,
        )
        vi.stubEnv('PATH', [directory, process.env.PATH].join(delimiter))
        const result = await runLocalCommand(
          {
            runId: 'test',
            executable: 'rastro-test-command',
            args: [],
            stdin: 'via PATH',
          },
          new AbortController().signal,
          () => undefined,
        )
        expect(result.data?.stdout).toBe('via PATH')
      } finally {
        vi.unstubAllEnvs()
        await unlink(wrapper)
        await rmdir(directory)
      }
    },
  )

  it.skipIf(process.platform !== 'win32')(
    'unwraps npm-style node .cmd shims and hides descendant child_process spawns',
    async () => {
      const directory = await mkdtemp(join(tmpdir(), 'rastro-npm-shim-test-'))
      const shim = join(directory, 'rastro-npm-shim.cmd')
      const entry = join(directory, 'cli.mjs')

      try {
        await writeFile(
          entry,
          [
            "import { spawn } from 'node:child_process'",
            'const child = spawn(process.execPath, ["-e", "process.stdout.write(\\"hidden-child\\")"])',
            'child.stdout.pipe(process.stdout)',
          ].join('\n'),
        )
        await writeFile(
          shim,
          `@ECHO off\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "node" "%dp0%\\cli.mjs" %*\r\n`,
        )
        vi.stubEnv('PATH', [directory, process.env.PATH].join(delimiter))
        const result = await runLocalCommand(
          {
            runId: 'test-npm-shim',
            executable: 'rastro-npm-shim',
            args: [],
            stdin: '',
          },
          new AbortController().signal,
          () => undefined,
        )
        expect(result.isSuccess).toBe(true)
        expect(result.data?.stdout).toBe('hidden-child')
      } finally {
        vi.unstubAllEnvs()
        await unlink(shim).catch(() => undefined)
        await unlink(entry).catch(() => undefined)
        await rmdir(directory).catch(() => undefined)
      }
    },
  )

  it('reports a missing executable and can cancel a running command', async () => {
    const missing = await runLocalCommand(
      {
        runId: 'test',
        executable: 'rastro-test-command-not-installed',
        args: [],
        stdin: '',
      },
      new AbortController().signal,
      () => undefined,
    )
    expect(missing).toMatchObject({ isSuccess: false, statusCode: 404 })

    const controller = new AbortController()
    const cancelled = await runLocalCommand(
      {
        runId: 'test',
        executable: process.execPath,
        args: ['-e', 'process.stdin.resume()'],
        stdin: '',
      },
      controller.signal,
      (stage) => {
        if (stage === 'started') controller.abort()
      },
    )
    expect(cancelled).toMatchObject({ isSuccess: false, statusCode: 499 })
  })

  it('streams batched stdout and stderr log lines incrementally via onLogChunk', async () => {
    const streamed: Array<{
      readonly stream: 'stdout' | 'stderr'
      readonly lines: readonly string[]
    }> = []
    const script = [
      "process.stdout.write('linha-1\\nlinha-2\\n')",
      "process.stderr.write('aviso-stderr\\n')",
      "process.stdout.write('linha-final')",
    ].join('; ')

    const result = await runLocalCommand(
      {
        runId: 'stream-test',
        executable: process.execPath,
        args: ['-e', script],
        stdin: '',
      },
      new AbortController().signal,
      () => undefined,
      (stream, lines) => streamed.push({ stream, lines }),
    )

    expect(result.isSuccess).toBe(true)
    const stdoutLines = streamed
      .filter((entry) => entry.stream === 'stdout')
      .flatMap((entry) => entry.lines)
    const stderrLines = streamed
      .filter((entry) => entry.stream === 'stderr')
      .flatMap((entry) => entry.lines)

    expect(stdoutLines).toEqual(['linha-1', 'linha-2', 'linha-final'])
    expect(stderrLines).toEqual(['aviso-stderr'])
  })

  it.skipIf(process.platform !== 'win32')(
    'also forces windowsHide on descendant exec/execSync calls via preload',
    async () => {
      const directory = await mkdtemp(join(tmpdir(), 'rastro-exec-hide-test-'))
      const shim = join(directory, 'rastro-exec-shim.cmd')
      const entry = join(directory, 'cli.mjs')

      try {
        await writeFile(
          entry,
          [
            "import { execSync } from 'node:child_process'",
            "const out = execSync('\"' + process.execPath + '\" -e \"process.stdout.write(String.fromCharCode(111,107))\"', { encoding: 'utf8' })",
            'process.stdout.write(out)',
          ].join('\n'),
        )
        await writeFile(
          shim,
          `@ECHO off\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "node" "%dp0%\\cli.mjs" %*\r\n`,
        )
        vi.stubEnv('PATH', [directory, process.env.PATH].join(delimiter))
        const result = await runLocalCommand(
          {
            runId: 'test-exec-hide',
            executable: 'rastro-exec-shim',
            args: [],
            stdin: '',
          },
          new AbortController().signal,
          () => undefined,
        )
        expect(result.isSuccess).toBe(true)
        expect(result.data?.stdout).toBe('ok')
      } finally {
        vi.unstubAllEnvs()
        await unlink(shim).catch(() => undefined)
        await unlink(entry).catch(() => undefined)
        await rmdir(directory).catch(() => undefined)
      }
    },
  )
})
