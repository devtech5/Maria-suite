import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EtatDocumentPastille } from "@/components/personnes/documents-administratifs";
import { CarteIndicateur, EnTetePage, EtatVide, Tableau, Td, Th } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { peut } from "@/lib/droits/garde";
import { fmtEntier } from "@/lib/format";
import { correspond, lireFiltresListe } from "@/lib/recherche";
import { documentsDesSalaries } from "@/modules/personnes/dossier";
import { DOCUMENTS_ADMINISTRATIFS, documentEnAttente, PIECES, suiviDocuments } from "@/modules/personnes/pieces";

export const metadata: Metadata = { title: "Documents administratifs" };

const date = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : null);

/** Libellés courts des colonnes. */
const COLONNES: Record<(typeof DOCUMENTS_ADMINISTRATIFS)[number], string> = {
  casier_judiciaire: "Casier judiciaire",
  certificat_residence: "Certificat de résidence",
  extrait_naissance: "Extrait de naissance",
  cmu: "Carte CMU",
};

/**
 * Suivi des documents administratifs de tous les collaborateurs en poste :
 * ce qui reste à fournir, ce qui est à renouveler, ce qui est périmé. Chaque
 * ligne mène à la fiche, où le document se fournit avec ses dates.
 */
export default async function PageDocuments({ searchParams }: PageProps<"/rh/documents">) {
  const session = await exigerEntreprise();
  const [consulter, gerer] = await Promise.all([peut("personnes.dossier.consulter"), peut("personnes.dossier.gerer")]);
  if (!consulter && !gerer) return <AccesRefuse droit="personnes.dossier.consulter" />;

  const parametres = await searchParams;
  const { q } = lireFiltresListe(parametres);
  const seulementEnAttente = parametres.attente === "1";
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const salaries = (await documentsDesSalaries(session.organizationId)).map((s) => ({ ...s, suivi: suiviDocuments(s.pieces, aujourdhui) }));

  const tous = salaries.flatMap((s) => s.suivi);
  const compte = (etat: string) => tous.filter((d) => d.etat === etat).length;
  const affiches = salaries
    .filter((s) => correspond(q, [s.nom, s.matricule, s.poste, s.service]))
    .filter((s) => !seulementEnAttente || s.suivi.some((d) => documentEnAttente(d.etat)));
  const lien = (attente: boolean) => `/rh/documents?${new URLSearchParams({ ...(q ? { q } : {}), ...(attente ? { attente: "1" } : {}) })}`;

  return (
    <>
      <EnTetePage
        titre="Documents administratifs"
        sousTitre="Casier judiciaire, certificat de résidence, extrait de naissance et carte CMU de chaque collaborateur : fournis, à renouveler ou périmés"
      />

      <section className="mb-5 grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <CarteIndicateur libelle="À fournir" valeur={fmtEntier(compte("a_fournir"))} ton={compte("a_fournir") ? "alerte" : "neutre"} precision={`Sur ${fmtEntier(salaries.length)} collaborateurs`} />
        <CarteIndicateur libelle="À renouveler" valeur={fmtEntier(compte("a_renouveler"))} ton={compte("a_renouveler") ? "alerte" : "neutre"} precision="Périmés dans 30 jours au plus" />
        <CarteIndicateur libelle="Périmés" valeur={fmtEntier(compte("perime"))} ton={compte("perime") ? "danger" : "neutre"} />
        <CarteIndicateur libelle="Fournis et valides" valeur={fmtEntier(compte("fourni") + compte("sans_peremption"))} ton="valide" />
      </section>

      <Recherche
        chemin="/rh/documents"
        valeur={q}
        placeholder="Collaborateur, matricule, poste, service…"
        filtres={seulementEnAttente ? <input type="hidden" name="attente" value="1" /> : undefined}
        resultats={q ? `${fmtEntier(affiches.length)} sur ${fmtEntier(salaries.length)}` : undefined}
      />
      <div className="mb-3 flex gap-2 text-sm">
        <Link href={lien(false)} aria-current={!seulementEnAttente ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 font-semibold ${!seulementEnAttente ? "bg-marque-600 text-white" : "bg-[var(--surface-creuse)] text-[var(--encre-douce)]"}`}>
          Tous
        </Link>
        <Link href={lien(true)} aria-current={seulementEnAttente ? "page" : undefined} className={`rounded-full px-3.5 py-1.5 font-semibold ${seulementEnAttente ? "bg-marque-600 text-white" : "bg-[var(--surface-creuse)] text-[var(--encre-douce)]"}`}>
          Avec un document en attente
        </Link>
      </div>

      {affiches.length === 0 ? (
        <EtatVide titre={salaries.length ? "Aucun collaborateur ne répond" : "Aucun collaborateur en poste"} message={seulementEnAttente ? "Tous les documents sont fournis et valides." : "Retirez un mot de la recherche."} />
      ) : (
        <Tableau>
          <thead>
            <tr>
              <Th>Collaborateur</Th>
              {DOCUMENTS_ADMINISTRATIFS.map((n) => (
                <Th key={n}>{COLONNES[n]}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {affiches.map((s) => (
              <tr key={s.id}>
                <Td fort>
                  <Link href={`/rh/salaries/${s.id}`} className="hover:underline">
                    {s.nom}
                  </Link>
                  <span className="block text-xs font-normal text-[var(--encre-faible)]">
                    {s.matricule} · {s.poste}
                  </span>
                </Td>
                {s.suivi.map((d) => (
                  <Td key={d.nature}>
                    <EtatDocumentPastille d={d} />
                    {(d.emisLe || d.perimeLe) && (
                      <span className="chiffres mt-0.5 block text-xs text-[var(--encre-faible)]" title={PIECES[d.nature].libelle}>
                        {d.emisLe ? `émis le ${date(d.emisLe)}` : ""}
                        {d.emisLe && d.perimeLe ? " · " : ""}
                        {d.perimeLe ? `périme le ${date(d.perimeLe)}` : ""}
                      </span>
                    )}
                  </Td>
                ))}
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}
