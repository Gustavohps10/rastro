import fs from 'node:fs'
import path from 'node:path'

import { createTranslator } from 'next-intl'
import { describe, expect, it } from 'vitest'

import en from '../../messages/en.json'
import ptBr from '../../messages/pt-br.json'

interface MessageTree {
  [key: string]: string | MessageTree
}

function flatten(tree: MessageTree, prefix = ''): Map<string, string> {
  const messages = new Map<string, string>()

  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') {
      messages.set(`${prefix}${key}`, value)
      continue
    }
    flatten(value, `${prefix}${key}.`).forEach((text, nested) =>
      messages.set(nested, text),
    )
  }

  return messages
}

/** Argument and tag names, without the text written inside plural options. */
function placeholders(message: string): string[] {
  const names = [...message.matchAll(/\{(\w+)(?=[,}])|<(\w+)>/g)].map(
    ([, argument, tag]) => argument ?? tag,
  )
  return [...new Set(names)].toSorted()
}

const english = flatten(en)
const portuguese = flatten(ptBr)

describe('landing messages', () => {
  it('has the same keys in both languages', () => {
    expect([...portuguese.keys()].toSorted()).toEqual(
      [...english.keys()].toSorted(),
    )
  })

  it('uses the same placeholders and never leaves a text empty', () => {
    for (const [key, text] of english) {
      const translated = portuguese.get(key) ?? ''
      expect(text.trim(), key).not.toBe('')
      expect(translated.trim(), key).not.toBe('')
      expect(placeholders(translated), key).toEqual(placeholders(text))
    }
  })

  it('has a translated text for every error code of the billing contract', () => {
    const codes = [
      'ACTIVE_LICENSE_ALREADY_EXISTS',
      'EMAIL_DELIVERY_FAILED',
      'INVALID_PLUS_PRICE_ID',
      'INVALID_VERIFICATION_CODE',
      'INVALID_VERIFICATION_TOKEN',
      'ORIGIN_NOT_ALLOWED',
      'SUBSCRIPTION_PAYMENT_PENDING',
      'TOO_MANY_REQUESTS',
      'VERIFICATION_ATTEMPTS_EXCEEDED',
      'VERIFICATION_SEND_COOLDOWN',
      'VERIFICATION_SEND_LIMIT',
    ]
    expect(
      codes.filter((code) => !portuguese.has(`licensePage.errors.${code}`)),
    ).toEqual([])
  })

  it('writes the yearly advantage as free months', () => {
    const pt = createTranslator({ locale: 'pt-br', messages: ptBr })
    const us = createTranslator({ locale: 'en', messages: en })
    expect(pt('licensePage.plans.freeMonths', { count: 2 })).toBe(
      '2 meses grátis',
    )
    expect(us('licensePage.plans.freeMonths', { count: 2 })).toBe(
      '2 months free',
    )
  })

  it('has no remote asset host and no fixed plan price in the source', () => {
    const root = path.resolve(import.meta.dirname, '..')
    const offenders = fs
      .readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file) && !/\.spec\.tsx?$/.test(file))
      .filter((file) =>
        /jsdelivr|19,90|'\$7'/.test(
          fs.readFileSync(path.join(root, file), 'utf8'),
        ),
      )
    expect(offenders).toEqual([])
  })
})
