import { test, expect } from 'vitest';
import Emitter from '../src/core/emitter.js';
import { attachTrackerEvents } from '../src/core/tracker.js';

const createTrackerClient = (core) => {
  const client = new Emitter(); // cliente do bittorrent-tracker falso, sem rede
  attachTrackerEvents(core, client);
  return client;
};

const makeCore = () => {
  const core = new Emitter();
  core.opts = { trackers: ['wss://a', 'wss://b'] };
  core.peers = new Map();
  core.events_ = [];
  for (const evt of ['trackerconnect', 'trackerwarning', 'error']) {
    core.on(evt, (arg) => core.events_.push([evt, arg]));
  }
  return core;
};

test('trackerconnect is emitted once per tracker, not on every update', () => {
  const core = makeCore();
  const client = createTrackerClient(core, 'a'.repeat(40), 'b'.repeat(40));
  client.emit('update', { announce: 'wss://a' });
  client.emit('update', { announce: 'wss://a' });
  client.emit('update', { announce: 'wss://b' });
  client.emit('update', { announce: 'wss://a' });
  expect(core.events_).toEqual([['trackerconnect', 'wss://a'], ['trackerconnect', 'wss://b']]);
});

test('a new client (new start()) reports trackerconnect again', () => {
  const core = makeCore();
  createTrackerClient(core, 'a'.repeat(40), 'b'.repeat(40)).emit('update', { announce: 'wss://a' });
  createTrackerClient(core, 'a'.repeat(40), 'b'.repeat(40)).emit('update', { announce: 'wss://a' });
  expect(core.events_.filter(([e]) => e === 'trackerconnect')).toHaveLength(2);
});

test('client errors are emitted only as error, wrapped as TRACKER_FAILED', () => {
  const core = makeCore();
  const client = createTrackerClient(core, 'a'.repeat(40), 'b'.repeat(40));
  const original = new Error('boom');
  client.emit('error', original);
  expect(core.events_).toHaveLength(1);
  const [evt, err] = core.events_[0];
  expect(evt).toBe('error');
  expect(err).toMatchObject({ name: 'PeerlinkError', code: 'TRACKER_FAILED', message: 'boom' });
  expect(err.cause).toBe(original);
});

test('warnings are emitted only as trackerwarning, wrapped as TRACKER_FAILED', () => {
  const core = makeCore();
  const client = createTrackerClient(core, 'a'.repeat(40), 'b'.repeat(40));
  const original = new Error('Connection error: wss://a');
  client.emit('warning', original);
  expect(core.events_).toHaveLength(1);
  const [evt, err] = core.events_[0];
  expect(evt).toBe('trackerwarning');
  expect(err).toMatchObject({ code: 'TRACKER_FAILED', message: 'Connection error: wss://a' });
  expect(err.cause).toBe(original);
});
