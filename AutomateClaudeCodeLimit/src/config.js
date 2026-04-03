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
