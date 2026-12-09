import { formatCard } from '../game/cards'
import type { LogKind } from '../game/types'

/** bcdice のパネルに合わせた配色。背景は濃紺、ボタンは青、文字は白。 */
export const COLORS = {
  panel: '#16202e',
  panelAlt: '#192536',
  row: '#202d3d',
  rowOwn: '#263c50',
  rowSelected: '#2f4a63',
  button: '#315c78',
  buttonActive: '#3f7699',
  buttonDisabled: '#29333f',
  buttonText: '#ffffff',
  text: '#ffffff',
  muted: '#9aa8b7',
  accent: '#7fc4e8',
  danger: '#ffb4a0',
  success: '#9fe0a8',
  cardFace: '#f4f1ea',
  cardSelected: '#fff3c4',
  cardFaceBorder: '#c9c3b2',
  cardBack: '#5a1f1f',
  cardBackBorder: '#8a3a3a',
  cardBackText: '#f0c0c0',
  cardRed: '#c0392b',
  cardBlack: '#1b1b1b',
  cardJoker: '#6b3fb5',
  selected: '#ffd166',
} as const

/** HUD の 1 px あたりの大きさ（メートル）。 */
export const HUD_PIXEL_SIZE = 0.002
/** HUD パネルの論理サイズ（px）。 */
export const PANEL_WIDTH = 430
export const PANEL_HEIGHT = 660
/** カメラの手前に置く HUD の距離（メートル）。 */
export const HUD_DISTANCE = 1.4

export const LOG_KIND_LABEL: Record<LogKind, string> = {
  join: '参加',
  play: '場に出す',
  discard: '捨てる',
  pass: '渡す',
  reveal: '公開範囲',
  limit: '手札上限',
  config: 'デッキ設定',
  reset: 'リセット',
}

/** ack で返った拒否理由を、画面に出す短い日本語にする。 */
export function describeRejection(code?: string): string {
  switch (code) {
    case 'invalidAction':
      return '操作の形式が正しくありません。'
    case 'unknownIdentity':
      return 'プレイヤー情報を取得できません。'
    case 'alreadyJoined':
      return 'すでに参加しています。'
    case 'playerLimit':
      return '参加できる人数の上限に達しています。'
    case 'notJoined':
      return 'まだ参加していません。'
    case 'overLimit':
      return '上限を超えています。先に捨ててください。'
    case 'staleCard':
      return 'カードが古い状態です。画面を更新してください。'
    case 'unknownTarget':
      return '渡す相手が見つかりません。'
    case 'duplicateCard':
      return '同じカードが重複しています。'
    case 'gmOnly':
      return 'GM だけが行える操作です。'
    case 'invalidConfig':
      return 'デッキ設定の形式が正しくありません。'
    case 'stateTooLarge':
      return '状態が大きすぎるため操作を保存できませんでした。もう一度お試しください。'
    case 'deckExhausted':
      return '配れるカードがありません。GM にデッキ構成を確認してもらってください。'
    case 'notSynced':
      return '同期が完了していません。少し待ってください。'
    case 'gmUnknown':
      return 'GM を特定できません。'
    case 'gmOffline':
      return 'GM が不在のため操作できません。'
    case 'writeFailed':
      return '状態を保存できませんでした。'
    case 'sendFailed':
      return '送信に失敗しました。'
    case 'disposed':
      return '画面を離れたため操作を中断しました。'
    default:
      return code ? `操作できませんでした（${code}）。` : '操作できませんでした。'
  }
}

/** 履歴の時刻を HH:MM にする。 */
export function formatClock(at: number): string {
  const date = new Date(at)
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

/**
 * 札コードの一覧を 1 行のラベルにする。長いときは先頭だけ出す。
 * 例: `A♠ 10♥ Q♦` / `なし`
 */
export function compactCodeList(codes: readonly string[], max = 10): string {
  if (codes.length === 0) return 'なし'
  const visible = codes.slice(0, max).map(code => formatCard(code))
  return codes.length > max ? `${visible.join(' ')} … (+${codes.length - max})` : visible.join(' ')
}
