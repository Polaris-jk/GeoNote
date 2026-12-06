// Stations — the notebook index for the current project.
// Tap a row to read it; swipe a row left for Edit / Delete; Export, the summary map and the
// cross section live here.

import * as store from '../store.js';
import { icon, strikeDipSymbol } from '../icons.js';
import { mainHeader, toast, confirmSheet } from '../ui.js';
import { enableSwipe } from '../swipe.js';
import { openExportSheet } from './export-sheet.js';
import { esc, fmtClock, fmtDay, isoDate } from '../util.js';
import { fmtPlane, hasMeasurement } from '../geomath.js';
import { lithInfo, lithName } from '../vocab.js';
import { t, isEn } from '../i18n.js';
import { walkEnds, shapeOf, shapeName, shapeSVG } from '../pointtype.js';
import { colorFor } from '../rockcolors.js';
import { openCoordSheet, typedLocation } from './coord-sheet.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function row(st, ends) {
  const m = (st.measurements || []).find((x) => hasMeasurement(x) && x.strike != null);
  const lith = lithName(st);
  const th = lithInfo(st.lithology)?.th;
  const when = st.createdAt;
  const nS = (st.samples || []).length;
  const nP = (st.photoIds || []).length;
  return `<li class="sw-item" data-id="${st.id}" data-rock="${esc(lith || '')}">
    <div class="sw-actions">
      <button type="button" class="sw-edit" data-swipe-act="edit">${icon('edit')}${t('แก้ไข', 'Edit')}</button>
      <button type="button" class="sw-del" data-swipe-act="delete">${icon('trash')}${t('ลบ', 'Delete')}</button>
    </div>
    <a class="st-row sw-front" href="#/station/${st.id}" draggable="false">
      <span class="st-thumb${nP ? '' : ' none'}" aria-hidden="true"${nP ? '' : ` style="--rk:${colorFor(st)}"`}>${nP ? '' : shapeSVG(shapeOf(st, ends), colorFor(st), 'pt-shape tile')}</span>
      <span class="st-num">${String(st.number).padStart(3, '0')}</span>
      <span class="st-body">
        <span class="st-lith">${st.location && nP ? `<span class="st-shape" title="${esc(shapeName(shapeOf(st, ends)))}">${shapeSVG(shapeOf(st, ends), colorFor(st), 'pt-shape sm')}</span>` : ''}${lith ? esc(lith) : `<span class="muted">${t('ยังไม่ระบุชนิดหิน', 'No rock type yet')}</span>`}${th && th !== lith && !isEn() ? `<i>${esc(th)}</i>` : ''}</span>
        <span class="st-meta">
          ${m ? `<span class="st-plane">${strikeDipSymbol(m.strike)}${fmtPlane(m) || ''}</span>` : ''}
          ${nS ? `<span title="${plural(nS, 'sample')}">${icon('sample')}${nS}</span>` : ''}
          ${nP ? `<span title="${plural(nP, 'photo')}">${icon('photo')}${nP}</span>` : ''}
          ${!st.location ? `<span class="warn">${t('ไม่มีพิกัด', 'No coordinates')}</span>` : ''}
        </span>
      </span>
      <span class="st-side">
        <span>${fmtClock(when)}</span>
        ${st.status === 'draft' ? '<em class="draft">Draft</em>' : ''}
      </span>
    </a>
  </li>`;
}

/** Rows under a header for each field day (newest first, as listed). */
function grouped(list, ends) {
  let out = '', day = null;
  for (const st of list) {
    const d = isoDate(st.createdAt);
    if (d !== day) {
      day = d;
      const n = list.filter((x) => isoDate(x.createdAt) === d).length;
      out += `<li class="st-day"><span>${fmtDay(st.createdAt)}</span><small>${n} Station${n > 1 ? 's' : ''}</small></li>`;
    }
    out += row(st, ends);
  }
  return out;
}

const CHIPS_FROM = 15;
/** Chips to show one rock at a time, for projects with many stations. */
function chips(list) {
  if (list.length <= CHIPS_FROM) return '';
  const count = new Map();
  for (const st of list) {
    const k = lithName(st) || '';
    if (!count.has(k)) count.set(k, { n: 0, color: colorFor(st) });
    count.get(k).n++;
  }
  const items = [...count.entries()].sort((a, b) => b[1].n - a[1].n);
  return `<div class="st-chips" role="toolbar" aria-label="${t('แสดงเฉพาะหิน', 'Show one rock')}">
    <button type="button" class="st-chip" data-rock="" aria-pressed="true">${t('ทั้งหมด', 'All')} <small>${list.length}</small></button>
    ${items.map(([k, v]) => `<button type="button" class="st-chip" data-rock="${esc(k)}" aria-pressed="false"><i style="background:${v.color}"></i>${k ? esc(k) : t('ยังไม่ระบุ', 'Not set')} <small>${v.n}</small></button>`).join('')}
  </div>`;
}

export async function render(root, ctx) {
  mainHeader();
  root.innerHTML = '<div class="screen"><p class="loading"><i class="spinner"></i></p></div>';
  let detachSwipe = null;
  let thumbUrls = [];
  const dropThumbs = () => { thumbUrls.forEach((u) => URL.revokeObjectURL(u)); thumbUrls = []; };

  /** First photo of each station as a small square in front of its number, once the row is near the screen. */
  let watcher = null;
  async function loadThumb(slot) {
    const st = byId.get(slot.closest('.sw-item')?.dataset.id);
    if (!st || slot.dataset.loaded) return;
    slot.dataset.loaded = '1';
    const t = await store.firstThumb(st).catch(() => null);
    if (!t || !ctx.alive() || !slot.isConnected) return;
    const url = URL.createObjectURL(new Blob([t.buf], { type: t.type }));
    thumbUrls.push(url);
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.onload = () => slot.classList.add('ready');
    img.src = url;
    slot.appendChild(img);
  }
  function loadThumbs() {
    watcher?.disconnect();
    const slots = root.querySelectorAll('.st-thumb:not(.none)');
    if (!('IntersectionObserver' in window)) { slots.forEach(loadThumb); return; }
    watcher = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { watcher.unobserve(e.target); loadThumb(e.target); }
    }, { root: document.getElementById('view'), rootMargin: '400px 0px' });
    slots.forEach((el) => watcher.observe(el));
  }
  let byId = new Map();
  let filter = null; // rock name shown, or null for all

  async function paint() {
    const list = await store.listStations();
    if (!ctx.alive()) return;
    const project = store.getProject();
    const ends = walkEnds(list); // first and last point of the walk: triangles
    const samples = list.reduce((n, s) => n + (s.samples || []).length, 0);
    const photos = list.reduce((n, s) => n + (s.photoIds || []).length, 0);

    root.innerHTML = `<div class="screen list-screen">
      <header class="proj">
        <div class="proj-top">
          <h1>${esc(project.name)}</h1>
          <a class="btn sm" href="#/projects">${icon('folder')}${t('เปลี่ยนโปรเจกต์', 'Change project')}</a>
        </div>
        <p class="proj-stats">
          <span><b>${list.length}</b> Stations</span>
          <span><b>${samples}</b> Samples</span>
          <span><b>${photos}</b> Photos</span>
        </p>
        ${list.length ? `<div class="proj-btns">
          <a class="btn" href="#/summary">${icon('map')}${t('แผนที่สรุป', 'Summary map')}</a>
          <a class="btn" href="#/section">${icon('section')}${t('ภาพตัดขวาง', 'Cross section')}</a>
        </div>` : ''}
        <button type="button" class="btn block st-add" id="btnAddLoc">${icon('plus')}${t('เพิ่ม Station จากพิกัด', 'Add a station by coordinates')}</button>
      </header>
      ${list.length
        ? `${chips(list)}<ul class="st-list" id="stList">${grouped(list, ends)}</ul>
           <p class="hint swipe-hint">${t('ปัดรายการไปทางซ้ายเพื่อแก้ไขหรือลบ', 'Swipe a station left to edit or delete it')}</p>`
        : `<div class="empty">
            <p>${t('ยังไม่มี Station ในโปรเจกต์นี้', 'No stations in this project yet')}<br>${t('ไปที่หน้า GPS แล้วกด Station ใหม่ เมื่อเจอ outcrop แรก', 'Go to GPS and tap NEW STATION at your first outcrop')}</p>
            <a class="btn" href="#/gps">${icon('gps')}${t('ไปหน้า GPS', 'Go to GPS')}</a>
          </div>`}
    </div>
    ${list.length ? `<div class="cta"><button type="button" class="btn-primary xl" id="btnExport">${icon('share')}<span>${t('ส่งออก', 'EXPORT')}</span></button></div>` : ''}`;

    dropThumbs();
    byId = new Map(list.map((st) => [st.id, st]));
    loadThumbs();
    applyFilter();
    root.querySelector('#btnExport')?.addEventListener('click', () => openExportSheet());
    root.querySelector('#btnAddLoc').addEventListener('click', async () => {
      const r = await openCoordSheet({ title: t('เพิ่ม Station จากพิกัด', 'Add a station by coordinates'), near: list.find((x) => x.location)?.location, okLabel: t('สร้าง Station', 'Create station') });
      if (!r || !ctx.alive()) return;
      const st = await store.createStation(await typedLocation(r));
      toast(t(`สร้าง ${st.code} แล้ว`, `${st.code} created`));
      location.hash = `#/station/${st.id}/edit`;
    });
    detachSwipe?.();
    const ul = root.querySelector('#stList');
    detachSwipe = ul ? enableSwipe(ul, {
      onAction: async (act, li) => {
        const id = li.dataset.id;
        if (act === 'edit') { location.hash = `#/station/${id}/edit`; return; }
        const st = await store.getStation(id);
        if (!st) return paint();
        const n = (st.photoIds || []).length;
        if (!(await confirmSheet(t(`ลบ ${st.code}${n ? ` และรูป ${n} รูป` : ''}? ย้อนกลับไม่ได้`, `Delete ${st.code}${n ? ` and its ${n} photo${n > 1 ? 's' : ''}` : ''}? This cannot be undone.`), { ok: t('ลบ', 'Delete') }))) return;
        await store.deleteStation(st);
        toast(t(`ลบ ${st.code} แล้ว`, `${st.code} deleted`));
        paint();
      },
    }) : null;
  }
  // filter by rock (shown when a project has many stations)
  function applyFilter() {
    const ul = root.querySelector('#stList');
    if (!ul) return;
    for (const c of root.querySelectorAll('.st-chip')) c.setAttribute('aria-pressed', String((c.dataset.rock || null) === filter));
    let day = null, shown = 0;
    for (const li of ul.children) {
      if (li.classList.contains('st-day')) {
        if (day) day.hidden = shown === 0;
        day = li; shown = 0;
        continue;
      }
      const on = !filter || li.dataset.rock === filter;
      li.hidden = !on;
      if (on) shown++;
    }
    if (day) day.hidden = shown === 0;
  }
  root.addEventListener('click', (e) => {
    const c = e.target.closest('.st-chip');
    if (!c) return;
    filter = c.dataset.rock && filter !== c.dataset.rock ? c.dataset.rock : null;
    applyFilter();
  });

  await paint();
  return () => { detachSwipe?.(); watcher?.disconnect(); dropThumbs(); };
}
