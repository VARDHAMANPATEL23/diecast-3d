"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CarManifest } from "@/lib/library";
import type { WikiCarDetails } from "@/lib/wiki";
import { apiUrl } from "@/lib/aiSettings";
import { getBrowserModelBlobUrl, getBrowserModelManifest } from "@/lib/browserModels";
import { CarDetails } from "@/components/CarDetails";
import { CloudGenerator } from "@/components/CloudGenerator";
import {
  ColorPicker,
  DEFAULT_FINISH_SETTINGS,
  type FinishSettings,
} from "@/components/ColorPicker";
import { GarageModPanel } from "@/components/GarageModPanel";
import { DEFAULT_GARAGE_MODS, type GarageModState } from "@/lib/garageMods";

const Viewer = dynamic(() => import("@/components/Viewer").then((m) => m.Viewer), {
  ssr: false,
  loading: () => (
    <div data-ui className="ui-stage flex h-[480px] items-center justify-center rounded-xl p-6">
      <p className="text-sm text-muted-foreground">Loading 3D viewer...</p>
    </div>
  ),
});

interface CarWorkspaceProps {
  slug: string;
  titleQuery: string;
  initialManifest: CarManifest | null;
  initialWiki: WikiCarDetails | null;
  initialWikiError: string | null;
}

export function CarWorkspace({
  slug,
  titleQuery,
  initialManifest,
  initialWiki,
  initialWikiError,
}: CarWorkspaceProps) {
  const [manifest, setManifest] = useState<CarManifest | null>(initialManifest);
  const [wiki, setWiki] = useState<WikiCarDetails | null>(initialWiki);
  const [wikiError, setWikiError] = useState<string | null>(initialWikiError);
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [finishSettings, setFinishSettings] = useState<FinishSettings>(DEFAULT_FINISH_SETTINGS);
  const [garageMods, setGarageMods] = useState<GarageModState>(DEFAULT_GARAGE_MODS);
  const [exportNonce, setExportNonce] = useState(0);
  const [browserGlbUrl, setBrowserGlbUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    async function hydrateBrowserCar() {
      if (initialManifest && manifest?.createdAt === initialManifest.createdAt) {
        return;
      }
      if (!manifest) {
        const localManifest = getBrowserModelManifest(slug);
        if (localManifest && !cancelled) {
          setManifest(localManifest);
        }
      }
      const url = await getBrowserModelBlobUrl(manifest?.slug || slug);
      if (cancelled) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      if (url) {
        createdUrl = url;
        setBrowserGlbUrl(url);
      }
    }

    hydrateBrowserCar();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [initialManifest, manifest, slug]);

  const displayName = manifest?.name || wiki?.name || titleQuery || slug.replace(/-/g, " ");
  const glbUrl = manifest
    ? browserGlbUrl || apiUrl(`/api/models/${manifest.slug}/glb?v=${encodeURIComponent(manifest.createdAt)}`)
    : null;

  const retryWiki = async () => {
    setWikiError(null);
    const target = titleQuery || manifest?.name || slug.replace(/-/g, " ");
    try {
      const res = await fetch(apiUrl(`/api/search?title=${encodeURIComponent(target)}`));
      const data = await res.json();
      if (!res.ok) {
        setWikiError(data.error || data.detail || "Hot Wheels Wiki is unavailable.");
        return;
      }
      setWiki(data.car ?? null);
    } catch {
      setWikiError("Could not reach Hot Wheels Wiki.");
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--bg)] text-[var(--ink)]">
      <header className="wrap flex items-center justify-between py-6">
        <Link href="/" className="text-lg font-medium tracking-tight text-[var(--ink)]">
          Diecast 3D
        </Link>
        <nav aria-label="Workspace" className="flex items-center gap-6 text-[15px]">
          <Link href="/" className="nav-link">
            Back to studio
          </Link>
        </nav>
      </header>

      <main className="wrap flex-1 pb-20 pt-4">
        <div className="mb-10">
          <h1 className="section-title max-w-[24ch]">{displayName}</h1>
          <p className="mt-2 text-sm text-muted-foreground nums">
            {manifest?.modelNumber || wiki?.modelNumber || slug}
          </p>
        </div>

        <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <Viewer
              key={glbUrl ?? "none"}
              glbUrl={glbUrl}
              parts={manifest?.parts ?? []}
              selectedColors={selectedColors}
              finishSettings={finishSettings}
              garageMods={garageMods}
              exportNonce={exportNonce}
              carName={displayName}
            />
            {manifest ? (
              <>
                <ColorPicker
                  parts={manifest.parts}
                  selectedColors={selectedColors}
                  finishSettings={finishSettings}
                  surfaceMode={garageMods.surfaceMode}
                  onSurfaceModeChange={(surfaceMode) =>
                    setGarageMods((prev) => ({ ...prev, surfaceMode }))
                  }
                  onColorChange={(part, hex) =>
                    setSelectedColors((prev) => ({ ...prev, [part]: hex }))
                  }
                  onFinishChange={setFinishSettings}
                  onReset={() => {
                    setSelectedColors({});
                    setFinishSettings(DEFAULT_FINISH_SETTINGS);
                  }}
                />
                <GarageModPanel
                  mods={garageMods}
                  onChange={setGarageMods}
                  onExportGlb={() => setExportNonce((n) => n + 1)}
                />
              </>
            ) : null}
          </div>

          <div className="flex flex-col gap-8 lg:col-span-5">
            <CarDetails
              manifest={manifest}
              wiki={wiki}
              wikiError={wikiError}
              onRetryWiki={retryWiki}
            />
            <CloudGenerator
              defaultName={displayName}
              defaultModelNumber={manifest?.modelNumber || wiki?.modelNumber || ""}
              defaultSlug={slug}
              onGenerated={(nextManifest) => {
                setManifest(nextManifest);
                setSelectedColors({});
              }}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
