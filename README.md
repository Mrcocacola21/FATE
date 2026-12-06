<p align="center">
  <img src="packages/web/src/assets/backdrops/grimoire.webp" alt="An open grimoire on a candlelit desk" width="100%">
</p>

<p align="center">
  <img src="packages/web/public/android-chrome-192x192.png" alt="FATE sigil" width="96">
</p>

<h1 align="center">FATE</h1>

<p align="center">
  <em>A deterministic, turn-based tactical board game of heroes, dice and hidden intent —<br>
  played in the browser, ruled by an authoritative server.</em>
</p>

<p align="center">
  <a href="https://github.com/Mrcocacola21/FATE/actions/workflows/ci.yml"><img src="https://github.com/Mrcocacola21/FATE/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI / Quality"></a>
  <a href="https://t.me/FATE_Soul_Dev"><img src="https://img.shields.io/badge/devlog-Telegram-26A5E4?logo=telegram&logoColor=white" alt="Developer log on Telegram"></a>
</p>

<p align="center">
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-22-5FA04E?logo=nodedotjs&logoColor=white" alt="Node.js 22"></a>
  <a href="https://fastify.dev/"><img src="https://img.shields.io/badge/Fastify-4-000000?logo=fastify&logoColor=white" alt="Fastify"></a>
  <a href="https://github.com/websockets/ws"><img src="https://img.shields.io/badge/WebSocket-ws-4B32C3" alt="ws"></a>
  <a href="https://www.prisma.io/"><img src="https://img.shields.io/badge/Prisma-6.19-2D3748?logo=prisma&logoColor=white" alt="Prisma"></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL 16"></a>
  <br>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=1A1A1A" alt="React 18"></a>
  <a href="https://vitejs.dev/"><img src="https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white" alt="Vite 5"></a>
  <a href="https://zustand-demo.pmnd.rs/"><img src="https://img.shields.io/badge/Zustand-4-443E38" alt="Zustand"></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS"></a>
  <a href="https://playwright.dev/"><img src="https://img.shields.io/badge/Playwright-e2e-2EAD33?logo=playwright&logoColor=white" alt="Playwright"></a>
  <a href="https://docs.npmjs.com/cli/v10/using-npm/workspaces"><img src="https://img.shields.io/badge/npm-workspaces-CB3837?logo=npm&logoColor=white" alt="npm workspaces"></a>
</p>

<p align="center">
  <a href="#-quick-start">Quick start</a> ·
  <a href="#-heroes">Heroes</a> ·
  <a href="#-architecture">Architecture</a> ·
  <a href="#-testing">Testing</a> ·
  <a href="#-reference">Reference</a> ·
  <a href="https://t.me/FATE_Soul_Dev">Devlog</a>
</p>

---

## ✨ Highlights

|                                        |                                                                                                                                                                   |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🎲 **Deterministic rules engine**      | Every outcome is `(GameState, GameAction, RNG) → state + events`. Randomness enters only through an injected, serializable RNG, so any match replays bit-for-bit. |
| 🛡️ **Authoritative server**            | Clients send intents, never state. The server owns seats, revisions, the RNG and every pending roll; rejected commands never advance the revision.                |
| 🕶️ **Hidden information stays hidden** | Stealth, private rolls and secret choices reach each client only through per-player and spectator projections.                                                    |
| ⚔️ **Three modes, two stakes**         | Standard, Draft and Classic — each Casual or Rated, plus a matchmaking queue and a bot to practise against.                                                       |
| 🏆 **Glicko-2 per mode**               | Independent rating, deviation and volatility for every mode, eight moon-phase rank tiers and a public leaderboard.                                                |
| 🎞️ **Replays & recovery**              | Snapshots plus an append-only action journal rebuild any match — for the replay player and for a server restart mid-game.                                         |
| 🌍 **12 languages**                    | Including Hebrew (RTL); missing translations fail the build's tests.                                                                                              |
| 🕯️ **«Grimoire» presentation**         | Dark-fantasy UI with hero VFX, per-hero sound, animated backdrops, cosmetic frames and a leaf-turning rule book.                                                  |

## 🧙 Heroes

Twenty-nine heroes across seven classes, each with its own passive, active, impulse and phantasm abilities.

<table>
  <tr>
    <th align="left">🏹 Archer</th>
    <td align="center"><img src="packages/web/src/assets/tokens/artemida.webp" width="56" alt=""><br><sub>Artemis</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/grand-kaiser.webp" width="56" alt=""><br><sub>Grand Kaiser</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/jebe.webp" width="56" alt=""><br><sub>Jebe</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/mettaton.png" width="56" alt=""><br><sub>Mettaton</sub></td>
    <td></td>
  </tr>
  <tr>
    <th align="left">🗡️ Assassin</th>
    <td align="center"><img src="packages/web/src/assets/tokens/chikatilo.webp" width="56" alt=""><br><sub>Chikatilo</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/frisk.webp" width="56" alt=""><br><sub>Frisk</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/hassan.webp" width="56" alt=""><br><sub>Hassan-i Sabbah</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/jackRipper.webp" width="56" alt=""><br><sub>Jack the Ripper</sub></td>
    <td></td>
  </tr>
  <tr>
    <th align="left">🪓 Berserker</th>
    <td align="center"><img src="packages/web/src/assets/tokens/grozny.webp" width="56" alt=""><br><sub>Ivan Grozny</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/guts.png" width="56" alt=""><br><sub>Guts</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/kaneki.png" width="56" alt=""><br><sub>Kaneki</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/undyne.png" width="56" alt=""><br><sub>Undyne</sub></td>
    <td></td>
  </tr>
  <tr>
    <th align="left">🛡️ Knight</th>
    <td align="center"><img src="packages/web/src/assets/tokens/asgore.webp" width="56" alt=""><br><sub>Asgore</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/elCidCompeador.webp" width="56" alt=""><br><sub>El Cid</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/griffith.webp" width="56" alt=""><br><sub>Griffith</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/femto.webp" width="56" alt=""><br><sub>Femto</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/zoro.webp" width="56" alt=""><br><sub>Zoro</sub></td>
  </tr>
  <tr>
    <th align="left">🐎 Rider</th>
    <td align="center"><img src="packages/web/src/assets/tokens/donKihote.webp" width="56" alt=""><br><sub>Don Kihote</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/genghisKhan.webp" width="56" alt=""><br><sub>Genghis Khan</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/odin.webp" width="56" alt=""><br><sub>Odin</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/riverPerson.webp" width="56" alt=""><br><sub>River Person</sub></td>
    <td></td>
  </tr>
  <tr>
    <th align="left">🔱 Spearman</th>
    <td align="center"><img src="packages/web/src/assets/tokens/kalladin.webp" width="56" alt=""><br><sub>Kaladin</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/luche.webp" width="56" alt=""><br><sub>Luche</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/papyrus.webp" width="56" alt=""><br><sub>Papyrus</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/vladTepes.webp" width="56" alt=""><br><sub>Vlad III Tepes</sub></td>
    <td></td>
  </tr>
  <tr>
    <th align="left">🃏 Trickster</th>
    <td align="center"><img src="packages/web/src/assets/tokens/duolingo.webp" width="56" alt=""><br><sub>Duolingo</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/lechy.webp" width="56" alt=""><br><sub>Lechy</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/loki.webp" width="56" alt=""><br><sub>Loki</sub></td>
    <td align="center"><img src="packages/web/src/assets/tokens/sans.webp" width="56" alt=""><br><sub>Sans</sub></td>
    <td></td>
  </tr>
</table>

### 🌘 Rank tiers

<table>
  <tr>
    <td align="center"><img src="packages/web/src/assets/ranks/shadow.webp" width="64" alt=""><br><sub><b>Shadow</b><br>&lt; 350</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/crescent.webp" width="64" alt=""><br><sub><b>Crescent</b><br>350</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/half.webp" width="64" alt=""><br><sub><b>Half</b><br>700</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/full.webp" width="64" alt=""><br><sub><b>Full</b><br>1100</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/eclipse.webp" width="64" alt=""><br><sub><b>Eclipse</b><br>1600</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/blackmoon.webp" width="64" alt=""><br><sub><b>Black Moon</b><br>1750</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/nova.webp" width="64" alt=""><br><sub><b>Nova</b><br>1850</sub></td>
    <td align="center"><img src="packages/web/src/assets/ranks/destiny.webp" width="64" alt=""><br><sub><b>Destiny</b><br>2000+</sub></td>
  </tr>
</table>

Every new player starts at Glicko-2 **1500 — Full Moon**. Details: [Canonical Rank Tiers](#canonical-rank-tiers).

## 🏛️ Architecture

```mermaid
flowchart LR
  subgraph Browser["🌐 web · Vite + React + Zustand"]
    UI["Battle UI · VFX · SFX"]
  end
  subgraph Server["⚙️ server · Fastify + ws"]
    WS["WebSocket / REST"] --> Q["per-room queue"]
    Q --> Room["GameRoom<br/>(state · RNG · seats · revision)"]
    Room --> Svc["services → repositories"]
  end
  subgraph Rules["📜 rules · pure TypeScript"]
    Apply["applyAction(state, action, rng)"]
    View["makePlayerView / makeSpectatorView"]
  end
  DB[("🐘 PostgreSQL<br/>Match · MatchAction · MatchSnapshot<br/>Users · Ratings")]

  UI -- "GameAction intents" --> WS
  Room -- "apply" --> Apply
  Room -- "project per recipient" --> View
  View -- "filtered state + events" --> UI
  Svc -- "Prisma" --> DB
```

| Package     | Path                                 | Role                                                                                                                            |
| ----------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 📜 `rules`  | [`packages/rules`](packages/rules)   | Deterministic engine: actions, heroes, abilities, pending rolls, per-recipient views. Knows nothing about auth, sockets or SQL. |
| ⚙️ `server` | [`packages/server`](packages/server) | Fastify + `ws` realtime server: rooms, matchmaking, auth, persistence, replay, ratings, OpenAPI.                                |
| 🌐 `web`    | [`packages/web`](packages/web)       | React client: lobby, battle board, replays, profiles, leaderboard, rule book, 12 locales.                                       |

**Ground rules**

- 🎯 The server is authoritative; clients send `GameAction` intents only — client-supplied user ids and seeds are ignored.
- 🙈 Everything a client receives goes through `makePlayerView`, `makeSpectatorView` or `projectEventsForRecipient`.
- ⏳ A `pendingRoll` blocks ordinary actions until its owner resolves it.
- 🔁 Revision _N_ is always the state after accepted action _N_; rejected commands never touch the revision or the log.
- 💾 Realtime lives in the in-memory `GameRoom`; durable history lives in PostgreSQL (`routes / WebSocket → services → repositories → Prisma`).

## 🚀 Quick start

> **Requires** Node 22 and npm. PostgreSQL is optional for local play; it powers accounts, history and ratings.

```bash
# 1. Install — postinstall builds packages/rules/dist
npm install

# 2. (optional) Local PostgreSQL 16
docker compose -f docker-compose.db.yml up -d
npm run -w server prisma:generate
npm run -w server db:migrate:deploy

# 3. Run everything: rules watch + server :3000 + web :5173
npm run dev
```

| Service                 | URL                                                |
| ----------------------- | -------------------------------------------------- |
| 🌐 Web client           | <http://localhost:5173>                            |
| ⚙️ API / WebSocket      | <http://localhost:3000> · `ws://localhost:3000/ws` |
| ❤️ Liveness / readiness | `/health` · `/ready`                               |

> [!NOTE]
> The server does **not** load the root `.env` — export its variables into the process. Use
> [`.env.example`](.env.example) as the checklist and put public Vite overrides in
> `packages/web/.env.local`. Omit unused optional variables instead of exporting empty values.
> The server also waits for `packages/rules/dist/index.js`, so watch-mode startup never races the rules build.
> Avoid running Vite with `--host 0.0.0.0` unless you really need LAN access.

**Two tabs, one room**

1. Open <http://localhost:5173> and sign in.
2. Open `/lobby`, create a named lobby and press **Copy Join Code**.
3. Join as P1 in the first tab.
4. Join as P2 with a second account in a separate browser context — the same account may spectate.

### 🧰 Scripts

| Command                    | What it does                                                |
| -------------------------- | ----------------------------------------------------------- |
| `npm run dev`              | Rules in watch mode, server and web dev servers together    |
| `npm run build`            | Build rules and server, typecheck and bundle web            |
| `npm run lint`             | ESLint across all packages — zero warnings allowed          |
| `npm run typecheck`        | Every package, the replay benchmark and the browser harness |
| `npm run format`           | Prettier over the repository                                |
| `npm run benchmark:replay` | Replay/snapshot benchmark (`:quick`, `:research` presets)   |

## 🧪 Testing

Every layer runs through [`scripts/runTests.mjs`](scripts/runTests.mjs); the [testing guide](docs/testing.md) covers ownership, the guarded PostgreSQL setup and browser smoke.

| Command                    | Covers                                                  | Needs                         |
| -------------------------- | ------------------------------------------------------- | ----------------------------- |
| `npm test`                 | DB-free regression: unit + contract + DB-free WebSocket | —                             |
| `npm run test:rules`       | Rules gameplay and architecture boundaries              | —                             |
| `npm run test:server`      | Server pure helpers and in-memory suites                | —                             |
| `npm run test:web`         | Every web `*.test.ts(x)`                                | —                             |
| `npm run test:unit`        | The three above                                         | —                             |
| `npm run test:contract`    | Fastify inject, API, security, OpenAPI                  | —                             |
| `npm run test:integration` | Contract + real PostgreSQL suites                       | `TEST_DATABASE_URL`           |
| `npm run test:ws`          | Live WebSocket, restart and reconnect                   | `TEST_DATABASE_URL`           |
| `npm run test:e2e`         | A two-player browser journey through to replay          | `TEST_DATABASE_URL`, Chromium |

> [!IMPORTANT]
> Database layers refuse any target that is not a loopback host with a distinct `test` segment in the
> database or schema name. Each run creates and drops its own schema.

### ✅ Continuous integration

Pull requests and pushes to `main` run the required **CI / Quality** check: locked install, Prisma
validation and generation, lint, full typecheck, OpenAPI, rules/server/web tests, PostgreSQL 16
integration, WebSocket and restart tests, the primary browser journey and the complete build. Every
stage must pass, and no production secrets are needed. See [CI commands, database isolation and
branch protection](docs/ci.md); require the **Quality** check in GitHub's branch protection, since the
workflow alone does not enforce it.

## 📚 Documentation

| Topic                                        | Guide                                                                                   |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| Testing layers and the guarded test database | [docs/testing.md](docs/testing.md)                                                      |
| CI pipeline                                  | [docs/ci.md](docs/ci.md)                                                                |
| Production on Vercel + Render + Neon         | [docs/production-deployment.md](docs/production-deployment.md)                          |
| Docker backend                               | [docs/docker-production.md](docs/docker-production.md)                                  |
| Server restart recovery                      | [docs/server-restart-recovery.md](docs/server-restart-recovery.md)                      |
| Per-mode ratings                             | [docs/per-mode-ratings.md](docs/per-mode-ratings.md)                                    |
| Localization                                 | [docs/localization.md](docs/localization.md)                                            |
| OpenAPI and API errors                       | [docs/openapi.md](docs/openapi.md) · [docs/api-errors.md](docs/api-errors.md)           |
| Payments                                     | [docs/payments.md](docs/payments.md)                                                    |
| Observability and audit log                  | [docs/observability.md](docs/observability.md) · [docs/audit-log.md](docs/audit-log.md) |
| Administration                               | [docs/admin-backend.md](docs/admin-backend.md) · [docs/admin-ui.md](docs/admin-ui.md)   |

<sub>`docs/*-report.md` files are historical implementation reports and may be out of date.</sub>

---

# 📖 Reference

The sections below are the per-feature contracts: what each subsystem guarantees, its HTTP and
WebSocket surface, and how to verify it.

<table>
<tr><td valign="top"><b><a href="#-configuration">⚙️ Configuration</a></b><br><a href="#environment-variables-web">Environment Variables (Web)</a><br><a href="#environment-variables-server">Environment Variables (Server)</a></td><td valign="top"><b><a href="#-database--operations">🗄️ Database & operations</a></b><br><a href="#database-development">Database Development</a><br><a href="#deployment">Deployment</a><br><a href="#common-pitfalls">Common Pitfalls</a><br><a href="#quick-verify">Quick Verify</a></td><td valign="top"><b><a href="#-accounts--identity">🔐 Accounts & identity</a></b><br><a href="#authentication-backend">Authentication Backend</a><br><a href="#authentication-frontend">Authentication Frontend</a><br><a href="#user-profiles">User Profiles</a><br><a href="#authenticated-multiplayer-identity">Authenticated Multiplayer Identity</a></td></tr>
<tr><td valign="top"><b><a href="#-play--competition">⚔️ Play & competition</a></b><br><a href="#play-and-lobby">Play and Lobby</a><br><a href="#casual--rated-matches">Casual / Rated matches</a><br><a href="#rated-matchmaking-queue">Rated Matchmaking Queue</a><br><a href="#casual-queue-and-matches-against-the-bot">Casual queue and matches against the bot</a><br><a href="#glicko-2-rating">Glicko-2 Rating</a><br><a href="#canonical-rank-tiers">Canonical Rank Tiers</a><br><a href="#leaderboard">Leaderboard</a><br><a href="#player-statistics-backend">Player Statistics Backend</a><br><a href="#player-statistics-ui">Player Statistics UI</a></td><td valign="top"><b><a href="#-matches-journal--replay">💾 Matches, journal & replay</a></b><br><a href="#persistent-match-lifecycle">Persistent Match Lifecycle</a><br><a href="#persistent-action-log">Persistent Action Log</a><br><a href="#deterministic-replay-engine">Deterministic Replay Engine</a><br><a href="#replay-api-and-ui">Replay API and UI</a><br><a href="#match-history">Match History</a><br><a href="#test-room--sandbox">Test Room / Sandbox</a></td><td valign="top"><b><a href="#-realtime--api">📡 Realtime & API</a></b><br><a href="#server-api">Server API</a><br><a href="#websocket">WebSocket</a><br><a href="#assets-figure-arts--tokens">Assets (Figure Arts + Tokens)</a></td></tr>
</table>

# ⚙️ Configuration

## Environment Variables (Web)

The frontend reads these at build time. Production requires both URLs; the bundled app refuses initialization if either is missing:

- `VITE_API_URL` (example: `https://your-render-app.onrender.com`)
- `VITE_WS_URL` (example: `wss://your-render-app.onrender.com/ws`)
- `VITE_ENABLE_TEST_ROOM=true` - shows the Test Room creator when the server also allows it. Local Vite development enables the entry automatically.

`.env.example` contains empty placeholders; local defaults are described in its comments.

## Environment Variables (Server)

- `WEB_ORIGIN` - allowed browser origin for CORS and WebSocket Origin checks, for example `https://your-app.vercel.app`.
- `FATE_DEBUG_TOKEN` - production-only token for debug REST game views/actions/logs. Send it as `X-FATE-DEBUG-TOKEN: <token>`.
- `ENABLE_TEST_ROOMS=true` - enables authoritative Test/Sandbox rooms. Development enables them by default unless explicitly set to `false`; production requires this flag and a matching `FATE_DEBUG_TOKEN` when creating the room.
- `ROOM_TTL_MS` - idle room TTL before cleanup. Default: `86400000` (24 hours).
- `MAX_ROOMS` - maximum in-memory FATE rooms retained. Default: `100`.
- `MAX_LOG_EVENTS` - maximum action log entries retained per room. Default: `5000`.
- `WS_MAX_PAYLOAD_BYTES`, `WS_RATE_LIMIT_WINDOW_MS`, `WS_RATE_LIMIT_MAX_MESSAGES`, `RECONNECT_GRACE_MS`, `LOBBY_RECONNECT_GRACE_MS`, `WS_HEARTBEAT_INTERVAL_MS` - WebSocket payload, rate, and reconnect controls.
- `DATABASE_URL` - runtime PostgreSQL URL (Neon pooled in production).
- `DIRECT_URL` - direct PostgreSQL URL for Prisma migration/CLI operations; equal to the local DB URL in development.
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` - different random keys, each at least 32 UTF-8 bytes.
- `NODE_ENV=production` requires both DB URLs, both JWT keys and exact HTTPS `WEB_ORIGIN` before startup. Development remains lazy; health and Test/Sandbox rooms can run without database/auth config.
- Production Vercel/Render auth uses `AUTH_COOKIE_SAME_SITE=none`; keep `ENABLE_TEST_ROOMS=false`.

Local development keeps debug REST endpoints open when `NODE_ENV !== "production"`. In production, `GET /api/games/:id`, `POST /api/games/:id/actions`, and `GET /api/games/:id/log` require `X-FATE-DEBUG-TOKEN` to match `FATE_DEBUG_TOKEN`. Browser WebSocket connections must use an allowed Origin; missing Origin is accepted for non-browser clients.

# 🗄️ Database & operations

## Database Development

The persistence foundation uses PostgreSQL and Prisma 6.19 inside `packages/server`. Set both
`DATABASE_URL` and `DIRECT_URL` (equal for local development)
in the environment used by Prisma, for example:

```text
postgresql://fate:fate@localhost:5432/fate?schema=public
```

Development startup remains possible without database variables. Database access then fails with a
focused configuration error. Production validates required configuration and probes PostgreSQL
before listening; see [production deployment](docs/production-deployment.md).

For an optional local PostgreSQL 16 instance:

```bash
docker compose -f docker-compose.db.yml up -d
```

From the repository root, use:

```bash
npm run -w server prisma:generate
npm run -w server db:validate
npm run -w server db:migrate:dev -- --name <migration-name>
npm run -w server db:migrate:deploy
npm run -w server db:studio
```

`db:migrate:dev` creates and applies migrations in development. Deployments should use
`db:migrate:deploy` to apply the versioned migrations already committed to the repository.

The optional integration test requires a separately prepared `TEST_DATABASE_URL`. As a safety
guard, it must use a loopback host and a distinct `test` database/schema name segment, and refuse
production mode. Set BOTH `DATABASE_URL` and `DIRECT_URL` to that test target for migrations before
running `npm run -w server test:db`. The normal test suite does not require PostgreSQL.

### Realtime state versus durable records

`GameRoom` remains the authoritative, in-memory operational state used by REST and WebSocket
gameplay. `Match` stores durable match metadata in PostgreSQL. Normal rooms now create matches
and competitors; accepted actions and private versioned checkpoints are persisted. Startup
recovery uses the journal plus compatible checkpoints or exact initial configuration.

The persistence dependency direction is `routes / WebSocket -> services -> repositories -> Prisma`.
Auth HTTP routes and room lifecycle projections use services and repositories; rules and ordinary
gameplay actions remain independent of PostgreSQL. Deleting a match cascades its
participants, actions, and snapshots; participant/action/user references become `NULL` if a user is
removed. Rating history survives match deletion, while its required user relation prevents deleting
an identity that still owns rating history. User-owned profile and current-rating rows cascade with
the user.

## Deployment

Production is **Vercel (`packages/web`) -> Render (`packages/server`) -> Neon PostgreSQL**
(`production` branch, `neondb`, Frankfurt). Follow the [production deployment guide](docs/production-deployment.md)
for the environment contract, first empty-database deployment checklist, existing-schema cases,
auth cookie limitations and smoke tests.

Render runs from the repository root using Node 22:

- Build: `npm ci --include=dev && npm run -w rules build && npm run -w server build`
- Pre-deploy (when available): `npm run -w server db:migrate:deploy && npm run -w server db:migrate:status`
- Start with pre-deploy configured: `npm run -w server start`
- Start when pre-deploy is unavailable: `npm run -w server start:deploy`
- Health Check Path: `/ready`; Render controls `PORT`.

`start:deploy` runs migration deploy and migration status successfully before starting Node.
Failures block startup. Production validates both DB URLs, both JWT keys, exact HTTPS
`WEB_ORIGIN` and existing auth security rules, then checks connectivity before listening.
Runtime Prisma traffic uses pooled `DATABASE_URL`; migration/direct operations use `DIRECT_URL`.
No production credentials belong in source files or frontend settings.

Vercel uses Vite, Root Directory `packages/web`, outside-root workspace sources enabled,
Install Command `cd ../.. && npm ci --include=dev`, Build Command
`cd ../.. && npm run -w rules build && npm run -w web typecheck && npm run -w web build`,
and Output Directory `dist`. Configure only public `VITE_API_URL`, `VITE_WS_URL` and
`VITE_ENABLE_TEST_ROOM=false`. All `VITE_*` values are exposed to browsers.
The general SPA fallback preserves static assets and supports direct URLs/refreshes for
all auth, profile, match and public-history routes.

### Docker backend alternative

The [Docker production guide](docs/docker-production.md) adds a Node 22 backend
image and `compose.yml` with PostgreSQL 16, a one-shot migration job, and the server.
The frontend stays separately deployed; the existing Vercel/Render/Neon flow remains valid.
Copy `.env.production.example` to `.env.production`, fill its placeholders, then run
`docker compose --env-file .env.production up -d --build --wait --wait-timeout 180`.
See the shared [production environment contract](docs/production-environment.md)
and use `/ready` for readiness. PostgreSQL data persists in a named volume;
`down -v` deletes it.

## Common Pitfalls

- `Failed to fetch` in production usually means `VITE_API_URL` points to localhost
- WS connection failures usually mean `VITE_WS_URL` should be `wss://.../ws` in production
- CORS errors usually mean `WEB_ORIGIN` is missing or incorrect on Render

## Quick Verify

- Open the Vercel site, check Network tab: `/rooms` should hit your Render domain
- Confirm WebSocket connects successfully (`wss://<render-host>/ws`)
- Visit `https://<render-host>/health` and see `{ ok: true }` (liveness).
- Visit `https://<render-host>/ready` and require HTTP 200 with `{ ok: true }` (PostgreSQL readiness).

# 🔐 Accounts & identity

## Authentication Backend

Authentication supplies verified User identity for normal FATE player seats. The WebSocket adapter
reuses the HTTP `TokenService`; gameplay resume tokens remain separate from account authentication.

Auth requires PostgreSQL with the committed migrations applied and two independently generated
`JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` keys (each at least 32 UTF-8 bytes). There are no fallback
keys. Generate each with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
Export configuration into the server environment; the server does not automatically load the root
`.env`. Production startup rejects missing/invalid configuration before listening. In development
and request-time checks, missing/invalid auth configuration fails closed with `503 AUTH_UNAVAILABLE`; missing or
unreachable PostgreSQL yields `503 DATABASE_UNAVAILABLE`. Normal player seats require authentication. Normal room creation requires match persistence;
already accepted gameplay continues if PostgreSQL subsequently becomes unavailable.

| Endpoint                  | Request / behavior                                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/register` | `{ email, username, password }`; returns 201, safe user and access credentials; atomically creates User, Profile, default Rating and initial AuthSession. |
| `POST /api/auth/login`    | `{ email, password }`; returns 200, safe user and access credentials; creates a separate session per login.                                               |
| `POST /api/auth/refresh`  | Reads `fate_refresh` cookie; returns 200 with new access credentials and replaces the cookie. No body token.                                              |
| `POST /api/auth/logout`   | Revokes only the cookie's session and clears the cookie; returns 204, including missing/invalid/expired credentials.                                      |
| `GET /api/auth/me`        | `Authorization: Bearer <access token>`; returns `{ user }` after loading the current account.                                                             |

Emails are trimmed and lowercased. Usernames are trimmed, case-sensitive, 3–32 characters and
allow only `A-Z`, `a-z`, `0-9`, `_`, `-`. Passwords are 8–128 characters and are never trimmed.
Passwords use Argon2id with random salts, 64 MiB memory, three passes and one lane. Responses
contain only `id`, `email`, `username`, `displayName`, `avatarUrl`, `createdAt` and access credentials;
passwords, password hashes and session/token hashes are never returned.

Access tokens use HS256 with `sub`, `type=access`, unique `jti`, `iat`, `exp`. Their default lifetime is
900 seconds (`JWT_ACCESS_TTL_SECONDS`). Refresh tokens use a separate HS256 key with `sub`, `sid`,
unique `jti`, `type=refresh`, `iat`, `exp`; default lifetime is 2592000 seconds
(`JWT_REFRESH_TTL_SECONDS`). Each refresh rotates the token and persists only its SHA-256 fingerprint.
Conditional database updates permit exactly one rotation of a credential. Reuse, including concurrent
requests presenting the same old token, rejects the request and revokes that session. Clients must
serialize refresh requests. Rotation preserves the original fixed session expiration; it never slides.
Logout revokes refresh credentials; already issued access tokens remain valid until their short expiry.

The `fate_refresh` cookie is HttpOnly, host-only, scoped to `/api/auth` and expires with the session.
Development uses `Secure=false; SameSite=Lax`; production defaults to `Secure=true; SameSite=None`
for the separate Render/Vercel sites. Override SameSite using `AUTH_COOKIE_SAME_SITE=lax|strict|none`;
`none` requires production HTTPS. Browser privacy settings may still block third-party cookies.
Browser auth requests use `credentials: "include"`.

Each browser also gets a `fate_device` cookie (HttpOnly, same path and SameSite, 400 days) holding a
random id; the server stores its SHA-256 per account in `UserDevice`. With `ACCOUNT_EMAIL_ENABLED=true`
a correct password from a browser not trusted for the account returns `{ verification }` instead of
credentials and emails a six-digit code plus a link (`POST /api/auth/login/verify`,
`/login/verify-link`); the code works only with the same device cookie. Password reset is
`POST /api/auth/password/forgot` (always 204) and `/password/reset`, which revokes every session.
`GET /api/auth/devices`, `DELETE /api/auth/devices/:id` and `POST /api/auth/sessions/revoke-all`
back the account settings. Sessions from before device tracking trust their browser on the next
refresh. Sign-up then answers `{ emailVerification }`: the account stays unverified, and cannot
sign in, until the emailed code is sent to `POST /api/auth/register/verify` (new code:
`/register/resend`). Details and limits: `docs/production-deployment.md`.

Auth CORS grants credentials only to the exact configured `WEB_ORIGIN` (development defaults to
`http://localhost:5173`). All auth POST endpoints independently reject an untrusted Origin with
`403 FORBIDDEN_ORIGIN`; CORS alone is not the CSRF defense. Originless CLI/native clients are
intentionally supported, while originless requests declaring `Sec-Fetch-Site: cross-site` are rejected.
Existing gameplay CORS and WebSocket Origin policies retain their behavior. Auth responses use
`Cache-Control: no-store`. Process-local rate limits per IP/endpoint are 5 registrations, 10 logins
and 30 refresh requests per minute; excess requests receive `429 RATE_LIMITED`.

Auth errors consistently use `{ "error": { "code": "...", "message": "..." } }`:
`INVALID_REQUEST` (400), `UNAUTHORIZED`, `INVALID_CREDENTIALS`, `INVALID_REFRESH_TOKEN` (401),
`FORBIDDEN_ORIGIN` (403), `EMAIL_ALREADY_REGISTERED`, `USERNAME_ALREADY_TAKEN` (409),
`RATE_LIMITED` (429), `INTERNAL_ERROR` (500), `DATABASE_UNAVAILABLE`, `AUTH_UNAVAILABLE` (503).
Unknown email, wrong password and passwordless accounts share the same credentials error.

The regular `npm run test` suite includes password/JWT helpers and HTTP security checks without a
database. Run the lifecycle integration tests against a separately provisioned PostgreSQL test
database or schema with a `test` name segment (for example `fate_auth_test`):

```powershell
$env:TEST_DATABASE_URL = 'postgresql://fate:fate@localhost:5432/fate_auth_test?schema=public'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:DIRECT_URL = $env:TEST_DATABASE_URL
$env:NODE_ENV = 'test'
npm run -w server db:migrate:deploy
npm run -w server test:auth:db
npm run -w server test:db
```

The auth integration suite exercises real HTTP, services, repositories and PostgreSQL, including
concurrent registration/refresh, rollback, expiration, reuse revocation, multiple sessions and logout.
It removes only accounts created by that test run, and never truncates or resets a database.

## Authentication Frontend

`/login` and `/register` provide localized English/Ukrainian forms using the existing FATE styles,
themes and language controls. Registration authenticates the account immediately. `/profile` is the
protected profile page; the former session-only `/account` page redirects to `/profile`.
The Lobby navigation includes minimal account controls (under Settings on mobile).

The auth Zustand store is separate from the game store. Access JWTs live only in runtime memory:
they are never written to localStorage, sessionStorage, IndexedDB, JavaScript cookies, URLs or
history state. The server owns the HttpOnly refresh cookie. On application startup, including F5
and a direct `/profile` visit, one `POST /api/auth/refresh` restores access credentials, then
`GET /api/auth/me` loads the current identity. Protected routes wait for this initialization without
redirecting prematurely. Infrastructure failures show a retryable session state; an expected invalid
refresh session becomes unauthenticated. Gameplay remains available while auth initializes or fails.

The typed auth API client uses the existing `VITE_API_URL`, sends `credentials: "include"` and
parses safe DTOs/errors centrally. Authenticated requests attach the memory access token, refresh
after `401 UNAUTHORIZED` and retry once. Refresh failures clear credentials; ordinary errors and
bootstrap endpoints never trigger refresh recursion. One in-flight refresh is shared within a tab.
Where supported, `navigator.locks` serializes refresh, login, registration and logout cookie mutations
across same-origin tabs. Browsers without Web Locks retain single-tab single-flight behavior.

Logout calls the backend and clears local identity immediately, including network failures. A failed
server logout displays a retry message: because JavaScript cannot clear the HttpOnly cookie, server
revocation must succeed to guarantee that a later reload cannot restore that session. Late responses
from previous auth operations cannot undo a local logout. Safe internal `returnTo` paths restore the
intended destination after sign-in; external/protocol-relative destinations are rejected.

`packages/web/vercel.json` provides SPA rewrites for direct auth-page visits. Other static hosts must
serve the frontend entry point for `/login`, `/register`, `/account`, `/profile` and `/users/:username`. Production retains the existing
Render/Vercel cookie and exact WEB_ORIGIN setup documented above; no additional backend URL variable
is needed. WebSocket transport and resume tokens remain distinct from account authentication;
normal P1/P2 ownership is bound to verified User identity.

## User Profiles

Profiles persist in PostgreSQL through `profileRoutes -> ProfileService -> ProfileRepository -> Prisma`.
Registration already creates exactly one Profile atomically with the User and session. Legacy imports
and fixtures that create users without profiles must supply their own profile explicitly; profile requests
return `404 USER_NOT_FOUND` for a missing profile instead of silently creating one.

| Endpoint                   | Access and behavior                                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/profile`         | Bearer access token required; returns `{ profile }` for the verified token's owner.                                                  |
| `PATCH /api/profile`       | Bearer access token required; updates only supplied editable fields and returns `{ profile }`.                                       |
| `GET /api/users/:username` | Public; returns `{ profile }` containing only `id`, `username`, `displayName`, `avatarUrl`, `createdAt`. Unknown handles return 404. |

Own profiles additionally contain `email`, `preferredLanguage`, `preferredTheme`, `updatedAt`.
Neither representation exposes credentials or sessions. The member-since date is always `User.createdAt`;
`updatedAt` describes the profile. Email is visible only on the owner's `/profile` and cannot be edited.
`/users/:username` is public and supports direct navigation/reload through the committed Vercel rewrites.

Editable fields are `username`, `displayName`, `avatarUrl`, `preferredLanguage`, `preferredTheme`.
Username editing uses the registration validator: trimmed, case-sensitive, 3–32 ASCII letters, digits,
underscores or hyphens. The database unique constraint decides concurrent claims; duplicates return
`409 USERNAME_ALREADY_TAKEN`. Keeping one's current username succeeds. Renaming changes the public
URL immediately; no aliases are created for the old handle. Unknown update fields are rejected with
`400 INVALID_REQUEST`. Absent fields are unchanged; explicit `null` or trimmed empty strings clear
display names/avatars. Display names allow Unicode and spaces, up to 64 characters.

Avatars use HTTP/HTTPS URLs up to 2048 characters, with no file uploads/storage. The browser loads them
with `referrerPolicy="no-referrer"`; unsafe legacy URLs and failed images fall back to initials.

Preferences use the existing supported languages (`en`, `uk`) and themes (`light`, `dark`). Migration
`20261002020000_profile_preferences` adds typed fields with safe `en`/`light` defaults to existing rows.
Guests retain local UI preferences and the existing initial system-theme fallback. After authentication,
the profile loads once and persisted preferences take precedence. The profile form and global language/theme
controls save through the profile API before applying the result to existing UI state. LocalStorage remains
a UI preference cache; access tokens remain memory-only. Failed preference saves leave the applied values
unchanged and display an error.

Profile loading/saving uses the existing authenticated client and its single-flight refresh/retry behavior.
Successful edits synchronize the username, display name and avatar in the current auth identity without
new JWTs or signing in again. Profile state is cleared when the account/session changes; late responses
cannot restore a signed-out account. Game runtime stays mounted while visiting profile routes.
Player display names are captured from trusted profiles on seat assignment and frozen at match start.
Match history is implemented in Phase 9, statistics backend in Phase 13, and Profile statistics UI in Phase 14. Rating UI, social features and
credential-management flows remain deferred.

Focused checks (database commands require migrated, isolated `TEST_DATABASE_URL` as described above):

```bash
npm run -w server test:profile
npm run -w server test:profile:db
npm run -w web test:profile
npm run -w web test:profile:e2e
```

The normal `npm run test` includes database-free profile tests. The browser smoke suite now covers
authentication plus profile edits, public privacy/URLs, avatars, persistent preferences, reload and
expired-token recovery, responsive layouts and gameplay connection independence.

Focused tests and a real Chromium smoke scenario are available:

```powershell
npm run -w web test:auth
$env:TEST_DATABASE_URL = 'postgresql://fate:fate@localhost:5432/fate_auth_test?schema=public'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:DIRECT_URL = $env:TEST_DATABASE_URL
$env:NODE_ENV = 'test'
npm run -w server db:migrate:deploy
npm run -w web test:auth:e2e
```

The browser script launches its own backend/Vite processes against the prepared isolated test database.
It uses an installed Edge/Chrome/Chromium executable; optionally set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. `AUTH_TEST_SERVER_PORT` (3103) and `AUTH_TEST_WEB_PORT` (5175)
can change test-only ports. It verifies registration, cookie rotation, `/me`, F5, direct protected visits,
expired access recovery, concurrent tabs, logout/reload, responsive/localized UI and public room creation.
It deletes only its generated test account and stops its child processes. Screenshots are placed under
the ignored `packages/web/test-results/auth` directory. Root `npm run test` now includes the focused
frontend auth tests alongside its existing rules/server suites.

Focused tests and a real Chromium smoke scenario are available:

```powershell
npm run -w web test:auth
$env:TEST_DATABASE_URL = 'postgresql://fate:fate@localhost:5432/fate_auth_test?schema=public'
$env:DATABASE_URL = $env:TEST_DATABASE_URL
$env:DIRECT_URL = $env:TEST_DATABASE_URL
$env:NODE_ENV = 'test'
npm run -w server db:migrate:deploy
npm run -w web test:auth:e2e
```

The browser script launches its own backend/Vite processes against the prepared isolated test database.
It uses an installed Edge/Chrome/Chromium executable; optionally set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. `AUTH_TEST_SERVER_PORT` (3103) and `AUTH_TEST_WEB_PORT` (5175)
can change test-only ports. It verifies registration, cookie rotation, `/me`, F5, direct protected visits,
expired access recovery, concurrent tabs, logout/reload, responsive/localized UI and public room creation.
It deletes only its generated test account and stops its child processes. Screenshots are placed under
the ignored `packages/web/test-results/auth` directory. Root `npm run test` now includes the focused
frontend auth tests alongside its existing rules/server suites.

## Authenticated Multiplayer Identity

| Identifier    | Purpose                                                                   |
| ------------- | ------------------------------------------------------------------------- |
| `User.id`     | Persistent account identity derived from verified access JWT `sub`.       |
| `P1` / `P2`   | Game seat understood by the auth-free rules engine.                       |
| `connId`      | Temporary transport ownership; changes when a socket reconnects.          |
| `resumeToken` | Gameplay continuity secret; never substitutes for account authentication. |

Normal P1/P2 seats require two distinct authenticated accounts. `ConnectionIdentity` contains only
`userId`, `username`, and nullable `displayName`. Room seat identities populate
`MatchParticipant.userId` and the profile-derived `displayNameSnapshot`. Unique `(matchId, seat)`
and `(matchId, userId)` keys protect persistence; legacy null-user rows remain supported. Apply
`20261002040000_authenticated_match_identity` before running this phase. Duplicate legacy non-null
users must be resolved deliberately before migration; the migration does not rewrite historical data.

The browser sends its in-memory JWT only in `joinRoom` or `switchRole` authentication frames.
The server uses the existing access-token verifier, loads the account/profile once at identity
establishment, then retains safe identity fields. Client `userId`, `username`, and `name` cannot
override verified identity. JWTs never enter WebSocket URLs, browser storage, room state, logs or
PostgreSQL. Origin restrictions and player/spectator hidden-state projections are preserved.

Each new player connection needs both a current access JWT and its gameplay resume token.
A different account is rejected with `RESUME_IDENTITY_MISMATCH`, without releasing seat grace.
One account cannot own both seats (`USER_ALREADY_IN_MATCH`). Duplicate connections to the same
seat require the existing resume token; successful resume removes the old connection's authority.
After match start, disconnect/grace expiry clears transport occupancy but retains the owner and
resume token until room cleanup; only that user can restore the seat. Lobby grace expiry releases
the waiting seat. Role changes are locked after draft/start.

JWT and User lookups do not run on moves, attacks, rolls, readiness or other gameplay actions.
Token expiry and HTTP logout leave an established socket usable. On F5/reconnect, the frontend
waits for auth initialization, refreshes through the existing single-flight HTTP session manager
when necessary, then sends JWT plus the stored resume token. Guests attempting to play go to
`/login` with a safe internal return path. Anonymous and authenticated spectators remain supported,
receive the same spectator projection and create no participant rows. Test/Sandbox rooms retain
their existing anonymous developer controls and never persist synthetic participants.

Focused verification (browser/DB checks require migrated, isolated `TEST_DATABASE_URL`):

```bash
npm run -w server test
npm run -w server test:match:db
npm run -w web test:auth
npm run -w web test:multiplayer:e2e
```

# ⚔️ Play & competition

## Play and Lobby

The sidebar separates **Play**, **Lobby**, **Figure Set**, **Match History**, **Leaderboard**
and **Profile**. The existing `/` bookmark remains Play; `/lobby` opens custom games.
Existing live sessions and reconnects still use the shared GameRuntime.

**Play** is a competitive hub: numeric Glicko rating, rating uncertainty, rated-game count,
provisional/qualified identity, and Rated matchmaking as its primary action. Qualification
uses `LEADERBOARD_MIN_RATED_GAMES`, exposed by `GET /api/competitive/config`; the frontend
does not hardcode a qualification threshold. `RankEmblem` renders the canonical backend tier
through the approved asset registry, including for provisional players. Rank progress uses
backend metadata and remains separate from leaderboard qualification. Seasons and rewards are deferred.
Queue state replaces the identity panel with server rating/range, game mode, elapsed time
and cancellation; Match Found announces You vs opponent and enters the assigned game.

**Lobby** contains manual Casual/Rated creation, an optional lobby name, actual game-mode
selection, Join by Code, and waiting/in-progress browsers with status/type filters. Cards
show human participant names, host, spectator count and Join/Spectate. The list refreshes
every ten seconds or on request. Active Casual/Rated games support the existing spectator
projection. Matchmade games also appear; their seats remain permanently reserved, and
even their starting cards offer only Spectate. Matchmade ready/start controls retain the
existing normal gameplay flow.

Names are trimmed, 1–60 characters, accept Unicode/Cyrillic, reject control characters,
and render as escaped text. Omitted names use a display-name-based fallback for WS hosts
or `FATE Lobby` when no host profile is available. Names need not be unique. The server
stores `lobbyName` on GameRoom and in the existing `Match.initialConfig` JSON, with a
backward-compatible optional schema field. Refresh/reconnect/list updates preserve it;
startup recovery now restores this metadata alongside the existing live Match. No database migration
or ID migration is required. Internal room/match/user IDs retain their routing and
ownership roles. Normal cards and game headings hide them; Copy Join Code reveals only
the existing room identifier, never private seat/resume/auth tokens.

Authenticated names prefer trusted displayName, then username. Occupied anonymous
sandbox slots display Guest, and vacant slots display Waiting for player. Normal Casual
competitor seats still require authentication, matching the existing server policy.
Debug screens retain their capability-gated technical information.

### Manual Rated start protection

Manual Rated games may start only when two distinct authenticated users occupy ready
seats and `abs(P1.rating - P2.rating) <= MATCHMAKING_MAX_RATING_RANGE`. The inclusive
boundary is intentional: 1800 vs 1400 is allowed at 400; 1800 vs 1350 is rejected.

`createMatchmakingService` passes its **same typed MatchmakingConfig instance**
(`matchmaking.config.maxRange`, parsed in `matchmaking/config.ts`) to MatchLifecycle.
There is no separate manual maximum. `RatingService.getPlayerRatings` reads canonical
`Rating` rows in one batched query for discovery, using `INITIAL_RATING.rating` (1500)
for authenticated users without a row. Server metadata exposes only ratings, difference,
maximum, eligibility and a reason; it does not expose volatility or private identities.

At every manual start attempt, MatchLifecycle reloads current ratings after participant
synchronization and before applying/journaling the start action. The WS draft transition
also validates before starting a draft or rebuilding armies. Debug REST and direct
lifecycle callers use the same gate. Discovery metadata is never trusted at start.
`RATED_RATING_DIFFERENCE_TOO_LARGE` leaves the lobby Rated and intact: no gameplay start,
accepted start event, result, rating history or rating update. Lookup failure also blocks
Rated start. Rejection refreshes WS compatibility metadata; the frontend disables Start
and explains the gap, maximum and explicit Casual alternative.

Casual games ignore rating difference. Automatic matchmaking keeps its dynamic mutual
range (initial → expanding → maximum); manual lobbies use only the absolute maximum.
Successful manual games retain the existing exactly-once Glicko, history, statistics,
leaderboard and deterministic replay pipelines.

Checks: `npm run -w server test:lobby`, `npm run -w web test:shell`,
`npm run -w web test:play-lobby:e2e`, and the guarded local PostgreSQL
`npm run -w server test:match-types:db` include naming, escaping, boundary/stale ratings,
direct WS/action/draft bypass, blocked zero-rating-effects and successful complete games.

### Administration backend and RBAC

The backend supports persistent `USER`, `MODERATOR` and `ADMIN` roles, account blocking,
current database authorization and paginated inspection under `/api/admin/*`.
Moderators can block/unblock USER accounts; admins can additionally moderate MODERATOR
accounts and assign roles. Match/action/snapshot/result/rating inspection is read-only.

Bootstrap an existing unblocked account from a server shell with the configured database:

```powershell
npm run -w server db:migrate:deploy
npm run -w server admin:promote -- existing_username
```

See [administration API, permission matrix and blocking semantics](docs/admin-backend.md)
for filters, pagination, privacy, session/WebSocket behavior and guarded test commands.
The role-gated [Admin UI](docs/admin-ui.md) is available at `/admin` to MODERATOR and
ADMIN accounts. It includes a system overview, server-filtered paginated user/match
lists, account details and per-mode ranks, confirmation-based block/unblock/role
changes, and read-only match/action/snapshot metadata inspection. USER accounts
cannot see the navigation entry or enter the routes. Backend authorization remains
authoritative. The append-only [Audit Log](docs/audit-log.md) is available at
`/admin/audit` exclusively to ADMIN accounts. It records block/unblock, role changes
and unrecoverable system match interruptions atomically with the affected durable state.

Checks: `npm run -w web test:admin`, `npm run -w server test:admin`,
`npm run -w web test:admin:e2e`. Browser tests use isolated local fixtures and do not
moderate real accounts.

### REST validation and errors

REST failures use `{ error: { code, message, details? } }`, with stable codes,
Zod-validated input and safe unexpected-error responses. See the
[API error contract and route audit](docs/api-errors.md) for HTTP statuses,
validation details, pagination limits, auth/refresh behavior and operational exceptions.
Run `npm run -w server test:api-errors` for the focused HTTP contract checks.
The [implementation report](docs/api-validation-implementation-report.md) records
the changes, compatibility decisions and actual verification results.

Backend operations: [logs, health/readiness and metrics](docs/observability.md).

Offline thesis tooling: [replay / snapshot research harness](packages/server/bench/replay-snapshot/README.md).
Run `npm.cmd run benchmark:replay:quick` for deterministic correctness and JSON/CSV measurements.
The harness compares full states, action logs and configurable snapshots without changing production persistence.

## Casual / Rated matches

New rooms default to **Casual**. Choose **Rated** explicitly in Create Match to
play a competitive match whose eligible result affects Glicko-2. This choice is
independent of the existing `gameMode` (`standard`, `classic`, `draft`); both types
use the same rules and the same GameRoom lifecycle.

Casual matches persist their results, actions and snapshots normally, appear in
Match History and support replay. They count toward general career statistics,
but never change Rating (rating, deviation, volatility or ratedGames), create
RatingHistory, or set ratingProcessedAt. They do not affect leaderboard rank,
qualification, rated wins/losses/win rate or last rated activity.

Rated matches require authenticated, distinct competitors. No existing Rating
row or completed placement games are required. Classification is immutable after
creation and visible in the room browser, Join by ID, pre-match screen, game HUD,
history, details and replay header. Eligible completed Rated matches use the
existing atomic, idempotent Glicko-2 processing.

The durable source of truth remains `Match.isRated` (default `false`). API DTOs
expose only `matchType: "CASUAL" | "RATED"`. Historical rows retain their existing
classification; unrated rows stay Casual and are never backfilled into rating.
Phase 17 needs no schema migration or environment flag. Test/debug/Heartbreak
rooms are always Casual and do not create persistent matches; Heartbreak stays
hidden when test rooms are disabled. Requests for Rated test rooms are rejected.

API contracts:

- `POST /rooms` and `POST /api/games`: optional `matchType` (omitted means Casual),
  independent optional `gameMode`; Rated creation requires a verified Bearer token.
- WebSocket `joinRoom` with `mode: "create"`: optional `matchType`; Rated creation
  requires `accessToken`. `mode: "join"` must omit `matchType` because it cannot
  redefine the room's policy.
- `GET /rooms` and public `GET /rooms/:id`: room summaries include `matchType`.
  Join by ID resolves this metadata before enabling Join.
- WebSocket `joinAck` and `roomState.meta`, completed-match history/details and
  replay metadata include `matchType`, derived from authoritative room/DB data.
- Stable classification errors include `INVALID_MATCH_TYPE`,
  `RATED_MATCH_REQUIRES_AUTHENTICATION`, `RATED_MATCH_INVALID_PARTICIPANTS`,
  `RATED_MATCH_SAME_USER` and `MATCH_TYPE_IMMUTABLE`.

Verification: `npm run -w server test:match-types`,
`npm run -w server test:match-types:db` (guarded local TEST_DATABASE_URL), and
`npm run -w web test:match-types:e2e`. Rated matchmaking is described below.
Seasons and a separate placement algorithm remain deferred. Canonical rank-tier UI is described below.

## Rated Matchmaking Queue

Play includes **Find Rated Match**, a game-mode selector, current rating, elapsed waiting
time, the server's current search window and **Cancel search**. Manual creation, joining
and browsing live on `/lobby`; Test/Sandbox rooms remain capability-gated. New and
provisional players can queue; leaderboard qualification is not required.

Only authenticated persistent Users may queue. The server uses `RatingService.getPlayerRating`
(current Glicko-2 rating and RD); missing Rating rows use the canonical **1500 rating / 350 RD**.
Neither request bodies nor frontend timers choose a rating or drive compatibility. `standard`,
`draft` and `classic` are separate queues in the same service; only equal actual game modes pair.
All resulting Matches explicitly persist `isRated=true` (the canonical `RATED` classification).

Defaults, parsed once through typed server configuration:

```dotenv
MATCHMAKING_SERVER_PROCESSES=1
MATCHMAKING_INITIAL_RATING_RANGE=100
MATCHMAKING_RATING_RANGE_STEP=50
MATCHMAKING_RANGE_STEP_SECONDS=15
MATCHMAKING_MAX_RATING_RANGE=400
MATCHMAKING_ACCEPT_SECONDS=20
MATCHMAKING_PENALTY_SECONDS=60,300,900
MATCHMAKING_PENALTY_WINDOW_HOURS=24
RECONNECT_GRACE_MS=300000
```

Ranges must be nonnegative, step and interval positive, maximum at least initial, and values
must fit validated integer bounds. The single periodic matcher ticks every second and is
also scheduled after enqueue. It starts once, uses `unref()`, and drains in-flight creation
before the normal MatchLifecycle shutdown. There are no per-user queue timers.

`range(waitMs) = min(maxRange, initialRange + floor(max(0, waitMs) / stepMs) * rangeStep)`.
Thus 0–14.999s accepts ±100, 15s ±150, 30s ±200, 45s ±250, 60s ±300, 75s ±350 and 90s+
±400. Compatibility is **mutual**: `abs(A.rating-B.rating) <= min(A.range,B.range)`.
The oldest available user is considered first, chooses the smallest compatible rating gap,
then breaks ties by earliest joinedAt and userId. The small-queue scan is O(n²), and performs
no per-candidate DB reads. RD is metadata, not a hidden compatibility formula. No ETA is shown.

### Accepting a found match

A compatible pair is first **offered** (`MATCH_PROPOSED`): both entries leave the pool and each
player has `MATCHMAKING_ACCEPT_SECONDS` to accept. The opponent is not named before both accept.
Only when both accept does the pair go to `MATCHING` and the durable match is created as below
(seats are still assigned at random). If either player declines, cancels the search, or lets the
offer lapse, the offer falls through: a player who had accepted returns to `QUEUED` with their
original `joinedAt` (their range is not reset); a player who had not leaves the queue and gets a
search ban. Bans grow with each miss inside `MATCHMAKING_PENALTY_WINDOW_HOURS` (by default 1, 5,
then 15 minutes for every further miss) and the count resets after a window with no misses. A
banned user sees `NOT_QUEUED` with `penaltyUntil`, and `POST /api/matchmaking/queue` rejects with
`MATCHMAKING_PENALTY`. Signing out or a blocked account drops the offer without a ban.
`MATCHMAKING_ACCEPT_SECONDS=0` restores immediate pairing. Bans are process-local, like the queue.

A matched room needs no ready-up: as soon as both reserved players have taken their seats, the
server readies both and starts the draft (Draft mode) or the game. These ready and start commands
go through the normal command path and journal, so replay and ratings see an ordinary match.

### HTTP and WebSocket contract

All HTTP endpoints require `Authorization: Bearer <access token>`, return `Cache-Control:
no-store`, and have a 60-requests/minute limit. POST is strict and rejects rating/RD/extra fields.

| Method | Endpoint                   | Body / result                                                                                                        |
| ------ | -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/matchmaking/queue`   | `{ "gameMode": "standard" }`; idempotent current status                                                              |
| GET    | `/api/matchmaking/queue`   | Current user's queue or established assignment                                                                       |
| DELETE | `/api/matchmaking/queue`   | Cancel if QUEUED; counts as declining if PROPOSED; harmless when absent; claim/result wins if already MATCHING/FOUND |
| POST   | `/api/matchmaking/accept`  | Accept the offered match; harmless when nothing is offered                                                           |
| POST   | `/api/matchmaking/decline` | Decline the offered match (search ban); harmless when nothing is offered                                             |

The existing `/ws` game connection sends `{type:"matchmakingSubscribe",accessToken,requestId}`.
The server authenticates the persistent account, registers this connection for user-based delivery,
and acknowledges `{type:"matchmakingSubscribed",requestId}`. Subscribe precedes HTTP join so a
connected delivery route exists. `{type:"matchmakingUnsubscribe"}` cancels unclaimed queue state
and removes that connection's routing; ordinary socket close uses reconnect grace instead.
No additional matchmaking WebSocket is opened.

Server notifications have `{type:"matchmakingStatus"|"matchmakingFound",revision,status}`.
Revision is monotonically increasing within this process; clients reset their revision gate when
rebinding and ignore older events, old-account delivery and HTTP responses superseded by events.
HTTP status responses also include `revision`, so a confirmed cancellation rejects older queued
events even when HTTP delivery overtakes the WebSocket stream.

```json
{
  "type": "matchmakingStatus",
  "revision": 17,
  "status": {
    "status": "QUEUED",
    "joinedAt": "2026-10-03T10:00:00.000Z",
    "waitMs": 30000,
    "rating": 1512,
    "currentRange": 200,
    "gameMode": "classic",
    "available": true
  }
}
```

```json
{
  "type": "matchmakingFound",
  "revision": 19,
  "status": {
    "status": "MATCH_FOUND",
    "matchId": "persistent-match-id",
    "roomId": "runtime-room-id",
    "seat": "P1",
    "gameMode": "classic",
    "matchType": "RATED",
    "opponent": { "displayName": "Opponent" }
  }
}
```

Statuses are `NOT_QUEUED` (with `penaltyUntil` during a search ban), `QUEUED`, `MATCH_PROPOSED`
(with `expiresAt`, `acceptMs`, `accepted` and `opponentAccepted`), `MATCHING` (both accepted,
durable creation/retry pending) and `MATCH_FOUND`. P1/P2 receive the same matchId/roomId with opposite seats. Only the opponent's
public display-name snapshot is included, never email, credentials or rating internals.
Stable errors include `AUTH_REQUIRED`, `UNAUTHORIZED` (expired/invalid HTTP token),
`MATCHMAKING_INVALID_REQUEST`, `MATCHMAKING_CONNECTION_REQUIRED`, `MATCHMAKING_ALREADY_IN_MATCH`,
`MATCHMAKING_IN_QUEUE`, `MATCHMAKING_CANCELLED`, `MATCHMAKING_UNAVAILABLE` and `RATE_LIMITED`.

### Identity, claims and recovery policy

A Map keyed by userId enforces one active entry. In-flight joins are coalesced, repeated joins
preserve joinedAt, mode and expansion progress, and joining after a successful result returns
that same result while its room is usable. Multiple tabs receive the same assignment.
Normal competitor seats and in-flight competitor mutations block queue eligibility. Creating
or joining another normal competitor flow while queued is rejected: cancel search first.
Spectators and Test/Sandbox activity do not block queue eligibility.

Pair selection transitions **both** entries to MATCHING synchronously before any await; concurrent
ticks share one tracked pass. Cancellation before claim removes the entry; cancellation after
claim returns MATCHING or MATCH_FOUND without cancelling the durable match. Seat assignment
is randomly swapped using server crypto, independently of the normal game seed.

MatchLifecycle stages a normal GameRoom privately. The existing MatchService/MatchRepository
creation path atomically writes a WAITING Rated Match **and both MatchParticipants**, including
User IDs and display-name snapshots. It publishes the normal room only after this succeeds,
then emits Match Found. Immutable user-ID reservations protect both seats before either client
joins, after explicit leave and after reconnect grace expires. The room browser reports both
seats occupied/reserved; spectators follow existing policy. Matched users resume their own
reserved seat using verified account identity; only one transport per seat controls gameplay,
so a later same-account tab can replace the prior connection. Selected game mode is locked.
Ready/start, draft, actions, snapshots, results, replay, Glicko processing and leaderboard all use
the existing normal implementations. There is no matchmaking-specific rating or gameplay path.

A known transaction rollback plus a successful absent-row lookup, with no earlier uncertain try, restores both users to
QUEUED with their original joinedAt. An uncertain failure (including a possible late commit) keeps
both claims and retries the **same roomId, seed and participants**. A lookup alone never proves an
uncertain transaction rolled back. Uncertainty persists across retries: even a later known rollback
cannot release an earlier unresolved attempt. No Match Found is sent until the room is usable. Committed
Matches remain durable even if delivery fails; GET/re-subscription redelivers the same assignment.

All currently authenticated user connections receive events. When the last disconnects, the
entry becomes unavailable for new pairing but retains joinedAt for LOBBY_RECONNECT_GRACE_MS (45s by
default). Rebinding restores availability; grace expiry removes an unclaimed entry using the
single tick. Refresh restores state with subscription plus GET. Logout cancels unclaimed queue
state through the server's refresh-session logout flow and frontend unsubscribe; an existing claim
still wins. A waiting/active matched reservation remains owned until its normal room lifecycle
ends or cleans up; it cannot be reused to enter a conflicting match.

### Deployment boundary and deferred scope

**Matchmaking is process-local, not distributed. Run exactly one active Node server accepting
matchmaking clients.** Current room/runtime storage also uses process-local registries. Do not
scale this service horizontally, run Node cluster/PM2 workers, or overlap active matchmaking
processes during deployment. `MATCHMAKING_SERVER_PROCESSES` accepts only `1`; deployment must
actually enforce this topology. It is a configuration assertion, not a distributed lock.

Queued users and cached runtime assignments are lost on server restart. Persistent Matches,
participants, journals and ratings remain durable; active matches now recover through
[Server restart recovery](docs/server-restart-recovery.md). Waiting lobbies are neutrally cancelled.
Redis, durable queue recovery, durable dodge penalties, ETA/metrics,
parties/teams, regions/latency and bot fallback are deliberately deferred.

Run `npm run -w server test:matchmaking`, `npm run -w web test:matchmaking` and the guarded local
`npm run -w server test:matchmaking:db`. The real-browser test is
`npm run -w web test:matchmaking:e2e`; it requires an isolated loopback TEST_DATABASE_URL and
Chromium/Edge, and preserves desktop/tablet/mobile screenshots under
`packages/web/test-results/matchmaking/`. Never run these database tests against production Neon.

## Casual queue and matches against the bot

The Play page offers three ways to start a battle, each with the Standard / Draft / Classic
selector: **Rated** (the queue above), **Casual** and **Versus bot**.

### Casual queue

`POST /api/matchmaking/queue` takes an optional `matchType` (`RATED` by default, so older clients
keep searching Rated). Casual entries live in the same `MatchmakingService` but only ever pair with
Casual entries of the same game mode. They pair by the mode's rating too, with a window twice as
wide as the Rated one, and after `MATCHMAKING_CASUAL_OPEN_SECONDS` (default 30) any free Casual
player is accepted. A found pair is offered and accepted exactly like a Rated one. A missed or
declined Casual offer pauses **Casual** search only, on its own milder ladder
(`MATCHMAKING_CASUAL_PENALTY_SECONDS`, default `30,150,450`); the status reports it as
`casualPenaltyUntil`, separate from the Rated `penaltyUntil`. Every queue status and
`MATCH_FOUND` carries `matchType`. The match is persisted with `isRated=false`, so it never touches
ratings, rated-game counts or calibration.

### Versus bot

`POST /api/bot-matches` with `{ difficulty, gameMode }` (`apprentice`, `sorcerer` or `archmage`)
creates a Casual room whose other seat is the server bot, reserves the player's seat (P1 or P2 at
random) and returns `{ roomId, matchId, seat, gameMode, difficulty, matchType: "CASUAL" }`. The
same competitor guard as the queue applies: a player who is searching or already seated gets 409.
The match starts by itself as soon as the player joins the seat over WebSocket; `roomState.meta.bot`
names the bot's seat and difficulty, and clients show the localized difficulty as its name.

The bot is a player, not a rule exception:

- It decides only from `makePlayerView(state, botSeat)`, the projection a player in its seat gets.
  Hidden enemies are absent for it as for anyone; a unit test proves its decisions do not change
  when a hidden enemy moves.
- It sends the same commands a client sends (`GameAction`s, draft choices, bans and picks) through
  the room queue, the seat checks, `lifecycle.applyAction` and the journal. A refused command does
  not advance the revision; the bot then tries its next option, and concedes (`forfeitMatch`,
  `surrender`) if nothing it can send is accepted.
- Its randomness is the server's own (`crypto`), never the match RNG. Its choices are journaled as
  ordinary commands, so replay and restart recovery never run the bot.
- Difficulty is the quality of decisions: the apprentice often picks a weaker option and rarely uses
  abilities; the sorcerer looks one step ahead inside a figure's activation and focuses wounded or
  valuable targets; the archmage also weighs the danger of ending next to visible enemies. Every
  bot names the plain rule in the Draft. `BOT_STEP_DELAY_MS` fixes the pause between its commands
  (default 450–1100 ms).

Bot matches are kept: `Match.botDifficulty` records the difficulty, and the bot's participant and
journal rows have no user (`userId`/`actorUserId` null). They appear in the player's history and
match details with `bot` set, and replays work as for any match. They never change ratings and are
left out of player statistics. Leaving or not returning concedes the match to the bot. After a
restart, an unfinished bot match is reconstructed like any other; the bot takes its seat back at
once and only the player has a window to return.

## Glicko-2 Rating

The backend implements [Mark Glickman's official revised Glicko-2 algorithm](https://glicko.net/glicko/glicko2.pdf)
directly, without a third-party rating package. Its pure module lives in
`packages/server/src/rating/{glicko2,types,constants}.ts` and imports no database, transport or match code.
External rating/RD convert to internal mu/phi using scale `173.7178`; volatility is updated using the
official bracketed Illinois iteration, then the rating/RD return to the external scale. Both bracket
search and iteration have a defensive limit of 100; invalid/non-finite input or non-convergence throws
`Glicko2Error` before any transaction can commit. No arbitrary rating/RD/volatility clamps are applied.

Canonical new-player state is **rating 1500, ratingDeviation 350, volatility 0.06, ratedGames 0**.
Algorithm options default to **tau 0.5, epsilon 0.000001** in `rating/constants.ts`. Trusted server code
can configure tau/options through the third `RatingService` constructor argument; HTTP clients cannot.
Existing registration still creates `Rating` atomically. Older users without a row read synthesized
defaults; their first eligible game creates the row inside the rating transaction. Public reads never
materialize rows or repair ratings. PostgreSQL double precision stores full values; no destructive rounding.

FATE deliberately treats **one completed rated match as one rating period with one opponent**.
There is no time-based inactivity inflation or background inactivity job. The pure algorithm supports
an empty mathematical period, but the application never invokes it on elapsed time. This online product
decision differs from the multi-game periods recommended by the specification.

`Match.isRated` defaults to **false**, including all existing rows. Current room creation remains casual;
trusted `MatchService.createWaitingMatch` callers may explicitly designate a new match with `isRated: true`.
No Rated/Casual selector or client-controlled opt-in exists yet. Historical matches are never automatically
backfilled. The one canonical `eligibleRatingPlayers` function requires an explicitly rated `FINISHED`
match, a supported `standard`/`classic`/`draft` mode, a durable completion date/revision and exactly two
distinct registered P1/P2 participants. Guests, self-play, missing seats, unknown/debug/sandbox modes,
cancelled and unfinished matches cannot affect rating. Heartbreak/test rooms never create a persistent
Match and are excluded at every lifecycle boundary. Win/loss outcomes must agree with canonical winner
and loser seats/user IDs. The existing real `chessMutualKingDefeat` draw supports score 0.5 for each player;
normal WIN/LOSS scores are 1/0. Corrupt competitive results fail without rating mutation.

Persistence reuses the existing **`Rating`** model (the PlayerRating equivalent) and **`RatingHistory`**.
History adds opponent user ID, participant-relative result and `ratedGameNumber`, together with existing
before/after rating, RD, volatility and processing timestamp. New histories populate all these fields;
nullable additions preserve foundation-era records without inventing data. Existing unique
`(userId, matchId)` ensures at most one history per player/match; new unique `(userId, ratedGameNumber)`
captures a durable per-player processing order even when timestamps tie. History is append-only in
application code. Existing deletion semantics remain: owner User deletion is restricted by history;
Match/opponent deletion nulls its reference and preserves the audit. Current Rating/Profile rows keep
their existing cascade policy. Existing rating-descending and user/date indexes are reused.

`MatchService.finalizeMatch` first commits canonical results after the action/snapshot journal barrier,
then invokes `RatingService.processRatedMatch`. That separate **Serializable** transaction:

1. Locks/loads Match, checks eligibility, marker and history consistency.
2. Locks both registered User rows in sorted ID order (also protecting missing-row initialization).
3. Obtains both pre-match rating states and computes **both** new states from those original values.
4. Updates both ratings and increments each `ratedGames` once, inserts both immutable histories,
   and sets `Match.ratingProcessedAt` to the same processing timestamp.

All rating writes commit together or all roll back. Concurrent duplicates return a clean
`alreadyProcessed: true` with exactly two histories and one logical effect. A processed marker with
missing/inconsistent histories raises a domain error. Serializable isolation plus User locks prevents
lost updates across different matches sharing players, including concurrent first games. Actual successful
serialization order is persisted in `ratedGameNumber`; it is processing order, not gameplay finish order.
Delayed recovery uses the current committed rating and appends a new period, without rewriting history.
Prisma `P2034` and raw-query `P2010` carrying only PostgreSQL SQLSTATE `40001`/`40P01` are retried with
25/50/75/100 ms backoff, at most five attempts. Domain/math/integrity errors are not retried by this service.
Logs include safe match ID, semantic outcome, alreadyProcessed and retry count, never User objects/credentials.

If rating fails after completion, the durable Match stays `FINISHED` with `ratingProcessedAt = null`.
The existing bounded lifecycle retries and drain include rating. After process restart, trusted tooling
can call **`processRatedMatch(matchId)`** using only persisted data, or retry canonical finalization.
Startup now scans FINISHED Rated matches with ratingProcessedAt=null and invokes this same
idempotent processor. There is no full background worker, repair HTTP endpoint or historical backfill.
The pending-match index `(isRated, status, ratingProcessedAt)` supports the startup repair scan.

Public competitive data follows existing public profile/statistics policy:

| Endpoint                                            | Contract                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/users/:id/rating`                         | `{userId, rating, ratingDeviation, volatility, ratedGames, rankTier, rankProgress}`; defaults for a valid unrated user.                                             |
| `GET /api/users/:id/rating/history?page=1&limit=20` | Safe before/after history DTOs, opponent/result, period number, ISO processing date and derived `ratingDelta`; `{items, pagination:{page,limit,total,totalPages}}`. |

History returns newest processed periods first, with timestamp/ID fallbacks for unnumbered legacy rows.
Default page/limit are 1/20; limit cap is 100. Pagination count/items share a RepeatableRead snapshot.
Both endpoints validate UUIDs and use `Cache-Control: no-store`; missing users return 404, invalid
query/UUID returns 400, infrastructure/internal failures are sanitized. No private User, match state,
email, auth session or credentials are returned. Match details, statistics and replay reads never process rating.
There is no writable rating endpoint, reset/editor, client-side rating calculation or rating-history chart.
The read-only Leaderboard and derived canonical major ranks are described below.

Apply new incremental migration **`20261003010000_glicko2_rating`** using `prisma migrate deploy`.
Prior production migrations are unchanged; production Render/Neon deployment is a separate operation.
For verification, first set both DATABASE_URL and DIRECT_URL to a guarded local TEST_DATABASE_URL,
apply the full migration chain to a clean local test DB and check migration status. Never reset/push production.

```bash
npm run -w server test:rating
npm run -w server test:rating:db
```

The reference calculation yields `1464.0506705393013 / RD 151.51652412385727 / sigma 0.059995984286488495`.
The publication rounds intermediates and reports approximately `1464.06 / 151.52 / 0.05999`; tests use
tolerances plus tighter full-precision regression assertions. Tests cover WIN/LOSS/DRAW, uncertainty,
numeric validation, convergence limits, rollback at the final write, same-match concurrency, shared-player
concurrency and lazy initialization across independent clients, coherent history, eligibility, crash repair,
real lifecycle journal/drain/retry, public pagination, read-only GET operations and audit constraints.
See [the Phase 12 implementation report](docs/phase12-implementation-report.md) for contracts and verification.

## Canonical Rank Tiers

`packages/server/src/rating/rankTiers.ts` is the single backend definition for exactly eight major tiers:

| Tier       | Precise rating interval |
| ---------- | ----------------------- |
| SHADOW     | rating < 350            |
| CRESCENT   | 350 ≤ rating < 700      |
| HALF       | 700 ≤ rating < 1100     |
| FULL       | 1100 ≤ rating < 1600    |
| ECLIPSE    | 1600 ≤ rating < 1750    |
| BLACK_MOON | 1750 ≤ rating < 1850    |
| NOVA       | 1850 ≤ rating < 2000    |
| DESTINY    | rating ≥ 2000           |

Boundaries operate on precise floating-point rating, without rounding. The unchanged initial
Glicko rating **1500 maps to Full**, including before leaderboard qualification. **2000 begins Destiny**;
Destiny is the maximum major tier but does **not** cap numerical rating. Invalid non-finite
ratings throw a controlled domain error. Tiers and image paths are never persisted; no new migration.

Rating reads return `rankTier` and `rankProgress` (`currentMin`, `nextTier`, `nextRating`,
`ratingToNext`, `progress`, `isMaxRank`). Finite-tier progress is
`(rating - currentMin) / (nextRating - currentMin)`, clamped to 0..1. Shadow has no invented lower
bound and returns null percentage plus distance to Crescent. Destiny returns null next tier,
threshold and percentage, zero distance, and `isMaxRank: true`. Leaderboard items return the same
derived `rankTier`; sorting, placement and matchmaking continue using precise numeric rating.

Play uses server progress; leaderboard and own/public Profile reuse `RankEmblem`. Provisional status
is independent from tier and never hides the actual medal. Integer ratings are displayed with
**Math.floor** in Play, profile, leaderboard and queue rating; e.g. Nova at 1999.7 displays 1999.
Distance to the next tier uses **Math.ceil**, so a remaining 0.3 displays 1 rather than 0.
Neither display operation changes stored rating or backend progress.

Verification: `npm run -w server test:ranks`, `npm run -w web test:ranks`,
`npm run -w web test:ranks:e2e`, and existing rating/leaderboard/profile/Play tests.
Divisions, promotion/demotion animation, seasonal ranks and rewards are deferred.

## Leaderboard

Public `GET /api/leaderboard` and `/leaderboard` expose competitive standings through
`leaderboardRoutes -> LeaderboardService -> LeaderboardRepository -> PostgreSQL/Prisma`.
The sidebar includes Leaderboard with its active state; public profiles are linked at `/users/:username`.
Existing Vercel SPA rewrites support direct navigation and refresh.

The current PlayerRating equivalent is **`Rating`**. Its precise persisted rating, ratingDeviation and
ratedGames are authoritative. Reads never recalculate Glicko-2, increase RD, recover matches or write history.
The UI rounds rating/RD for display, labels RD **Uncertainty**, and explains that lower values mean a more
established rating. Volatility remains internal to this page.

Qualification uses **`LEADERBOARD_MIN_RATED_GAMES`**, default **5**; the optional non-secret environment
override must be an integer from 1 through 2147483647. Configuration is validated at startup. RD is not
an additional qualification threshold. Players with zero rated games are excluded. Players with 1–4
games under the default policy appear in **Provisional**, with raw rating/RD, progress, games remaining
and **`ratingRank: null`**. Qualified players appear in **Ranked**, which is the default list. The response
includes `qualification.minRatedGames`; the frontend never hardcodes the policy threshold.

Leaderboard **games played means `Rating.ratedGames`**. Performance aggregates use durable
`MatchParticipant.outcome` for rated FINISHED matches with a non-null ratingProcessedAt/finishedAt,
a supported standard/classic/draft mode, and a matching numbered successful RatingHistory result.
The processing marker/audit attribution prove successful canonical rating processing; reads do not
revalidate/reprocess historical opponents after deletion. Casual, pending/failed rating processing,
test/debug/sandbox and cancelled matches do not affect performance or qualification. Normal test rooms
never persist these matches. Win rate is **rated wins / ratedGames**, including draws in the denominator.
Last activity is **MAX(Match.finishedAt)**, independent of login/profile/casual activity. Career Statistics
semantics are unchanged and can include casual games.

Rating counters survive Match deletion in the existing schema. If available processed result count
does not equal ratedGames, the row keeps its authoritative rating/games/status/rank and exposes
`performanceAvailable: false` with wins/losses/draws/winRate/lastActivity all null. The UI shows unavailable
performance with an explanation, instead of presenting contradictory numbers. Pending rated completion
before the atomic rating commit affects neither the current counter nor performance. Missing metrics
sort last in both directions.

Canonical competitive order is **rating DESC, ratingDeviation ASC, ratedGames DESC, userId ASC**.
PostgreSQL `ROW_NUMBER()` produces global ordinal ratingRank before requested sorting/pagination.
That rank stays unchanged when viewing ascending rating, games played, win rate or last activity.
All sorts have deterministic secondary keys; only whitelisted Prisma SQL fragments select column/order.
Parameters, qualification, game modes, limit and offset are bound values. Count and rows share a
RepeatableRead snapshot. There are **two SELECT queries** per request, with database aggregation/sorting/
pagination and no per-player queries or full-history transfer to Node. Existing rating, participant,
match-eligibility and history unique indexes suffice at current scale; Phase 16 needs no migration,
materialized view/table, cache, polling, cron or socket.

Query contract (unknown fields and invalid values return the existing **400 INVALID_REQUEST**):

| Parameter | Default   | Supported values                           |
| --------- | --------- | ------------------------------------------ |
| status    | qualified | qualified, provisional                     |
| page      | 1         | positive integer, max 21474836             |
| limit     | 20        | integer 1–100                              |
| sort      | rating    | rating, gamesPlayed, winRate, lastActivity |
| order     | desc      | asc, desc                                  |

Response:

```json
{
  "items": [
    {
      "ratingRank": 12,
      "user": { "id": "uuid", "username": "Tactician", "displayName": "Player", "avatarUrl": null },
      "rating": 1584.72,
      "ratingDeviation": 81.34,
      "ratedGames": 47,
      "wins": 29,
      "losses": 18,
      "draws": 0,
      "winRate": 0.6170212765957447,
      "lastActivity": "2026-10-03T08:00:00.000Z",
      "performanceAvailable": true,
      "status": "QUALIFIED",
      "gamesUntilQualified": 0
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 236, "totalPages": 12 },
  "qualification": { "minRatedGames": 5 }
}
```

Responses are no-store and contain only current public profile identity and competitive data. No
authentication is required. Internal/infrastructure errors are sanitized using existing API conventions.
No email, preferences, tokens, sessions or match payloads are selected.

The responsive interface uses a desktop table and compact cards on tablet/mobile, restrained top-three
rank accents, avatar fallbacks, long-name wrapping, keyboard-accessible tabs and sortable headers,
skeleton loading, both empty states, errors/retry and compact Previous/Page/Next pagination. Filter,
sort/direction/page/limit live in the URL; changing tab/sort resets page 1 and malformed URLs normalize.
English and Ukrainian translations include the server-provided threshold and uncertainty explanation.

```bash
npm run -w server test:leaderboard
npm run -w server test:leaderboard:db
npm run -w web test:leaderboard
npm run -w web test:leaderboard:e2e
```

Database tests require guarded LOCAL TEST PostgreSQL with the full migration chain deployed. Browser
smoke tests use HTTP fixtures and write screenshots to `packages/web/test-results/leaderboard/`.
See [the Phase 16 implementation report](docs/phase16-implementation-report.md) for exact verification.
Full Casual/Rated UX, Matchmaking Queue, seasons, tiers/divisions and advanced filters remain deferred.

```bash
npm run -w server test:replay-api
npm run -w web test:replay
# Existing loopback-only test-database guard; apply existing migrations to isolated test DB first:
npm run -w server test:replay-api:db
npm run -w web test:replay:e2e
```

## Player Statistics Backend

Phase 13 provides public `GET /api/users/:id/statistics`, separate from lightweight profile
and paginated history endpoints. No access token is required, matching public profile/history
policy. Responses contain aggregates only and use `Cache-Control: no-store`. Invalid UUIDs
return `400 INVALID_REQUEST`; an unknown User returns `404 USER_NOT_FOUND`. A real User
without eligible matches receives zero counts, `winRate: 0`, null averages, an empty mode
list and `currentStreak: { type: null, count: 0 }`.

```json
{
  "userId": "00000000-0000-4000-8000-000000000001",
  "overall": {
    "gamesPlayed": 5,
    "wins": 3,
    "losses": 1,
    "draws": 1,
    "winRate": 0.6,
    "averageDurationMs": 2000,
    "durationSampleSize": 4,
    "averageTurns": 17.33,
    "turnCountSampleSize": 3,
    "currentStreak": { "type": "WIN", "count": 2 },
    "longestWinStreak": 2,
    "longestLossStreak": 1
  },
  "byGameMode": [
    {
      "gameMode": "classic",
      "gamesPlayed": 5,
      "wins": 3,
      "losses": 1,
      "draws": 1,
      "winRate": 0.6,
      "averageDurationMs": 2000,
      "durationSampleSize": 4,
      "averageTurns": 17.33,
      "turnCountSampleSize": 3
    }
  ]
}
```

Metric semantics:

- Source is durable `MatchParticipant.userId` joined to `Match.status == FINISHED`.
  Eligible records must have `WIN`, `LOSS` or `DRAW`, a valid `finishedAt`, and a nonempty
  raw `gameMode`. WAITING, IN_PROGRESS and CANCELLED matches are excluded. Creator and
  spectator appearances are not participation; the unique `(matchId, userId)` key prevents
  duplicate games. Test/sandbox rooms never create persisted Matches in the current lifecycle;
  there is no persisted debug-match flag or speculative JSON marker.
- `gamesPlayed = wins + losses + draws`, using participant-relative persisted outcomes,
  exactly the outcome source used by Match History. No fallback to winner names/IDs or
  current profile exists. Legacy finished rows with missing outcomes/completion dates or
  empty mode IDs are excluded from every aggregate and produce a safe count-only diagnostic
  (plus requested user ID); they remain readable through existing Match History.
- `winRate = wins / gamesPlayed` is a numeric fraction in **[0, 1]**, with zero for no games.
  Draws count in the denominator. Rules currently permit `chessMutualKingDefeat` draws;
  statistics count persisted DRAW outcomes without simulating rules again.
- `averageDurationMs` averages known nonnegative integer persisted durations, including real
  zero values. Missing/invalid samples are excluded, never converted to zero. Millisecond
  averages retain numeric precision, including fractional milliseconds.
- `averageTurns` averages known positive integer `Match.turnCount` values, rounded to two
  decimals. Current result extraction persists battle turns including the terminal turn;
  it uses the terminal turn stamp or the mutual-king-defeat turn counter. Neither
  `finalRevision` nor action count is a turn count. Both averages are null without samples;
  `durationSampleSize` and `turnCountSampleSize` expose partial coverage.
- Streaks use eligible completed history ordered by `finishedAt ASC, Match.id ASC`.
  `currentStreak` ends at the latest eligible result; consecutive draws form a DRAW streak
  and break both win and loss streaks. Longest streaks count consecutive wins/losses.
  Excluded legacy records do not participate in or break an eligible-history streak.
- `byGameMode` uses stable raw mode IDs with the same counts, rates, averages and sample sizes.
  Groups sort by descending games played, then mode ID ascending. Their games sum to overall
  games; unknown nonempty historical mode IDs remain their own groups without localization.

Architecture is `statisticsRoutes -> PlayerStatisticsService -> StatisticsRepository -> Prisma`,
with pure summary/streak/group helpers in `statistics/playerStatistics.ts`. Each request uses
one ID-only user existence read and one ordered participant query; Prisma batches the lightweight
Match relation read. SELECT count stays bounded as match count grows. No MatchAction, MatchSnapshot,
profile, resultData or private state payload is loaded. Existing participant user indexes and Match
primary/unique keys serve this user-scoped query; no redundant index or schema migration is added.
Computation is on demand, with O(n) projected data and arithmetic at the current project scale.
Statistics have no materialized table, cache or scheduled aggregation. Rating is a separate Phase 15 subsystem; Phase 16 Leaderboard uses its own rated-only query.
Phase 14's Profile statistics UI consumes this endpoint directly.

**Hero/Figure Set statistics are unavailable and `byHero`/`byFigureSet` are omitted.** Participant
`resultData` v1 only preserves remaining units/health; it has no authoritative historical hero or
roster snapshot. Match initialConfig records creation configuration, not participant selections.
Hero information exists in replay setup/action JSON and full private checkpoints, but extracting
and validating selection coverage from that replay infrastructure is deferred. Statistics never
infer historical usage from current Figure Sets, which are client-saved selections sent into live
rooms. No historical hero/loadout backfill or forward schema change is made in this phase.

Focused verification:

```powershell
npm run -w server test:statistics
# Use the guarded, migrated loopback TEST_DATABASE_URL described in Database Foundation.
npm run -w server test:statistics:db
```

The unit/API suite is included in `npm test`. The dedicated PostgreSQL suite covers real
participant queries, relative results, completed-only eligibility, draws, nullable/invalid samples,
zero users, deterministic tied completion dates, legacy exclusions, test-room non-persistence,
profile/result JSON independence, privacy and the same SELECT count for 11 and 100 games.
The [Phase 13 implementation report](docs/phase13-implementation-report.md) records verification.

## Player Statistics UI

Both `/profile` and `/users/:username` present a shared, responsive Player Statistics section
below player identity. Public profiles request the **viewed player's ID** and work without login.
The account page retains editing, preferences, Figure Set and Match History navigation.

- Overview emphasizes win rate and games played, then wins/losses, current result streak,
  average match duration, average turns and longest winning streak. Draws are included when
  present, following the existing domain. Percentages use locale-aware formatting; null
  averages display `—`, and tracked sample counts accompany duration/turn averages.
- Recent performance requests **one page of at most 10** matches from the existing paginated
  Match History API. Recorded completed results appear oldest to newest, with opponent,
  mode, duration and date context, Match Details links and the correct player's full-history link.
  With at least three eligible matches, the line chart shows cumulative wins divided by matches
  played **inside that recent sample** after each match; draws remain in the denominator.
  It is explicitly labeled as recent-sample performance. An expandable list provides the exact
  point values and match context for keyboard, touch and screen-reader users.
- Game-mode performance uses backend `byGameMode` rates in compact horizontal bars, with
  localized canonical mode labels, games played, wins/losses/draws, averages and coverage in text.
  A one-game mode stays visible with its sample size. There are two distinct visualizations;
  small/empty samples do not produce a meaningless recent trend.

The backend remains the source of **all career and per-mode aggregates**. React never derives
those from Match History. `statisticsApi` uses the existing public API client and decodes the
actual Phase 13 DTO; statistics and recent-history requests run independently and concurrently.
Failures are isolated with retry, and responses are scoped to player/refresh/attempt so navigating
between players cannot display stale data. Revisiting/reloading refetches statistics; the own-profile
Refresh control refetches profile, statistics and the recent page.

Zero-match players get a deliberate empty state, with Play available only on the own profile.
Charts and metrics use FATE theme tokens, English/Ukrainian translations, responsive layouts,
visible focus states, text equivalents and reduced-motion support. Custom SVG/CSS uses **no new
dependency**. No database or backend changes are required by this frontend phase.

Historical hero/Figure Set analytics remain hidden because the current API does not expose
reliable `byHero`/`byFigureSet` data or historical coverage. Current Figure Set choices are never
used as historical usage. Hero breakdown can be added only when the backend reliably supplies it.
The Glicko-2 backend is implemented in Phase 15 and the separate Leaderboard in Phase 16. Rating-history visualization is deferred; this Profile statistics UI includes no
rating, rank, percentile, skill score or future-feature placeholder.

```powershell
npm run -w web test:statistics
npm run -w web test:statistics:e2e
```

The focused suite is included in `npm test`. The browser smoke uses local HTTP fixtures without
writing a database and verifies own/public profiles, editing, retry, navigation, refresh, two themes,
both locales, reduced motion and 1920/1366/768/390px viewports. Screenshots and a request log are
saved under `packages/web/test-results/statistics`. It exercises empty, small, established,
partial-average coverage, dominant-mode, long-identity and error states. The browser fixtures do
not replace persisted-data integration tests of the Phase 13 endpoint.
See [the Phase 14 implementation report](docs/phase14-implementation-report.md) for details.

# 💾 Matches, journal & replay

## Persistent Match Lifecycle

`GameRoom` is the short-lived realtime runtime in RAM: GameState, RNG, sockets, seats, resume
tokens, revision and the current action log. Its only durable reference is `matchId: string | null`.
`Match` is the long-lived PostgreSQL record: room correlation, seed, game mode, participants,
lifecycle timestamps and reliable finish metadata. Room IDs and Match IDs are distinct.

Normal room creation through `/rooms`, `/api/games` or WebSocket stages an in-memory room,
creates one WAITING Match, binds `matchId`, then publishes the usable room. A persistence failure
returns HTTP 503 / WebSocket `MATCH_PERSISTENCE_UNAVAILABLE` and leaves no discoverable room.
Test/Sandbox rooms keep `matchId = null` and never write match or participant records.
Normal player seats require verified User identity. Authenticated creation populates `createdById`;
public empty-room creation leaves it null. Client `userId` values are ignored.

Lifecycle transitions:

```text
WAITING -> IN_PROGRESS -> FINISHED
WAITING -> CANCELLED
```

The accepted authoritative `startGame` starts the match when initiative is requested, even though
GameState still reports `lobby` until setup/placement. Starting a draft alone does not start the
match; the accepted start after the final pick does. Rejected starts do not persist a transition.
The start transaction stores the current game mode and freezes the final seat competitors.

P1/P2 participants use the unique `(matchId, seat)` key. Lobby joins, role switches and reconnects
upsert the seat snapshot; reconnects reuse the row. Explicit lobby departure or grace expiry removes
the waiting participant. After start, participant identity and names are immutable and replacement
by a different user is forbidden. Spectators remain runtime only. Names use trusted Profile
`displayName` when non-empty, then `username`. Profile changes do not rewrite match snapshots.

An accepted action changing the authoritative state to `ended` persists the complete result
described in Persistent Match Results below, including authenticated winner/loser identities.
`finalRevision` means the revision **after the accepted
ending action**, equal to `gameOver.endedAtRevision`; later connection metadata does not alter it.

Permanent cleanup/removal cancels an unstarted WAITING room, including inactive TTL/capacity
eviction. A temporary leave/disconnect does not cancel a match. Active initiative/game rooms stay
IN_PROGRESS if removed; cleanup never fabricates FINISHED. Finished matches retain their results.
`/rooms` lists the current runtime map, without querying persistent match history.

Integration is `routes / WebSocket -> MatchLifecycle -> MatchService -> MatchRepository -> Prisma`.
Store/rules actions remain synchronous. Accepted state-changing moves, attacks, abilities, rolls
and turns enqueue durable action records without waiting on inserts; lifecycle transitions and
lobby metadata use the existing persistence services.
The existing per-room command queue serializes runtime changes, persistence and retries; cleanup
protects connected rooms and in-flight commands. PostgreSQL unique keys, conditional transitions
and short parent-lock transactions also arbitrate concurrent repository calls. Repeated start,
finish and cancel calls retain timestamps/results; conflicting terminal results are rejected.

Participant/start/finish/cancel persistence failures log safe room/match/seat identifiers and
preserve accepted runtime state. A small in-memory projection retries every five seconds, in
start-before-finish order, with the original timestamps/result/revision. Reconnect after start
cannot rewrite a failed start snapshot. This retry buffer is process-local: process exit loses
pending work, and shutdown reports outstanding projections. Startup recovery restores only durable work;
see [Server restart recovery](docs/server-restart-recovery.md).

Persistent MatchAction writes, completed results, match history and private GameState checkpoints
are implemented, including completed-match Replay API/UI, derived player statistics and the Phase 15 Glicko-2 backend.
Startup restores active persistent matches using a validated contiguous action journal,
compatible snapshots (or exact initial inputs), and RNG continuation. Acknowledgements remain
asynchronous: a hard crash can roll back actions not yet committed. See
[Server restart recovery](docs/server-restart-recovery.md) for identity, lifecycle and deployment limits.
The result detail endpoint and history APIs/UI read completed durable records.

Verification uses explicit in-memory persistence injection for the normal runtime test suite,
never a production fallback. Real PostgreSQL integration requires a migrated, isolated
`TEST_DATABASE_URL` whose database/schema has a `test` name segment:

```bash
npm run -w server test:match:db
```

### Match Snapshots

Normal persistent rooms save private PostgreSQL checkpoints while `GameRoom` remains the
authoritative runtime. `MATCH_SNAPSHOT_INTERVAL` defaults to **20 revisions**; accepted journaled
revisions divisible by the interval trigger a checkpoint. The setting is an optional, non-secret
Render override, parsed once per lifecycle; invalid values fail configuration. `0` disables periodic
checkpoints but preserves final snapshots. Twenty is an operational default, not a benchmarked optimum.

Snapshot revision **N means state after the accepted revision-N action**, matching `MatchAction.revision`.
For new Phase 11 matches, readiness and mode changes also use the durable journal/queue path,
so accepted revisions are contiguous. Revision zero is before the first accepted command;
the internal creation-time `lobbyInit` has no revision. Older journals can contain gaps and cannot
be assumed replayable. Rejected actions and accepted no-ops without a revision never trigger a snapshot.

The existing `MatchSnapshot` model stores `matchId`, `revision`, `formatVersion`, `state`, `rngState`
and the generated `id`/`createdAt`; its existing unique `(matchId, revision)` index supports exact,
latest and at/before-revision lookups. No schema change, migration or historical backfill is needed.
Format v1 uses the canonical `MATCH_SNAPSHOT_FORMAT_VERSION` constant. `state` is authoritative
GameState domain JSON, including hidden units/knowledge, markers, rule declaration data and pending
rolls/moves/combat. V1 stores `units` as an ordered array and restores the runtime `Record` on load:
JSONB does not preserve object key order, while rules depend on unit iteration order. All other
fields retain their domain JSON representation. `state.events` is explicitly empty: events are presentation history and historical
actions/events belong to `MatchAction`. Optional undefined object properties become absent; undefined
array entries, holes, non-finite numbers, functions, custom instances, Map/Set/Date/BigInt and cycles
fail capture. A detached, recursively frozen copy is captured synchronously before queueing any DB
work, so later room mutations cannot change it. No connection/auth/profile/user identity is copied.

Normal rooms already use the Numerical Recipes uint32 LCG. `rngState` stores
`{ "algorithm": "lcg32-numerical-recipes-v1", "state": <uint32> }`, the exact internal continuation
state; restoring it produces the same next random value, including a valid zero state. It is not
the initial seed or a function closure. Test/debug dice queues and runtime-only rooms are excluded.

The tracked per-match chain writes action N, then snapshot N, before later writes. PostgreSQL
persistence does not add interval-action latency; capture/validation runs synchronously. A terminal
action always captures its final state, including when off interval or interval=0. A terminal action
on an interval uses a single capture. Equivalent duplicate writes succeed without changing the
canonical row or timestamp; different state/RNG/version at the same revision raises
`MATCH_SNAPSHOT_CONFLICT`. Finalization waits for the complete chain, so a successfully persisted
FINISHED match has a snapshot at `Match.finalRevision`. Transient Prisma write errors use the existing
three-attempt bounded retry; permanent conflicts/validation errors stop. A failed checkpoint preserves
ended gameplay, blocks later writes/result publication, and logs identifiers/operation/version only.
Pending writes remain tracked through cleanup and drain on graceful shutdown before Prisma disconnects.
The existing bounded drain can report stalled work; uncompleted in-memory queues are not crash durable.

Internal `MatchSnapshotService` methods `loadSnapshot`, `loadLatestSnapshot` and
`loadLatestSnapshotAtOrBefore` use indexed PostgreSQL queries (`revision DESC`, one row for latest).
Missing snapshots return null, including legacy matches. The loader rejects unsupported versions
with `UNSUPPORTED_SNAPSHOT_VERSION` and malformed payloads with `MATCH_SNAPSHOT_INVALID`; v1 uses
explicit Zod validation of all typed state fields plus JSON validation of extensible domain contexts.
Loaded results contain typed GameState and RNG data. Checkpoints contain hidden information and are
never included in public details, action history, match history, spectator messages or frontend APIs.

Phase 11 reconstruction and Phase 12 replay API/UI now consume these private checkpoints through
safe read-only projection. Startup room recovery is described in
[Server restart recovery](docs/server-restart-recovery.md); snapshot performance research remains deferred. Local verification:

```bash
npm run -w server test:snapshots
# Uses the existing loopback-only TEST_DATABASE_URL guard; migrate the isolated test DB first.
npm run -w server test:snapshots:db
```

### Persistent Match Results

The server captures results only after an accepted action changes a normal room to `ended`.
`extractPersistentMatchResult` reads authoritative state and verified, frozen seat identities;
clients cannot submit a result. `MatchService.finalizeMatch` validates those identities against
the existing P1/P2 MatchParticipant rows and atomically writes Match plus both outcomes.

Match stores `winnerSeat`, `winnerUserId`, `loserSeat`, `loserUserId`, `finishReason`, `finishedAt`,
`durationMs`, `finalRevision` and `turnCount`, alongside its existing mode/seed/start metadata.
Winner/loser users come from their corresponding participants; legacy unlinked users stay null.
The real chess rule supports mutual king defeat: both outcomes are `DRAW`, both winner/loser
seats and user IDs are null, and the mapped reason is `chessMutualKingDefeat`. Other produced
reasons are `allEnemyUnitsDefeated` and `unknown` (existing special-rule/Frisk results).
A started Rated match also ends on a forfeit: `surrender` when a player presses leave and
`disconnect` when a reconnect window expires with the opponent present. Both are journaled
`forfeitMatch` actions, issued only by the server, and rate and replay like any other win.
Casual matches, and Rated ones with both players gone, end without a result instead.

`finishedAt` is captured once at the terminal transition. `durationMs` is this timestamp minus
the persisted server `startedAt`, including initiative/setup/placement; absent legacy starts
leave duration null and emit an error log. `finalRevision` is the accepted terminal action's
revision after increment, independent of later room metadata. `turnCount` is the terminal
battle turn index, including the terminal turn, from `gameOver.endedAtTurn`; chess draws use
the final authoritative `turnNumber`. Battle numbering starts at 1 after placement. It is
not an action count or completed-turn count; legacy missing turn stamps remain null.

Participants retain historical `displayNameSnapshot` and gain nullable `outcome` (`WIN`, `LOSS`,
`DRAW`) and small `resultData` JSON: `{ "version": 1, "remainingUnits": 2, "remainingHealth": 9 }`.
These are counts and summed non-negative HP of all living owned units, including living tokens,
which the existing ended spectator view makes public. No hero identities, hidden state, sockets,
tokens or full GameState are stored. Existing historical rows are preserved without backfilling
invented results; account deletion uses existing SetNull semantics for winner/loser/participants.

Finalization uses a conditional `IN_PROGRESS -> FINISHED` update inside a Prisma transaction;
the parent row lock serializes competing calls. Participant failure rolls back every result
write. Equivalent retries return the first committed result, retaining its timestamp/duration.
Any changed winner, loser, revision, reason, turn count or participant result raises
`MATCH_RESULT_CONFLICT`; WAITING/CANCELLED cannot finalize. Ordinary actions do no result writes.
An unavailable database preserves the accepted ended runtime and captured result, with at most
five finish attempts through the existing five-second retry timer. Permanent integrity errors
stop immediately. Exhaustion emits `MATCH_RESULT_RETRY_EXHAUSTED`; pending data is process-local,
and startup recovery now completes reconstructable durable terminal actions through the same
result pipeline. Finished rooms keep their existing lifetime.

`GET /api/matches/:id` is public and returns only a dedicated completed-result DTO with metadata,
historical winner/loser names and participant summaries. It queries no current profiles, actions
or snapshots. Non-FINISHED matches return 409 `MATCH_NOT_FINISHED`, unknown UUIDs return 404
`MATCH_NOT_FOUND`, invalid UUIDs return 400 `INVALID_REQUEST`, and database failures return a
sanitized 503 `MATCH_PERSISTENCE_UNAVAILABLE`. Errors use `{ "error": { "code": "...", "message": "..." } }`.
JSON summaries are whitelisted again on reads. Test/sandbox rooms have no competitive Match
and never finalize results. Persistent action history and match history UI/list APIs are implemented;
private snapshots, completed-match replay, player statistics and the Glicko-2 rating backend are implemented.

Apply incremental migration `20261002050000_persistent_match_results` with
`npm run -w server db:migrate:deploy`. Focused extraction/retry tests run in `npm run test`;
real transaction/concurrency/rollback/result API verification uses an isolated test database:

```bash
npm run -w server test:results:db
npm run -w server test:match:db
```

## Persistent Action Log

Normal persistent matches append accepted authoritative gameplay actions to PostgreSQL
`MatchAction`. Invalid, unauthorized and spectator commands never append rows. Lobby
joins and figure-set changes are captured as compact setup inputs on the next accepted lobby command.
Readiness, mode changes, and accepted draft start, ban and pick commands are included because they
determine authoritative revisions and armies. Test/Sandbox rooms
and rooms without `matchId` keep their runtime log only. Older matches are not backfilled.

The existing schema is reused without a migration. Each row contains `matchId`, `revision`,
`actorUserId`, `actorSeat`, `actionType`, JSONB `actionPayload`, JSONB `events` and server
`createdAt`. The domain action includes its discriminator and replay-relevant arguments.
Actors come from verified runtime seat identity, never client `userId` or connection IDs.
The action mapper strips extra envelope fields and recursively removes credentials and
transport metadata from extensible ability payloads. Canonical events retain authoritative
results, including rolls and hidden game information; combat visual batch notifications
and visual sequencing metadata are excluded. No RNG seed/state is added to action rows.

`revision` describes the state **after** an accepted command: apply rules synchronously,
advance revision, append runtime entry, schedule durable append. New Phase 11 journals have contiguous
revisions, including readiness and mode changes. Earlier journals may have missing lobby revisions.
Accepted readiness no-ops do not advance revision. Draft commands advance revision once.
The terminal gameplay row's revision equals `Match.finalRevision`; later room metadata
changes do not change that captured result. Ordering uses revision, never timestamp.

`GameRoom.actionLog` remains bounded by `MAX_LOG_EVENTS`; PostgreSQL keeps the full journal.
Gameplay runs from memory without reading action history or waiting for action inserts.
Tracked per-match chains write in order, independently across matches, and release drained
chain state. Each match allows up to 10,000 pending writes. Recognized transient connection,
timeout and transaction errors receive at most three attempts with 50/100 ms backoff.
Equivalent retries use unique `(matchId, revision)` protection and compare actor, type,
payload and events; a conflicting row raises `MATCH_ACTION_CONFLICT` and is never overwritten.

An exhausted/permanent write, mapping failure or queue overflow logs safe structured context,
stops that match's subsequent writes and blocks result publication. Accepted memory state
is never rolled back. There is no automatic recovery after these failures; unpersisted
actions remain process-local and require operational attention. Result finalization runs
outside the gameplay command, after the complete terminal journal has drained. Cleanup
retains tracked writes; shutdown stops inbound work, drains commands/actions/results with
bounded waits, then disconnects Prisma. Action and finalization drain timeouts are 5 seconds
each and report incomplete work explicitly. Startup recovery now restores only durably committed
state; non-durable acknowledged work can still be lost in a hard process crash.

`GET /api/matches/:id/actions?limit=100&revisionAfter=0` requires a valid Bearer access token.
Only `FINISHED` matches are readable: unknown IDs return `404 MATCH_NOT_FOUND`, other
statuses return `409 MATCH_NOT_FINISHED`, invalid IDs/pagination return `400 INVALID_REQUEST`.
`limit` is 1–500. The response is `{ matchId, actions, nextRevisionAfter }`, ordered ascending
by revision; a non-null cursor is the last returned revision, otherwise there are no more rows.
Each action contains `revision`, `actor: { seat, userId, displayName }`, `type`, `payload`,
`events` and ISO `createdAt`. Display names use historical participant snapshots.
The player-neutral DTO deliberately returns payload `{ type }` and only allowlisted turn,
round, battle-start and end events. Hidden unit IDs/positions, targets, ability choices,
private rolls, credentials, email and database row IDs are not exposed. Canonical server
JSON is retained separately for future replay verification. Historical empty journals
return an empty page.

The durable journal supports completed Match History, Match Snapshots and Replay API/UI.
Runtime Restart Recovery remains a future phase. Rating backend is implemented in Phase 15; Profile statistics UI is implemented in Phase 14.

```bash
npm run -w server test
# Apply migrations to an isolated TEST_DATABASE_URL before DB integration tests.
npm run -w server test:actions:db
npm run -w server test:match:db
npm run -w server test:results:db
```

## Deterministic Replay Engine

Phase 11 provides the internal `ReplayService`; Phase 12 exposes it through the safe API/UI below.
`reconstructAtRevision(matchId, revision)` reads durable Match metadata, selects the greatest
snapshot revision at or before the target, and loads only `base < revision <= target` actions
in ascending revision order. `reconstructFinalState(matchId)` targets the FINISHED Match's
canonical `finalRevision`, never a guessed maximum action revision. Invalid targets are rejected.
IN_PROGRESS matches support explicit persisted targets; WAITING/CANCELLED matches are excluded.

Without a suitable checkpoint, reconstruction uses Match.seed and the compact versioned
Match.initialConfig (original game mode, host seat/occupancy, arena and RNG algorithm).
Live creation and replay call the same pure `createInitialMatchState` function. Creation uses
default armies in all modes, matching the existing runtime; later lobby setup actions supply
the accepted mode/hero selections. Revision zero is this creation state. Revision N is state
after accepted action N. New matches journal readiness and mode changes as well as draft/gameplay,
so revisions are contiguous. Missing, duplicated, unordered or malformed required actions fail.

Lobby action payloads include a private `_replay` v1 setup envelope: domain host/seat/readiness,
mode, actual hero selections and bounded accepted draft history. These inputs capture changes
that occur between revisions without storing whole GameState blobs or connection/user IDs.
Draft commands use pure draft rules; checkpoint continuation restores their bounded draft cursor.
Persisted actions pass a validated deserialization boundary and preserve P1/P2 actor semantics.
The existing snapshot v1 loader validates state, format, revision and RNG data; unsupported
snapshots fail explicitly rather than falling back silently.

Each call owns its state and SeededRNG. Initial replay seeds the existing Numerical Recipes LCG;
checkpoint replay restores the exact uint32 continuation cursor, including zero. Rules re-execute
random intents deterministically; saved event results are not substituted for rolls. Replay reads
no live room, sockets or sessions, broadcasts nothing, and writes no actions, snapshots, match
results, participants, ratings or statistics. PostgreSQL integration tests enforce READ ONLY.

`validateFinalDeterminism(matchId)` always reconstructs from revision zero through the full
accepted journal and compares with the exact final snapshot. Equality reuses snapshot JSON
normalization (ordered units, omitted undefined members and empty presentation history) and
deep structural equality, then separately checks RNG algorithm/cursor. A state or RNG mismatch
raises a controlled ReplayError with safe identifiers only. Fast final reconstruction reports
`checkpoint_loaded` if it simply loads the final checkpoint; that does not prove determinism.
With no final checkpoint, reconstruction can succeed but validation reports `deterministic: null`.

Migration `20261003000000_replay_initial_config` adds one nullable JSONB column for small typed
creation inputs. Old rows are not guessed or backfilled: a compatible checkpoint plus complete
following actions can still reconstruct a historical segment; missing initial inputs prevent
independent full validation. A journal gap or incompatible historical format fails explicitly.
Phase 12 adds replay API/projection, UI/timeline and a small client cache. Restart recovery and
performance research remain future phases. See [the Phase 11 report](docs/phase11-implementation-report.md) for engine verification.

```bash
npm run -w server test:replay
# Requires the existing guarded, migrated loopback TEST_DATABASE_URL:
npm run -w server test:replay:db
```

## Replay API and UI

Authenticated users can watch any **FINISHED** match with durable replay creation inputs,
two historical participants and a complete accepted-action journal. Active, waiting and cancelled
matches are rejected. Legacy matches without sufficient durable history return `MATCH_NOT_REPLAYABLE`.
This policy does not imply that all completed authoritative state is public.

- `GET /api/matches/:id/replay` returns matchId, status, gameMode, initialRevision (0), finalRevision,
  historical participants (seat, userId, displayNameSnapshot as displayName, optional current username/avatar,
  outcome), persisted winnerSeat/finishReason/timing and an ordered lightweight timeline.
- Timeline entries contain only revision, actorSeat, actionType and createdAt. No action payloads,
  events, snapshot JSON, seed, RNG cursor or reconstructed states are returned in metadata.
- `GET /api/matches/:id/replay/state?revision=N` returns `{ matchId, revision, state: ReplayView, action }`.
  Action is the lightweight timeline entry, or null at revision 0. UUID/revision validation uses Zod;
  revisions are never clamped. Internal reconstruction/base diagnostics are not exposed.

Routes delegate to the reader-only `ReplayQueryService`, which calls Phase 11's
`ReplayService.reconstructAtRevision`: nearest validated snapshot plus required accepted actions.
Normal navigation never runs full `validateFinalDeterminism`. Replay requests never write Match,
participants, actions, checkpoints or results, create/read a live GameRoom, touch room tokens,
broadcast sockets, or trigger statistics/ratings. Responses use `Cache-Control: no-store`.

`makeReplayView` is a pure, explicit field allowlist. It preserves the existing spectator visibility
rule: living stealthed units are omitted before the ended position; the ended position reveals units
as the current spectator design already does. Visible-unit HP is already public on that board.
Private hero memory, hidden traps/stakes, pending choices/rolls/targets, action legality, knowledge,
events, internal counters, RNG and unrevealed unit references are omitted. Only public visual forms,
statuses and board markers/effects remain. A future private field cannot enter the response through
an authoritative object spread.

Errors use the existing `{ error: { code, message } }` envelope: 401 `UNAUTHORIZED`, 404
`MATCH_NOT_FOUND`, 409 `MATCH_NOT_FINISHED`/`MATCH_NOT_REPLAYABLE`, 400 `INVALID_REQUEST`
(match id)/`INVALID_REPLAY_REVISION`, 500 `REPLAY_INTEGRITY_ERROR`, or sanitized 503 `REPLAY_UNAVAILABLE`.
Corrupt or unsupported history never yields a replacement guessed board.

- `GET /api/matches/:id/replay/events` returns `{ matchId, revisions: [{ revision, events }], units }`:
  every accepted action's events projected with `projectEventsForRecipient(..., "spectator")`, the same
  projection live spectators receive, for every reader including the participants, plus the final public
  roster for naming units. Only revisions with events are listed. The server builds it once by replaying the
  journal and keeps an LRU of eight matches; status errors still apply before the cache.
- Metadata participants carry `dice` (their dice cosmetic id, or null) so rolls look as they did live.

Open `/matches/:id/replay`, or use **Watch Replay** on Match Details after its lightweight availability
check. There is no global Replay sidebar item. The page is a player:

- **Play/pause** (Space) and speeds ½×/1×/2×/4× (remembered per browser). Playback rests on each step
  until it is loaded and its effects are over; draft, battle and quiet steps get different base delays.
  While playing, the next revision is read ahead.
- A **timeline** with the draft segment, round ticks and death markers; hovering shows the round/turn and
  what happened. It is a native range, debounced by 180 ms, so pointer, touch and keyboard share it.
  Previous/next, Home/End and Arrow Left/Right work outside inputs.
- The **draft** (initiative rolls with the players' dice, bans and picks) replaces the empty lobby board.
- A **chronicle** of the match grouped by round: attacks with both sides' dice and hit/miss, abilities,
  deaths. A line takes the replay there.
- **Effects**: a single step forward plays its events through the live Board pipeline (VFX, SFX, the
  combat roll overlay with the roller's name and dice), honouring the visual effects setting; seeks do not
  replay effects. The Effects switch turns them off for the replay.

`?revision=N` preserves position on refresh and browser back/forward; playback replaces the history entry
instead of adding one per step. Invalid URL revisions show feedback and make no state request.

React renders server-projected data only: it does not replay actions. Only an LRU cache of at most
**five** recently viewed states is retained; AbortController and ignored aborted results prevent request
races. Direct replay entry does not mount/reconnect the game runtime or read/write room tokens.
The existing Vercel SPA fallback covers direct entry and refresh.

No schema change or migration is required. Branching/export/sharing, live spectating, statistics and
ratings are outside the replay.

## Match History

Match history is a public, read-only view of completed PostgreSQL matches. Own history at
`/matches` requires a restored session and uses `AuthUser.id`. Public profiles link to
`/users/:username/matches`; entries open the public informational `/matches/:id` page.
The existing `GET /api/matches/:id` supplies details, including P1/P2 historical names,
participant outcomes, current public profile links/avatars where available, mode, dates,
canonical duration, finish reason, final revision and turn count. Missing legacy data is
shown as unavailable.

`GET /api/users/:id/matches?page=1&limit=20&result=WIN&gameMode=classic` returns:

```json
{
  "items": [],
  "pagination": { "page": 1, "limit": 20, "total": 0, "totalPages": 0 }
}
```

| Parameter  | Contract                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------- |
| `page`     | Positive integer, default 1, maximum 21474836 (keeps offsets in PostgreSQL's integer range)                   |
| `limit`    | Positive integer, default 20, maximum 100                                                                     |
| `result`   | Optional `WIN`, `LOSS`, `DRAW`; omitted means all participant outcomes, including unavailable legacy outcomes |
| `gameMode` | Optional `standard`, `draft`, `classic`, validated against shared `rules` metadata                            |

Only `FINISHED` matches are included; status filtering is not supported. Waiting, active,
cancelled and runtime test/debug rooms are not normal history. Invalid UUIDs/query values
return `400 INVALID_REQUEST`; an unknown valid user ID returns `404 USER_NOT_FOUND`.
An existing user without matches returns an empty list, and an out-of-range page returns
an empty page with the actual totals (the UI recovers to the last available page).

The route delegates to `MatchHistoryService` and `MatchHistoryRepository`. Participation
comes from `MatchParticipant.userId`, never the creator. Filters and pagination run in the
database; count and page use identical predicates in a short repeatable-read transaction.
Ordering is `finishedAt DESC NULLS LAST, id DESC`. Legacy missing finish dates display
`startedAt`, then `createdAt`, without claiming a completion time. Results are relative to
the requested participant. Opponents use the opposing seat and historical
`displayNameSnapshot`; current username/avatar are separate optional public fields.
Renames never rewrite historical identity, and deleted users or missing profiles are safe.

Explicit selects and DTOs exclude auth/private data, result payloads, hidden state and
`MatchAction` rows. The existing participant `userId` index supports participation lookup;
no schema or index migration was needed. No action log is loaded for list or details UI.
Filters/page live in the URL, changes reset page 1, and loading/error/empty states are localized
in English and Ukrainian. Completed-match replay is available from Match Details. Profile statistics use the aggregate backend endpoint;
the Glicko-2 backend and the competitive Leaderboard are implemented. Rating-history charts remain deferred.

Focused checks:

```powershell
npx tsx packages/server/src/tests/matchHistory.test.ts
npm run -w web test:matches
# Use a migrated, isolated TEST_DATABASE_URL as described in Database Foundation.
npm run -w server test:history:db
# Build server first; requires an installed Chromium browser (or PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH).
npm run build
npm run -w web test:matches:e2e
```

The browser smoke test seeds 24 completed match records into the isolated test database,
logs in through the UI, checks filters/pagination/refresh/details/public profiles, checks
historical names after a rename, and saves desktop/mobile screenshots under
`packages/web/test-results/match-history`. It removes its own records afterward.

## Test Room / Sandbox

Test rooms are server-authoritative manual QA rooms. A single controller can spawn catalog units for either side, edit HP/statuses/charges, force turns and phases, run normal attacks and abilities, queue deterministic d6 results, place stakes/forest markers, inspect pending rolls/state, load deterministic presets, and export/import bounded JSON snapshots.

Enable locally:

```bash
VITE_ENABLE_TEST_ROOM=true
ENABLE_TEST_ROOMS=true
```

In production, `ENABLE_TEST_ROOMS=true` is required and room creation must include the configured `FATE_DEBUG_TOKEN`. Sandbox commands are rejected for normal rooms, disabled deployments, spectators, and non-controller connections. Imported snapshots are capped and validated before replacing test-room state.

# 📡 Realtime & API

## Server API

- `GET /` - basic server info
- `GET /health` - health check
- `GET /api/health` - health check (legacy)
- `POST /api/games` - create a game
  - body: `{ "seed"?: number, "arenaId"?: string }`
- `GET /api/games/:id?playerId=P1|P2` - debug player-specific state view; production requires `X-FATE-DEBUG-TOKEN`
- `POST /api/games/:id/actions?playerId=P1|P2` - debug `GameAction` submit; production requires `X-FATE-DEBUG-TOKEN`
- `GET /api/games/:id/log` - debug action log; production requires `X-FATE-DEBUG-TOKEN`
- `GET /rooms` - list room summaries
- `POST /rooms` - create a room (returns `roomId`)

## WebSocket

- `GET /ws`
  - client -> server:
    - `{ type: "joinRoom", mode: "create" | "join", roomId?, role: "P1" | "P2" | "spectator", accessToken?, resumeToken?, name? }`
    - `{ type: "switchRole", role, accessToken? }`
    - `{ type: "leaveRoom" }`
    - `{ type: "action", action }`
    - `{ type: "requestMoveOptions", unitId }`
  - server -> client:
    - `{ type: "joinAck", roomId, role, seat?, roomMode, isHost, resumeToken }`
    - `{ type: "joinRejected", reason, message }`
    - `{ type: "roomState", roomId, you, view, meta }`
    - `{ type: "actionResult", ok, events, error?, logIndex? }`
    - `{ type: "moveOptions", unitId, roll, legalTo }`
    - `{ type: "error", code?, message }`

### Room chat

Chat rides the room socket but is not a game action: it never enters `GameState` or rules,
never moves the revision, is not journaled, snapshotted or replayed, and is gone with the room.

- client -> server:
  - `{ type: "chatSend", channel: "match" | "spectators", text }` (at most 200 characters after
    control and direction-override characters are stripped and whitespace is folded)
  - `{ type: "chatQuick", channel, phrase: "goodLuck" | "niceMove" | "oops" | "thanks" | "goodGame" }`
- server -> client:
  - `{ type: "chatHistory", roomId, access: { read, write }, messages }` after every `joinAck`;
    it replaces what the client holds
  - `{ type: "chatMessage", roomId, message: { id, channel, sentAt, sender: { username, name, seat }, own, text? | phrase? } }`
  - `{ type: "chatRejected", code, retryAfterMs? }`, `code` one of `CHAT_DISABLED`,
    `CHAT_AUTH_REQUIRED`, `CHAT_FORBIDDEN`, `CHAT_EMPTY`, `CHAT_TOO_LONG`, `CHAT_RATE_LIMITED`,
    `CHAT_DUPLICATE`, `CHAT_UNAVAILABLE`

Seated players write `match`; everyone in the room reads it. Signed-in spectators write
`spectators`, which only spectators read. Guests read both and write neither; test rooms have no
chat. The sender comes from the connection's verified identity and seat; the account id is never
sent. A `UserBlock` in either direction hides each side's messages from the other, live and in
history, checked on every send; if blocks cannot be read the message is refused. Each player may
send 5 messages per 10 seconds across rooms and not repeat the same text within 30 seconds. Each
channel keeps its last 100 messages in memory.

### Direct messages

Private messages between friends are stored in PostgreSQL (`DirectMessage`) and deleted after
180 days. They are REST, with pushes over the user channel of the game socket.

- `GET /api/messages`: the latest message of each conversation (at most 50), unread counts and
  `canSend`; `GET /api/messages/unread`: the total unread.
- `GET /api/messages/:userId?before=<messageId>`: a page of 50, oldest first, with `hasMore`.
- `POST /api/messages/:userId { text }`: at most 1000 characters after the same normalization as
  room chat; 5 messages per 10 seconds, no repeat of the same text within 30 seconds.
  Errors: `MESSAGE_SELF`, `MESSAGE_EMPTY`, `MESSAGE_TOO_LONG`, `MESSAGE_NOT_ALLOWED`,
  `MESSAGE_DUPLICATE`, `RATE_LIMITED`.
- `POST /api/messages/:userId/read`: marks what that player sent as read.
- pushes: `{ type: "directMessage", message, unread? }` to both sides (`unread` only on the
  recipient's copy) and `{ type: "directMessagesRead", readerId, partnerId, readAt, unread? }`.

Only accepted friends with no block either way may write. A `UserBlock` in either direction hides
the whole conversation from both sides (history, list and unread count); after unfriending the
history stays readable but `canSend` is false. The sender is always the authenticated account.

On the web, conversations live in the «Messages» tab of the Friends page and in the mini-chat in
the bottom corner, which is hidden in battles, on sign-in pages and on phones.

### Chat moderation

- **Reports.** Room chat: `{ type: "chatReport", messageId, reason, comment? }` on the room
  socket, answered by `{ type: "chatReported", roomId, messageId }` or `chatRejected` with
  `CHAT_REPORT_INVALID` (own, unknown or unreadable message) or `CHAT_REPORT_LIMIT`. Private
  messages: `POST /api/messages/:userId/report { messageId, reason, comment? }` (204), only for a
  message that player sent you. `reason` is `ABUSE`, `SPAM`, `CHEATING` or `OTHER`; the comment is
  at most 300 characters. The server copies the message and up to ten messages before it, as the
  reporter saw them, into `ChatReport`: room chat lives in memory and private messages expire, so
  the copy is all a moderator sees. One report per reporter and message (a repeat is accepted and
  ignored); 10 reports an hour per player.
- **Restrictions.** `User.chatMutedUntil` blocks room chat (`chatRejected` `CHAT_MUTED` with
  `until`) and private messages (403 `CHAT_MUTED`, `details.until`); reading stays open.
  `chatHistory.access.mutedUntil` and `DirectMessages.mutedUntil` tell the client, and the user
  event `{ type: "chatMuted", until | null }` updates open pages at once.
- **Admin** (MODERATOR and ADMIN): `GET /api/admin/chat-reports?status=OPEN|CLOSED`,
  `GET /api/admin/chat-reports/:reportId`, `POST /api/admin/chat-reports/:reportId/resolve`
  `{ action: "DISMISS" } | { action: "MUTE", hours: 1 | 24 | 168 | 720, reason? }` (closes every
  open report on that message), `POST /api/admin/users/:userId/chat-mute { hours, reason? }` and
  `POST /api/admin/users/:userId/chat-unmute`. A longer restriction already in force is kept;
  moderators act only on USER accounts and never on themselves. `CHAT_MUTED`, `CHAT_UNMUTED`,
  `CHAT_REPORT_RESOLVED` and, for private-message reports, `CHAT_REPORT_VIEWED` go to the audit
  log; a moderator reopening the same report within five minutes is logged once.
- **Blocking from room chat.** `{ type: "chatBlock", messageId }` blocks that message's author, as
  on the Friends page, without the client ever learning the author's account id. The server
  answers `{ type: "chatBlocked", roomId, messageId }` (or `chatRejected` `CHAT_BLOCK_INVALID`) and
  sends both players a fresh `chatHistory` without each other's messages.
  Blocking or unblocking on the Friends page (`PUT`/`DELETE /api/friends/blocks/:userId`) likewise
  sends both players' open room chats again, so hidden messages vanish or come back at once.
- **Who may write to me.** `Profile.directMessages` is `FRIENDS` (default) or `NOBODY`; with
  `NOBODY` nobody can send the player new private messages and old conversations stay readable.

## Assets (Figure Arts + Tokens)

Recommended formats:

- WEBP preferred (best size/quality)
- PNG allowed (if transparency is needed)
- Token transparency: use WEBP/PNG with alpha

Suggested sizes:

- Full art: `1024x1536` (2:3) or `1200x1800`
- Token: `256x256` or `512x512` square

File naming rules (must match `figureId`):

- `packages/web/src/assets/figures/<figureId>.webp`
- `packages/web/src/assets/tokens/<figureId>.webp`

Tips:

- Try to keep full art under ~300-600 KB if possible
- Assets under `src/assets` are bundled by Vite; if user uploads are needed later, move them to `/public` or external storage

---

<p align="center">
  <img src="packages/web/public/android-chrome-192x192.png" alt="" width="40"><br>
  <sub>Follow development, architecture notes and releases in the <a href="https://t.me/FATE_Soul_Dev">FATE developer log</a>.</sub>
</p>
