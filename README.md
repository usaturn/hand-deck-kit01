# N◎VAカードシステム（試作品）

XRift のワールドに置いて遊ぶ、N◎VA 用のカードシステム（試作品）です。
プレイヤーごとの手札を配り、場に出す・捨てる・他の人に渡す・公開範囲を切り替える操作を、
同じインスタンスの全員で共有します。

## できること

- 画面左の「参加する」を押すとプレイヤーとして登録され、手札上限（既定 4 枚）まで配られる
- 自分の手札を選んで「場に出す」「捨てる」「渡す」。場に出したカードは画面中央に大きく表示され、
  数秒後に捨て札へ移る
- 全員の手札を画面の左、履歴タイムラインを右に「疑似的な画面固定」で表示する
- 自分の手札を公開／非公開にできる。非公開の手札は他の人には裏向きで見える
- 設置者（GM）は、手札上限、デッキの組数、除外・追加する札、2 種類の山札リセットを操作できる
- 他の人から受け取って上限を超えた場合は、上限まで捨てるまで「場に出す」「渡す」ができない

## 操作

| 操作 | 方法 |
| --- | --- |
| 参加 | 左パネルの「参加する」（机の近くで表示される） |
| カードを選ぶ | 自分の手札のカードを押す（複数選択できる） |
| 場に出す | 1 枚選んで「場に出す」 |
| 捨てる | 選んで「捨てる」 |
| 渡す | 選んで「渡す」→ 相手を選ぶ |
| 公開範囲 | 自分の行の「公開する／非公開にする」 |
| GM 設定 | 左パネルの「GM設定」で中央に開く。札は `AS, 10H, QD` の形式で入力する |

## 開発

```bash
npm ci
npm run dev
npm test
npm run typecheck
./scripts/verify.sh
```

同じブラウザの 2 つのタブで、別のプレイヤーとして確認できます。

- `http://127.0.0.1:5173/?user=a&name=あかり&gm=a`（GM）
- `http://127.0.0.1:5173/?user=b&name=ぼたん&gm=a`

`?gm=null` にすると GM 不在、`?item=` を変えると別の配置として状態を分離できます。
開発用の `window.__CARD_DEV__.targets()` / `press(id)` で、レイキャストを使わずに
Interactable の操作を再現できます（本番のバンドルには含まれません）。

## 同期と疑似画面固定

- GM（アイテムの設置者）だけがインスタンス状態を書き、ほかのプレイヤーはイベントで操作を送って
  `ack` を待ちます。状態が無いときは GM が初期状態を作ります
- 状態は 1 つのキーにまとめ、履歴は 120 件、適用済みの操作 ID は 48 件に制限します
- HUD は `createPortal` でシーン直下に置いた group に、毎フレームのカメラの位置と向きを写して
  表示します。アイテムから 12 m 以内のときだけ表示します。縦長の画面では
  「手札」と「履歴」を切り替える 1 枚にします

## Shared 依存関係

このアイテムは [Module Federation](https://module-federation.io/) を使用しており、以下の依存関係は
ホストアプリケーション（xrift-frontend）と共有されます。アイテムのバンドルにはインライン化されず、
shared チャンクとして分離されます。

| パッケージ | バージョン |
| --- | --- |
| `react` | ^19.0.0 |
| `react-dom` | ^19.0.0 |
| `react/jsx-runtime` | - |
| `three` | ^0.183.1 |
| `three/addons` | ^0.183.1 |
| `@react-three/fiber` | ^9.3.0 |
| `@react-three/rapier` | ^2.1.0 |
| `@react-three/drei` | ^10.7.3 |
| `@react-three/uikit` | ^1.0.0 |
| `@pmndrs/uikit` | ^1.0.0 |
| `@xrift/world-components` | ^0.41.0 |

### `three/addons` について

`three/addons` は shared 依存として利用可能です。`DRACOLoader` や `GLTFLoader` など Three.js の
アドオンモジュールを使用する場合は、`three/addons/*` からインポートしてください。

```tsx
// OK: shared チャンクとして分離される
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
```

## agent-workspace での開発

このリポジトリは [usaturn/agent-workspace](https://github.com/usaturn/agent-workspace) の登録プロジェクトです。
制作・検証・公開の規則は agent-workspace の `.agents/projects/hand-deck-kit01.md` にあり、
このリポジトリの `AGENTS.md`・`CLAUDE.md` と食い違うときはそちらを優先します。

- 検証入口: `./scripts/verify.sh`（空白の検査・依存の導入・型チェック・`node --test`・`npm test`（vitest）・
  `dist/` を消してからのビルド・`xrift check`。警告も失敗にする）
- CI: PR と `main` への push で、GitHub Actions のチェック `verify` が同じ `./scripts/verify.sh` を実行する
- 開発サーバー: `npm ci` の後に `npm run dev`。表示された `Local:` の URL を開く
- `.xrift/` は commit しない（テンプレートの `.gitignore` のとおり）
