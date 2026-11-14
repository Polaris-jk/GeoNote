// GeoNote — boot and screen routing:
// #/gps  #/map  #/stations  #/station/<id> (read-only)  #/station/<id>/edit  #/projects  #/summary
// #/section (cross section)  #/settings

import * as store from './store.js';
import * as gps from './gps.js';
import * as offline from './offlinemap.js';
import { icon } from './icons.js';
import { setTabbar, toast, applyTheme, closeOverlay } from './ui.js';
import * as errors from './errors.js';
import { esc } from './util.js';
import * as gpsView from './views/gps-view.js';
import * as mapView from './views/map-view.js';
import * as stationsView from './views/stations-view.js';
import * as stationView from './views/station-view.js';
import * as stationDetail from './views/station-detail.js';
import * as summaryView from './views/summary-view.js';
import * as sectionView from './views/section-view.js';
import * as settingsView from './views/settings-view.js';
import * as projectsView from './views/projects-view.js';
import { t, getLang, setLang } from './i18n.js';

const ROUTES = {
  gps: gpsView.render,
  map: mapView.render,
  stations: stationsView.render,
  station: stationDetail.render,
  stationEdit: stationView.render,
  summary: summaryView.render,
  section: sectionView.render,
  settings: settingsView.render,
  projects: projectsView.render,
};
const TAB_ICONS = { gps: 'gps', map: 'map', stations: 'stations', settings: 'settings' };

let cleanup = null;
let navToken = 0;
let prevHash = '#/gps';
let firstRoute = null; // set once the first screen has drawn; no animation before that
const SUB = ['station', 'stationEdit', 'projects', 'summary', 'section'];
const scrollKept = new Map(); // address → how far its screen was scrolled, for coming back with Back
let prevView = 'gps';

/** Run the screen change as a short animation where the browser can (View Transitions). */
function animated(view, back, swap) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!document.startViewTransition || reduce || document.hidden || firstRoute === null) return swap();
  // into a sub-screen slides in from the right, back out of it slides to the right, tabs fade
  const dir = SUB.includes(view) && !SUB.includes(prevView) ? 'in'
    : (!SUB.includes(view) && SUB.includes(prevView)) || (back && SUB.includes(view)) ? 'out' : 'fade';
  document.documentElement.dataset.nav = dir;
  let result;
  // the screen is swapped inside the transition; the old picture stays at most ~0.3 s
  const tr = document.startViewTransition(() => {
    result = swap();
    return Promise.race([result, new Promise((r) => setTimeout(r, 300))]);
  });
  tr.ready.catch(() => {}); // a skipped or timed-out animation is not an error: the screen still changes
  tr.finished.catch(() => {}).finally(() => { delete document.documentElement.dataset.nav; });
  return tr.updateCallbackDone.catch(() => {}).then(() => result);
}

async function route() {
  const hash = location.hash || '#/gps';
  const [name, arg, sub] = hash.replace(/^#\/?/, '').split('?')[0].split('/');
  const key = name === 'station' && sub === 'edit' ? 'stationEdit' : name;
  const view = ROUTES[key] ? key : 'gps';
  // every history step is marked the first time it is shown; coming to a marked one again means
  // Back (or Forward). Link taps fire popstate too, so that event cannot tell.
  const hs = history.state || {};
  const back = hs.geoSeen != null || !!hs.geoDup || !!hs.geoSheet; // sheet steps are never new screens
  if (!back) history.replaceState({ ...hs, geoSeen: Date.now() }, '');
  closeOverlay(); // a sheet left open (e.g. through a link inside it) closes with its screen
  const host = document.getElementById('view');
  if (prevHash !== hash) scrollKept.set(prevHash, host.scrollTop);
  if (cleanup) {
    try { cleanup(); } catch (err) { console.error(err); }
    cleanup = null;
  }
  const token = ++navToken;
  const ctx = { alive: () => token === navToken, prev: prevHash };
  prevHash = hash;

  await animated(view, back, async () => {
    // Each screen gets a brand-new container, so event listeners from the previous screen
    // (e.g. another station's form) can never fire on this one.
    host.className = `view-${view}`;
    host.scrollTop = 0;
    host.replaceChildren();
    const root = document.createElement('div');
    root.className = 'view-root';
    host.appendChild(root);
    const isSub = SUB.includes(view);
    setTabbar(!isSub, isSub ? '' : view);
    prevView = view;
    try {
      const c = await ROUTES[view](root, ctx, arg);
      if (typeof c === 'function') {
        if (token === navToken) cleanup = c;
        else c();
      }
    } catch (err) {
      console.error(err);
      errors.record(err, view);
      if (token === navToken) root.innerHTML = `<div class="empty"><p>${t('เกิดข้อผิดพลาด', 'Something went wrong')}: ${esc(err.message)}</p></div>`;
    }
    // came back with Back: the list is where it was left
    if (back && token === navToken && scrollKept.has(hash)) host.scrollTop = scrollKept.get(hash);
  });
}

// A new version: the phone has downloaded it in the background. Offer to switch now, but never
// reload by itself — someone may be typing field notes.
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker:', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) showUpdateBar(); });
}
function showUpdateBar() {
  if (document.getElementById('updBar')) return;
  const bar = document.createElement('div');
  bar.id = 'updBar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = `<span>${t('มี GeoNote เวอร์ชันใหม่', 'A new version of GeoNote is ready')}</span>
    <button type="button" class="upd-go">${t('อัปเดตเลย', 'Update now')}</button>
    <button type="button" class="upd-x" aria-label="${t('ไว้ทีหลัง', 'Later')}">${icon('close')}</button>`;
  bar.addEventListener('click', (e) => {
    if (e.target.closest('.upd-x')) { bar.remove(); return; }
    if (!e.target.closest('.upd-go')) return;
    // the station form saves as you type, but give it a moment to finish
    if (document.querySelector('.view-stationEdit .save-state.saving')) {
      toast(t('กำลังบันทึก รอสักครู่แล้วกดอีกครั้ง', 'Still saving. Tap again in a moment.'));
      return;
    }
    location.reload();
  });
  document.body.appendChild(bar);
}

// ---------- loading screen ----------
// Shown once per launch for at least SPLASH_MS, and until the first screen has drawn.
const SPLASH_MS = 2000;
function hideSplash(now = false) {
  const el = document.getElementById('splash');
  if (!el || el.classList.contains('gone')) return;
  try { sessionStorage.setItem('geonote.splash', '1'); } catch { /* private mode */ }
  el.classList.add('out');
  setTimeout(() => el.classList.add('gone'), now ? 0 : 360);
}
function scheduleSplash(ready) {
  if (document.documentElement.classList.contains('no-splash')) return;
  document.getElementById('splash')?.addEventListener('click', () => hideSplash(), { once: true });
  // performance.now() counts from the moment the app was opened
  const min = new Promise((r) => setTimeout(r, Math.max(0, SPLASH_MS - performance.now())));
  const cap = new Promise((r) => setTimeout(r, 6000)); // never stuck behind a slow first screen
  Promise.race([Promise.all([min, ready]), cap]).then(() => hideSplash());
}

async function boot() {
  errors.install();
  let firstDrawn;
  const drawn = new Promise((r) => { firstDrawn = r; });
  scheduleSplash(drawn);
  for (const a of document.querySelectorAll('.tab')) {
    a.insertAdjacentHTML('afterbegin', icon(TAB_ICONS[a.dataset.tab]));
  }
  try {
    await store.init();
  } catch (err) {
    document.getElementById('view').innerHTML = `<div class="empty"><p>${t('เปิดที่เก็บข้อมูลในเครื่องไม่ได้', 'Cannot open the storage on this phone')} (${esc(err.message)})</p><p>${t('ถ้าใช้โหมด Private Browsing ให้ปิดก่อน แล้วเปิด GeoNote ใหม่', 'If you are in Private Browsing, turn it off and open GeoNote again.')}</p></div>`;
    errors.record(err, 'storage');
    hideSplash(true);
    return;
  }
  await gps.init(); // last known position only; the GPS itself stays off
  // the language kept with the settings wins over the browser copy (e.g. after site data was cleared)
  const savedLang = store.getSettings().lang;
  if (savedLang && savedLang !== getLang()) setLang(savedLang);
  const TAB_NAMES = { gps: ['GPS', 'GPS'], map: ['แผนที่', 'Map'], stations: ['Stations', 'Stations'], settings: ['ตั้งค่า', 'Settings'] };
  const labelTabbar = () => {
    document.getElementById('tabbar')?.setAttribute('aria-label', t('เมนูหลัก', 'Main menu'));
    for (const a of document.querySelectorAll('.tab')) {
      const span = a.querySelector('span');
      if (span) span.textContent = t(...TAB_NAMES[a.dataset.tab]);
    }
  };
  labelTabbar();
  applyTheme(store.getSettings().theme);
  window.addEventListener('hashchange', route);
  // language switched in Settings: redraw the current screen in the new language
  document.addEventListener('geonote:lang', () => { labelTabbar(); route(); });
  if (!location.hash) history.replaceState(null, '', '#/gps');
  await route().catch(() => {});
  firstRoute = true;
  firstDrawn();
  registerServiceWorker();
  // the Isan offline map comes with the app: fetched in the background on the first online launch
  setTimeout(() => offline.autoFetchIsan(store.getSettings(), (msg) => toast(msg, 3500)), 4000);
}

boot();
