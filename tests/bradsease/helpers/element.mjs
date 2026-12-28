export class Element extends EventTarget {
  children = [];
  attributes = new Map();
  dataset = {};
  style = {
    setProperty(key, value) {
      this[key] = String(value);
    },
  };
  captures = new Set();
  classes = new Set();
  classList = {
    contains: (name) => this.classes.has(name),
    toggle: (name, on) =>
      on ? this.classes.add(name) : this.classes.delete(name),
  };
  constructor(tag = 'div', ownerDocument = globalThis.document) {
    super();
    this.tagName = tag;
    if (tag === 'input') this.min = this.max = '';
    this.ownerDocument = ownerDocument;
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
  get tabIndex() {
    return Number(this.getAttribute('tabindex') ?? -1);
  }
  set tabIndex(value) {
    this.setAttribute('tabindex', value);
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
  setPointerCapture(id) {
    this.captures.add(id);
  }
  hasPointerCapture(id) {
    return this.captures.has(id);
  }
  releasePointerCapture(id) {
    if (this.captures.delete(id))
      fire(this, 'lostpointercapture', { pointerId: id });
  }
  focus(options) {
    this.focusOptions = options;
    (this.ownerDocument ?? document).activeElement = this;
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

export function fire(target, name, values = {}) {
  const event = new Event(name, { cancelable: true });
  for (const [key, value] of Object.entries(values))
    Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
  return event;
}
