// Report a problem. The app never sends anything itself: the golfer shares the text, copies it, or opens it on GitHub.
import { VERSION } from './version.js';
import { el } from './dom.js';

const ISSUES = 'https://github.com/haydenmarkusich/swing-check/issues/new';
const KINDS = ['My video couldn’t be read', 'The lines don’t follow the body', 'A number looks wrong', 'Something is confusing', 'It froze or stopped working', 'Something else'];
const LONGEST = 1500;

// The last few errors, so a report can include them.
const errors = [];
export function trouble(e) {
  const line = String(e?.stack ?? '').split('\n').find((l) => /\.js:\d+/.test(l))?.match(/[\w-]+\.js:\d+/)?.[0];
  errors.push(`${String(e?.message ?? e).slice(0, 200)}${line ? ` (${line})` : ''}`);
  if (errors.length > 3) errors.shift();
}
addEventListener('error', (e) => { if (e.error) trouble(e.error); });
addEventListener('unhandledrejection', (e) => trouble(e.reason));

let sent = false;
const draft = { kind: '', text: '', details: true }; // kept while the app is open, in case they go back to look at something

// lines: what the app knows about the open swing. All of it is shown before it's sent.
export const detailsOf = (lines = []) => [`App version ${VERSION}`, `Browser: ${navigator.userAgent}`, `Screen: ${screen.width} × ${screen.height}`, ...lines, ...errors.map((e) => `Error: ${e}`)].join('\n');
export const written = ({ kind, text, details }, about) => [kind, text.trim().slice(0, LONGEST), details ? `Details\n${about}` : ''].filter(Boolean).join('\n\n');
export const issueLink = (d, about) => `${ISSUES}?${new URLSearchParams({ title: d.kind || 'Problem', body: written({ ...d, kind: '' }, about) })}`;

export function drawReport(box, lines) {
  if (sent) { draft.kind = draft.text = ''; sent = false; }
  const about = detailsOf(lines), all = () => written(draft, about);
  const said = el('p', { className: 'notice', hidden: true });
  said.setAttribute('role', 'status');
  const say = (text) => { said.textContent = text; said.hidden = !text; };
  const kind = el('select', { id: 'reportKind', onchange: () => { draft.kind = kind.value; update(); } }, new Option('Choose one', ''), ...KINDS.map((k) => new Option(k, k)));
  kind.value = draft.kind;
  const text = el('textarea', { id: 'reportText', rows: 4, maxLength: LONGEST, value: draft.text, oninput: () => { draft.text = text.value; update(); } });
  const check = el('input', { type: 'checkbox', id: 'reportDetails', checked: draft.details, onchange: () => { draft.details = check.checked; update(); } });
  const label = (id, words) => el('label', { htmlFor: id, textContent: words });
  const copy = async (done) => { try { await navigator.clipboard.writeText(all()); sent = true; say(done); } catch { say('This browser didn’t allow copying. Open “See what’s included” and copy it from there.'); } };
  const share = navigator.share && el('button', { className: 'main', textContent: 'Send as a message', onclick: async () => {
    try { await navigator.share({ title: 'Swing Check problem', text: all() }); sent = true; say('Thanks. That helps fix it.'); } catch (e) { if (e.name !== 'AbortError') copy('Sharing didn’t work here, so it was copied instead. Paste it into a message.'); }
  } });
  const copied = el('button', { className: share ? '' : 'main', textContent: 'Copy the report', onclick: () => copy('Copied. Paste it into a message to whoever sent you the app.') });
  const issue = el('a', { className: 'button', target: '_blank', rel: 'noopener', textContent: 'Post on GitHub' });
  const shown = el('pre');
  function update() {
    shown.textContent = all();
    issue.href = issueLink(draft, about);
    const ready = Boolean(draft.kind || draft.text.trim());
    for (const b of [share, copied]) if (b) b.disabled = !ready;
    issue.hidden = !ready;
    say('');
  }
  box.replaceChildren(el('h2', { textContent: 'Report a problem' }),
    el('section', { className: 'card form' },
      label('reportKind', 'What went wrong?'), kind,
      label('reportText', 'What happened?'), text,
      el('p', { className: 'small', textContent: 'For example, which number looks wrong, and what you expected.' }),
      el('div', { className: 'tick' }, check, label('reportDetails', 'Include details that help find the cause')),
      el('details', {}, el('summary', { textContent: 'See what’s included' }), shown),
      el('p', { className: 'small', textContent: 'Your video is never included, and nothing is sent until you send it.' })),
    said, ...[share, copied, issue].filter(Boolean).map((b) => { b.classList.add('wide'); return b; }),
    el('p', { className: 'small', textContent: `${share ? 'Send it' : 'Paste it into a message'} to whoever sent you the app. GitHub needs a free account, and anyone can read what’s posted there.` }));
  update();
}
