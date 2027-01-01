import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { Avertissement, LISTE, LigneConstat, LigneControle } from "@/components/audit-interne/blocs";
import { FormulaireArreter } from "@/components/audit-interne/formulaires";
import { CarteIndicateur, EnTetePage, EtatVide } from "@/components/ui/primitives";
import { fmtDateIso, fmtEntier } from "@/lib/format";
import { sessionAudit } from "@/modules/audit-interne/acces";
import { ORGANISMES, controleDe, estCle, pointDe, synthese, trierConstats, type Constat } from "@/modules/audit-interne/regles";
import { constatsDuJour, pointsDe } from "@/modules/audit-interne/requetes";
import { jourLocal } from "@/modules/presences/calcul";

export const metadata: Metadata = { title: "Audit interne" };

function Groupe({ titre, constats, ouvert }: { titre: string; constats: Constat[]; ouvert?: boolean }) {
  if (constats.length === 0) return null;
  return (
    <details open={ouvert} className="mt-4">
      <summary className="cursor-pointer text-sm font-semibold">{`${titre} (${constats.length})`}</summary>
      <ul className={`mt-2 ${LISTE}`}>
        {constats.map((c) => (
          <LigneControle key={c.cle} c={c} />
        ))}
      </ul>
    </details>
  );
}

export default async function PageAudit({ searchParams }: { searchParams: Promise<{ organisme?: string | string[] }> }) {
  const { session, acteur, regler } = await sessionAudit();
  if (!acteur.auditer) redirect("/audit/corrections");
  const aujourdhui = jourLocal(new Date());
  const [{ organisme: demande }, tousConstats, tousPoints] = await Promise.all([searchParams, constatsDuJour(session.organizationId, aujourdhui), pointsDe(session.organizationId, aujourdhui)]);
  const organisme = estCle(ORGANISMES, demande) ? demande : null;
  const constats = trierConstats(tousConstats.filter((c) => !organisme || controleDe(c.cle)!.organisme === organisme));
  const points = tousPoints.filter((p) => !organisme || pointDe(p.cle)!.organisme === organisme);
  const s = synthese(constats, points);
  const aCorriger = constats.filter((c) => c.etat === "a_corriger");
  const declares = points.filter((p) => p.etat === "non_conforme");

  return (
    <>
      <EnTetePage
        titre="Audit interne"
        sousTitre={`Ce qu'un contrôle relèverait aujourd'hui, ${fmtDateIso(aujourdhui)}, lu sur les pièces de l'application.`}
        actions={
          <>
            {regler && (
              <Link href="/audit/acces" className="flex h-cible items-center rounded-lg border border-[var(--filet)] px-4 text-sm font-semibold hover:bg-[var(--surface-creuse)]">
                Qui voit l&apos;audit
              </Link>
            )}
            <FormulaireArreter />
          </>
        }
      />
      <nav aria-label="Organisme" className="mb-4 flex flex-wrap gap-2 print:hidden">
        {[["", "Tout"], ...Object.entries(ORGANISMES)].map(([cle, libelle]) => (
          <Link
            key={cle}
            href={cle ? `/audit?organisme=${cle}` : "/audit"}
            aria-current={(organisme ?? "") === cle ? "page" : undefined}
            className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${(organisme ?? "") === cle ? "border-marque-600 bg-marque-600 text-white" : "border-[var(--filet)] hover:bg-[var(--surface-creuse)]"}`}
          >
            {libelle}
          </Link>
        ))}
      </nav>
      <section className="mb-6 grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <CarteIndicateur libelle="Critiques" valeur={fmtEntier(s.critique)} ton={s.critique ? "danger" : "neutre"} precision="À traiter en premier" />
        <CarteIndicateur libelle="Importants" valeur={fmtEntier(s.important)} ton={s.important ? "alerte" : "neutre"} precision="À corriger ce mois-ci" />
        <CarteIndicateur libelle="À surveiller" valeur={fmtEntier(s.a_surveiller)} precision="Sans urgence" />
        <CarteIndicateur libelle="À vérifier sur place" valeur={fmtEntier(s.aVerifier)} ton={s.aVerifier ? "alerte" : "neutre"} precision="L'application ne peut pas le voir" href="/audit/declarations" />
      </section>

      <h2 className="mb-2 text-base font-semibold">À corriger</h2>
      {aCorriger.length + declares.length === 0 ? (
        <EtatVide titre="Rien à corriger dans ce que l'application a pu lire" message="Regardez aussi les points à vérifier sur place, et ce qui n'a pas pu être contrôlé." />
      ) : (
        <ul className={LISTE}>
          {aCorriger.map((c) => (
            <LigneControle key={c.cle} c={c} />
          ))}
          {declares.map((p) => {
            const d = pointDe(p.cle)!;
            return <LigneConstat key={p.cle} href="/audit/declarations" titre={d.titre} organisme={d.organisme} gravite={d.gravite} detail={`Déclaré non conforme : ${p.precision}`} />;
          })}
        </ul>
      )}
      <Groupe titre="Non contrôlés" constats={constats.filter((c) => c.etat === "panne" || c.etat === "impossible")} ouvert />
      <Groupe titre="Sans anomalie" constats={constats.filter((c) => c.etat === "conforme")} />
      <Groupe titre="Rien à contrôler pour l'instant" constats={constats.filter((c) => c.etat === "rien")} />
      <Avertissement />
    </>
  );
}
