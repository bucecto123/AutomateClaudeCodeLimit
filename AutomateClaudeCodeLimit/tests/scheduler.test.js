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
