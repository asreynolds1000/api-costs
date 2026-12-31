# AI Usage Dashboard: AI API spend, plan limits and tool usage in one local page

- **What:** A local dashboard that pulls billed AI API spend from OpenAI, Anthropic, xAI, Google Gemini, OpenRouter, fal.ai and BFL, shows Claude and ChatGPT Codex plan limits, and summarizes Claude Code and Codex usage from local logs. It lives at `localhost:4100`.
- **For:** Anyone who pays for several AI APIs and wants one view of what they cost. It is a personal tool that is public so others can run their own copy. Alex Reynolds builds and maintains it. Next steps are tracked privately.
- **Runs:** Locally as a Next.js 16 app under pm2 (`pm2 start npm --name "api-costs" -- start`), on port 4100, bound to 127.0.0.1. There is no hosted version. A change ships by pulling, running `npm run build` and `pm2 restart api-costs`. Data is in a local SQLite file. It calls each provider's billing API with your own keys, and Gemini goes through a BigQuery billing export.
- **Status:** Live (2026-11-23). The maintainer's copy is running and `localhost:4100` returns 200. The last change was 2026-11-23 (Claude plan names now use Ultra).

Working notes for agents: `AGENTS.md`.

Track AI API spending across OpenAI, Anthropic, xAI/Grok, Google Gemini, OpenRouter, fal.ai and BFL, subscription limits for Claude and ChatGPT Codex, and what you actually used in Claude Code and Codex (tools, skills, subagents, models), in a single dashboard.

Pulls actual billed amounts from each provider's billing API. No proxies, no estimations from token counts. Runs locally with SQLite storage.

## What it does

- **Plan limits** -- Claude (Pro, Max and Ultra) and ChatGPT Codex as dials per window, with reset times, a pace notch and a straight-line projection ("runs out Thu 2 PM"), plus a burn-up chart of each weekly limit against even pace (needs the optional `history.jsonl` quota log in `~/.local/state/ai-usage/`)
- **Spend summary** -- this month with daily bars and the change against last month at the same point, a month-end projection, last 30 days, this week, this year
- **Activity** -- from the Claude Code and Codex logs on this machine and a second Mac: sessions, messages, a 12-month heatmap per tool (Claude Code and Codex, each on its own scale), MCP servers (with per-tool counts), skills, subagents and built-in tools, and every model used with tokens and its cost at API list prices
- **Auto-sync** -- the server syncs every provider, refreshes quotas and indexes local logs every 30 minutes (`AUTO_SYNC_MINUTES`, 0 turns it off); the page refreshes itself every 2 minutes
- **Site health** -- an optional second page (`/health`) for the sites and repos you look after: what needs you, what is pending, what is being handled and what is healthy, read from a JSON file you supply
- **Spend chart** -- stacked bars by provider; daily for 7/30/90 days, weekly for 1 year
- **Provider breakdown** -- dollars and share per provider for the selected range
- **Model table** -- sortable by cost, model, or provider
- **Sync now** -- runs the same refresh immediately
- **Manual entries** -- `POST /api/entries/manual` for providers without a billing API
- Dark theme, keyboard accessible

## Site health

`/health` shows a JSON file that your own program writes. The page has no opinion about how you check your sites.

- `SITE_HEALTH_FILE` -- the file to read. Default: `~/.local/state/site-health/status.json`
- `SITE_HEALTH_CMD` -- optional: the absolute path of a program that writes that file. It runs on every auto-sync, without arguments, with only `PATH` and `HOME` set, and is stopped after 3 minutes. The Refresh button runs it with `SITE_HEALTH_RESCAN=1` as well, and allows 15 minutes, so it can run slower scans first

The format is the schema in `src/lib/health/status.ts`. The page warns when the file is more than 2 hours old. Links must use https.

## Provider support

| Provider | Data source | What you need |
|----------|------------|---------------|
| OpenAI | Admin API (`/v1/organization/costs`) | Admin key (`sk-admin-*`) |
| xAI / Grok | Management API (actual USD) | Management key + team ID |
| Gemini | GCP BigQuery billing export | Service account + billing export enabled |
| OpenRouter | Activity API | Management key |
| Anthropic | Admin API (usage and cost) | Admin key (`ANTHROPIC_ADMIN_KEY`) |
| fal.ai | Usage API | `FAL_API_KEY` |
| BFL (Flux) | Credit balance, diffed between syncs | `BFL_API_KEY` |

Each provider is optional. The dashboard works with any combination, including zero configured providers (manual entry only).

## Quick start

```bash
git clone https://github.com/asreynolds1000/api-costs.git && cd api-costs
npm install
npx drizzle-kit push
cp .env.example .env.local
# Edit .env.local with your API keys (see provider setup below)
npm run dev
# Open http://localhost:4100
```

## Plan limits (Claude and ChatGPT Codex subscriptions)

Subscription usage is quota, not dollars, so it gets its own panel: percent used per
window, when the window resets, and a notch showing how much of the window has passed.
Both sources are local files; no API keys or network calls.

| Plan | Source | Windows |
|------|--------|---------|
| ChatGPT Codex | Rate-limit snapshots Codex writes to `~/.codex/sessions/**/rollout-*.jsonl` (override with `CODEX_HOME`), or a direct probe recorded to `~/.local/state/ai-usage/codex-rate-limits.json` if one exists; the newer reading wins | Whatever the plan reports, e.g. weekly, or 5-hour + weekly |
| Claude (Pro/Max/Ultra) | `scripts/claude-statusline.sh`, run as the Claude Code status line, records the `rate_limits` field to `~/.local/state/ai-usage/claude-rate-limits.json` (override with `CLAUDE_USAGE_STATE`) | 5-hour and weekly; weekly only on Ultra, which has no 5-hour limit |

To enable the Claude side, add to your Claude Code settings (use an absolute path, and repeat
for each `CLAUDE_CONFIG_DIR` you use):

```json
"statusLine": { "type": "command", "command": "/abs/path/to/api-costs/scripts/claude-statusline.sh" }
```

Requires `jq`. The status line also prints model, context used and both plan percentages.
Readings update only when Claude Code or Codex runs on this machine; usage from other
machines or the web apps shows up at the next local reading. Model-specific weekly limits
and credit balances are not in either source.

`npm test` runs the parser and status line tests.

## Activity (local Claude Code and Codex logs)

The scheduler indexes `~/.claude/projects` and `~/.claude-ss/projects` (override with
`CLAUDE_PROJECTS_DIRS`, colon-separated) and `$CODEX_HOME/sessions` into local SQLite tables.
Only changed files are re-read. Rows stay after Claude Code prunes old transcripts, so history
accumulates from the first run.

**A second machine.** Before each index, the scheduler copies another Mac's logs over SSH with
rsync (`MINI_HOST`, default `mac-mini`; `MINI_MIRROR=0` turns it off) into
`~/.local/state/ai-usage/mini/` (`MINI_MIRROR_DIR`). The copy never deletes, so it also keeps
that machine's transcripts after it prunes them. Its rows are keyed `mini:<source>:<path>`,
count in every total, and show separately in the heatmap tooltip. Runs started with
`--no-session-persistence` leave no transcript and are not counted.

**Database backup.** Once a day the scheduler writes an `age`-encrypted copy of the database to
`DB_BACKUP_DIR` as `costs-YYYY-MM-DD.sqlite.age`, encrypted to the public key in
`BACKUP_AGE_RECIPIENT_FILE`. It keeps the newest 14 plus the oldest copy of each earlier month.
Both settings are required; the Activity header says when a backup or a copy is overdue.
`ACTIVITY_NOTE` adds a sentence to that header for caveats about your own history.

Costs for Claude Code and Codex are estimates at API list prices (`src/lib/activity/pricing.ts`);
unpriced models show no cost. Claude Code logs usage per message; Codex logs it only since
September 2026, so older Codex sessions count toward tools and sessions but not tokens.

## Provider setup

### OpenAI

1. Go to [platform.openai.com](https://platform.openai.com) > Organization Settings > Admin Keys
2. Create an admin key (requires org owner role)
3. Add to `.env.local`:
   ```
   OPENAI_ADMIN_KEY=sk-admin-xxxxx
   ```

### xAI / Grok

1. Go to [console.x.ai](https://console.x.ai) > Settings > Management Keys
2. Create a management key
3. Copy your team ID from console.x.ai/team/default/settings/team
4. Add to `.env.local`:
   ```
   XAI_MANAGEMENT_KEY=xai-mgmt-xxxxx
   XAI_TEAM_ID=your-team-id
   ```

### OpenRouter

1. Go to [openrouter.ai](https://openrouter.ai) > Account Settings
2. Copy your management API key
3. Add to `.env.local`:
   ```
   OPENROUTER_MGMT_KEY=sk-or-v1-xxxxx
   ```

### Gemini (GCP BigQuery billing export)

The most involved setup, but gives you exact dollar amounts from Google.

**Step 1: Create a BigQuery dataset**

1. Go to [BigQuery Console](https://console.cloud.google.com/bigquery)
2. Select the GCP project your Gemini API key is attached to
3. Create a dataset called `billing_export` (location: US)

**Step 2: Enable billing export**

1. Go to [Billing Export](https://console.cloud.google.com/billing/export)
2. Select your billing account
3. BigQuery Export tab > Standard usage cost > Edit Settings
4. Select your project and the `billing_export` dataset
5. Save. Initial data takes up to 5 days to appear. Backfills ~30 days.

**Step 3: Create a service account**

Using the gcloud CLI:

```bash
gcloud config set project YOUR_PROJECT_ID

gcloud iam service-accounts create api-costs-reader \
  --display-name="API Costs Dashboard Reader"

gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:api-costs-reader@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/bigquery.dataViewer"

gcloud projects add-iam-policy-binding YOUR_PROJECT_ID \
  --member="serviceAccount:api-costs-reader@YOUR_PROJECT_ID.iam.gserviceaccount.com" \
  --role="roles/bigquery.jobUser"

gcloud iam service-accounts keys create /path/to/api-costs-sa.json \
  --iam-account=api-costs-reader@YOUR_PROJECT_ID.iam.gserviceaccount.com
```

Or use the [GCP Console UI](https://console.cloud.google.com/iam-admin/serviceaccounts/create): create a service account with BigQuery Data Viewer + BigQuery Job User roles, then download a JSON key from the Keys tab.

**Step 4: Configure**

Add to `.env.local`:
```
GOOGLE_APPLICATION_CREDENTIALS=/path/to/api-costs-sa.json
GCP_BILLING_PROJECT=your-project-id
GCP_BILLING_DATASET=billing_export
```

The billing export table name is auto-detected on sync. To set it explicitly:
```
GCP_BILLING_TABLE=project.dataset.gcp_billing_export_v1_XXXXXX
```

**Troubleshooting:**
- **Empty sync results** -- billing export takes up to 5 days for initial backfill
- **"Not found: Table"** -- table hasn't been created yet, check back later
- **"Access Denied"** -- service account needs both `bigquery.dataViewer` and `bigquery.jobUser`

## Running as a background service

Using pm2:

```bash
npm install -g pm2
npm run build
pm2 start npm --name "api-costs" -- start
pm2 startup    # auto-start on login (follow the printed instructions)
pm2 save       # persist process list
```

Dashboard runs at `localhost:4100` and auto-restarts on crash.

```bash
pm2 status              # check if running
pm2 logs api-costs      # view logs
pm2 restart api-costs   # restart after code changes
```

## Adding a new provider

1. Create `src/lib/providers/yourprovider.ts` implementing the `ProviderAdapter` interface
2. Register it in `src/lib/providers/registry.ts`
3. Add a `--provider-*` colour in `src/app/globals.css` and an entry in `PROVIDER_CONFIG` in
   `src/lib/format.ts`. The colours are validated as an ordered set (the chart stack order), so
   re-check colour-blind separation when adding one. The chart, Sync now and the scheduler pick
   the provider up automatically from the registry.
4. Keep each entry's `model`, `date`, `direction` and `rawLineItem` stable across syncs: together
   they are the dedup key, so a changed value inserts a new row instead of updating the old one.

## Tech stack

- Next.js 16, React 19, TypeScript 5
- Tailwind 4
- Drizzle ORM + SQLite (better-sqlite3)
- Recharts 3
- Zod 4

## License

MIT
