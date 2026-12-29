"use client";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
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
    <Card data-ui className="border-border bg-card">
      <CardHeader className="items-center">
        <CardTitle className="text-base font-medium">Garage &amp; Modding Studio</CardTitle>
        <CardAction>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onChange(DEFAULT_GARAGE_MODS)}
          >
            Reset mods
          </Button>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label className="text-sm text-muted-foreground">Livery &amp; decal wrap</Label>
          <div className="flex flex-wrap gap-2">
            {LIVERY_PRESETS.map((preset) => {
              const active = mods.liveryPreset === preset.id;
              return (
                <Button
                  key={preset.id}
                  type="button"
                  size="sm"
                  variant={active ? "default" : "outline"}
                  onClick={() =>
                    onChange({ ...mods, liveryPreset: preset.id as LiveryPresetId })
                  }
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
        </div>

        {mods.liveryPreset !== "original" && mods.liveryPreset !== "clean" ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="garage-decal-text" className="text-xs text-muted-foreground">
                Door / badge lettering
              </Label>
              <Input
                id="garage-decal-text"
                type="text"
                maxLength={14}
                value={mods.customDecalText}
                onChange={(e) => onChange({ ...mods, customDecalText: e.target.value })}
                placeholder="e.g. K&N / 80 / MAXIMA"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="garage-sticker-file" className="text-xs text-muted-foreground">
                Upload custom sticker PNG/JPG
              </Label>
              <Input
                id="garage-sticker-file"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleStickerUpload(e.target.files?.[0])}
                className="cursor-pointer"
              />
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2">
          <Label className="text-sm text-muted-foreground">Wheel rim finish</Label>
          <div className="flex flex-wrap gap-2">
            {RIM_SWATCHES.map((rim) => {
              const active = mods.rimColorHex.toLowerCase() === rim.hex.toLowerCase();
              return (
                <Button
                  key={rim.name}
                  type="button"
                  variant={active ? "default" : "outline"}
                  onClick={() => onChange({ ...mods, rimColorHex: rim.hex })}
                  className="h-9 gap-2 px-2.5"
                >
                  <span
                    className="inline-block size-3.5 shrink-0 rounded-xs"
                    style={{
                      backgroundColor: rim.hex || "transparent",
                      border: rim.hex ? "none" : "1px solid currentColor",
                    }}
                  />
                  <span>{rim.name}</span>
                </Button>
              );
            })}
          </div>
        </div>

        <Separator />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            <Label className="text-xs text-muted-foreground nums">
              Ride height ({mods.rideHeightMm > 0 ? `+${mods.rideHeightMm.toFixed(1)}` : mods.rideHeightMm.toFixed(1)} mm)
            </Label>
            <Slider
              aria-label="Ride height"
              min={-1.2}
              max={1.8}
              step={0.1}
              value={[mods.rideHeightMm]}
              onValueChange={([v]) => onChange({ ...mods, rideHeightMm: v })}
            />
          </div>

          <div className="flex flex-col gap-2 text-xs text-muted-foreground">
            <Label className="text-xs text-muted-foreground nums">
              Wheel track stance ({mods.wheelTrackScale.toFixed(2)}x)
            </Label>
            <Slider
              aria-label="Wheel track stance"
              min={0.94}
              max={1.1}
              step={0.01}
              value={[mods.wheelTrackScale]}
              onValueChange={([v]) => onChange({ ...mods, wheelTrackScale: v })}
            />
          </div>
        </div>

        {onExportGlb ? (
          <Button
            type="button"
            size="lg"
            disabled={exporting}
            onClick={onExportGlb}
            className="h-10 w-full"
          >
            {exporting ? "Exporting modded GLB..." : "Download modded .glb"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
