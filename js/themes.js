import { t } from './i18n.js';
// Colour themes. The colours themselves live in css/app.css ([data-theme='…']); this list gives
// the names shown in Settings (English only, from v1.7), a short description, light or dark, and
// the status-bar colour. The cards in Settings draw a small preview of the app in each theme.
//
// v1.7: nine themes in Settings, each with its own background (GeoNote, Field book, Topo map,
// Leather journal, Survey, Mist, Rose granite, Northstar, Amethyst). Sunlight and Night are kept
// simple and easy to read, and are reached with the header button, which goes round three ways:
// your theme → Sunlight → Night → your theme (QUICK below). Removed themes are listed in
// THEME_ALIAS, which moves anyone who had one to the nearest theme that is left (also in
// index.html, before the app starts).

export const THEMES = [
  { id: 'geonote', name: 'GeoNote', nameEn: 'GeoNote', desc: 'เรียบ สีตามไอคอนแอป ครีม เทาน้ำเงิน ทราย ฟ้าแม่น้ำ', descEn: 'Plain, in the app icon\'s colours: cream, slate, sand, river blue', mode: 'light', bar: '#eef0ef' },
  { id: 'fieldbook', name: 'Field book', nameEn: 'Field book', desc: 'ปกเหลืองสมุดกันน้ำ กระดาษตาราง ปากกาแดงสำหรับสัญลักษณ์', descEn: 'Yellow all-weather cover, grid paper, red pen for symbols', mode: 'light', bar: '#f6d33c' },
  { id: 'contour', name: 'Topo map', nameEn: 'Topo map', desc: 'เส้นชั้นความสูงสีน้ำตาล ขอบระวางขาว-ดำ', descEn: 'Brown contour lines and a map-frame border', mode: 'light', bar: '#f7f5ee' },
  { id: 'leather', name: 'Leather journal', nameEn: 'Leather journal', desc: 'ปกหนังเย็บด้าย กระดาษมีเส้นบรรทัด หมึกน้ำเงิน ที่คั่นริบบิ้น', descEn: 'Stitched leather cover, ruled pages, blue ink, a ribbon bookmark', mode: 'light', bar: '#5d3c25' },
  { id: 'survey', name: 'Survey', nameEn: 'Survey', desc: 'แดง-ขาวแบบหลักเล็งงานสำรวจ พื้นมีกากบาทกริด', descEn: 'Red and white like a ranging pole, survey grid crosses', mode: 'light', bar: '#c8102e' },
  { id: 'mist', name: 'Mist', nameEn: 'Mist', desc: 'ฟ้าพาสเทล ทะเลหมอกรอบภูหินทรายแบบอีสาน', descEn: 'Pastel blue, a sea of mist around Isan sandstone hills', mode: 'light', bar: '#eef5fc' },
  { id: 'rose', name: 'Rose granite', nameEn: 'Rose granite', desc: 'ชมพูพาสเทล เม็ดแร่หินแกรนิตสีชมพู มีประกายไมกา', descEn: 'Pastel pink, pink granite grains with mica glints', mode: 'light', bar: '#f9e2ea' },
  { id: 'northstar', name: 'Northstar', nameEn: 'Northstar', desc: 'ท้องฟ้ากลางคืน เส้นแสงดาวหมุนรอบดาวเหนือ', descEn: 'Night sky, star trails circling the North Star', mode: 'dark', bar: '#060b1f' },
  { id: 'amethyst', name: 'Amethyst', nameEn: 'Amethyst', desc: 'มองเข้าไปในโพรงจีโอดอะเมทิสต์ ผลึกสีม่วงเป็นประกาย', descEn: 'Looking into an amethyst geode, glittering violet crystals', mode: 'dark', bar: '#13091f' },
  // in the header button only
  { id: 'sun', name: 'Sunlight', nameEn: 'Sunlight', desc: 'ขาว-ดำ ตัดกันชัด อ่านง่ายกลางแดด', descEn: 'High-contrast black on white for glare', mode: 'light', bar: '#ffffff', quick: true },
  { id: 'dark', name: 'Night', nameEn: 'Night', desc: 'ดำสนิท อ่านง่าย ประหยัดแบตจอ OLED', descEn: 'True black, easy to read, saves battery on OLED screens', mode: 'dark', bar: '#000000', quick: true },
];
// the themes in Settings, and the one a person picked there (Sunlight and Night are only visits)
export const PICKABLE = THEMES.filter((x) => !x.quick);
export const isQuick = (id) => !!THEMES.find((x) => x.id === id)?.quick;
export const THEME_ALIAS = {
  sandstone: 'geonote', moss: 'geonote', topo: 'contour', dawn: 'geonote', basalt: 'dark', aurora: 'northstar', mocha: 'dark',
  blueprint: 'northstar', redlight: 'dark',
};
export const themeId = (id) => THEME_ALIAS[id] || id;
export const DEFAULT_THEME = 'geonote';
export const themeById = (id) => THEMES.find((x) => x.id === themeId(id)) || THEMES[0];
export const themeName = (x) => t(x.name, x.nameEn);
export const themeDesc = (x) => t(x.desc, x.descEn);

// mirrored in localStorage so index.html can colour the loading screen before the app starts
export const THEME_KEY = 'geonote.theme';
