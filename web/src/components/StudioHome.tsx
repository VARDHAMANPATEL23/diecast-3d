"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { CarManifest } from "@/lib/library";
import type { WikiSearchResult } from "@/lib/wiki";
import { apiUrl } from "@/lib/aiSettings";
import {
  getBrowserModelsServerSnapshot,
  getBrowserModelsSnapshot,
  parseBrowserModelsIndex,
  subscribeBrowserModels,
} from "@/lib/browserModels";
import { CloudGenerator } from "@/components/CloudGenerator";
import {
  ColorPicker,
  DEFAULT_FINISH_SETTINGS,
  type FinishSettings,
} from "@/components/ColorPicker";
import { ResultList } from "@/components/ResultList";
import { SearchBox } from "@/components/SearchBox";

const Viewer = dynamic(() => import("@/components/Viewer").then((m) => m.Viewer), {
  ssr: false,
  loading: () => (
    <div data-ui className="ui-stage flex h-[440px] items-center justify-center p-6">
      <p className="text-sm text-[var(--muted)]">Initializing 3D studio...</p>
    </div>
  ),
});

interface StudioHomeProps {
  initialModels: CarManifest[];
}

export function StudioHome({ initialModels }: StudioHomeProps) {
  const router = useRouter();
  const [serverModels, setServerModels] = useState<CarManifest[]>(initialModels);
  const rawBrowserModels = useSyncExternalStore(
    subscribeBrowserModels,
    getBrowserModelsSnapshot,
    getBrowserModelsServerSnapshot,
  );
  const models = useMemo(() => {
    const browserSaved = parseBrowserModelsIndex(rawBrowserModels);
    if (browserSaved.length === 0) return serverModels;
    const seen = new Set(browserSaved.map((m) => m.slug));
    return [...browserSaved, ...serverModels.filter((m) => !seen.has(m.slug))];
  }, [rawBrowserModels, serverModels]);
  const [wikiResults, setWikiResults] = useState<WikiSearchResult[]>([]);
  const [wikiError, setWikiError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [finishSettings, setFinishSettings] = useState<FinishSettings>(DEFAULT_FINISH_SETTINGS);

  const featuredModel = models[0] ?? null;

  const matchingLibraryModels = useMemo(() => {
    const q = searchedQuery.trim().toLowerCase();
    if (!q) return models;
    return models.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.modelNumber.toLowerCase().includes(q) ||
        m.casting.toLowerCase().includes(q) ||
        m.slug.toLowerCase().includes(q),
    );
  }, [models, searchedQuery]);

  const runSearch = async (query: string) => {
    setSearchedQuery(query);
    setSearching(true);
    setWikiError(null);
    try {
      const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(query)}`));
      const data = await res.json();
      if (!res.ok) {
        setWikiError(data.error || data.detail || "Hot Wheels Wiki is unavailable.");
        setWikiResults([]);
        return;
      }
      setWikiResults(Array.isArray(data.results) ? data.results : []);
    } catch {
      setWikiError("Could not reach Hot Wheels Wiki.");
      setWikiResults([]);
    } finally {
      setSearching(false);
    }
  };

  const activeHex = selectedColors.body;

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Navigation */}
      <header className="wrap flex items-center justify-between gap-4 py-6">
        <Link href="/" className="whitespace-nowrap text-[16px] font-medium tracking-tight text-[var(--ink)]">
          Diecast 3D
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-4 text-[14px] sm:gap-6 sm:text-[16px]">
          <a href="#lookup" className="nav-link whitespace-nowrap">
            Search
          </a>
          <a href="#showcase" className="nav-link whitespace-nowrap">
            Showcase
          </a>
          <a href="#pipeline" className="nav-link hidden whitespace-nowrap sm:inline">
            Pipeline
          </a>
          <a href="#generate" className="nav-link whitespace-nowrap">
            Build 3D
          </a>
        </nav>
      </header>

      <main>
        {/* Hero: Fragment on a shaped stage */}
        <section id="lookup" className="wrap pt-8 pb-16 lg:pt-14 lg:pb-24">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-8">
            <div className="lg:col-span-5 lg:pt-8">
              <h1 className="display-title lines max-w-[20ch]">
                <span className="line">
                  <span data-line style={{ ["--i" as string]: 0 }}>
                    Diecast castings,
                  </span>
                </span>
                <span className="line">
                  <span data-line style={{ ["--i" as string]: 1 }}>
                    built in 3D
                  </span>
                </span>
              </h1>
              <p
                data-rise
                style={{ ["--i" as string]: 2 }}
                className="mt-6 max-w-[38ch] text-[16px] leading-relaxed text-[var(--muted)]"
              >
                Search any Hot Wheels name, model number, or card photo, then orbit and recolour a Gemini-built 3D model.
              </p>
              <div data-rise style={{ ["--i" as string]: 3 }} className="mt-7 flex flex-wrap gap-4">
                <a href="#showcase" className="button-primary text-[16px]">
                  Inspect live model
                </a>
                {featuredModel ? (
                  <Link
                    href={`/car/${featuredModel.slug}`}
                    className="inline-flex min-h-12 items-center px-2 text-[16px] link-plain"
                  >
                    Open {featuredModel.modelNumber || featuredModel.name}
                  </Link>
                ) : null}
              </div>
            </div>

            <div className="shaped-stage p-6 sm:p-10 lg:col-span-7 lg:mt-6 lg:p-12">
              <div className="flex flex-col gap-5">
                <SearchBox onSearch={runSearch} loading={searching} />
                <ResultList
                  libraryModels={matchingLibraryModels}
                  wikiResults={wikiResults}
                  wikiError={wikiError}
                  searchedQuery={searchedQuery}
                  onRetry={searchedQuery ? () => runSearch(searchedQuery) : undefined}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Showcase: One control blown up + real collector world photos */}
        <section id="showcase" className="bg-[var(--surface)] py-20 lg:py-28">
          <div className="wrap flex flex-col gap-12">
            <div className="grid grid-cols-1 items-end gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <h2 data-reveal style={{ ["--i" as string]: 0 }} className="section-title">
                  {activeHex ? "Custom coat active" : "Live finish tint"}
                </h2>
                <p
                  data-reveal
                  style={{ ["--i" as string]: 1 }}
                  className="mt-4 max-w-[44ch] text-[16px] text-[var(--muted)]"
                >
                  {featuredModel
                    ? `Orbit the Gemini-compiled ${featuredModel.name} (${featuredModel.modelNumber}) mesh and switch its body tint live in WebGL.`
                    : "Generate a casting below to inspect its multi-part 3D mesh."}
                </p>
              </div>
              <div data-reveal style={{ ["--i" as string]: 2 }} className="lg:col-span-6">
                {featuredModel ? (
                  <ColorPicker
                    parts={featuredModel.parts}
                    selectedColors={selectedColors}
                    finishSettings={finishSettings}
                    onColorChange={(part, hex) =>
                      setSelectedColors((prev) => ({ ...prev, [part]: hex }))
                    }
                    onFinishChange={setFinishSettings}
                    onReset={() => {
                      setSelectedColors({});
                      setFinishSettings(DEFAULT_FINISH_SETTINGS);
                    }}
                  />
                ) : null}
              </div>
            </div>

            <div data-reveal style={{ ["--i" as string]: 3 }}>
              <Viewer
                key={featuredModel?.slug ?? "none"}
                glbUrl={featuredModel ? apiUrl(`/api/models/${featuredModel.slug}/glb`) : null}
                parts={featuredModel?.parts ?? []}
                selectedColors={selectedColors}
                finishSettings={finishSettings}
                carName={featuredModel?.name ?? "Diecast Studio"}
              />
            </div>

            {/* Real-world collector photography grid (4 verified CC images) */}
            <div className="grid grid-cols-1 gap-6 pt-4 md:grid-cols-12">
              <figure
                data-reveal
                style={{ ["--i" as string]: 0 }}
                className="shutter photo-frame md:col-span-6"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/hot-wheels-mainline-2013-chevy-camaro.jpg"
                  width={1920}
                  height={1440}
                  alt="Metallic red 1:64 scale Hot Wheels Chevy Camaro diecast car"
                  className="h-72 w-full object-cover sm:h-80"
                />
              </figure>
              <figure
                data-reveal
                style={{ ["--i" as string]: 1 }}
                className="photo-frame md:col-span-3"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/assets/chevy-camaro-hot-wheels-car-1-2018.jpg"
                  width={1920}
                  height={2880}
                  loading="lazy"
                  alt="Hot Wheels 50th Anniversary orange Camaro show car"
                  className="h-72 w-full object-cover sm:h-80"
                />
              </figure>
              <div className="grid grid-cols-1 gap-6 md:col-span-3">
                <figure
                  data-reveal
                  style={{ ["--i" as string]: 2 }}
                  className="photo-frame"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/hot-wheels-modellauto.jpg"
                    width={1920}
                    height={1156}
                    loading="lazy"
                    alt="Classic purple Hot Wheels race prototype diecast model"
                    className="h-36 w-full object-cover"
                  />
                </figure>
                <figure
                  data-reveal
                  style={{ ["--i" as string]: 3 }}
                  className="photo-frame"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/panoz-avezzano-racecar-2-cropped.jpg"
                    width={1920}
                    height={1246}
                    loading="lazy"
                    alt="Panoz Avezzano racecar front silhouette on track"
                    className="h-36 w-full object-cover"
                  />
                </figure>
              </div>
            </div>
          </div>
        </section>

        {/* How it works: One card, four fields */}
        <section id="pipeline" className="py-12 lg:py-20">
          <div className="wrap mb-8">
            <h2 data-reveal style={{ ["--i" as string]: 0 }} className="section-title">
              Four cloud stages
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4">
            <article className="strip-field flex min-h-[340px] flex-col justify-between bg-[var(--bg)] p-7">
              <p data-reveal style={{ ["--i" as string]: 0 }} className="text-[22px] font-medium">
                First, read the card.
              </p>
              <div data-ui className="strip-card ui-panel my-6 p-4">
                <p className="text-[16px] font-medium text-[var(--ink)]">JJL13-N7C5</p>
                <p className="mt-1 text-[14px] text-[var(--muted)]">
                  JPG/PNG signature verified · 1600 px max upload
                </p>
              </div>
              <p className="text-[16px] text-[var(--muted)]">
                Gemini Vision extracts casting name and card number from package photos.
              </p>
            </article>

            <article className="strip-field flex min-h-[340px] flex-col justify-between bg-[var(--surface)] p-7">
              <p data-reveal style={{ ["--i" as string]: 1 }} className="text-[22px] font-medium">
                Next, extract scale.
              </p>
              <div data-ui className="strip-card ui-panel my-6 p-4">
                <p className="text-[16px] font-medium text-[var(--ink)] nums">81.75 × 37.78 × 20.53 mm</p>
                <p className="mt-1 text-[14px] text-[var(--muted)]">
                  1:64 proportions and silhouette cues
                </p>
              </div>
              <p className="text-[16px] text-[var(--muted)]">
                Multimodal analysis captures overall length, track width, canopy rake, and finish.
              </p>
            </article>

            <article className="strip-field flex min-h-[340px] flex-col justify-between bg-[var(--surface-2)] p-7">
              <p data-reveal style={{ ["--i" as string]: 2 }} className="text-[22px] font-medium">
                Then, loft the shell.
              </p>
              <div data-ui className="strip-card ui-panel my-6 p-4">
                <p className="text-[16px] font-medium text-[var(--ink)]">5 named parts</p>
                <p className="mt-1 text-[14px] text-[var(--muted)]">
                  body · glass · wheels · chassis · trim
                </p>
              </div>
              <p className="text-[16px] text-[var(--muted)]">
                Structured JSON outputs smooth loft stations, spoked wheel sets, and aero fins.
              </p>
            </article>

            <article className="strip-field flex min-h-[340px] flex-col justify-between bg-[var(--surface-3)] p-7">
              <p data-reveal style={{ ["--i" as string]: 3 }} className="text-[22px] font-medium">
                Finally, ship glTF.
              </p>
              <div data-ui className="strip-card ui-panel my-6 p-4">
                <p className="text-[16px] font-medium text-[var(--ink)]">model.glb</p>
                <p className="mt-1 text-[14px] text-[var(--muted)]">
                  +Y up · base at y=0 · metres scale
                </p>
              </div>
              <p className="text-[16px] text-[var(--muted)]">
                Pure binary glTF 2.0 compiler writes grounded meshes ready for WebGL inspection.
              </p>
            </article>
          </div>
        </section>

        {/* CTA: First step, already open */}
        <section id="generate" className="bg-[var(--accent)] py-20 text-[var(--accent-ink)] lg:py-28">
          <div className="wrap grid grid-cols-1 items-end gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <h2 data-reveal style={{ ["--i" as string]: 0 }} className="section-title">
                Build your
                <br />
                next car
              </h2>
              <p
                data-reveal
                style={{ ["--i" as string]: 1 }}
                className="mt-5 max-w-[40ch] text-[16px]"
              >
                Enter a Hot Wheels name or model number, optionally attach car photos, and Gemini compiles a fresh 3D model into your library.
              </p>
            </div>
            <div data-reveal style={{ ["--i" as string]: 2 }} className="lg:col-span-6">
              <CloudGenerator
                onGenerated={(manifest) => {
                  setServerModels((prev) => [manifest, ...prev.filter((m) => m.slug !== manifest.slug)]);
                  router.push(`/car/${manifest.slug}`);
                }}
              />
            </div>
          </div>
        </section>
      </main>

      {/* Footer: A footer of tiles */}
      <footer className="wrap py-8">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
          <div className="flex min-h-[180px] flex-col justify-between bg-[var(--surface)] p-6 md:col-span-5">
            <p className="text-[22px] font-medium leading-snug">
              All-cloud Gemini API 3D synthesis for diecast collectors.
            </p>
            <p className="text-[14px] text-[var(--muted)]">
              Wiki data from{" "}
              <a
                href="https://hotwheels.fandom.com"
                target="_blank"
                rel="noreferrer"
                className="link-plain text-[var(--ink)]"
              >
                Hot Wheels Wiki
              </a>{" "}
              (CC BY-SA). Wiki images are display-only.
            </p>
          </div>

          <div className="flex min-h-[180px] flex-col justify-between bg-[var(--surface)] p-6 md:col-span-3">
            <p className="text-[14px] text-[var(--muted)]">Studio routes</p>
            <ul className="flex flex-col gap-2 text-[16px]">
              <li>
                <a href="#lookup" className="nav-link">
                  Search &amp; Scan
                </a>
              </li>
              <li>
                <a href="#showcase" className="nav-link">
                  3D Finish Tint
                </a>
              </li>
              <li>
                <a href="#generate" className="nav-link">
                  Cloud Generator
                </a>
              </li>
            </ul>
          </div>

          <div className="flex min-h-[180px] flex-col justify-between bg-[var(--surface)] p-6 md:col-span-4">
            <p className="text-[14px] text-[var(--muted)]">Photo credits</p>
            <p className="text-[14px] leading-relaxed text-[var(--muted)]">
              Pictures:{" "}
              <a
                href="https://commons.wikimedia.org/w/index.php?curid=2551467"
                target="_blank"
                rel="noreferrer"
                className="link-plain text-[var(--ink)]"
              >
                “Hot Wheels Modellauto”
              </a>{" "}
              by Stefan-Xp (CC BY-SA 3.0);{" "}
              <a
                href="https://commons.wikimedia.org/w/index.php?curid=151673015"
                target="_blank"
                rel="noreferrer"
                className="link-plain text-[var(--ink)]"
              >
                “HOT WHEELS MAINLINE 2013 - CHEVY CAMARO”
              </a>{" "}
              by BenedictLiang (CC0);{" "}
              <a
                href="https://commons.wikimedia.org/w/index.php?curid=68294781"
                target="_blank"
                rel="noreferrer"
                className="link-plain text-[var(--ink)]"
              >
                “Chevy Camaro Hot Wheels car”
              </a>{" "}
              by Joe Ross (CC BY-SA 2.0);{" "}
              <a
                href="https://commons.wikimedia.org/w/index.php?curid=173073683"
                target="_blank"
                rel="noreferrer"
                className="link-plain text-[var(--ink)]"
              >
                “Panoz Avezzano racecar”
              </a>{" "}
              by MIDWST.BLUR (CC BY 2.0).
            </p>
          </div>

          <div className="flex min-h-[160px] items-center bg-[var(--ink)] px-6 py-8 text-[var(--bg)] md:col-span-8">
            <span className="text-[clamp(2.5rem,7vw,5.5rem)] font-medium leading-none tracking-tight">
              Diecast 3D
            </span>
          </div>

          <Link
            href={featuredModel ? `/car/${featuredModel.slug}` : "#generate"}
            className="flex min-h-[160px] flex-col justify-between bg-[var(--accent)] p-6 text-[var(--accent-ink)] transition-transform active:scale-[0.99] md:col-span-4"
          >
            <span className="text-[22px] font-medium">Open featured car</span>
            <span className="flex justify-end" aria-hidden="true">
              <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
                <path
                  d="M6 18H28M28 18L18 8M28 18L18 28"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="square"
                />
              </svg>
            </span>
          </Link>
        </div>
      </footer>
    </div>
  );
}
