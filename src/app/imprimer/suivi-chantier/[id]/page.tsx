import type { Metadata } from "next";

import { ImpressionFiche, type ParamsImpressionFiche } from "@/components/projets/impression-fiche";

export const metadata: Metadata = { title: "Suivi des travaux" };

export default function SuiviChantierImprime(props: ParamsImpressionFiche) {
  return <ImpressionFiche modele="suivi" {...props} />;
}
