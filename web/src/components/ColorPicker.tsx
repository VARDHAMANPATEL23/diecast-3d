"use client";

import type { ManifestPart } from "@/lib/library";

export const PAINT_SWATCHES = [
  { name: "Tactical Matte", hex: "#1f2328" },
  { name: "Alloy Jade", hex: "#9fc7b8" },
  { name: "Signal Vermilion", hex: "#b84434" },
  { name: "Champagne Gold", hex: "#c8a258" },
  { name: "Bone Enamel", hex: "#e3e2da" },
  { name: "Cobalt Steel", hex: "#355c7d" },
] as const;

interface ColorPickerProps {
  parts: ManifestPart[];
  selectedColors: Record<string, string>;
  onColorChange: (partName: string, hex: string) => void;
  onReset: () => void;
}

export function ColorPicker({
  parts,
  selectedColors,
  onColorChange,
  onReset,
}: ColorPickerProps) {
  const recolorable = parts.filter((p) => p.recolorable);
  if (recolorable.length === 0) {
    return (
      <div data-ui className="ui-panel p-4">
        <p className="text-sm text-[var(--muted)]">No recolorable parts declared in manifest.</p>
      </div>
    );
  }

  const singleWholeModel = recolorable.length === 1 && recolorable[0].name === "model";

  return (
    <div data-ui className="ui-panel flex flex-col gap-4 p-5">
      <div className="flex items-center justify-between gap-4">
        <span className="text-[16px] font-medium text-[var(--ink)]">
          {singleWholeModel ? "Tint whole model" : "Part finish & tint"}
        </span>
        <button
          type="button"
          onClick={onReset}
          className="ui-btn-ghost px-3 py-1.5 text-[14px] font-medium"
        >
          Reset paint
        </button>
      </div>

      {recolorable.map((part) => {
        const activeHex = selectedColors[part.name] ?? "";
        return (
          <div key={part.name} className="flex flex-col gap-2.5">
            {!singleWholeModel && (
              <span className="text-[14px] font-medium text-[var(--muted)]">
                Part: {part.name} {activeHex ? `(${activeHex})` : "(original finish)"}
              </span>
            )}
            <div className="flex flex-wrap items-center gap-2">
              {PAINT_SWATCHES.map((swatch) => {
                const isSelected = activeHex.toLowerCase() === swatch.hex.toLowerCase();
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={`${swatch.name} (${swatch.hex})`}
                    title={swatch.name}
                    onClick={() => onColorChange(part.name, swatch.hex)}
                    className={`flex h-9 items-center gap-2 px-2.5 text-[14px] font-medium transition-transform active:scale-95 ${
                      isSelected ? "ui-swatch-active" : "ui-swatch"
                    }`}
                  >
                    <span
                      className="inline-block h-4 w-4 shrink-0"
                      style={{ backgroundColor: swatch.hex }}
                    />
                    <span>{swatch.name}</span>
                  </button>
                );
              })}
              <label className="ui-swatch flex h-9 cursor-pointer items-center gap-2 px-2.5 text-[14px]">
                <input
                  type="color"
                  aria-label={`Custom colour for ${part.name}`}
                  value={activeHex || "#1f2328"}
                  onChange={(e) => onColorChange(part.name, e.target.value)}
                  className="h-4 w-4 cursor-pointer bg-transparent p-0"
                />
                <span>Custom</span>
              </label>
            </div>
          </div>
        );
      })}

      <p className="text-[14px] leading-relaxed text-[var(--muted)]">
        Tinting a textured or coated surface multiplies its base material tone and is not a physical repaint.
      </p>
    </div>
  );
}
