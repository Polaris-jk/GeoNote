// Type a station's coordinates by hand: UTM (zone, easting, northing) or Lat/Long in decimal
// degrees or degrees-minutes-seconds, all WGS84, with the height if known. When no height is typed,
// it is read from the DEM (js/dem.js) when the heights of that place can be had.

import * as store from '../store.js';
import * as dem from '../dem.js';
import { toUTM, fromUTM, gridRef, utmZone } from '../utm.js';
import { coordMode, parseDeg, parseLatLonPair, nearThailand, fullDeg } from '../coords.js';
import { openOverlay, toast } from '../ui.js';
import { parseNum } from '../util.js';
import { t } from '../i18n.js';

const ZONES = [46, 47, 48, 49];

/**
 * Open the sheet. `initial` is the current location (or null); `near` a nearby point that picks the
 * UTM zone when there is no location yet. Resolves { lat, lon, alt } with alt
 * null when left empty, or null when closed without saving.
 */
export function openCoordSheet({ title, initial = null, near = null, okLabel } = {}) {
  let mode = coordMode() === 'utm' ? 'utm' : 'll';
  const u0 = initial ? toUTM(initial.lat, initial.lon, store.zoneLock()) : null;
  const zone0 = u0?.zone || store.zoneLock() || (near ? utmZone(near.lat, near.lon) : 47);
  return new Promise((resolve) => {
    let result = null;
    const { el, close } = openOverlay(`<div class="sheet coord-sheet" role="dialog" aria-label="${title}">
      <div class="sheet-grip"></div>
      <h3>${title}</h3>
      <p class="sheet-sub">WGS84</p>
      <div class="seg" role="radiogroup" aria-label="${t('ระบบพิกัด', 'Coordinate system')}" id="cMode">
        <button type="button" role="radio" data-cmode="utm">UTM</button>
        <button type="button" role="radio" data-cmode="ll">Lat/Long</button>
      </div>
      <div class="c-utm">
        <div class="c-grid">
          <label class="field"><span class="lbl">Zone</span><span class="select"><select id="cZone">${ZONES.map((z) => `<option value="${z}"${z === zone0 ? ' selected' : ''}>${z}N</option>`).join('')}</select></span></label>
          <label class="field"><span class="lbl">Easting (E)</span><input type="text" inputmode="decimal" id="cE" value="${u0 ? Math.round(u0.easting) : ''}" placeholder="267600" autocomplete="off"></label>
          <label class="field"><span class="lbl">Northing (N)</span><input type="text" inputmode="decimal" id="cN" value="${u0 ? Math.round(u0.northing) : ''}" placeholder="1822633" autocomplete="off"></label>
        </div>
      </div>
      <div class="c-ll">
        <div class="field-2">
          <label class="field"><span class="lbl">Latitude</span><input type="text" id="cLat" value="${initial ? fullDeg(initial.lat) : ''}" placeholder="16.474124" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
          <label class="field"><span class="lbl">Longitude</span><input type="text" id="cLon" value="${initial ? fullDeg(initial.lon) : ''}" placeholder="102.823105" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        </div>
        <p class="hint">${t(`ทศนิยม เช่น 16.474124 หรือองศา ลิปดา ฟิลิปดา เช่น 14°24'42.18"N หรือ 14 24 42.18 N · วางทั้งสองค่าในช่อง Latitude ได้`, `Decimal, e.g. 16.474124, or degrees minutes seconds, e.g. 14°24'42.18"N or 14 24 42.18 N · You can paste both into Latitude`)}</p>
      </div>
      <label class="field"><span class="lbl">${t('ความสูง (ม.) ไม่บังคับ', 'Altitude (m), optional')}</span><input type="text" inputmode="decimal" id="cAlt" value="${initial?.alt != null ? Math.round(initial.alt) : ''}" placeholder="${t('ว่างไว้ แอปจะอ่านจาก DEM', 'Leave empty to read it from the DEM')}" autocomplete="off"></label>
      <p class="c-prev" id="cPrev" aria-live="polite"></p>
      <div class="btn-row">
        <button type="button" class="btn" data-close>${t('ยกเลิก', 'Cancel')}</button>
        <button type="button" class="btn-primary" data-ok>${okLabel || t('ใช้พิกัดนี้', 'Use these')}</button>
      </div>
    </div>`, {
      onClose: () => resolve(result),
      onClick: (e, done) => {
        const b = e.target.closest('[data-cmode]');
        if (b) { switchMode(b.dataset.cmode); return; }
        if (e.target.closest('[data-ok]')) {
          const r = read(true);
          if (!r) { toast(t('ตรวจพิกัดอีกครั้ง ช่องที่เป็นสีแดงอ่านไม่ได้', 'Check the coordinates: the red boxes cannot be read'), 3000); return; }
          result = r;
          done();
        }
      },
    });
    const $ = (s) => el.querySelector(s);

    /** The typed position, or null. `mark` paints unreadable boxes red. */
    function read(mark = false) {
      const bad = new Set();
      let pos = null;
      if (mode === 'utm') {
        const E = parseNum($('#cE').value), N = parseNum($('#cN').value);
        if (!(E > 100000 && E < 900000)) bad.add('#cE');
        if (!(N > 0 && N < 9400000)) bad.add('#cN');
        if (!bad.size) pos = fromUTM(Number($('#cZone').value), E, N);
      } else {
        const pair = parseLatLonPair($('#cLat').value);
        if (pair && !$('#cLon').value.trim()) {
          $('#cLat').value = fullDeg(pair.lat);
          $('#cLon').value = fullDeg(pair.lon);
        }
        const lat = parseDeg($('#cLat').value, true), lon = parseDeg($('#cLon').value, false);
        if (lat == null) bad.add('#cLat');
        if (lon == null) bad.add('#cLon');
        if (!bad.size) pos = { lat, lon };
      }
      const altText = $('#cAlt').value.trim();
      const alt = altText ? parseNum(altText) : null;
      if (altText && (alt == null || alt < -500 || alt > 9000)) bad.add('#cAlt');
      for (const id of ['#cE', '#cN', '#cLat', '#cLon', '#cAlt']) {
        // red on OK, and back to normal as soon as the box reads well
        if (mark) $(id).classList.toggle('invalid', bad.has(id));
        else if (!bad.has(id)) $(id).classList.remove('invalid');
      }
      return pos && !bad.size ? { lat: pos.lat, lon: pos.lon, alt } : null;
    }

    /** One line showing the position in the other system, so a typing slip shows up. */
    function preview() {
      const r = read();
      const out = $('#cPrev');
      if (!r) { out.innerHTML = ''; return; }
      const u = toUTM(r.lat, r.lon, store.zoneLock());
      const g = gridRef(u);
      const other = mode === 'utm'
        ? `Lat/Long ${r.lat.toFixed(6)}, ${r.lon.toFixed(6)}`
        : `UTM ${u.zone}N E ${Math.round(u.easting)} N ${Math.round(u.northing)}`;
      const zoneNote = mode === 'utm' && utmZone(r.lat, r.lon) !== Number($('#cZone').value)
        ? t(' (อยู่นอกโซนที่เลือก)', ' (outside the chosen zone)') : '';
      out.innerHTML = `<span>= ${other}${zoneNote}</span><span>Grid Ref <b>${g.gr}</b> ${u.zone}${u.band} ${g.square}</span>`
        + (nearThailand(r.lat, r.lon) ? '' : `<span class="warn-text">${t('จุดนี้อยู่นอกประเทศไทย ตรวจโซน หรือดูว่าสลับตัวเลขหรือไม่', 'This point is outside Thailand: check the zone, or whether the numbers are swapped')}</span>`);
    }

    function switchMode(m) {
      // carry what was typed over to the other system
      const r = read();
      mode = m;
      if (r) {
        const u = toUTM(r.lat, r.lon, Number($('#cZone').value));
        $('#cE').value = Math.round(u.easting);
        $('#cN').value = Math.round(u.northing);
        $('#cLat').value = fullDeg(Number(r.lat.toFixed(7)));
        $('#cLon').value = fullDeg(Number(r.lon.toFixed(7)));
      }
      $('.c-utm').hidden = m !== 'utm';
      $('.c-ll').hidden = m !== 'll';
      el.querySelectorAll('[data-cmode]').forEach((x) => {
        x.classList.toggle('on', x.dataset.cmode === m);
        x.setAttribute('aria-checked', String(x.dataset.cmode === m));
      });
      preview();
    }
    // listen on the sheet itself: #overlay is shared by every sheet
    const sheet = el.querySelector('.coord-sheet');
    sheet.addEventListener('input', preview);
    sheet.addEventListener('change', preview);
    switchMode(mode);
  });
}

/**
 * A location record for typed coordinates. With no altitude typed, the height is read from the DEM
 * (within a few seconds, from the phone or the internet); when that cannot be had it stays empty.
 */
export async function typedLocation({ lat, lon, alt }) {
  let altRef = alt != null ? 'typed' : null;
  if (alt == null) {
    try {
      const res = await Promise.race([dem.prepare([{ lat, lon }]), new Promise((r) => setTimeout(() => r(null), 8000))]);
      const h = res?.ok ? res.sample(lat, lon) : NaN;
      if (Number.isFinite(h)) { alt = Math.round(h * 10) / 10; altRef = 'dem'; }
    } catch { /* no height */ }
  }
  return store.makeLocation({ lat, lon, acc: null, alt, altRef, method: 'typed', n: 1, time: Date.now() });
}
