import { test, expect, vi, afterEach } from 'vitest';
import { matchesDebug, createDebug, refreshDebug } from '../src/core/debug.js';

const original = process.env.DEBUG;
afterEach(() => {
  if (original === undefined) delete process.env.DEBUG; else process.env.DEBUG = original;
  refreshDebug();
  vi.restoreAllMocks();
});

test('DEBUG patterns: wildcard, list and exclusion', () => {
  expect(matchesDebug('peerlink:*', 'peerlink:peer')).toBe(true);
  expect(matchesDebug('peerlink:tracker', 'peerlink:peer')).toBe(false);
  expect(matchesDebug('other, peerlink:peer', 'peerlink:peer')).toBe(true);
  expect(matchesDebug('peerlink:*,-peerlink:peer', 'peerlink:peer')).toBe(false);
  expect(matchesDebug('peerlink:*,-peerlink:peer', 'peerlink:core')).toBe(true);
  expect(matchesDebug('*', 'peerlink:core')).toBe(true);
  expect(matchesDebug('', 'peerlink:core')).toBe(false);
});

test('logs only when enabled, keeping printf-style formatting', () => {
  const spy = vi.spyOn(console, 'debug').mockImplementation(() => {});
  const log = createDebug('test');
  delete process.env.DEBUG;
  refreshDebug();
  log('hidden');
  expect(spy).not.toHaveBeenCalled();

  process.env.DEBUG = 'peerlink:test';
  refreshDebug();
  log('peer %s', 'abc');
  expect(spy).toHaveBeenCalledWith('[peerlink:test] peer %s', 'abc');
});
