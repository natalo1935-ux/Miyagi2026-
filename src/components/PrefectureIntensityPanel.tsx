import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Filter } from 'lucide-react';
import {
  ActiveEewState,
  JAPAN_PREFECTURES,
  JmaQuakeHistoryItem,
  KmoniFrame,
  PrefectureInfo,
  estimatePredictedShindo,
  estimateTravelTimes,
  haversineKm,
  p2pScaleToShindoNum,
} from '../lib/japanSeismic';

interface PrefectureIntensityPanelProps {
  kmoniFrame: KmoniFrame | null;
  activeEew: ActiveEewState | null;
  selectedHistory: JmaQuakeHistoryItem | null;
  selectedPref: PrefectureInfo;
  onSelectPref: (pref: PrefectureInfo) => void;
  nowMs: number;
  prefObservedMap: Record<string, number>;
}

type SortMode = 'intensity' | 'code' | 'eta';

export const PrefectureIntensityPanel: React.FC<PrefectureIntensityPanelProps> = ({
  kmoniFrame,
  activeEew,
  selectedHistory,
  selectedPref,
  onSelectPref,
  nowMs,
  prefObservedMap,
}) => {
  const [sortMode, setSortMode] = useState<SortMode>('intensity');
  const [onlySignificant, setOnlySignificant] = useState(false);

  const rows = useMemo(() => {
    const elapsedSec = activeEew ? Math.max(0, (nowMs - activeEew.originTimeMs) / 1000) : 0;

    const list = JAPAN_PREFECTURES.map((pref) => {
      const liveStation = kmoniFrame?.prefLiveMax[pref.id];
      const liveShindo = liveStation ? liveStation.shindo : -3.0;

      let predicted = 0;
      let sRemSec: number | null = null;
      let arrived = false;

      if (activeEew) {
        const distKm = haversineKm(activeEew.lat, activeEew.lon, pref.lat, pref.lon);
        predicted = estimatePredictedShindo(activeEew.magnitude, activeEew.depth, distKm, pref.arv);
        const { sSec } = estimateTravelTimes(distKm, activeEew.depth);
        const rem = sSec - elapsedSec;
        arrived = rem <= 0;
        sRemSec = Math.max(0, Math.ceil(rem));
      } else if (selectedHistory) {
        predicted = prefObservedMap[pref.id] || 0;
        if (predicted === 0 && selectedHistory.lat && selectedHistory.lon) {
          // Estimate subtle background shake if no station report
          const distKm = haversineKm(selectedHistory.lat, selectedHistory.lon, pref.lat, pref.lon);
          const est = estimatePredictedShindo(
            selectedHistory.magnitude,
            selectedHistory.depth,
            distKm,
            pref.arv
          );
          predicted = est >= 1.0 ? Math.min(est, p2pScaleToShindoNum(selectedHistory.maxScale)) : 0;
        }
      }

      const displayBarValue = activeEew
        ? predicted
        : Math.max(predicted, liveShindo > 0 ? liveShindo : 0);

      return {
        pref,
        liveShindo,
        hasLive: Boolean(liveStation),
        predicted,
        displayBarValue,
        sRemSec,
        arrived,
      };
    });

    const filtered = onlySignificant
      ? list.filter((r) => r.predicted >= 0.5 || r.liveShindo >= 0.5)
      : list;

    filtered.sort((a, b) => {
      if (sortMode === 'code') return a.pref.code - b.pref.code;
      if (sortMode === 'eta' && activeEew) {
        return (a.sRemSec ?? 999) - (b.sRemSec ?? 999);
      }
      // Sort by intensity desc, then code asc
      if (Math.abs(b.displayBarValue - a.displayBarValue) > 0.05) {
        return b.displayBarValue - a.displayBarValue;
      }
      if (Math.abs(b.liveShindo - a.liveShindo) > 0.05) {
        return b.liveShindo - a.liveShindo;
      }
      return a.pref.code - b.pref.code;
    });

    return filtered;
  }, [kmoniFrame, activeEew, selectedHistory, prefObservedMap, nowMs, sortMode, onlySignificant]);

  const arrivedCount = useMemo(() => {
    if (!activeEew) return 0;
    return rows.filter((r) => r.arrived).length;
  }, [activeEew, rows]);

  const arrivedPct = activeEew && rows.length > 0 ? (arrivedCount / rows.length) * 100 : 0;

  const cycleSort = () => {
    setSortMode((prev) =>
      prev === 'intensity' ? (activeEew ? 'eta' : 'code') : prev === 'eta' ? 'code' : 'intensity'
    );
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-sm overflow-hidden">
      {/* Header Toolbar */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700">
        <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap">
          都道府県別予想震度
        </h2>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={cycleSort}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap cursor-pointer"
            title="並び替え"
          >
            <ArrowUpDown className="w-3 h-3" />
            <span>
              {sortMode === 'intensity' ? '震度順' : sortMode === 'eta' ? '到達順' : '北→南'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOnlySignificant((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border whitespace-nowrap cursor-pointer ${
              onlySignificant
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="震度0.5以上のみ表示"
          >
            <Filter className="w-3 h-3" />
            <span>有感</span>
          </button>
        </div>
      </div>

      {/* Subheader Timestamp & Column Labels */}
      <div className="px-2.5 py-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mb-0.5">
          {kmoniFrame?.jstDisplay || '--/--/-- --:--:--'}
        </div>
        <div className="grid grid-cols-[62px_1fr_34px_34px_38px] items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400">
          <span>都道府県</span>
          <span>{activeEew ? '予想震度' : '強震/観測'}</span>
          <span className="text-right">現在</span>
          <span className="text-right">予想</span>
          <span className="text-right">到達</span>
        </div>
      </div>

      {/* 47 Prefecture Rows */}
      <div className="flex-1 min-h-0 overflow-y-auto telemetry-scroll divide-y divide-slate-100 dark:divide-slate-800/80">
        {rows.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs text-slate-400">
            震度0.5以上の都道府県はありません
          </div>
        ) : (
          rows.map(({ pref, liveShindo, hasLive, predicted, displayBarValue, sRemSec, arrived }) => {
            const isSelected = selectedPref.id === pref.id;
            // Bar fill maps Shindo [-1..7] -> [0..100%]
            const pct = Math.max(4, Math.min(100, ((displayBarValue + 1.0) / 8.0) * 100));
            const liveText = hasLive ? liveShindo.toFixed(1) : '--';
            const predText = activeEew || predicted > 0 ? predicted.toFixed(1) : '0.0';

            return (
              <button
                key={pref.id}
                type="button"
                onClick={() => onSelectPref(pref)}
                className={`w-full grid grid-cols-[62px_1fr_34px_34px_38px] items-center gap-1 px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-sky-50 dark:bg-sky-950/50'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <span
                  className={`text-xs truncate ${
                    isSelected
                      ? 'font-bold text-sky-700 dark:text-sky-300'
                      : 'font-medium text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {pref.nameJa}
                </span>

                {/* EqWatch Rainbow Spectrum Intensity Bar */}
                <div className="relative h-2.5 rounded-[1px] bg-slate-200 dark:bg-slate-800 overflow-hidden border border-slate-300/70 dark:border-slate-700">
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(to right, #1D4ED8 0%, #06B6D4 25%, #22C55E 48%, #EAB308 68%, #F97316 84%, #DC2626 100%)',
                    }}
                  />
                  {/* Mask unused right portion */}
                  <div
                    className="absolute top-0 right-0 bottom-0 bg-slate-100/92 dark:bg-slate-800/92"
                    style={{ width: `${100 - pct}%` }}
                  />
                  {/* Crisp indicator tick */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                    style={{ left: `calc(${pct}% - 1px)` }}
                  />
                </div>

                <span className="text-[11px] font-mono tabular-nums text-right text-slate-600 dark:text-slate-400">
                  {liveText}
                </span>

                <span
                  className={`text-[11px] font-mono tabular-nums text-right font-semibold ${
                    predicted >= 4.5
                      ? 'text-red-600 dark:text-red-400'
                      : predicted >= 3.0
                      ? 'text-amber-600 dark:text-amber-400'
                      : predicted >= 1.0
                      ? 'text-sky-600 dark:text-sky-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {predText}
                </span>

                <span
                  className={`text-[11px] font-mono tabular-nums text-right font-semibold ${
                    !activeEew
                      ? 'text-slate-400 dark:text-slate-500'
                      : arrived
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : (sRemSec ?? 99) <= 15
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {!activeEew ? '--' : arrived ? '到達' : sRemSec}
                </span>
              </button>
            );
          })
        )}
      </div>

      {/* Bottom Arrival Progress Footer (matching 1926 | 30 | 35.95% | [bar] in video) */}
      <div className="flex items-center gap-3 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-t border-slate-300 dark:border-slate-700 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
        <span>{kmoniFrame?.stationCount ?? 0}</span>
        <span>{activeEew ? `${arrivedCount}/47` : '47'}</span>
        <span>{activeEew ? `${arrivedPct.toFixed(1)}%` : '0.0%'}</span>
        <div className="flex-1 h-2.5 bg-slate-200 dark:bg-slate-700 rounded-[1px] overflow-hidden border border-slate-300 dark:border-slate-600">
          <div
            className="h-full bg-sky-600 transition-all duration-300"
            style={{ width: `${activeEew ? arrivedPct : 0}%` }}
          />
        </div>
      </div>
    </div>
  );
};
