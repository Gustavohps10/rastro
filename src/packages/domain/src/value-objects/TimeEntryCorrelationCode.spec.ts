import { describe, expect, it } from 'vitest'

import {
  extractCorrelationCodeFromComment,
  formatCommentWithCorrelationCode,
  generateTimeEntryCorrelationCode,
  isValidTimeEntryCorrelationCode,
  stripCorrelationCodeFromComment,
  TIME_ENTRY_CORRELATION_CODE_LENGTH,
} from './TimeEntryCorrelationCode'

describe('TimeEntryCorrelationCode (8-char Crockford Base32)', () => {
  it('generates valid 8-char uppercase Base32 codes with at least one letter and one digit', () => {
    const generated = new Set<string>()

    for (let index = 0; index < 200; index += 1) {
      const code = generateTimeEntryCorrelationCode()
      expect(code).toHaveLength(TIME_ENTRY_CORRELATION_CODE_LENGTH)
      expect(isValidTimeEntryCorrelationCode(code)).toBe(true)
      generated.add(code)
    }

    expect(generated.size).toBeGreaterThan(195)
  })

  it('formats comments with text and without text using " - CODE" or standalone "CODE"', () => {
    expect(
      formatCommentWithCorrelationCode('Implementação de login', 'R7K2M9W4'),
    ).toBe('Implementação de login - R7K2M9W4')

    expect(formatCommentWithCorrelationCode('', 'R7K2M9W4')).toBe('R7K2M9W4')
    expect(formatCommentWithCorrelationCode('   ', 'R7K2M9W4')).toBe('R7K2M9W4')
    expect(formatCommentWithCorrelationCode(undefined, 'R7K2M9W4')).toBe(
      'R7K2M9W4',
    )
    expect(formatCommentWithCorrelationCode(null, 'R7K2M9W4')).toBe('R7K2M9W4')
  })

  it('does not duplicate the code when formatting an already-tagged or edited comment', () => {
    const once = formatCommentWithCorrelationCode(
      'Implementação de login',
      'R7K2M9W4',
    )
    const twice = formatCommentWithCorrelationCode(once, 'R7K2M9W4')
    const thrice = formatCommentWithCorrelationCode(
      'Implementação de login - R7K2M9W4 - R7K2M9W4',
      'R7K2M9W4',
    )

    expect(twice).toBe('Implementação de login - R7K2M9W4')
    expect(thrice).toBe('Implementação de login - R7K2M9W4')
    expect(formatCommentWithCorrelationCode('R7K2M9W4', 'R7K2M9W4')).toBe(
      'R7K2M9W4',
    )
  })

  it('extracts valid trailing or standalone codes and rejects ordinary 8-char words, numbers, or mid-text tokens', () => {
    expect(
      extractCorrelationCodeFromComment('Implementação de login - R7K2M9W4'),
    ).toBe('R7K2M9W4')
    expect(extractCorrelationCodeFromComment('R7K2M9W4')).toBe('R7K2M9W4')

    // Must NOT misinterpret ordinary 8-char words, dates, lowercase, or mid-text tokens
    expect(
      extractCorrelationCodeFromComment('Implementação - REVISADO'),
    ).toBeUndefined()
    expect(
      extractCorrelationCodeFromComment('Deploy - FRONTEND'),
    ).toBeUndefined()
    expect(
      extractCorrelationCodeFromComment('Reunião - 20261229'),
    ).toBeUndefined()
    expect(
      extractCorrelationCodeFromComment('Implementação - r7k2m9w4'),
    ).toBeUndefined()
    expect(
      extractCorrelationCodeFromComment('Ajuste R7K2M9W4 no meio do texto'),
    ).toBeUndefined()
    expect(
      extractCorrelationCodeFromComment('Comentário externo comum'),
    ).toBeUndefined()
    expect(extractCorrelationCodeFromComment('')).toBeUndefined()
  })

  it('strips only the trailing or standalone correlation code without altering external comments', () => {
    expect(
      stripCorrelationCodeFromComment('Implementação de login - R7K2M9W4'),
    ).toBe('Implementação de login')
    expect(stripCorrelationCodeFromComment('R7K2M9W4')).toBeUndefined()
    expect(stripCorrelationCodeFromComment('Implementação - REVISADO')).toBe(
      'Implementação - REVISADO',
    )
    expect(
      stripCorrelationCodeFromComment('Comentário externo sem código'),
    ).toBe('Comentário externo sem código')
  })
})
