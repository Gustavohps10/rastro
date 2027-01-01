import {
  IAddonPackageVerificationConfiguration,
  OfflineAuthorizationVerificationConfiguration,
} from '@rastrokit/adapters/auth'
import { LicensingApiConfiguration } from '@rastrokit/adapters/http'
import { app } from 'electron'

// Trust anchors are distributed with the host, never supplied by an addon.
export const offlineAuthorizationVerificationConfiguration: OfflineAuthorizationVerificationConfiguration =
  {
    publicKeys: [
      {
        keyId: 'lic-2026-01',
        publicKeyJwk: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: 'aUIFpXKS5jDp5fHYIRy7TYOO07sK9ZB-i8eGmjcsAHQ',
        },
      },
    ],
  }
export const addonPackageVerificationConfiguration: IAddonPackageVerificationConfiguration =
  {
    publicKeys: [
      {
        keyId: 'cat-2026-01',
        publicKeyJwk: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: 'FQu7vY7EJtrZarydSZRX-UMOsMszVptn5G_e2QzSCgo',
        },
      },
      {
        keyId: 'cat-2026-02',
        publicKeyJwk: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: 'N1vmdGhNQGFV0X1qV8lBNhxnDN977C_dO15ERfTUfN8',
        },
      },
      {
        keyId: 'cat-2027-01',
        publicKeyJwk: {
          kty: 'OKP',
          crv: 'Ed25519',
          x: 'HdrhHCc3wSQV9wwdYttfoIMtT5h_qP2tlSW2USKoGho',
        },
      },
    ],
  }

export function getAddonPackageVerificationConfiguration(): IAddonPackageVerificationConfiguration {
  const testPublicKey = process.env.RASTRO_TEST_ADDON_CATALOG_PUBLIC_KEY
  if (
    app.isPackaged ||
    process.env.NODE_ENV !== 'test' ||
    process.env.PLAYWRIGHT_TEST !== '1' ||
    app.getPath('userData') !== process.env.RASTRO_TEST_USER_DATA_DIR ||
    !testPublicKey ||
    !/^[A-Za-z0-9_-]{43}$/.test(testPublicKey)
  )
    return addonPackageVerificationConfiguration

  return {
    publicKeys: [
      ...addonPackageVerificationConfiguration.publicKeys,
      {
        keyId: 'playwright-fixture',
        publicKeyJwk: { kty: 'OKP', crv: 'Ed25519', x: testPublicKey },
      },
    ],
  }
}

export const licensingApiConfiguration: LicensingApiConfiguration = {
  baseUrl: 'https://rastro-api.rastrokit.workers.dev',
}
