// Shared screen chrome: header, tab bar, toasts, bottom sheets, theme, install prompt.

import { $, $$, esc } from './util.js';
import { icon } from './icons.js';
import * as store from './store.js';
import { themeById, themeId, isQuick, THEME_KEY } from './themes.js';
import { t } from './i18n.js';

export function setHeader({ left = '', title = '', right = '' } = {}) {
  $('#tbLeft').innerHTML = left;
  $('#tbTitle').innerHTML = title;
  $('#tbRight').innerHTML = right;
}

/**
 * Header used on the main tabs: GeoNote wordmark, project name, and a button that goes round three
 * themes: the one picked in Settings → Sunlight (for glare) → Night → back to the picked one.
 */
export function mainHeader() {
  const cur = document.documentElement.dataset.theme;
  const step = cur === 'sun' ? 'sun' : cur === 'dark' ? 'night' : 'mine';
  // the icon shows the theme on screen now; tapping goes to the next one
  const [ic, label] = {
    mine: ['palette', t('ธีมที่เลือกไว้ · แตะเพื่อสลับเป็น Sunlight', 'Your theme · tap for Sunlight')],
    sun: ['sun', t('Sunlight · แตะเพื่อสลับเป็น Night', 'Sunlight · tap for Night')],
    night: ['moon', t('Night · แตะเพื่อกลับธีมที่เลือกไว้', 'Night · tap to go back to your theme')],
  }[step];
  setHeader({
    title: `<a class="brand" href="#/projects" aria-label="${t('โปรเจกต์', 'Project')} ${esc(store.getProject()?.name || '')}. ${t('แตะเพื่อเปลี่ยนโปรเจกต์', 'Tap to change project')}"><b>GeoNote</b><small>${esc(store.getProject()?.name || '')}${icon('chevron', 'chev')}</small></a>`,
    right: `<button type="button" class="icon-btn" id="themeBtn" aria-label="${label}">${icon(ic)}</button>`,
  });
  $('#themeBtn').onclick = async () => {
    const s = store.getSettings();
    const mine = pickedTheme(s);
    const next = step === 'mine' ? 'sun' : step === 'sun' ? 'dark' : mine;
    applyTheme(next);
    await store.updateSettings(step === 'mine' ? { theme: next, themeBeforeSun: mine } : { theme: next });
    mainHeader();
  };
}

/** The theme picked in Settings, even while Sunlight or Night is on from the header button. */
export function pickedTheme(s = store.getSettings()) {
  if (!isQuick(themeId(s.theme))) return themeById(s.theme).id;
  const back = s.themeBeforeSun && themeById(s.themeBeforeSun);
  return back && !back.quick ? back.id : 'geonote';
}

export function setTabbar(visible, active) {
  const bar = $('#tabbar');
  bar.classList.toggle('hide', !visible);
  for (const a of $$('.tab', bar)) {
    const on = a.dataset.tab === active;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

export function applyTheme(theme) {
  const t = themeById(theme);
  const root = document.documentElement;
  root.dataset.theme = t.id;
  root.dataset.mode = t.mode;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = t.bar;
  try { localStorage.setItem(THEME_KEY, JSON.stringify({ id: t.id, mode: t.mode, bar: t.bar })); } catch { /* private mode */ }
}

let toastTimer = null;
export function toast(msg, ms = 2400) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- the phone's Back button and open sheets ----------
// Opening a sheet adds one history step on the same address, so Back (button or gesture) closes
// the sheet instead of leaving the screen. Closing it any other way (✕, pulling it down, Esc, a
// button inside) never calls history.back() — code often navigates right after closing, and an
// asynchronous back() would undo that navigation. Instead the step is marked as spent, and the
// next Back skips over it (and over any step left behind when a sheet was left through a link).
//   { geoBase: id }  the screen under the sheet     { geoSheet: id }  the sheet is open
//   { geoDup: id }   the sheet was closed: a spent step with the same address as geoBase
let current = null; // the open overlay: { close(fromHistory) }
let here = null;    // history.state of the step we are on
let seq = 0;
const hstate = () => history.state || {};

function enterSheetStep() {
  const s = hstate();
  if (s.geoSheet) return;
  if (s.geoDup) { history.replaceState({ geoSheet: s.geoDup }, ''); here = history.state; return; }
  const id = `${Date.now().toString(36)}-${++seq}`;
  history.replaceState({ ...s, geoBase: id }, '');
  history.pushState({ geoSheet: id }, '');
  here = history.state;
}
function leaveSheetStep() {
  const s = hstate();
  if (s.geoSheet) { history.replaceState({ geoDup: s.geoSheet }, ''); here = history.state; }
}

let skipping = false; // we called history.back() ourselves to pass over a spent step
window.addEventListener('popstate', (e) => {
  const s = e.state || {};
  const prev = here;
  here = s;
  if (skipping) { skipping = false; return; }
  if (closeConfirm()) { if (!current) return; }
  if (current) { if (!s.geoSheet) current.close(true); return; }
  // landed on a spent step (or a sheet's step) on the way back: pass over it
  if (s.geoSheet || s.geoDup) { skipping = true; history.back(); return; }
  // Back pressed while on a spent step: it only led to the same screen, so go one more step
  if (prev?.geoDup && s.geoBase === prev.geoDup) { skipping = true; history.back(); }
});
window.addEventListener('hashchange', () => { here = history.state; });

/** Close whatever sheet is open (the screen is changing). */
export function closeOverlay() { current?.close(); }

// ---------- asking before something that cannot be undone ----------
// A small sheet of its own (#confirm), above any open sheet, so it can be used from inside one
// (e.g. deleting a photo in the photo viewer). Back or tapping outside counts as Cancel.
let confirmDone = null;
const confirmOpen = () => !!confirmDone;
function closeConfirm(answer = false) {
  if (!confirmDone) return false;
  const done = confirmDone;
  confirmDone = null;
  const box = document.getElementById('confirm');
  if (box) { box.className = ''; box.innerHTML = ''; }
  done(answer);
  return true;
}

/**
 * Ask a yes/no question in the app's own style. Resolves true when the action button is tapped.
 * @param {string} message  first line is the question; more lines are shown smaller
 * @param {{ ok?: string, cancel?: string, danger?: boolean }} opts
 */
export function confirmSheet(message, { ok, cancel, danger = true } = {}) {
  closeConfirm(false);
  let box = document.getElementById('confirm');
  if (!box) {
    box = document.createElement('div');
    box.id = 'confirm';
    document.body.appendChild(box);
  }
  const [head, ...rest] = String(message).split('\n');
  const body = rest.join('\n').trim();
  box.className = 'open';
  box.innerHTML = `<div class="scrim" data-cf="no"></div>
    <div class="cf-box" role="alertdialog" aria-modal="true" aria-labelledby="cfHead">
      <p class="cf-head" id="cfHead">${esc(head)}</p>
      ${body ? `<p class="cf-body">${esc(body).replace(/\n+/g, '<br>')}</p>` : ''}
      <div class="cf-btns">
        <button type="button" class="btn" data-cf="no">${esc(cancel || t('ยกเลิก', 'Cancel'))}</button>
        <button type="button" class="btn ${danger ? 'cf-danger' : 'cf-ok'}" data-cf="yes">${esc(ok || t('ลบ', 'Delete'))}</button>
      </div>
    </div>`;
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closeConfirm(false); }
  };
  document.addEventListener('keydown', onKey, true);
  return new Promise((resolve) => {
    confirmDone = (v) => { document.removeEventListener('keydown', onKey, true); resolve(v); };
    box.onclick = (e) => {
      const b = e.target.closest('[data-cf]');
      if (b) closeConfirm(b.dataset.cf === 'yes');
    };
    box.querySelector('[data-cf="no"].btn').focus();
  });
}

/**
 * Open an overlay (bottom sheet or full-screen). Clicks on [data-close] close it.
 * Opening one while another is open replaces it (the old one's onClose runs).
 * Returns { el, close }.
 */
export function openOverlay(html, { cls = 'sheet-wrap', onClick, onClose } = {}) {
  current?.close(true);
  const ov = $('#overlay');
  ov.className = `open ${cls}`;
  ov.innerHTML = `<div class="scrim" data-close></div>${html}`;
  let closed = false;
  const me = {};
  const close = (fromHistory = false) => {
    if (closed) return;
    closed = true;
    if (current === me) current = null;
    ov.className = '';
    ov.innerHTML = '';
    ov.onclick = null;
    document.removeEventListener('keydown', onKey);
    if (fromHistory !== true) leaveSheetStep();
    onClose?.();
  };
  me.close = close;
  current = me;
  enterSheetStep();
  const onKey = (e) => { if (e.key === 'Escape' && !confirmOpen()) close(); };
  document.addEventListener('keydown', onKey);
  ov.onclick = (e) => {
    if (e.target.closest('[data-close]')) return close();
    onClick?.(e, close);
  };
  // a link inside the sheet leads to another screen: route() closes the sheet when it changes screen
  const sheet = ov.querySelector('.sheet');
  if (sheet) {
    // a close button at the top, so nobody has to scroll to the bottom to get out
    sheet.insertAdjacentHTML('afterbegin', `<button type="button" class="sheet-x" data-close aria-label="${t('ปิด', 'Close')}">${icon('close')}</button>`);
    dragToClose(ov, sheet, close);
  }
  return { el: ov, close };
}

/** Pull a bottom sheet down to close it (from its top, or anywhere once it is scrolled to the top). */
function dragToClose(ov, sheet, close) {
  const scrim = ov.querySelector('.scrim');
  let y0 = null, t0 = 0, dy = 0, active = false;
  const reset = (animate) => {
    sheet.style.transition = animate ? 'transform 0.22s ease-out' : '';
    sheet.style.transform = '';
    if (scrim) { scrim.style.transition = animate ? 'opacity 0.22s' : ''; scrim.style.opacity = ''; }
  };
  const finish = () => {
    if (!active) { y0 = null; return; }
    const v = dy / Math.max(1, performance.now() - t0);
    y0 = null;
    active = false;
    if (dy > 110 || (dy > 30 && v > 0.6)) {
      sheet.style.transition = 'transform 0.2s ease-in';
      sheet.style.transform = 'translateY(100%)';
      if (scrim) { scrim.style.transition = 'opacity 0.2s'; scrim.style.opacity = '0'; }
      setTimeout(close, 190);
    } else reset(true);
  };
  sheet.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { y0 = null; return; }
    y0 = e.touches[0].clientY; t0 = performance.now(); dy = 0; active = false;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 === null) return;
    const d = e.touches[0].clientY - y0;
    if (!active) {
      if (d > 8 && sheet.scrollTop <= 0) { active = true; sheet.style.transition = 'none'; }
      else if (d < -4 || sheet.scrollTop > 0) { y0 = null; return; }
      else return;
    }
    e.preventDefault();
    dy = Math.max(0, d - 8);
    sheet.style.transform = `translateY(${dy}px)`;
    if (scrim) scrim.style.opacity = String(Math.max(0.15, 1 - dy / 400));
  }, { passive: false });
  sheet.addEventListener('touchend', finish);
  sheet.addEventListener('touchcancel', finish);
  // mouse: drag the grip
  const grip = sheet.querySelector('.sheet-grip');
  grip?.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') return;
    y0 = e.clientY; t0 = performance.now(); dy = 0; active = true; sheet.style.transition = 'none';
    const move = (ev) => { dy = Math.max(0, ev.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); finish(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

// Android/desktop Chrome offer an install prompt we can trigger from a button.
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  document.dispatchEvent(new CustomEvent('geo:installable'));
});
export const canPromptInstall = () => !!deferredInstall;
export async function promptInstall() {
  if (!deferredInstall) return false;
  deferredInstall.prompt();
  const choice = await deferredInstall.userChoice.catch(() => null);
  deferredInstall = null;
  return choice?.outcome === 'accepted';
}
