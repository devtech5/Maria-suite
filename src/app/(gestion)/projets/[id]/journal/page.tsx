import type { Metadata } from "next";

import { PageFiche, type ParamsFiche } from "../page-fiche";

export const metadata: Metadata = { title: "Journal de chantier" };

export default function PageJournalChantier(props: ParamsFiche) {
  return <PageFiche modele="journal" {...props} />;
}
