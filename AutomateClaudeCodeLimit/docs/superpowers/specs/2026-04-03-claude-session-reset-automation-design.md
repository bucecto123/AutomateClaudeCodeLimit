# Claude Session Reset Automation — Design Spec

## Problem

Claude Pro plan has a 4-hour rolling session limit. Once you hit the limit, you must wait for it to reset before using Claude again. If the reset happens while you're away (sleeping, working, etc.), the next 4-hour window doesn't start until you manually send a message — wasting potential usage time.

## Goal

Automate sending a minimal message on claude.ai right when the session limit resets, so the next 4-hour cycle begins immediately and usage is maximized.

## Key Observations

- The usage settings page at `https://claude.ai/settings/usage` shows:
  - **"Current session"** with a progress bar and "X% used"
  - **"Resets in X hr Y min"** — a countdown to when the current session window resets
- The reset cycle is **4 hours** from last usage
- The timer text is the source of truth for sync

## Architecture

### Components

1. **Main Script (`src/reset-session.js`)** — Single-execution Playwright script
2. **State File (`state.json`)** — Persists cycle data between runs
3. **CLI Commands** — npm scripts for setup, stop, abort, sync, status

### CLI Commands

| Command | Action |
|---|---|
| `npm run setup` | First-time setup: opens browser for manual login, saves persistent profile, creates Windows Scheduled Task |
| `npm run stop` | Removes the Windows Scheduled Task (deactivates automation) |
| `npm run abort` | Kills any running Playwright browser process + removes scheduled task |
| `npm run sync` | Reads reset timer from settings page, adjusts next scheduled run to align with actual cycle |
| `npm run status` | Prints current state: next scheduled run, last run result, sync info |

### Execution Flow (per scheduled run)

```
Task Scheduler fires
  → reset-session.js opens browser (persistent profile)
  → navigates to https://claude.ai/settings/usage
  → reads "Resets in X hr Y min" text
  → DECISION:
      IF timer <= 5 min (near reset or already reset):
        → navigate to claude.ai
        → click "New chat"
        → type "hi" and send
        → schedule next run in ~4 hours
      IF timer > 5 min (out of sync):
        → do NOT send a message (save tokens)
        → schedule next run for when timer hits 0
  → update state.json
  → update Windows Scheduled Task timing
  → exit
```

### State File (`state.json`)

```json
{
  "lastRun": "2026-04-03T13:00:00.000Z",
  "lastAction": "sent_message | rescheduled | error",
  "nextScheduledRun": "2026-04-03T17:00:00.000Z",
  "resetTimerObserved": "3 hr 56 min",
  "error": null
}
```

### Persistent Browser Profile

- Stored in `./browser-profile/` directory
- Created during `npm run setup` — user logs into claude.ai manually once
- Reused on every subsequent run so no re-authentication needed
- Gitignored

## Safety Features

### Token Protection
- The script **never sends a message** unless the timer is near zero (within 5 minutes of reset)
- If the cycle is out of sync, it only reschedules — no tokens wasted
- The 5-minute threshold is configurable in a config section at the top of the script

### Abort
- `npm run abort` immediately:
  1. Kills any running `node` / `playwright` processes spawned by this tool
  2. Removes the Windows Scheduled Task
  3. Updates state.json to reflect aborted status

### Logging
- Every run appends to `logs/run.log` with timestamp, action taken, timer value observed
- Keeps last 100 entries, rotates automatically

### Sync Correction
- `npm run sync` performs a read-only run: opens settings page, reads timer, adjusts schedule
- No message is sent — purely observational
- Useful after PC sleep/restart or if timing drifted

## Setup Flow

`npm run setup` does the following:

1. Installs Playwright Chromium browser if not present
2. Opens a Chromium window with the persistent profile directory
3. Navigates to `https://claude.ai/settings/usage`
4. Prompts user in terminal: "Please log in to claude.ai in the browser window. Press Enter when done."
5. Reads the current reset timer to establish initial sync
6. Creates a Windows Scheduled Task named `ClaudeSessionReset` set to fire at the calculated next reset time
7. Writes initial `state.json`
8. Prints confirmation with next scheduled run time

## Tech Stack

- **Node.js** — runtime
- **Playwright** — browser automation (Chromium)
- **schtasks.exe** — Windows Task Scheduler CLI (no external deps needed)
- No other dependencies required

## File Structure

```
AutomateClaudeCodeLimit/
  package.json          — npm scripts, playwright dependency
  src/
    reset-session.js    — main automation script
    scheduler.js        — Windows Task Scheduler helpers (create/remove/update)
    cli.js              — CLI entry point, routes commands
    config.js           — configurable thresholds and paths
  state.json            — runtime state (gitignored)
  browser-profile/      — persistent Chromium profile (gitignored)
  logs/
    run.log             — execution log (gitignored)
  .gitignore
  docs/
    superpowers/
      specs/
        2026-04-03-claude-session-reset-automation-design.md
```

## Edge Cases

| Scenario | Behavior |
|---|---|
| PC was off during scheduled run | Task Scheduler can be configured to run missed tasks; script reads timer and resyncs |
| claude.ai UI changed | Script fails gracefully, logs error, does not send message, keeps schedule |
| Already logged out | Script fails to find timer text, logs error, does not send message |
| Timer text format changed | Regex parsing fails gracefully, logs error, reschedules retry in 30 min |
| Multiple runs overlapping | State file acts as lock — if another instance is running, exit early |

## Out of Scope

- Multi-account support
- Linux/macOS scheduling (only Windows Task Scheduler)
- Claude Code CLI limits (only claude.ai web)
- Weekly limit management (only session limits)
