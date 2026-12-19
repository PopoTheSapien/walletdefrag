<h1>
  <img src="apps/web/public/favicon.svg" width="28" height="28" alt="" />
  Defrag My Budget
</h1>

**Plan-first budgeting that you can see.** Say what comes in and what goes out, and watch the months flow ahead of you: where the money comes from, where it goes, and what is left over to carry forward.

**[Try it in your browser →](https://popothesapien.github.io/walletdefrag/)** No sign-up. Your budget stays in your own browser.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/flow-dark.png" />
  <img src="docs/screenshots/flow-light.png" alt="The Flow view: each month's income streams into its spending, and the balance carries forward into the next month" />
</picture>

<sub>A made-up household budget, for illustration.</sub>

## Two ways to look at the same plan

**Flow** follows the money month by month. Income streams in on the left, spending streams out on the right, and whatever is left over carries into the next month. The strip along the top shows the next two years at a glance, with the running balance drawn over it.

**Square** shows one month as a block of space, as a disk tool shows a drive. Each income and expense is a block sized by its amount, and whatever is not assigned shows up as free space.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/square-dark.png" />
  <img src="docs/screenshots/square-light.png" alt="The Square view: one month as a treemap of income and expense blocks, with the unassigned money shown as free space" />
</picture>

## Built for getting going quickly

- **Every change shows straight away.** As you type an amount, the block resizes and the flow reshapes, before you save.
- **Schedules, not spreadsheets.** Weekly, fortnightly, monthly, quarterly, yearly or once, with start and end dates.
- **One-offs where they happen.** Add a bonus or a holiday on the month itself.
- **What-ifs.** Copy a budget, change it, and compare the two side by side.
- **Actuals.** Record or import transactions (CSV, OFX, QFX, QIF) and see them against the plan.
- **Light and dark.** It follows your system.

![Editing an expense: the form sits in the card and the block it belongs to is highlighted in the square](docs/screenshots/editing-light.png)

## Running it yourself

You need Node 26 and pnpm. Sign-in and sync also need PostgreSQL. Without them, the app works fully on its own in the browser.

```sh
pnpm install
createdb walletdefrag
pnpm --filter @walletdefrag/api dev   # the sync API at http://localhost:8787 (sign-in codes are printed here)
pnpm dev                              # the web app at http://localhost:5173
pnpm test                             # unit tests (the API's need a walletdefrag_test database)
pnpm typecheck
```

| Folder | What's in it |
| --- | --- |
| `packages/domain` | Money in minor units, schedules, projections, compare and colour logic. Plain TypeScript, unit-tested. |
| `apps/web` | The React and Vite front end. It's local-first: data lives in IndexedDB and syncs when you sign in. |
| `apps/api` | Hono, Drizzle and PostgreSQL. Sign-in with password plus an emailed code, attempt limits per account and per address, last-write-wins sync, and server-sorted lists. |

Every push to `main` builds the app and publishes it to GitHub Pages ([workflow](.github/workflows/pages.yml)).
