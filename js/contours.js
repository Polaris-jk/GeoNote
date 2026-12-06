// Contour lines drawn from the DEM (js/dem.js), tile by tile, for the Map screen.
//
// Every 20 m, with the lines on whole hundreds (index contours) thicker, darker and labelled.
// Each map tile reads the heights it covers, smooths them a little (3 × 3 over one DEM pixel, so
// trees and roofs in the surface model do not make rings in flat paddy country), traces the lines
// with marching squares and joins the pieces into lines before drawing them. Samples sit on the
// tile edges, so lines meet the next tile exactly.
// The heights come from the same tiles as the cross section and are kept on the phone the same way,
// so contours of an area seen once (or downloaded with the map button) work with no internet.

/* global L */
import * as dem from './dem.js';

export const INTERVAL = 20;
export const INDEX = 100;
export const MIN_ZOOM = 12;

/** Line colours for the map underneath: brown on paper maps, pale gold on satellite imagery. */
export function contourStyle(onSat) {
  return onSat
    ? { minor: 'rgba(255, 228, 176, 0.72)', index: 'rgba(255, 206, 120, 0.98)', text: '#ffe2a8', halo: 'rgba(20, 14, 6, 0.78)' }
    : { minor: 'rgba(160, 92, 34, 0.62)', index: 'rgba(122, 58, 14, 0.95)', text: '#6e3410', halo: 'rgba(255, 255, 255, 0.9)' };
}

// ---------- tracing ----------

/**
 * Lines of equal height through a grid of (n + 1) × (n + 1) heights (row by row, NaN = no data),
 * spaced `step` pixels apart. Returns [{ level, pts: [x, y, x, y, …], closed }].
 */
export function trace(H, n, step, interval = INTERVAL) {
  const W = n + 1;
  const byLevel = new Map(); // level → [edgeA, edgeB, …] (pairs)
  const hKey = (i, j) => (j * W + i) * 2;
  const vKey = (i, j) => (j * W + i) * 2 + 1;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = H[j * W + i], b = H[j * W + i + 1], c = H[(j + 1) * W + i + 1], d = H[(j + 1) * W + i];
      if (!(a === a && b === b && c === c && d === d)) continue; // a NaN corner: no data here
      const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
      for (let L = Math.ceil(lo / interval) * interval; L <= hi; L += interval) {
        const k = (a >= L ? 1 : 0) | (b >= L ? 2 : 0) | (c >= L ? 4 : 0) | (d >= L ? 8 : 0);
        if (k === 0 || k === 15) continue;
        const top = hKey(i, j), right = vKey(i + 1, j), bottom = hKey(i, j + 1), left = vKey(i, j);
        let segs;
        switch (k) {
          case 1: case 14: segs = [left, top]; break;
          case 2: case 13: segs = [top, right]; break;
          case 3: case 12: segs = [left, right]; break;
          case 4: case 11: segs = [right, bottom]; break;
          case 6: case 9: segs = [top, bottom]; break;
          case 7: case 8: segs = [left, bottom]; break;
          case 5: case 10: { // saddle: decide by the middle of the cell
            const mid = (a + b + c + d) / 4 >= L;
            segs = (k === 5) === mid ? [top, right, bottom, left] : [left, top, right, bottom];
            break;
          }
          default: continue;
        }
        let arr = byLevel.get(L);
        if (!arr) byLevel.set(L, (arr = []));
        for (const e of segs) arr.push(e);
      }
    }
  }
  const out = [];
  const pointOf = (e, L) => {
    const v = e & 1, cell = e >> 1, i = cell % W, j = (cell - i) / W;
    const h0 = H[j * W + i], h1 = v ? H[(j + 1) * W + i] : H[j * W + i + 1];
    const f = h1 === h0 ? 0.5 : Math.min(1, Math.max(0, (L - h0) / (h1 - h0)));
    return v ? [i * step, (j + f) * step] : [(i + f) * step, j * step];
  };
  for (const [L, segs] of byLevel) {
    const m = segs.length / 2;
    const at = new Map(); // edge → segment indexes (one or two)
    for (let s = 0; s < m; s++) {
      for (const e of [segs[2 * s], segs[2 * s + 1]]) {
        const l = at.get(e);
        if (l) l.push(s); else at.set(e, [s]);
      }
    }
    const used = new Uint8Array(m);
    const walk = (s0, from) => {
      // from: the edge we enter segment s0 by
      const edges = [from];
      let s = s0, e = from;
      for (;;) {
        used[s] = 1;
        const other = segs[2 * s] === e ? segs[2 * s + 1] : segs[2 * s];
        edges.push(other);
        const next = (at.get(other) || []).find((x) => !used[x]);
        if (next == null) break;
        s = next; e = other;
      }
      return edges;
    };
    const emit = (edges) => {
      const closed = edges.length > 2 && edges[0] === edges[edges.length - 1];
      const pts = [];
      for (const e of edges) { const [x, y] = pointOf(e, L); pts.push(x, y); }
      out.push({ level: L, pts, closed });
    };
    // open lines first (they start at the tile edge or at missing data), then the rings
    for (const [e, l] of at) if (l.length === 1 && !used[l[0]]) emit(walk(l[0], e));
    for (let s = 0; s < m; s++) if (!used[s]) emit(walk(s, segs[2 * s]));
  }
  return out;
}

const lengthOf = (p) => { let s = 0; for (let k = 2; k < p.length; k += 2) s += Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]); return s; };

/** Point and direction at distance `d` along a line. */
function along(p, d) {
  let s = 0;
  for (let k = 2; k < p.length; k += 2) {
    const l = Math.hypot(p[k] - p[k - 2], p[k + 1] - p[k - 1]);
    if (s + l >= d && l > 0) {
      const f = (d - s) / l;
      return { x: p[k - 2] + (p[k] - p[k - 2]) * f, y: p[k - 1] + (p[k + 1] - p[k - 1]) * f, k };
    }
    s += l;
  }
  return null;
}

// ---------- drawing one tile ----------

/** Heights of map tile (x, y, z) on a grid, smoothed over one DEM pixel. */
async function tileHeights(coords) {
  const x0 = coords.x * 256, y0 = coords.y * 256;
  const g = await dem.gridFor(coords.z, { x0, y0, x1: x0 + 256, y1: y0 + 256 });
  if (!g.ok) return g;
  // about 1.5 DEM pixels between samples, at least one map pixel, at most eight
  const want = Math.min(8, Math.max(1, 1.5 / g.scale));
  const n = Math.max(32, Math.round(256 / want));
  const step = 256 / n;
  const o = 1 / g.scale; // one DEM pixel, in map pixels
  const H = new Float32Array((n + 1) * (n + 1));
  for (let j = 0; j <= n; j++) {
    const Y = y0 + j * step;
    for (let i = 0; i <= n; i++) {
      const X = x0 + i * step;
      H[j * (n + 1) + i] = (4 * g.at(X, Y)
        + 2 * (g.at(X - o, Y) + g.at(X + o, Y) + g.at(X, Y - o) + g.at(X, Y + o))
        + g.at(X - o, Y - o) + g.at(X + o, Y - o) + g.at(X - o, Y + o) + g.at(X + o, Y + o)) / 16;
    }
  }
  return { ok: true, H, n, step };
}

function drawTile(canvas, lines, dpr, style) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const path = (p) => { ctx.moveTo(p[0], p[1]); for (let k = 2; k < p.length; k += 2) ctx.lineTo(p[k], p[k + 1]); };
  const keep = lines.filter((l) => !(l.closed && lengthOf(l.pts) < 14)); // specks from noise
  ctx.beginPath();
  for (const l of keep) if (l.level % INDEX) path(l.pts);
  ctx.strokeStyle = style.minor; ctx.lineWidth = 0.9; ctx.stroke();
  ctx.beginPath();
  for (const l of keep) if (!(l.level % INDEX)) path(l.pts);
  ctx.strokeStyle = style.index; ctx.lineWidth = 1.7; ctx.stroke();
  // labels on index lines long enough to carry one, clear of the tile edge
  ctx.font = '600 10.5px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const M = 20;
  for (const l of keep) {
    if (l.level % INDEX) continue;
    const len = lengthOf(l.pts);
    if (len < 110) continue;
    for (const f of [0.5, 0.3, 0.7]) {
      const p = along(l.pts, len * f);
      if (!p || p.x < M || p.x > 256 - M || p.y < M || p.y > 256 - M) continue;
      const q0 = along(l.pts, Math.max(0, len * f - 8)), q1 = along(l.pts, Math.min(len, len * f + 8));
      let ang = Math.atan2(q1.y - q0.y, q1.x - q0.x);
      if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      const s = String(l.level);
      ctx.lineWidth = 3; ctx.strokeStyle = style.halo; ctx.strokeText(s, 0, 0.5);
      ctx.fillStyle = style.text; ctx.fillText(s, 0, 0.5);
      ctx.restore();
      break;
    }
  }
}

/**
 * The contour layer. `isSat()` says whether satellite imagery is underneath (for the colours);
 * `onMissing(reason, coords)` is told when a tile could not get its heights ('offline' or 'error').
 */
export function contourLayer({ isSat = () => false, onMissing } = {}) {
  const Layer = L.GridLayer.extend({
    createTile(coords, done) {
      const c = document.createElement('canvas');
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = 256 * dpr; c.height = 256 * dpr;
      tileHeights(coords).then((r) => {
        if (r.ok) drawTile(c, trace(r.H, r.n, r.step), dpr, contourStyle(isSat()));
        else onMissing?.(r.reason, coords);
        done(null, c);
      }, () => { onMissing?.('error', coords); done(null, c); });
      return c;
    },
  });
  return new Layer({ pane: 'contours', minZoom: MIN_ZOOM, maxZoom: 22, updateWhenZooming: false, keepBuffer: 1, className: 'contour-tiles' });
}
