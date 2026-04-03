# Claude Session Reset Automation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Windows system tray app that automatically sends a "hi" message on claude.ai when the 4-hour session limit resets, keeping usage cycles continuous.

**Architecture:** A Node.js tray app (systray2) runs persistently in the background, using Playwright to automate Chromium. It reads the reset timer from claude.ai/settings/usage, sends a message only when the timer is near zero, and reschedules itself using internal setTimeout. State persists in a JSON file.

**Tech Stack:** Node.js, Playwright (Chromium), systray2, node-notifier

---

## File Structure

```
AutomateClaudeCodeLimit/
  package.json              — scripts: setup, start, uninstall
  .gitignore                — ignore state, profile, logs, node_modules
  assets/
    icon.ico                — tray icon (16x16 or 32x32 .ico)
  src/
    config.js               — all configurable constants
    state.js                — read/write state.json
    logger.js               — append to logs/run.log with rotation
    timer-parser.js         — parse "Resets in X hr Y min" text to milliseconds
    reset-session.js        — Playwright: read timer, send message
    scheduler.js            — setTimeout wrapper with sleep/wake recovery
    tray.js                 — system tray app entry point
    setup.js                — first-time setup: login + startup registration
    uninstall.js            — remove startup entry + browser profile
```

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `.gitignore`
- Create: `src/config.js`
- Create: `assets/icon.ico`

- [ ] **Step 1: Initialize package.json**

```json
{
  "name": "claude-session-reset",
  "version": "1.0.0",
  "description": "Auto-reset Claude session limits via system tray app",
  "private": true,
  "type": "module",
  "scripts": {
    "setup": "node src/setup.js",
    "start": "node src/tray.js",
    "uninstall": "node src/uninstall.js"
  },
  "dependencies": {
    "playwright": "^1.52.0",
    "systray2": "^1.2.0",
    "node-notifier": "^10.0.1"
  }
}
```

- [ ] **Step 2: Create .gitignore**

```
node_modules/
state.json
browser-profile/
logs/
```

- [ ] **Step 3: Create src/config.js**

```js
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

export const CONFIG = {
  // Paths
  ROOT_DIR,
  BROWSER_PROFILE_DIR: path.join(ROOT_DIR, 'browser-profile'),
  STATE_FILE: path.join(ROOT_DIR, 'state.json'),
  LOG_FILE: path.join(ROOT_DIR, 'logs', 'run.log'),
  ICON_PATH: path.join(ROOT_DIR, 'assets', 'icon.ico'),

  // URLs
  USAGE_URL: 'https://claude.ai/settings/usage',
  CHAT_URL: 'https://claude.ai',

  // Timing
  CYCLE_DURATION_MS: 4 * 60 * 60 * 1000, // 4 hours
  NEAR_RESET_THRESHOLD_MS: 5 * 60 * 1000, // 5 minutes
  RETRY_DELAY_MS: 30 * 60 * 1000,         // 30 minutes on error
  SLEEP_CHECK_INTERVAL_MS: 60 * 1000,     // 1 minute interval for sleep detection

  // Safety
  MAX_CONSECUTIVE_ERRORS: 3,
  MAX_LOG_ENTRIES: 100,

  // Browser
  NAVIGATION_TIMEOUT_MS: 30000,
  MESSAGE_TEXT: 'hi',
};
```

- [ ] **Step 4: Create a placeholder tray icon**

Download or create a simple 32x32 .ico file. For now, create a minimal one:

Run: `mkdir -p assets`

We'll use a simple colored square. For a real icon, replace `assets/icon.ico` later. For now, generate a minimal valid .ico:

```bash
# We'll create this programmatically in setup or use a bundled one.
# For now just ensure the directory exists.
mkdir -p assets
```

Note: A real .ico file must be provided. We'll create a script to generate one in the setup task, or the user can drop one in. For development, systray2 works without an icon (just shows text).

- [ ] **Step 5: Install dependencies**

Run: `npm install`
Expected: `node_modules/` created, `package-lock.json` generated.

- [ ] **Step 6: Install Playwright Chromium**

Run: `npx playwright install chromium`
Expected: Chromium browser downloaded to Playwright's cache.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json .gitignore src/config.js
git commit -m "feat: project scaffolding with config and dependencies"
```

---

### Task 2: State Management

**Files:**
- Create: `src/state.js`
- Create: `tests/state.test.js`

- [ ] **Step 1: Write the failing test**

Create `tests/state.test.js`:

```js
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { readState, writeState, DEFAULT_STATE } from '../src/state.js';

const TEST_STATE_FILE = path.join(import.meta.dirname, 'test-state.json');

describe('state', () => {
  afterEach(() => {
    if (fs.existsSync(TEST_STATE_FILE)) fs.unlinkSync(TEST_STATE_FILE);
  });

  it('returns default state when file does not exist', () => {
    const state = readState(TEST_STATE_FILE);
    assert.deepStrictEqual(state, DEFAULT_STATE);
  });

  it('writes and reads state', () => {
    const state = {
      ...DEFAULT_STATE,
      lastRun: '2026-04-03T13:00:00.000Z',
      lastAction: 'sent_message',
    };
    writeState(state, TEST_STATE_FILE);
    const read = readState(TEST_STATE_FILE);
    assert.deepStrictEqual(read, state);
  });

  it('returns default state when file is corrupted', () => {
    fs.writeFileSync(TEST_STATE_FILE, 'not json');
    const state = readState(TEST_STATE_FILE);
    assert.deepStrictEqual(state, DEFAULT_STATE);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/state.test.js`
Expected: FAIL — module `../src/state.js` not found.

- [ ] **Step 3: Write implementation**

Create `src/state.js`:

```js
import fs from 'fs';
import { CONFIG } from './config.js';

export const DEFAULT_STATE = {
  lastRun: null,
  lastAction: null,
  nextScheduledRun: null,
  resetTimerObserved: null,
  paused: false,
  consecutiveErrors: 0,
  error: null,
};

export function readState(filePath = CONFIG.STATE_FILE) {
  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function writeState(state, filePath = CONFIG.STATE_FILE) {
  fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/state.test.js`
Expected: 3 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/state.js tests/state.test.js
git commit -m "feat: add state management with read/write and defaults"
```

---

### Task 3: Logger

**Files:**
- Create: `src/logger.js`
- Create: `tests/logger.test.js`

- [ ] **Step 1: Write the failing test**

Create `tests/logger.test.js`:

```js
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { log, readLog } from '../src/logger.js';

const TEST_LOG_DIR = path.join(import.meta.dirname, 'test-logs');
const TEST_LOG_FILE = path.join(TEST_LOG_DIR, 'run.log');

describe('logger', () => {
  beforeEach(() => {
    fs.mkdirSync(TEST_LOG_DIR, { recursive: true });
  });

  afterEach(() => {
    fs.rmSync(TEST_LOG_DIR, { recursive: true, force: true });
  });

  it('creates log file and appends entry', () => {
    log('sent_message', 'Resets in 0 hr 3 min', TEST_LOG_FILE);
    const content = fs.readFileSync(TEST_LOG_FILE, 'utf-8');
    assert.ok(content.includes('sent_message'));
    assert.ok(content.includes('Resets in 0 hr 3 min'));
  });

  it('rotates log when exceeding max entries', () => {
    for (let i = 0; i < 105; i++) {
      log(`action_${i}`, `timer_${i}`, TEST_LOG_FILE, 100);
    }
    const lines = readLog(TEST_LOG_FILE);
    assert.ok(lines.length <= 100);
    assert.ok(lines[lines.length - 1].includes('action_104'));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/logger.test.js`
Expected: FAIL — module `../src/logger.js` not found.

- [ ] **Step 3: Write implementation**

Create `src/logger.js`:

```js
import fs from 'fs';
import path from 'path';
import { CONFIG } from './config.js';

export function log(action, timerValue, logFile = CONFIG.LOG_FILE, maxEntries = CONFIG.MAX_LOG_ENTRIES) {
  const dir = path.dirname(logFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const timestamp = new Date().toISOString();
  const entry = `[${timestamp}] action=${action} timer="${timerValue}"`;

  fs.appendFileSync(logFile, entry + '\n');

  // Rotate if needed
  const lines = fs.readFileSync(logFile, 'utf-8').split('\n').filter(Boolean);
  if (lines.length > maxEntries) {
    const trimmed = lines.slice(lines.length - maxEntries);
    fs.writeFileSync(logFile, trimmed.join('\n') + '\n');
  }
}

export function readLog(logFile = CONFIG.LOG_FILE) {
  try {
    return fs.readFileSync(logFile, 'utf-8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/logger.test.js`
Expected: 2 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/logger.js tests/logger.test.js
git commit -m "feat: add logger with rotation support"
```

---

### Task 4: Timer Parser

**Files:**
- Create: `src/timer-parser.js`
- Create: `tests/timer-parser.test.js`

- [ ] **Step 1: Write the failing test**

Create `tests/timer-parser.test.js`:

```js
import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseResetTimer } from '../src/timer-parser.js';

describe('parseResetTimer', () => {
  it('parses "Resets in 3 hr 56 min"', () => {
    const ms = parseResetTimer('Resets in 3 hr 56 min');
    assert.strictEqual(ms, (3 * 60 + 56) * 60 * 1000);
  });

  it('parses "Resets in 0 hr 5 min"', () => {
    const ms = parseResetTimer('Resets in 0 hr 5 min');
    assert.strictEqual(ms, 5 * 60 * 1000);
  });

  it('parses "Resets in 4 hr 0 min"', () => {
    const ms = parseResetTimer('Resets in 4 hr 0 min');
    assert.strictEqual(ms, 4 * 60 * 60 * 1000);
  });

  it('parses "Resets in 59 min"', () => {
    const ms = parseResetTimer('Resets in 59 min');
    assert.strictEqual(ms, 59 * 60 * 1000);
  });

  it('returns null for unrecognized text', () => {
    const ms = parseResetTimer('Something unexpected');
    assert.strictEqual(ms, null);
  });

  it('returns 0 for "Resets in 0 min"', () => {
    const ms = parseResetTimer('Resets in 0 min');
    assert.strictEqual(ms, 0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/timer-parser.test.js`
Expected: FAIL — module `../src/timer-parser.js` not found.

- [ ] **Step 3: Write implementation**

Create `src/timer-parser.js`:

```js
/**
 * Parses the reset timer text from claude.ai/settings/usage.
 * Examples: "Resets in 3 hr 56 min", "Resets in 59 min", "Resets in 0 hr 5 min"
 * Returns milliseconds remaining, or null if text is unrecognized.
 */
export function parseResetTimer(text) {
  // Match "Resets in X hr Y min"
  const hrMinMatch = text.match(/Resets in (\d+)\s*hr\s+(\d+)\s*min/);
  if (hrMinMatch) {
    const hours = parseInt(hrMinMatch[1], 10);
    const minutes = parseInt(hrMinMatch[2], 10);
    return (hours * 60 + minutes) * 60 * 1000;
  }

  // Match "Resets in Y min" (no hours)
  const minMatch = text.match(/Resets in (\d+)\s*min/);
  if (minMatch) {
    const minutes = parseInt(minMatch[1], 10);
    return minutes * 60 * 1000;
  }

  return null;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/timer-parser.test.js`
Expected: 6 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/timer-parser.js tests/timer-parser.test.js
git commit -m "feat: add timer parser for reset countdown text"
```

---

### Task 5: Reset Session (Playwright Automation)

**Files:**
- Create: `src/reset-session.js`

This module is the core Playwright automation. It cannot be unit-tested in isolation (requires a real browser + claude.ai), so we test it via manual verification during setup.

- [ ] **Step 1: Write reset-session.js**

Create `src/reset-session.js`:

```js
import { chromium } from 'playwright';
import { CONFIG } from './config.js';
import { parseResetTimer } from './timer-parser.js';
import { log } from './logger.js';

/**
 * Runs a single reset-session cycle.
 * Returns: { action: 'sent_message' | 'rescheduled' | 'error', nextRunMs: number, timerText: string | null }
 */
export async function runResetSession() {
  let browser;
  try {
    browser = await chromium.launchPersistentContext(CONFIG.BROWSER_PROFILE_DIR, {
      headless: true,
      timeout: CONFIG.NAVIGATION_TIMEOUT_MS,
    });

    const page = await browser.newPage();

    // Navigate to usage settings
    await page.goto(CONFIG.USAGE_URL, { waitUntil: 'networkidle', timeout: CONFIG.NAVIGATION_TIMEOUT_MS });

    // Read the reset timer text — look for "Resets in ..." under "Current session"
    const timerText = await page.evaluate(() => {
      const elements = document.querySelectorAll('*');
      for (const el of elements) {
        if (el.textContent && el.textContent.match(/Resets in \d+/) && el.children.length === 0) {
          return el.textContent.trim();
        }
      }
      return null;
    });

    if (!timerText) {
      log('error', 'Could not find timer text on page');
      return { action: 'error', nextRunMs: CONFIG.RETRY_DELAY_MS, timerText: null };
    }

    const remainingMs = parseResetTimer(timerText);
    if (remainingMs === null) {
      log('error', `Unrecognized timer format: "${timerText}"`);
      return { action: 'error', nextRunMs: CONFIG.RETRY_DELAY_MS, timerText };
    }

    log('check', timerText);

    // If near reset (within threshold), send a message
    if (remainingMs <= CONFIG.NEAR_RESET_THRESHOLD_MS) {
      // Wait for the remaining time if any
      if (remainingMs > 0) {
        await new Promise(resolve => setTimeout(resolve, remainingMs + 5000)); // +5s buffer
      }

      // Navigate to claude.ai and start a new chat
      await page.goto(CONFIG.CHAT_URL, { waitUntil: 'networkidle', timeout: CONFIG.NAVIGATION_TIMEOUT_MS });

      // Click "New chat" if not already on a fresh chat
      // The main page typically opens to a new chat, but let's ensure it
      // Look for the message input
      const inputSelector = '[contenteditable="true"], textarea[placeholder]';
      await page.waitForSelector(inputSelector, { timeout: 10000 });

      // Type and send the message
      await page.click(inputSelector);
      await page.keyboard.type(CONFIG.MESSAGE_TEXT);
      await page.keyboard.press('Enter');

      // Wait briefly for the message to be sent
      await new Promise(resolve => setTimeout(resolve, 3000));

      log('sent_message', timerText);
      return { action: 'sent_message', nextRunMs: CONFIG.CYCLE_DURATION_MS, timerText };
    }

    // Not near reset — reschedule for when timer expires
    log('rescheduled', timerText);
    return { action: 'rescheduled', nextRunMs: remainingMs, timerText };

  } catch (err) {
    log('error', `Exception: ${err.message}`);
    return { action: 'error', nextRunMs: CONFIG.RETRY_DELAY_MS, timerText: null };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}
```

- [ ] **Step 2: Verify module imports cleanly**

Run: `node -e "import('./src/reset-session.js').then(() => console.log('OK')).catch(e => console.error(e.message))"`
Expected: "OK" (module loads without syntax errors).

- [ ] **Step 3: Commit**

```bash
git add src/reset-session.js
git commit -m "feat: add Playwright reset-session automation"
```

---

### Task 6: Scheduler (setTimeout with Sleep/Wake Recovery)

**Files:**
- Create: `src/scheduler.js`
- Create: `tests/scheduler.test.js`

- [ ] **Step 1: Write the failing test**

Create `tests/scheduler.test.js`:

```js
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert';
import { Scheduler } from '../src/scheduler.js';

describe('Scheduler', () => {
  let scheduler;

  afterEach(() => {
    if (scheduler) scheduler.stop();
  });

  it('fires callback after delay', async () => {
    let fired = false;
    scheduler = new Scheduler(() => { fired = true; });
    scheduler.scheduleIn(50); // 50ms
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.strictEqual(fired, true);
  });

  it('cancels scheduled callback on stop', async () => {
    let fired = false;
    scheduler = new Scheduler(() => { fired = true; });
    scheduler.scheduleIn(50);
    scheduler.stop();
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.strictEqual(fired, false);
  });

  it('reports next run time', () => {
    scheduler = new Scheduler(() => {});
    scheduler.scheduleIn(60000);
    const next = scheduler.getNextRunTime();
    assert.ok(next instanceof Date);
    assert.ok(next.getTime() > Date.now());
    assert.ok(next.getTime() <= Date.now() + 61000);
  });

  it('detects sleep/wake by checking elapsed time', async () => {
    let fired = false;
    scheduler = new Scheduler(() => { fired = true; }, { sleepCheckIntervalMs: 20 });
    // Schedule far in the future
    scheduler.scheduleIn(100000);
    // Manually simulate that the target time has passed (mock sleep)
    scheduler._nextRunAt = Date.now() - 1000;
    // Wait for sleep check to detect it
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.strictEqual(fired, true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/scheduler.test.js`
Expected: FAIL — module `../src/scheduler.js` not found.

- [ ] **Step 3: Write implementation**

Create `src/scheduler.js`:

```js
import { CONFIG } from './config.js';

export class Scheduler {
  constructor(callback, options = {}) {
    this._callback = callback;
    this._timerId = null;
    this._sleepCheckId = null;
    this._nextRunAt = null;
    this._sleepCheckIntervalMs = options.sleepCheckIntervalMs || CONFIG.SLEEP_CHECK_INTERVAL_MS;
  }

  /**
   * Schedule the callback to fire in `delayMs` milliseconds.
   * Also starts a periodic sleep-detection check.
   */
  scheduleIn(delayMs) {
    this.stop();
    this._nextRunAt = Date.now() + delayMs;

    this._timerId = setTimeout(() => {
      this._fire();
    }, delayMs);

    // Sleep/wake detection: check periodically if we've overshot the target time
    this._sleepCheckId = setInterval(() => {
      if (this._nextRunAt && Date.now() >= this._nextRunAt) {
        this._fire();
      }
    }, this._sleepCheckIntervalMs);
  }

  stop() {
    if (this._timerId) {
      clearTimeout(this._timerId);
      this._timerId = null;
    }
    if (this._sleepCheckId) {
      clearInterval(this._sleepCheckId);
      this._sleepCheckId = null;
    }
    this._nextRunAt = null;
  }

  getNextRunTime() {
    return this._nextRunAt ? new Date(this._nextRunAt) : null;
  }

  _fire() {
    this.stop();
    this._callback();
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/scheduler.test.js`
Expected: 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/scheduler.js tests/scheduler.test.js
git commit -m "feat: add scheduler with sleep/wake recovery"
```

---

### Task 7: System Tray App

**Files:**
- Create: `src/tray.js`

This is the main entry point. It wires together systray2, the scheduler, reset-session, and state management.

- [ ] **Step 1: Write tray.js**

Create `src/tray.js`:

```js
import SysTray from 'systray2';
import notifier from 'node-notifier';
import fs from 'fs';
import path from 'path';
import { CONFIG } from './config.js';
import { readState, writeState } from './state.js';
import { log } from './logger.js';
import { Scheduler } from './scheduler.js';
import { runResetSession } from './reset-session.js';

// --- Menu Items (mutable references for dynamic updates) ---

const statusItem = {
  title: 'Status: Starting...',
  tooltip: 'Current automation status',
  enabled: false,
};

const syncItem = {
  title: 'Sync Now',
  tooltip: 'Read timer and realign schedule',
  enabled: true,
};

const pauseItem = {
  title: 'Pause',
  tooltip: 'Pause/resume automation',
  enabled: true,
};

const openLogsItem = {
  title: 'Open Logs',
  tooltip: 'Open the log file',
  enabled: true,
};

const quitItem = {
  title: 'Quit',
  tooltip: 'Stop and exit',
  enabled: true,
};

// --- State ---

let state = readState();
const scheduler = new Scheduler(onSchedulerFire);

// --- Core Logic ---

async function onSchedulerFire() {
  if (state.paused) return;

  updateStatus('Running...');
  const result = await runResetSession();

  state.lastRun = new Date().toISOString();
  state.lastAction = result.action;
  state.resetTimerObserved = result.timerText;

  if (result.action === 'error') {
    state.consecutiveErrors++;
    state.error = result.timerText || 'Unknown error';

    if (state.consecutiveErrors >= CONFIG.MAX_CONSECUTIVE_ERRORS) {
      state.paused = true;
      pauseItem.title = 'Resume';
      updateTrayItem(pauseItem);
      notifier.notify({
        title: 'Claude Reset',
        message: `Auto-paused after ${CONFIG.MAX_CONSECUTIVE_ERRORS} errors. Check logs.`,
      });
      updateStatus('Paused (errors)');
      writeState(state);
      return;
    }
  } else {
    state.consecutiveErrors = 0;
    state.error = null;
  }

  // Schedule next run
  const nextRunAt = new Date(Date.now() + result.nextRunMs);
  state.nextScheduledRun = nextRunAt.toISOString();
  writeState(state);

  scheduler.scheduleIn(result.nextRunMs);
  updateStatus(formatNextRun(nextRunAt));
}

async function syncNow() {
  updateStatus('Syncing...');
  syncItem.enabled = false;
  updateTrayItem(syncItem);

  const result = await runResetSession();
  state.lastRun = new Date().toISOString();
  state.lastAction = result.action;
  state.resetTimerObserved = result.timerText;

  if (result.action !== 'error') {
    state.consecutiveErrors = 0;
    state.error = null;
  }

  const nextRunAt = new Date(Date.now() + result.nextRunMs);
  state.nextScheduledRun = nextRunAt.toISOString();
  writeState(state);

  scheduler.scheduleIn(result.nextRunMs);
  updateStatus(formatNextRun(nextRunAt));

  syncItem.enabled = true;
  updateTrayItem(syncItem);
}

function togglePause() {
  state.paused = !state.paused;
  writeState(state);

  if (state.paused) {
    scheduler.stop();
    pauseItem.title = 'Resume';
    updateStatus('Paused');
  } else {
    pauseItem.title = 'Pause';
    // Resume by syncing
    syncNow();
  }
  updateTrayItem(pauseItem);
}

function openLogs() {
  const logDir = path.dirname(CONFIG.LOG_FILE);
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  if (!fs.existsSync(CONFIG.LOG_FILE)) fs.writeFileSync(CONFIG.LOG_FILE, '');

  // Open with default text editor on Windows
  import('child_process').then(({ exec }) => {
    exec(`notepad "${CONFIG.LOG_FILE}"`);
  });
}

// --- Helpers ---

function formatNextRun(date) {
  const diff = date.getTime() - Date.now();
  const hours = Math.floor(diff / 3600000);
  const minutes = Math.floor((diff % 3600000) / 60000);
  return `Next reset in ${hours}h ${minutes}m`;
}

let systrayInstance;

function updateStatus(text) {
  statusItem.title = `Status: ${text}`;
  updateTrayItem(statusItem);
}

function updateTrayItem(item) {
  if (systrayInstance) {
    systrayInstance.sendAction({ type: 'update-item', item });
  }
}

// --- Tray Setup ---

// Read icon as base64 if it exists, otherwise use empty string
let iconBase64 = '';
if (fs.existsSync(CONFIG.ICON_PATH)) {
  iconBase64 = fs.readFileSync(CONFIG.ICON_PATH).toString('base64');
}

systrayInstance = new SysTray({
  menu: {
    icon: iconBase64,
    title: 'Claude Reset',
    tooltip: 'Claude Session Reset Automation',
    items: [
      statusItem,
      SysTray.separator,
      syncItem,
      pauseItem,
      openLogsItem,
      SysTray.separator,
      quitItem,
    ],
  },
  debug: false,
  copyDir: false,
});

systrayInstance.onClick(action => {
  if (action.item === syncItem || action.item.title === syncItem.title) {
    syncNow();
  } else if (action.item === pauseItem || action.item.title === pauseItem.title || action.item.title === 'Resume') {
    togglePause();
  } else if (action.item === openLogsItem || action.item.title === openLogsItem.title) {
    openLogs();
  } else if (action.item === quitItem || action.item.title === quitItem.title) {
    scheduler.stop();
    log('quit', 'User quit from tray');
    systrayInstance.kill(false);
    process.exit(0);
  }
});

systrayInstance.ready().then(() => {
  console.log('Tray app started.');

  // On startup: check if paused, otherwise sync
  if (state.paused) {
    pauseItem.title = 'Resume';
    updateTrayItem(pauseItem);
    updateStatus('Paused');
  } else {
    syncNow();
  }
});
```

- [ ] **Step 2: Verify module imports cleanly**

Run: `node -e "import('./src/tray.js').catch(e => console.error(e.message))"`
Expected: May fail at runtime (no browser profile yet), but should not have syntax errors. If systray2 binary isn't found, that's expected — it downloads on first use.

- [ ] **Step 3: Commit**

```bash
git add src/tray.js
git commit -m "feat: add system tray app with scheduling and menu"
```

---

### Task 8: Setup Script

**Files:**
- Create: `src/setup.js`

- [ ] **Step 1: Write setup.js**

Create `src/setup.js`:

```js
import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { CONFIG } from './config.js';
import { writeState, DEFAULT_STATE } from './state.js';
import { parseResetTimer } from './timer-parser.js';
import { log } from './logger.js';

function prompt(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise(resolve => {
    rl.question(question, answer => {
      rl.close();
      resolve(answer);
    });
  });
}

async function setup() {
  console.log('=== Claude Session Reset — Setup ===\n');

  // Step 1: Install Playwright Chromium if needed
  console.log('1. Ensuring Playwright Chromium is installed...');
  const { execSync } = await import('child_process');
  try {
    execSync('npx playwright install chromium', { stdio: 'inherit' });
  } catch {
    console.error('Failed to install Chromium. Please run: npx playwright install chromium');
    process.exit(1);
  }

  // Step 2: Open browser for login
  console.log('\n2. Opening browser for login...');
  console.log('   Please log in to claude.ai in the browser window.\n');

  const browser = await chromium.launchPersistentContext(CONFIG.BROWSER_PROFILE_DIR, {
    headless: false,
    timeout: 0, // No timeout for login
  });

  const page = await browser.newPage();
  await page.goto(CONFIG.USAGE_URL);

  await prompt('Press Enter after you have logged in and can see the Usage settings page...');

  // Step 3: Read timer to verify and establish sync
  console.log('\n3. Reading reset timer...');
  await page.reload({ waitUntil: 'networkidle' });

  const timerText = await page.evaluate(() => {
    const elements = document.querySelectorAll('*');
    for (const el of elements) {
      if (el.textContent && el.textContent.match(/Resets in \d+/) && el.children.length === 0) {
        return el.textContent.trim();
      }
    }
    return null;
  });

  await browser.close();

  if (!timerText) {
    console.error('Could not find the reset timer on the page.');
    console.error('Make sure you are on https://claude.ai/settings/usage and logged in.');
    process.exit(1);
  }

  const remainingMs = parseResetTimer(timerText);
  if (remainingMs === null) {
    console.error(`Unrecognized timer format: "${timerText}"`);
    process.exit(1);
  }

  console.log(`   Timer found: "${timerText}"`);

  // Step 4: Write initial state
  const nextRun = new Date(Date.now() + remainingMs);
  const state = {
    ...DEFAULT_STATE,
    lastRun: new Date().toISOString(),
    lastAction: 'setup',
    nextScheduledRun: nextRun.toISOString(),
    resetTimerObserved: timerText,
  };
  writeState(state);
  log('setup', timerText);

  // Step 5: Register startup
  console.log('\n4. Registering Windows startup...');
  registerStartup();

  // Step 6: Launch tray app
  console.log('\n5. Launching tray app...');
  const { spawn } = await import('child_process');
  spawn('node', [path.join(CONFIG.ROOT_DIR, 'src', 'tray.js')], {
    detached: true,
    stdio: 'ignore',
  }).unref();

  console.log('\n=== Setup Complete ===');
  console.log(`Next scheduled check: ${nextRun.toLocaleString()}`);
  console.log('The tray icon should appear in your system tray.');
  console.log('\nTo stop: right-click tray icon → Quit, or run: npm run uninstall');
}

function registerStartup() {
  const startupDir = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  const vbsPath = path.join(startupDir, 'ClaudeSessionReset.vbs');
  const nodePath = process.execPath;
  const trayScript = path.join(CONFIG.ROOT_DIR, 'src', 'tray.js');

  const vbsContent = `CreateObject("Wscript.Shell").Run """${nodePath}"" ""${trayScript}""", 0, False`;

  fs.writeFileSync(vbsPath, vbsContent);
  console.log(`   Startup script created: ${vbsPath}`);
}

setup().catch(err => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
```

- [ ] **Step 2: Verify module imports cleanly**

Run: `node -e "import('./src/setup.js').catch(() => {})"`
Expected: Will start running setup, but that's fine — we just verify no syntax errors. Press Ctrl+C to abort.

- [ ] **Step 3: Commit**

```bash
git add src/setup.js
git commit -m "feat: add setup script with login flow and startup registration"
```

---

### Task 9: Uninstall Script

**Files:**
- Create: `src/uninstall.js`

- [ ] **Step 1: Write uninstall.js**

Create `src/uninstall.js`:

```js
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { CONFIG } from './config.js';

function uninstall() {
  console.log('=== Claude Session Reset — Uninstall ===\n');

  // Step 1: Remove startup entry
  const startupDir = path.join(process.env.APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup');
  const vbsPath = path.join(startupDir, 'ClaudeSessionReset.vbs');

  if (fs.existsSync(vbsPath)) {
    fs.unlinkSync(vbsPath);
    console.log('1. Removed startup script.');
  } else {
    console.log('1. No startup script found (already removed).');
  }

  // Step 2: Kill running tray process
  console.log('2. Stopping any running tray processes...');
  try {
    execSync('taskkill /F /FI "WINDOWTITLE eq Claude Reset" 2>nul', { stdio: 'ignore' });
  } catch {
    // Process may not be running, that's fine
  }

  // Step 3: Clean up browser profile
  if (fs.existsSync(CONFIG.BROWSER_PROFILE_DIR)) {
    fs.rmSync(CONFIG.BROWSER_PROFILE_DIR, { recursive: true, force: true });
    console.log('3. Removed browser profile.');
  } else {
    console.log('3. No browser profile found.');
  }

  // Step 4: Clean up state and logs
  if (fs.existsSync(CONFIG.STATE_FILE)) {
    fs.unlinkSync(CONFIG.STATE_FILE);
    console.log('4. Removed state file.');
  }

  const logsDir = path.join(CONFIG.ROOT_DIR, 'logs');
  if (fs.existsSync(logsDir)) {
    fs.rmSync(logsDir, { recursive: true, force: true });
    console.log('5. Removed logs.');
  }

  console.log('\n=== Uninstall Complete ===');
  console.log('All automation removed. You can reinstall anytime with: npm run setup');
}

uninstall();
```

- [ ] **Step 3: Verify module imports cleanly**

Run: `node -e "import('./src/uninstall.js').catch(e => console.error(e.message))"`
Expected: Will try to uninstall (nothing to remove), should not crash with syntax errors.

- [ ] **Step 4: Commit**

```bash
git add src/uninstall.js
git commit -m "feat: add uninstall script to remove startup and clean up"
```

---

### Task 10: Integration Test (Manual)

**Files:** None — this is a manual verification task.

- [ ] **Step 1: Run setup**

Run: `npm run setup`

Expected:
1. Chromium opens to claude.ai/settings/usage
2. You log in
3. Press Enter in terminal
4. Timer text is printed
5. Startup .vbs file created in Windows Startup folder
6. Tray icon appears in system tray

- [ ] **Step 2: Verify tray menu**

Right-click the tray icon. Expected menu items:
- Status: Next reset in Xh Ym
- ---
- Sync Now
- Pause
- Open Logs
- ---
- Quit

- [ ] **Step 3: Test Sync Now**

Click "Sync Now". Expected: Status updates briefly to "Syncing..." then shows updated next reset time.

- [ ] **Step 4: Test Pause/Resume**

Click "Pause". Expected: Status shows "Paused", menu item changes to "Resume".
Click "Resume". Expected: Syncs and shows next reset time.

- [ ] **Step 5: Test Open Logs**

Click "Open Logs". Expected: Notepad opens with log entries.

- [ ] **Step 6: Test Quit**

Click "Quit". Expected: Tray icon disappears, process exits.

- [ ] **Step 7: Verify startup registration**

Check `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\` for `ClaudeSessionReset.vbs`.

- [ ] **Step 8: Test uninstall**

Run: `npm run uninstall`

Expected:
1. Startup script removed
2. Browser profile removed
3. State file removed
4. Logs removed

- [ ] **Step 9: Commit any fixes from integration testing**

```bash
git add -A
git commit -m "fix: integration test fixes"
```

(Only if changes were needed.)

---

### Task 11: Final Cleanup

**Files:**
- Verify: all files listed in file structure exist
- Verify: `.gitignore` covers everything

- [ ] **Step 1: Verify file structure**

Run: `find . -type f -not -path './node_modules/*' -not -path './browser-profile/*' -not -path './.git/*' | sort`

Expected output should match the file structure in the spec.

- [ ] **Step 2: Run all tests**

Run: `node --test tests/*.test.js`
Expected: All tests pass.

- [ ] **Step 3: Final commit**

```bash
git add -A
git commit -m "chore: final cleanup and verification"
```

(Only if there are changes.)
