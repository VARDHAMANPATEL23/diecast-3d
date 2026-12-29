"use client";

import type { ManifestPart } from "@/lib/library";

export const PAINT_SWATCHES = [
  { name: "Original", hex: "" },
  { name: "80th Vermilion", hex: "#d9381e" },
  { name: "Tactical Matte", hex: "#1f2328" },
  { name: "Alloy Jade", hex: "#9fc7b8" },
  { name: "Champagne Gold", hex: "#c8a258" },
  { name: "Bone Enamel", hex: "#e3e2da" },
  { name: "Cobalt Steel", hex: "#355c7d" },
] as const;

export interface FinishSettings {
  roughness: number | null;
  metalness: number | null;
  clearcoat: number;
  envIntensity: number;
  aoIntensity: number;
}

export const DEFAULT_FINISH_SETTINGS: FinishSettings = {
  roughness: null,
  metalness: null,
  clearcoat: 0.75,
  envIntensity: 1.25,
  aoIntensity: 1.0,
};

interface ColorPickerProps {
  parts: ManifestPart[];
  selectedColors: Record<string, string>;
  onColorChange: (partName: string, hex: string) => void;
  finishSettings?: FinishSettings;
  onFinishChange?: (next: FinishSettings) => void;
  surfaceMode?: "diecast" | "white_clay";
  onSurfaceModeChange?: (mode: "diecast" | "white_clay") => void;
  onReset: () => void;
}

export function ColorPicker({
  parts,
  selectedColors,
  onColorChange,
  finishSettings = DEFAULT_FINISH_SETTINGS,
  onFinishChange,
  surfaceMode = "diecast",
  onSurfaceModeChange,
  onReset,
}: ColorPickerProps) {
  const recolorable = parts.filter((p) => p.recolorable);
  if (recolorable.length === 0) {
    return (
      <div data-ui className="ui-panel p-4">
        <p className="text-[14px] text-[var(--muted)]">No recolorable parts declared in manifest.</p>
      </div>
    );
  }

  const singleWholeModel = recolorable.length === 1 && recolorable[0].name === "model";

  const applyPreset = (preset: "gloss" | "spectraflame" | "satin" | "matte") => {
    if (!onFinishChange) return;
    if (preset === "gloss") {
      onFinishChange({ ...finishSettings, roughness: 0.2, metalness: 0.3, clearcoat: 0.9, envIntensity: 1.35 });
    } else if (preset === "spectraflame") {
      onFinishChange({ ...finishSettings, roughness: 0.14, metalness: 0.85, clearcoat: 1.0, envIntensity: 1.65 });
    } else if (preset === "satin") {
      onFinishChange({ ...finishSettings, roughness: 0.45, metalness: 0.35, clearcoat: 0.3, envIntensity: 1.1 });
    } else {
      onFinishChange({ ...finishSettings, roughness: 0.82, metalness: 0.12, clearcoat: 0.0, envIntensity: 0.85 });
    }
  };

  return (
    <div data-ui className="ui-panel flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[16px] font-medium text-[var(--ink)]">
          {singleWholeModel ? "Tint whole model" : "Part finish, specular & tint"}
        </span>
        <button
          type="button"
          onClick={onReset}
          className="ui-btn-ghost px-3 py-1.5 text-[14px] font-medium"
        >
          Reset paint
        </button>
      </div>

      {onSurfaceModeChange ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[var(--muted)]">Display mode</span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSurfaceModeChange("diecast")}
              className={`px-3 py-2 text-left text-[13px] font-medium ${
                surfaceMode === "diecast" ? "ui-btn" : "ui-btn-ghost"
              }`}
            >
              Default diecast color
            </button>
            <button
              type="button"
              onClick={() => onSurfaceModeChange("white_clay")}
              className={`px-3 py-2 text-left text-[13px] font-medium ${
                surfaceMode === "white_clay" ? "ui-btn" : "ui-btn-ghost"
              }`}
            >
              Plain white 3D model
            </button>
          </div>
        </div>
      ) : null}

      {recolorable.map((part) => {
        const activeHex = selectedColors[part.name] ?? "";
        return (
          <div key={part.name} className="flex flex-col gap-2.5">
            {!singleWholeModel && (
              <span className="text-[14px] font-medium text-[var(--muted)]">
                Part: {part.name} {activeHex ? `(${activeHex})` : "(original livery texture)"}
              </span>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {PAINT_SWATCHES.map((swatch) => {
                const isSelected = activeHex.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.name}
                    type="button"
                    aria-label={`${swatch.name}${swatch.hex ? ` (${swatch.hex})` : ""}`}
                    title={swatch.name}
                    onClick={() => onColorChange(part.name, swatch.hex)}
                    className={`flex h-9 items-center gap-2 px-2.5 text-[14px] font-medium transition-transform active:scale-95 ${
                      isSelected ? "ui-swatch-active" : "ui-swatch"
                    }`}
                  >
                    <span
                      className="inline-block h-4 w-4 shrink-0"
                      style={{
                        backgroundColor: swatch.hex || "transparent",
                        border: swatch.hex ? "none" : "1px solid #8e948d",
                      }}
                    />
                    <span>{swatch.name}</span>
                  </button>
                );
              })}
              <label className="ui-swatch flex h-9 cursor-pointer items-center gap-2 px-2.5 text-[14px]">
                <input
                  type="color"
                  aria-label={`Custom colour for ${part.name}`}
                  value={activeHex || "#d9381e"}
                  onChange={(e) => onColorChange(part.name, e.target.value)}
                  className="h-4 w-4 cursor-pointer bg-transparent p-0"
                />
                <span>Custom</span>
              </label>
            </div>
          </div>
        );
      })}

      {onFinishChange ? (
        <div className="flex flex-col gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[14px] text-[var(--muted)]">Surface finish:</span>
            {(["gloss", "spectraflame", "satin", "matte"] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyPreset(preset)}
                className="ui-swatch px-2.5 py-1 text-[13px] capitalize"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)] nums">
              <span>
                Specular roughness ({(finishSettings.roughness ?? 0.22).toFixed(2)})
              </span>
              <input
                type="range"
                min="0.05"
                max="1"
                step="0.01"
                value={finishSettings.roughness ?? 0.22}
                onChange={(e) =>
                  onFinishChange({ ...finishSettings, roughness: parseFloat(e.target.value) })
                }
              />
            </label>

            <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)] nums">
              <span>
                Metallic reflection ({(finishSettings.metalness ?? 0.35).toFixed(2)})
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={finishSettings.metalness ?? 0.35}
                onChange={(e) =>
                  onFinishChange({ ...finishSettings, metalness: parseFloat(e.target.value) })
                }
              />
            </label>

            <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)] nums">
              <span>Clearcoat gloss ({finishSettings.clearcoat.toFixed(2)})</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={finishSettings.clearcoat}
                onChange={(e) =>
                  onFinishChange({ ...finishSettings, clearcoat: parseFloat(e.target.value) })
                }
              />
            </label>

            <label className="flex flex-col gap-1 text-[13px] text-[var(--muted)] nums">
              <span>
                Env reflection ({finishSettings.envIntensity.toFixed(2)}×) · AO ({finishSettings.aoIntensity.toFixed(2)}×)
              </span>
              <div className="flex gap-2">
                <input
                  type="range"
                  aria-label="Environment reflection intensity"
                  min="0.2"
                  max="2.5"
                  step="0.05"
                  value={finishSettings.envIntensity}
                  onChange={(e) =>
                    onFinishChange({ ...finishSettings, envIntensity: parseFloat(e.target.value) })
                  }
                  className="w-1/2"
                />
                <input
                  type="range"
                  aria-label="Ambient occlusion intensity"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={finishSettings.aoIntensity}
                  onChange={(e) =>
                    onFinishChange({ ...finishSettings, aoIntensity: parseFloat(e.target.value) })
                  }
                  className="w-1/2"
                />
              </div>
            </label>
          </div>
        </div>
      ) : null}

      <p className="text-[14px] leading-relaxed text-[var(--muted)]">
        Tinting a textured or coated surface multiplies its base material tone and is not a physical repaint.
      </p>
    </div>
  );
}
