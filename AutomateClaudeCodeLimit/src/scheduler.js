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
