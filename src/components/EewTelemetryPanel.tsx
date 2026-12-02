import React from 'react';
import {
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  ActiveEewState,
  JmaQuakeHistoryItem,
  PrefectureInfo,
  estimatePredictedShindo,
  estimateTravelTimes,
  getShindoBadgeStyle,
  haversineKm,
  p2pScaleToShindoNum,
  translateTsunami,
} from '../lib/japanSeismic';

interface EewTelemetryPanelProps {
  activeEew: ActiveEewState | null;
  selectedHistory: JmaQuakeHistoryItem | null;
  history: JmaQuakeHistoryItem[];
  onSelectHistory: (item: JmaQuakeHistoryItem) => void;
  onReplayHistory: (item: JmaQuakeHistoryItem) => void;
  onStartDrill: () => void;
  onCancelActive: () => void;
  selectedPref: PrefectureInfo;
  nowMs: number;
  muted: boolean;
  volume: number;
  onToggleMute: () => void;
  onVolumeChange: (v: number) => void;
}

const AccuracyDots: React.FC<{ level: number }> = ({ level }) => {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={`w-1.5 h-1.5 rounded-[1px] ${
            i <= level
              ? i >= 4
                ? 'bg-emerald-500'
                : i >= 2
                ? 'bg-sky-500'
                : 'bg-amber-500'
              : 'bg-slate-200 dark:bg-slate-700'
          }`}
        />
      ))}
    </div>
  );
};

export const EewTelemetryPanel: React.FC<EewTelemetryPanelProps> = ({
  activeEew,
  selectedHistory,
  history,
  onSelectHistory,
  onReplayHistory,
  onStartDrill,
  onCancelActive,
  selectedPref,
  nowMs,
  muted,
  volume,
  onToggleMute,
  onVolumeChange,
}) => {
  const displayEvent = activeEew;
  const fallbackQuake = selectedHistory || history[0] || null;

  // Compute P/S wave arrival & predicted Shindo at user's selected prefecture
  let pRem = 0;
  let sRem = 0;
  let distKm = 0;
  let localPredShindo = 0;

  if (displayEvent) {
    distKm = haversineKm(displayEvent.lat, displayEvent.lon, selectedPref.lat, selectedPref.lon);
    const { pSec, sSec } = estimateTravelTimes(distKm, displayEvent.depth);
    const elapsedSec = Math.max(0, (nowMs - displayEvent.originTimeMs) / 1000);
    pRem = Math.max(0, Math.ceil(pSec - elapsedSec));
    sRem = Math.max(0, Math.ceil(sSec - elapsedSec));
    localPredShindo = estimatePredictedShindo(
      displayEvent.magnitude,
      displayEvent.depth,
      distKm,
      selectedPref.arv
    );
  }

  const maxDisplayShindo = displayEvent
    ? displayEvent.maxShindoNum
    : fallbackQuake
    ? p2pScaleToShindoNum(fallbackQuake.maxScale)
    : 0;

  const badgeStyle = getShindoBadgeStyle(maxDisplayShindo);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-sm overflow-hidden">
      {/* Top Control Bar (Audio + Alert / Drill Controls) */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            title={muted ? '音声ミュート解除' : '音声ミュート'}
            aria-label={muted ? '音声ミュート解除' : '音声ミュート'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-500" /> : <Volume2 className="w-3.5 h-3.5 text-sky-600" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
            aria-label="警報音量"
            className="w-16 sm:w-20 accent-sky-600 cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onStartDrill}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3 h-3 text-amber-500" />
            <span>速報訓練</span>
          </button>

          {displayEvent ? (
            <button
              type="button"
              onClick={onCancelActive}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>待機へ戻る</span>
            </button>
          ) : (
            fallbackQuake && (
              <button
                type="button"
                onClick={() => onReplayHistory(fallbackQuake)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded bg-sky-600 text-white border border-sky-700 hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3 h-3" />
                <span>P/S波リプレイ</span>
              </button>
            )
          )}
        </div>
      </div>

      {/* Mode Banner */}
      <div
        className={`px-3 py-1.5 border-b text-xs font-semibold flex items-center justify-between gap-2 ${
          displayEvent
            ? displayEvent.isWarning
              ? 'bg-red-600 text-white border-red-700'
              : 'bg-amber-400 text-slate-950 border-amber-500'
            : 'bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
        }`}
      >
        <span>
          {displayEvent
            ? `${displayEvent.isWarning ? '緊急地震速報 (警報)' : '緊急地震速報 (予報)'}${
                displayEvent.mode === 'drill'
                  ? ' — 訓練シミュレーション'
                  : displayEvent.mode === 'replay'
                  ? ' — 履歴P/S波リプレイ'
                  : ''
              }`
            : '緊急地震速報 — 監視待機中 (最新の確定地震情報を表示)'}
        </span>
        <span className="font-mono text-[11px] opacity-90 shrink-0">
          {displayEvent ? displayEvent.source : 'JMA / P2PQuake'}
        </span>
      </div>

      {/* Hypocenter Metadata + Accuracy Indicators */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {displayEvent ? displayEvent.reportTimeStr : fallbackQuake?.issueTime || '--/--/-- --:--:--'}
          </div>
          <div className="grid grid-cols-[56px_1fr] gap-y-0.5 gap-x-2 mt-1 text-xs">
            <span className="text-slate-500 dark:text-slate-400">震央</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {displayEvent
                ? `${displayEvent.hypocenter}${displayEvent.regionCode ? ` (${displayEvent.regionCode})` : ''}`
                : fallbackQuake?.hypocenter || 'データ待機中'}
            </span>
            <span className="text-slate-500 dark:text-slate-400">深さ</span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {displayEvent ? `${displayEvent.depth} km` : fallbackQuake ? `${fallbackQuake.depth} km` : '--'}
            </span>
            <span className="text-slate-500 dark:text-slate-400">発生時刻</span>
            <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
              {displayEvent ? displayEvent.originTimeStr : fallbackQuake?.time || '--'}
            </span>
          </div>
        </div>

        {/* Right: 確からしさ (Accuracy / Reliability) */}
        <div className="shrink-0 text-right">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
            {displayEvent ? '確からしさ' : '津波の有無'}
          </div>
          {displayEvent ? (
            <div className="grid grid-cols-[auto_auto] gap-x-2 gap-y-1 items-center text-[11px] text-slate-600 dark:text-slate-300">
              <span>震央</span>
              <AccuracyDots level={displayEvent.accuracy.hypo} />
              <span>深さ</span>
              <AccuracyDots level={displayEvent.accuracy.depth} />
              <span>M</span>
              <AccuracyDots level={displayEvent.accuracy.mag} />
            </div>
          ) : (
            <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 max-w-[130px] text-right">
              {fallbackQuake ? translateTsunami(fallbackQuake.domesticTsunami) : '--'}
            </div>
          )}
        </div>
      </div>

      {/* 4-Column Hero Metric Readout (Magnitude, Max/Expected Shindo, P-wave ETA, S-wave ETA) */}
      <div className="grid grid-cols-4 gap-1.5 px-2 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 text-center">
        <div className="flex flex-col items-center justify-center min-w-0">
          <div className="text-xl xl:text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-50 leading-none py-1">
            {displayEvent
              ? displayEvent.magnitude.toFixed(1)
              : fallbackQuake
              ? fallbackQuake.magnitude.toFixed(1)
              : '--'}
          </div>
          <div className="text-[10px] xl:text-[11px] text-slate-600 dark:text-slate-400 mt-1 whitespace-nowrap">
            マグニチュード
          </div>
        </div>

        <div className="flex flex-col items-center justify-center min-w-0">
          <div
            className={`px-2 py-0.5 rounded-sm border text-xl xl:text-3xl font-bold font-mono tabular-nums leading-tight ${badgeStyle.bg} ${badgeStyle.text} ${badgeStyle.border}`}
          >
            {displayEvent
              ? displayEvent.maxShindo
              : fallbackQuake
              ? fallbackQuake.maxShindoLabel
              : '--'}
          </div>
          <div className="text-[10px] xl:text-[11px] text-slate-600 dark:text-slate-400 mt-1 whitespace-nowrap">
            {displayEvent ? '予想震度' : '最大震度'}
          </div>
        </div>

        <div className="flex flex-col items-center justify-center min-w-0">
          <div className="text-xl xl:text-3xl font-bold font-mono tabular-nums text-sky-600 dark:text-sky-400 leading-none py-1">
            {displayEvent ? pRem : '--'}
          </div>
          <div className="text-[10px] xl:text-[11px] text-slate-600 dark:text-slate-400 mt-1 whitespace-nowrap">
            P波到達まで
          </div>
        </div>

        <div className="flex flex-col items-center justify-center min-w-0">
          <div className="text-xl xl:text-3xl font-bold font-mono tabular-nums text-red-600 dark:text-red-400 leading-none py-1">
            {displayEvent ? sRem : '--'}
          </div>
          <div className="text-[10px] xl:text-[11px] text-slate-600 dark:text-slate-400 mt-1 whitespace-nowrap">
            S波到達まで
          </div>
        </div>
      </div>

      {/* Selected Observation Point Telemetry Bar */}
      <div className="px-3.5 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900">
        <div>
          計算結果:{' '}
          <span className="font-medium text-slate-900 dark:text-slate-100">
            正常
          </span>
          {displayEvent && (
            <span className="ml-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({selectedPref.nameJa}まで {Math.round(distKm)}km · 予想震度 {localPredShindo.toFixed(1)})
            </span>
          )}
        </div>
        <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
          {displayEvent ? displayEvent.eventId : fallbackQuake?.id.slice(0, 14) || ''}
        </span>
      </div>

      {/* Revision History Table OR Recent Japan Quakes Table */}
      <div className="flex-1 min-h-0 overflow-y-auto telemetry-scroll">
        {displayEvent ? (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-1.5 px-2.5 font-medium">報</th>
                <th className="py-1.5 px-2 font-medium">発表時刻</th>
                <th className="py-1.5 px-2 font-medium">緯度/経度</th>
                <th className="py-1.5 px-2 font-medium text-right">M</th>
                <th className="py-1.5 px-2 font-medium text-right">深さ</th>
                <th className="py-1.5 px-2.5 font-medium text-right">震度</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {displayEvent.revisions.map((rev) => (
                <tr
                  key={rev.serial}
                  className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                >
                  <td className="py-1.5 px-2.5 whitespace-nowrap font-sans">
                    <span
                      className={`inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded-[2px] mr-1.5 ${
                        rev.isWarning
                          ? 'bg-red-600 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      {rev.isWarning ? '警報' : '予報'}
                    </span>
                    <span className="text-slate-800 dark:text-slate-200">
                      {rev.isFinal ? '最終' : `${rev.serial}報`}
                    </span>
                  </td>
                  <td className="py-1.5 px-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {rev.reportTime.split(' ')[1] || rev.reportTime}
                  </td>
                  <td className="py-1.5 px-2 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {rev.lat.toFixed(1)}/{rev.lon.toFixed(1)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                    {rev.magnitude.toFixed(1)}
                  </td>
                  <td className="py-1.5 px-2 text-right text-slate-700 dark:text-slate-300">
                    {rev.depth}
                  </td>
                  <td className="py-1.5 px-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                    {rev.maxShindo}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-1.5 px-2.5 font-medium">最大</th>
                <th className="py-1.5 px-2 font-medium">震央地名</th>
                <th className="py-1.5 px-2 font-medium text-right">M</th>
                <th className="py-1.5 px-2 font-medium text-right">深さ</th>
                <th className="py-1.5 px-2.5 font-medium text-right">発生時刻</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    日本全国の最新地震履歴を取得しています...
                  </td>
                </tr>
              ) : (
                history.map((item) => {
                  const active = fallbackQuake?.id === item.id;
                  const sStyle = getShindoBadgeStyle(p2pScaleToShindoNum(item.maxScale));
                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectHistory(item)}
                      className={`cursor-pointer transition-colors ${
                        active
                          ? 'bg-sky-50 dark:bg-sky-950/50'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="py-1.5 px-2.5">
                        <span
                          className={`inline-flex items-center justify-center min-w-[26px] px-1 py-0.5 text-[11px] font-mono font-bold rounded-[2px] border ${sStyle.bg} ${sStyle.text} ${sStyle.border}`}
                        >
                          {item.maxShindoLabel}
                        </span>
                      </td>
                      <td className="py-1.5 px-2 font-medium text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                        {item.hypocenter}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {item.magnitude.toFixed(1)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {item.depth}km
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {item.time.slice(5, 16)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Bottom Bar: 速報履歴 Dropdown Selector */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 border-t border-slate-300 dark:border-slate-700 text-xs">
        <label htmlFor="quake-history-select" className="text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0">
          速報履歴
        </label>
        <select
          id="quake-history-select"
          value={fallbackQuake?.id || ''}
          onChange={(e) => {
            const found = history.find((h) => h.id === e.target.value);
            if (found) onSelectHistory(found);
          }}
          className="flex-1 min-w-0 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded px-2 py-1 text-xs font-mono text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-sky-500"
        >
          {history.map((h) => (
            <option key={h.id} value={h.id}>
              {h.time} | {h.hypocenter} (M{h.magnitude.toFixed(1)} / 震度{h.maxShindoLabel})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
