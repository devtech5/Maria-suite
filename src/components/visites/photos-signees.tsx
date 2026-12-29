"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

import { signerPhotosVisite } from "@/modules/projets/visites-actions";

const Adresses = createContext<Record<string, string>>({});

/** Fait signer une fois les photos du rapport. Les adresses ne passent jamais par le HTML de la page. */
export function PhotosSignees({ id, children }: { id: string; children: ReactNode }) {
  const [adresses, setAdresses] = useState<Record<string, string>>({});
  useEffect(() => {
    let monte = true;
    signerPhotosVisite(id)
      .then((r) => monte && setAdresses(r))
      .catch(() => undefined);
    return () => {
      monte = false;
    };
  }, [id]);
  return <Adresses value={adresses}>{children}</Adresses>;
}

export function PhotoSignee({ id, alt, className }: { id: string; alt: string; className?: string }) {
  const url = useContext(Adresses)[id];
  // eslint-disable-next-line @next/next/no-img-element -- adresse signée, de courte durée
  return <span className={`block overflow-hidden bg-black/[0.06] ${className}`}>{url && <img src={url} alt={alt} className="size-full object-cover" />}</span>;
}
