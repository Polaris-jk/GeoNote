// GeoNote service worker — makes the app open with no signal.
//
// Two caches, so an update downloads only what changed:
//   SHELL_CACHE  index.html, css/, js/ and the small data files — new for every version.
//                When you change any of these, bump VERSION.
//   STATIC_CACHE fonts, icons, vendor libraries, the Isan rock units (3.5 MB) — kept across
//                versions. When you change one of THESE files (or add one to STATIC), bump
//                STATIC_VERSION as well, or phones keep the old copy.

const VERSION = 'geo-v2.1.9';
const SHELL_CACHE = `${VERSION}-shell`;
const STATIC_VERSION = 'geo-static-v1';
const STATIC_CACHE = STATIC_VERSION;
const TILE_CACHE = 'geo-tiles-v1';
const MAX_TILES = 2500; // roughly 40–60 MB of map you have viewed while online

const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/fonts.css',
  'js/app.js',
  'js/ui.js',
  'js/util.js',
  'js/icons.js',
  'js/geomath.js',
  'js/utm.js',
  'js/geoid-th.js',
  'js/gps.js',
  'js/compass.js',
  'js/db.js',
  'js/store.js',
  'js/vocab.js',
  'js/export.js',
  'js/map.js',
  'js/coords.js',
  'js/gallery.js',
  'js/swipe.js',
  'js/summary.js',
  'js/xlsx.js',
  'js/attitude.js',
  'js/exif.js',
  'js/draw.js',
  'js/smartphoto.js',
  'js/smartauto.js',
  'js/rockcolors.js',
  'js/config.js',
  'js/basemaps.js',
  'js/geology.js',
  'js/offlinemap.js',
  'js/regions.js',
  'js/themes.js',
  'js/i18n.js',
  'js/pointtype.js',
  'js/errors.js',
  'js/dem.js',
  'js/contours.js',
  'js/xsection.js',
  'js/views/section-view.js',
  'js/views/offline-dl.js',
  'js/views/coord-sheet.js',
  'js/update.js',
  'data/regions.json',
  'js/views/basemap-btn.js',
  'js/views/gps-view.js',
  'js/views/station-view.js',
  'js/views/stations-view.js',
  'js/views/map-view.js',
  'js/views/settings-view.js',
  'js/views/projects-view.js',
  'js/views/station-detail.js',
  'js/views/clino.js',
  'js/views/camera.js',
  'js/views/summary-view.js',
  'js/views/export-sheet.js',
];

// files that rarely change (see STATIC_VERSION above)
const STATIC = [
  'icons/favicon.ico',
  'icons/favicon-32.png',
  'icons/icon-maskable-512.png',
  'vendor/offline-map.js',
  'data/rock_colors.json',
  'data/geol/isan.geojson',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/fflate.js',
  'fonts/ibm-plex-sans-thai-thai-400-normal.woff2',
  'fonts/ibm-plex-sans-thai-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-thai-thai-500-normal.woff2',
  'fonts/ibm-plex-sans-thai-latin-500-normal.woff2',
  'fonts/ibm-plex-sans-thai-thai-600-normal.woff2',
  'fonts/ibm-plex-sans-thai-latin-600-normal.woff2',
  'fonts/ibm-plex-mono-latin-400-normal.woff2',
  'fonts/ibm-plex-mono-latin-500-normal.woff2',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
  'icons/splash-264.png',
  // v1.7 theme backgrounds and heading fonts
  'img/mark-hill.svg',
  'img/mark-redcircle.svg',
  'img/tex-amethyst-splash.svg',
  'img/tex-amethyst.svg',
  'img/tex-contour.svg',
  'img/tex-leather.svg',
  'img/tex-mist.svg',
  'img/tex-reseau.svg',
  'img/tex-rosegranite.svg',
  'img/tex-startrails-splash.svg',
  'img/tex-startrails.svg',
  'fonts/chakra-petch-latin-600-normal.woff2',
  'fonts/chakra-petch-thai-600-normal.woff2',
  'fonts/chonburi-latin-400-normal.woff2',
  'fonts/chonburi-thai-400-normal.woff2',
  'fonts/fahkwang-latin-600-normal.woff2',
  'fonts/fahkwang-thai-600-normal.woff2',
  'fonts/itim-latin-400-normal.woff2',
  'fonts/itim-thai-400-normal.woff2',
  'fonts/mali-latin-600-normal.woff2',
  'fonts/mali-thai-600-normal.woff2',
  'fonts/niramit-latin-600-normal.woff2',
  'fonts/niramit-thai-600-normal.woff2',
  'fonts/sriracha-latin-400-normal.woff2',
  'fonts/sriracha-thai-400-normal.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL.map((f) => store(shell, f)));
    // the static set is downloaded only for the files this phone does not have yet
    const stat = await caches.open(STATIC_CACHE);
    const have = new Set((await stat.keys()).map((r) => new URL(r.url).pathname));
    const base = new URL('./', self.location).pathname;
    await Promise.all(STATIC.filter((f) => !have.has(base + f)).map((f) => store(stat, f)));
    await self.skipWaiting();
  })());
});

// Like cache.add, but never keeps a redirected response. Cloudflare Pages redirects
// /index.html to / (and would do the same to any other .html file or folder), and Safari
// refuses to open a page from a redirected service-worker response.
// cache: 'reload' skips the browser's HTTP cache, so a new version never keeps an old file.
async function store(cache, f) {
  const res = await fetch(new Request(f, { cache: 'reload' }));
  if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
  await cache.put(f, await clean(res));
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = (k) => (k.startsWith('geo-v') && k !== SHELL_CACHE) || (k.startsWith('geo-static-') && k !== STATIC_CACHE);
    await Promise.all(keys.filter(old).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname.endsWith('tile.openstreetmap.org')) {
    event.respondWith(tile(req));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // newest when online, cached copy offline: the publisher's settings (e.g. the satellite key)
  // and the list of region files on the website
  const fresh = ['js/config.js', 'data/regions.json'].find((f) => url.pathname.endsWith(`/${f}`));
  if (fresh) {
    event.respondWith(fetch(req, { cache: 'no-store' }).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(SHELL_CACHE).then((c) => c.put(fresh, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(fresh)));
    return;
  }
  // region files are large and kept in IndexedDB by the app, not in the service worker cache
  if (/\/data\/(map|geol)\//.test(url.pathname) && !url.pathname.endsWith('/isan.geojson')) return;
  if (req.mode === 'navigate') {
    // Cloudflare redirects /index.html to /, and Safari refuses to open a page from a
    // service worker response that was redirected. Hand it a clean copy.
    event.respondWith((async () => {
      const r = (await caches.match('./')) || (await caches.match('index.html'));
      return r ? clean(r) : fetch(req);
    })());
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((r) => (r ? clean(r) : fetch(req))),
  );
});

async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

let puts = 0;
async function tile(req) {
  const cache = await caches.open(TILE_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    // Only CORS responses: opaque ones are padded to megabytes each and would eat the
    // storage quota that the field notebook itself needs.
    if (res.ok && res.type === 'cors') {
      cache.put(req, res.clone()).then(() => { if (++puts % 50 === 0) trim(cache); }).catch(() => {});
    }
    return res;
  } catch {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function trim(cache) {
  const keys = await cache.keys();
  const extra = keys.length - MAX_TILES;
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}
