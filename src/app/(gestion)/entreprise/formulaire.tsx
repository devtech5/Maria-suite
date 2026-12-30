"use client";

import { useState } from "react";

import { Retour, useOperation } from "@/components/ui/operations";
import { imageMarque } from "@/lib/marque";
import { CLASSE_CHAMP_COMPACT } from "@/components/ui/primitives";
import { assombrir } from "@/components/impression/entete-document";
import { LogoEntete } from "@/components/impression/logo-entete";
import { lignesPied, siegeEnMention } from "@/lib/pied-document";
import { clavierMontant, montantSaisi } from "@/lib/saisie-montant";
import { modifierIdentite } from "@/lib/identite-actions";
import { domainePrincipal, reglages, symboleDevise } from "@/lib/reglages";

interface Identite {
  nom: string;
  formeJuridique: string;
  identifiantFiscal: string;
  rccm: string;
  numeroEmployeurSocial: string;
  regimeFiscal: string;
  adresse: string;
  ville: string;
  telephone: string;
  email: string;
  couleur: string;
  couleurSecondaire: string;
  piedDePage: string;
  slogan: string;
  siteWeb: string;
  /** Saisi en chiffres, espaces tolérées ; vide : non renseigné. */
  capitalSocial: string;
  /** Valeur nominale d'une part, saisie comme le capital ; vide : non renseignée. */
  valeurNominalePart: string;
  logo: string | null;
}

const POIDS_MAX = 384 * 1024;

/**
 * Réduit le logo dans le navigateur : 1 200 × 600 au plus, PNG s'il reste
 * léger (la transparence est gardée), sinon JPEG sur fond blanc. Le serveur
 * ne reçoit jamais la photo de 4 Mo prise au téléphone.
 *
 * 600 pixels de haut pour un logo imprimé sur 30 mm : environ 500 points par
 * pouce, net sur papier comme sur un écran haute densité. L'ancienne limite
 * (240 pixels) le rendait flou.
 */
async function reduireLogo(fichier: File): Promise<string> {
  const url = URL.createObjectURL(fichier);
  try {
    const image = await new Promise<HTMLImageElement>((ok, ko) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ko(new Error("Image illisible."));
      img.src = url;
    });
    const echelle = Math.min(1, 1200 / image.width, 600 / image.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * echelle));
    canvas.height = Math.max(1, Math.round(image.height * echelle));
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = canvas.toDataURL("image/png");
    if (png.length <= POIDS_MAX) return png;
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (const qualite of [0.9, 0.8, 0.7, 0.6]) {
      const jpeg = canvas.toDataURL("image/jpeg", qualite);
      if (jpeg.length <= POIDS_MAX) return jpeg;
    }
    throw new Error("Logo trop détaillé, même réduit : choisissez une image plus simple.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Champ({ libelle, aide, children }: { libelle: string; aide?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{libelle}</span>
      {children}
      {aide && <span className="mt-1 block text-xs text-[var(--encre-faible)]">{aide}</span>}
    </label>
  );
}

export function FormulaireIdentite({ initial, libelles }: { initial: Identite; libelles: { identifiantFiscal: string; sigle: string; registre: string } }) {
  const op = useOperation();
  const [v, setV] = useState(initial);
  const [logoChange, setLogoChange] = useState(false);
  const [erreurLogo, setErreurLogo] = useState<string | null>(null);
  const champ = (cle: keyof Identite) => ({
    value: (v[cle] as string) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const valeur = e.target.value;
      setV((p) => ({ ...p, [cle]: valeur }));
    },
    className: `${CLASSE_CHAMP_COMPACT} h-10 w-full`,
  });

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          op.lancer(
            () => modifierIdentite({
                ...v,
                capitalSocial: montantSaisi(v.capitalSocial),
                valeurNominalePart: montantSaisi(v.valeurNominalePart),
                logo: logoChange ? v.logo : undefined,
              }),
            () => setLogoChange(false),
          );
        }}
        className="space-y-4 rounded-xl border border-[var(--filet)] bg-[var(--surface)] p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Champ libelle="Raison sociale">
            <input required {...champ("nom")} />
          </Champ>
          <Champ libelle="Forme juridique" aide="SARL, SA, SAS, Entreprise individuelle…">
            <input {...champ("formeJuridique")} />
          </Champ>
          <Champ libelle={libelles.identifiantFiscal}>
            <input {...champ("identifiantFiscal")} />
          </Champ>
          <Champ libelle={`Registre du commerce (${libelles.registre})`}>
            <input {...champ("rccm")} placeholder={reglages().pays === "CI" ? "CI-ABJ-2024-B-12345" : undefined} />
          </Champ>
          <Champ libelle={reglages().pays === "CI" ? "N° employeur CNPS" : "N° employeur à la caisse sociale"} aide="Imprimé sur les bulletins de paie.">
            <input {...champ("numeroEmployeurSocial")} />
          </Champ>
          <Champ libelle="Régime d'imposition" aide={reglages().pays === "CI" ? "Réel normal, réel simplifié, TSU…" : undefined}>
            <input {...champ("regimeFiscal")} />
          </Champ>
          <Champ libelle="Téléphone">
            <input {...champ("telephone")} inputMode="tel" />
          </Champ>
          <Champ libelle={siegeEnMention(v.piedDePage) ? "Adresse du bureau secondaire" : "Adresse"} aide="Si le siège est ailleurs, écrivez « Siège social : … » dans les mentions de pied de page : cette adresse s'imprime alors comme « Bureau secondaire ».">
            <input {...champ("adresse")} />
          </Champ>
          <Champ libelle="Ville">
            <input {...champ("ville")} />
          </Champ>
          <Champ libelle="E-mail">
            <input {...champ("email")} type="email" />
          </Champ>
          <Champ libelle="Site internet">
            <input {...champ("siteWeb")} placeholder={`www.${domainePrincipal()}`} />
          </Champ>
          <Champ libelle={`Capital social (${symboleDevise()})`} aide="Imprimé avec le registre et l'identifiant fiscal, en bas de chaque document.">
            <input {...champ("capitalSocial")} inputMode={clavierMontant()} placeholder="1 000 000" />
          </Champ>
          <Champ libelle={`Valeur nominale d'une part (${symboleDevise()})`} aide="Pour la note annexe 13 : le nombre de parts se déduit du capital.">
            <input {...champ("valeurNominalePart")} inputMode={clavierMontant()} placeholder="10 000" />
          </Champ>
          <Champ libelle="Couleur primaire" aide="Raison sociale, titre et filet de l'en-tête.">
            <span className="flex items-center gap-2">
              <input type="color" value={v.couleur} onChange={(e) => setV({ ...v, couleur: e.target.value })} className="h-10 w-14 cursor-pointer rounded border border-[var(--filet)]" />
              <code className="text-xs">{v.couleur.toUpperCase()}</code>
            </span>
          </Champ>
          <Champ libelle="Couleur secondaire" aide="Filets d'accent de l'en-tête et du pied de page.">
            <span className="flex items-center gap-2">
              <input type="color" value={v.couleurSecondaire} onChange={(e) => setV({ ...v, couleurSecondaire: e.target.value })} className="h-10 w-14 cursor-pointer rounded border border-[var(--filet)]" />
              <code className="text-xs">{v.couleurSecondaire.toUpperCase()}</code>
            </span>
          </Champ>
        </div>

        <Champ libelle="Devise de l'entreprise" aide="La phrase en italique au pied du papier à en-tête.">
          <input {...champ("slogan")} />
        </Champ>

        <Champ libelle="Mentions de pied de page" aide="Siège social, coordonnées bancaires, conditions de vente : une mention par ligne, imprimées sous le filet doré, à la suite du registre et du capital.">
          <textarea {...champ("piedDePage")} rows={3} className={`${CLASSE_CHAMP_COMPACT} w-full py-2`} />
        </Champ>

        <div>
          <span className="mb-1 block text-sm font-medium">Logo</span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-[var(--filet)] px-3 text-sm font-medium hover:bg-[var(--surface-creuse)]">
              {v.logo ? "Remplacer" : "Choisir une image"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setErreurLogo(null);
                  try {
                    setV({ ...v, logo: await reduireLogo(f) });
                    setLogoChange(true);
                  } catch (erreur) {
                    setErreurLogo(erreur instanceof Error ? erreur.message : "Image illisible.");
                  }
                }}
              />
            </label>
            {v.logo && (
              <button
                type="button"
                onClick={() => {
                  setV({ ...v, logo: null });
                  setLogoChange(true);
                }}
                className="text-sm text-danger-600 hover:underline"
              >
                Retirer
              </button>
            )}
            <span className="text-xs text-[var(--encre-faible)]">
              PNG à fond transparent, 600 pixels de haut au moins pour rester net. Sans image déposée, les documents portent le logo vectoriel de la marque, net à toute taille.
            </span>
          </div>
          {erreurLogo && <p className="mt-1 text-xs text-danger-600">{erreurLogo}</p>}
        </div>

        <div className="flex items-center justify-end gap-3">
          {op.resultat && <Retour resultat={op.resultat} />}
          <button type="submit" disabled={op.enCours} className="h-cible rounded-lg bg-marque-600 px-5 text-sm font-semibold text-white disabled:opacity-50">
            {op.enCours ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      </form>

      <section aria-label="Aperçu" className="space-y-2">
        <p className="text-xs font-semibold uppercase text-[var(--encre-faible)]">Aperçu de l&apos;en-tête</p>
        <div className="relative isolate overflow-hidden rounded-xl bg-white p-5 text-[11px] leading-snug text-black shadow">
          {/* eslint-disable-next-line @next/next/no-img-element -- SVG statique */}
          <img src={imageMarque("filigrane")} alt="" aria-hidden className="pointer-events-none absolute -bottom-6 -right-10 -z-10 w-48 opacity-[0.06]" />
          <div className="flex items-center justify-between gap-4" style={{ color: v.couleur }}>
            <LogoEntete src={v.logo ?? imageMarque("logo")} alt="" className="max-h-20 max-w-40 object-contain" />
            <div className="text-right text-[10px] font-medium leading-4">
              <p className="mb-0.5 text-[12px] font-bold uppercase tracking-[0.12em]">{v.nom || "Raison sociale"}</p>
              {[[v.adresse, v.ville].filter(Boolean).join(", "), v.telephone, v.email, v.siteWeb].filter(Boolean).map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          </div>
          <div className="mt-3 h-0.5" style={{ background: v.couleurSecondaire }} />
          <div className="mt-3 text-right">
            <p className="text-base font-bold uppercase" style={{ color: v.couleur }}>
              Facture
            </p>
            <p className="font-mono">FAC-2026-00001</p>
          </div>
          <div className="mt-10 flex flex-col items-center gap-1.5 text-center">
            {v.slogan && (
              <p className="text-[11px] font-semibold italic" style={{ color: assombrir(v.couleurSecondaire) }}>
                {v.slogan}
              </p>
            )}
            <div className="h-0.5 w-full" style={{ background: v.couleurSecondaire }} />
            <div className="text-[8px] leading-3 text-[#5b6b7c]">
              {lignesPied({
                nom: v.nom,
                formeJuridique: v.formeJuridique.trim() || null,
                rccm: v.rccm.trim() || null,
                registre: libelles.registre,
                identifiantFiscal: v.identifiantFiscal.trim() || null,
                sigleFiscal: libelles.sigle,
                capital: v.capitalSocial.trim() ? `${v.capitalSocial.trim()} ${symboleDevise()}` : null,
                regimeFiscal: v.regimeFiscal.trim() || null,
                mentions: v.piedDePage,
                adresse: v.adresse.trim() || null,
                ville: v.ville.trim() || null,
                telephone: v.telephone.trim() || null,
                email: v.email.trim() || null,
                siteWeb: v.siteWeb.trim() || null,
              }).map((l) => (
                <p key={l}>{l}</p>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
