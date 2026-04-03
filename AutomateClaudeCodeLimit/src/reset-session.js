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
