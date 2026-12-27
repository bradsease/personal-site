import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { experiences } from '../../bradsease/index/public/js/registry.js';

// Exercise main.js with a small DOM and history stack. Scene doubles let the
// tests control when a module finishes loading without a browser or GPU.
class Element extends EventTarget {
  children = [];
  attributes = new Map();
  dataset = {};
  style = { setProperty() {} };
  classes = new Set();
  classList = {
    contains: (name) => this.classes.has(name),
    toggle: (name, on) =>
      on ? this.classes.add(name) : this.classes.delete(name),
  };
  constructor(tag) {
    super();
    this.tagName = tag;
  }
  append(...nodes) {
    for (const node of nodes) {
      node.remove();
      this.children.push(node);
      node.parentNode = this;
    }
  }
  remove() {
    if (this.parentNode)
      this.parentNode.children = this.parentNode.children.filter(
        (n) => n !== this,
      );
    this.parentNode = null;
  }
  replaceChildren() {
    this.children = [];
  }
  querySelectorAll(tag) {
    return this.children.filter((child) => child.tagName === tag);
  }
  querySelector(tag) {
    if (tag === 'svg' && this.innerHTML?.includes('<svg'))
      return new Element('svg');
    return this.querySelectorAll(tag)[0] ?? null;
  }
  getBoundingClientRect() {
    return { width: 0, height: 0 };
  }
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  focus() {
    document.activeElement = this;
  }
  click() {
    this.dispatchEvent(new Event('click'));
  }
  scrollTo({ top, behavior }) {
    this.scrollTop = top;
    this.behavior = behavior;
  }
  getContext() {
    return { setTransform() {} };
  }
}

let session = 0;
async function openSite(t, { hash = '', reduced = true } = {}) {
  const window = new EventTarget();
  const location = new URL('https://example.test/?entry=test' + hash);
  const entries = [{ href: location.href, state: null }];
  const history = {
    get state() {
      return entries.at(-1).state;
    },
    pushState(state, _, url) {
      location.href = new URL(url, location).href;
      entries.push({ href: location.href, state });
    },
    replaceState(state, _, url) {
      location.href = new URL(url, location).href;
      entries[entries.length - 1] = { href: location.href, state };
    },
    back() {
      queueMicrotask(() => {
        if (entries.length === 1) return;
        entries.pop();
        location.href = entries.at(-1).href;
        window.dispatchEvent(new Event('popstate'));
        window.dispatchEvent(new Event('hashchange'));
      });
    },
  };
  const ids = [
    'portfolio',
    'profile',
    'identity',
    'explore',
    'up',
    'launch',
    'experiences',
    'viewport',
    'scene-controls',
    'transport',
    'scene-status',
  ];
  const nodes = Object.fromEntries(ids.map((id) => [id, new Element('div')]));
  Object.assign(nodes.profile, { scrollTop: 0, onscrollend: null });
  nodes.launch.offsetTop = 670;
  const document = Object.assign(new EventTarget(), {
    body: new Element('body'),
    querySelector: (selector) => nodes[selector.slice(1)],
    createElement: (tag) => new Element(tag),
  });
  const globals = {
    window,
    document,
    history,
    location,
    matchMedia: () => Object.assign(new EventTarget(), { matches: reduced }),
    MutationObserver: class {
      observe() {}
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
  };
  for (const [key, value] of Object.entries(globals)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    globalThis[key] = value;
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }

  const mounts = [];
  const originals = experiences.slice();
  t.after(() => experiences.splice(0, experiences.length, ...originals));
  for (const [i, entry] of originals.entries()) {
    experiences[i] = {
      ...entry,
      renderer: '2d',
      load: async () => ({
        mount(context) {
          const scene = {
            id: entry.id,
            ...context,
            resize() {},
            update() {},
            draw() {},
            dispose() {},
            snapshot() {
              return this.saved;
            },
          };
          mounts.push(scene);
          return scene;
        },
      }),
    };
  }

  await import(`../../bradsease/index/public/js/main.js?session=${++session}`);
  await settle();
  const [home, ...rows] = nodes.experiences.children;
  const row = (id) => rows.find((button) => button.dataset.experience === id);
  const escape = () =>
    window.dispatchEvent(
      Object.assign(new Event('keydown'), { key: 'Escape' }),
    );
  return { ...nodes, home, rows, row, entries, mounts, escape };
}

test('gallery rows expose the registry names, descriptions, icons and previews in order', async (t) => {
  const f = await openSite(t);
  assert.equal(f.home.hidden, true);
  assert.equal(f.experiences.parentNode, f.launch);
  assert.equal(f.launch.hidden, false);
  assert.deepEqual(
    f.rows.map((row) => row.dataset.experience),
    experiences.map((entry) => entry.id),
  );
  for (const { id, accessibleName, icon, description } of experiences) {
    const row = f.row(id);
    const [image, label] = row.children;
    const [detail] = label.children;
    assert.equal(row.getAttribute('aria-label'), accessibleName);
    assert.equal(row.innerHTML, icon);
    assert.equal(image.src, '/images/' + id + '.jpg');
    assert.equal(image.alt, '');
    assert.equal(label.textContent, accessibleName);
    assert.ok(description.trim());
    assert.equal(detail.textContent, description);
    assert.ok(detail.id);
    assert.equal(row.getAttribute('aria-describedby'), detail.id);
  }
  assert.equal(f.mounts.length, 0);
});

test('gallery arrows and Escape move focus without navigating, and respect reduced motion', async (t) => {
  const f = await openSite(t);
  for (const back of [() => f.up.click(), f.escape]) {
    f.explore.click();
    assert.equal(f.profile.behavior, 'instant');
    assert.equal(f.profile.scrollTop, f.launch.offsetTop);
    assert.equal(document.activeElement, f.up);
    back();
    assert.equal(f.profile.scrollTop, 0);
    assert.equal(document.activeElement, f.explore);
  }
  assert.equal(f.entries.length, 1);
  assert.equal(location.hash, '');
});

test('a viewport change realigns a completed gallery scroll but leaves an interrupted scroll alone', async (t) => {
  const { explore, profile, launch, up } = await openSite(t, {
    reduced: false,
  });
  explore.click();
  assert.equal(profile.behavior, 'smooth');
  launch.offsetTop = 780;
  profile.dispatchEvent(new Event('scrollend'));
  assert.equal(profile.scrollTop, 780);
  up.click();
  explore.click();
  profile.scrollTop = 300;
  launch.offsetTop = 800;
  profile.dispatchEvent(new Event('scrollend'));
  assert.equal(profile.scrollTop, 300);
});

test('switching preserves scene state and one Back restores the original gallery row', async (t) => {
  const f = await openSite(t);
  const description = f.row('gnc').getAttribute('aria-describedby');
  f.explore.click();
  for (const id of ['gnc', 'missions', 'gnc', 'telescope']) {
    f.row(id).click();
    await settle();
    const scene = f.mounts.at(-1);
    assert.equal(scene.id, id);
    assert.equal(scene.paused, true);
    assert.equal(document.activeElement, scene.canvas);
    assert.equal(location.hash, '#' + id);
    assert.equal(f.entries.length, 2);
    assert.equal(f.experiences.parentNode, f.portfolio);
    assert.equal(f.home.hidden, false);
    for (const row of f.rows) {
      assert.equal(row.getAttribute('aria-pressed'), String(row === f.row(id)));
      assert.equal(row.getAttribute('aria-describedby'), null);
    }
    scene.saved = { target: id };
  }
  assert.deepEqual(f.mounts[2].state, { target: 'gnc' });
  history.back();
  await settle();
  assert.equal(location.hash, '');
  assert.equal(f.profile.scrollTop, f.launch.offsetTop);
  assert.equal(document.activeElement, f.row('gnc'));
  assert.equal(f.experiences.parentNode, f.launch);
  assert.equal(f.row('gnc').getAttribute('aria-pressed'), null);
  assert.equal(f.row('gnc').getAttribute('aria-describedby'), description);
});

test('Escape lets the scene close details first, while Home bypasses the gallery', async (t) => {
  const f = await openSite(t);
  f.row('missions').click();
  await settle();
  let selected = true;
  f.mounts[0].escape = () => {
    const consumed = selected;
    selected = false;
    return consumed;
  };
  f.escape();
  assert.equal(selected, false);
  assert.equal(location.hash, '#missions');
  f.escape();
  await settle();
  assert.equal(document.activeElement, f.row('missions'));
  f.row('missions').click();
  await settle();
  f.home.click();
  await settle();
  assert.equal(location.hash, '');
  assert.equal(f.profile.scrollTop, 0);
  assert.equal(document.activeElement, f.explore);
});

test('Back from a direct scene link returns to the profile and retains the query string', async (t) => {
  const f = await openSite(t, { hash: '#telescope', reduced: false });
  assert.equal(f.mounts[0].id, 'telescope');
  assert.equal(f.mounts[0].paused, false);
  history.back();
  await settle();
  assert.equal(location.href, 'https://example.test/?entry=test');
  assert.equal(f.profile.scrollTop, 0);
  assert.equal(document.activeElement, f.explore);
});

async function startSlowLaunch(f) {
  const [first] = experiences;
  const module = await first.load();
  let finish;
  first.load = () =>
    new Promise((resolve) => {
      finish = () => resolve(module);
    });
  f.row(first.id).click();
  return finish;
}

test('a late module cannot steal focus from a newer choice', async (t) => {
  const f = await openSite(t);
  const finish = await startSlowLaunch(f);
  const next = experiences[1].id;
  f.row(next).click();
  await settle();
  finish();
  await settle();
  assert.deepEqual(
    f.mounts.map((scene) => scene.id),
    [next],
  );
  assert.equal(location.hash, '#' + next);
  assert.equal(document.activeElement, f.mounts[0].canvas);
});

test('Escape cancels a pending launch and a late module cannot reopen it', async (t) => {
  const f = await openSite(t);
  const finish = await startSlowLaunch(f);
  f.escape();
  finish();
  await settle();
  assert.equal(f.mounts.length, 0);
  assert.equal(location.hash, '');
  assert.equal(document.activeElement, f.rows[0]);
});

test('a failed launch announces the error, restores focus and leaves no extra history entry', async (t) => {
  const f = await openSite(t);
  const [first] = experiences;
  first.load = async () => {
    throw new Error('Unavailable');
  };
  t.mock.method(console, 'warn', () => {});
  f.row(first.id).click();
  await settle();
  assert.equal(f.entries.length, 1);
  assert.equal(location.hash, '');
  assert.equal(document.activeElement, f.row(first.id));
  assert.equal(f.profile.hidden, false);
  assert.equal(f.viewport.hidden, true);
  assert.match(f['scene-status'].textContent, /could not open/);
});
