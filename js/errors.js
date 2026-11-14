// When something breaks: a short message on screen, and the last 20 problems kept on the phone so
// they can be copied from Settings and sent to the app's author. Only the error text, the screen,
// the time and the app version are kept — never coordinates or notebook contents.

import * as db from './db.js';
import { toast } from './ui.js';
import { t } from './i18n.js';
import { APP_VERSION } from './store.js';

const KEY = 'errors';
const MAX = 20;
let lastToast = 0;

const screenName = () => (location.hash.replace(/^#\/?/, '').split('/')[0] || 'gps');
// ids (uuids, long numbers) and coordinates-like numbers are cut out of the text
const clean = (s) => String(s || '').replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '<id>').replace(/-?\d{1,3}\.\d{4,}/g, '<n>').slice(0, 300);

export async function record(err, where = screenName()) {
  try {
    const msg = clean(err?.message || err);
    if (!msg || /ResizeObserver loop|AbortError|The user aborted/i.test(msg)) return;
    const stack = clean((err?.stack || '').split('\n').slice(1, 4).map((l) => l.trim().replace(/https?:\/\/[^/]+\//, '')).join(' | '));
    const list = (await db.get('kv', KEY).catch(() => null)) || [];
    list.unshift({ at: Date.now(), v: APP_VERSION, where, msg, stack, ua: navigator.userAgent.replace(/\s+/g, ' ').slice(0, 160) });
    await db.put('kv', list.slice(0, MAX), KEY);
    document.dispatchEvent(new CustomEvent('geonote:errors'));
  } catch { /* the log itself must never break the app */ }
}

export async function list() {
  return (await db.get('kv', KEY).catch(() => null)) || [];
}
export async function clear() { await db.del('kv', KEY).catch(() => {}); }

/** Plain text to paste into a message. */
export async function report() {
  const items = await list();
  const head = `GeoNote ${APP_VERSION} · ${navigator.userAgent.replace(/\s+/g, ' ')}`;
  if (!items.length) return `${head}\n(no problems recorded)`;
  return [head, ...items.map((e) => `${new Date(e.at).toISOString().slice(0, 16).replace('T', ' ')} v${e.v} [${e.where}] ${e.msg}${e.stack ? `\n   ${e.stack}` : ''}`)].join('\n');
}

export function install() {
  const show = () => {
    if (Date.now() - lastToast < 8000) return;
    lastToast = Date.now();
    toast(t('มีบางอย่างผิดพลาด แอปยังใช้ต่อได้ · ดูรายงานได้ที่ Settings', 'Something went wrong; the app still works. See Settings for a report.'), 4000);
  };
  window.addEventListener('error', (e) => {
    // a picture or script that failed to load is not a crash
    if (!e.error && !e.message) return;
    record(e.error || e.message);
    show();
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (r?.name === 'AbortError' || r?.name === 'NotAllowedError') return;
    record(r);
    show();
  });
}
