import { NextResponse } from "next/server";
import { listLibraryModels } from "@/lib/library";

export async function GET(): Promise<NextResponse> {
  const models = listLibraryModels();
  return NextResponse.json({ models }, { status: 200 });
}
