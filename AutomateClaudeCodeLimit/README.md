# Claude Session Reset

A Windows system tray app that automatically keeps your Claude Pro session limits cycling by sending a minimal message when the 4-hour reset timer expires.

## The Problem

Claude Pro has a rolling 4-hour session usage limit. Once you hit the cap, the timer counts down to reset. But if the reset happens while you're away, the **next** 4-hour window doesn't start until you manually send a message — wasting hours of potential usage.

## The Solution

This tool sits in your system tray and watches the reset timer on `claude.ai/settings/usage`. When the timer is about to hit zero, it automatically sends a short "hi" message to start the next cycle immediately.

**Key safety feature:** The script **never sends a message** unless the timer is within 5 minutes of resetting. If the timing is off, it only reschedules — no tokens wasted.

## How It Works

```
Tray app timer fires
  -> Opens headless browser (your saved login session)
  -> Reads "Resets in X hr Y min" from claude.ai/settings/usage
  -> If timer <= 5 min: sends "hi" in a new chat, schedules next run in 4 hours
  -> If timer > 5 min: reschedules to check when timer expires (no message sent)
```

## Requirements

- **Windows 10/11**
- **Node.js 18+** ([download](https://nodejs.org/))
- **Claude Pro account** (with active session limits)

## Quick Start

```bash
# Clone the repo
git clone https://github.com/bucecto123/AutomateClaudeCodeLimit.git
cd AutomateClaudeCodeLimit

# Install dependencies
npm install

# Run setup (opens browser for one-time login)
npm run setup
```

Setup will:
1. Install Playwright's Chromium browser
2. Open a browser window — **log in to claude.ai**
3. Press Enter in the terminal when you're logged in
4. Read the current reset timer to sync
5. Register the app to start with Windows
6. Launch the tray icon

That's it. The tray icon appears and manages everything from there.

## Tray Menu

Right-click the tray icon:

| Menu Item | What It Does |
|---|---|
| **Status: Next reset in Xh Ym** | Shows when the next check is scheduled |
| **Sync Now** | Reads the timer from claude.ai and realigns the schedule |
| **Pause / Resume** | Temporarily stop/start the automation |
| **Open Logs** | Opens the log file in Notepad |
| **Quit** | Stops the app and exits |

## Commands

| Command | Description |
|---|---|
| `npm run setup` | First-time setup (login + startup registration) |
| `npm run start` | Start the tray app manually |
| `npm run uninstall` | Remove startup entry, browser profile, state, and logs |

## Configuration

Edit `src/config.js` to customize:

| Setting | Default | Description |
|---|---|---|
| `CYCLE_DURATION_MS` | 4 hours | How long a session cycle lasts |
| `NEAR_RESET_THRESHOLD_MS` | 5 minutes | Only send a message if timer is within this window |
| `RETRY_DELAY_MS` | 30 minutes | How long to wait before retrying after an error |
| `MAX_CONSECUTIVE_ERRORS` | 3 | Auto-pause after this many consecutive failures |
| `MESSAGE_TEXT` | `"hi"` | The message to send |

## Safety Features

- **Token protection** — Never sends a message unless the timer is near zero
- **Auto-pause on errors** — Pauses and sends a Windows notification after 3 consecutive failures
- **Sleep/wake recovery** — Detects when the PC wakes from sleep and resyncs
- **Logging** — Every action is logged to `logs/run.log` (auto-rotates at 100 entries)
- **Pause/Resume** — One click to stop the automation at any time

## How It Starts with Windows

Setup creates a small `.vbs` script in your Windows Startup folder (`shell:startup`) that launches the tray app silently — no console window flash on boot.

To remove it: `npm run uninstall` or delete `ClaudeSessionReset.vbs` from your Startup folder.

## Troubleshooting

**Tray icon doesn't appear after setup**
- Try `npm run start` manually
- Check if Node.js is in your PATH

**"Could not find timer text on page"**
- Your login session may have expired. Run `npm run setup` again to re-login

**Auto-paused after errors**
- Click "Open Logs" in the tray menu to see what went wrong
- Click "Resume" to restart, or run "Sync Now" to realign

**Session expired / need to re-login**
- Run `npm run uninstall` then `npm run setup` to start fresh

## Running Tests

```bash
node --test tests/*.test.js
```

## Project Structure

```
src/
  tray.js             - System tray app (main entry point)
  reset-session.js    - Playwright automation (read timer, send message)
  scheduler.js        - Timer with sleep/wake recovery
  setup.js            - First-time setup flow
  uninstall.js        - Cleanup script
  config.js           - All configurable constants
  state.js            - State persistence (state.json)
  logger.js           - Log file management
  timer-parser.js     - Parse "Resets in X hr Y min" text
```

## License

MIT
