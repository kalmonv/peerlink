import { test, expect } from 'vitest';
import { createCore, connectPair, FakeSimplePeer } from './helpers/fake-peer.js';
import PeerHandle from '../src/core/PeerHandle.js';

// API pública da conexão WebRTC: connection, getFingerprints, getStats,
// getConnectionInfo e addSdpTransform / opção sdpTransform.

const LOW = '1'.repeat(40);
const HIGH = 'f'.repeat(40);

// RTCStatsReport falso (Map com forEach/get, como o real).
const report = (entries) => new Map(entries.map(e => [e.id, e]));

const fakePc = (stats, { fail = false } = {}) => ({
  localDescription: { type: 'offer', sdp: 'v=0\r\na=fingerprint:sha-256 AA:BB\r\n' },
  remoteDescription: { type: 'answer', sdp: 'v=0\r\na=fingerprint:sha-256 CC:DD\r\n' },
  getStats: async () => {
    if (fail) throw new Error('no stats');
    return stats;
  },
});

const setup = async (opts) => {
  const a = createCore(LOW, opts);
  const b = createCore(HIGH, opts);
  const errors = [];
  a.on('error', e => errors.push(e));
  const link = await connectPair(a, b);
  return { a, b, errors, ...link };
};

test('connection exposes the RTCPeerConnection, and is null after close', async () => {
  const { a, b, handleA, rawA } = await setup();
  expect(handleA.connection).toBe(null); // o fake não tem _pc
  const pc = fakePc(report([]));
  rawA._pc = pc;
  expect(handleA.connection).toBe(pc);
  handleA.close();
  expect(handleA.connection).toBe(null);
  a.destroy(); b.destroy();
});

test('getFingerprints() reads both DTLS fingerprints', async () => {
  const { a, b, handleA, rawA } = await setup();
  expect(handleA.getFingerprints()).toEqual({ local: '', remote: '' });
  rawA._pc = fakePc(report([]));
  expect(handleA.getFingerprints()).toEqual({ local: 'sha-256 aa:bb', remote: 'sha-256 cc:dd' });
  a.destroy(); b.destroy();
});

test('getStats() returns the report, or null without a connection or on failure', async () => {
  const { a, b, handleA, rawA } = await setup();
  expect(await handleA.getStats()).toBe(null);
  const stats = report([{ id: 'x', type: 'peer-connection' }]);
  rawA._pc = fakePc(stats);
  expect(await handleA.getStats()).toBe(stats);
  rawA._pc = fakePc(stats, { fail: true });
  expect(await handleA.getStats()).toBe(null);
  a.destroy(); b.destroy();
});

test('getConnectionInfo(): relay route via the transport selected pair', async () => {
  const { a, b, handleA, rawA } = await setup();
  rawA._pc = fakePc(report([
    { id: 'T', type: 'transport', selectedCandidatePairId: 'P' },
    { id: 'P', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', state: 'succeeded', currentRoundTripTime: 0.0423 },
    { id: 'L', type: 'local-candidate', candidateType: 'relay', protocol: 'udp', relayProtocol: 'tls' },
    { id: 'R', type: 'remote-candidate', candidateType: 'srflx', protocol: 'udp' },
  ]));
  expect(await handleA.getConnectionInfo()).toEqual({
    type: 'relay', local: 'relay', remote: 'srflx', protocol: 'udp', relayProtocol: 'tls', rtt: 42
  });
  a.destroy(); b.destroy();
});

test('getConnectionInfo(): direct route via the nominated pair (no transport stats)', async () => {
  const { a, b, handleA, rawA } = await setup();
  rawA._pc = fakePc(report([
    { id: 'P0', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', state: 'failed', nominated: true },
    { id: 'P1', type: 'candidate-pair', localCandidateId: 'L', remoteCandidateId: 'R', state: 'succeeded', nominated: true },
    { id: 'L', type: 'local-candidate', candidateType: 'host', protocol: 'udp' },
    { id: 'R', type: 'remote-candidate', candidateType: 'prflx', protocol: 'udp' },
  ]));
  expect(await handleA.getConnectionInfo()).toEqual({
    type: 'direct', local: 'host', remote: 'prflx', protocol: 'udp', relayProtocol: null, rtt: null
  });
  a.destroy(); b.destroy();
});

test('getConnectionInfo() is null while no pair is selected, or without stats', async () => {
  const { a, b, handleA, rawA } = await setup();
  expect(await handleA.getConnectionInfo()).toBe(null);
  rawA._pc = fakePc(report([{ id: 'P', type: 'candidate-pair', state: 'in-progress' }]));
  expect(await handleA.getConnectionInfo()).toBe(null);
  a.destroy(); b.destroy();
});

test('addSdpTransform(): runs in order after the existing simple-peer transform, and can be removed', () => {
  const core = createCore(LOW);
  const raw = new FakeSimplePeer();
  raw.remote = new FakeSimplePeer();
  raw.remote.remote = raw;
  raw.sdpTransform = (sdp) => sdp + '|base';
  const handle = new PeerHandle(core, raw);
  const removeX = handle.addSdpTransform((sdp) => sdp + '|x');
  handle.addSdpTransform((sdp, peer) => sdp + (peer === handle ? '|y' : '|?'));
  expect(raw.sdpTransform('v=0')).toBe('v=0|base|x|y');
  removeX();
  removeX(); // idempotente
  expect(raw.sdpTransform('v=0')).toBe('v=0|base|y');
  expect(() => handle.addSdpTransform('nope')).toThrow(TypeError);
  handle.close();
  core.destroy();
});

test('a transform that throws or returns a non-string is skipped and reported as LISTENER', async () => {
  const { a, b, handleA, rawA, errors } = await setup();
  handleA.addSdpTransform(() => { throw new Error('boom'); });
  handleA.addSdpTransform(() => 42);
  handleA.addSdpTransform((sdp) => sdp + '|ok');
  expect(rawA.sdpTransform('v=0')).toBe('v=0|ok');
  expect(errors.map(e => [e.code, e.event])).toEqual([['LISTENER', 'sdpTransform'], ['LISTENER', 'sdpTransform']]);
  expect(errors[0].cause.message).toBe('boom');
  a.destroy(); b.destroy();
});

test('the sdpTransform option applies to every connection, before per-peer transforms', async () => {
  const seen = [];
  const { a, b, handleA, rawA, handleB, rawB } = await setup({
    sdpTransform: (sdp, peer) => { seen.push(peer); return sdp + '|opt'; }
  });
  handleA.addSdpTransform((sdp) => sdp + '|peer');
  expect(rawA.sdpTransform('v=0')).toBe('v=0|opt|peer');
  expect(rawB.sdpTransform('v=0')).toBe('v=0|opt');
  expect(seen).toEqual([handleA, handleB]);
  a.destroy(); b.destroy();
});

test('the sdpTransform option is validated', () => {
  expect(() => createCore(LOW, { sdpTransform: 'x' })).toThrow(TypeError);
  expect(() => createCore(LOW, { sdpTransform: null })).not.toThrow();
});
