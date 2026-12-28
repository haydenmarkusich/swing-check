// Makes a page element: el('p', { className: 'small' }, 'text', another).
export function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k != null && k !== false));
  return node;
}

const SVG = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs, ...kids) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
export const icon = (name) => svg('svg', { 'aria-hidden': 'true' }, svg('use', { href: `#i-${name}` }));

// A row of buttons where one is on. choices: { value: name }. pick(value) runs on every press.
export function choice(label, choices, value, pick) {
  const box = el('div', { className: 'segmented choice' }, ...Object.entries(choices).map(([key, name]) => {
    const b = el('button', { textContent: name, onclick: () => pick(key) });
    b.setAttribute('aria-pressed', String(key === value));
    return b;
  }));
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  return box;
}

// A round gauge from 0 to 100 with the number inside. null draws it empty.
export function ring(value, text = value ?? '–') {
  const R = 26, round = 2 * Math.PI * R;
  return el('span', { className: `ring ${String(text).length > 3 ? 'long' : ''}` },
    svg('svg', { viewBox: '0 0 64 64', 'aria-hidden': 'true' }, svg('circle', { cx: 32, cy: 32, r: R, class: 'ring-back' }),
      ...(value ? [svg('circle', { cx: 32, cy: 32, r: R, class: 'ring-on', 'stroke-dasharray': `${round * value / 100} ${round}`, transform: 'rotate(-90 32 32)' })] : [])),
    el('span', { textContent: text }));
}

// One line in a list of actions.
export const action = (name, text, onclick) => el('button', { className: 'action', onclick }, icon(name), el('span', { textContent: text }));
