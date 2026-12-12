import { describe, expect, it } from 'vitest'

import { formatTime, parseTimeInput } from './timer-engine'

describe('parseTimeInput', () => {
  it('treats bare integers and decimals (comma or dot) as hours', () => {
    expect(parseTimeInput('1')).toBe(3600)
    expect(parseTimeInput('2')).toBe(7200)
    expect(parseTimeInput('0,5')).toBe(1800)
    expect(parseTimeInput('0.5')).toBe(1800)
    expect(parseTimeInput(',5')).toBe(1800)
    expect(parseTimeInput('.5')).toBe(1800)
    expect(parseTimeInput('1,5')).toBe(5400)
    expect(parseTimeInput('0,25')).toBe(900)
    expect(parseTimeInput('0')).toBe(0)
    expect(parseTimeInput('24')).toBe(86400)
  })

  it('treats mm:ss as minutes and seconds', () => {
    expect(parseTimeInput('1:00')).toBe(60)
    expect(parseTimeInput('30:00')).toBe(1800)
    expect(parseTimeInput('1:30')).toBe(90)
    expect(parseTimeInput('0:45')).toBe(45)
  })

  it('treats hh:mm:ss as hours, minutes, and seconds', () => {
    expect(parseTimeInput('01:00:00')).toBe(3600)
    expect(parseTimeInput('01:30:00')).toBe(5400)
    expect(parseTimeInput('00:30:00')).toBe(1800)
  })

  it('supports explicit unit suffixes and compound formats', () => {
    expect(parseTimeInput('1h')).toBe(3600)
    expect(parseTimeInput('0,5h')).toBe(1800)
    expect(parseTimeInput('1h30')).toBe(5400)
    expect(parseTimeInput('1h 30m')).toBe(5400)
    expect(parseTimeInput('1h 30m 15s')).toBe(5415)
    expect(parseTimeInput('90m')).toBe(5400)
    expect(parseTimeInput('45s')).toBe(45)
  })

  it('returns null for empty or invalid input', () => {
    expect(parseTimeInput('')).toBeNull()
    expect(parseTimeInput('   ')).toBeNull()
    expect(parseTimeInput('abc')).toBeNull()
  })

  it('formats parsed values back into HH:mm:ss', () => {
    expect(formatTime(parseTimeInput('1') ?? 0)).toBe('01:00:00')
    expect(formatTime(parseTimeInput('0,5') ?? 0)).toBe('00:30:00')
    expect(formatTime(parseTimeInput('1:00') ?? 0)).toBe('00:01:00')
    expect(formatTime(parseTimeInput('30:00') ?? 0)).toBe('00:30:00')
  })
})
