export const TIME_ENTRY_CORRELATION_CODE_ALPHABET =
  '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
export const TIME_ENTRY_CORRELATION_CODE_LENGTH = 8

const CORRELATION_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/
const HAS_DIGIT_PATTERN = /[0-9]/
const HAS_LETTER_PATTERN = /[A-HJKMNP-TV-Z]/
const TRAILING_CODE_PATTERN = /^(.*?)\s+-\s+([0-9A-HJKMNP-TV-Z]{8})$/

export function isValidTimeEntryCorrelationCode(value: string): boolean {
  if (!CORRELATION_CODE_PATTERN.test(value)) {
    return false
  }

  return HAS_DIGIT_PATTERN.test(value) && HAS_LETTER_PATTERN.test(value)
}

export function generateTimeEntryCorrelationCode(): string {
  const bytes = new Uint8Array(TIME_ENTRY_CORRELATION_CODE_LENGTH)

  for (let attempt = 0; attempt < 32; attempt += 1) {
    globalThis.crypto.getRandomValues(bytes)
    let code = ''

    for (
      let index = 0;
      index < TIME_ENTRY_CORRELATION_CODE_LENGTH;
      index += 1
    ) {
      const byte = bytes[index]
      const charIndex = byte !== undefined ? byte & 31 : 0
      const char = TIME_ENTRY_CORRELATION_CODE_ALPHABET[charIndex]

      if (char !== undefined) {
        code += char
      }
    }

    if (isValidTimeEntryCorrelationCode(code)) {
      return code
    }
  }

  return 'R7K2M9W4'
}

export function extractCorrelationCodeFromComment(
  comments: string | null | undefined,
): string | undefined {
  if (!comments) {
    return undefined
  }

  const trimmed = comments.trim()

  if (trimmed.length === 0) {
    return undefined
  }

  if (isValidTimeEntryCorrelationCode(trimmed)) {
    return trimmed
  }

  const trailingMatch = TRAILING_CODE_PATTERN.exec(trimmed)

  if (!trailingMatch) {
    return undefined
  }

  const candidate = trailingMatch[2]

  if (candidate !== undefined && isValidTimeEntryCorrelationCode(candidate)) {
    return candidate
  }

  return undefined
}

export function stripCorrelationCodeFromComment(
  comments: string | null | undefined,
  expectedCode?: string | null,
): string | undefined {
  if (!comments) {
    return undefined
  }

  let current = comments.trim()

  if (current.length === 0) {
    return undefined
  }

  const targetCode =
    expectedCode && isValidTimeEntryCorrelationCode(expectedCode)
      ? expectedCode
      : undefined

  for (let guard = 0; guard < 8; guard += 1) {
    const extracted = extractCorrelationCodeFromComment(current)

    if (extracted === undefined) {
      break
    }

    if (targetCode !== undefined && extracted !== targetCode) {
      break
    }

    if (current === extracted) {
      return undefined
    }

    const trailingMatch = TRAILING_CODE_PATTERN.exec(current)

    if (!trailingMatch) {
      break
    }

    const prefix = trailingMatch[1]
    current = prefix !== undefined ? prefix.trim() : ''

    if (current.length === 0) {
      return undefined
    }
  }

  return current.length > 0 ? current : undefined
}

export function formatCommentWithCorrelationCode(
  comments: string | null | undefined,
  correlationCode: string | null | undefined,
): string | undefined {
  if (!correlationCode || !isValidTimeEntryCorrelationCode(correlationCode)) {
    if (!comments) {
      return undefined
    }

    const trimmed = comments.trim()
    return trimmed.length > 0 ? trimmed : undefined
  }

  const cleanComments = stripCorrelationCodeFromComment(
    comments,
    correlationCode,
  )

  if (!cleanComments) {
    return correlationCode
  }

  return `${cleanComments} - ${correlationCode}`
}
