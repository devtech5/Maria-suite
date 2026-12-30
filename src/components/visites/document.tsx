import type { ReactNode } from "react";

import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { imageMarque } from "@/lib/marque";
import { FeuilleA4, montserrat } from "@/components/impression/feuille-a4";
import { LogoEntete } from "@/components/impression/logo-entete";
import { GrilleVisas } from "@/components/signatures/grille-visas";
import { fmtDateIso } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import type { CaseImprimee } from "@/modules/documents/visas/regles";
import { libellePosition } from "@/modules/projets/terrain-regles";
import type { VisiteVue } from "@/modules/projets/visites";
import { RECOMMANDATIONS_GENERALES } from "@/modules/projets/visites-recommandations";
import { AVIS_VISITE, ETATS_CONSTAT, OBJETS_VISITE, PRIORITES, part, photosDuConstat, photosEnOrdre, type Constat, type EtatConstat } from "@/modules/projets/visites-regles";

import { PhotoSignee, PhotosSignees } from "./photos-signees";
import { dateLocale } from "@/lib/reglages";

const CELLULE = "border border-black/30 px-[2mm] py-[1.2mm] align-top";
const TEINTE: Partial<Record<EtatConstat | "favorable" | "sous_reserve" | "defavorable" | "urgent", string>> = { conforme: "#17663c", favorable: "#17663c", sous_reserve: "#8a5a00", en_cours: "#8a5a00", a_reprendre: "#a02020", defavorable: "#a02020", urgent: "#a02020" };
const JOUR = dateLocale({ dateStyle: "short" });

const mesures = (c: Constat) => c.mesures.map((m) => `${m.libelle} : ${m.valeur} ${m.unite}`).join(" ; ");

/** Couleur de l'entreprise, posée une fois sur la feuille. */
const COULEUR = "var(--couleur-visite)";

const Section = ({ titre, children }: { titre: string; children: ReactNode }) => (
  <section className="mt-[5mm]">
    <h2 className="mb-[1.5mm] border-b border-black/15 pb-[0.8mm] text-[10pt] font-bold [break-after:avoid]" style={{ color: COULEUR }}>
      {titre}
    </h2>
    {children}
  </section>
);
const Tete = ({ colonnes }: { colonnes: [string, string][] }) => (
  <thead>
    <tr style={{ background: COULEUR }}>
      {colonnes.map(([libelle, largeur]) => (
        <th key={libelle} className={`px-[2mm] py-[1.3mm] text-left text-[8pt] font-bold text-white ${largeur}`}>
          {libelle}
        </th>
      ))}
    </tr>
  </thead>
);
const Etat = ({ cle, children }: { cle: string; children: ReactNode }) => (
  <span className="font-bold" style={{ color: TEINTE[cle as keyof typeof TEINTE] }}>
    {children}
  </span>
);
/** Le rapport sur papier à en-tête : une page pour le modèle court, couverture et détail pour le complet. */
export function DocumentVisite({ identite, visite: v, cases }: { identite: IdentiteEntreprise; visite: VisiteVue; cases: CaseImprimee[] }) {
  const d = v.donnees;
  const complet = d.modele === "complet";
  const photos = photosEnOrdre(d);
  const constats = d.constats.filter((c) => c.ouvrage || c.note || c.etat);
  const corps = [...new Set(constats.map((c) => c.corps))];

  const table = "w-full table-fixed border-collapse text-[8.5pt] [&_tr]:[break-inside:avoid]";

  return (
    <PhotosSignees id={v.id}>
      {complet && <Couverture identite={identite} visite={v} photo={photos[0]?.id} />}
      <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
        <div style={{ ["--couleur-visite" as string]: identite.couleur }} className={complet ? undefined : "[&_section]:mt-[3mm]"}>
        {/* La dernière page n'est pas toujours pleine : le fond de l'écran ne s'imprime pas dessous. */}
        <style>{"@media print { html, body { background: white !important } }"}</style>
        <TitreDocument identite={identite}>
          <p className="text-[14pt] font-bold uppercase tracking-wide">Rapport de visite</p>
          <p className="text-[9pt]">{v.numero ? `N° ${v.numero}` : "Brouillon, pas encore transmis"}</p>
        </TitreDocument>

        <p className="mt-[4mm] text-[12pt] font-bold">{v.site}</p>
        <table className={`${table} mt-[2mm]`}>
          <tbody>
            <tr>
              <Info libelle="Visite du">{fmtDateIso(v.jour)}</Info>
              <Info libelle="Objet">{OBJETS_VISITE[v.objet]}</Info>
              <Info libelle="Lieu">{d.lieu || "Non précisé"}</Info>
            </tr>
            {(complet || d.maitreOuvrage || d.contact || d.position) && (<tr>
              <Info libelle="Maître d'ouvrage">{d.maitreOuvrage || "Non précisé"}</Info>
              <Info libelle="Contact sur place">{d.contact || "Non précisé"}</Info>
              <Info libelle="Position GPS">{d.position ? libellePosition(d.position.latitudeMicro, d.position.longitudeMicro) : "Non relevée"}</Info>
            </tr>)}
            <tr>
              <td colSpan={3} className={CELLULE}>
                <b>Présents : </b>
                {d.presents.map((p) => (p.fonction ? `${p.nom} (${p.fonction})` : p.nom)).join(", ")}
              </td>
            </tr>
            {(v.projet || v.repere) && (
              <tr>
                <td colSpan={3} className={CELLULE}>
                  <b>{v.projet ? "Projet : " : "Chantier repéré : "}</b>
                  {v.projet ? `${v.projetCode} · ${v.projet}` : `${v.repereNumero} · ${v.repere}`}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        {!complet && <Photos titre="Photos" photos={photos} colonnes={3} />}

        {complet
          ? corps.map((nom) => (
              <Section key={nom} titre={nom || "Constats"}>
                <table className={table}>
                  <Tete colonnes={[["Ouvrage", "w-[38mm]"], ["État", "w-[27mm]"], ["Constat", ""], ["Photo", "w-[17mm]"]]} />
                  <tbody>
                    {constats
                      .filter((c) => c.corps === nom)
                      .map((c) => (
                        <tr key={c.id}>
                          <td className={CELLULE}>{c.ouvrage}</td>
                          <td className={CELLULE}>{c.etat && <Etat cle={c.etat}>{ETATS_CONSTAT[c.etat]}</Etat>}</td>
                          <td className={`${CELLULE} whitespace-pre-line`}>
                            {c.note}
                            {c.mesures.length > 0 && <span className="block text-black/70">{mesures(c)}</span>}
                          </td>
                          <td className={CELLULE}>{photosDuConstat(d, c.id)}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </Section>
            ))
          : constats.length > 0 && (
              <Section titre="Constats">
                <ol className="list-decimal space-y-[0.8mm] pl-[5mm] text-[9pt]">
                  {constats.map((c) => {
                    const renvoi = photosDuConstat(d, c.id);
                    return (
                      <li key={c.id} className="whitespace-pre-line">
                        {[c.ouvrage, c.note].filter(Boolean).join(" : ")}
                        {c.mesures.length > 0 && ` (${mesures(c)})`}
                        {renvoi && ` (photo ${renvoi})`}
                        {c.etat && (
                          <>
                            {" "}
                            <Etat cle={c.etat}>{ETATS_CONSTAT[c.etat]}</Etat>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </Section>
            )}

        {complet && <Photos titre="Photos" photos={photos} colonnes={2} />}

        {complet && d.lots.length > 0 && (
          <Section titre="Récapitulatif">
            <table className={table}>
              <Tete colonnes={[["Type d'ouvrage", "w-[42mm]"], ["Total", "w-[16mm]"], ["Répartition par stade", ""]]} />
              <tbody>
                {d.lots.map((l) => (
                  <tr key={l.id}>
                    <td className={CELLULE}>{l.type}</td>
                    <td className={CELLULE}>{l.total}</td>
                    <td className={CELLULE}>{l.stades.map((s) => `${s.libelle} : ${s.nombre}${l.total > 0 ? ` (${part(s.nombre, l.total)} %)` : ""}`).join(" ; ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}

        {!complet && d.travaux.length > 0 && (
          <Section titre="À faire">
            <ol className="list-decimal space-y-[0.8mm] pl-[5mm] text-[9pt]">
              {d.travaux.map((t) => (
                <li key={t.id}>
                  {t.libelle} {t.priorite === "urgent" && <Etat cle="urgent">Urgent</Etat>}
                  {(t.par || t.echeance) && <span className="text-black/70"> ({[t.par, t.echeance && `pour le ${fmtDateIso(t.echeance)}`].filter(Boolean).join(", ")})</span>}
                </li>
              ))}
            </ol>
          </Section>
        )}
        {complet && d.travaux.length > 0 && (
          <Section titre="Travail à faire">
            <table className={table}>
              <Tete colonnes={[["Travail", ""], ["Priorité", "w-[18mm]"], ["Par", "w-[38mm]"], ["Pour le", "w-[22mm]"]]} />
              <tbody>
                {d.travaux.map((t) => {
                  const renvoi = t.constatId ? photosDuConstat(d, t.constatId) : "";
                  return (
                    <tr key={t.id}>
                      <td className={CELLULE}>
                        {t.libelle}
                        {renvoi && ` (photo ${renvoi})`}
                      </td>
                      <td className={CELLULE}>{t.priorite === "urgent" ? <Etat cle="urgent">{PRIORITES.urgent}</Etat> : PRIORITES[t.priorite]}</td>
                      <td className={CELLULE}>{t.par}</td>
                      <td className={CELLULE}>{t.echeance && fmtDateIso(t.echeance)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>
        )}

        {v.pieces.length > 0 && (
          <Section titre="Pièces à fournir">
            <ul className="grid grid-cols-2 gap-x-[6mm] gap-y-[0.8mm] text-[8.5pt]">
              {v.pieces.map((p) => (
                <li key={p.nom} className="flex justify-between gap-[2mm]">
                  <span>{p.nom}</span>
                  <Etat cle={p.recueLe ? "conforme" : "en_cours"}>{p.recueLe ? "Reçue" : "Demandée"}</Etat>
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section titre="Avis et conclusion">
          <p className="whitespace-pre-line text-[9pt]">
            {d.avis && (
              <Etat cle={d.avis}>
                {AVIS_VISITE[d.avis]}.{" "}
              </Etat>
            )}
            {d.conclusion}
          </p>
        </Section>

        <GrilleVisas cases={cases} hauteur={complet ? "26mm" : "22mm"} className={complet ? "mt-[6mm]" : "pt-[1mm]"} />

        {d.recommandations && (
          <section className="[break-before:page] [&_section]:mt-[3.5mm]">
            <h2 className="mt-[6mm] text-[12pt] font-bold uppercase" style={{ color: identite.couleur }}>
              Annexe : recommandations générales
            </h2>
            {RECOMMANDATIONS_GENERALES.map((g) => (
              <Section key={g.titre} titre={g.titre}>
                <ul className="space-y-[0.9mm] text-[8pt]">
                  {g.points.map((p) => (
                    <li key={p.titre} className="[break-inside:avoid]">
                      <b>{p.titre}.</b> {p.texte}
                    </li>
                  ))}
                </ul>
              </Section>
            ))}
          </section>
        )}
        </div>
      </FeuilleA4>
    </PhotosSignees>
  );
}

function Info({ libelle, children }: { libelle: string; children: ReactNode }) {
  return (
    <td className={CELLULE}>
      <b className="block text-[7.5pt] text-black/60">{libelle}</b>
      {children}
    </td>
  );
}

function Photos({ titre, photos, colonnes }: { titre: string; photos: { id: string; numero: number; legende: string }[]; colonnes: 2 | 3 }) {
  if (photos.length === 0) return null;
  return (
    <Section titre={titre}>
      <ul className={`grid gap-x-[3mm] gap-y-[1mm] ${colonnes === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {photos.map((p) => (
          <li key={p.id} className="pt-[2mm] [break-inside:avoid]">
            <PhotoSignee id={p.id} alt={p.legende || `Photo ${p.numero}`} className={colonnes === 3 ? "h-[30mm]" : "h-[56mm]"} />
            <p className="mt-[0.8mm] text-[7.5pt] leading-tight">
              <b>Photo {p.numero}.</b> {p.legende}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/**
 * Couverture du rapport complet. Opaque et au-dessus (`z-10`) : à
 * l'impression, le pied et le filigrane de la feuille suivante sont fixés sur
 * toutes les pages, elle les cache sur la sienne.
 */
function Couverture({ identite, visite: v, photo }: { identite: IdentiteEntreprise; visite: VisiteVue; photo?: string }) {
  return (
    <section
      aria-label="Couverture"
      className={`${montserrat.className} relative z-10 mx-auto mb-6 h-[297mm] w-[210mm] overflow-hidden bg-white text-black shadow-lg [break-after:page] [print-color-adjust:exact] print:mb-0 print:shadow-none`}
    >
      <div className="absolute inset-y-0 right-0 w-[65mm]" style={{ background: identite.couleur }} />
      <LogoEntete src={identite.logo ?? imageMarque("logo")} alt={identite.nom} className="absolute left-[14mm] top-[14mm] max-h-[34mm] max-w-[70mm] object-contain" />
      <p className="absolute right-[14mm] top-[30mm] text-[30pt] font-medium text-white">{v.jour.slice(0, 4)}</p>
      <p className="absolute left-0 top-[62mm] w-[197mm] bg-[#dfe6ee] py-[5mm] pr-[7mm] text-right text-[20pt] font-bold uppercase" style={{ color: identite.couleur }}>
        Rapport de visite
      </p>
      {photo && <PhotoSignee id={photo} alt={v.site} className="absolute! left-[14mm] top-[88mm] h-[105mm] w-[176mm]" />}
      <div className="absolute bottom-[20mm] left-[14mm] w-[124mm]">
        <p className="text-[18pt] font-bold leading-tight" style={{ color: identite.couleur }}>
          {v.site}
        </p>
        <p className="mt-[2mm] text-[10pt]">{[v.lieu, OBJETS_VISITE[v.objet]].filter(Boolean).join(" · ")}</p>
      </div>
      <div className="absolute bottom-[20mm] right-[10mm] text-right text-[9pt] leading-relaxed text-white">
        <p>{v.numero ?? "Brouillon"}</p>
        <p>Visite du {fmtDateIso(v.jour)}</p>
        {v.transmisLe && <p>Rapport du {JOUR.format(v.transmisLe)}</p>}
      </div>
    </section>
  );
}
