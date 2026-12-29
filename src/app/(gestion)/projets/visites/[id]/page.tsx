import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { BarreVisas } from "@/components/signatures/barre-visas";
import { Visionneuse } from "@/components/ui/fichiers";
import { EnTetePage, Pastille } from "@/components/ui/primitives";
import { PiecesVisite, RelireVisite, SupprimerVisite } from "@/components/visites/gestes";
import { TON_VISITE } from "@/components/visites/liste";
import { fmtDateIso } from "@/lib/format";
import { visasDeFiche } from "@/modules/documents/visas/ecran";
import { ficheRapportVisite } from "@/modules/documents/visas/fiches";
import { titulairesVisas } from "@/modules/documents/visas/postes";
import { libellePosition, lienCarte } from "@/modules/projets/terrain-regles";
import { visiteDe } from "@/modules/projets/visites";
import { accesVisites } from "@/modules/projets/visites-acces";
import { signerPhotosVisite } from "@/modules/projets/visites-actions";
import { AVIS_VISITE, ETATS_CONSTAT, LIBELLE_STATUT_VISITE, OBJETS_VISITE, estIdentifiant, part, peutModifierVisite, peutSupprimerVisite, photosDuConstat, photosEnOrdre } from "@/modules/projets/visites-regles";

export const metadata: Metadata = { title: "Rapport de visite" };

const SECOND = "h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]";
const TON_ETAT = { conforme: "valide", en_cours: "neutre", a_reprendre: "danger", non_commence: "neutre" } as const;
const TON_AVIS = { favorable: "valide", sous_reserve: "alerte", defavorable: "danger" } as const;

function Bloc({ titre, id, children }: { titre: string; id?: string; children: ReactNode }) {
  return (
    <section id={id} className="mb-5 scroll-mt-20 rounded-2xl border border-[var(--filet)] bg-[var(--surface)] p-4 shadow-sm">
      <h2 className="mb-2 text-sm font-semibold">{titre}</h2>
      {children}
    </section>
  );
}

export default async function PageVisite({ params }: PageProps<"/projets/visites/[id]">) {
  const { id } = await params;
  if (!estIdentifiant(id)) notFound();
  const { session, acteur } = await accesVisites();
  const v = await visiteDe(session.organizationId, acteur, id);
  if (!v) notFound();
  const d = v.donnees;
  const etat = await visasDeFiche(ficheRapportVisite(await titulairesVisas(session.organizationId), v));
  const signable = v.statut === "transmis" || v.statut === "valide";
  const infos: [string, ReactNode][] = [
    ["Objet", OBJETS_VISITE[v.objet]],
    ["Lieu", d.lieu],
    ["Maître d'ouvrage", d.maitreOuvrage],
    ["Contact sur place", d.contact],
    ["Présents", d.presents.map((p) => (p.fonction ? `${p.nom} (${p.fonction})` : p.nom)).join(", ")],
    [
      "Position GPS",
      d.position && (
        <a href={lienCarte(d.position.latitudeMicro, d.position.longitudeMicro)} target="_blank" rel="noreferrer" className="text-marque-600 hover:underline dark:text-[var(--encre)]">
          {libellePosition(d.position.latitudeMicro, d.position.longitudeMicro)}
        </a>
      ),
    ],
    [
      "Projet",
      v.projetId && v.projet && (
        <Link href={`/projets/${v.projetId}`} className="text-marque-600 hover:underline dark:text-[var(--encre)]">
          {v.projetCode} · {v.projet}
        </Link>
      ),
    ],
    ["Chantier repéré", v.repere && `${v.repereNumero} · ${v.repere}`],
  ];

  return (
    <div className="mx-auto max-w-4xl">
      <p className="mb-2 text-sm">
        <Link href="/projets/visites" className="text-marque-600 hover:underline dark:text-[var(--encre)]">
          ← Rapports de visite
        </Link>
      </p>
      <EnTetePage
        titre={v.site}
        sousTitre={[v.numero, `visite du ${fmtDateIso(v.jour)}`, v.redacteur].filter(Boolean).join(" · ")}
        actions={
          <>
            {peutModifierVisite(acteur, v) && (
              <Link href={`/projets/visites/${id}/modifier`} className={SECOND}>
                {v.statut === "brouillon" ? "Continuer la saisie" : "Corriger"}
              </Link>
            )}
            <Link href={`/imprimer/rapport-visite/${id}`} className={SECOND}>
              Aperçu et PDF
            </Link>
            {peutSupprimerVisite(acteur, v) && <SupprimerVisite id={id} />}
          </>
        }
      />
      <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-[var(--encre-douce)]">
        <Pastille ton={TON_VISITE[v.statut]}>{LIBELLE_STATUT_VISITE[v.statut]}</Pastille>
        {v.relecteur && (
          <span>
            {v.statut === "valide" ? "Validé" : "Renvoyé"} par {v.relecteur}
            {v.commentaire && ` : « ${v.commentaire} »`}
          </span>
        )}
      </p>

      {signable && <BarreVisas etat={etat} />}
      {v.statut === "transmis" && acteur.relecteur && <RelireVisite id={id} />}

      <Bloc titre="Avis et conclusion">
        {d.avis ? <Pastille ton={TON_AVIS[d.avis]}>{AVIS_VISITE[d.avis]}</Pastille> : <p className="text-sm text-[var(--encre-faible)]">Pas encore d&apos;avis.</p>}
        {d.conclusion && <p className="mt-2 whitespace-pre-line text-sm">{d.conclusion}</p>}
      </Bloc>

      <Bloc titre="La visite">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          {infos
            .filter(([, valeur]) => valeur)
            .map(([libelle, valeur]) => (
              <div key={libelle}>
                <dt className="text-xs text-[var(--encre-faible)]">{libelle}</dt>
                <dd>{valeur}</dd>
              </div>
            ))}
        </dl>
      </Bloc>

      <Bloc titre={`Photos (${d.photos.length})`}>
        {d.photos.length > 0 ? (
          <Visionneuse taille="grande" signer={signerPhotosVisite.bind(null, id)} elements={photosEnOrdre(d).map((p) => ({ id: p.id, typeMime: "image/jpeg", titre: `Photo ${p.numero}`, sousTitre: p.legende }))} />
        ) : (
          <p className="text-sm text-[var(--encre-faible)]">Aucune photo.</p>
        )}
      </Bloc>

      {d.constats.length > 0 && (
        <Bloc titre="Constats">
          <ul className="divide-y divide-[var(--filet)]">
            {d.constats.map((c, i) => {
              const photos = photosDuConstat(d, c.id);
              return (
                <li key={c.id} className="py-3 text-sm first:pt-0 last:pb-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.ouvrage || `Constat ${i + 1}`}</span>
                    {c.corps && <span className="text-xs text-[var(--encre-faible)]">{c.corps}</span>}
                    {c.etat && <Pastille ton={TON_ETAT[c.etat]}>{ETATS_CONSTAT[c.etat]}</Pastille>}
                  </p>
                  {c.note && <p className="mt-1 whitespace-pre-line">{c.note}</p>}
                  {c.mesures.length > 0 && <p className="mt-1 text-[var(--encre-douce)]">{c.mesures.map((m) => `${m.libelle} : ${m.valeur} ${m.unite}`).join(" ; ")}</p>}
                  {photos && <p className="mt-1 text-xs text-[var(--encre-faible)]">Photo {photos}</p>}
                </li>
              );
            })}
          </ul>
        </Bloc>
      )}

      {d.lots.length > 0 && (
        <Bloc titre="Les chiffres">
          <ul className="space-y-2 text-sm">
            {d.lots.map((l) => (
              <li key={l.id}>
                <span className="font-semibold">
                  {l.total} {l.type}
                </span>
                <span className="block text-[var(--encre-douce)]">{l.stades.map((s) => `${s.libelle} : ${s.nombre}${l.total > 0 ? ` (${part(s.nombre, l.total)} %)` : ""}`).join(" ; ")}</span>
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      {d.travaux.length > 0 && (
        <Bloc titre="Travail à faire">
          <ul className="divide-y divide-[var(--filet)] text-sm">
            {d.travaux.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="min-w-0 flex-1 basis-60">
                  {t.libelle}
                  <span className="block text-xs text-[var(--encre-faible)]">{[t.par, t.echeance && `pour le ${fmtDateIso(t.echeance)}`].filter(Boolean).join(", ")}</span>
                </span>
                {t.priorite === "urgent" && <Pastille ton="danger">Urgent</Pastille>}
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      {v.pieces.length > 0 && (
        <Bloc titre="Pièces demandées" id="pieces">
          <PiecesVisite id={id} pieces={v.pieces} tenir={v.statut !== "brouillon" && (acteur.relecteur || v.redigeParUserId === acteur.userId)} />
        </Bloc>
      )}
    </div>
  );
}
