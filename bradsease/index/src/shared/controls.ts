const paths = {
  home: '<path d="m3 11 9-8 9 8v10h-6v-7H9v7H3Z"/>',
  spacecraft:
    '<g transform="rotate(-34 12 12)"><rect x="9" y="8.5" width="6" height="7" rx="1"/><path d="M9 12H7m8 0h2M1 9h6v6H1zM17 9h6v6h-6zM4 9v6m16-6v6M10.5 16v1h3v-1"/><path stroke="#a6afff" d="M12 19v2m-2 1h4M4 7a10 10 0 0 1 13-3"/></g>',
  trails:
    '<path d="M7 3q0 5-4 5 4 0 4 5 0-5 4-5-4 0-4-5Z"/><path stroke="#a6afff" d="m3 19 17-14M8 19l9-7"/><path d="M18 16v5m-2.5-2.5h5M14 3h.2M2 15h.1"/>',
  orbit:
    '<circle cx="12" cy="12" r="7.6"/><path stroke="#a6afff" d="M5 11C-5 22 8 18 15 14S26 3 18 7"/><circle cx="17" cy="13" r="1.3" fill="currentColor"/><path d="M11 4.5Q6 8 10 13"/>',
  pause: '<path stroke-width="2.5" d="M9 5v14m6-14v14"/>',
  play: '<path d="m8 4 12 8-12 8Z"/>',
};

export function svg(body: string) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24">${body}</svg>`;
}

export function icon(name: keyof typeof paths) {
  return svg(paths[name] || '');
}

export function button(
  name: string,
  artwork: string,
  action: () => void,
  signal?: AbortSignal,
) {
  const element = document.createElement('button');
  element.type = 'button';
  element.setAttribute('aria-label', name);
  element.title = name;
  element.innerHTML = artwork;
  element.addEventListener('click', action, { signal });
  return element;
}

export function updateRangeFill(input: HTMLInputElement) {
  const min = input.min === '' ? 0 : Number(input.min);
  const max = input.max === '' ? 100 : Number(input.max);
  const value = Number(input.value);
  const percent =
    max > min && Number.isFinite(value)
      ? Math.max(0, Math.min(100, (100 * (value - min)) / (max - min)))
      : 0;
  input.style.setProperty('--v', `${percent}%`);
}

// One delegated listener/observer covers controls rebuilt by a scene's toolbar.
// Calling sync from invalidate also catches programmatic .value assignments.
export function observeRanges(controls: HTMLElement) {
  const sync = () => {
    for (const input of controls.querySelectorAll<HTMLInputElement>(
      'input[type="range"]',
    ))
      updateRangeFill(input);
  };
  const onInput = (event: Event) => {
    if ((event.target as HTMLInputElement).matches('input[type="range"]'))
      updateRangeFill(event.target as HTMLInputElement);
  };
  controls.addEventListener('input', onInput);
  controls.addEventListener('change', onInput);
  const observer = new MutationObserver(sync);
  observer.observe(controls, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['min', 'max', 'value'],
  });
  sync();
  return {
    sync,
    dispose() {
      observer.disconnect();
      controls.removeEventListener('input', onInput);
      controls.removeEventListener('change', onInput);
    },
  };
}
