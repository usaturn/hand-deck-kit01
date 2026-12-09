import { describe, expect, it } from 'vitest'
import { cardCodeOf, formatCard, isCardId, parseCardCode, parseCardCodeList } from './cards'

describe('card codes', () => {
  it('accepts both suit letters and suit symbols, ignoring case and spaces', () => {
    expect(parseCardCode('as')).toBe('AS')
    expect(parseCardCode('10♥')).toBe('10H')
    expect(parseCardCode(' Q D ')).toBe('QD')
    expect(parseCardCode('joker')).toBe('JOKER')
  })

  it('rejects malformed codes', () => {
    expect(parseCardCode('1S')).toBeNull()
    expect(parseCardCode('AX')).toBeNull()
    expect(parseCardCode('S10')).toBeNull()
    expect(parseCardCode('')).toBeNull()
  })

  it('splits a list on Japanese commas, ASCII commas and whitespace and reports invalid fragments', () => {
    expect(parseCardCodeList('AS, 10♥、QD\nJOKER')).toEqual({
      codes: ['AS', '10H', 'QD', 'JOKER'], invalid: [],
    })
    expect(parseCardCodeList('AS, 1X')).toEqual({ codes: ['AS'], invalid: ['1X'] })
  })

  it('round-trips display and card ids', () => {
    expect(formatCard('AS')).toBe('AS')
    expect(cardCodeOf('10H#17')).toBe('10H')
    expect(isCardId('10H#17')).toBe(true)
    expect(isCardId('10H')).toBe(false)
    expect(isCardId('1X#3')).toBe(false)
  })
})
