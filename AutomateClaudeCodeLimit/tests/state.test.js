import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import path from 'path';
import { readState, writeState, DEFAULT_STATE } from '../src/state.js';

const TEST_STATE_FILE = path.join(import.meta.dirname, 'test-state.json');

describe('state', () => {
  afterEach(() => {
    if (fs.existsSync(TEST_STATE_FILE)) fs.unlinkSync(TEST_STATE_FILE);
  });

  it('returns default state when file does not exist', () => {
    const state = readState(TEST_STATE_FILE);
    assert.deepStrictEqual(state, DEFAULT_STATE);
  });

  it('writes and reads state', () => {
    const state = {
      ...DEFAULT_STATE,
      lastRun: '2026-04-03T13:00:00.000Z',
      lastAction: 'sent_message',
    };
    writeState(state, TEST_STATE_FILE);
    const read = readState(TEST_STATE_FILE);
    assert.deepStrictEqual(read, state);
  });

  it('returns default state when file is corrupted', () => {
    fs.writeFileSync(TEST_STATE_FILE, 'not json');
    const state = readState(TEST_STATE_FILE);
    assert.deepStrictEqual(state, DEFAULT_STATE);
  });
});
