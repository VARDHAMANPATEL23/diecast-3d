import Link from "next/link";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
        <Alert variant="destructive" className="items-center">
          <AlertDescription>{wikiError}</AlertDescription>
          {onRetry ? (
            <AlertAction>
              <Button type="button" size="sm" onClick={onRetry}>
                Retry
              </Button>
            </AlertAction>
          ) : null}
        </Alert>
      ) : null}

      {libraryModels.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">Ready 3D models in studio</h3>
          <ul className="flex flex-col gap-2">
            {libraryModels.map((model) => (
              <li key={model.slug}>
                <Card className="border-border bg-card transition-colors hover:bg-accent/50">
                  <CardContent className="p-0">
                    <Link
                      href={`/car/${model.slug}`}
                      className="flex items-center justify-between gap-4 px-4 py-3"
                    >
                      <div className="flex flex-col">
                        <span className="text-base font-medium text-foreground">{model.name}</span>
                        <span className="text-sm text-muted-foreground nums">
                          {model.modelNumber || model.casting} · {model.dimensionsMm.length} ×{" "}
                          {model.dimensionsMm.width} × {model.dimensionsMm.height} mm
                        </span>
                      </div>
                      <Button size="sm" asChild>
                        <span>Open 3D</span>
                      </Button>
                    </Link>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {wikiResults.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-muted-foreground">Hot Wheels Wiki matches</h3>
          <ul className="flex flex-col gap-2">
            {wikiResults.map((hit) => {
              const slug = slugFromTitle(hit.title);
              return (
                <li key={hit.pageId}>
                  <Card className="border-border bg-card transition-colors hover:bg-accent/50">
                    <CardContent className="p-0">
                      <Link
                        href={`/car/${slug}?title=${encodeURIComponent(hit.title)}`}
                        className="flex items-center justify-between gap-4 px-4 py-3"
                      >
                        <div className="flex flex-col gap-0.5">
                          <span className="text-base font-medium text-foreground">{hit.title}</span>
                          {hit.snippet ? (
                            <span className="line-clamp-1 text-sm text-muted-foreground">
                              {hit.snippet}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-sm font-medium text-primary">Inspect</span>
                      </Link>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {searchedQuery && !wikiError && wikiResults.length === 0 && libraryModels.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No matches found for “{searchedQuery}”. Generate a custom 3D model below using AI.
        </p>
      ) : null}
    </div>
  );
}
