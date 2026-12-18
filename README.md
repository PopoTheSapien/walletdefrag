# WalletDefrag (codename)

Plan-first personal budgeting with a disk-tool visual language: a budget is a
square, every income or expense is a block inside it, and a timeline scrubs
the plan through time.

- `packages/domain` — money, schedules, projection and compare logic (pure TS, unit-tested)
- `apps/web` — React + Vite front end (Milestone 1, local-first)

```sh
pnpm install
pnpm dev        # web app
pnpm test       # all unit tests
pnpm typecheck
```
