import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { EewTelemetryPanel } from './components/EewTelemetryPanel';
import { JapanSeismicMap } from './components/JapanSeismicMap';
import { PrefectureIntensityPanel } from './components/PrefectureIntensityPanel';
import { eewAudio } from './lib/eewAudio';
import {
  ActiveEewState,
  JAPAN_PREFECTURES,
  JmaQuakeHistoryItem,
  KmoniFrame,
  KmoniLayer,
  PrefectureInfo,
  estimatePredictedShindo,
  formatJstDateTime,
  haversineKm,
  p2pScaleToShindoNum,
  shindoNumToJmaLabel,
} from './lib/japanSeismic';

const PREF_BY_NAME = new Map(JAPAN_PREFECTURES.map((p) => [p.nameJa, p]));

export default function App() {
  const [layer, setLayer] = useState<KmoniLayer>('jma_s');
  const [kmoniFrame, setKmoniFrame] = useState<KmoniFrame | null>(null);
  const [history, setHistory] = useState<JmaQuakeHistoryItem[]>([]);
  const [selectedHistory, setSelectedHistory] = useState<JmaQuakeHistoryItem | null>(null);
  const [liveEew, setLiveEew] = useState<ActiveEewState | null>(null);
  const [simulatedEew, setSimulatedEew] = useState<ActiveEewState | null>(null);
  const [selectedPref, setSelectedPref] = useState<PrefectureInfo>(JAPAN_PREFECTURES[12]); // 東京都 default
  const [darkMode, setDarkMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.6);

  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [streamConnected, setStreamConnected] = useState(false);

  const drillTimersRef = useRef<number[]>([]);
  const lastAlertKeyRef = useRef<string>('');

  const activeEew = liveEew || simulatedEew;

  // Toggle .dark on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  // Real-time JST clock (fast tick during active wave propagation, 1s tick in standby)
  useEffect(() => {
    const intervalMs = activeEew ? 80 : 1000;
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [activeEew, serverOffsetMs]);

  // Cleanup drill timers on unmount
  const clearDrillTimers = useCallback(() => {
    for (const t of drillTimersRef.current) {
      window.clearTimeout(t);
    }
    drillTimersRef.current = [];
  }, []);

  useEffect(() => clearDrillTimers, [clearDrillTimers]);

  // Bootstrap + Live SSE stream from server.ts
  useEffect(() => {
    let active = true;

    fetch(`/api/bootstrap?layer=${layer}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.kmoniFrame) setKmoniFrame(data.kmoniFrame);
        if (Array.isArray(data.history) && data.history.length > 0) {
          setHistory(data.history);
          setSelectedHistory((prev) => prev || data.history[0]);
        }
        if (data.liveEew) setLiveEew(data.liveEew);
        if (typeof data.serverJstMs === 'number' && data.serverJstMs > 0) {
          setServerOffsetMs(data.serverJstMs - Date.now());
        }
      })
      .catch(() => {});

    const es = new EventSource(`/api/stream?layer=${layer}`);
    es.onopen = () => {
      if (active) setStreamConnected(true);
    };
    es.onerror = () => {
      if (active) setStreamConnected(false);
    };
    es.addEventListener('kmoni', (ev) => {
      if (!active) return;
      try {
        const frame = JSON.parse(ev.data) as KmoniFrame;
        setKmoniFrame(frame);
        setStreamConnected(true);
      } catch {
        // Ignore parse error
      }
    });
    es.addEventListener('eew', (ev) => {
      if (!active) return;
      try {
        const payload = JSON.parse(ev.data) as ActiveEewState | null;
        setLiveEew(payload);
        if (payload && !muted) {
          const alertKey = `${payload.eventId}-${payload.revisions.length}`;
          if (alertKey !== lastAlertKeyRef.current) {
            lastAlertKeyRef.current = alertKey;
            eewAudio.playAlertChime(payload.isWarning, volume);
          }
        }
      } catch {
        // Ignore
      }
    });
    es.addEventListener('history', (ev) => {
      if (!active) return;
      try {
        const list = JSON.parse(ev.data) as JmaQuakeHistoryItem[];
        if (Array.isArray(list) && list.length > 0) {
          setHistory(list);
        }
      } catch {
        // Ignore
      }
    });

    return () => {
      active = false;
      es.close();
    };
  }, [layer, muted, volume]);

  // Compute per-prefecture predicted & observed intensity maps for the Japan map + right panel
  const { prefPredictedMap, prefObservedMap } = useMemo(() => {
    const pred: Record<string, number> = {};
    const obs: Record<string, number> = {};

    if (activeEew) {
      for (const pref of JAPAN_PREFECTURES) {
        const distKm = haversineKm(activeEew.lat, activeEew.lon, pref.lat, pref.lon);
        pred[pref.id] = estimatePredictedShindo(activeEew.magnitude, activeEew.depth, distKm, pref.arv);
      }
    } else if (selectedHistory) {
      for (const pt of selectedHistory.points) {
        const pref = PREF_BY_NAME.get(pt.pref);
        if (pref) {
          const val = p2pScaleToShindoNum(pt.scale);
          if (!obs[pref.id] || val > obs[pref.id]) {
            obs[pref.id] = val;
          }
        }
      }
    }

    return { prefPredictedMap: pred, prefObservedMap: obs };
  }, [activeEew, selectedHistory]);

  // Replay any real Japan earthquake from history with live expanding P/S waves
  const handleReplayHistory = useCallback(
    (item: JmaQuakeHistoryItem) => {
      clearDrillTimers();
      setSelectedHistory(item);
      const originMs = Date.now() + serverOffsetMs - 2000;
      const maxNum = p2pScaleToShindoNum(item.maxScale) || 3.0;
      const shindoLabel = item.maxShindoLabel !== '-' ? item.maxShindoLabel : shindoNumToJmaLabel(maxNum);
      const isWarn = maxNum >= 4.5;

      const rev = {
        serial: 1,
        reportTime: formatJstDateTime(originMs + 4000),
        originTime: formatJstDateTime(originMs),
        lat: item.lat,
        lon: item.lon,
        magnitude: item.magnitude,
        depth: item.depth,
        maxShindo: shindoLabel,
        maxShindoNum: maxNum,
        isWarning: isWarn,
        isFinal: true,
        isCancel: false,
        hypocenter: item.hypocenter,
      };

      setSimulatedEew({
        eventId: `RPL-${item.id.slice(0, 10)}`,
        source: 'Replay',
        mode: 'replay',
        hypocenter: item.hypocenter,
        regionCode: '',
        lat: item.lat,
        lon: item.lon,
        depth: item.depth,
        magnitude: item.magnitude,
        maxShindo: shindoLabel,
        maxShindoNum: maxNum,
        originTimeMs: originMs,
        originTimeStr: formatJstDateTime(originMs),
        reportTimeStr: formatJstDateTime(originMs + 4000),
        isWarning: isWarn,
        isFinal: true,
        isCancel: false,
        accuracy: { hypo: 4, depth: 4, mag: 4 },
        revisions: [rev],
      });

      if (!muted) {
        eewAudio.playAlertChime(isWarn, volume);
      }
    },
    [clearDrillTimers, serverOffsetMs, muted, volume]
  );

  // Multi-revision Chiba NW M5.9 EEW drill matching EqWatch behavior
  const handleStartDrill = useCallback(() => {
    clearDrillTimers();
    const originMs = Date.now() + serverOffsetMs;
    const eventId = `DRILL-${Math.floor(originMs / 1000)}`;

    const steps = [
      { delay: 0, serial: 1, lat: 35.6, lon: 140.2, depth: 80, mag: 5.5, shindo: '3.5', num: 3.5, warn: false, final: false },
      { delay: 3200, serial: 2, lat: 35.6, lon: 140.2, depth: 70, mag: 5.4, shindo: '3.5', num: 3.5, warn: false, final: false },
      { delay: 6500, serial: 3, lat: 35.6, lon: 140.2, depth: 70, mag: 5.7, shindo: '3.8', num: 3.8, warn: false, final: false },
      { delay: 10000, serial: 4, lat: 35.6, lon: 140.2, depth: 70, mag: 5.9, shindo: '4.0', num: 4.0, warn: true, final: false },
      { delay: 14500, serial: 5, lat: 35.6, lon: 140.2, depth: 70, mag: 5.9, shindo: '4.0', num: 4.0, warn: true, final: true },
    ];

    steps.forEach((step) => {
      const tid = window.setTimeout(() => {
        const repTime = formatJstDateTime(originMs + step.delay + 2000);
        const origTime = formatJstDateTime(originMs);
        setSimulatedEew((prev) => {
          const prevRevs = prev && prev.eventId === eventId ? prev.revisions : [];
          const nextRev = {
            serial: step.serial,
            reportTime: repTime,
            originTime: origTime,
            lat: step.lat,
            lon: step.lon,
            magnitude: step.mag,
            depth: step.depth,
            maxShindo: step.shindo,
            maxShindoNum: step.num,
            isWarning: step.warn,
            isFinal: step.final,
            isCancel: false,
            hypocenter: '千葉県北西部',
          };
          return {
            eventId,
            source: 'Drill',
            mode: 'drill',
            hypocenter: '千葉県北西部',
            regionCode: '341',
            lat: step.lat,
            lon: step.lon,
            depth: step.depth,
            magnitude: step.mag,
            maxShindo: step.shindo,
            maxShindoNum: step.num,
            originTimeMs: originMs,
            originTimeStr: origTime,
            reportTimeStr: repTime,
            isWarning: step.warn,
            isFinal: step.final,
            isCancel: false,
            accuracy: { hypo: step.serial >= 3 ? 4 : 3, depth: step.serial >= 2 ? 4 : 3, mag: step.serial >= 4 ? 4 : 3 },
            revisions: [...prevRevs, nextRev],
          };
        });

        if (!muted && (step.serial === 1 || step.serial === 4)) {
          eewAudio.playAlertChime(step.warn, volume);
        }
      }, step.delay);
      drillTimersRef.current.push(tid);
    });
  }, [clearDrillTimers, serverOffsetMs, muted, volume]);

  const handleCancelActive = useCallback(() => {
    clearDrillTimers();
    setSimulatedEew(null);
  }, [clearDrillTimers]);

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-200 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Compact Application Title Bar (matching EqWatch desktop console) */}
      <header className="flex items-center justify-between gap-4 px-3 py-1.5 bg-white dark:bg-slate-900 border-b border-slate-300 dark:border-slate-800 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0">
            EqWatch Japan
          </h1>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeEew
              ? `緊急地震速報受信中 · ${activeEew.hypocenter}`
              : streamConnected
              ? '日本全国 リアルタイム監視中 (NIED 強震モニタ / JMA)'
              : '日本地震サーバー接続中...'}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            <span>{formatJstDateTime(nowMs)} JST</span>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="target-pref-select" className="text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
              観測点:
            </label>
            <select
              id="target-pref-select"
              value={selectedPref.id}
              onChange={(e) => {
                const found = JAPAN_PREFECTURES.find((p) => p.id === e.target.value);
                if (found) setSelectedPref(found);
              }}
              className="bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-sky-500"
            >
              {JAPAN_PREFECTURES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameJa}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            title={darkMode ? 'ライトモード' : 'ダーク監視モード'}
            aria-label={darkMode ? 'ライトモード' : 'ダーク監視モード'}
          >
            {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
          </button>
        </div>
      </header>

      {/* 3-Pane EqWatch Console */}
      <main className="flex-1 min-h-0 p-1.5 grid grid-cols-1 md:grid-cols-[1.22fr_1fr_0.98fr] gap-1.5 overflow-y-auto md:overflow-hidden">
        <section className="min-w-0 min-h-[420px] md:min-h-0 h-full">
          <JapanSeismicMap
            kmoniFrame={kmoniFrame}
            layer={layer}
            onLayerChange={setLayer}
            activeEew={activeEew}
            selectedPref={selectedPref}
            onSelectPref={setSelectedPref}
            nowMs={nowMs}
            darkMode={darkMode}
            prefPredictedMap={prefPredictedMap}
            prefObservedMap={prefObservedMap}
          />
        </section>

        <section className="min-w-0 min-h-[400px] md:min-h-0 h-full">
          <EewTelemetryPanel
            activeEew={activeEew}
            selectedHistory={selectedHistory}
            history={history}
            onSelectHistory={(item) => {
              clearDrillTimers();
              setSimulatedEew(null);
              setSelectedHistory(item);
            }}
            onReplayHistory={handleReplayHistory}
            onStartDrill={handleStartDrill}
            onCancelActive={handleCancelActive}
            selectedPref={selectedPref}
            nowMs={nowMs}
            muted={muted}
            volume={volume}
            onToggleMute={() => setMuted((m) => !m)}
            onVolumeChange={(v) => {
              setVolume(v);
              if (v > 0 && muted) setMuted(false);
            }}
          />
        </section>

        <section className="min-w-0 min-h-[400px] md:min-h-0 h-full">
          <PrefectureIntensityPanel
            kmoniFrame={kmoniFrame}
            activeEew={activeEew}
            selectedHistory={selectedHistory}
            selectedPref={selectedPref}
            onSelectPref={setSelectedPref}
            nowMs={nowMs}
            prefObservedMap={prefObservedMap}
          />
        </section>
      </main>
    </div>
  );
}
