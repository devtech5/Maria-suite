import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import { Suspense } from "react";

import Link from "next/link";

import { PastilleModule } from "@/components/coque/icone-module";
import { CARTES_RENDUES } from "@/components/tableaux/cartes";
import { CHIFFRES } from "@/components/tableaux/chiffres";
import { Attente, CARTE, CarteChiffre, Vide, type ChiffreCle } from "@/components/tableaux/socle";
import { salutation } from "@/lib/bienvenue";
import { categorieDuRole } from "@/lib/droits/rubriques";
import { fmtEntier } from "@/lib/format";
import { moduleOuvert, modulesOuverts } from "@/lib/modules/garde";
import { groupesVisibles } from "@/lib/navigation";
import type { Gravite } from "@/lib/tableau-de-bord";
import { equipeDe } from "@/modules/personnes/equipe";
import { alertesDuCompte } from "@/modules/tableaux/alertes";
import { blocPermis, CHIFFRE_DU_MODULE, composer, INDICATEURS, largeurs, type CleCarte, type CleIndicateur } from "@/modules/tableaux/composition";
import { contexte } from "@/modules/tableaux/donnees";
import { dateLocale } from "@/lib/reglages";

export const metadata: Metadata = { title: "Tableau de bord" };

/**
 * Tableau de bord, un par métier.
 *
 * Le rôle du compte choisit les chiffres, les graphiques et leur ordre ; ses
 * droits décident de ce qui s'affiche (`modules/tableaux/composition.ts`).
 * Un nouveau poste reçoit donc le sien sans rien régler. Chaque bloc se
 * charge à part : une lecture lente ne retient pas les autres, et une lecture
 * qui échoue ne ferme que sa carte.
 */

const LARGEUR: Record<number, string> = { 2: "xl:col-span-2", 3: "xl:col-span-3", 4: "xl:col-span-4", 5: "xl:col-span-5", 6: "xl:col-span-6" };
const LIBELLE: Record<Gravite, string> = { critique: "Critique", attention: "À traiter", information: "Pour information" };

/** Une lecture en échec se journalise et rend `null` ; une redirection, elle, passe. */
async function lire<T>(bloc: string, fonction: () => Promise<T>): Promise<T | null> {
  try {
    return await fonction();
  } catch (erreur) {
    unstable_rethrow(erreur);
    console.error(`Tableau de bord : bloc « ${bloc} » indisponible.`, erreur);
    return null;
  }
}

async function BlocChiffre({ cle }: { cle: CleIndicateur }) {
  const chiffre: ChiffreCle | null = await lire(cle, CHIFFRES[cle]);
  return <CarteChiffre href={INDICATEURS[cle].href} chiffre={chiffre ?? { libelle: "Indisponible", valeur: "…", detail: "Ce chiffre n'a pas pu être lu" }} />;
}

async function BlocCarte({ cle }: { cle: CleCarte }) {
  const contenu: ReactNode = await lire(cle, CARTES_RENDUES[cle]);
  return <section className={`${CARTE} h-full`}>{contenu ?? <Vide>Cette carte n&apos;a pas pu être lue. Rechargez la page.</Vide>}</section>;
}

async function PointsCritiques() {
  const n = ((await lire("alertes", alertesDuCompte)) ?? []).filter((a) => a.gravite === "critique").length;
  return <>{n > 0 ? `${n} point${n > 1 ? "s" : ""} critique${n > 1 ? "s" : ""} à traiter` : "Rien de critique aujourd'hui"}</>;
}

async function Decisions() {
  const liste = await lire("alertes", alertesDuCompte);
  return (
    <section className={CARTE}>
      <h2 className="mb-3 text-sm font-semibold">Ce qui demande une décision</h2>
      {!liste ? (
        <Vide>Les alertes n&apos;ont pas pu être lues. Rechargez la page.</Vide>
      ) : liste.length === 0 ? (
        <Vide>Rien à signaler. Tout est à jour.</Vide>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {liste.map((alerte) => (
            <li key={alerte.id}>
              <Link href={alerte.href} className="flex h-full items-start gap-3 rounded-2xl bg-[var(--surface-creuse)] px-4 py-3 hover:brightness-[0.98]">
                <span
                  className={`chiffres flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-sm font-bold ${
                    alerte.gravite === "critique" ? "bg-danger-50 text-danger-600" : alerte.gravite === "attention" ? "bg-alerte-50 text-alerte-600" : "bg-[var(--surface)] text-[var(--encre-douce)]"
                  }`}
                >
                  {alerte.nombre !== undefined ? fmtEntier(alerte.nombre) : "!"}
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] text-[var(--encre-faible)]">
                    {LIBELLE[alerte.gravite]} · {alerte.module}
                  </span>
                  <span className="block text-sm font-semibold">{alerte.titre}</span>
                  <span className="block text-xs text-[var(--encre-douce)]">{alerte.detail}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Le chiffre du module, sous son nom. */
async function ChiffreModule({ cle, secours }: { cle: CleIndicateur; secours: string }) {
  const c = await lire(cle, CHIFFRES[cle]);
  return <>{c ? `${c.libelle} : ${c.valeur}${c.unite ? ` ${c.unite}` : ""}` : secours}</>;
}

export default async function PageTableauDeBord() {
  const { session, droits } = await contexte();
  const acces = { droits, moduleOuvert, masquees: session.entreesMasquees, dirige: (await equipeDe(session.organizationId, session.userId)).fiches.size > 0 };
  const tableau = composer(categorieDuRole(session.roleCle), acces);
  const colonnes = largeurs(tableau.cartes);
  const groupes = groupesVisibles(droits, modulesOuverts(), session.entreesMasquees);
  const date = dateLocale({ weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    // Fond gris bleuté sur toute la zone, cartes blanches très arrondies posées dessus.
    <div className="-m-4 min-h-full space-y-4 bg-[var(--surface-creuse)] p-4 lg:-mx-8 lg:-my-6 lg:px-8 lg:py-6">
      <header>
        <p className="text-sm font-medium text-[var(--encre-douce)]">Tableau de bord · {tableau.titre}</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight">{salutation(new Date())} {session.nom}</h1>
        <p className="mt-0.5 text-sm text-[var(--encre-douce)]">
          {date} ·{" "}
          <Suspense fallback="…">
            <PointsCritiques />
          </Suspense>
        </p>
        {tableau.raccourcis.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {tableau.raccourcis.map((r) => (
              <li key={r.href}>
                <Link href={r.href} className="flex h-10 items-center rounded-full bg-[var(--surface)] px-4 text-sm font-medium shadow-[0_1px_2px_rgb(15_34_54/0.06)] hover:text-marque-600">
                  {r.libelle}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      {tableau.indicateurs.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {tableau.indicateurs.map((cle) => (
            <li key={cle} className="min-w-0">
              <Suspense fallback={<Attente />}>
                <BlocChiffre cle={cle} />
              </Suspense>
            </li>
          ))}
        </ul>
      )}

      {tableau.cartes.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
          {tableau.cartes.map((cle, i) => (
            <div key={cle} className={`min-w-0 ${LARGEUR[colonnes[i]]}`}>
              <Suspense fallback={<Attente haute />}>
                <BlocCarte cle={cle} />
              </Suspense>
            </div>
          ))}
        </div>
      )}

      <Suspense fallback={<Attente haute />}>
        <Decisions />
      </Suspense>

      {groupes.length > 0 && (
        <section className={CARTE}>
          <h2 className="mb-4 text-sm font-semibold">Mes modules</h2>
          <div className="space-y-5">
            {groupes.map((g) => (
              <div key={g.cle}>
                <h3 className="mb-2 text-xs font-medium text-[var(--encre-faible)]">{g.titre}</h3>
                <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                  {g.modules.map((m) => {
                    const cle = CHIFFRE_DU_MODULE[m.href];
                    return (
                      <li key={m.href} className="min-w-0">
                        <Link href={m.href} className="flex h-full items-center gap-3 rounded-2xl px-2 py-2 hover:bg-[var(--surface-creuse)]">
                          <PastilleModule cle={m.icone} className="size-9 shrink-0" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{m.libelle}</span>
                            <span className="block truncate text-xs text-[var(--encre-douce)]">
                              {cle && blocPermis(INDICATEURS[cle], acces) ? (
                                <Suspense fallback="…">
                                  <ChiffreModule cle={cle} secours={m.description} />
                                </Suspense>
                              ) : (
                                m.description
                              )}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
