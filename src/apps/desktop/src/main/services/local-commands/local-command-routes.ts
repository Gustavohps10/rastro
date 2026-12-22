import {
  LOCAL_COMMAND_PROGRESS_CHANNEL,
  type LocalCommandProgress,
  type LocalCommandRequest,
  type LocalCommandResult,
  type ViewModel,
} from '@rastrokit/application'
import {
  BrowserWindow,
  type IpcMainInvokeEvent,
  type WebContents,
} from 'electron'
import { z } from 'zod'

import { IpcHandler } from '@/main/adapters/IpcHandler'

import { runLocalCommand } from './run-local-command'

const argumentSchema = z
  .string()
  .max(4096)
  .refine((value) => !value.includes('\0'))
const requestSchema = z.object({
  runId: z.string().uuid(),
  executable: argumentSchema.refine((value) => value.trim().length > 0),
  args: z.array(argumentSchema).max(40),
  stdin: z.string().max(400_000),
  files: z
    .array(
      z.object({
        name: z
          .string()
          .max(100)
          .regex(/^[a-z0-9](?:[a-z0-9_.-]*[a-z0-9])?$/i),
        content: z.string().max(64_000),
      }),
    )
    .max(8)
    .optional(),
})

function isAuthorizedFrame(event: IpcMainInvokeEvent): boolean {
  if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame)
    return false
  const windowType = BrowserWindow.fromWebContents(event.sender)?.windowType
  return windowType === 'main' || windowType === 'widget'
}

export function registerLocalCommandRoutes(): void {
  const runs = new WeakMap<WebContents, Map<string, AbortController>>()

  IpcHandler.register(
    'LOCAL_COMMAND_RUN',
    async (
      event,
      input: LocalCommandRequest,
    ): Promise<ViewModel<LocalCommandResult>> => {
      if (!isAuthorizedFrame(event)) {
        return {
          isSuccess: false,
          statusCode: 403,
          error: 'Comandos locais não são permitidos nesta janela.',
        }
      }

      const request = requestSchema.safeParse(input)
      if (!request.success) {
        return {
          isSuccess: false,
          statusCode: 400,
          error: 'Comando inválido ou entrada acima do limite.',
        }
      }

      const sender = event.sender
      let running = runs.get(sender)

      if (!running) {
        running = new Map()
        runs.set(sender, running)
      }

      if (running.has(request.data.runId)) {
        return {
          isSuccess: false,
          statusCode: 409,
          error: 'Este comando já está em execução.',
        }
      }

      const controller = new AbortController()
      const stop = () => controller.abort()
      running.set(request.data.runId, controller)
      sender.once('destroyed', stop)
      try {
        return await runLocalCommand(
          request.data,
          controller.signal,
          (stage) => {
            if (sender.isDestroyed() || controller.signal.aborted) return
            const progress: LocalCommandProgress = {
              runId: request.data.runId,
              stage,
            }
            sender.send(LOCAL_COMMAND_PROGRESS_CHANNEL, progress)
          },
          (stream, lines) => {
            if (sender.isDestroyed() || controller.signal.aborted) return
            if (lines.length === 0) return

            const progress: LocalCommandProgress = {
              runId: request.data.runId,
              stage: 'log',
              stream,
              lines,
            }
            sender.send(LOCAL_COMMAND_PROGRESS_CHANNEL, progress)
          },
        )
      } finally {
        sender.removeListener('destroyed', stop)
        running.delete(request.data.runId)
      }
    },
  )

  IpcHandler.register(
    'LOCAL_COMMAND_CANCEL',
    async (event, runId: string): Promise<void> => {
      if (!isAuthorizedFrame(event)) return
      runs.get(event.sender)?.get(runId)?.abort()
    },
  )
}
