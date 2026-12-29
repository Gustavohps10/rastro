import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

import type {
  CredentialReference,
  CredentialVaultMutationResult,
  CredentialVaultPresenceResult,
  CredentialVaultReadResult,
  IConnectionCredentialsVault,
  ICredentialsVault,
} from '@rastrokit/application'

export const PLAYWRIGHT_CREDENTIALS_VAULT_FILE =
  'playwright-credentials-vault.json'

function buildVaultKey(service: string, account: string): string {
  return `${service}\0${account}`
}

function parseStoredEntries(raw: string): Map<string, string> {
  const entries = new Map<string, string>()
  const parsed: object | string | number | boolean | null = JSON.parse(raw)

  if (!Array.isArray(parsed)) {
    return entries
  }

  for (const row of parsed) {
    if (!Array.isArray(row) || row.length !== 2) continue

    const key = row[0]
    const value = row[1]

    if (typeof key !== 'string' || typeof value !== 'string') continue

    entries.set(key, value)
  }

  return entries
}

export function cleanPlaywrightCredentialsVault(userDataPath: string): void {
  const filePath = join(userDataPath, PLAYWRIGHT_CREDENTIALS_VAULT_FILE)

  if (!existsSync(filePath)) return

  try {
    rmSync(filePath, { force: true })
  } catch {
    // Ignore when already removed or locked during teardown.
  }
}

export class PlaywrightFileCredentialsVault
  implements ICredentialsVault, IConnectionCredentialsVault
{
  private readonly filePath: string

  constructor(private readonly userDataPath: string) {
    this.filePath = join(userDataPath, PLAYWRIGHT_CREDENTIALS_VAULT_FILE)
  }

  private readEntries(): Map<string, string> {
    if (!existsSync(this.filePath)) {
      return new Map<string, string>()
    }

    try {
      const raw = readFileSync(this.filePath, 'utf8')
      return parseStoredEntries(raw)
    } catch {
      return new Map<string, string>()
    }
  }

  private writeEntries(entries: Map<string, string>): void {
    mkdirSync(this.userDataPath, { recursive: true })
    writeFileSync(
      this.filePath,
      JSON.stringify(Array.from(entries.entries())),
      'utf8',
    )
  }

  async readCredential(
    reference: CredentialReference,
  ): Promise<CredentialVaultReadResult> {
    return this.getToken(reference.service, reference.account)
  }

  async writeCredential(
    reference: CredentialReference,
    token: string,
  ): Promise<CredentialVaultMutationResult> {
    try {
      await this.saveToken(reference.service, reference.account, token)
      return { kind: 'completed' }
    } catch {
      return { kind: 'unavailable' }
    }
  }

  async removeCredential(
    reference: CredentialReference,
  ): Promise<CredentialVaultMutationResult> {
    try {
      await this.deleteToken(reference.service, reference.account)
      return { kind: 'completed' }
    } catch {
      return { kind: 'unavailable' }
    }
  }

  async saveToken(
    service: string,
    account: string,
    token: string,
  ): Promise<void> {
    const entries = this.readEntries()
    entries.set(buildVaultKey(service, account), token)
    this.writeEntries(entries)
  }

  async getToken(
    service: string,
    account: string,
  ): Promise<CredentialVaultReadResult> {
    try {
      const entries = this.readEntries()
      const token = entries.get(buildVaultKey(service, account))

      if (token === undefined) {
        return { kind: 'absent' }
      }

      return { kind: 'present', token }
    } catch {
      return { kind: 'unavailable' }
    }
  }

  async deleteToken(service: string, account: string): Promise<void> {
    const entries = this.readEntries()
    entries.delete(buildVaultKey(service, account))
    this.writeEntries(entries)
  }

  async hasToken(
    service: string,
    account: string,
  ): Promise<CredentialVaultPresenceResult> {
    const result = await this.getToken(service, account)

    if (result.kind === 'present') return { kind: 'present' }
    if (result.kind === 'unavailable') return { kind: 'unavailable' }
    return { kind: 'absent' }
  }

  async replaceToken(
    service: string,
    account: string,
    newToken: string,
  ): Promise<void> {
    await this.saveToken(service, account, newToken)
  }
}
