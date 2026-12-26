const REGEX_LITERAL_PATTERN = /^\/(.+)\/([gimsuy]*)$/
const BACKREFERENCE_PATTERN = /\\[1-9]/
export const MAX_USER_REGEX_LENGTH = 200

function isEscaped(source: string, index: number): boolean {
  let slashCount = 0

  for (
    let cursor = index - 1;
    cursor >= 0 && source[cursor] === '\\';
    cursor -= 1
  ) {
    slashCount += 1
  }

  return slashCount % 2 === 1
}

function readQuantifierEnd(source: string, index: number): number | null {
  const ch = source[index]

  if (ch === '*' || ch === '+') {
    return index
  }

  if (ch === '{') {
    const closeIndex = source.indexOf('}', index + 1)

    if (closeIndex === -1) {
      return null
    }

    const inside = source.slice(index + 1, closeIndex)

    if (/^\d+(,\d*)?$/.test(inside)) {
      return closeIndex
    }
  }

  return null
}

/**
 * Analisa estaticamente a expressão regular para impedir backtracking catastrófico (ReDoS):
 * rejeita padrões longos, backreferences e grupos quantificados que contenham quantificadores internos.
 */
export function isSafeUserRegexPattern(pattern: string): boolean {
  if (pattern.length === 0 || pattern.length > MAX_USER_REGEX_LENGTH) {
    return false
  }

  if (BACKREFERENCE_PATTERN.test(pattern)) {
    return false
  }

  const groupQuantifierStack: boolean[] = []
  let inCharClass = false

  for (let index = 0; index < pattern.length; index += 1) {
    const ch = pattern[index]

    if (isEscaped(pattern, index)) {
      continue
    }

    if (ch === '[' && !inCharClass) {
      inCharClass = true
      continue
    }

    if (ch === ']' && inCharClass) {
      inCharClass = false
      continue
    }

    if (inCharClass) {
      continue
    }

    if (ch === '(') {
      groupQuantifierStack.push(false)
      continue
    }

    if (ch === ')') {
      const hadInnerQuantifier = groupQuantifierStack.pop() ?? false
      const nextIndex = index + 1
      const outerQuantEnd =
        nextIndex < pattern.length
          ? readQuantifierEnd(pattern, nextIndex)
          : null

      if (outerQuantEnd !== null && hadInnerQuantifier) {
        return false
      }

      if (outerQuantEnd !== null && groupQuantifierStack.length > 0) {
        groupQuantifierStack[groupQuantifierStack.length - 1] = true
      }

      if (hadInnerQuantifier && groupQuantifierStack.length > 0) {
        groupQuantifierStack[groupQuantifierStack.length - 1] = true
      }

      continue
    }

    const quantEnd = readQuantifierEnd(pattern, index)

    if (quantEnd !== null) {
      if (groupQuantifierStack.length > 0) {
        groupQuantifierStack[groupQuantifierStack.length - 1] = true
      }

      index = quantEnd
    }
  }

  return true
}

export function parseRegexLiteral(
  raw: string,
): { readonly pattern: string; readonly flags: string } | null {
  const trimmed = raw.trim()
  const match = REGEX_LITERAL_PATTERN.exec(trimmed)

  if (match === null) {
    return null
  }

  const pattern = match[1]
  const flags = match[2]

  if (pattern === undefined || pattern.length === 0) {
    return null
  }

  return {
    pattern,
    flags: flags !== undefined ? flags : '',
  }
}

export function compileRegexFromParts(
  pattern: string,
  flags: string,
  ensureGlobal = false,
): RegExp | null {
  if (!isSafeUserRegexPattern(pattern)) {
    return null
  }

  const normalizedFlags =
    ensureGlobal && !flags.includes('g') ? `${flags}g` : flags

  try {
    return new RegExp(pattern, normalizedFlags)
  } catch {
    return null
  }
}

export function compileUserRegexLiteral(
  raw: string,
  ensureGlobal = false,
): RegExp | null {
  const literal = parseRegexLiteral(raw)

  if (literal === null) {
    return null
  }

  return compileRegexFromParts(literal.pattern, literal.flags, ensureGlobal)
}

export function compileRawUserRegex(
  rawPattern: string,
  ensureGlobal = false,
): RegExp | null {
  const trimmed = rawPattern.trim()

  if (trimmed.length === 0) {
    return null
  }

  const literal = parseRegexLiteral(trimmed)

  if (literal !== null) {
    return compileRegexFromParts(literal.pattern, literal.flags, ensureGlobal)
  }

  return compileRegexFromParts(trimmed, 'i', ensureGlobal)
}
