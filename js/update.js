// Updates of the app itself (the service worker, sw.js).
//
// The phone checks for a new version when the app opens, each time it comes back to the screen,
// and every 30 minutes while it is open. A new version is downloaded in the background and then
// switched to straight away (the page reloads), except while a station is being edited or a sheet
// is open: then the "new version" bar shows and the switch happens as soon as that screen is left.
// Field notes are kept in IndexedDB, which an update never touches.

import { icon } from './icons.js';
import { toast } from './ui.js';
import { t } from './i18n.js';

let reloading = false;

/** Someone may be typing: the station form, or any sheet open. */
const busy = () => /^#\/station\/[^/]+\/edit/.test(location.hash)
  || !!document.querySelector('#overlay.open, #confirm.open')
  || !!document.querySelector('.save-state.saving');

function reloadNow() {
  if (reloading) return;
  reloading = true;
  location.reload();
}

function applyUpdate() {
  if (!busy()) { reloadNow(); return; }
  showUpdateBar();
  const later = () => {
    if (busy()) return;
    window.removeEventListener('hashchange', later);
    clearInterval(timer);
    setTimeout(() => { if (!busy()) reloadNow(); }, 600);
  };
  const timer = setInterval(later, 2000);
  window.addEventListener('hashchange', later);
}

function showUpdateBar() {
  if (document.getElementById('updBar')) return;
  const bar = document.createElement('div');
  bar.id = 'updBar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span>${t('มี GeoNote เวอร์ชันใหม่ จะอัปเดตเมื่อออกจากหน้านี้', 'A new version of GeoNote is ready. It switches when you leave this screen')}</span>
    <button type="button" class="upd-go">${t('อัปเดตเลย', 'Update now')}</button>
    <button type="button" class="upd-x" aria-label="${t('ไว้ทีหลัง', 'Later')}">${icon('close')}</button>`;
  bar.addEventListener('click', (e) => {
    if (e.target.closest('.upd-x')) { bar.remove(); return; }
    if (!e.target.closest('.upd-go')) return;
    // the station form saves as you type, but give it a moment to finish
    if (document.querySelector('.save-state.saving')) {
      toast(t('กำลังบันทึก รอสักครู่แล้วกดอีกครั้ง', 'Still saving. Tap again in a moment.'));
      return;
    }
    reloadNow();
  });
  document.body.appendChild(bar);
}

let reg = null;
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hadController = !!navigator.serviceWorker.controller;
  // updateViaCache 'none': sw.js and the scripts it imports are always checked on the server
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then((r) => { reg = r; })
    .catch((err) => console.warn('Service worker:', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) applyUpdate(); });
  const check = () => { reg?.update().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  window.addEventListener('online', check);
  setInterval(check, 30 * 60 * 1000);
}

/**
 * The "Check for updates" button. Resolves 'found' (a new version is downloading; the app switches
 * to it by itself), 'latest', or 'offline'.
 */
export async function checkNow() {
  if (!navigator.onLine) return 'offline';
  const r = reg || (await navigator.serviceWorker?.getRegistration());
  if (!r) return 'latest';
  try { await r.update(); } catch { return 'offline'; }
  return r.installing || r.waiting ? 'found' : 'latest';
}

/**
 * Last resort when the phone seems stuck on an old version: forget the app's files (not the notes,
 * photos or downloaded maps) and load everything again from the website.
 */
export async function reinstallFiles() {
  const keys = await caches.keys();
  await Promise.all(keys.filter((k) => k.startsWith('geo-v')).map((k) => caches.delete(k)));
  const regs = (await navigator.serviceWorker?.getRegistrations()) || [];
  await Promise.all(regs.map((x) => x.unregister()));
  reloadNow();
}
