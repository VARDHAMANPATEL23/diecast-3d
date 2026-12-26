import Link from "next/link";
import type { CarManifest } from "@/lib/library";
import type { WikiSearchResult } from "@/lib/wiki";

interface ResultListProps {
  libraryModels: CarManifest[];
  wikiResults: WikiSearchResult[];
  wikiError: string | null;
  onRetry?: () => void;
  searchedQuery?: string;
}

function slugFromTitle(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "diecast-car"
  );
}

export function ResultList({
  libraryModels,
  wikiResults,
  wikiError,
  onRetry,
  searchedQuery,
}: ResultListProps) {
  return (
    <div className="flex flex-col gap-5">
      {wikiError ? (
        <div data-ui className="ui-panel flex items-center justify-between gap-4 p-4" role="alert">
          <span className="text-sm text-[var(--ink)]">{wikiError}</span>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="ui-btn px-3.5 py-2 text-sm">
              Retry
            </button>
          ) : null}
        </div>
      ) : null}

      {libraryModels.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-[14px] font-medium text-[var(--muted)]">Ready 3D models in studio</h3>
          <ul className="flex flex-col gap-2">
            {libraryModels.map((model) => (
              <li key={model.slug}>
                <Link
                  href={`/car/${model.slug}`}
                  className="ui-row flex items-center justify-between gap-4 px-4 py-3 transition-transform active:scale-[0.99]"
                >
                  <div className="flex flex-col">
                    <span className="text-[16px] font-medium text-[var(--ink)]">{model.name}</span>
                    <span className="text-[14px] text-[var(--muted)] nums">
                      {model.modelNumber || model.casting} · {model.dimensionsMm.length} ×{" "}
                      {model.dimensionsMm.width} × {model.dimensionsMm.height} mm
                    </span>
                  </div>
                  <span className="ui-btn px-3 py-1.5 text-[14px] font-medium">Open 3D</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {wikiResults.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-[14px] font-medium text-[var(--muted)]">Hot Wheels Wiki matches</h3>
          <ul className="flex flex-col gap-2">
            {wikiResults.map((hit) => {
              const slug = slugFromTitle(hit.title);
              return (
                <li key={hit.pageId}>
                  <Link
                    href={`/car/${slug}?title=${encodeURIComponent(hit.title)}`}
                    className="ui-row flex items-center justify-between gap-4 px-4 py-3 transition-transform active:scale-[0.99]"
                  >
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[16px] font-medium text-[var(--ink)]">{hit.title}</span>
                      {hit.snippet ? (
                        <span className="line-clamp-1 text-[14px] text-[var(--muted)]">
                          {hit.snippet}
                        </span>
                      ) : null}
                    </div>
                    <span className="text-[14px] font-medium text-[var(--accent)]">Inspect</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {searchedQuery && !wikiError && wikiResults.length === 0 && libraryModels.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No matches found for “{searchedQuery}”. Generate a custom 3D model below using Gemini.
        </p>
      ) : null}
    </div>
  );
}
