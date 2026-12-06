// How coordinates are shown: 6-figure grid reference first (for plotting on 1:50,000 maps), with
// UTM easting/northing smaller below it; Lat/Long when chosen.

import * as store from './store.js';
import { toUTM, gridRef } from './utm.js';
import { fmtLat, fmtLon } from './geomath.js';
import { t } from './i18n.js';

export const COORD_MODES = [
  ['utm', 'Grid Ref / UTM'],
  ['dd', 'Lat/Long'],
  ['dms', 'Lat/Long DMS'],
];

export const coordMode = () => {
  const m = store.getSettings().coordFormat;
  return m === 'dd' || m === 'dms' ? m : 'utm';
};

/**
 * Rows of [label (HTML), value (text), row class] for a position in the chosen display mode.
 * UTM mode: the grid reference big, easting/northing as one smaller row.
 */
export function coordRows(fix, mode = coordMode()) {
  if (!fix) return [];
  if (mode === 'utm') {
    const u = toUTM(fix.lat, fix.lon, store.zoneLock());
    if (u) {
      const g = gridRef(u);
      return [
        [`Grid Ref<small>${u.zone}${u.band} ${g.square}</small>`, g.gr, 'gr'],
        ['UTM', `E ${Math.round(u.easting)}  N ${Math.round(u.northing)}`, 'sub'],
        ['Lat/Long', fullLatLon(fix), 'sub ll'],
      ];
    }
  }
  const fmt = mode === 'dms' ? 'dms' : 'dd';
  return [
    ['Latitude', fmtLat(fix.lat, fmt)],
    ['Longitude', fmtLon(fix.lon, fmt)],
  ];
}

/** Decimal degree as the GPS gave it: every decimal kept, up to 8 (≈1 mm; beyond is rounding noise). */
export const fullDeg = (v) => String(Number(v.toFixed(8)));

/** "16.4741237, 102.8231054" — the Lat/Long row under UTM, in full. */
export function fullLatLon(fix) {
  return `${fullDeg(fix.lat)}, ${fullDeg(fix.lon)}`;
}

/** Text put on the clipboard by the copy button. */
export function coordText(fix, mode = coordMode()) {
  if (!fix) return '';
  if (mode === 'utm') {
    const u = toUTM(fix.lat, fix.lon, store.zoneLock());
    if (u) {
      const g = gridRef(u);
      return `GR ${g.gr6} (${u.zone}${u.band} ${g.square}) · E ${Math.round(u.easting)} N ${Math.round(u.northing)}`;
    }
  }
  if (mode === 'dms') return `${fmtLat(fix.lat, 'dms')} ${fmtLon(fix.lon, 'dms')}`;
  return `${fix.lat.toFixed(6)}, ${fix.lon.toFixed(6)}`;
}

/** "เมื่อ 16:49:05 (2 นาทีก่อน)" */
export function fixAge(fix, now = Date.now()) {
  if (!fix) return '';
  const ts = fix.received || fix.time;
  const s = Math.max(0, Math.round((now - ts) / 1000));
  const d = new Date(fix.time || ts);
  const clock = d.toLocaleTimeString('en-GB', { hour12: false });
  let ago;
  if (s < 10) ago = t('เมื่อสักครู่', 'just now');
  else if (s < 60) ago = t(`${s} วินาทีก่อน`, `${s} s ago`);
  else if (s < 3600) ago = t(`${Math.round(s / 60)} นาทีก่อน`, `${Math.round(s / 60)} min ago`);
  else if (s < 86400) ago = t(`${Math.round(s / 3600)} ชั่วโมงก่อน`, `${Math.round(s / 3600)} h ago`);
  else ago = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  return t(`เมื่อ ${clock} (${ago})`, `at ${clock} (${ago})`);
}

/** Rows with dashes before there is a fix, in the same layout. */
export function emptyRows(mode = coordMode()) {
  if (mode === 'utm') return [['Grid Ref<small>—</small>', '— —', 'gr'], ['UTM', 'E —  N —', 'sub'], ['Lat/Long', '—', 'sub ll']];
  return [['Latitude', '—'], ['Longitude', '—']];
}

// ---------- typed coordinates ----------

/**
 * A latitude or longitude typed by hand: decimal degrees ("16.4741", "-0.5"), or degrees, minutes
 * and seconds in any common writing ("14°24'42.18\"N", "14 24 42.18 N", "102d12m3.1sE", "14°24.703'").
 * S and W (or a minus sign) make it negative. Returns degrees, or null when it cannot be read.
 */
export function parseDeg(text, isLat) {
  let s = String(text ?? '').trim().toUpperCase().replace(/,(?=\d)/g, '.');
  if (!s) return null;
  // 102d12m3.08sE: letters as degree, minute and second marks (an S right before E/W is seconds)
  s = s.replace(/(\d)\s*D(?=[\s\d.])/g, '$1° ').replace(/(\d)\s*M(?=[\s\d.])/g, "$1' ").replace(/(\d)S(?=\s*[NEW]\s*$)/, '$1" ');
  let sign = 1;
  const hemi = s.match(/[NSEW]/g);
  if (hemi) {
    if (hemi.length > 1) return null;
    const h = hemi[0];
    if ((isLat && (h === 'E' || h === 'W')) || (!isLat && (h === 'N' || h === 'S'))) return null;
    if (h === 'S' || h === 'W') sign = -1;
    s = s.replace(/[NSEW]/, ' ');
  }
  if (/^\s*-/.test(s)) { sign = -sign; s = s.replace('-', ' '); }
  if (/[^\d.\s°º'′’"″”DMS]/.test(s.replace(/''/g, '"'))) return null;
  const parts = s.match(/\d+(?:\.\d+)?|\.\d+/g);
  if (!parts || parts.length > 3) return null;
  const [d, m = 0, sec = 0] = parts.map(Number);
  if (parts.length > 1 && (m >= 60 || sec >= 60 || !Number.isInteger(d))) return null;
  if (parts.length > 2 && !Number.isInteger(m)) return null;
  const v = sign * (d + m / 60 + sec / 3600);
  return Math.abs(v) <= (isLat ? 90 : 180) ? v : null;
}

/** "16.4741, 102.8231" (or with DMS) pasted into one box → { lat, lon }, or null. */
export function parseLatLonPair(text) {
  const s = String(text ?? '').trim();
  let parts;
  if (s.includes(';')) parts = s.split(/\s*;\s*/);
  else if (s.includes('.') && s.includes(',')) parts = s.split(/\s*,\s*/);
  else if (/,\s/.test(s)) parts = s.split(/\s*,\s+/);
  else if (/[NS]/i.test(s) && /[EW]/i.test(s)) parts = s.split(/(?<=[NS])\s*/i);
  else parts = s.split(/\s+/);
  parts = parts.filter((x) => x.trim());
  if (parts.length !== 2) return null;
  const lat = parseDeg(parts[0], true), lon = parseDeg(parts[1], false);
  return lat != null && lon != null ? { lat, lon } : null;
}

/** Inside Thailand and its borders (to catch a wrong zone or a swapped number). */
export const nearThailand = (lat, lon) => lat > 5 && lat < 21 && lon > 97 && lon < 106;
