import type { Metadata } from "next";

import { ListeFiches } from "@/components/projets/liste-fiches";

export const metadata: Metadata = { title: "Suivi des travaux" };

export default function PageListeSuivi() {
  return <ListeFiches modele="suivi" />;
}
