import { STANDARD_DECK, type CardCode, type CardId } from './cards'
import type { DeckConfig } from './types'

/** 構成から 1 枚ずつのコード列を作る。除外は 1 件につき 1 枚取り除き、追加は末尾に加える。 */
export function buildCardCodes(config: DeckConfig, omit: readonly CardCode[] = []): CardCode[] {
  const pool: CardCode[] = []
  for (let index = 0; index < config.decks; index += 1) pool.push(...STANDARD_DECK)
  for (const code of config.excluded) {
    const found = pool.indexOf(code)
    if (found >= 0) pool.splice(found, 1)
  }
  pool.push(...config.added)
  for (const code of omit) {
    const found = pool.indexOf(code)
    if (found >= 0) pool.splice(found, 1)
  }
  return pool
}

/** コード列に実体 ID を振り、シャッフルしたデッキを返す。 */
export function buildDeck(
  config: DeckConfig,
  startId: number,
  shuffle: <T>(items: T[]) => T[],
  omit: readonly CardCode[] = [],
): { cards: CardId[]; nextCardId: number } {
  const codes = buildCardCodes(config, omit)
  let next = startId
  const identified = codes.map(code => `${code}#${next++}`)
  return { cards: shuffle(identified), nextCardId: next }
}

function randomIndex(maxExclusive: number): number {
  const buffer = new Uint32Array(1)
  crypto.getRandomValues(buffer)
  return Math.floor((buffer[0] / 2 ** 32) * maxExclusive)
}

/** GM のクライアントで使う Fisher–Yates シャッフル。 */
export function shuffleWithRandom<T>(items: T[]): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randomIndex(index + 1)
    const current = result[index]
    result[index] = result[swap]
    result[swap] = current
  }
  return result
}
