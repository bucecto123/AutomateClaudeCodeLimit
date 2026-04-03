import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseResetTimer } from '../src/timer-parser.js';

describe('parseResetTimer', () => {
  it('parses "Resets in 3 hr 56 min"', () => {
    const ms = parseResetTimer('Resets in 3 hr 56 min');
    assert.strictEqual(ms, (3 * 60 + 56) * 60 * 1000);
  });

  it('parses "Resets in 0 hr 5 min"', () => {
    const ms = parseResetTimer('Resets in 0 hr 5 min');
    assert.strictEqual(ms, 5 * 60 * 1000);
  });

  it('parses "Resets in 4 hr 0 min"', () => {
    const ms = parseResetTimer('Resets in 4 hr 0 min');
    assert.strictEqual(ms, 4 * 60 * 60 * 1000);
  });

  it('parses "Resets in 59 min"', () => {
    const ms = parseResetTimer('Resets in 59 min');
    assert.strictEqual(ms, 59 * 60 * 1000);
  });

  it('returns null for unrecognized text', () => {
    const ms = parseResetTimer('Something unexpected');
    assert.strictEqual(ms, null);
  });

  it('returns 0 for "Resets in 0 min"', () => {
    const ms = parseResetTimer('Resets in 0 min');
    assert.strictEqual(ms, 0);
  });
});
