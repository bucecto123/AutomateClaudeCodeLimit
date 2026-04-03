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
