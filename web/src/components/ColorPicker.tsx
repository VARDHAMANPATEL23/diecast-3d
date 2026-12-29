"use client";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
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
      <Card data-ui>
        <CardContent>
          <p className="text-sm text-muted-foreground">No recolorable parts declared in manifest.</p>
        </CardContent>
      </Card>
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
    <Card data-ui className="border-border bg-card">
      <CardHeader className="items-center">
        <CardTitle className="text-base font-medium">
          {singleWholeModel ? "Tint whole model" : "Part finish, specular & tint"}
        </CardTitle>
        <CardAction>
          <Button type="button" variant="secondary" size="sm" onClick={onReset}>
            Reset paint
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {onSurfaceModeChange ? (
          <div className="flex flex-col gap-1.5">
            <Label className="text-xs text-muted-foreground">Display mode</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={surfaceMode === "diecast" ? "default" : "secondary"}
                className="justify-start"
                onClick={() => onSurfaceModeChange("diecast")}
              >
                Default diecast color
              </Button>
              <Button
                type="button"
                variant={surfaceMode === "white_clay" ? "default" : "secondary"}
                className="justify-start"
                onClick={() => onSurfaceModeChange("white_clay")}
              >
                Plain white 3D model
              </Button>
            </div>
          </div>
        ) : null}

        {recolorable.map((part) => {
          const activeHex = selectedColors[part.name] ?? "";
          return (
            <div key={part.name} className="flex flex-col gap-2.5">
              {!singleWholeModel && (
                <span className="text-sm font-medium text-muted-foreground">
                  Part: {part.name} {activeHex ? `(${activeHex})` : "(original livery texture)"}
                </span>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {PAINT_SWATCHES.map((swatch) => {
                  const isSelected = activeHex.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <Button
                      key={swatch.name}
                      type="button"
                      variant={isSelected ? "default" : "outline"}
                      aria-label={`${swatch.name}${swatch.hex ? ` (${swatch.hex})` : ""}`}
                      title={swatch.name}
                      onClick={() => onColorChange(part.name, swatch.hex)}
                      className="h-9 gap-2 px-2.5"
                    >
                      <span
                        className="inline-block size-4 shrink-0 rounded-xs"
                        style={{
                          backgroundColor: swatch.hex || "transparent",
                          border: swatch.hex ? "none" : "1px solid currentColor",
                        }}
                      />
                      <span>{swatch.name}</span>
                    </Button>
                  );
                })}
                <Button variant="outline" asChild className="h-9 cursor-pointer gap-2 px-2.5">
                  <label>
                    <input
                      type="color"
                      aria-label={`Custom colour for ${part.name}`}
                      value={activeHex || "#d9381e"}
                      onChange={(e) => onColorChange(part.name, e.target.value)}
                      className="size-4 cursor-pointer bg-transparent p-0"
                    />
                    <span>Custom</span>
                  </label>
                </Button>
              </div>
            </div>
          );
        })}

        {onFinishChange ? (
          <>
            <Separator />
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">Surface finish:</span>
                {(["gloss", "spectraflame", "satin", "matte"] as const).map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset(preset)}
                    className="capitalize"
                  >
                    {preset}
                  </Button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-2 text-xs text-muted-foreground nums">
                  <Label className="text-xs text-muted-foreground">
                    Specular roughness ({(finishSettings.roughness ?? 0.22).toFixed(2)})
                  </Label>
                  <Slider
                    min={0.05}
                    max={1}
                    step={0.01}
                    value={[finishSettings.roughness ?? 0.22]}
                    onValueChange={([v]) => onFinishChange({ ...finishSettings, roughness: v })}
                  />
                </div>

                <div className="flex flex-col gap-2 text-xs text-muted-foreground nums">
                  <Label className="text-xs text-muted-foreground">
                    Metallic reflection ({(finishSettings.metalness ?? 0.35).toFixed(2)})
                  </Label>
                  <Slider
                    min={0}
                    max={1}
                    step={0.01}
                    value={[finishSettings.metalness ?? 0.35]}
                    onValueChange={([v]) => onFinishChange({ ...finishSettings, metalness: v })}
                  />
                </div>

                <div className="flex flex-col gap-2 text-xs text-muted-foreground nums">
                  <Label className="text-xs text-muted-foreground">
                    Clearcoat gloss ({finishSettings.clearcoat.toFixed(2)})
                  </Label>
                  <Slider
                    min={0}
                    max={1}
                    step={0.05}
                    value={[finishSettings.clearcoat]}
                    onValueChange={([v]) => onFinishChange({ ...finishSettings, clearcoat: v })}
                  />
                </div>

                <div className="flex flex-col gap-2 text-xs text-muted-foreground nums">
                  <Label className="text-xs text-muted-foreground">
                    Env ({finishSettings.envIntensity.toFixed(2)}×) · AO ({finishSettings.aoIntensity.toFixed(2)}×)
                  </Label>
                  <div className="flex items-center gap-3">
                    <Slider
                      aria-label="Environment reflection intensity"
                      min={0.2}
                      max={2.5}
                      step={0.05}
                      value={[finishSettings.envIntensity]}
                      onValueChange={([v]) => onFinishChange({ ...finishSettings, envIntensity: v })}
                      className="w-1/2"
                    />
                    <Slider
                      aria-label="Ambient occlusion intensity"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={[finishSettings.aoIntensity]}
                      onValueChange={([v]) => onFinishChange({ ...finishSettings, aoIntensity: v })}
                      className="w-1/2"
                    />
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : null}

        <p className="text-sm leading-relaxed text-muted-foreground">
          Tinting a textured or coated surface multiplies its base material tone and is not a physical repaint.
        </p>
      </CardContent>
    </Card>
  );
}
