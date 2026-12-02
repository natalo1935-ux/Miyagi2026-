export type KmoniLayer = 'jma_s' | 'acmap_s' | 'jma_b';

export interface PrefectureInfo {
  id: string;
  code: number;
  nameJa: string;
  nameEn: string;
  region: string;
  lat: number;
  lon: number;
  arv: number; // Site amplification factor (ARV)
}

export interface KmoniStationPoint {
  x: number;
  y: number;
  lat: number;
  lon: number;
  shindo: number; // -3.0 to 7.0
  pga: number; // gal (cm/s^2)
  r: number;
  g: number;
  b: number;
  prefId: string;
  prefName: string;
}

export interface KmoniFrame {
  timestamp: string;
  jstDisplay: string;
  layer: KmoniLayer;
  lagSec: number;
  stationCount: number;
  stations: KmoniStationPoint[];
  topStations: KmoniStationPoint[];
  prefLiveMax: Record<string, { shindo: number; pga: number }>;
}

export interface EewRevision {
  serial: number;
  reportTime: string;
  originTime: string;
  lat: number;
  lon: number;
  magnitude: number;
  depth: number;
  maxShindo: string;
  maxShindoNum: number;
  isWarning: boolean;
  isFinal: boolean;
  isCancel: boolean;
  hypocenter: string;
}

export interface ActiveEewState {
  eventId: string;
  source: 'NIED' | 'Wolfx/JMA' | 'P2PQuake' | 'Replay' | 'Drill';
  mode: 'live' | 'replay' | 'drill';
  hypocenter: string;
  regionCode: string;
  lat: number;
  lon: number;
  depth: number;
  magnitude: number;
  maxShindo: string;
  maxShindoNum: number;
  originTimeMs: number;
  originTimeStr: string;
  reportTimeStr: string;
  isWarning: boolean;
  isFinal: boolean;
  isCancel: boolean;
  accuracy: {
    hypo: number; // 1-4 dots
    depth: number; // 1-4 dots
    mag: number; // 1-4 dots
  };
  revisions: EewRevision[];
}

export interface JmaQuakePoint {
  pref: string;
  addr: string;
  scale: number;
  isArea: boolean;
}

export interface JmaQuakeHistoryItem {
  id: string;
  time: string;
  issueTime: string;
  hypocenter: string;
  lat: number;
  lon: number;
  depth: number;
  magnitude: number;
  maxScale: number;
  maxShindoLabel: string;
  domesticTsunami: string;
  points: JmaQuakePoint[];
}

export const JAPAN_PREFECTURES: PrefectureInfo[] = [
  { id: 'JP-01', code: 1, nameJa: '北海道', nameEn: 'Hokkaido', region: '北海道', lat: 43.0642, lon: 141.3469, arv: 1.35 },
  { id: 'JP-02', code: 2, nameJa: '青森県', nameEn: 'Aomori', region: '東北', lat: 40.8244, lon: 140.74, arv: 1.38 },
  { id: 'JP-03', code: 3, nameJa: '岩手県', nameEn: 'Iwate', region: '東北', lat: 39.7036, lon: 141.1527, arv: 1.22 },
  { id: 'JP-04', code: 4, nameJa: '宮城県', nameEn: 'Miyagi', region: '東北', lat: 38.2688, lon: 140.8721, arv: 1.48 },
  { id: 'JP-05', code: 5, nameJa: '秋田県', nameEn: 'Akita', region: '東北', lat: 39.7186, lon: 140.1024, arv: 1.45 },
  { id: 'JP-06', code: 6, nameJa: '山形県', nameEn: 'Yamagata', region: '東北', lat: 38.2404, lon: 140.3633, arv: 1.4 },
  { id: 'JP-07', code: 7, nameJa: '福島県', nameEn: 'Fukushima', region: '東北', lat: 37.75, lon: 140.4678, arv: 1.38 },
  { id: 'JP-08', code: 8, nameJa: '茨城県', nameEn: 'Ibaraki', region: '関東', lat: 36.3418, lon: 140.4468, arv: 1.52 },
  { id: 'JP-09', code: 9, nameJa: '栃木県', nameEn: 'Tochigi', region: '関東', lat: 36.5657, lon: 139.8836, arv: 1.36 },
  { id: 'JP-10', code: 10, nameJa: '群馬県', nameEn: 'Gunma', region: '関東', lat: 36.3911, lon: 139.0608, arv: 1.3 },
  { id: 'JP-11', code: 11, nameJa: '埼玉県', nameEn: 'Saitama', region: '関東', lat: 35.8569, lon: 139.6489, arv: 1.65 },
  { id: 'JP-12', code: 12, nameJa: '千葉県', nameEn: 'Chiba', region: '関東', lat: 35.6046, lon: 140.1233, arv: 1.68 },
  { id: 'JP-13', code: 13, nameJa: '東京都', nameEn: 'Tokyo', region: '関東', lat: 35.6895, lon: 139.6917, arv: 1.62 },
  { id: 'JP-14', code: 14, nameJa: '神奈川県', nameEn: 'Kanagawa', region: '関東', lat: 35.4478, lon: 139.6425, arv: 1.58 },
  { id: 'JP-15', code: 15, nameJa: '新潟県', nameEn: 'Niigata', region: '中部', lat: 37.9022, lon: 139.0236, arv: 1.55 },
  { id: 'JP-16', code: 16, nameJa: '富山県', nameEn: 'Toyama', region: '中部', lat: 36.6953, lon: 137.2114, arv: 1.42 },
  { id: 'JP-17', code: 17, nameJa: '石川県', nameEn: 'Ishikawa', region: '中部', lat: 36.5944, lon: 136.6256, arv: 1.44 },
  { id: 'JP-18', code: 18, nameJa: '福井県', nameEn: 'Fukui', region: '中部', lat: 36.0652, lon: 136.2219, arv: 1.42 },
  { id: 'JP-19', code: 19, nameJa: '山梨県', nameEn: 'Yamanashi', region: '中部', lat: 35.6642, lon: 138.5684, arv: 1.32 },
  { id: 'JP-20', code: 20, nameJa: '長野県', nameEn: 'Nagano', region: '中部', lat: 36.6513, lon: 138.181, arv: 1.28 },
  { id: 'JP-21', code: 21, nameJa: '岐阜県', nameEn: 'Gifu', region: '中部', lat: 35.3912, lon: 136.7223, arv: 1.35 },
  { id: 'JP-22', code: 22, nameJa: '静岡県', nameEn: 'Shizuoka', region: '中部', lat: 34.9769, lon: 138.3831, arv: 1.48 },
  { id: 'JP-23', code: 23, nameJa: '愛知県', nameEn: 'Aichi', region: '中部', lat: 35.1802, lon: 136.9066, arv: 1.55 },
  { id: 'JP-24', code: 24, nameJa: '三重県', nameEn: 'Mie', region: '近畿', lat: 34.7303, lon: 136.5086, arv: 1.42 },
  { id: 'JP-25', code: 25, nameJa: '滋賀県', nameEn: 'Shiga', region: '近畿', lat: 35.0045, lon: 135.8686, arv: 1.42 },
  { id: 'JP-26', code: 26, nameJa: '京都府', nameEn: 'Kyoto', region: '近畿', lat: 35.0214, lon: 135.7556, arv: 1.38 },
  { id: 'JP-27', code: 27, nameJa: '大阪府', nameEn: 'Osaka', region: '近畿', lat: 34.6863, lon: 135.52, arv: 1.65 },
  { id: 'JP-28', code: 28, nameJa: '兵庫県', nameEn: 'Hyogo', region: '近畿', lat: 34.6913, lon: 135.183, arv: 1.45 },
  { id: 'JP-29', code: 29, nameJa: '奈良県', nameEn: 'Nara', region: '近畿', lat: 34.6853, lon: 135.8327, arv: 1.34 },
  { id: 'JP-30', code: 30, nameJa: '和歌山県', nameEn: 'Wakayama', region: '近畿', lat: 34.226, lon: 135.1675, arv: 1.35 },
  { id: 'JP-31', code: 31, nameJa: '鳥取県', nameEn: 'Tottori', region: '中国', lat: 35.5036, lon: 134.2383, arv: 1.4 },
  { id: 'JP-32', code: 32, nameJa: '島根県', nameEn: 'Shimane', region: '中国', lat: 35.4723, lon: 133.0505, arv: 1.34 },
  { id: 'JP-33', code: 33, nameJa: '岡山県', nameEn: 'Okayama', region: '中国', lat: 34.6618, lon: 133.935, arv: 1.42 },
  { id: 'JP-34', code: 34, nameJa: '広島県', nameEn: 'Hiroshima', region: '中国', lat: 34.3966, lon: 132.4596, arv: 1.42 },
  { id: 'JP-35', code: 35, nameJa: '山口県', nameEn: 'Yamaguchi', region: '中国', lat: 34.1861, lon: 131.4705, arv: 1.3 },
  { id: 'JP-36', code: 36, nameJa: '徳島県', nameEn: 'Tokushima', region: '四国', lat: 34.0658, lon: 134.5594, arv: 1.5 },
  { id: 'JP-37', code: 37, nameJa: '香川県', nameEn: 'Kagawa', region: '四国', lat: 34.3401, lon: 134.0434, arv: 1.42 },
  { id: 'JP-38', code: 38, nameJa: '愛媛県', nameEn: 'Ehime', region: '四国', lat: 33.8416, lon: 132.7661, arv: 1.38 },
  { id: 'JP-39', code: 39, nameJa: '高知県', nameEn: 'Kochi', region: '四国', lat: 33.5597, lon: 133.5311, arv: 1.45 },
  { id: 'JP-40', code: 40, nameJa: '福岡県', nameEn: 'Fukuoka', region: '九州・沖縄', lat: 33.6064, lon: 130.4181, arv: 1.45 },
  { id: 'JP-41', code: 41, nameJa: '佐賀県', nameEn: 'Saga', region: '九州・沖縄', lat: 33.2494, lon: 130.2988, arv: 1.55 },
  { id: 'JP-42', code: 42, nameJa: '長崎県', nameEn: 'Nagasaki', region: '九州・沖縄', lat: 32.7448, lon: 129.8737, arv: 1.28 },
  { id: 'JP-43', code: 43, nameJa: '熊本県', nameEn: 'Kumamoto', region: '九州・沖縄', lat: 32.7898, lon: 130.7417, arv: 1.46 },
  { id: 'JP-44', code: 44, nameJa: '大分県', nameEn: 'Oita', region: '九州・沖縄', lat: 33.2382, lon: 131.6126, arv: 1.42 },
  { id: 'JP-45', code: 45, nameJa: '宮崎県', nameEn: 'Miyazaki', region: '九州・沖縄', lat: 31.9111, lon: 131.4239, arv: 1.48 },
  { id: 'JP-46', code: 46, nameJa: '鹿児島県', nameEn: 'Kagoshima', region: '九州・沖縄', lat: 31.5602, lon: 130.5581, arv: 1.4 },
  { id: 'JP-47', code: 47, nameJa: '沖縄県', nameEn: 'Okinawa', region: '九州・沖縄', lat: 26.2124, lon: 127.6809, arv: 1.3 },
];

export const KMONI_BOUNDS = {
  lonMin: 128.0,
  lonMax: 146.0,
  latMin: 30.0,
  latMax: 46.0,
  width: 352,
  height: 400,
};

export function kmoniXYToLatLon(x: number, y: number): { lat: number; lon: number } {
  const lon = KMONI_BOUNDS.lonMin + (x / KMONI_BOUNDS.width) * (KMONI_BOUNDS.lonMax - KMONI_BOUNDS.lonMin);
  const lat = KMONI_BOUNDS.latMax - (y / KMONI_BOUNDS.height) * (KMONI_BOUNDS.latMax - KMONI_BOUNDS.latMin);
  return { lat, lon };
}

export function findNearestPrefecture(lat: number, lon: number): PrefectureInfo {
  let best = JAPAN_PREFECTURES[12]; // Tokyo fallback
  let bestD = Infinity;
  for (const pref of JAPAN_PREFECTURES) {
    const dLat = pref.lat - lat;
    const dLon = (pref.lon - lon) * Math.cos((lat * Math.PI) / 180);
    const d = dLat * dLat + dLon * dLon;
    if (d < bestD) {
      bestD = d;
      best = pref;
    }
  }
  return best;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateTravelTimes(surfaceKm: number, depthKm: number) {
  const h = Math.max(0, depthKm);
  const hypocenterDistKm = Math.sqrt(surfaceKm * surfaceKm + h * h);
  const vp = 5.85 + 0.0115 * Math.min(h, 130); // km/s
  const vs = vp / 1.73; // km/s
  return {
    hypocenterDistKm,
    vp,
    vs,
    pSec: hypocenterDistKm / vp,
    sSec: hypocenterDistKm / vs,
  };
}

/**
 * Si & Midorikawa (1999) + JMA EEW attenuation equation for Japan.
 * Returns continuous instrumental seismic intensity (0.0 to 7.0).
 */
export function estimatePredictedShindo(
  magnitude: number,
  depthKm: number,
  surfaceKm: number,
  arv = 1.4
): number {
  if (!Number.isFinite(magnitude) || magnitude <= 0) return 0;
  const h = Math.max(3, depthKm);
  const r = Math.sqrt(surfaceKm * surfaceKm + h * h);
  const logPgv600 =
    0.58 * magnitude +
    0.0038 * h -
    1.29 -
    Math.log10(r + 0.0028 * Math.pow(10, 0.5 * magnitude)) -
    0.002 * r;
  const pgv = Math.pow(10, logPgv600) * arv;
  const shindo = 2.68 + 1.72 * Math.log10(Math.max(pgv, 0.0001));
  return Math.max(0, Math.min(7.0, Math.round(shindo * 10) / 10));
}

export function p2pScaleToShindoNum(scale: number): number {
  switch (scale) {
    case 10: return 1.0;
    case 20: return 2.0;
    case 30: return 3.0;
    case 40: return 4.0;
    case 45: return 4.7;
    case 50: return 5.2;
    case 55: return 5.7;
    case 60: return 6.2;
    case 70: return 6.7;
    default: return 0;
  }
}

export function p2pScaleToLabel(scale: number): string {
  switch (scale) {
    case 10: return '1';
    case 20: return '2';
    case 30: return '3';
    case 40: return '4';
    case 45: return '5弱';
    case 50: return '5強';
    case 55: return '6弱';
    case 60: return '6強';
    case 70: return '7';
    default: return '-';
  }
}

export function shindoNumToJmaLabel(val: number): string {
  if (val < 0.5) return '0';
  if (val < 1.5) return '1';
  if (val < 2.5) return '2';
  if (val < 3.5) return '3';
  if (val < 4.5) return '4';
  if (val < 5.0) return '5弱';
  if (val < 5.5) return '5強';
  if (val < 6.0) return '6弱';
  if (val < 6.5) return '6強';
  return '7';
}

export function parseShindoString(s: string): number {
  if (!s) return 0;
  const clean = s.replace('震度', '').trim();
  if (clean === '5弱' || clean === '5-') return 4.8;
  if (clean === '5強' || clean === '5+') return 5.3;
  if (clean === '6弱' || clean === '6-') return 5.8;
  if (clean === '6強' || clean === '6+') return 6.3;
  const n = parseFloat(clean);
  return Number.isFinite(n) ? n : 0;
}

export function getShindoBadgeStyle(shindo: number): {
  bg: string;
  text: string;
  border: string;
} {
  if (shindo >= 6.0) return { bg: 'bg-purple-700', text: 'text-white', border: 'border-purple-800' };
  if (shindo >= 5.5) return { bg: 'bg-rose-700', text: 'text-white', border: 'border-rose-800' };
  if (shindo >= 4.5) return { bg: 'bg-red-600', text: 'text-white', border: 'border-red-700' };
  if (shindo >= 3.5) return { bg: 'bg-amber-400', text: 'text-slate-950', border: 'border-amber-500' };
  if (shindo >= 2.5) return { bg: 'bg-sky-500', text: 'text-white', border: 'border-sky-600' };
  if (shindo >= 1.5) return { bg: 'bg-emerald-500', text: 'text-white', border: 'border-emerald-600' };
  if (shindo >= 0.5) return { bg: 'bg-slate-200 dark:bg-slate-700', text: 'text-slate-900 dark:text-slate-100', border: 'border-slate-300 dark:border-slate-600' };
  return { bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-500 dark:text-slate-400', border: 'border-slate-200 dark:border-slate-700' };
}

/**
 * Convert NIED Kyoshin Monitor pixel RGB into normalized position p in [0, 1],
 * instrumental Shindo (-3.0 to 7.0), and PGA (0.01 to 1000 gal).
 */
export function rgbToKmoniMetrics(r: number, g: number, b: number): {
  ratio: number;
  shindo: number;
  pga: number;
} {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d > 0) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }

  let ratio = 0;
  if (h >= 225 && h <= 260 && max < 0.92) {
    // Bottom blue ramp: V goes from ~0.4 to ~0.95
    ratio = Math.max(0, Math.min(0.12, ((max - 0.35) / 0.6) * 0.12));
  } else if (h >= 180 && h <= 245) {
    // Blue (240) -> Cyan (180)
    ratio = 0.12 + ((240 - Math.min(240, h)) / 60) * 0.22;
  } else if (h >= 120 && h < 180) {
    // Cyan (180) -> Green (120)
    ratio = 0.34 + ((180 - h) / 60) * 0.18;
  } else if (h >= 60 && h < 120) {
    // Green (120) -> Yellow (60)
    ratio = 0.52 + ((120 - h) / 60) * 0.18;
  } else if (h >= 20 && h < 60) {
    // Yellow (60) -> Orange (20)
    ratio = 0.70 + ((60 - h) / 40) * 0.12;
  } else if (h >= 0 && h < 20) {
    // Orange (20) -> Red (0)
    ratio = 0.82 + ((20 - h) / 20) * 0.10;
  } else if (h > 290) {
    // Red (360) -> Deep Magenta (300)
    ratio = 0.92 + ((360 - h) / 60) * 0.08;
  }

  ratio = Math.max(0, Math.min(1, ratio));
  const shindo = Math.round((ratio * 10.0 - 3.0) * 10) / 10;
  const pga = Math.round(Math.pow(10, ratio * 5.0 - 2.0) * 1000) / 1000;
  return { ratio, shindo, pga };
}

export function formatJstDateTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--/--/-- --:--:--';
  const d = new Date(ms + 9 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function formatJstTimeOnly(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '--:--:--';
  const d = new Date(ms + 9 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

export function parseJstStringToMs(jstStr: string): number {
  if (!jstStr) return 0;
  // Accepts "2026/12/02 10:34:50" or "20261202103450"
  const digits = jstStr.replace(/\D/g, '');
  if (digits.length === 14) {
    const iso = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}T${digits.slice(8, 10)}:${digits.slice(10, 12)}:${digits.slice(12, 14)}+09:00`;
    const ms = Date.parse(iso);
    return Number.isFinite(ms) ? ms : 0;
  }
  const normalized = jstStr.replace(/\//g, '-').trim();
  const ms = Date.parse(normalized.includes('+') ? normalized : `${normalized}+09:00`);
  return Number.isFinite(ms) ? ms : 0;
}

export function translateTsunami(val: string): string {
  switch (val) {
    case 'None': return '津波の心配なし';
    case 'Checking': return '津波有無を調査中';
    case 'NonEffective': return '若干の海面変動の可能性';
    case 'Watch': return '津波注意報発表中';
    case 'Warning': return '津波警報発表中';
    default: return '津波情報確認中';
  }
}
