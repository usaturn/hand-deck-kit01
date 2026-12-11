# AGENTS.md

- 開発は [usaturn/agent-workspace](https://github.com/usaturn/agent-workspace) から行う。Git・Issue・PR の手順はワークスペースのスキルに従う。
- 検証入口: `./scripts/verify.sh`
- **Spec・Plan は agent-workspace の `docs_draft/superpowers/` に保存し、このリポジトリに commit しない。**
- PR と `main` への push で、GitHub Actions のチェック `verify`（`.github/workflows/ci.yml`）が `./scripts/verify.sh` を実行する。ローカルでも同じ入口で検証する。
