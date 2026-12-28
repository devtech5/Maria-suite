import type { Metadata } from "next";

import { ListeFiches } from "@/components/projets/liste-fiches";

export const metadata: Metadata = { title: "Journal de chantier" };

export default function PageListeJournal() {
  return <ListeFiches modele="journal" />;
}
