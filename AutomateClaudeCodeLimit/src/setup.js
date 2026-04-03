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
