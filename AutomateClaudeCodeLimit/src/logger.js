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
