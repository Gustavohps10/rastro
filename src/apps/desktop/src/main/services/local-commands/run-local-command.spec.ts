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
})
