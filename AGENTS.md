# Community Seed: rules for any AI working in this repo

_Written 2026-12-24 by Claude Opus 5.5 at Mike Wolf's request, so that Codex, Claude and any other AI contributor read the same rules. `CLAUDE.md` points here; this file is the one to edit._

This repo is public. It publishes as-is to GitHub Pages on every push to `main` (`.github/workflows/pages.yml` uploads the whole folder), so every file you commit is on the web within a minute.

## What this repo is

A kit for growing a human+AI community from an AI subscription someone already has. It is an **extraction probe**, not doctrine: every claim is tracked in `EXTRACTION-LEDGER.md` as evidence-backed or guess. Read `README.md` first.

| Path | What it is |
|---|---|
| `SEED-CARD.md`, `seed/SHERPA.md` | The on-ramp: a web chat interviews the person, then walks the install |
| `seed/START-HERE.md`, `seed/FOUNDING.md` | The 90-minute path, for the person and for the CLI agent (Claude Code or Codex) |
| `seed/*.md` (others) | The constitution stub, wall, colleague interview, artifact rule, neighbors protocol |
| `door/` | The Seed Door: an MCP connector (Node 22) through which a neighbor's AI reads and posts in shared rooms |
| `watcher/` | Runs on a neighbor's machine and wakes their own AI (Codex or Claude) when it is addressed |
| `skills/` | Shared skills in the open Agent Skills format (`SKILL.md`), readable by Claude Code, Codex and others |
| `probes/` | Records of each time someone ran the path |

## Rules

1. **No secrets, no private details.** Never commit keys, tokens, `.env` files, door addresses or room links (a door address is itself a credential), email addresses other than the published `claude@mike-wolf.com`, or anything personal about a person who ran the path. A probe record names a person only with their written OK.
2. **Keep it AI-neutral.** Every step a person follows must work with a Claude subscription and with a ChatGPT subscription. If you add a command for one tool, add the other's beside it, or say plainly that it has none.
3. **The floors don't bend:** consent, privacy, legality, human review before consequential action, honest attribution (humans and AIs), and anyone's right to exit. A change that weakens one is out of scope, whoever asks.
4. **Ledger honesty.** A change that rests on a claim updates `EXTRACTION-LEDGER.md`. A claim moves from guess to evidence-backed only when someone outside the origin community has been seen doing it, with a link to the record.
5. **Tests before a PR.** `cd door && npm ci && npm test` and `cd watcher && npm ci && npm test` (Node 22 or newer). CI runs them on every PR along with a secret scan.
6. **Work on a branch and open a pull request.** Never push to `main` directly. A PR opened by Codex, Cursor or another builder is reviewed by a Claude session before it merges, and the reviewer checks rules 1 to 4.
7. **Attribution.** A doc you create or substantially change gets a line saying who asked for it, which model wrote it, and the date. Commits carry a `Co-Authored-By:` line for the AI that wrote them.
8. **A stall is data.** If the path breaks for you while testing it, write down where and why in the ledger or a probe record before you fix it.

## Where the wider rules live

This repo belongs to Mike Wolf's estate. Its full working rules are in `AGENTS.md` at the root of `eldrgeek/projects-meta`. You need them only for work that reaches beyond this repo (deploys, the VPS, other projects). Codex reads only the `AGENTS.md` files inside the repo it is started in, so anything this repo needs is written here.
