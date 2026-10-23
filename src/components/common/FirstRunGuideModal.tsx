import React from 'react';
import { X, Sparkles, Upload, Ruler, Tag, Palette, ArrowRight } from 'lucide-react';
import { NavigationTab } from '../../types';

interface FirstRunGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartStep: (tab: NavigationTab) => void;
}

const STEPS: {
  step: string;
  tab: NavigationTab;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    step: '01',
    tab: 'upload',
    title: 'Import 3D Garment',
    desc: 'Load digital apparel files (.glb / .gltf) or choose from tailored sample presets.',
    icon: Upload,
  },
  {
    step: '02',
    tab: 'measurements',
    title: 'Body Measurements',
    desc: 'Enter tailoring dimensions (cm or inches) to calculate fit scores and adjust the virtual twin.',
    icon: Ruler,
  },
  {
    step: '03',
    tab: 'wardrobe',
    title: 'Wardrobe & History',
    desc: 'Organize your clothing collection, filter by category, and review recorded try-on logs.',
    icon: Tag,
  },
  {
    step: '04',
    tab: 'customization',
    title: 'Fabric Customization',
    desc: 'Explore curated dye swatches, hex colors, and PBR fabric finishes in real-time.',
    icon: Palette,
  },
  {
    step: '05',
    tab: 'mirror',
    title: 'Activate Smart Mirror',
    desc: 'Open the virtual mirror with live camera feed or photorealistic 3D virtual twin.',
    icon: Sparkles,
  },
];

export const FirstRunGuideModal: React.FC<FirstRunGuideModalProps> = ({
  isOpen,
  onClose,
  onStartStep,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-2xl w-full p-8 shadow-2xl border border-stone-200 space-y-6">
        <div className="flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="px-2.5 py-0.5 rounded-full bg-stone-100 text-stone-700 text-[10px] font-semibold tracking-wider uppercase border border-stone-200">
                Welcome to MIRRORA
              </span>
              <span className="text-xs text-stone-400 font-mono">Prototype Guide</span>
            </div>
            <h3 className="text-2xl font-serif-luxury font-medium text-stone-900">
              Smart Virtual Clothing Mirror
            </h3>
            <p className="text-xs text-stone-600 mt-1 max-w-lg">
              MIRRORA bridges digital apparel design and online shopping by providing 3D garment exploration, personalized anthropometric fitting, and simulated mirror try-ons.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-800 rounded-xl hover:bg-stone-100 transition-colors"
            aria-label="Close guide"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 5 Steps Grid */}
        <div className="space-y-3">
          {STEPS.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.step}
                onClick={() => {
                  onStartStep(s.tab);
                  onClose();
                }}
                className="group p-3.5 rounded-2xl border border-stone-200 hover:border-stone-900 hover:bg-stone-50/80 cursor-pointer transition-all flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-stone-900 group-hover:text-white text-stone-700 flex items-center justify-center transition-colors shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-stone-400 font-semibold">
                        STEP {s.step}
                      </span>
                      <h4 className="text-xs font-semibold text-stone-900 group-hover:text-stone-950">
                        {s.title}
                      </h4>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-0.5">{s.desc}</p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-stone-400 group-hover:text-stone-900 group-hover:translate-x-1 transition-all shrink-0" />
              </div>
            );
          })}
        </div>

        <div className="pt-2 flex items-center justify-between border-t border-stone-100 text-xs">
          <span className="text-stone-400 text-[11px]">
            Fully functional client-side prototype.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 transition-all shadow-xs"
          >
            Begin Exploring
          </button>
        </div>
      </div>
    </div>
  );
};
