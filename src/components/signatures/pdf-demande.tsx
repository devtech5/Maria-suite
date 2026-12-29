"use client";

import { useEffect, useState, type ReactNode } from "react";

import { ouvrirPdfDemande } from "@/modules/documents/signatures/actions";

import { PagesPdf } from "./pages-pdf";

/** Le PDF d'une demande, son adresse signée obtenue à l'ouverture et jamais posée dans la page. */
export function PdfDemande({ demandeId, version = "", calque }: { demandeId: string; /** Change quand le PDF change : l'adresse se redemande. */ version?: string; calque: (page: number) => ReactNode }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let actif = true;
    ouvrirPdfDemande(demandeId).then(
      (u) => actif && setUrl(u),
      () => actif && setUrl(null),
    );
    return () => {
      actif = false;
    };
  }, [demandeId, version]);

  if (url === undefined) return <p className="py-16 text-center text-sm text-[var(--encre-faible)]">Ouverture du document…</p>;
  if (url === null) return <p className="rounded-xl bg-danger-50 px-4 py-3 text-sm font-medium text-danger-600">Document indisponible dans le dépôt de fichiers.</p>;
  return <PagesPdf url={url} calque={calque} />;
}
