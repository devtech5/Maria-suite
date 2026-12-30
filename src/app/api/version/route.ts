import { VERSION_APPLICATION } from "@/lib/version";

export const dynamic = "force-dynamic";

/** La version en service. Publique, comme le code qui la porte déjà ; aucune donnée. */
export function GET() {
  return Response.json({ version: VERSION_APPLICATION }, { headers: { "Cache-Control": "no-store" } });
}
