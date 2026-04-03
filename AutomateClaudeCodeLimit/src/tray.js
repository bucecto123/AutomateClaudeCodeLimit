import systray2 from 'systray2';
const SysTray = systray2.default || systray2;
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
