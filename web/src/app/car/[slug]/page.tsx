import { notFound } from "next/navigation";
import { isValidSlug, readLibraryManifest } from "@/lib/library";
import { getCar, WikiError } from "@/lib/wiki";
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

  const manifest = readLibraryManifest(slug);
  const wikiLookupTitle = title?.trim() || manifest?.name || "";

  let wiki = null;
  let wikiError: string | null = null;
  if (wikiLookupTitle) {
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
