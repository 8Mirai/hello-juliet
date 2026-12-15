import React, { useState, useEffect } from 'react';

export const WelcomeModal: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    const hasSeenIntro = sessionStorage.getItem('mirrora_intro_seen');
    if (!hasSeenIntro) {
      setIsOpen(true);
    }
  }, []);

  const handleContinue = () => {
    sessionStorage.setItem('mirrora_intro_seen', 'true');
    setIsOpen(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
      <div className="relative w-full max-w-md rounded-2xl border border-white/15 bg-zinc-950/95 p-7 text-center shadow-2xl">
        <span className="inline-block rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-medium uppercase tracking-widest text-zinc-300">
          Virtual Fashion Studio
        </span>

        <h2 className="mt-4 text-2xl font-semibold tracking-tight text-white">
          Welcome to Mirrora
        </h2>

        <p className="mt-3 text-sm leading-relaxed text-zinc-300">
          Online shopping shouldn’t be a guessing game. Mirrora blends interactive 3D garment previews, live camera fitting, and multi-engine AI virtual try-on so you can see how clothes drape on you before you buy—eliminating guesswork and reducing fashion returns.
        </p>

        <button
          onClick={handleContinue}
          className="mt-6 w-full rounded-xl bg-white px-5 py-3 text-sm font-semibold text-zinc-950 transition hover:bg-zinc-200 active:scale-[0.99] cursor-pointer"
        >
          Explore Mirrora
        </button>
      </div>
    </div>
  );
};
