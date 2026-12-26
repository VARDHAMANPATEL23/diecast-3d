"use client";

import { useState } from "react";
import type { CarManifest } from "@/lib/library";
import type { WikiCarDetails } from "@/lib/wiki";

interface CarDetailsProps {
  manifest: CarManifest | null;
  wiki: WikiCarDetails | null;
  wikiError?: string | null;
  onRetryWiki?: () => void;
}

export function CarDetails({ manifest, wiki, wikiError, onRetryWiki }: CarDetailsProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const title = manifest?.name || wiki?.name || "Diecast Casting";
  const modelNo = manifest?.modelNumber || wiki?.modelNumber;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h2 className="text-[28px] font-medium tracking-tight text-[var(--ink)]">{title}</h2>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-[14px] text-[var(--muted)] nums">
          {modelNo ? <span>Model {modelNo}</span> : null}
          {manifest ? (
            <span>
              {manifest.dimensionsMm.length} × {manifest.dimensionsMm.width} ×{" "}
              {manifest.dimensionsMm.height} mm
            </span>
          ) : null}
          {wiki?.series ? <span>Series: {wiki.series}</span> : null}
          {wiki?.year ? <span>Year: {wiki.year}</span> : null}
        </div>
      </div>

      {wiki?.thumbnailUrl && !imgFailed ? (
        <div className="w-full max-w-sm overflow-hidden bg-[var(--surface)]">
          {/* Wiki images are display-only */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={wiki.thumbnailUrl}
            alt={`${title} reference photograph`}
            onError={() => setImgFailed(true)}
            className="h-48 w-full object-cover"
          />
        </div>
      ) : null}

      {wiki ? (
        <div className="flex flex-col gap-3">
          {wiki.summary ? (
            <p className="text-base leading-relaxed text-[var(--ink)]">{wiki.summary}</p>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-[14px] sm:grid-cols-3">
            {wiki.color ? (
              <div>
                <dt className="text-[var(--muted)]">Release colour</dt>
                <dd className="text-[var(--ink)]">{wiki.color}</dd>
              </div>
            ) : null}
            {wiki.wheelType ? (
              <div>
                <dt className="text-[var(--muted)]">Wheels</dt>
                <dd className="text-[var(--ink)]">{wiki.wheelType}</dd>
              </div>
            ) : null}
            {wiki.designer ? (
              <div>
                <dt className="text-[var(--muted)]">Designer</dt>
                <dd className="text-[var(--ink)]">{wiki.designer}</dd>
              </div>
            ) : null}
          </dl>
          <p className="text-[14px] text-[var(--muted)]">
            <a
              href={wiki.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="link-plain text-[var(--ink)]"
            >
              Hot Wheels Wiki
            </a>{" "}
            — {wiki.attribution}
          </p>
        </div>
      ) : wikiError ? (
        <div data-ui className="ui-panel flex items-center justify-between gap-4 p-4">
          <p className="text-[14px] text-[var(--ink)]">{wikiError}</p>
          {onRetryWiki ? (
            <button type="button" onClick={onRetryWiki} className="ui-btn px-3 py-1.5 text-[14px]">
              Retry wiki
            </button>
          ) : null}
        </div>
      ) : null}

      {manifest ? (
        <div className="flex flex-wrap gap-2 text-[14px] text-[var(--muted)]">
          <span>Parts: {manifest.parts.map((p) => p.name).join(", ")}</span>
          <span>·</span>
          <span>Built with {manifest.generator ?? "gemini-api"}</span>
        </div>
      ) : null}
    </section>
  );
}
