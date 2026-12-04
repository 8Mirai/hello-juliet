import React, { useState, useEffect, useRef } from 'react';
import { BodyMeasurements, GarmentItem, HistoryEntry } from '../../types';
import { StorageService } from '../../services/storage';
import { MirrorCalibration, SmartMirror3D } from '../3d/SmartMirror3D';
import { estimateFit } from '../../utils/measurements';
import {
  Sparkles,
  Camera,
  Maximize2,
  Minimize2,
  Play,
  Square,
  Layers,
  Info,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';

import { TrackingStatus } from '../../services/poseDetection';

// Props
interface MirrorTabProps {
  garments: GarmentItem[];
  activeGarment: GarmentItem | null;
  measurements: BodyMeasurements;
  onSelectGarment: (garment: GarmentItem) => void;
  onHistoryLogged: (entry: HistoryEntry) => void;
  onExitToDashboard: () => void;
}

export const MirrorTab: React.FC<MirrorTabProps> = ({
  garments,
  activeGarment,
  measurements,
  onSelectGarment,
  onHistoryLogged,
  onExitToDashboard,
}) => {
  const selected = activeGarment || (garments.length > 0 ? garments[0] : null);

  // Mirror Operating State
  const [isMirrorActive, setIsMirrorActive] = useState<boolean>(true);
  const [mirrorMode, setMirrorMode] = useState<'virtual_studio' | 'camera_live'>('virtual_studio');
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isCameraStarting, setIsCameraStarting] = useState<boolean>(false);
  const [trackingStatus, setTrackingStatus] = useState<TrackingStatus>('camera_off');
  const [trackingConfidence, setTrackingConfidence] = useState<number>(0);

  // Visual Controls
  const [viewAngle, setViewAngle] = useState<'front' | 'three_quarter' | 'side' | 'full'>('front');
  const [showFitLandmarks, setShowFitLandmarks] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const mirrorWrapperRef = useRef<HTMLDivElement>(null);

  // Live Fit Calibration (Presentation Safety Net)
  const [calibration, setCalibration] = useState<MirrorCalibration>({
    verticalOffset: 0,
    scaleMultiplier: 1,
    flipOrientation180: false,
  });

  const handleResetCalibration = () => {
    setCalibration({
      verticalOffset: 0,
      scaleMultiplier: 1,
      flipOrientation180: false,
    });
  };

  // Try-on Session Log Feedback
  const [snapshotSuccessToast, setSnapshotSuccessToast] = useState<string | null>(null);

  // Digital Mirror Clock
  const [clockTime, setClockTime] = useState<string>('');
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setClockTime(
        now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fit estimation calculation
  const fitAnalysis = selected
    ? estimateFit(measurements, selected.category, selected.size)
    : null;

  const webcamStreamRef = useRef<MediaStream | null>(null);

  // Cleanup webcam stream when mode changes or unmounts
  const stopWebcamStream = () => {
    const activeStream = webcamStreamRef.current;
    if (activeStream) {
      activeStream.getTracks().forEach((track) => track.stop());
      webcamStreamRef.current = null;
      setWebcamStream(null);
    }
  };

  useEffect(() => {
    return () => {
      stopWebcamStream();
    };
  }, []);

  // Activate Camera with explicit permission handling
  const handleStartCamera = async () => {
    setIsCameraStarting(true);
    setCameraError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Webcam access is not supported by your browser.');
      setIsCameraStarting(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      webcamStreamRef.current = stream;
      setWebcamStream(stream);
      setMirrorMode('camera_live');
      setIsCameraStarting(false);
    } catch (err: any) {
      console.warn('Camera permission denied or failed:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setCameraError('Camera permission was denied. You can continue with the Virtual Studio Twin mode without camera access.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setCameraError('No video camera device was detected on your computer.');
      } else {
        setCameraError('Could not start video stream. Check browser camera permissions.');
      }
      setMirrorMode('virtual_studio');
      setIsCameraStarting(false);
    }
  };

  const handleStopMirror = () => {
    setIsMirrorActive(false);
    stopWebcamStream();
  };

  const handleStartMirror = () => {
    setIsMirrorActive(true);
  };

  // Fullscreen toggle
  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      mirrorWrapperRef.current?.requestFullscreen?.().catch((err) => {
        console.warn('Fullscreen error:', err);
      });
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Snapshot Capture -> Logs History Entry
  const handleSnapshotCaptured = (dataUrl: string) => {
    if (!selected) return;

    const newHistoryEntry: HistoryEntry = {
      id: `history-${Date.now()}`,
      timestamp: new Date().toISOString(),
      garmentId: selected.id,
      garmentName: selected.name,
      garmentCategory: selected.category,
      brand: selected.brand,
      color: selected.currentColor,
      mirrorMode,
      fitAnalysisSummary: fitAnalysis
        ? `${fitAnalysis.verdict} (${fitAnalysis.fitScore}% match). ${fitAnalysis.notes[0] || ''}`
        : 'Virtual studio preview recorded.',
      garmentModelType: selected.modelType,
      imageUrl: selected.imageUrl,
      userMeasurementsSnapshot: {
        height: measurements.height,
        chest: measurements.chest,
        waist: measurements.waist,
        hips: measurements.hips,
        unit: measurements.unit,
      },
      snapshotThumbnail: dataUrl,
    };

    StorageService.addHistoryEntry(newHistoryEntry);
    onHistoryLogged(newHistoryEntry);
    setSnapshotSuccessToast(`Snapshot captured! Logged to My Wardrobe / History.`);
    setTimeout(() => setSnapshotSuccessToast(null), 4000);
  };

  const triggerSnapshot = () => {
    window.dispatchEvent(new CustomEvent('mirrora:capture-snapshot'));
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2 text-xs text-stone-500">
            <span className="font-semibold text-stone-700 uppercase tracking-wider">Section 05</span>
            <span aria-hidden="true">·</span>
            <span>Optical Virtual Interface</span>
          </div>
          <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
            MIRRORA Smart Virtual Mirror
          </h2>
          <p className="text-stone-600 text-sm mt-1 max-w-xl">
            Preview the selected garment in Virtual Studio mode or aligned automatically to your pose in live webcam view.
          </p>
        </div>

        {/* Garment Selector & Back to Wardrobe */}
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            onClick={onExitToDashboard}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-medium text-stone-700 transition-colors shadow-xs whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Wardrobe</span>
          </button>

          {selected && (
            <div className="flex items-center gap-3 p-1.5 pl-3 rounded-2xl bg-white border border-stone-200 shadow-xs">
              <div className="flex items-center gap-2">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-stone-300 shrink-0"
                  style={{ backgroundColor: selected.currentColor.hex }}
                />
                <span className="text-xs font-semibold text-stone-800 line-clamp-1 max-w-[160px]">
                  {selected.name}
                </span>
                <span className="text-[11px] font-mono text-stone-500 tabular-nums">
                  {selected.size}
                </span>
              </div>

              <select
                value={selected.id}
                onChange={(e) => {
                  const found = garments.find((g) => g.id === e.target.value);
                  if (found) onSelectGarment(found);
                }}
                className="text-xs py-1 px-2 rounded-xl bg-stone-100 border-none font-medium text-stone-700 cursor-pointer focus:outline-none"
                aria-label="Switch active mirror garment"
              >
                {garments.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Snapshot Confirmation Toast */}
      {snapshotSuccessToast && (
        <div className="p-3.5 rounded-xl bg-emerald-900 text-emerald-100 border border-emerald-700 flex items-center justify-between shadow-lg animate-in fade-in duration-200 text-xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-medium">{snapshotSuccessToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSnapshotSuccessToast(null)}
            className="text-emerald-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Camera Error Notice if any */}
      {cameraError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">{cameraError}</p>
            <p className="text-[11px] text-amber-700">
              The Virtual Studio Twin mode is fully interactive with proportional body adjustments and 360° controls.
            </p>
          </div>
        </div>
      )}

      {/* Main Smart Mirror Surface & Live Calibration Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div
          ref={mirrorWrapperRef}
          className="xl:col-span-9 relative w-full rounded-3xl overflow-hidden border-8 border-stone-900 bg-stone-950 shadow-2xl flex flex-col justify-between"
          style={{ minHeight: isFullscreen ? '100vh' : '620px' }}
        >
          {isMirrorActive ? (
            <>
              {/* Mirror 3D Canvas / Video Content */}
              <div className="absolute inset-0">
                <SmartMirror3D
                  garment={selected}
                  activeColor={
                    selected?.currentColor || {
                      name: 'Midnight Navy',
                      hex: '#1C2541',
                      finish: 'matte',
                    }
                  }
                  measurements={measurements}
                  mode={mirrorMode}
                  webcamStream={webcamStream}
                  showFitLandmarks={showFitLandmarks}
                  viewAngle={viewAngle}
                  calibration={calibration}
                  onSnapshotCaptured={handleSnapshotCaptured}
                  onTrackingStatusChange={(status, conf) => {
                    setTrackingStatus(status);
                    if (conf !== undefined) setTrackingConfidence(conf);
                  }}
                />
              </div>

            {/* Smart Mirror Ambient HUD Header */}
            <div className="relative z-20 p-6 flex flex-wrap items-center justify-between gap-4 pointer-events-none">
              <div className="flex items-center gap-3">
                <div
                  className={`w-3 h-3 rounded-full ${
                    mirrorMode === 'camera_live'
                      ? trackingStatus === 'body_detected'
                        ? 'bg-emerald-400 shadow-[0_0_10px_#34D399]'
                        : trackingStatus === 'tracking_lost'
                        ? 'bg-red-400'
                        : 'bg-amber-400'
                      : 'bg-emerald-400 shadow-[0_0_10px_#34D399]'
                  }`}
                />
                <div>
                  <h3 className="text-sm font-semibold text-white tracking-widest uppercase font-mono">
                    MIRRORA REFLECTION ENGINE
                  </h3>
                  <p className="text-[10px] text-stone-400 font-mono">
                    {clockTime} •{' '}
                    {mirrorMode === 'camera_live'
                      ? trackingStatus === 'initializing_ai'
                        ? 'Loading MediaPipe AI...'
                        : trackingStatus === 'body_detected'
                        ? `Body Detected (${trackingConfidence}%)`
                        : trackingStatus === 'tracking_lost'
                        ? 'Tracking Lost'
                        : 'Looking for Body...'
                      : 'Virtual Studio Twin Active'}
                  </p>
                </div>
              </div>

              {/* Mode indicator & Sizing score pill */}
              <div className="flex items-center gap-2 pointer-events-auto">
                {fitAnalysis && (
                  <div className="px-3 py-1.5 rounded-full bg-stone-900/85 border border-stone-700 text-stone-200 text-xs font-mono flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-indigo-400" />
                    <span>Fit Index: {fitAnalysis.fitScore}%</span>
                    <span className="text-[10px] text-stone-400 font-sans">
                      ({fitAnalysis.verdict})
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="p-2 rounded-full bg-stone-900/80 hover:bg-stone-800 text-stone-300 hover:text-white border border-stone-700 backdrop-blur-md transition-colors"
                  title="Toggle Fullscreen Mirror"
                  aria-label="Toggle Fullscreen"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Smart Mirror Bottom Control Dock (Zero Viewport Occlusion) */}
            <div className="relative z-20 p-6 flex flex-col sm:flex-row items-center justify-between gap-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent">
              {/* Left: Mode Switcher (Virtual Studio vs Live Camera) */}
              <div className="flex items-center gap-2 bg-stone-900/90 backdrop-blur-md p-1.5 rounded-2xl border border-stone-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    stopWebcamStream();
                    setMirrorMode('virtual_studio');
                  }}
                  className={`px-3 py-1.5 rounded-xl transition-all font-medium flex items-center gap-1.5 ${
                    mirrorMode === 'virtual_studio'
                      ? 'bg-stone-800 text-white shadow-xs font-semibold'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Virtual Studio Twin</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (mirrorMode !== 'camera_live') {
                      handleStartCamera();
                    }
                  }}
                  disabled={isCameraStarting}
                  className={`px-3 py-1.5 rounded-xl transition-all font-medium flex items-center gap-1.5 ${
                    mirrorMode === 'camera_live'
                      ? 'bg-indigo-600 text-white shadow-xs font-semibold'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isCameraStarting ? 'Connecting...' : 'Camera Live'}</span>
                </button>
              </div>

              {/* Center: Angle presets */}
              {mirrorMode === 'virtual_studio' && (
                <div className="flex items-center gap-1 bg-stone-900/80 backdrop-blur-md p-1 rounded-2xl border border-stone-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setViewAngle('front')}
                    className={`px-2.5 py-1 rounded-xl transition-all ${
                      viewAngle === 'front'
                        ? 'bg-stone-800 text-white font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    Front
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewAngle('three_quarter')}
                    className={`px-2.5 py-1 rounded-xl transition-all ${
                      viewAngle === 'three_quarter'
                        ? 'bg-stone-800 text-white font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    45° Angle
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewAngle('side')}
                    className={`px-2.5 py-1 rounded-xl transition-all ${
                      viewAngle === 'side'
                        ? 'bg-stone-800 text-white font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewAngle('full')}
                    className={`px-2.5 py-1 rounded-xl transition-all ${
                      viewAngle === 'full'
                        ? 'bg-stone-800 text-white font-semibold'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    Full Body
                  </button>
                </div>
              )}

              {/* Right: Actions (Snapshot & Landmark toggle & Stop) */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFitLandmarks(!showFitLandmarks)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-medium backdrop-blur-md transition-colors flex items-center gap-1.5 ${
                    showFitLandmarks
                      ? 'bg-indigo-950/80 border-indigo-700 text-indigo-300'
                      : 'bg-stone-900/80 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                  title="Toggle Anthropometric Fit Coordinate Lines"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{showFitLandmarks ? 'Fit Guides On' : 'Guides Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={triggerSnapshot}
                  className="px-3.5 py-1.5 rounded-xl bg-white text-stone-900 hover:bg-stone-100 text-xs font-semibold shadow-md transition-all flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Snapshot Try-On</span>
                </button>

                <button
                  type="button"
                  onClick={handleStopMirror}
                  className="p-2 rounded-xl bg-red-950/80 hover:bg-red-900 text-red-300 border border-red-800 text-xs transition-colors"
                  title="Pause / Standby Mirror"
                  aria-label="Pause Mirror"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              </div>
            </div>
          </>
        ) : (
          /* Standby Mirror Screen */
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-stone-300 space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-center text-stone-400 mb-2">
              <Sparkles className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-serif-luxury text-stone-100">
              Mirror Screen in Standby
            </h3>
            <p className="text-xs text-stone-400 max-w-md">
              The virtual mirror is paused to conserve GPU and battery resources. Activate to resume 3D garment fitting preview.
            </p>
            <button
              type="button"
              onClick={handleStartMirror}
              className="px-6 py-2.5 rounded-xl bg-white text-stone-950 text-xs font-semibold hover:bg-stone-200 transition-all shadow-md flex items-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume Virtual Mirror</span>
            </button>
          </div>
          )}
        </div>

        {/* Live Calibration Sidebar (Presentation Safety Net) */}
        <aside className="xl:col-span-3 rounded-2xl bg-white border border-stone-200 p-5 shadow-xs flex flex-col justify-between space-y-5">
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-stone-100 pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-stone-700" />
                <h3 className="text-sm font-semibold text-stone-900">
                  Fit Calibration
                </h3>
              </div>
              <button
                type="button"
                onClick={handleResetCalibration}
                className="text-[11px] font-medium text-stone-500 hover:text-stone-900 flex items-center gap-1 transition-colors"
                title="Reset alignment sliders to defaults"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* Slider 1: Vertical Offset */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="calVerticalOffset" className="font-medium text-stone-700">
                  Vertical Offset
                </label>
                <span className="font-mono text-stone-900 font-semibold tabular-nums">
                  {calibration.verticalOffset >= 0 ? '+' : ''}
                  {calibration.verticalOffset.toFixed(2)} m
                </span>
              </div>
              <input
                id="calVerticalOffset"
                type="range"
                min={-0.6}
                max={0.6}
                step={0.02}
                value={calibration.verticalOffset}
                onChange={(e) =>
                  setCalibration((prev) => ({
                    ...prev,
                    verticalOffset: parseFloat(e.target.value),
                  }))
                }
                className="w-full accent-stone-900 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-mono">
                <span>Lower (-0.60)</span>
                <span>0.00</span>
                <span>Higher (+0.60)</span>
              </div>
            </div>

            {/* Slider 2: Scale Multiplier */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="calScaleMultiplier" className="font-medium text-stone-700">
                  Scale Multiplier
                </label>
                <span className="font-mono text-stone-900 font-semibold tabular-nums">
                  {calibration.scaleMultiplier.toFixed(2)}×
                </span>
              </div>
              <input
                id="calScaleMultiplier"
                type="range"
                min={0.5}
                max={1.8}
                step={0.05}
                value={calibration.scaleMultiplier}
                onChange={(e) =>
                  setCalibration((prev) => ({
                    ...prev,
                    scaleMultiplier: parseFloat(e.target.value),
                  }))
                }
                className="w-full accent-stone-900 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] text-stone-400 font-mono">
                <span>0.50×</span>
                <span>1.00×</span>
                <span>1.80×</span>
              </div>
            </div>

            {/* Slider 3: Flip Orientation 180° */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="calFlipOrientation" className="font-medium text-stone-700">
                  Flip Orientation 180°
                </label>
                <span className="font-mono text-stone-900 font-semibold tabular-nums">
                  {calibration.flipOrientation180 ? '180°' : '0°'}
                </span>
              </div>
              <input
                id="calFlipOrientation"
                type="range"
                min={0}
                max={180}
                step={180}
                value={calibration.flipOrientation180 ? 180 : 0}
                onChange={(e) =>
                  setCalibration((prev) => ({
                    ...prev,
                    flipOrientation180: parseInt(e.target.value, 10) === 180,
                  }))
                }
                className="w-full accent-stone-900 cursor-pointer"
              />
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setCalibration((prev) => ({ ...prev, flipOrientation180: false }))
                  }
                  className={`py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                    !calibration.flipOrientation180
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  0° Upright
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalibration((prev) => ({ ...prev, flipOrientation180: true }))
                  }
                  className={`py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                    calibration.flipOrientation180
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  180° Flipped
                </button>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-stone-100 space-y-2 text-[11px] text-stone-500 leading-relaxed">
            <p className="font-medium text-stone-700">6-Landmark Body Articulation</p>
            <p>
              Locks the collar directly between shoulders (11 &amp; 12) with soft neck-cutout occlusion, warps torso perspective via hips (23 &amp; 24), bends sleeves independently with elbows (13 &amp; 14), and adapts edge lighting to your webcam feed.
            </p>
          </div>
        </aside>
      </div>

      {/* Fit Insights & Prototype Engineering Notes */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Proportional Fit Analysis (7 cols) */}
        {selected && fitAnalysis && (
          <div className="md:col-span-7 p-5 rounded-2xl bg-white border border-stone-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
              <span className="text-xs font-semibold text-stone-900 uppercase tracking-wider">
                Tailoring Proportions Analysis
              </span>
              <span className="text-xs font-mono font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-200">
                {fitAnalysis.verdict}
              </span>
            </div>

            <div className="text-xs text-stone-600 space-y-2">
              {fitAnalysis.notes.map((note, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-stone-400 mt-1.5 shrink-0" />
                  <p className="leading-relaxed">{note}</p>
                </div>
              ))}
            </div>

            <div className="pt-2 flex items-center justify-between text-[11px] text-stone-500 border-t border-stone-100">
              <span>
                Based on chest {measurements.chest}cm, waist {measurements.waist}cm
              </span>
              <span>Garment Size: {selected.size}</span>
            </div>
          </div>
        )}

        {/* Prototype Transparency & Disclaimer (5 cols) */}
        <div className="md:col-span-5 p-5 rounded-2xl bg-stone-100/90 border border-stone-200 text-xs text-stone-600 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-stone-900">
            <Info className="w-4 h-4 text-stone-600" />
            <span>Prototype Reality &amp; Simulation Boundaries</span>
          </div>
          <p className="leading-relaxed text-[11px]">
            <strong>What is real:</strong> Real showcase garment imagery and custom .glb rendering, luminance-preserving color tinting, 6-landmark MediaPipe mesh articulation, neck cutout occlusion, and webcam ambient lighting adaptation.
          </p>
          <p className="leading-relaxed text-[11px]">
            <strong>What is simulated:</strong> Articulated mesh deformation onto live camera video is a real-time visual preview prototype rather than full cloth physics or tailoring-grade physical fitting.
          </p>
        </div>
      </div>
    </div>
  );
};
