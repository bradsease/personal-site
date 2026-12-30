import test from 'node:test';
import assert from 'node:assert/strict';
import {
  icon,
  updateRangeFill,
  observeRanges,
} from '../../bradsease/index/public/js/shared/controls.js';

class Input {
  type = 'range';
}

function range(min = '', max = '', value = '50') {
  const properties = new Map();
  return Object.assign(new Input(), {
    min,
    max,
    value,
    style: { setProperty: (name, next) => properties.set(name, next) },
    fill: () => properties.get('--v'),
  });
}

test('Twilight navigation icons retain approved accent strokes and spacecraft details', () => {
  for (const name of ['spacecraft', 'trails', 'orbit']) {
    assert.match(icon(name), /stroke="#a6afff"/);
    assert.match(icon(name), /aria-hidden="true"/);
    assert.match(icon(name), /viewBox="0 0 24 24"/);
  }
  assert.match(icon('spacecraft'), /M12 19v2/);
  assert.match(icon('spacecraft'), /M4 7a10 10/);
});

test('range fills respect native defaults, explicit minimums, clamping and invalid spans', () => {
  const cases = [
    ['', '', '50', '50%'],
    ['10', '110', '35', '25%'],
    ['0', '360', '90', '25%'],
    ['0', '180', '180', '100%'],
    ['0', '1', '2', '100%'],
    ['0', '1', '-1', '0%'],
    ['1', '1', '1', '0%'],
  ];
  for (const [min, max, value, expected] of cases) {
    const input = range(min, max, value);
    updateRangeFill(input);
    assert.equal(input.fill(), expected);
  }
});

test('rebuilt toolbars, native input and programmatic changes receive current range fills', () => {
  const previousInput = globalThis.HTMLInputElement;
  globalThis.HTMLInputElement = Input;
  const previousObserver = globalThis.MutationObserver;
  let observer;
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback;
      observer = this;
    }
    observe(element, options) {
      this.element = element;
      this.options = options;
    }
    disconnect() {
      this.disconnected = true;
    }
  };
  try {
    let inputs = [range('0', '100', '36')];
    const listeners = new Map();
    const controls = {
      querySelectorAll: () => inputs,
      addEventListener: (type, handler) => listeners.set(type, handler),
      removeEventListener: (type, handler) => {
        assert.equal(listeners.get(type), handler);
        listeners.delete(type);
      },
    };
    const binding = observeRanges(controls);
    assert.equal(inputs[0].fill(), '36%');
    assert.deepEqual(observer.options.attributeFilter, ['min', 'max', 'value']);
    inputs = [range('0', '360', '90'), range('0', '180', '135')];
    observer.callback();
    assert.deepEqual(
      inputs.map((input) => input.fill()),
      ['25%', '75%'],
    );
    inputs[0].value = '180';
    listeners.get('input')({ target: null });
    listeners.get('input')({ target: inputs[0] });
    assert.equal(inputs[0].fill(), '50%');
    inputs[1].value = '0';
    binding.sync();
    assert.equal(inputs[1].fill(), '0%');
    binding.dispose();
    assert.equal(listeners.size, 0);
    assert.equal(observer.disconnected, true);
  } finally {
    globalThis.MutationObserver = previousObserver;
    if (previousInput === undefined) delete globalThis.HTMLInputElement;
    else globalThis.HTMLInputElement = previousInput;
  }
});
