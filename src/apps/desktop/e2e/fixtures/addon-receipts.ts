import { createHash, generateKeyPairSync } from 'node:crypto'
import { readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  ADDON_CATALOG_RECEIPT_FILE,
  type AddonCatalogManifestV2,
} from '@rastrokit/sdk'

import type { AddonConfig } from '../../../sdk/src/AddonConfig'
import { signCatalogManifest } from '../../../sdk/src/cli/catalogSigning'
import { readYaml } from '../../../sdk/src/utils/yaml'
import { collectAddonPackageFiles } from '../../../sdk/src/utils/zip'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicKeyValue = publicKey.export({ format: 'jwk' }).x
if (!publicKeyValue) throw new Error('Missing fixture catalog public key')

export const addonReceiptTestEnvironment = {
  RASTRO_TEST_ADDON_CATALOG_PUBLIC_KEY: publicKeyValue,
}

export function createTestAddonReceipt(
  addonId: string,
  version: string,
  sdkVersionRange: string,
  files: readonly { path: string; contents: Buffer }[],
): string {
  const manifest: AddonCatalogManifestV2 = {
    formatVersion: 2,
    keyId: 'playwright-fixture',
    addonId,
    version,
    sdkVersionRange,
    classification: 'free',
    files: files.map((file) => ({
      path: file.path,
      sha256: createHash('sha256').update(file.contents).digest('hex'),
    })),
    publishedAt: Date.now(),
  }
  return JSON.stringify(signCatalogManifest(manifest, privateKey))
}

export function writeTestAddonReceipt(directory: string): void {
  const manifest = readYaml<AddonConfig>(join(directory, 'manifest.yaml'))
  if (!manifest.id || !manifest.version || !manifest.requiredApiVersion)
    throw new Error('Incomplete addon fixture manifest')

  const paths = readdirSync(directory)
    .filter((name) => name !== ADDON_CATALOG_RECEIPT_FILE)
    .map((name) => join(directory, name))
  const files = collectAddonPackageFiles(paths, directory)
  writeFileSync(
    join(directory, ADDON_CATALOG_RECEIPT_FILE),
    createTestAddonReceipt(
      manifest.id,
      manifest.version,
      manifest.requiredApiVersion,
      files,
    ),
  )
}
