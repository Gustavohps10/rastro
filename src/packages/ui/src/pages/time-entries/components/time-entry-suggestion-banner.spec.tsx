import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { SuggestionRow } from '@/pages/time-entries/lib/time-entries-utils'

import { TimeEntrySuggestionBanner } from './time-entry-suggestion-banner'

function makeSuggestionRow(overrides: Partial<SuggestionRow>): SuggestionRow {
  return {
    id: 'draft-1',
    timeStatus: 'suggestion',
    ...overrides,
  } as unknown as SuggestionRow
}

describe('TimeEntrySuggestionBanner', () => {
  it('formata sugestões vindas de ai_suggestion como @ia', () => {
    render(
      <TimeEntrySuggestionBanner
        count={2}
        suggestions={[
          makeSuggestionRow({
            id: 'draft-1',
            source: 'ai_suggestion',
          }),
        ]}
      />,
    )

    expect(screen.getByText('@ia')).toBeInTheDocument()
    expect(screen.queryByText('@ai_suggestion')).not.toBeInTheDocument()
  })

  it('mantém formatação padrão para addons como autosuggest', () => {
    render(
      <TimeEntrySuggestionBanner
        count={1}
        suggestions={[
          makeSuggestionRow({
            id: 'draft-2',
            source: 'addon',
            addonSource: {
              pluginId: 'autosuggest',
              name: 'Auto Suggest',
            },
          }),
        ]}
      />,
    )

    expect(screen.getByText('@autosuggest')).toBeInTheDocument()
  })
})
