import { test, expect } from 'vitest';
import RelayPacer from '../src/core/relayPacer.js';

const setup = (limits) => {
  const clock = { t: 0 };
  const p = new RelayPacer(() => clock.t);
  p.reset(limits);
  return { p, clock };
};

test('allows 80% of the burst, then 90% of the rate', () => {
  const { p, clock } = setup({ pub: [10, 10] });
  for (let i = 0; i < 8; i++) expect(p.take({ pub: 1 })).toBe(0);
  const wait = p.take({ pub: 1 });
  expect(wait).toBe(112); // 1 / (10 × 0,9) s
  clock.t += wait;
  expect(p.take({ pub: 1 })).toBe(0);
});

test('a cost above the bucket waits for it to fill and is paid back', () => {
  const { p, clock } = setup({ fanout: [100, 1000] });
  expect(p.take({ fanout: 5000 })).toBe(0);
  const wait = p.take({ fanout: 1 });
  // Ficou devendo 200 (1000 gastos, 800 no balde).
  expect(wait).toBeGreaterThan(2200);
  clock.t += wait;
  expect(p.take({ fanout: 1 })).toBe(0);
});

test('nothing is spent when one of the limits does not fit', () => {
  const { p } = setup({ pub: [1, 10], bytes: [1, 100] });
  expect(p.take({ pub: 1, bytes: 80 })).toBe(0);
  expect(p.take({ pub: 1, bytes: 80 })).toBeGreaterThan(0);
  for (let i = 0; i < 7; i++) expect(p.take({ pub: 1 })).toBe(0);
});

test('pause holds one kind; invalid limits from the server are ignored', async () => {
  const { p, clock } = setup({ pub: 'x', to: [0, 0] });
  p.pause('signal', 500);
  expect(p.take({ signal: 1 })).toBe(500);
  expect(p.take({ pub: 1, to: 1 })).toBe(0);
  clock.t = 500;
  expect(p.take({ signal: 1 })).toBe(0);
  const slept = p.sleep(60000);
  p.wake();
  await slept;
});
