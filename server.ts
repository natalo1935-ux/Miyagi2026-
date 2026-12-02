import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GifReader } from 'omggif';
import WebSocket from 'ws';
import {
  ActiveEewState,
  EewRevision,
  JmaQuakeHistoryItem,
  KmoniFrame,
  KmoniLayer,
  KmoniStationPoint,
  findNearestPrefecture,
  formatJstDateTime,
  kmoniXYToLatLon,
  p2pScaleToLabel,
  p2pScaleToShindoNum,
  parseJstStringToMs,
  parseShindoString,
  rgbToKmoniMetrics,
  shindoNumToJmaLabel,
} from './src/lib/japanSeismic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface SseClient {
  id: number;
  res: express.Response;
  layer: KmoniLayer;
}

const clients = new Set<SseClient>();
let nextClientId = 1;

// Live state cache
let latestNiedTimeMs = Date.now();
let lastNiedTimeSyncMs = 0;
const latestFrames: Partial<Record<KmoniLayer, KmoniFrame>> = {};
let latestHistory: JmaQuakeHistoryItem[] = [];
let liveEew: ActiveEewState | null = null;
const eewRevisionsMap = new Map<string, EewRevision[]>();
let feedStatus = {
  niedKmoni: false,
  p2pWs: false,
  wolfxWs: false,
};

function getNiedTimestampStr(ms: number): { dateDir: string; full: string } {
  const d = new Date(ms + 9 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = d.getUTCFullYear();
  const mm = pad(d.getUTCMonth() + 1);
  const dd = pad(d.getUTCDate());
  const hh = pad(d.getUTCHours());
  const mi = pad(d.getUTCMinutes());
  const ss = pad(d.getUTCSeconds());
  return {
    dateDir: `${yyyy}${mm}${dd}`,
    full: `${yyyy}${mm}${dd}${hh}${mi}${ss}`,
  };
}

async function syncNiedServerTime(): Promise<number> {
  const now = Date.now();
  if (now - lastNiedTimeSyncMs < 15000 && lastNiedTimeSyncMs > 0) {
    return latestNiedTimeMs + (now - lastNiedTimeSyncMs);
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch('http://www.kmoni.bosai.go.jp/webservice/server/pros/latest.json', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const json = (await res.json()) as { latest_time?: string };
      if (json.latest_time) {
        const parsed = parseJstStringToMs(json.latest_time);
        if (parsed > 0) {
          latestNiedTimeMs = parsed;
          lastNiedTimeSyncMs = Date.now();
          feedStatus.niedKmoni = true;
          return latestNiedTimeMs;
        }
      }
    }
  } catch {
    // Fallback to previous offset or local system clock
  }
  return lastNiedTimeSyncMs > 0 ? latestNiedTimeMs + (now - lastNiedTimeSyncMs) : now;
}

/**
 * Decode a 352x400 NIED Kyoshin Monitor GIF into distinct station clusters.
 */
function decodeKmoniGif(
  buffer: Uint8Array,
  layer: KmoniLayer,
  frameTimeMs: number,
  currentNiedMs: number
): KmoniFrame | null {
  try {
    const reader = new GifReader(buffer);
    const w = reader.width;
    const h = reader.height;
    const rgba = new Uint8Array(w * h * 4);
    reader.decodeAndBlitFrameRGBA(0, rgba);

    const visited = new Uint8Array(w * h);
    const stations: KmoniStationPoint[] = [];
    const prefLiveMax: Record<string, { shindo: number; pga: number }> = {};

    const isStationPixel = (idx: number) => {
      const p = idx * 4;
      const a = rgba[p + 3];
      if (a === 0) return false;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      // Ignore pure black border / grid pixels
      if (r < 8 && g < 8 && b < 8) return false;
      return true;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (visited[idx] || !isStationPixel(idx)) continue;

        // Connected component BFS (3x3 station dots)
        const queue: number[] = [idx];
        visited[idx] = 1;
        let sumX = 0;
        let sumY = 0;
        let count = 0;
        let bestRatio = -1;
        let bestR = 0;
        let bestG = 0;
        let bestB = 0;
        let bestShindo = -3;
        let bestPga = 0.01;

        while (queue.length > 0) {
          const curr = queue.pop()!;
          const cx = curr % w;
          const cy = Math.floor(curr / w);
          sumX += cx;
          sumY += cy;
          count++;

          const p = curr * 4;
          const r = rgba[p];
          const g = rgba[p + 1];
          const b = rgba[p + 2];
          const metrics = rgbToKmoniMetrics(r, g, b);
          if (metrics.ratio > bestRatio) {
            bestRatio = metrics.ratio;
            bestR = r;
            bestG = g;
            bestB = b;
            bestShindo = metrics.shindo;
            bestPga = metrics.pga;
          }

          // 4-connected neighbors; split large overlapping clusters gently at step 3
          if (count < 16) {
            const neighbors = [
              cx > 0 ? curr - 1 : -1,
              cx < w - 1 ? curr + 1 : -1,
              cy > 0 ? curr - w : -1,
              cy < h - 1 ? curr + w : -1,
            ];
            for (const n of neighbors) {
              if (n >= 0 && !visited[n] && isStationPixel(n)) {
                visited[n] = 1;
                queue.push(n);
              }
            }
          }
        }

        // Filter noise or massive colorbar strips
        if (count >= 1 && count <= 30) {
          const avgX = sumX / count;
          const avgY = sumY / count;
          const { lat, lon } = kmoniXYToLatLon(avgX, avgY);
          const pref = findNearestPrefecture(lat, lon);

          stations.push({
            x: Math.round(avgX * 10) / 10,
            y: Math.round(avgY * 10) / 10,
            lat: Math.round(lat * 1000) / 1000,
            lon: Math.round(lon * 1000) / 1000,
            shindo: bestShindo,
            pga: bestPga,
            r: bestR,
            g: bestG,
            b: bestB,
            prefId: pref.id,
            prefName: pref.nameJa,
          });

          const prev = prefLiveMax[pref.id];
          if (!prev || bestShindo > prev.shindo) {
            prefLiveMax[pref.id] = { shindo: bestShindo, pga: bestPga };
          }
        }
      }
    }

    const sortedTop = [...stations]
      .sort((a, b) => (layer === 'acmap_s' ? b.pga - a.pga : b.shindo - a.shindo))
      .slice(0, 8);

    const ts = getNiedTimestampStr(frameTimeMs);
    return {
      timestamp: ts.full,
      jstDisplay: formatJstDateTime(frameTimeMs),
      layer,
      lagSec: Math.max(1, Math.round((currentNiedMs - frameTimeMs) / 100) / 10),
      stationCount: stations.length,
      stations,
      topStations: sortedTop,
      prefLiveMax,
    };
  } catch {
    return null;
  }
}

async function fetchKmoniFrame(layer: KmoniLayer): Promise<KmoniFrame | null> {
  const currentNiedMs = await syncNiedServerTime();
  for (const offsetSec of [2, 3, 4, 5]) {
    const targetMs = currentNiedMs - offsetSec * 1000;
    const { dateDir, full } = getNiedTimestampStr(targetMs);
    const url = `http://www.kmoni.bosai.go.jp/data/map_img/RealTimeImg/${layer}/${dateDir}/${full}.${layer}.gif`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok && res.headers.get('content-type')?.includes('image')) {
        const buf = new Uint8Array(await res.arrayBuffer());
        const frame = decodeKmoniGif(buf, layer, targetMs, currentNiedMs);
        if (frame && frame.stationCount > 50) {
          latestFrames[layer] = frame;
          feedStatus.niedKmoni = true;
          return frame;
        }
      }
    } catch {
      // Try next offset
    }
  }
  return latestFrames[layer] || null;
}

async function pollNiedEew(currentNiedMs: number): Promise<void> {
  for (const offsetSec of [2, 3]) {
    const targetMs = currentNiedMs - offsetSec * 1000;
    const { full } = getNiedTimestampStr(targetMs);
    const url = `http://www.kmoni.bosai.go.jp/webservice/hypo/eew/${full}.json`;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) continue;
      const data = (await res.json()) as Record<string, unknown>;
      if (data && data.report_id && String(data.report_id).length > 0) {
        const eventId = String(data.report_id);
        const lat = parseFloat(String(data.latitude || '0'));
        const lon = parseFloat(String(data.longitude || '0'));
        const depth = parseFloat(String(data.depth || '10').replace('km', ''));
        const magnitude = parseFloat(String(data.magunitude || data.magnitude || '0'));
        const maxShindo = String(data.calcintensity || '0');
        const maxShindoNum = parseShindoString(maxShindo);
        const serial = parseInt(String(data.report_num || '1'), 10) || 1;
        const originTimeStr = String(data.origin_time || '');
        const reportTimeStr = String(data.report_time || '');
        const originTimeMs = parseJstStringToMs(originTimeStr) || Date.now();
        const isFinal = data.is_final === true || data.is_final === 'true';
        const isCancel = data.is_cancel === true || data.is_cancel === 'true';
        const hypocenter = String(data.region_name || '日本国内');
        const isWarning = maxShindoNum >= 4.5 || data.alertflg === '警報';

        const rev: EewRevision = {
          serial,
          reportTime: reportTimeStr,
          originTime: originTimeStr,
          lat,
          lon,
          magnitude,
          depth,
          maxShindo,
          maxShindoNum,
          isWarning,
          isFinal,
          isCancel,
          hypocenter,
        };

        const revs = eewRevisionsMap.get(eventId) || [];
        if (!revs.some((r) => r.serial === rev.serial)) {
          revs.push(rev);
          revs.sort((a, b) => a.serial - b.serial);
          eewRevisionsMap.set(eventId, revs);
        }

        // Only consider active if origin time is within last 4 minutes
        if (currentNiedMs - originTimeMs < 240_000 && !isCancel) {
          liveEew = {
            eventId,
            source: 'NIED',
            mode: 'live',
            hypocenter,
            regionCode: String(data.region_code || ''),
            lat,
            lon,
            depth,
            magnitude,
            maxShindo,
            maxShindoNum,
            originTimeMs,
            originTimeStr,
            reportTimeStr,
            isWarning,
            isFinal,
            isCancel,
            accuracy: { hypo: 3, depth: 3, mag: 3 },
            revisions: revs,
          };
          broadcastEvent('eew', liveEew);
        } else if (liveEew && liveEew.eventId === eventId && isCancel) {
          liveEew = null;
          broadcastEvent('eew', null);
        }
      } else if (liveEew && liveEew.source === 'NIED' && currentNiedMs - liveEew.originTimeMs > 180_000) {
        liveEew = null;
        broadcastEvent('eew', null);
      }
      break;
    } catch {
      // Ignore transient poll errors
    }
  }
}

function handleWolfxEewPayload(data: Record<string, unknown>, initialLoad = false) {
  if (!data || !data.EventID) return;
  const eventId = String(data.EventID);
  const originTimeStr = String(data.OriginTime || '');
  const originTimeMs = parseJstStringToMs(originTimeStr);
  const reportTimeStr = String(data.AnnouncedTime || '');
  const lat = Number(data.Latitude || 0);
  const lon = Number(data.Longitude || 0);
  const depth = Number(data.Depth || 10);
  const magnitude = Number(data.Magunitude ?? data.Magnitude ?? 0);
  const maxShindo = String(data.MaxIntensity || '0');
  const maxShindoNum = parseShindoString(maxShindo);
  const serial = Number(data.Serial || 1);
  const isFinal = Boolean(data.isFinal);
  const isCancel = Boolean(data.isCancel);
  const isWarning = Boolean(data.isWarn) || maxShindoNum >= 4.5;
  const hypocenter = String(data.Hypocenter || '日本国内');

  if (!lat || !lon) return;

  const rev: EewRevision = {
    serial,
    reportTime: reportTimeStr,
    originTime: originTimeStr,
    lat,
    lon,
    magnitude,
    depth,
    maxShindo,
    maxShindoNum,
    isWarning,
    isFinal,
    isCancel,
    hypocenter,
  };

  const revs = eewRevisionsMap.get(eventId) || [];
  if (!revs.some((r) => r.serial === rev.serial)) {
    revs.push(rev);
    revs.sort((a, b) => a.serial - b.serial);
    eewRevisionsMap.set(eventId, revs);
  }

  // Only treat as ACTIVE live EEW if within the last 3 minutes
  const ageMs = Date.now() - originTimeMs;
  if (!initialLoad && ageMs < 180_000 && !isCancel) {
    liveEew = {
      eventId,
      source: 'Wolfx/JMA',
      mode: 'live',
      hypocenter,
      regionCode: '',
      lat,
      lon,
      depth,
      magnitude,
      maxShindo,
      maxShindoNum,
      originTimeMs,
      originTimeStr,
      reportTimeStr,
      isWarning,
      isFinal,
      isCancel,
      accuracy: {
        hypo: Number((data.Accuracy as Record<string, unknown>)?.Epicenter || 3),
        depth: Number((data.Accuracy as Record<string, unknown>)?.Depth || 3),
        mag: Number((data.Accuracy as Record<string, unknown>)?.Magnitude || 3),
      },
      revisions: revs,
    };
    broadcastEvent('eew', liveEew);
  }
}

async function fetchP2PHistory(): Promise<JmaQuakeHistoryItem[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch('https://api.p2pquake.net/v2/history?codes=551&limit=25', {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return latestHistory;
    const raw = (await res.json()) as Array<Record<string, unknown>>;
    const parsed: JmaQuakeHistoryItem[] = [];
    for (const item of raw) {
      const eq = item.earthquake as Record<string, unknown> | undefined;
      if (!eq) continue;
      const hypo = eq.hypocenter as Record<string, unknown> | undefined;
      if (!hypo) continue;
      const lat = Number(hypo.latitude ?? -200);
      const lon = Number(hypo.longitude ?? -200);
      // Strictly keep earthquakes in/around Japan (20..48N, 120..154E)
      if (lat < 20 || lat > 48 || lon < 120 || lon > 154) continue;

      const maxScale = Number(eq.maxScale ?? -1);
      const pointsRaw = (item.points as Array<Record<string, unknown>>) || [];
      const points = pointsRaw
        .map((pt) => ({
          pref: String(pt.pref || ''),
          addr: String(pt.addr || ''),
          scale: Number(pt.scale || 0),
          isArea: Boolean(pt.isArea),
        }))
        .filter((pt) => pt.pref && pt.scale >= 10);

      parsed.push({
        id: String(item.id || `${eq.time}-${hypo.name}`),
        time: String(eq.time || ''),
        issueTime: String((item.issue as Record<string, unknown>)?.time || eq.time || ''),
        hypocenter: String(hypo.name || '日本周辺'),
        lat,
        lon,
        depth: Number(hypo.depth ?? 10),
        magnitude: Number(hypo.magnitude ?? 0),
        maxScale,
        maxShindoLabel: p2pScaleToLabel(maxScale),
        domesticTsunami: String(eq.domesticTsunami || 'Unknown'),
        points,
      });
    }
    if (parsed.length > 0) {
      latestHistory = parsed;
    }
  } catch {
    // Keep cached history
  }
  return latestHistory;
}

function broadcastEvent(event: string, data: unknown) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of clients) {
    try {
      client.res.write(payload);
    } catch {
      clients.delete(client);
    }
  }
}

function connectP2PWebSocket() {
  try {
    const ws = new WebSocket('wss://api.p2pquake.net/v2/ws');
    ws.on('open', () => {
      feedStatus.p2pWs = true;
    });
    ws.on('message', (msg) => {
      try {
        const data = JSON.parse(msg.toString()) as Record<string, unknown>;
        if (data.code === 551) {
          fetchP2PHistory().then((hist) => broadcastEvent('history', hist));
        } else if (data.code === 556) {
          // Real-time JMA EEW via P2PQuake!
          const eq = data.earthquake as Record<string, unknown> | undefined;
          const hypo = eq?.hypocenter as Record<string, unknown> | undefined;
          if (hypo && Number(hypo.latitude) > 20 && Number(hypo.longitude) > 120) {
            const eventId = String(data.id || Date.now());
            const originTimeStr = String(eq?.originTime || '');
            const reportTimeStr = String(data.time || '');
            const lat = Number(hypo.latitude);
            const lon = Number(hypo.longitude);
            const depth = Number(hypo.depth ?? 10);
            const magnitude = Number(hypo.magnitude ?? 0);
            const areas = (data.areas as Array<Record<string, unknown>>) || [];
            const maxAreaScale = areas.reduce((m, a) => Math.max(m, Number(a.scaleTo || a.scaleFrom || 0)), 0);
            const maxShindoNum = p2pScaleToShindoNum(maxAreaScale) || 3.0;
            const maxShindo = shindoNumToJmaLabel(maxShindoNum);
            const rev: EewRevision = {
              serial: 1,
              reportTime: reportTimeStr,
              originTime: originTimeStr,
              lat,
              lon,
              magnitude,
              depth,
              maxShindo,
              maxShindoNum,
              isWarning: true,
              isFinal: false,
              isCancel: Boolean(data.cancelled),
              hypocenter: String(hypo.name || '日本国内'),
            };
            liveEew = {
              eventId,
              source: 'P2PQuake',
              mode: 'live',
              hypocenter: rev.hypocenter,
              regionCode: '',
              lat,
              lon,
              depth,
              magnitude,
              maxShindo,
              maxShindoNum,
              originTimeMs: parseJstStringToMs(originTimeStr) || Date.now(),
              originTimeStr,
              reportTimeStr,
              isWarning: true,
              isFinal: false,
              isCancel: Boolean(data.cancelled),
              accuracy: { hypo: 4, depth: 3, mag: 3 },
              revisions: [rev],
            };
            broadcastEvent('eew', liveEew);
          }
        }
      } catch {
        // Ignore parse error
      }
    });
    ws.on('close', () => {
      feedStatus.p2pWs = false;
      setTimeout(connectP2PWebSocket, 10000);
    });
    ws.on('error', () => {
      feedStatus.p2pWs = false;
    });
  } catch {
    setTimeout(connectP2PWebSocket, 10000);
  }
}

function connectWolfxWebSocket() {
  try {
    const ws = new WebSocket('wss://ws-api.wolfx.jp/jma_eew');
    ws.on('open', () => {
      feedStatus.wolfxWs = true;
    });
    ws.on('message', (msg) => {
      try {
        const data = JSON.parse(msg.toString()) as Record<string, unknown>;
        if (data.type === 'jma_eew' || data.EventID) {
          handleWolfxEewPayload(data, false);
        }
      } catch {
        // Ignore heartbeat/pong
      }
    });
    ws.on('close', () => {
      feedStatus.wolfxWs = false;
      setTimeout(connectWolfxWebSocket, 10000);
    });
    ws.on('error', () => {
      feedStatus.wolfxWs = false;
    });
  } catch {
    setTimeout(connectWolfxWebSocket, 10000);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  // Initial data warm-up
  fetchP2PHistory();
  fetchKmoniFrame('jma_s');
  fetch('https://api.wolfx.jp/jma_eew.json')
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d) handleWolfxEewPayload(d as Record<string, unknown>, true);
    })
    .catch(() => {});

  connectP2PWebSocket();
  connectWolfxWebSocket();

  // Real-time 1.5s NIED Kyoshin Monitor polling loop
  setInterval(async () => {
    const currentNiedMs = await syncNiedServerTime();
    await pollNiedEew(currentNiedMs);

    if (clients.size === 0) return;
    const requestedLayers = new Set<KmoniLayer>();
    for (const c of clients) requestedLayers.add(c.layer);

    for (const layer of requestedLayers) {
      const frame = await fetchKmoniFrame(layer);
      if (frame) {
        const payload = `event: kmoni\ndata: ${JSON.stringify(frame)}\n\n`;
        for (const c of clients) {
          if (c.layer === layer) {
            try {
              c.res.write(payload);
            } catch {
              clients.delete(c);
            }
          }
        }
      }
    }
  }, 1500);

  // Refresh P2PQuake history every 60s
  setInterval(async () => {
    const hist = await fetchP2PHistory();
    if (clients.size > 0) broadcastEvent('history', hist);
  }, 60000);

  // API: Bootstrap
  app.get('/api/bootstrap', async (req, res) => {
    const layer = (['jma_s', 'acmap_s', 'jma_b'].includes(String(req.query.layer))
      ? String(req.query.layer)
      : 'jma_s') as KmoniLayer;

    const [frame, history] = await Promise.all([
      latestFrames[layer] ? Promise.resolve(latestFrames[layer]) : fetchKmoniFrame(layer),
      latestHistory.length > 0 ? Promise.resolve(latestHistory) : fetchP2PHistory(),
    ]);

    const serverNiedMs = await syncNiedServerTime();
    res.json({
      kmoniFrame: frame,
      liveEew,
      history,
      serverJstMs: serverNiedMs,
      feeds: feedStatus,
    });
  });

  // API: History
  app.get('/api/history', async (_req, res) => {
    const hist = await fetchP2PHistory();
    res.json({ history: hist });
  });

  // API: Real-time SSE Stream
  app.get('/api/stream', async (req, res) => {
    const layer = (['jma_s', 'acmap_s', 'jma_b'].includes(String(req.query.layer))
      ? String(req.query.layer)
      : 'jma_s') as KmoniLayer;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const client: SseClient = { id: nextClientId++, res, layer };
    clients.add(client);

    const frame = latestFrames[layer] || (await fetchKmoniFrame(layer));
    if (frame) {
      res.write(`event: kmoni\ndata: ${JSON.stringify(frame)}\n\n`);
    }
    if (liveEew) {
      res.write(`event: eew\ndata: ${JSON.stringify(liveEew)}\n\n`);
    }
    res.write(`event: feeds\ndata: ${JSON.stringify(feedStatus)}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(`event: ping\ndata: ${Date.now()}\n\n`);
      } catch {
        clearInterval(keepAlive);
        clients.delete(client);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      clients.delete(client);
    });
  });

  // Vite dev middleware or production static files
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EqWatch Japan server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
