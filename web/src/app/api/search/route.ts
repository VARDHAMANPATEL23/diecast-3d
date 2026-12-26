import { NextResponse } from "next/server";
import { getCar, searchCars, WikiError } from "@/lib/wiki";

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const title = searchParams.get("title");
  const q = searchParams.get("q");

  try {
    if (title) {
      const car = await getCar(title);
      return NextResponse.json({ car }, { status: 200 });
    }
    if (q !== null) {
      const results = await searchCars(q);
      return NextResponse.json({ results }, { status: 200 });
    }
    return NextResponse.json({ error: "Provide ?q= or ?title= parameter." }, { status: 400 });
  } catch (err) {
    if (err instanceof WikiError) {
      const status =
        err.code === "INVALID_QUERY"
          ? 400
          : err.code === "NOT_FOUND"
            ? 404
            : err.code === "TIMEOUT"
              ? 504
              : 502;
      return NextResponse.json({ error: err.message, code: err.code }, { status });
    }
    return NextResponse.json({ error: "Wiki lookup failed." }, { status: 500 });
  }
}
