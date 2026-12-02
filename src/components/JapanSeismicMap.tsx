import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { geoContains, geoEquirectangular, geoPath } from 'd3-geo';
import japanHigh from '@amcharts/amcharts5-geodata/japanHigh';
import {
  Crosshair,
  Layers,
  LocateFixed,
  Minus,
  Plus,
  Radio,
  RotateCcw,
} from 'lucide-react';
import {
  ActiveEewState,
  JAPAN_PREFECTURES,
  KmoniFrame,
  KmoniLayer,
  KmoniStationPoint,
  PrefectureInfo,
  estimatePredictedShindo,
  estimateTravelTimes,
  haversineKm,
  shindoNumToJmaLabel,
} from '../lib/japanSeismic';

interface JapanSeismicMapProps {
  kmoniFrame: KmoniFrame | null;
  layer: KmoniLayer;
  onLayerChange: (layer: KmoniLayer) => void;
  activeEew: ActiveEewState | null;
  selectedPref: PrefectureInfo;
  onSelectPref: (pref: PrefectureInfo) => void;
  nowMs: number;
  darkMode: boolean;
  prefPredictedMap: Record<string, number>;
  prefObservedMap: Record<string, number>;
}

interface RegionPreset {
  id: string;
  label: string;
  lon: number;
  lat: number;
  zoom: number;
}

const REGION_PRESETS: RegionPreset[] = [
  { id: 'all', label: '全国', lon: 137.2, lat: 37.9, zoom: 1.0 },
  { id: 'hokkaido', label: '北海道', lon: 142.6, lat: 43.3, zoom: 2.5 },
  { id: 'tohoku', label: '東北', lon: 140.7, lat: 38.9, zoom: 2.8 },
  { id: 'kanto', label: '関東', lon: 139.8, lat: 35.8, zoom: 4.5 },
  { id: 'chubu', label: '中部', lon: 137.4, lat: 36.2, zoom: 3.3 },
  { id: 'kinki', label: '近畿', lon: 135.5, lat: 34.7, zoom: 4.3 },
  { id: 'chugoku', label: '中四国', lon: 133.2, lat: 34.1, zoom: 3.5 },
  { id: 'kyushu', label: '九州', lon: 130.9, lat: 32.6, zoom: 3.5 },
  { id: 'okinawa', label: '沖縄', lon: 127.3, lat: 26.2, zoom: 3.8 },
];

const PREF_BY_ID = new Map(JAPAN_PREFECTURES.map((p) => [p.id, p]));

function shindoToMapFill(shindo: number, darkMode: boolean): string {
  if (shindo >= 6.0) return darkMode ? 'rgba(147, 51, 234, 0.58)' : 'rgba(147, 51, 234, 0.42)';
  if (shindo >= 5.5) return darkMode ? 'rgba(190, 18, 60, 0.55)' : 'rgba(225, 29, 72, 0.40)';
  if (shindo >= 4.5) return darkMode ? 'rgba(220, 38, 38, 0.52)' : 'rgba(239, 68, 68, 0.36)';
  if (shindo >= 3.5) return darkMode ? 'rgba(245, 158, 11, 0.45)' : 'rgba(250, 204, 21, 0.44)';
  if (shindo >= 2.5) return darkMode ? 'rgba(14, 165, 233, 0.38)' : 'rgba(56, 189, 248, 0.32)';
  if (shindo >= 1.5) return darkMode ? 'rgba(16, 185, 129, 0.30)' : 'rgba(52, 211, 153, 0.25)';
  if (shindo >= 0.5) return darkMode ? 'rgba(100, 116, 139, 0.25)' : 'rgba(148, 163, 184, 0.22)';
  return '';
}

function shindoToCssColor(shindo: number): string {
  const ratio = Math.max(0, Math.min(1, (shindo + 3.0) / 10.0));
  if (ratio < 0.14) return '#0000CD';
  if (ratio < 0.34) return '#0099FF';
  if (ratio < 0.52) return '#10B981';
  if (ratio < 0.70) return '#EAB308';
  if (ratio < 0.82) return '#F97316';
  if (ratio < 0.92) return '#EF4444';
  return '#C026D3';
}

function geodesicCirclePoints(
  centerLat: number,
  centerLon: number,
  radiusKm: number,
  steps = 72
): Array<[number, number]> {
  if (radiusKm <= 0.5) return [];
  const pts: Array<[number, number]> = [];
  const latDegPerKm = 1 / 111.32;
  const lonDegPerKm = 1 / (111.32 * Math.max(0.2, Math.cos((centerLat * Math.PI) / 180)));
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * Math.PI * 2;
    pts.push([
      centerLon + Math.cos(theta) * radiusKm * lonDegPerKm,
      centerLat + Math.sin(theta) * radiusKm * latDegPerKm,
    ]);
  }
  return pts;
}

export const JapanSeismicMap: React.FC<JapanSeismicMapProps> = ({
  kmoniFrame,
  layer,
  onLayerChange,
  activeEew,
  selectedPref,
  onSelectPref,
  nowMs,
  darkMode,
  prefPredictedMap,
  prefObservedMap,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [size, setSize] = useState({ width: 540, height: 640 });
  const [view, setView] = useState<{ lon: number; lat: number; zoom: number }>({
    lon: 137.2,
    lat: 37.9,
    zoom: 1.0,
  });
  const [showStations, setShowStations] = useState(true);
  const [showPrefBorders, setShowPrefBorders] = useState(true);
  const [showWaves, setShowWaves] = useState(true);
  const [hoveredPref, setHoveredPref] = useState<PrefectureInfo | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number } | null>(null);

  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    startLon: number;
    startLat: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, startLon: 137.2, startLat: 37.9 });

  // Measure container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, Math.floor(entry.contentRect.width));
        const h = Math.max(300, Math.floor(entry.contentRect.height));
        setSize({ width: w, height: h });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Build D3 equirectangular projection tuned specifically to Japan
  const projection = useMemo(() => {
    const baseScale = Math.min(size.width / 0.34, size.height / 0.31);
    return geoEquirectangular()
      .center([view.lon, view.lat])
      .scale(baseScale * view.zoom)
      .translate([size.width * 0.5, size.height * 0.5]);
  }, [size.width, size.height, view.lon, view.lat, view.zoom]);

  // Okinawa inset projection (bottom-right)
  const insetConfig = useMemo(() => {
    const boxW = Math.min(138, Math.max(106, Math.round(size.width * 0.24)));
    const boxH = Math.round(boxW * 0.82);
    const x = size.width - boxW - 10;
    const y = size.height - boxH - 10;
    const proj = geoEquirectangular()
      .center([127.0, 26.1])
      .scale(boxW * 10.5)
      .translate([x + boxW * 0.5, y + boxH * 0.5]);
    return { x, y, w: boxW, h: boxH, proj };
  }, [size.width, size.height]);

  const showOkinawaInset = view.zoom < 2.1 && view.lat > 31;

  // Nearest live station to epicenter
  const nearestEpicenterStation = useMemo<KmoniStationPoint | null>(() => {
    if (!activeEew || !kmoniFrame?.stations?.length) return null;
    let best: KmoniStationPoint | null = null;
    let bestDist = Infinity;
    for (const st of kmoniFrame.stations) {
      const d = (st.lat - activeEew.lat) ** 2 + (st.lon - activeEew.lon) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return best;
  }, [activeEew, kmoniFrame]);

  // Render high-DPI canvas at 60fps when waves are active, or immediately on state change
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.floor(size.width * dpr);
      const targetH = Math.floor(size.height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Ocean bathymetry backdrop
      const oceanGrad = ctx.createLinearGradient(0, 0, size.width, size.height);
      if (darkMode) {
        oceanGrad.addColorStop(0, '#07111E');
        oceanGrad.addColorStop(0.55, '#0B192C');
        oceanGrad.addColorStop(1, '#081424');
      } else {
        oceanGrad.addColorStop(0, '#D7E7F7');
        oceanGrad.addColorStop(0.55, '#C4DCF2');
        oceanGrad.addColorStop(1, '#B3D1EE');
      }
      ctx.fillStyle = oceanGrad;
      ctx.fillRect(0, 0, size.width, size.height);

      // 2. Subtle Lat/Lon Graticule Grid (Japan domain 22..48N, 122..150E)
      ctx.lineWidth = 0.6;
      ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.12)' : 'rgba(51, 65, 85, 0.12)';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.fillStyle = darkMode ? 'rgba(148, 163, 184, 0.45)' : 'rgba(51, 65, 85, 0.48)';

      const stepDeg = view.zoom >= 3.2 ? 1 : 2;
      for (let lon = 122; lon <= 150; lon += stepDeg) {
        const top = projection([lon, 48]);
        const bot = projection([lon, 22]);
        if (!top || !bot) continue;
        ctx.beginPath();
        ctx.moveTo(top[0], top[1]);
        ctx.lineTo(bot[0], bot[1]);
        ctx.stroke();
        if (top[0] > 32 && top[0] < size.width - 30) {
          ctx.fillText(`${lon}°E`, top[0] + 3, size.height - 8);
        }
      }
      for (let lat = 24; lat <= 46; lat += stepDeg) {
        const left = projection([122, lat]);
        const right = projection([150, lat]);
        if (!left || !right) continue;
        ctx.beginPath();
        ctx.moveTo(left[0], left[1]);
        ctx.lineTo(right[0], right[1]);
        ctx.stroke();
        if (left[1] > 24 && left[1] < size.height - 22) {
          ctx.fillText(`${lat}°N`, size.width - 34, left[1] - 3);
        }
      }

      // 3. Draw Japan 47 Prefectures (Coastline shadow + land + Shindo tint + borders)
      const pathGen = geoPath(projection, ctx);

      // Coastal drop shadow pass
      ctx.save();
      ctx.shadowColor = darkMode ? 'rgba(0, 0, 0, 0.55)' : 'rgba(15, 23, 42, 0.18)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetX = 1;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = darkMode ? '#182436' : '#F8FAFC';
      for (const feature of japanHigh.features) {
        ctx.beginPath();
        pathGen(feature as GeoJSON.Feature);
        ctx.fill();
      }
      ctx.restore();

      // Individual Prefecture fills & Shindo choropleth
      for (const feature of japanHigh.features) {
        const prefId = String(feature.id || '');
        const predShindo = prefPredictedMap[prefId] || 0;
        const obsShindo = prefObservedMap[prefId] || 0;
        const displayShindo = Math.max(predShindo, obsShindo);
        const tint = displayShindo >= 0.5 ? shindoToMapFill(displayShindo, darkMode) : '';

        ctx.beginPath();
        pathGen(feature as GeoJSON.Feature);
        ctx.fillStyle = darkMode ? '#1E293B' : '#FFFFFF';
        ctx.fill();

        if (tint) {
          ctx.fillStyle = tint;
          ctx.fill();
        }

        const isHovered = hoveredPref?.id === prefId;
        const isSelected = selectedPref.id === prefId;

        if (isHovered) {
          ctx.fillStyle = darkMode ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.12)';
          ctx.fill();
        }

        if (showPrefBorders) {
          ctx.lineWidth = isSelected ? 1.4 : isHovered ? 1.2 : 0.65;
          ctx.strokeStyle = isSelected
            ? '#0284C7'
            : isHovered
            ? darkMode
              ? '#38BDF8'
              : '#0369A1'
            : darkMode
            ? 'rgba(148, 163, 184, 0.34)'
            : 'rgba(100, 116, 139, 0.45)';
          ctx.stroke();
        } else {
          ctx.lineWidth = 0.6;
          ctx.strokeStyle = darkMode ? 'rgba(148, 163, 184, 0.25)' : 'rgba(100, 116, 139, 0.35)';
          ctx.stroke();
        }
      }

      // Compute P/S wave radii if EEW active
      const elapsedSec = activeEew ? Math.max(0, (nowMs - activeEew.originTimeMs) / 1000) : 0;
      let pRadiusKm = 0;
      let sRadiusKm = 0;
      if (activeEew) {
        const vp = 5.85 + 0.0115 * Math.min(activeEew.depth, 130);
        const vs = vp / 1.73;
        const pTotalDist = vp * elapsedSec;
        const sTotalDist = vs * elapsedSec;
        pRadiusKm = pTotalDist > activeEew.depth ? Math.sqrt(pTotalDist ** 2 - activeEew.depth ** 2) : 0;
        sRadiusKm = sTotalDist > activeEew.depth ? Math.sqrt(sTotalDist ** 2 - activeEew.depth ** 2) : 0;
      }

      // 4. Live Kyoshin Monitor Station Dots
      if (showStations && kmoniFrame?.stations) {
        const baseDotR = Math.min(3.4, 1.5 + view.zoom * 0.35);
        const quietStations: KmoniStationPoint[] = [];
        const activeStations: Array<{ st: KmoniStationPoint; simShindo: number }> = [];

        for (const st of kmoniFrame.stations) {
          if (st.lat < 29.5 && showOkinawaInset) continue; // Drawn inside inset

          let simShindo = st.shindo;
          // In replay/drill mode, synthesize realistic S-wave station excitation on top of real grid
          if (activeEew && activeEew.mode !== 'live' && sRadiusKm > 0) {
            const distKm = haversineKm(activeEew.lat, activeEew.lon, st.lat, st.lon);
            if (distKm <= sRadiusKm) {
              const pref = PREF_BY_ID.get(st.prefId);
              const pred = estimatePredictedShindo(activeEew.magnitude, activeEew.depth, distKm, pref?.arv || 1.4);
              const decay = Math.max(0.25, 1 - (sRadiusKm - distKm) / 450);
              const waveEst = pred * decay;
              if (waveEst > simShindo) simShindo = waveEst;
            } else if (distKm <= pRadiusKm) {
              const pEst = Math.max(0.1, estimatePredictedShindo(activeEew.magnitude, activeEew.depth, distKm, 1.3) * 0.35);
              if (pEst > simShindo) simShindo = pEst;
            }
          }

          if (simShindo >= 0.4) {
            activeStations.push({ st, simShindo });
          } else {
            quietStations.push(st);
          }
        }

        // Draw quiet stations first
        ctx.lineWidth = 0.45;
        ctx.strokeStyle = darkMode ? 'rgba(15, 23, 42, 0.8)' : 'rgba(15, 23, 42, 0.45)';
        for (const st of quietStations) {
          const pt = projection([st.lon, st.lat]);
          if (!pt || pt[0] < -8 || pt[0] > size.width + 8 || pt[1] < -8 || pt[1] > size.height + 8) continue;
          ctx.fillStyle = `rgb(${st.r},${st.g},${st.b})`;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], baseDotR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Draw elevated stations on top
        activeStations.sort((a, b) => a.simShindo - b.simShindo);
        for (const { st, simShindo } of activeStations) {
          const pt = projection([st.lon, st.lat]);
          if (!pt || pt[0] < -12 || pt[0] > size.width + 12 || pt[1] < -12 || pt[1] > size.height + 12) continue;
          const r = baseDotR + Math.min(3.5, simShindo * 0.52);
          ctx.fillStyle = activeEew && activeEew.mode !== 'live' ? shindoToCssColor(simShindo) : `rgb(${st.r},${st.g},${st.b})`;
          ctx.beginPath();
          ctx.arc(pt[0], pt[1], r, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 0.85;
          ctx.strokeStyle = darkMode ? '#0F172A' : '#1E293B';
          ctx.stroke();
        }
      }

      // 5. Geodesic P-Wave, S-Wave, Epicenter, and Target Crosshair
      if (activeEew) {
        const epiPt = projection([activeEew.lon, activeEew.lat]);
        const targetPt = projection([selectedPref.lon, selectedPref.lat]);

        // Geodesic dashed connector to selected prefecture
        if (epiPt && targetPt && !(selectedPref.id === 'JP-47' && showOkinawaInset)) {
          ctx.save();
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1.1;
          ctx.strokeStyle = darkMode ? 'rgba(56, 189, 248, 0.55)' : 'rgba(2, 132, 199, 0.55)';
          ctx.beginPath();
          ctx.moveTo(epiPt[0], epiPt[1]);
          ctx.lineTo(targetPt[0], targetPt[1]);
          ctx.stroke();
          ctx.restore();
        }

        // P-wave and S-wave circles
        if (showWaves && elapsedSec < 360) {
          // S-wave fill & stroke
          if (sRadiusKm > 0.5) {
            const sPts = geodesicCirclePoints(activeEew.lat, activeEew.lon, sRadiusKm, 84);
            ctx.beginPath();
            sPts.forEach(([lon, lat], idx) => {
              const p = projection([lon, lat]);
              if (!p) return;
              if (idx === 0) ctx.moveTo(p[0], p[1]);
              else ctx.lineTo(p[0], p[1]);
            });
            ctx.closePath();
            ctx.fillStyle = 'rgba(220, 38, 38, 0.08)';
            ctx.fill();
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = '#DC2626';
            ctx.stroke();

            // S-wave label
            const sTop = projection([
              activeEew.lon,
              activeEew.lat + sRadiusKm / 111.32,
            ]);
            if (sTop && sTop[1] > 28 && sTop[1] < size.height - 20) {
              ctx.font = 'bold 10px "JetBrains Mono", sans-serif';
              ctx.fillStyle = '#DC2626';
              ctx.fillText('S波', sTop[0] + 4, sTop[1] - 4);
            }
          }

          // P-wave stroke
          if (pRadiusKm > 0.5) {
            const pPts = geodesicCirclePoints(activeEew.lat, activeEew.lon, pRadiusKm, 84);
            ctx.beginPath();
            pPts.forEach(([lon, lat], idx) => {
              const p = projection([lon, lat]);
              if (!p) return;
              if (idx === 0) ctx.moveTo(p[0], p[1]);
              else ctx.lineTo(p[0], p[1]);
            });
            ctx.closePath();
            ctx.lineWidth = 1.8;
            ctx.strokeStyle = '#0284C7';
            ctx.stroke();

            const pTop = projection([
              activeEew.lon,
              activeEew.lat + pRadiusKm / 111.32,
            ]);
            if (pTop && pTop[1] > 28 && pTop[1] < size.height - 20) {
              ctx.font = 'bold 10px "JetBrains Mono", sans-serif';
              ctx.fillStyle = darkMode ? '#38BDF8' : '#0284C7';
              ctx.fillText('P波', pTop[0] + 4, pTop[1] - 4);
            }
          }
        }

        // Epicenter X marker with subtle pulse halo
        if (epiPt) {
          const pulsePhase = (nowMs % 1400) / 1400;
          ctx.beginPath();
          ctx.arc(epiPt[0], epiPt[1], 7 + pulsePhase * 16, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(220, 38, 38, ${0.75 * (1 - pulsePhase)})`;
          ctx.lineWidth = 2;
          ctx.stroke();

          const arm = 7;
          ctx.lineCap = 'round';
          // White outer halo for X
          ctx.lineWidth = 5;
          ctx.strokeStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.moveTo(epiPt[0] - arm, epiPt[1] - arm);
          ctx.lineTo(epiPt[0] + arm, epiPt[1] + arm);
          ctx.moveTo(epiPt[0] + arm, epiPt[1] - arm);
          ctx.lineTo(epiPt[0] - arm, epiPt[1] + arm);
          ctx.stroke();

          // Red X
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = '#DC2626';
          ctx.beginPath();
          ctx.moveTo(epiPt[0] - arm, epiPt[1] - arm);
          ctx.lineTo(epiPt[0] + arm, epiPt[1] + arm);
          ctx.moveTo(epiPt[0] + arm, epiPt[1] - arm);
          ctx.lineTo(epiPt[0] - arm, epiPt[1] + arm);
          ctx.stroke();
        }
      }

      // 6. Selected Observation Target Pin
      const selPt = projection([selectedPref.lon, selectedPref.lat]);
      if (selPt && !(selectedPref.id === 'JP-47' && showOkinawaInset)) {
        ctx.save();
        ctx.strokeStyle = darkMode ? '#38BDF8' : '#0284C7';
        ctx.fillStyle = '#FFFFFF';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(selPt[0], selPt[1], 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(selPt[0] - 9, selPt[1]);
        ctx.lineTo(selPt[0] - 4, selPt[1]);
        ctx.moveTo(selPt[0] + 4, selPt[1]);
        ctx.lineTo(selPt[0] + 9, selPt[1]);
        ctx.moveTo(selPt[0], selPt[1] - 9);
        ctx.lineTo(selPt[0], selPt[1] - 4);
        ctx.moveTo(selPt[0], selPt[1] + 4);
        ctx.lineTo(selPt[0], selPt[1] + 9);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Smart Prefecture Labels when zoomed in
      if (view.zoom >= 2.2) {
        ctx.font = '600 11px "Noto Sans JP", sans-serif';
        ctx.textAlign = 'center';
        for (const pref of JAPAN_PREFECTURES) {
          if (pref.id === 'JP-47' && showOkinawaInset) continue;
          const pt = projection([pref.lon, pref.lat]);
          if (!pt || pt[0] < 20 || pt[0] > size.width - 20 || pt[1] < 20 || pt[1] > size.height - 20) continue;
          const label = pref.nameJa.replace(/[県府都]$/, '');
          ctx.lineWidth = 3;
          ctx.strokeStyle = darkMode ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.9)';
          ctx.strokeText(label, pt[0], pt[1] - 7);
          ctx.fillStyle = darkMode ? '#E2E8F0' : '#0F172A';
          ctx.fillText(label, pt[0], pt[1] - 7);
        }
        ctx.textAlign = 'left';
      }

      // 8. Okinawa Inset Box (bottom-right when viewing mainland Japan)
      if (showOkinawaInset) {
        const { x, y, w, h, proj } = insetConfig;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.fillStyle = darkMode ? '#091526' : '#C7DFF4';
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = darkMode ? '#334155' : '#64748B';
        ctx.stroke();
        ctx.clip();

        const insetPath = geoPath(proj, ctx);
        const okiFeature = japanHigh.features.find((f) => f.id === 'JP-47');
        if (okiFeature) {
          const okiShindo = Math.max(prefPredictedMap['JP-47'] || 0, prefObservedMap['JP-47'] || 0);
          ctx.beginPath();
          insetPath(okiFeature as GeoJSON.Feature);
          ctx.fillStyle = darkMode ? '#1E293B' : '#FFFFFF';
          ctx.fill();
          if (okiShindo >= 0.5) {
            ctx.fillStyle = shindoToMapFill(okiShindo, darkMode);
            ctx.fill();
          }
          ctx.lineWidth = selectedPref.id === 'JP-47' ? 1.4 : 0.7;
          ctx.strokeStyle = selectedPref.id === 'JP-47' ? '#0284C7' : darkMode ? '#64748B' : '#475569';
          ctx.stroke();
        }

        if (showStations && kmoniFrame?.stations) {
          for (const st of kmoniFrame.stations) {
            if (st.lat >= 29.5) continue;
            const pt = proj([st.lon, st.lat]);
            if (!pt) continue;
            ctx.fillStyle = `rgb(${st.r},${st.g},${st.b})`;
            ctx.beginPath();
            ctx.arc(pt[0], pt[1], 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.font = '600 10px "Noto Sans JP", sans-serif';
        ctx.fillStyle = darkMode ? '#CBD5E1' : '#1E293B';
        ctx.fillText('沖縄県', x + 6, y + 14);
        ctx.restore();
      }

      ctx.restore();

      if (activeEew && showWaves) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    size,
    projection,
    insetConfig,
    showOkinawaInset,
    kmoniFrame,
    activeEew,
    selectedPref,
    hoveredPref,
    showStations,
    showPrefBorders,
    showWaves,
    darkMode,
    prefPredictedMap,
    prefObservedMap,
    nowMs,
    view.zoom,
  ]);

  // Mouse handlers (pan, wheel zoom, prefecture hover & click)
  const hitTestPrefecture = useCallback(
    (clientX: number, clientY: number): { pref: PrefectureInfo | null; coords: { lat: number; lon: number } | null } => {
      const canvas = canvasRef.current;
      if (!canvas) return { pref: null, coords: null };
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      // Check Okinawa inset first
      if (
        showOkinawaInset &&
        x >= insetConfig.x &&
        x <= insetConfig.x + insetConfig.w &&
        y >= insetConfig.y &&
        y <= insetConfig.y + insetConfig.h
      ) {
        const inv = insetConfig.proj.invert?.([x, y]);
        const oki = PREF_BY_ID.get('JP-47') || null;
        return {
          pref: oki,
          coords: inv ? { lon: inv[0], lat: inv[1] } : null,
        };
      }

      const inv = projection.invert?.([x, y]);
      if (!inv) return { pref: null, coords: null };
      const [lon, lat] = inv;

      for (const feature of japanHigh.features) {
        if (geoContains(feature as GeoJSON.Feature, [lon, lat])) {
          const pref = PREF_BY_ID.get(String(feature.id || '')) || null;
          return { pref, coords: { lat, lon } };
        }
      }
      return { pref: null, coords: { lat, lon } };
    },
    [projection, showOkinawaInset, insetConfig]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      startLon: view.lon,
      startLat: view.lat,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragRef.current.moved = true;
      }
      const degPerPx = 18 / (size.width * view.zoom);
      setView((v) => ({
        ...v,
        lon: Math.max(122, Math.min(148, dragRef.current.startLon - dx * degPerPx)),
        lat: Math.max(24, Math.min(46, dragRef.current.startLat + dy * degPerPx)),
      }));
      return;
    }

    const { pref, coords } = hitTestPrefecture(e.clientX, e.clientY);
    setHoveredPref(pref);
    setCursorCoords(coords);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasMoved) {
      const { pref } = hitTestPrefecture(e.clientX, e.clientY);
      if (pref) {
        onSelectPref(pref);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    setView((v) => ({
      ...v,
      zoom: Math.max(0.85, Math.min(10, Math.round(v.zoom * factor * 100) / 100)),
    }));
  };

  const hoveredTelemetry = useMemo(() => {
    if (!hoveredPref) return null;
    const live = kmoniFrame?.prefLiveMax[hoveredPref.id];
    const pred = prefPredictedMap[hoveredPref.id] || 0;
    let sRemSec: number | null = null;
    if (activeEew) {
      const dist = haversineKm(activeEew.lat, activeEew.lon, hoveredPref.lat, hoveredPref.lon);
      const { sSec } = estimateTravelTimes(dist, activeEew.depth);
      const elapsed = Math.max(0, (nowMs - activeEew.originTimeMs) / 1000);
      sRemSec = Math.max(0, Math.ceil(sSec - elapsed));
    }
    return { live, pred, sRemSec };
  }, [hoveredPref, kmoniFrame, prefPredictedMap, activeEew, nowMs]);

  const topStations = kmoniFrame?.topStations || [];

  return (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-sm overflow-hidden select-none">
      {/* Classic EqWatch Map Toolbar */}
      <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onLayerChange('jma_s')}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layer === 'jma_s'
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="リアルタイム震度 (地表)"
          >
            震度
          </button>
          <button
            type="button"
            onClick={() => onLayerChange('acmap_s')}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layer === 'acmap_s'
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="地表最大加速度 (PGA gal)"
          >
            加速度
          </button>
          <button
            type="button"
            onClick={() => onLayerChange('jma_b')}
            className={`px-2.5 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              layer === 'jma_b'
                ? 'bg-sky-600 text-white border-sky-700'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
            title="地中震度 (ボアホール)"
          >
            地中
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowStations((s) => !s)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showStations
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
            }`}
            title="観測点表示切替"
          >
            <Radio className="w-3 h-3" />
            <span>観測点</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPrefBorders((s) => !s)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showPrefBorders
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
            }`}
            title="都道府県境表示"
          >
            <Layers className="w-3 h-3" />
            <span>県境</span>
          </button>
          <button
            type="button"
            onClick={() => setShowWaves((s) => !s)}
            className={`inline-flex items-center gap-1 px-2 py-1 text-xs rounded border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              showWaves
                ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-600'
            }`}
            title="P波/S波円表示"
          >
            <Crosshair className="w-3 h-3" />
            <span>P/S波</span>
          </button>

          <div className="h-4 w-px bg-slate-300 dark:bg-slate-600 mx-0.5" />

          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, zoom: Math.min(10, Math.round(v.zoom * 1.35 * 100) / 100) }))}
            className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            title="拡大"
            aria-label="拡大"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.85, Math.round((v.zoom / 1.35) * 100) / 100) }))}
            className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            title="縮小"
            aria-label="縮小"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setView({ lon: 137.2, lat: 37.9, zoom: 1.0 })}
            className="p-1.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
            title="日本全域に戻す"
            aria-label="日本全域に戻す"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Japan Region Quick Jump Strip */}
      <div className="flex items-center gap-1 px-2 py-1 bg-slate-50 dark:bg-slate-900/90 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {REGION_PRESETS.map((r) => {
          const active = Math.abs(view.lon - r.lon) < 0.4 && Math.abs(view.zoom - r.zoom) < 0.35;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setView({ lon: r.lon, lat: r.lat, zoom: r.zoom })}
              className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800'
              }`}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {/* Main Map Stage */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={() => {
            dragRef.current.active = false;
            setHoveredPref(null);
            setCursorCoords(null);
          }}
          onWheel={handleWheel}
          className="w-full h-full block cursor-crosshair touch-none"
        />

        {/* Top-Left HUD: Layer Title + Top 8 Live Stations (matching EqWatch video!) */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-col gap-1.5 max-w-[196px]">
          <div className="bg-slate-900/82 backdrop-blur-xs text-white px-2.5 py-1.5 rounded-sm border border-slate-700/80 shadow-sm">
            <div className="text-[11px] font-semibold tracking-wide text-amber-300 leading-tight">
              {layer === 'jma_s'
                ? 'リアルタイム震度 (地表)'
                : layer === 'acmap_s'
                ? '地表最大加速度 (gal)'
                : 'リアルタイム震度 (地中)'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-200 mt-0.5">
              {kmoniFrame?.jstDisplay || '--/--/-- --:--:--'}
            </div>
          </div>

          <div className="bg-slate-900/80 backdrop-blur-xs text-white px-2.5 py-1.5 rounded-sm border border-slate-700/80 shadow-sm">
            <div className="text-[10px] font-semibold text-amber-300 border-b border-slate-700 pb-0.5 mb-1">
              端末観測 - 上位8点
            </div>
            <div className="flex flex-col gap-0.5">
              {topStations.length === 0 ? (
                <div className="text-[10px] text-slate-400 font-mono">データ取得中...</div>
              ) : (
                topStations.map((st, idx) => {
                  const valText =
                    layer === 'acmap_s' ? `${st.pga.toFixed(2)}` : `${st.shindo.toFixed(1)}`;
                  return (
                    <div
                      key={`${st.x}-${st.y}-${idx}`}
                      className="flex items-center justify-between gap-2 text-[11px] leading-tight"
                    >
                      <span className="truncate text-slate-200">
                        {st.prefName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono tabular-nums text-slate-100">
                          {valText}
                        </span>
                        <span
                          className="w-1.5 h-3 rounded-[1px]"
                          style={{ backgroundColor: `rgb(${st.r},${st.g},${st.b})` }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Top-Right Hover Probe HUD */}
        <div className="pointer-events-none absolute top-2.5 right-2.5 flex flex-col items-end gap-1.5">
          {hoveredPref && hoveredTelemetry ? (
            <div className="bg-slate-900/88 backdrop-blur-xs text-white px-2.5 py-1.5 rounded-sm border border-slate-700 shadow-sm text-right">
              <div className="text-xs font-semibold text-sky-300">
                {hoveredPref.nameJa}
                <span className="text-[10px] font-normal text-slate-400 ml-1">
                  クリックで観測点に設定
                </span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-200 mt-0.5">
                現在:{' '}
                {hoveredTelemetry.live
                  ? layer === 'acmap_s'
                    ? `${hoveredTelemetry.live.pga.toFixed(2)} gal`
                    : `震度 ${hoveredTelemetry.live.shindo.toFixed(1)}`
                  : '--'}
                {activeEew && (
                  <>
                    {' '}
                    / 予想:{' '}
                    <span className="text-amber-300 font-semibold">
                      {shindoNumToJmaLabel(hoveredTelemetry.pred)} ({hoveredTelemetry.pred.toFixed(1)})
                    </span>
                  </>
                )}
              </div>
              {activeEew && hoveredTelemetry.sRemSec !== null && (
                <div className="text-[10px] font-mono tabular-nums text-slate-300">
                  S波到達まで:{' '}
                  <span className={hoveredTelemetry.sRemSec === 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {hoveredTelemetry.sRemSec === 0 ? '到達済み' : `${hoveredTelemetry.sRemSec}秒`}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-slate-900/72 text-slate-200 px-2 py-1 rounded-sm border border-slate-700/70 text-[10px] font-mono tabular-nums flex items-center gap-1.5">
              <LocateFixed className="w-3 h-3 text-sky-400" />
              <span>観測点: {selectedPref.nameJa}</span>
            </div>
          )}

          {cursorCoords && (
            <div className="bg-slate-900/70 text-slate-300 px-2 py-0.5 rounded-sm text-[10px] font-mono tabular-nums">
              {cursorCoords.lat.toFixed(2)}°N {cursorCoords.lon.toFixed(2)}°E
            </div>
          )}
        </div>

        {/* Bottom-Left Scale Legend & Nearest Station Box */}
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex flex-col gap-1.5">
          {activeEew && nearestEpicenterStation && (
            <div className="bg-slate-900/82 text-white px-2.5 py-1.5 rounded-sm border border-slate-700/80 shadow-sm max-w-[190px]">
              <div className="text-[10px] font-semibold text-emerald-400">
                震源地の現在観測点
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] mt-0.5">
                <span className="text-slate-200 truncate">{nearestEpicenterStation.prefName}</span>
                <span className="font-mono tabular-nums text-amber-300">
                  {layer === 'acmap_s'
                    ? `${nearestEpicenterStation.pga.toFixed(2)} gal`
                    : `${nearestEpicenterStation.shindo.toFixed(1)}`}
                </span>
              </div>
            </div>
          )}

          <div className="bg-slate-900/80 backdrop-blur-xs text-white px-2 py-1.5 rounded-sm border border-slate-700/80 shadow-sm">
            <div
              className="w-36 h-2 rounded-[1px]"
              style={{
                background:
                  'linear-gradient(to right, #00008B, #0000CD, #0099FF, #00E676, #FFEB3B, #FF9800, #F44336, #B71C1C, #C026D3)',
              }}
            />
            <div className="flex justify-between text-[9px] font-mono tabular-nums text-slate-300 mt-0.5">
              {layer === 'acmap_s' ? (
                <>
                  <span>0.01</span>
                  <span>1</span>
                  <span>10</span>
                  <span>100</span>
                  <span>1000 gal</span>
                </>
              ) : (
                <>
                  <span>-3</span>
                  <span>0</span>
                  <span>2</span>
                  <span>4</span>
                  <span>5</span>
                  <span>7</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Map Telemetry Footer (matching K:0 T:0.185 E:0 in video) */}
      <div className="flex items-center justify-between px-2.5 py-1 bg-slate-100 dark:bg-slate-800 border-t border-slate-300 dark:border-slate-700 text-[11px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
        <div className="flex items-center gap-3">
          <span>
            K:{kmoniFrame?.stationCount ?? 0}
          </span>
          <span>
            T:{kmoniFrame ? kmoniFrame.lagSec.toFixed(2) : '0.00'}s
          </span>
          <span>
            Z:{view.zoom.toFixed(1)}x
          </span>
        </div>
        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
          NIED 強震モニタ · 日本全国47都道府県
        </div>
      </div>
    </div>
  );
};
