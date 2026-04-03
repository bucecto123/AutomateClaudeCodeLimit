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

1. **Tray App (`src/tray.js`)** — Long-running system tray application, the main entry point
2. **Reset Session (`src/reset-session.js`)** — Playwright automation: reads timer, sends message when appropriate
3. **State File (`state.json`)** — Persists cycle data between runs
4. **Config (`src/config.js`)** — Configurable thresholds and paths

### System Tray App

The tray app is the central controller. It runs as a background process with a system tray icon and manages the entire automation lifecycle.

**Tray icon right-click menu:**

| Menu Item | Action |
|---|---|
| **Status: Next reset in Xh Ym** | Informational, disabled (shows current state) |
| **Sync Now** | Reads timer from claude.ai, realigns cycle |
| **Pause** / **Resume** | Toggles automation on/off without quitting |
| **Open Logs** | Opens the log file in default text editor |
| **Quit** | Stops automation and exits the tray app |

**Internal scheduling:** The tray app uses `setTimeout` to fire the reset-session script at the calculated time. No Windows Task Scheduler dependency.

### CLI Commands

| Command | Action |
|---|---|
| `npm run setup` | First-time setup: opens browser for manual login, saves profile, registers startup, launches tray app |
| `npm run start` | Launches the tray app (normal start after setup is done) |
| `npm run uninstall` | Removes startup entry, cleans up browser profile, stops tray app |

### Execution Flow (per cycle)

```
Tray app timer fires
  → reset-session.js opens browser (persistent profile, headless)
  → navigates to https://claude.ai/settings/usage
  → reads "Resets in X hr Y min" text
  → DECISION:
      IF timer <= 5 min (near reset or already reset):
        → navigate to claude.ai
        → click "New chat"
        → type "hi" and send
        → report back: schedule next run in ~4 hours
      IF timer > 5 min (out of sync):
        → do NOT send a message (save tokens)
        → report back: schedule next run for when timer hits 0
  → tray app updates state.json
  → tray app sets next setTimeout
  → tray app updates status menu item
```

### State File (`state.json`)

```json
{
  "lastRun": "2026-04-03T13:00:00.000Z",
  "lastAction": "sent_message | rescheduled | error",
  "nextScheduledRun": "2026-04-03T17:00:00.000Z",
  "resetTimerObserved": "3 hr 56 min",
  "paused": false,
  "error": null
}
```

### Persistent Browser Profile

- Stored in `./browser-profile/` directory
- Created during `npm run setup` — user logs into claude.ai manually once
- Reused on every subsequent run so no re-authentication needed
- Gitignored

## Windows Startup Integration

The tray app registers itself to start with Windows using one of:

- **Startup folder shortcut** — a `.vbs` script in `shell:startup` that launches the tray app silently (no console window flash)
- Removed cleanly by `npm run uninstall`

The `.vbs` wrapper is needed to avoid a console window appearing on boot:
```vbs
CreateObject("Wscript.Shell").Run "node path\to\src\tray.js", 0, False
```

## Safety Features

### Token Protection
- The script **never sends a message** unless the timer is near zero (within 5 minutes of reset)
- If the cycle is out of sync, it only reschedules — no tokens wasted
- The 5-minute threshold is configurable in `src/config.js`

### Pause
- Tray menu "Pause" stops the timer immediately, no further automation runs
- "Resume" reads the timer and resyncs before scheduling the next run
- Paused state persists in `state.json` — if the app restarts while paused, it stays paused

### Abort on Error
- If 3 consecutive runs fail (can't read timer, can't send message, etc.), the app auto-pauses and shows a Windows notification: "Claude Reset: Auto-paused after 3 errors. Check logs."
- Prevents wasting tokens if claude.ai changes or session expires

### Logging
- Every run appends to `logs/run.log` with timestamp, action taken, timer value observed
- Keeps last 100 entries, rotates automatically
- "Open Logs" menu item for quick access

### Sync Correction
- "Sync Now" tray menu item performs a read-only run: opens settings page, reads timer, adjusts schedule
- No message is sent — purely observational
- Useful after PC sleep/wake or if timing drifted

## Setup Flow

`npm run setup` does the following:

1. Runs `npx playwright install chromium` if not already present
2. Opens a visible Chromium window with the persistent profile directory
3. Navigates to `https://claude.ai/settings/usage`
4. Prompts user in terminal: "Please log in to claude.ai in the browser window. Press Enter when done."
5. Verifies login by checking the settings page loads correctly
6. Reads the current reset timer to establish initial sync
7. Creates a `.vbs` startup script in `shell:startup` folder
8. Launches the tray app
9. Writes initial `state.json`
10. Prints confirmation with next scheduled run time

## Tech Stack

- **Node.js** — runtime
- **Playwright** — browser automation (Chromium, headless after setup)
- **systray2** — lightweight system tray icon and menu (no Electron needed)
- **node-notifier** — Windows toast notifications for errors/status

## File Structure

```
AutomateClaudeCodeLimit/
  package.json              — npm scripts, dependencies
  src/
    tray.js                 — system tray app entry point
    reset-session.js        — Playwright automation (read timer, send message)
    setup.js                — first-time setup flow
    uninstall.js            — cleanup: remove startup entry, browser profile
    config.js               — configurable thresholds and paths
    state.js                — state file read/write helpers
    logger.js               — logging helpers
  state.json                — runtime state (gitignored)
  browser-profile/          — persistent Chromium profile (gitignored)
  logs/
    run.log                 — execution log (gitignored)
  assets/
    icon.ico                — tray icon
  .gitignore
  docs/
    superpowers/
      specs/
        2026-04-03-claude-session-reset-automation-design.md
```

## Edge Cases

| Scenario | Behavior |
|---|---|
| PC wakes from sleep | Tray app detects timer has passed, immediately runs a sync to realign |
| claude.ai UI changed | Script fails gracefully, logs error, does not send message, auto-pauses after 3 failures |
| Already logged out | Script fails to find timer text, logs error, does not send message |
| Timer text format changed | Regex parsing fails gracefully, logs error, auto-pauses after 3 failures |
| Tray app killed unexpectedly | Restarts on next boot via startup entry; reads state.json to recover |
| User manually sends message on claude.ai | Next run reads the updated timer and resyncs automatically |

## Out of Scope

- Multi-account support
- Linux/macOS support (Windows only)
- Claude Code CLI limits (only claude.ai web)
- Weekly limit management (only session limits)
- Electron or heavy GUI frameworks
