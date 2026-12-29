"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";

import { signerPhotosVisite } from "@/modules/projets/visites-actions";

import { EditeurVisite, type PropsEditeur } from "./editeur";

/** L'écran de saisie dans l'application : mêmes étapes que sans réseau, puis retour au rapport. */
export function SaisieVisite(props: Omit<PropsEditeur, "onFin" | "signer">) {
  const routeur = useRouter();
  const { id, version } = props;
  const signer = useCallback(() => signerPhotosVisite(id), [id]);
  return (
    <EditeurVisite
      {...props}
      signer={version === null ? undefined : signer}
      onFin={(issue) => {
        routeur.push(issue === "transmis" || issue === "enregistre" ? `/projets/visites/${id}` : "/projets/visites");
        routeur.refresh();
      }}
    />
  );
}
