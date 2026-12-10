import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import type {
  LocalCommandProgress,
  LocalCommandRequest,
  LocalCommandResult,
  ViewModel,
} from '@rastrokit/application'
import { spawn } from 'cross-spawn'

const MAX_OUTPUT_BYTES = 2 * 1024 * 1024

function execute(
  request: LocalCommandRequest,
  cwd: string,
  signal: AbortSignal,
  report: (stage: LocalCommandProgress['stage']) => void,
): Promise<ViewModel<LocalCommandResult>> {
  return new Promise((resolve) => {
    const child = spawn(request.executable, request.args, {
      cwd,
      shell: false,
      windowsHide: true,
      signal,
    })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let outputBytes = 0
    let processError: Error | null = null

    function capture(chunk: Buffer, stream: Buffer[]) {
      if (outputBytes === 0) report('output')
      outputBytes += chunk.length
      if (outputBytes > MAX_OUTPUT_BYTES) {
        child.kill()
        return
      }

      stream.push(chunk)
    }

    child.once('spawn', () => report('started'))
    child.once('error', (error) => {
      processError = error
    })
    child.stdin.on('error', () => undefined)
    child.stdout.on('data', (chunk: Buffer) => capture(chunk, stdout))
    child.stderr.on('data', (chunk: Buffer) => capture(chunk, stderr))
    child.once('close', (exitCode) => {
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
            error: `Comando não encontrado no PATH: ${request.executable}.`,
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
    child.stdin.end(request.stdin)
  })
}

export async function runLocalCommand(
  request: LocalCommandRequest,
  signal: AbortSignal,
  report: (stage: LocalCommandProgress['stage']) => void,
): Promise<ViewModel<LocalCommandResult>> {
  const cwd = await mkdtemp(join(tmpdir(), 'rastro-command-')).catch(() => null)
  if (cwd === null)
    return {
      isSuccess: false,
      statusCode: 500,
      error: 'Não foi possível preparar a pasta do comando.',
    }
  const temporaryPaths: string[] = []

  try {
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
        if (!written)
          return {
            isSuccess: false,
            statusCode: 500,
            error: 'Não foi possível preparar um arquivo de entrada.',
          }
      }
    }

    if (signal.aborted)
      return { isSuccess: false, statusCode: 499, error: 'Execução cancelada.' }
    return await execute(request, cwd, signal, report)
  } finally {
    await Promise.all(
      temporaryPaths.map((path) => unlink(path).catch(() => undefined)),
    )
    await rmdir(cwd).catch(() => undefined)
  }
}
