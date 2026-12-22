import type { ViewModel } from '@rastrokit/shared/view-models'

export interface LocalCommandInputFile {
  name: string
  content: string
}

export interface LocalCommandRequest {
  runId: string
  executable: string
  args: string[]
  stdin: string
  files?: LocalCommandInputFile[]
}

export interface LocalCommandResult {
  stdout: string
  stderr: string
  exitCode: number | null
}

export interface LocalCommandProgress {
  runId: string
  stage: 'started' | 'output' | 'log'
  stream?: 'stdout' | 'stderr'
  lines?: readonly string[]
}

export const LOCAL_COMMAND_PROGRESS_CHANNEL = 'local-commands:progress'

export interface ILocalCommandAPI {
  available: boolean
  run(input: LocalCommandRequest): Promise<ViewModel<LocalCommandResult>>
  cancel(runId: string): Promise<void>
}
