"use client";

import { useState } from "react";
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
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
    <Card className="border-border bg-card">
      <CardHeader className="gap-2">
        <CardTitle className="text-2xl font-medium tracking-tight text-foreground">{title}</CardTitle>
        <div className="flex flex-wrap gap-2 text-sm text-muted-foreground nums">
          {modelNo ? <Badge variant="secondary">Model {modelNo}</Badge> : null}
          {manifest ? (
            <Badge variant="outline">
              {manifest.dimensionsMm.length} × {manifest.dimensionsMm.width} ×{" "}
              {manifest.dimensionsMm.height} mm
            </Badge>
          ) : null}
          {wiki?.series ? <Badge variant="outline">Series: {wiki.series}</Badge> : null}
          {wiki?.year ? <Badge variant="outline">Year: {wiki.year}</Badge> : null}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5">
        {wiki?.thumbnailUrl && !imgFailed ? (
          <div className="w-full max-w-sm overflow-hidden rounded-md bg-secondary">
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
              <p className="text-base leading-relaxed text-foreground">{wiki.summary}</p>
            ) : null}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
              {wiki.color ? (
                <div>
                  <dt className="text-muted-foreground">Release colour</dt>
                  <dd className="text-foreground">{wiki.color}</dd>
                </div>
              ) : null}
              {wiki.wheelType ? (
                <div>
                  <dt className="text-muted-foreground">Wheels</dt>
                  <dd className="text-foreground">{wiki.wheelType}</dd>
                </div>
              ) : null}
              {wiki.designer ? (
                <div>
                  <dt className="text-muted-foreground">Designer</dt>
                  <dd className="text-foreground">{wiki.designer}</dd>
                </div>
              ) : null}
            </dl>
            <p className="text-sm text-muted-foreground">
              <a
                href={wiki.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="link-plain text-foreground"
              >
                Hot Wheels Wiki
              </a>{" "}
              — {wiki.attribution}
            </p>
          </div>
        ) : wikiError ? (
          <Alert variant="destructive">
            <AlertDescription>{wikiError}</AlertDescription>
            {onRetryWiki ? (
              <AlertAction>
                <Button type="button" size="sm" onClick={onRetryWiki}>
                  Retry wiki
                </Button>
              </AlertAction>
            ) : null}
          </Alert>
        ) : null}

        {manifest ? (
          <>
            <Separator />
            <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
              <span>Parts: {manifest.parts.map((p) => p.name).join(", ")}</span>
              <span>·</span>
              <span>Built with {manifest.generator ?? "gemini-api"}</span>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
