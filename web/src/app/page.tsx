import { listLibraryModels } from "@/lib/library";
import { StudioHome } from "@/components/StudioHome";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialModels = listLibraryModels();
  return <StudioHome initialModels={initialModels} />;
}
