import type { Metadata } from "next";

import { ImpressionFiche, type ParamsImpressionFiche } from "@/components/projets/impression-fiche";

export const metadata: Metadata = { title: "Journal de chantier" };

export default function JournalChantierImprime(props: ParamsImpressionFiche) {
  return <ImpressionFiche modele="journal" {...props} />;
}
