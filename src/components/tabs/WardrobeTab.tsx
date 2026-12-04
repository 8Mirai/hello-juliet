import React, { useState, useMemo } from 'react';
import { GarmentCategory, GarmentItem, HistoryEntry } from '../../types';
import { StorageService, SAMPLE_GARMENTS } from '../../services/storage';
import { GarmentViewer3D } from '../3d/GarmentViewer3D';
import { GarmentShowcaseImage } from '../common/GarmentShowcaseImage';
import {
  Search,
  Palette,
  Eye,
  Trash2,
  Sparkles,
  History,
  Clock,
  RotateCcw,
  Tag,
  AlertTriangle,
  X,
} from 'lucide-react';

interface WardrobeTabProps {
  garments: GarmentItem[];
  history: HistoryEntry[];
  onSelectGarment: (garment: GarmentItem) => void;
  onSendToCustomization: (garment: GarmentItem) => void;
  onSendToMirror: (garment: GarmentItem) => void;
  onGarmentsUpdated: (updated: GarmentItem[]) => void;
  onHistoryUpdated: (updated: HistoryEntry[]) => void;
}

const CATEGORIES: { id: GarmentCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All Garments' },
  { id: 'jackets', label: 'Jackets' },
  { id: 'shirts', label: 'Shirts' },
  { id: 'trousers', label: 'Trousers' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'skirts', label: 'Skirts' },
  { id: 'other', label: 'Other' },
];

export const WardrobeTab: React.FC<WardrobeTabProps> = ({
  garments,
  history,
  onSelectGarment,
  onSendToCustomization,
  onSendToMirror,
  onGarmentsUpdated,
  onHistoryUpdated,
}) => {
  const [activeCategory, setActiveCategory] = useState<GarmentCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeSubTab, setActiveSubTab] = useState<'wardrobe' | 'history'>('wardrobe');

  // Preview Modal for Garment
  const [previewGarment, setPreviewGarment] = useState<GarmentItem | null>(null);

  // Delete Confirmation State
  const [itemToDelete, setItemToDelete] = useState<{ type: 'garment' | 'history'; id: string; name: string } | null>(null);

  // Filtered Garments
  const filteredGarments = useMemo(() => {
    return garments.filter((g) => {
      const matchCat = activeCategory === 'all' || g.category === activeCategory;
      const matchQuery =
        !searchQuery.trim() ||
        g.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.brand.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.description.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [garments, activeCategory, searchQuery]);

  const confirmDelete = () => {
    if (!itemToDelete) return;
    if (itemToDelete.type === 'garment') {
      StorageService.deleteGarment(itemToDelete.id);
      const updated = garments.filter((g) => g.id !== itemToDelete.id);
      onGarmentsUpdated(updated);
    } else {
      StorageService.deleteHistoryEntry(itemToDelete.id);
      const updated = history.filter((h) => h.id !== itemToDelete.id);
      onHistoryUpdated(updated);
    }
    setItemToDelete(null);
  };

  const handleRestoreShowcase = () => {
    const restored = StorageService.restoreShowcaseDefaults();
    onGarmentsUpdated(restored);
    if (restored.length > 0) {
      onSelectGarment(restored[0]);
    }
  };

  const handleRestoreHistory = (entry: HistoryEntry) => {
    const foundGarment = garments.find((g) => g.id === entry.garmentId);
    if (foundGarment) {
      const restored = { ...foundGarment, currentColor: entry.color };
      StorageService.updateGarmentColor(restored.id, entry.color);
      onSelectGarment(restored);
      onSendToMirror(restored);
    } else {
      const matchedShowcase = SAMPLE_GARMENTS.find(
        (s) => s.id === entry.garmentId || s.category === entry.garmentCategory
      );
      const resolvedImageUrl = entry.imageUrl || matchedShowcase?.imageUrl;
      const resolvedModelType =
        entry.garmentModelType === 'image_showcase' || resolvedImageUrl
          ? 'image_showcase'
          : 'sample_procedural';

      const fallbackItem: GarmentItem = {
        id: entry.garmentId,
        name: entry.garmentName,
        brand: entry.brand || 'Historical Garment',
        category: entry.garmentCategory,
        size: 'M',
        description: 'Restored from previous try-on session.',
        originalColor: entry.color,
        currentColor: entry.color,
        isSample: false,
        createdAt: entry.timestamp,
        modelType: resolvedModelType,
        imageUrl: resolvedImageUrl,
        sampleModelId:
          entry.garmentCategory === 'trousers'
            ? 'trousers'
            : entry.garmentCategory === 'dresses'
            ? 'dress'
            : entry.garmentCategory === 'shirts'
            ? 'overshirt'
            : 'blazer',
      };
      onSelectGarment(fallbackItem);
      onSendToMirror(fallbackItem);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-2 text-xs text-stone-500">
            <span className="font-semibold text-stone-700 uppercase tracking-wider">Section 03</span>
            <span aria-hidden="true">·</span>
            <span>Collection & Try-On Logs</span>
          </div>
          <h2 className="text-3xl font-serif-luxury font-medium text-stone-900 tracking-tight">
            My Wardrobe & History
          </h2>
          <p className="text-stone-600 text-sm mt-1 max-w-xl">
            Browse curated showcase looks and uploaded 3D garments, customize fabric colorways, and reopen past mirror sessions.
          </p>
        </div>

        {/* Sub-tab Switcher: Wardrobe vs History */}
        <div className="flex items-center p-1 rounded-xl bg-stone-200/70 border border-stone-300 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveSubTab('wardrobe')}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeSubTab === 'wardrobe'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <span>Wardrobe</span>
            <span className="px-1.5 py-0.2 rounded-full bg-stone-100 text-[10px] text-stone-600 font-mono">
              {garments.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab('history')}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeSubTab === 'history'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Try-On History</span>
            <span className="px-1.5 py-0.2 rounded-full bg-stone-100 text-[10px] text-stone-600 font-mono">
              {history.length}
            </span>
          </button>
        </div>
      </div>

      {/* VIEW 1: WARDROBE COLLECTION */}
      {activeSubTab === 'wardrobe' && (
        <div className="space-y-6">
          {/* Filter Bar & Search */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 p-3 rounded-2xl bg-white border border-stone-200 shadow-xs">
            {/* Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors ${
                    activeCategory === cat.id
                      ? 'bg-stone-900 text-white font-semibold shadow-xs'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {/* Search Input */}
            <div className="relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-stone-400" />
              <input
                type="text"
                placeholder="Search garments, brand..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-stone-50/70 focus:outline-none focus:ring-1 focus:ring-stone-800"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2 text-stone-400 hover:text-stone-600 text-xs"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Garments Grid */}
          {filteredGarments.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-white border border-stone-200 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-stone-100 flex items-center justify-center text-stone-400 mx-auto">
                <Tag className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-stone-800">No garments found</h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                {searchQuery || activeCategory !== 'all'
                  ? 'Try adjusting your search query or category filter.'
                  : 'Your wardrobe is currently empty. Restore the 6 showcase looks or upload a 3D garment.'}
              </p>
              {garments.length === 0 && (
                <button
                  type="button"
                  onClick={handleRestoreShowcase}
                  className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors"
                >
                  Restore Showcase Lookbook
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-7">
              {filteredGarments.map((garment) => (
                <div
                  key={garment.id}
                  className="group rounded-2xl bg-white border border-stone-200 hover:border-stone-300 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between overflow-hidden"
                >
                  {/* Top Studio Look / 3D Canvas Preview */}
                  <div className="relative h-72 bg-[#F3F2EF] border-b border-stone-100 overflow-hidden">
                    {garment.modelType === 'image_showcase' ? (
                      <GarmentShowcaseImage
                        garment={garment}
                        className="p-5 group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <GarmentViewer3D
                        garment={garment}
                        height="288px"
                        showControls={false}
                      />
                    )}

                    {/* Minimal Color Swatch Dot */}
                    <div
                      className="absolute top-3 right-3 w-5 h-5 rounded-full border-2 border-white shadow-xs"
                      style={{ backgroundColor: garment.currentColor.hex }}
                      title={`Color: ${garment.currentColor.name}`}
                    />

                    {/* Hover Quick Action Overlay */}
                    <button
                      type="button"
                      onClick={() => setPreviewGarment(garment)}
                      className="absolute bottom-3 right-3 px-3 py-1.5 rounded-lg bg-stone-900/90 text-white text-xs font-medium backdrop-blur-xs opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 shadow-xs whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{garment.modelType === 'user_gltf' ? 'Inspect 3D' : 'Inspect Look'}</span>
                    </button>
                  </div>

                  {/* Body Content */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-3.5">
                    <div>
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-500 uppercase tracking-wider">
                        <span className="truncate">{garment.brand}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize shrink-0">{garment.category}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums shrink-0">Size {garment.size}</span>
                      </div>
                      <h4 className="text-base font-semibold text-stone-900 line-clamp-1 mt-1">
                        {garment.name}
                      </h4>
                      <p className="text-xs text-stone-500 line-clamp-2 mt-1 leading-relaxed">
                        {garment.description}
                      </p>
                    </div>

                    <div className="pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
                      <span>{garment.modelType === 'user_gltf' ? '3D GLB Asset' : 'Showcase Look'}</span>
                      <span className="flex items-center gap-1.5 font-medium text-stone-700">
                        <span
                          className="w-2.5 h-2.5 rounded-full inline-block border border-stone-300"
                          style={{ backgroundColor: garment.currentColor.hex }}
                        />
                        {garment.currentColor.name}
                      </span>
                    </div>

                    {/* Action Buttons */}
                    <div className="grid grid-cols-2 gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectGarment(garment);
                          onSendToCustomization(garment);
                        }}
                        className="py-2 px-3 rounded-xl border border-stone-200 hover:border-stone-400 hover:bg-stone-50 text-stone-700 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                        title="Customize fabric color and finish"
                      >
                        <Palette className="w-3.5 h-3.5" />
                        <span>Colors</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectGarment(garment);
                          onSendToMirror(garment);
                        }}
                        className="py-2 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium transition-colors flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap"
                        title="Open virtual mirror fitting demo"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Mirror</span>
                      </button>
                    </div>

                    {/* Remove Action */}
                    <div className="flex justify-end pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setItemToDelete({
                            type: 'garment',
                            id: garment.id,
                            name: garment.name,
                          })
                        }
                        className="text-[11px] text-stone-400 hover:text-red-600 transition-colors flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: TRY-ON HISTORY */}
      {activeSubTab === 'history' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <p className="text-xs text-stone-500">
              Showing logged try-on sessions and snapshots captured inside the smart mirror.
            </p>
            {history.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  StorageService.clearHistory();
                  onHistoryUpdated([]);
                }}
                className="text-xs text-stone-500 hover:text-red-600 transition-colors flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear All History</span>
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-white border border-stone-200 space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-stone-100 flex items-center justify-center text-stone-400 mx-auto">
                <Clock className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-stone-800">No try-on sessions logged yet</h3>
              <p className="text-xs text-stone-500 max-w-sm mx-auto">
                Open any garment in <strong>Activate Mirror</strong> and capture a session snapshot or start a fitting demonstration to record history here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {history.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-2xl bg-white border border-stone-200 p-5 shadow-xs space-y-4 flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs text-stone-400 border-b border-stone-100 pb-2.5">
                      <span className="flex items-center gap-1 font-mono">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(entry.timestamp).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-600 font-medium text-[10px] uppercase">
                        {entry.mirrorMode === 'camera_live' ? 'Live Camera' : 'Studio Twin'}
                      </span>
                    </div>

                    {/* Snapshot Thumbnail if present */}
                    {entry.snapshotThumbnail && (
                      <div className="w-full h-36 rounded-xl overflow-hidden bg-stone-900 border border-stone-800">
                        <img
                          src={entry.snapshotThumbnail}
                          alt="Try-on snapshot"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div>
                      <h4 className="text-sm font-semibold text-stone-900">
                        {entry.garmentName}
                      </h4>
                      <p className="text-xs text-stone-500 mt-0.5">
                        {entry.brand || 'Apparel Brand'} • <span className="capitalize">{entry.garmentCategory}</span>
                      </p>
                    </div>

                    <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-100 text-xs text-stone-600 space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full border border-stone-300"
                          style={{ backgroundColor: entry.color.hex }}
                        />
                        <span className="font-medium text-stone-800">{entry.color.name}</span>
                        <span className="text-[10px] text-stone-400 uppercase">({entry.color.finish})</span>
                      </div>
                      <p className="text-[11px] text-stone-500 italic mt-1">
                        {entry.fitAnalysisSummary || 'Fit simulation recorded on virtual twin.'}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => handleRestoreHistory(entry)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-medium hover:bg-stone-800 transition-colors shadow-xs"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Revisit in Mirror</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setItemToDelete({
                          type: 'history',
                          id: entry.id,
                          name: entry.garmentName,
                        })
                      }
                      className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg transition-colors"
                      title="Delete history entry"
                      aria-label="Delete history entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Inspect 3D Modal */}
      {previewGarment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-stone-200">
            <div className="p-4 border-b border-stone-100 flex items-center justify-between">
              <div>
                <p className="text-xs text-stone-400 uppercase tracking-wider">
                  {previewGarment.brand}
                </p>
                <h3 className="text-base font-semibold text-stone-900">
                  {previewGarment.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewGarment(null)}
                className="p-1.5 rounded-xl hover:bg-stone-100 text-stone-500 hover:text-stone-900 transition-colors"
                aria-label="Close Preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5">
              {previewGarment.modelType === 'image_showcase' ? (
                <div className="h-[380px] rounded-2xl bg-[#F3F2EF] border border-stone-200 flex items-center justify-center p-6 overflow-hidden">
                  <GarmentShowcaseImage garment={previewGarment} />
                </div>
              ) : (
                <GarmentViewer3D
                  garment={previewGarment}
                  height="380px"
                  showControls={true}
                />
              )}
              <p className="text-xs text-stone-500 mt-3 leading-relaxed">
                {previewGarment.description}
              </p>
            </div>

            <div className="p-4 bg-stone-50 border-t border-stone-100 flex items-center justify-between">
              <span className="text-xs text-stone-500 tabular-nums">
                Size {previewGarment.size} · {previewGarment.currentColor.name}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectGarment(previewGarment);
                    onSendToCustomization(previewGarment);
                    setPreviewGarment(null);
                  }}
                  className="px-3.5 py-1.5 rounded-xl border border-stone-300 text-stone-700 text-xs font-medium hover:bg-white transition-colors"
                >
                  Customize Colors
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectGarment(previewGarment);
                    onSendToMirror(previewGarment);
                    setPreviewGarment(null);
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-colors shadow-xs"
                >
                  Try in Mirror
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl border border-stone-200">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-stone-900">
                Confirm Deletion
              </h4>
              <p className="text-xs text-stone-600 mt-1">
                Are you sure you want to remove <strong className="text-stone-800">{itemToDelete.name}</strong> from your {itemToDelete.type}? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 text-xs font-medium hover:bg-stone-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
