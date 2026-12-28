// Makes a page element: el('p', { className: 'small' }, 'text', another).
export function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k != null && k !== false));
  return node;
}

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
