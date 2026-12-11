import { publicDemoEnabled } from "@/lib/public-demo";
import { db } from "@/lib/db";
export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  if (publicDemoEnabled()) return new Response("This public demo runs in your browser.", { status: 404 });
  const { id } = await context.params;
  const mode = new URL(request.url).searchParams.get("mode") === "live" ? "live" : "demo";
  const row = db.prepare("SELECT pdf FROM campaigns WHERE mode=? AND id=?").get(mode, id);
  if (!row?.pdf) return new Response("Catalog unavailable.", { status: 404 });
  return new Response(new Uint8Array(row.pdf as Uint8Array), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="catalog.pdf"', "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }
  });
}
