export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const
export const SUITS = ['S', 'H', 'D', 'C'] as const

export type Suit = (typeof SUITS)[number]
/** 例: `AS`, `10H`, `JOKER`。カードの実体は `<コード>#<連番>`。 */
export type CardCode = string
export type CardId = string

export const JOKER = 'JOKER'

const SYMBOL_TO_LETTER: Record<string, string> = {
  '♠': 'S', '♤': 'S', '♥': 'H', '♡': 'H', '♦': 'D', '◇': 'D', '♣': 'C', '♧': 'C',
}

export const STANDARD_DECK: readonly CardCode[] = SUITS.flatMap(suit =>
  RANKS.map(rank => `${rank}${suit}`),
)

function normalize(input: string): string {
  const replaced = [...input].map(char => SYMBOL_TO_LETTER[char] ?? char).join('')
  return replaced.toUpperCase().replace(/\s+/g, '')
}

/** 1 枚分のコードを解釈する。解釈できなければ null。 */
export function parseCardCode(input: string): CardCode | null {
  const code = normalize(input)
  if (code === JOKER) return JOKER
  const match = /^(10|[A2-9JQK])([SHDC])$/.exec(code)
  return match ? `${match[1]}${match[2]}` : null
}

/** `AS, 10♥、QD` のような入力をコードの配列にする。解釈できない断片は invalid に入れる。 */
export function parseCardCodeList(input: string): { codes: CardCode[]; invalid: string[] } {
  const codes: CardCode[] = []
  const invalid: string[] = []
  for (const raw of input.split(/[,、\s]+/)) {
    if (!raw) continue
    const code = parseCardCode(raw)
    if (code) codes.push(code)
    else invalid.push(raw)
  }
  return { codes, invalid }
}

export function isCardCode(value: unknown): value is CardCode {
  return typeof value === 'string' && parseCardCode(value) === value
}

export function isCardId(value: unknown): value is CardId {
  if (typeof value !== 'string') return false
  const index = value.lastIndexOf('#')
  if (index <= 0) return false
  const suffix = value.slice(index + 1)
  if (!/^\d{1,9}$/.test(suffix)) return false
  return isCardCode(value.slice(0, index))
}

/** カード ID からコードを取り出す。不正な ID は空文字を返す。 */
export function cardCodeOf(id: CardId): CardCode {
  const index = id.lastIndexOf('#')
  return index > 0 ? id.slice(0, index) : ''
}

export function isRed(code: CardCode): boolean {
  return code.endsWith('H') || code.endsWith('D')
}

export function formatCard(code: CardCode): string {
  if (code === JOKER) return 'JOKER'
  const suit = code.slice(-1) as Suit
  const rank = code.slice(0, -1)
  // MSDF フォントにスート記号が含まれない環境でも欠けないよう、英字で表す。
  return `${rank}${suit}`
}

export function rankOf(code: CardCode): string {
  return code === JOKER ? JOKER : code.slice(0, -1)
}

export function suitOf(code: CardCode): Suit | null {
  if (code === JOKER) return null
  const suit = code.slice(-1)
  return (SUITS as readonly string[]).includes(suit) ? (suit as Suit) : null
}
