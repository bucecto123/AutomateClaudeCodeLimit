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
