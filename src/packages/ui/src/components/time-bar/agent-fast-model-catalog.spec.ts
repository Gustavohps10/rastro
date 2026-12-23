import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ensureFastModelsCatalog,
  extractCompactCatalog,
  getCachedFastModelsCatalog,
  MODELS_DEV_CACHE_KEY,
  MODELS_DEV_CACHE_TTL_MS,
  parseAgyModelsOutput,
  resetFastModelsCatalogCacheForTests,
  resolveFastPresetCommand,
  selectCheapestFastModel,
} from './agent-fast-model-catalog'

const SAMPLE_MODELS_DEV_API = {
  openai: {
    models: {
      'text-embedding-3-small': {
        id: 'text-embedding-3-small',
        family: 'text-embedding',
        release_date: '2024-01-25',
        tool_call: false,
        cost: { input: 0.02, output: 0 },
      },
      'gpt-6-luna-healthcare': {
        id: 'gpt-6-luna-healthcare',
        family: 'gpt-luna',
        release_date: '2026-12-11',
        tool_call: true,
        structured_output: true,
        cost: { input: 0.1, output: 0.5 },
      },
      'gpt-6-luna': {
        id: 'gpt-6-luna',
        family: 'gpt-luna',
        release_date: '2026-09-22',
        tool_call: true,
        structured_output: true,
        cost: { input: 0.1, output: 0.5 },
      },
      'gpt-6.2-sol': {
        id: 'gpt-6.2-sol',
        family: 'gpt-sol',
        release_date: '2026-11-17',
        tool_call: true,
        structured_output: true,
        cost: { input: 2, output: 10 },
      },
    },
  },
  anthropic: {
    models: {
      'claude-haiku-4-5-20251001': {
        id: 'claude-haiku-4-5-20251001',
        family: 'claude-haiku',
        release_date: '2025-10-15',
        tool_call: true,
        structured_output: true,
        cost: { input: 1, output: 5 },
      },
      'claude-haiku-5-5': {
        id: 'claude-haiku-5-5',
        family: 'claude-haiku',
        release_date: '2026-10-07',
        tool_call: true,
        structured_output: true,
        cost: { input: 0.1, output: 0.5 },
      },
      'claude-sonnet-5-5': {
        id: 'claude-sonnet-5-5',
        family: 'claude-sonnet',
        release_date: '2026-09-28',
        tool_call: true,
        structured_output: true,
        cost: { input: 2, output: 10 },
      },
    },
  },
  opencode: {
    models: {
      'flint-v1.1-free': {
        id: 'flint-v1.1-free',
        family: 'flint-free',
        release_date: '2026-12-02',
        tool_call: true,
        cost: { input: 0, output: 0 },
      },
      'deepseek-v4.1-flash-free': {
        id: 'deepseek-v4.1-flash-free',
        family: 'deepseek-flash-free',
        release_date: '2026-12-14',
        tool_call: true,
        structured_output: true,
        cost: { input: 0, output: 0 },
      },
    },
  },
  unrelated_provider: {
    models: {
      ignored: {
        id: 'ignored',
        tool_call: true,
        cost: { input: 0.01, output: 0.01 },
      },
    },
  },
}

describe('agent-fast-model-catalog', () => {
  beforeEach(() => {
    window.localStorage.clear()
    resetFastModelsCatalogCacheForTests()
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('selects cheapest valid general-purpose model per CLI provider and skips embeddings/specialized/deprecated models', () => {
    const catalog = extractCompactCatalog(SAMPLE_MODELS_DEV_API)

    expect(catalog['unrelated_provider']).toBeUndefined()
    expect(selectCheapestFastModel(catalog, 'openai')?.id).toBe('gpt-6-luna')
    expect(selectCheapestFastModel(catalog, 'anthropic')?.id).toBe(
      'claude-haiku-5-5',
    )
    expect(selectCheapestFastModel(catalog, 'opencode')?.id).toBe(
      'deepseek-v4.1-flash-free',
    )

    expect(resolveFastPresetCommand('codex', catalog)).toBe(
      'codex --model gpt-6-luna',
    )
    expect(resolveFastPresetCommand('claude', catalog)).toBe(
      'claude --model claude-haiku-5-5',
    )
    expect(resolveFastPresetCommand('opencode', catalog)).toBe(
      'opencode --model opencode/deepseek-v4.1-flash-free',
    )
    expect(resolveFastPresetCommand('agy', catalog)).toBe('agy')
  })

  it('falls back to bare CLI commands when catalog is unavailable', () => {
    expect(resolveFastPresetCommand('codex', null)).toBe('codex')
    expect(resolveFastPresetCommand('claude', null)).toBe('claude')
    expect(resolveFastPresetCommand('opencode', null)).toBe('opencode')
    expect(resolveFastPresetCommand('agy', null)).toBe('agy')
    expect(resolveFastPresetCommand('custom', null)).toBe('')
  })

  it('fetches models.dev once, caches compactly in localStorage, and reuses fresh cache', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => SAMPLE_MODELS_DEV_API,
    })
    vi.stubGlobal('fetch', fetchMock)

    const loaded = await ensureFastModelsCatalog({ nowMs: 10_000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(loaded).not.toBeNull()
    expect(getCachedFastModelsCatalog()).toEqual(loaded)

    const storedRaw = window.localStorage.getItem(MODELS_DEV_CACHE_KEY)
    expect(storedRaw).toBeTruthy()
    expect(storedRaw?.includes('unrelated_provider')).toBe(false)

    // Still within TTL -> no second network call
    await ensureFastModelsCatalog({
      nowMs: 10_000 + MODELS_DEV_CACHE_TTL_MS - 1,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('keeps stale cache gracefully when fetch fails offline', async () => {
    window.localStorage.setItem(
      MODELS_DEV_CACHE_KEY,
      JSON.stringify({
        fetchedAt: 1000,
        providers: extractCompactCatalog(SAMPLE_MODELS_DEV_API),
      }),
    )

    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', fetchMock)

    const result = await ensureFastModelsCatalog({
      nowMs: 1000 + MODELS_DEV_CACHE_TTL_MS + 5000,
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(resolveFastPresetCommand('claude', result)).toBe(
      'claude --model claude-haiku-5-5',
    )
  })

  it('discovers agy models dynamically via local command and selects lightest fast variant', async () => {
    const agyStdout = [
      'gemini-4-neon-high\tGemini Neon (High)',
      'gemini-4-neon-low\tGemini Neon (Low)',
      'gemini-helium-low\tGemini Helium (Low)',
      'gemini-4-hydrogen-low\tGemini Hydrogen (Low)',
      'claude-opus-5-5-low\tClaude Opus 5.5 (Low)',
    ].join('\n')

    expect(parseAgyModelsOutput(agyStdout).length).toBe(5)

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => SAMPLE_MODELS_DEV_API,
    })
    vi.stubGlobal('fetch', fetchMock)

    const runLocalCommand = vi.fn().mockResolvedValue({
      isSuccess: true,
      statusCode: 200,
      data: {
        exitCode: 0,
        stdout: agyStdout,
        stderr: '',
      },
    })

    const result = await ensureFastModelsCatalog({
      nowMs: 20_000,
      runLocalCommand,
    })

    expect(runLocalCommand).toHaveBeenCalledTimes(1)
    expect(runLocalCommand.mock.calls[0]?.[0]?.runId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    )
    expect(resolveFastPresetCommand('agy', result)).toBe(
      'agy --model gemini-4-hydrogen-low',
    )
  })
})
