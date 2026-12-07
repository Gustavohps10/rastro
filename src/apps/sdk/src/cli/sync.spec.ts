import fs from 'fs'
import os from 'os'
import path from 'path'
import { describe, expect, it } from 'vitest'

import { readYaml } from '../utils/yaml'
import { syncManifest } from './sync'

describe('syncManifest', () => {
  it('should synchronize version from package.json into manifest.yaml', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rastro-test-sync-'))
    const manifestPath = path.join(tempDir, 'manifest.yaml')
    const packageJsonPath = path.join(tempDir, 'package.json')

    fs.writeFileSync(
      manifestPath,
      [
        'id: test-addon',
        'name: Test Addon',
        'version: 0.1.0',
        'author: Test Author',
        'shortDescription: Test Short',
        'description: Test Description',
      ].join('\n'),
    )

    fs.writeFileSync(
      packageJsonPath,
      JSON.stringify({
        name: '@rastrokit/test-addon',
        version: '0.2.0',
      }),
    )

    const success = syncManifest(tempDir)
    expect(success).toBe(true)

    const updated = readYaml<{ version: string; capabilities: string[] }>(
      manifestPath,
    )
    expect(updated.version).toBe('0.2.0')
    expect(updated.capabilities).toEqual([])

    fs.rmSync(tempDir, { recursive: true, force: true })
  })

  it('should preserve allowedDomains and main when synchronizing manifest.yaml', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rastro-test-sync-'))
    const manifestPath = path.join(tempDir, 'manifest.yaml')
    const packageJsonPath = path.join(tempDir, 'package.json')

    fs.writeFileSync(
      manifestPath,
      [
        'id: rastrokit-ahgora',
        'name: Ahgora Ponto',
        'version: 0.1.0',
        'author: Rastro',
        'shortDescription: Test Short',
        'description: Test Description',
        'main: dist/index.js',
        'allowedDomains:',
        '  - app.ahgora.com.br',
        '  - login.ahgora.com.br',
      ].join('\n'),
    )

    fs.writeFileSync(
      packageJsonPath,
      JSON.stringify({
        name: '@rastrokit/ahgora-addon',
        version: '0.1.1',
      }),
    )

    const success = syncManifest(tempDir)
    expect(success).toBe(true)

    const updated = readYaml<{
      version: string
      main?: string
      allowedDomains?: string[]
    }>(manifestPath)
    expect(updated.version).toBe('0.1.1')
    expect(updated.main).toBe('dist/index.js')
    expect(updated.allowedDomains).toEqual([
      'app.ahgora.com.br',
      'login.ahgora.com.br',
    ])

    fs.rmSync(tempDir, { recursive: true, force: true })
  })
})
