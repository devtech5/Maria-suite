import type { Metadata } from "next";
import Link from "next/link";

import { AccesRefuse } from "@/components/coque/acces-refuse";
import { EnTetePage, EtatVide, Pastille, Tableau, Td, Th } from "@/components/ui/primitives";
import { Recherche } from "@/components/ui/recherche";
import { exigerEntreprise } from "@/lib/auth/dal";
import { fmt, fmtEntier } from "@/lib/format";
import { correspond, lireFiltresListe } from "@/lib/recherche";
import { accesPaie } from "@/modules/paie/acces";
import { libelleMois } from "@/modules/paie/calcul";
import { registreBulletins } from "@/modules/paie/requetes";

export const metadata: Metadata = { title: "Bulletins de salaire" };

/**
 * Registre des bulletins de salaire, dans Personnel : chaque bulletin
 * numéroté, mois par mois, avec de quoi l'ouvrir et l'imprimer. La paie
 * elle-même se prépare et se valide dans la Finance (`/paie`). Un bulletin
 * porte un salaire : le registre ne s'ouvre qu'avec un droit de paie.
 */
export default async function PageBulletins({ searchParams }: PageProps<"/rh/bulletins">) {
  const session = await exigerEntreprise();
  if (!(await accesPaie())) return <AccesRefuse droit="personnes.paie.preparer" />;
  const { q } = lireFiltresListe(await searchParams);
  const bulletins = await registreBulletins(session.organizationId);
  const affiches = bulletins.filter((b) => correspond(q, [b.nom, b.matricule, b.poste, b.numero, libelleMois(b.mois)]));

  return (
    <>
      <EnTetePage
        titre="Bulletins de salaire"
        sousTitre="Les bulletins validés et numérotés de chaque collaborateur, à consulter et imprimer"
        actions={
          <Link href="/paie" className="h-cible inline-flex items-center rounded-lg border border-[var(--filet)] bg-[var(--surface)] px-3.5 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
            Préparer la paie
          </Link>
        }
      />
      <Recherche chemin="/rh/bulletins" valeur={q} placeholder="Collaborateur, matricule, numéro, mois…" resultats={q ? `${fmtEntier(affiches.length)} sur ${fmtEntier(bulletins.length)}` : undefined} />
      {affiches.length === 0 ? (
        <EtatVide
          titre={bulletins.length ? "Aucun bulletin ne répond" : "Aucun bulletin de salaire"}
          message={bulletins.length ? "Retirez un mot de la recherche." : "Un bulletin apparaît ici dès que la paie du mois est validée dans Finance › Paie."}
        />
      ) : (
        <Tableau>
          <thead>
            <tr>
              <Th>Mois</Th>
              <Th>Numéro</Th>
              <Th>Collaborateur</Th>
              <Th>Poste</Th>
              <Th aligne="droite">Net à payer</Th>
              <Th>État</Th>
              <Th>
                <span className="sr-only">Ouvrir</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {affiches.map((b) => (
              <tr key={b.id} className={b.annuleLe ? "text-[var(--encre-faible)]" : undefined}>
                <Td>{libelleMois(b.mois)}</Td>
                <Td fort>
                  <span className={`chiffres ${b.annuleLe ? "line-through" : ""}`}>{b.numero}</span>
                </Td>
                <Td>
                  {b.nom}
                  <span className="block text-xs text-[var(--encre-faible)]">{b.matricule}</span>
                </Td>
                <Td>{b.poste}</Td>
                <Td aligne="droite" chiffres>
                  {fmt(b.net)}
                </Td>
                <Td>{b.annuleLe ? <Pastille ton="danger">Annulé</Pastille> : b.payeLe ? <Pastille ton="valide">Payé</Pastille> : <Pastille ton="alerte">À payer</Pastille>}</Td>
                <Td>
                  <Link href={`/paie/bulletins/${b.id}`} className="text-sm font-semibold text-marque-600 hover:underline">
                    Ouvrir et imprimer
                  </Link>
                </Td>
              </tr>
            ))}
          </tbody>
        </Tableau>
      )}
    </>
  );
}
