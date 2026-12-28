import type { Metadata } from "next";

import { PageFiche, type ParamsFiche } from "../page-fiche";

export const metadata: Metadata = { title: "Suivi des travaux" };

export default function PageSuiviChantier(props: ParamsFiche) {
  return <PageFiche modele="suivi" {...props} />;
}
