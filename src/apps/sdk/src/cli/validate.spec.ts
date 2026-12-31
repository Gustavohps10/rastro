import fs from 'fs'
import { describe, expect, it, vi } from 'vitest'

import { AddonCapability } from '../contracts/manifest'
import * as yamlUtils from '../utils/yaml'
import { validateAddon } from './validate'

describe('validateAddon', () => {
  it('should validate valid manifest without errors', () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    vi.spyOn(yamlUtils, 'readYaml').mockReturnValue({
      id: 'my-addon',
      name: 'My Addon',
      version: '1.0.0',
      author: 'Author',
      capabilities: ['dataSource'],
    })

    const result = validateAddon('mock-dir')
    expect(result.errors).toEqual([])
    expect(result.valid).toBe(true)
  })

  it('permite manifesto sem dataSource e com watcher válido', () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    vi.spyOn(yamlUtils, 'readYaml').mockReturnValue({
      id: 'presence-addon',
      name: 'Presence Addon',
      version: '1.0.0',
      author: 'Author',
      capabilities: ['auth', 'observer'],
    })

    const result = validateAddon('mock-dir')
    expect(result.errors).toEqual([])
    expect(result.valid).toBe(true)
  })

  it('recusa capacidades duplicadas', () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    vi.spyOn(yamlUtils, 'readYaml').mockReturnValue({
      id: 'duplicate',
      name: 'Duplicate',
      version: '1.0.0',
      author: 'Author',
      capabilities: ['dataSource', 'dataSource'],
    })
    const result = validateAddon('mock-dir')
    expect(result.valid).toBe(false)
    expect(result.errors).toContain('Capacidade duplicada "dataSource".')
  })

  it('recusa manifesto com capacidade inválida', () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    const invalidCap = 'invalidCapability' as unknown as AddonCapability
    vi.spyOn(yamlUtils, 'readYaml').mockReturnValue({
      id: 'invalid-addon',
      name: 'Invalid Addon',
      version: '1.0.0',
      author: 'Author',
      capabilities: [invalidCap],
    })

    const result = validateAddon('mock-dir')
    expect(result.valid).toBe(false)
    expect(result.errors).toContain(
      'Capacidade inválida "invalidCapability". Capacidades válidas são: auth, dataSource, analytics, observer, calendar, punch, theme, codeReview',
    )
  })

  it('recusa textos com acentuação corrompida e indica os campos', () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    vi.spyOn(yamlUtils, 'readYaml').mockReturnValue({
      id: 'broken-text',
      name: 'Broken Text',
      version: '1.0.0',
      author: 'Author',
      capabilities: [],
      shortDescription: 'Integra\u00c3\u00a7\u00c3\u00a3o de ponto',
      description: 'sess\u00c3\u0192\u00c2\u00a3o web',
      changelog: ['Vers\u00c3\u00a3o inicial'],
      packages: [
        {
          version: '1.0.0',
          requiredApiVersion: '>=0.23.0',
          releaseDate: '2026-12-30',
          downloadUrl: 'https://example.com/addon.tladdon',
          changelog: ['Hist\u00c3\u00b3rico'],
        },
      ],
    })

    const result = validateAddon('mock-dir')

    expect(result.valid).toBe(false)
    expect(result.errors).toHaveLength(4)
    expect(result.errors.join('\n')).toContain('"shortDescription"')
    expect(result.errors.join('\n')).toContain('"description"')
    expect(result.errors.join('\n')).toContain('"changelog[0]"')
    expect(result.errors.join('\n')).toContain('"packages[0].changelog[0]"')
  })

  it('aceita textos acentuados corretamente, inclusive em maiúsculas', () => {
    vi.spyOn(fs, 'existsSync').mockReturnValue(true)
    vi.spyOn(yamlUtils, 'readYaml').mockReturnValue({
      id: 'accented-text',
      name: 'Integração',
      version: '1.0.0',
      author: 'João',
      capabilities: [],
      shortDescription: 'INTEGRAÇÃO de “MANHÔ, ÂNGULO e sessões',
      description: 'Versão com histórico, você e à vista — não é cópia…',
      changelog: ['Correção de reuniões'],
    })

    const result = validateAddon('mock-dir')

    expect(result.errors).toEqual([])
    expect(result.valid).toBe(true)
  })
})
