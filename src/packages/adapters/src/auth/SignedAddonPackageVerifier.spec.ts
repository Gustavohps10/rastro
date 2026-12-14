import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { AddonAccessService, ILicensingFacade } from '@rastrokit/application'
import {
  ADDON_CATALOG_RECEIPT_FILE,
  AddonCatalogManifestV2,
} from '@rastrokit/sdk'
import { Either } from '@rastrokit/shared/helpers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AddonsFacade } from '../facades/AddonsFacade'
import { HardDiskStorage } from '../tools/HardDiskStorage'
import {
  IAddonPackageVerificationConfiguration,
  SignedAddonPackageVerifier,
} from './SignedAddonPackageVerifier'

const addonId = 'rastrokit-meet'
const version = '0.1.1'
const requiredApiVersion = '>=0.20.0'
const entry = { path: 'dist/index.js', content: 'export default {}' }
const keyId = 'test-catalog'
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicKeyJwk = publicKey.export({ format: 'jwk' })

if (!publicKeyJwk.x) throw new Error('Missing test public key')

const publicKeys: IAddonPackageVerificationConfiguration['publicKeys'] = [
  { keyId, publicKeyJwk: { kty: 'OKP', crv: 'Ed25519', x: publicKeyJwk.x } },
]

async function writeAddon(
  directory: string,
  tier: 'free' | 'plus',
  signed: boolean,
) {
  const manifest = {
    path: 'manifest.yaml',
    content: [
      `id: ${addonId}`,
      'name: Google Meet',
      `version: ${version}`,
      'capabilities: [auth, observer]',
      `requiredApiVersion: '${requiredApiVersion}'`,
      `main: ${entry.path}`,
      `tier: ${tier}`,
    ].join('\n'),
  }
  const files = [manifest, entry]
  await mkdir(path.join(directory, 'dist'), { recursive: true })
  await Promise.all(
    files.map((file) =>
      writeFile(path.join(directory, file.path), file.content),
    ),
  )
  if (!signed) return

  const publication: AddonCatalogManifestV2 = {
    formatVersion: 2,
    keyId,
    addonId,
    version,
    classification: tier,
    sdkVersionRange: requiredApiVersion,
    publishedAt: Date.now(),
    files: files.map((file) => ({
      path: file.path,
      sha256: createHash('sha256').update(file.content).digest('hex'),
    })),
  }
  const payload = Buffer.from(JSON.stringify(publication)).toString('base64url')
  const signature = sign(null, Buffer.from(payload), privateKey).toString(
    'base64url',
  )
  await writeFile(
    path.join(directory, ADDON_CATALOG_RECEIPT_FILE),
    JSON.stringify({
      manifestBase64Url: payload,
      signatureBase64Url: signature,
      signedToken: `${payload}.${signature}`,
    }),
  )
}

describe('addon access from an extracted directory', () => {
  let directory: string
  const isApproved = vi.fn()
  const licensing: ILicensingFacade = {
    getStatus: vi.fn(),
    activateLicense: vi.fn(),
    refreshLicense: vi.fn(),
    deactivateLicense: vi.fn(),
    downloadPlusPackage: vi.fn(),
  }

  function access(allowUnsignedDevelopmentAddons = false) {
    const facade = new AddonsFacade(new HardDiskStorage(directory), licensing)
    const verifier = new SignedAddonPackageVerifier(
      { publicKeys, allowUnsignedDevelopmentAddons },
      facade,
    )
    return new AddonAccessService(verifier, licensing, {
      isApproved,
      approve: vi.fn(),
    })
  }

  beforeEach(async () => {
    const tempRoot = path.resolve('.temps')
    await mkdir(tempRoot, { recursive: true })
    directory = await mkdtemp(path.join(tempRoot, 'addon-access-'))
    vi.mocked(licensing.getStatus).mockResolvedValue(
      Either.success({
        state: 'inactive',
        tier: 'free',
        isPlusActive: false,
        entitlements: [],
      }),
    )
    isApproved.mockResolvedValue(Either.success(false))
  })

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('requires Plus for a copied Meet directory with an unsigned Free manifest', async () => {
    await writeAddon(directory, 'free', false)

    const result = await access().authorizeDirectory(addonId, directory, 'load')

    expect(result.unwrap()).toMatchObject({
      messageKey: 'LICENCA_PLUS_NECESSARIA_PARA_ADDON',
    })
  })

  it('authorizes a Free package with a valid receipt and requires Plus if the receipt is missing', async () => {
    await writeAddon(directory, 'free', true)
    const service = access()

    const signed = await service.authorizeDirectory(addonId, directory, 'load')
    expect(signed.unwrap()).toMatchObject({ classification: 'free' })

    await unlink(path.join(directory, ADDON_CATALOG_RECEIPT_FILE))
    const unsigned = await service.authorizeDirectory(
      addonId,
      directory,
      'load',
    )
    expect(unsigned.unwrap()).toMatchObject({
      messageKey: 'LICENCA_PLUS_NECESSARIA_PARA_ADDON',
    })
  })

  it('requires a Plus license for an intact extracted Plus package', async () => {
    await writeAddon(directory, 'plus', true)
    const service = access()

    const denied = await service.authorizeDirectory(addonId, directory, 'load')
    expect(denied.unwrap()).toMatchObject({
      messageKey: 'LICENCA_PLUS_NECESSARIA_PARA_ADDON',
    })

    vi.mocked(licensing.getStatus).mockResolvedValue(
      Either.success({
        state: 'active',
        tier: 'plus',
        isPlusActive: true,
        entitlements: ['plus_addons'],
      }),
    )
    const authorized = await service.authorizeDirectory(
      addonId,
      directory,
      'load',
    )
    expect(authorized.unwrap()).toMatchObject({ classification: 'plus' })

    await unlink(path.join(directory, ADDON_CATALOG_RECEIPT_FILE))
    const unsigned = await service.authorizeDirectory(
      addonId,
      directory,
      'load',
    )
    expect(unsigned.unwrap()).toMatchObject({
      messageKey: 'ADDON_DESCONHECIDO_REQUER_CONFIRMACAO',
    })
  })

  it('keeps unsigned Free addons usable in desktop development', async () => {
    await writeAddon(directory, 'free', false)

    const result = await access(true).authorizeDirectory(
      addonId,
      directory,
      'load',
    )

    expect(result.unwrap()).toMatchObject({ classification: 'free' })
  })
})
