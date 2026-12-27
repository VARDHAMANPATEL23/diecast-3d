import { getServerApiBase } from "@/lib/aiSettings";
import { listLibraryModels, type CarManifest } from "@/lib/library";
import { StudioHome } from "@/components/StudioHome";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const remoteBase = getServerApiBase();
  let initialModels: CarManifest[] = [];

  if (remoteBase) {
    try {
      const res = await fetch(`${remoteBase}/api/models`, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { models?: CarManifest[] };
        initialModels = Array.isArray(data.models) ? data.models : [];
      }
    } catch {
      initialModels = [];
    }
  } else {
    initialModels = listLibraryModels();
  }

  return <StudioHome initialModels={initialModels} />;
}
