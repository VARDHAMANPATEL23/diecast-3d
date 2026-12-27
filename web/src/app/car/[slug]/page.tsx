import { notFound } from "next/navigation";
import { getServerApiBase } from "@/lib/aiSettings";
import { isValidSlug, readLibraryManifest, type CarManifest } from "@/lib/library";
import { getCar, WikiError, type WikiCarDetails } from "@/lib/wiki";
import { CarWorkspace } from "@/components/CarWorkspace";

export const dynamic = "force-dynamic";

export default async function CarPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ title?: string }>;
}) {
  const { slug } = await props.params;
  const { title } = await props.searchParams;

  if (!isValidSlug(slug)) {
    notFound();
  }

  const remoteBase = getServerApiBase();
  let manifest: CarManifest | null = null;
  let wiki: WikiCarDetails | null = null;
  let wikiError: string | null = null;

  if (remoteBase) {
    try {
      const res = await fetch(`${remoteBase}/api/models/${encodeURIComponent(slug)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { manifest?: CarManifest };
        manifest = data.manifest ?? null;
      }
    } catch {
      manifest = null;
    }
  } else {
    manifest = readLibraryManifest(slug);
  }

  const wikiLookupTitle = title?.trim() || manifest?.name || "";

  if (wikiLookupTitle) {
    if (remoteBase) {
      try {
        const res = await fetch(
          `${remoteBase}/api/search?title=${encodeURIComponent(wikiLookupTitle)}`,
          { cache: "no-store" },
        );
        if (res.ok) {
          const data = (await res.json()) as { car?: WikiCarDetails };
          wiki = data.car ?? null;
        } else if (res.status === 502 || res.status === 504) {
          const errData = (await res.json().catch(() => ({}))) as { detail?: string; error?: string };
          wikiError = errData.detail || errData.error || "Hot Wheels Wiki is unavailable.";
        }
      } catch {
        wikiError = "Could not reach backend search service.";
      }
    } else {
      try {
        wiki = await getCar(wikiLookupTitle);
      } catch (err) {
        if (err instanceof WikiError) {
          if (err.code === "TIMEOUT" || err.code === "UPSTREAM_ERROR") {
            wikiError = err.message;
          }
        }
      }
    }
  }

  return (
    <CarWorkspace
      slug={slug}
      titleQuery={wikiLookupTitle}
      initialManifest={manifest}
      initialWiki={wiki}
      initialWikiError={wikiError}
    />
  );
}
