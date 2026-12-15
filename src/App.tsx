/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { WelcomeModal } from './components/WelcomeModal';
import React, { useState, useEffect } from 'react';
import { BodyMeasurements, GarmentItem, HistoryEntry, NavigationTab } from './types';
import { StorageService, DEFAULT_MEASUREMENTS } from './services/storage';
import { UploadTab } from './components/tabs/UploadTab';
import { MeasurementsTab } from './components/tabs/MeasurementsTab';
import { WardrobeTab } from './components/tabs/WardrobeTab';
import { CustomizationTab } from './components/tabs/CustomizationTab';
import { MirrorTab } from './components/tabs/MirrorTab';
import { FirstRunGuideModal } from './components/common/FirstRunGuideModal';
import {
  Upload,
  Ruler,
  Tag,
  Palette,
  Sparkles,
  HelpCircle,
  RotateCcw,
  AlertTriangle,
  Compass,
} from 'lucide-react';

export default function App() {
  // Navigation State
  const [activeTab, setActiveTab] = useState<NavigationTab>('wardrobe');

  // Persistent Domain States
  const [garments, setGarments] = useState<GarmentItem[]>([]);
  const [measurements, setMeasurements] = useState<BodyMeasurements>(DEFAULT_MEASUREMENTS);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [selectedGarment, setSelectedGarment] = useState<GarmentItem | null>(null);

  // Modals
  const [showGuide, setShowGuide] = useState<boolean>(false);
  const [showResetConfirm, setShowResetConfirm] = useState<boolean>(false);

  // Load Initial State from Storage
  useEffect(() => {
    const loadedGarments = StorageService.getGarments();
    const loadedMeasurements = StorageService.getMeasurements();
    const loadedHistory = StorageService.getHistory();

    setGarments(loadedGarments);
    setMeasurements(loadedMeasurements);
    setHistory(loadedHistory);

    const activeId = StorageService.getActiveGarmentId();
    const foundActive = loadedGarments.find((g) => g.id === activeId);
    setSelectedGarment(foundActive || (loadedGarments.length > 0 ? loadedGarments[0] : null));

    // Show guide on first run if no custom actions
    const hasSeenGuide = localStorage.getItem('mirrora_seen_guide_v1');
    if (!hasSeenGuide) {
      setShowGuide(true);
      localStorage.setItem('mirrora_seen_guide_v1', 'true');
    }
  }, []);

  // Sync active garment ID to storage
  const handleSelectGarment = (garment: GarmentItem) => {
    setSelectedGarment(garment);
    StorageService.setActiveGarmentId(garment.id);
  };

  const handleGarmentSaved = (saved: GarmentItem) => {
    const updated = [saved, ...garments.filter((g) => g.id !== saved.id)];
    setGarments(updated);
    setSelectedGarment(saved);
    StorageService.setActiveGarmentId(saved.id);
  };

  const handleGarmentUpdated = (updatedItem: GarmentItem) => {
    const updated = garments.map((g) => (g.id === updatedItem.id ? updatedItem : g));
    setGarments(updated);
    setSelectedGarment(updatedItem);
    StorageService.saveGarments(updated);
  };

  const handleGarmentsUpdated = (updated: GarmentItem[]) => {
    setGarments(updated);
    if (selectedGarment && !updated.some((g) => g.id === selectedGarment.id)) {
      const nextActive = updated.length > 0 ? updated[0] : null;
      setSelectedGarment(nextActive);
      if (nextActive) {
        StorageService.setActiveGarmentId(nextActive.id);
      }
    }
  };

  const handleHistoryLogged = (entry: HistoryEntry) => {
    setHistory((prev) => [entry, ...prev]);
  };

  const handleHistoryUpdated = (updated: HistoryEntry[]) => {
    setHistory(updated);
    StorageService.saveHistory(updated);
  };

  const handleResetAllData = () => {
    StorageService.resetAllData();
    const reseededGarments = StorageService.getGarments();
    setGarments(reseededGarments);
    setMeasurements(DEFAULT_MEASUREMENTS);
    setHistory([]);
    setSelectedGarment(reseededGarments[0] || null);
    setShowResetConfirm(false);
  };

  const navItems: { id: NavigationTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'upload', label: '1. Upload Garment', icon: Upload },
    { id: 'measurements', label: '2. Fit & Style Profile', icon: Ruler },
    { id: 'wardrobe', label: '3. My Wardrobe / History', icon: Tag },
    { id: 'customization', label: '4. Colors & Customization', icon: Palette },
    { id: 'mirror', label: '5. Snapshot Try-On', icon: Sparkles },
  ];

  return (
    <div className="min-h-screen bg-[#F8F8F7] text-[#18181B] flex flex-col justify-between selection:bg-stone-200">
      <WelcomeModal />
      {/* Top Application Header */}
      <header className="sticky top-0 z-40 bg-[#F8F8F7]/90 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-4">
            {/* Brand Logo & Vision Badge */}
            <div
              className="flex items-center gap-3 cursor-pointer group"
              onClick={() => setActiveTab('wardrobe')}
            >
              <div className="w-9 h-9 rounded-xl bg-stone-900 text-white flex items-center justify-center font-serif-luxury font-semibold text-lg shadow-xs group-hover:scale-105 transition-transform">
                M
              </div>
              <div>
                <h1 className="font-serif-luxury text-xl font-medium tracking-tight text-stone-900 leading-none">
                  MIRRORA
                </h1>
                <p className="text-[10px] tracking-widest font-mono uppercase text-stone-600 mt-0.5">
                  Smart Virtual Clothing Mirror
                </p>
              </div>
            </div>

            {/* Persistent Primary Navigation Tabs */}
            <nav className="hidden lg:flex items-center p-1 rounded-2xl bg-stone-200/50 border border-stone-300/70 text-xs">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-medium transition-all ${
                      isActive
                        ? 'bg-stone-900 text-white font-semibold shadow-xs'
                        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/60'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        isActive ? 'text-white' : 'text-stone-400'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Utilities: Guide & Reset */}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowGuide(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300/80 hover:border-stone-400 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors shadow-xs"
                title="Product Vision & 5-Step Guide"
              >
                <HelpCircle className="w-3.5 h-3.5 text-stone-500" />
                <span className="hidden sm:inline">Atelier Guide</span>
              </button>

              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className="p-2 rounded-xl text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors border border-transparent hover:border-stone-200"
                title="Reset Application Data"
                aria-label="Reset Application Data"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Mobile / Compact Sub Navigation */}
          <div className="lg:hidden flex items-center gap-1 overflow-x-auto py-2 border-t border-stone-200/60 scrollbar-none">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap transition-all ${
                    isActive
                      ? 'bg-stone-900 text-white font-semibold'
                      : 'text-stone-600 bg-stone-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Feature Viewport */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 flex-1 w-full">
        {activeTab === 'upload' && (
          <UploadTab
            onGarmentSaved={handleGarmentSaved}
            onNavigateToTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'measurements' && (
          <MeasurementsTab
            initialMeasurements={measurements}
            onMeasurementsSaved={(saved) => setMeasurements(saved)}
            onNavigateToTab={(tab) => setActiveTab(tab)}
          />
        )}

        {activeTab === 'wardrobe' && (
          <WardrobeTab
            garments={garments}
            history={history}
            onSelectGarment={handleSelectGarment}
            onSendToCustomization={(garment) => {
              handleSelectGarment(garment);
              setActiveTab('customization');
            }}
            onSendToMirror={(garment) => {
              handleSelectGarment(garment);
              setActiveTab('mirror');
            }}
            onGarmentsUpdated={handleGarmentsUpdated}
            onHistoryUpdated={handleHistoryUpdated}
          />
        )}

        {activeTab === 'customization' && (
          <CustomizationTab
            garments={garments}
            selectedGarment={selectedGarment}
            onSelectGarment={handleSelectGarment}
            onGarmentUpdated={handleGarmentUpdated}
            onNavigateToMirror={(garment) => {
              handleSelectGarment(garment);
              setActiveTab('mirror');
            }}
          />
        )}

        {activeTab === 'mirror' && (
          <MirrorTab
            garments={garments}
            activeGarment={selectedGarment}
            measurements={measurements}
            onSelectGarment={handleSelectGarment}
            onHistoryLogged={handleHistoryLogged}
            onExitToDashboard={() => setActiveTab('wardrobe')}
            onEditFitProfile={() => setActiveTab('measurements')}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-stone-200 mt-12 bg-white/70 py-6 text-xs text-stone-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="font-serif-luxury font-medium text-stone-800">MIRRORA</span>
            <span>— Smart Virtual Clothing Mirror Prototype</span>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-stone-400">
            <span>Three.js PBR Engine</span>
            <span>•</span>
            <span>IndexedDB Local Storage</span>
            <span>•</span>
            <span>Client-Side Anthropometry</span>
          </div>
        </div>
      </footer>

      {/* First Run Guide Modal */}
      <FirstRunGuideModal
        isOpen={showGuide}
        onClose={() => setShowGuide(false)}
        onStartStep={(tab) => setActiveTab(tab)}
      />

      {/* Reset Confirmation Modal */}
      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-stone-900">
                Reset Demo Data?
              </h4>
              <p className="text-xs text-stone-600 mt-1 leading-relaxed">
                This will restore default sample garments and measurements, and clear custom try-on history logs.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetAllData}
                className="px-3.5 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors"
              >
                Reset Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
