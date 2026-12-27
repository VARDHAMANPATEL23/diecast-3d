"use client";

import {
  DEFAULT_GARAGE_MODS,
  LIVERY_PRESETS,
  RIM_SWATCHES,
  type GarageModState,
  type LiveryPresetId,
} from "@/lib/garageMods";

interface GarageModPanelProps {
  mods: GarageModState;
  onChange: (next: GarageModState) => void;
  onExportGlb?: () => void;
  exporting?: boolean;
}

export function GarageModPanel({
  mods,
  onChange,
  onExportGlb,
  exporting = false,
}: GarageModPanelProps) {
  const handleStickerUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        onChange({
          ...mods,
          liveryPreset: "custom_upload",
          customStickerDataUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div data-ui className="ui-panel flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[16px] font-medium text-[var(--ink)]">
          Garage &amp; Modding Studio
        </span>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_GARAGE_MODS)}
          className="ui-btn-ghost px-3 py-1.5 text-[14px] font-medium"
        >
          Reset mods
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[14px] text-[var(--muted)]">
          Livery &amp; decal wrap
        </span>
        <div className="flex flex-wrap gap-2">
          {LIVERY_PRESETS.map((preset) => {
            const active = mods.liveryPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange({ ...mods, liveryPreset: preset.id as LiveryPresetId })
                }
                className={`px-3 py-1.5 text-[13px] font-medium ${
                  active ? "ui-swatch-active" : "ui-swatch"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {mods.liveryPreset !== "original" && mods.liveryPreset !== "clean" ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="garage-decal-text" className="text-[13px] text-[var(--muted)]">
              Door / badge lettering
            </label>
            <input
              id="garage-decal-text"
              type="text"
              maxLength={14}
              value={mods.customDecalText}
              onChange={(e) => onChange({ ...mods, customDecalText: e.target.value })}
              placeholder="e.g. K&N / 80 / MAXIMA"
              className="ui-input px-3 py-1.5 text-[14px]"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="garage-sticker-file" className="text-[13px] text-[var(--muted)]">
              Upload custom sticker PNG/JPG
            </label>
            <input
              id="garage-sticker-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => handleStickerUpload(e.target.files?.[0])}
              className="ui-input px-2.5 py-1 text-[13px]"
            />
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <span className="text-[14px] text-[var(--muted)]">Wheel rim finish</span>
        <div className="flex flex-wrap gap-2">
          {RIM_SWATCHES.map((rim) => {
            const active = mods.rimColorHex.toLowerCase() === rim.hex.toLowerCase();
            return (
              <button
                key={rim.name}
                type="button"
                onClick={() => onChange({ ...mods, rimColorHex: rim.hex })}
                className={`flex h-9 items-center gap-2 px-2.5 text-[13px] font-medium ${
                  active ? "ui-swatch-active" : "ui-swatch"
                }`}
              >
                <span
                  className="inline-block h-3.5 w-3.5 shrink-0"
                  style={{
                    backgroundColor: rim.hex || "transparent",
                    border: rim.hex ? "none" : "1px solid #8e948d",
                  }}
                />
                <span>{rim.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
          <span className="nums">Ride height ({mods.rideHeightMm > 0 ? `+${mods.rideHeightMm.toFixed(1)}` : mods.rideHeightMm.toFixed(1)} mm)</span>
          <input
            type="range"
            min={-1.2}
            max={1.8}
            step={0.1}
            value={mods.rideHeightMm}
            onChange={(e) => onChange({ ...mods, rideHeightMm: parseFloat(e.target.value) })}
          />
        </label>

        <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)]">
          <span className="nums">Wheel track stance ({mods.wheelTrackScale.toFixed(2)}x)</span>
          <input
            type="range"
            min={0.94}
            max={1.1}
            step={0.01}
            value={mods.wheelTrackScale}
            onChange={(e) => onChange({ ...mods, wheelTrackScale: parseFloat(e.target.value) })}
          />
        </label>
      </div>

      {onExportGlb ? (
        <button
          type="button"
          disabled={exporting}
          onClick={onExportGlb}
          className="ui-btn h-10 w-full text-[14px] font-medium disabled:opacity-50"
        >
          {exporting ? "Exporting modded GLB..." : "Download modded .glb"}
        </button>
      ) : null}
    </div>
  );
}
