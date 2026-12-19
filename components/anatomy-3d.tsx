"use client";

import { useCallback, useEffect, useRef } from "react";
import { ORGAN_KEYS, type OrganKey } from "@/lib/atlas";

// Maps MediLog OrganKey ids -> ultra-realistic atlas SYSTEM ids.
const ORGAN_TO_SYSTEM: Record<OrganKey, string> = {
  brain: "brain",
  heart: "heart",
  lungs: "lungs",
  liver_gi: "liver",
  kidneys: "kidneys",
  msk: "spine",
  blood: "blood",
};

const SYSTEM_TO_ORGAN: Record<string, OrganKey> = {
  brain: "brain",
  heart: "heart",
  lungs: "lungs",
  liver: "liver_gi",
  kidneys: "kidneys",
  spine: "msk",
  blood: "blood",
};

interface Anatomy3DProps {
  activeOrgan: OrganKey | null;
  availableOrgans?: OrganKey[] | null;
  className?: string;
  onSelectOrgan: (key: OrganKey | null) => void;
  onResetFilters: () => void;
}

/**
 * Bridges the ultra-realistic procedural anatomy atlas (served from
 * /public/anatomy-atlas.html) into the MediLog React tree via an iframe.
 */
export default function Anatomy3D({
  activeOrgan,
  availableOrgans,
  className,
  onSelectOrgan,
  onResetFilters,
}: Anatomy3DProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const readyRef = useRef(false);
  const onSelectRef = useRef(onSelectOrgan);

  useEffect(() => {
    onSelectRef.current = onSelectOrgan;
  }, [onSelectOrgan]);

  const postToAtlas = useCallback((payload: Record<string, unknown>) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(payload, "*");
  }, []);

  // Push organ selection into the atlas whenever it changes.
  useEffect(() => {
    if (!readyRef.current) return;
    if (activeOrgan && ORGAN_TO_SYSTEM[activeOrgan]) {
      postToAtlas({ type: "medilog:selectSystem", system: ORGAN_TO_SYSTEM[activeOrgan] });
    } else {
      postToAtlas({ type: "medilog:selectSystem", system: "all" });
    }
  }, [activeOrgan, postToAtlas]);

  // Listen for selections coming from the atlas callouts/menu.
  useEffect(() => {
    function onMessage(ev: MessageEvent) {
      const msg = ev.data as { type?: string; system?: string } | null;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "medilog:systemSelected") {
        const key = msg.system ? SYSTEM_TO_ORGAN[msg.system] : null;
        onSelectRef.current(key ?? null);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const handleLoad = useCallback(() => {
    readyRef.current = true;
    if (activeOrgan && ORGAN_TO_SYSTEM[activeOrgan]) {
      postToAtlas({ type: "medilog:selectSystem", system: ORGAN_TO_SYSTEM[activeOrgan] });
    }
  }, [activeOrgan, postToAtlas]);

  const availableLabel =
    availableOrgans && availableOrgans.length > 0
      ? `${availableOrgans.length} of ${ORGAN_KEYS.length} body systems have records`
      : null;

  return (
    <div
      className={`relative w-full flex-1 rounded-2xl border border-[#E2E8F0] overflow-hidden bg-[#07111e] ${
        className ?? "h-[340px] sm:h-[460px] lg:h-[520px]"
      }`}
    >
      <iframe
        ref={iframeRef}
        src="/anatomy-atlas.html?embed=1"
        title="Ultra-realistic 3D Anatomy Atlas"
        onLoad={handleLoad}
        allow="fullscreen"
        className="w-full h-full border-0 block"
      />
      {availableLabel && (
        <span className="pointer-events-none absolute bottom-2.5 right-2.5 z-10 px-2 py-0.5 rounded-full bg-black/50 text-[10px] font-medium text-slate-200 backdrop-blur">
          {availableLabel}
        </span>
      )}
      <button
        type="button"
        onClick={() => {
          postToAtlas({ type: "medilog:reset" });
          onResetFilters();
        }}
        className="sr-only"
        aria-hidden
        tabIndex={-1}
      >
        Reset atlas
      </button>
    </div>
  );
}
