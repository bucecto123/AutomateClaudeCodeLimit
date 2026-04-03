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
