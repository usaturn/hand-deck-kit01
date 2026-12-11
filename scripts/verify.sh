#!/usr/bin/env bash
# 依存の導入・型チェック・テスト・成果物を消してからのビルド・xrift check を順に行う。
# CI（.github/workflows/ci.yml のジョブ verify）もこの入口を実行する。
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

git diff --check "$(git hash-object -t tree /dev/null)" HEAD
npm ci --no-audit --no-fund
npm run typecheck
node --test scripts/check-report.test.mjs
npm test
rm -rf -- dist
npm run build

report="$(mktemp)"
xrift_home="$(mktemp -d)"
trap 'rm -f -- "${report:?}"; rm -rf -- "${xrift_home:?}"' EXIT
# XRift CLI は起動時に新しい版を調べ、あれば標準出力に案内を出す（止める設定は無い）。
# 案内が JSON に混ざらないよう、確認済み・最新 0.0.0 のキャッシュを置いた一時 HOME で実行する。
# 利用者の ~/.xrift は読み書きしない。check は認証を使わない。
mkdir -- "$xrift_home/.xrift"
node -e 'process.stdout.write(JSON.stringify({ lastCheck: Date.now(), latestVersion: "0.0.0" }))' \
  > "$xrift_home/.xrift/version-cache.json"
# 種類（world / item）を書かない。書くと --build・--json が親のコマンドに取られて子に渡らない（xrift-poc #57）。
status=0
env HOME="$xrift_home" xrift check --json > "$report" || status=$?
node scripts/check-report.mjs "$report" "$status"
