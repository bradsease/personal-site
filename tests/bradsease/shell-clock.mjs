import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Import the deployed implementation without changing Node's module configuration.
const source = await readFile(
  new URL('../../bradsease/index/public/js/shared/clock.js', import.meta.url),
  'utf8',
);
const { createClock } = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
);

function fixture(t) {
  const keys = ['document', 'requestAnimationFrame', 'cancelAnimationFrame'];
  const original = keys.map((key) =>
    Object.getOwnPropertyDescriptor(globalThis, key),
  );
  const document = { hidden: false };
  const pending = new Map();
  const clocks = [];
  let id = 0;
  globalThis.document = document;
  globalThis.requestAnimationFrame = (callback) => {
    pending.set(++id, callback);
    return id;
  };
  globalThis.cancelAnimationFrame = (frame) => pending.delete(frame);
  t.after(() => {
    clocks.forEach((clock) => clock.stop());
    keys.forEach((key, i) => {
      if (original[i]) Object.defineProperty(globalThis, key, original[i]);
      else delete globalThis[key];
    });
  });
  return {
    document,
    pending,
    clock(step) {
      const clock = createClock(step);
      clocks.push(clock);
      return clock;
    },
    frame(now) {
      // Callbacks scheduled during this frame wait for the next refresh.
      for (const frame of [...pending.keys()]) {
        const callback = pending.get(frame);
        pending.delete(frame);
        callback?.(now);
      }
    },
  };
}

test('one clock excludes paused time, resets on resume and caps slow frames in seconds', (t) => {
  const f = fixture(t),
    calls = [];
  const clock = f.clock((dt, dirty) => calls.push([dt, dirty]));
  clock.start(true);
  clock.start(true);
  assert.equal(
    f.pending.size,
    1,
    'repeated start never creates a second RAF chain',
  );
  f.frame(100);
  f.frame(120);
  assert.deepEqual(calls, [
    [0, true],
    [0.02, false],
  ]);
  clock.pause(true);
  f.frame(10000);
  assert.deepEqual(calls.at(-1), [0, false]);
  assert.equal(f.pending.size, 0, 'paused clock does not spin');
  clock.pause(false);
  f.frame(20000);
  f.frame(20025);
  assert.deepEqual(calls.slice(-2), [
    [0, false],
    [0.025, false],
  ]);
  f.frame(30000);
  assert.equal(calls.at(-1)[0], 0.1);
});

test('hidden time is excluded and hidden invalidations wait until visibility returns', (t) => {
  const f = fixture(t),
    calls = [];
  const clock = f.clock((dt, dirty) => calls.push([dt, dirty]));
  clock.start(true);
  f.frame(100);
  f.document.hidden = true;
  clock.visibility();
  clock.invalidate();
  assert.equal(f.pending.size, 0);
  f.frame(10000);
  assert.equal(calls.length, 1);
  f.document.hidden = false;
  clock.visibility();
  assert.equal(f.pending.size, 1);
  f.frame(20000);
  f.frame(20016);
  assert.deepEqual(calls.slice(-2), [
    [0, true],
    [0.016, false],
  ]);
  // Also reject a refresh delivered before the visibility listener runs.
  f.document.hidden = true;
  f.frame(30000);
  assert.equal(calls.length, 3);
  assert.equal(f.pending.size, 0);
});

test('paused invalidations coalesce into one still frame and preserve input during drawing', (t) => {
  const f = fixture(t),
    calls = [];
  const clock = f.clock((dt, dirty) => {
    calls.push([dt, dirty]);
    if (calls.length === 2) clock.invalidate();
  });
  clock.start(false);
  f.frame(0);
  assert.equal(f.pending.size, 0);
  clock.invalidate();
  clock.invalidate();
  assert.equal(f.pending.size, 1);
  f.frame(5000);
  assert.equal(f.pending.size, 1, 'an invalidation inside draw is not lost');
  f.frame(9000);
  assert.deepEqual(calls, [
    [0, true],
    [0, true],
    [0, true],
  ]);
  assert.equal(f.pending.size, 0);
});

test('stop at scene disposal cancels work; stale invalidations cannot restart it', (t) => {
  const f = fixture(t),
    calls = [];
  const clock = f.clock((dt, dirty) => calls.push([dt, dirty]));
  clock.start(true);
  f.frame(100);
  clock.stop();
  clock.stop();
  clock.invalidate();
  clock.pause(false);
  clock.visibility();
  assert.equal(f.pending.size, 0);
  f.frame(10000);
  assert.equal(calls.length, 1);
  clock.start(true);
  f.frame(20000);
  assert.deepEqual(
    calls.at(-1),
    [0, true],
    'remount starts with no elapsed disposed time',
  );
});

test('switching scenes on the shared clock resets time and updates only the new owner', (t) => {
  const f = fixture(t),
    outgoing = [],
    incoming = [];
  let owner = outgoing;
  const clock = f.clock((dt, dirty) => owner.push([dt, dirty]));
  clock.start(true);
  f.frame(100);
  f.frame(116);
  clock.stop();
  owner = incoming;
  clock.start(true);
  assert.equal(f.pending.size, 1);
  f.frame(10000);
  f.frame(10020);
  assert.deepEqual(outgoing, [
    [0, true],
    [0.016, false],
  ]);
  assert.deepEqual(incoming, [
    [0, true],
    [0.02, false],
  ]);
});

test('replacing a stopped clock leaves no outgoing RAF or callback', (t) => {
  const f = fixture(t),
    outgoing = [],
    incoming = [];
  const oldClock = f.clock((dt) => outgoing.push(dt));
  oldClock.start(true);
  oldClock.stop();
  const newClock = f.clock((dt) => incoming.push(dt));
  newClock.start(true);
  oldClock.invalidate();
  assert.equal(f.pending.size, 1);
  f.frame(5000);
  assert.deepEqual(outgoing, []);
  assert.deepEqual(incoming, [0]);
  newClock.stop();
  assert.equal(f.pending.size, 0);
});
