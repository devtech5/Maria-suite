import type { Metadata } from "next";
import Link from "next/link";

import { MenuCompte } from "@/components/coque/menu-compte";
import { TiroirNavigation } from "@/components/coque/barre-laterale";
import { BarreOnglets } from "@/components/coque/barre-onglets";
import { BasculeTheme } from "@/components/coque/bascule-theme";
import { Calculette } from "@/components/coque/calculette";
import { Cloche } from "@/components/coque/cloche";
import { SynchroHorsLigne } from "@/components/coque/synchro-hors-ligne";
import { BandeauInstallation } from "@/components/coque/installation";
import { IconeModule, PastilleModule } from "@/components/coque/icone-module";
import { EmblemeMaria, SignatureMaria } from "@/components/coque/signature";
import { BandeauAnniversaires } from "@/components/personnes/anniversaires";
import { exigerEntreprise } from "@/lib/auth/dal";
import { nomDuRole } from "@/lib/auth/roles";
import { droitsActifs } from "@/lib/droits/garde";
import { definitionDroit } from "@/lib/droits/catalogue";
import { moduleOuvert, modulesOuverts } from "@/lib/modules/garde";
import { groupesVisibles, ordonnerSecteurs, raccourcisCompte, type CleIcone } from "@/lib/navigation";
import { actionsRapides } from "@/lib/navigation-mobile";
import { anniversairesPour } from "@/modules/personnes/anniversaires-annonces";
import { categoriesVisibles } from "@/modules/validations/regles";

export const metadata: Metadata = { title: "Accueil" };

/**
 * Accueil, ouvert depuis le logo ou le menu (la connexion mène au tableau de
 * bord, voir `/bienvenue`) : tous les modules que CETTE session peut
 * ouvrir, rangés par secteur — une carte par domaine, la finance d'abord
 * (`ordonnerSecteurs`), les icônes du secteur à l'intérieur.
 *
 * Un lanceur plein écran, sans barre du haut ni fil d'Ariane, à la manière
 * d'un écran de téléphone : une icône, un nom, rien d'autre — on reconnaît une icône plus vite qu'on ne lit une phrase. La
 * description reste en infobulle et pour les lecteurs d'écran.
 *
 * Un collaborateur y voit ses modules et ses tâches ; un gérant, l'entreprise
 * entière. Rien n'y figure qui refuserait ensuite l'entrée : même filtre que
 * la barre (droit du rôle ET module ouvert), même liste (`lib/navigation`).
 */
export default async function PageAccueil({ searchParams }: PageProps<"/accueil">) {
  const session = await exigerEntreprise();
  const [droits, role] = await Promise.all([droitsActifs(), nomDuRole(session.roleId)]);
  const ouverts = modulesOuverts();
  // Les anniversaires de la semaine, pour tous : la direction voit l'âge et tout le monde.
  const anniversaires = ouverts.includes("personnes")
    ? (await anniversairesPour(session.organizationId, { direction: droits.has("personnes.salarie.gerer"), horizon: 7 })).prochains
    : [];
  const groupes = groupesVisibles(droits, ouverts, session.entreesMasquees);
  // Renvoyé d'un écran masqué à son compte (`ECRAN_MASQUE`) : on le lui dit.
  const depuisMasque = (await searchParams).masque === "1";
  const entreesVisibles = new Set(groupes.flatMap((g) => g.modules.map((m) => m.href)));
  const total = groupes.reduce((s, g) => s + g.modules.length, 0);

  type EntreeTuile = { href: string; libelle: string; description: string; icone: CleIcone };
  const tableauDeBord: EntreeTuile = { href: "/", libelle: "Tableau de bord", description: "Où est l'argent, ce que la journée a produit, ce qui attend une décision.", icone: "tableau-de-bord" };

  const validations: EntreeTuile = { href: "/validations", libelle: "Validations", description: "Tout ce qui attend une décision, et ce qui a été décidé ce mois-ci.", icone: "validations" };
  const decide = categoriesVisibles(droits, (d) => moduleOuvert(definitionDroit(d).moduleKey)).length > 0;

  // Le tableau de bord et les validations ouvrent le secteur Pilotage, qui existe même sans rapports.
  type Secteur = { cle: string; titre: string; icone: CleIcone; tuiles: EntreeTuile[] };
  const pilotage = groupes.find((g) => g.cle === "pilotage");
  const secteurs: Secteur[] = ordonnerSecteurs([
    {
      cle: "pilotage",
      titre: pilotage?.titre ?? "Pilotage",
      icone: "tableau-de-bord" as CleIcone,
      tuiles: [tableauDeBord, ...(decide ? [validations] : []), ...(pilotage?.modules ?? [])],
    },
    ...groupes.filter((g) => g.cle !== "pilotage").map((g) => ({ cle: g.cle, titre: g.titre, icone: g.icone, tuiles: g.modules })),
  ]);

  return (
    <main className="flex flex-1 flex-col px-4 pt-3 lg:px-10">
      {/* Seul reste du bandeau : le coin des notifications et du compte. */}
      <div className="flex items-center justify-end gap-1">
        <BasculeTheme />
        <Calculette />
        <SynchroHorsLigne />
        <Cloche />
        <MenuCompte
          ouverture="bas"
          nomUtilisateur={session.nom}
          entrepriseActive={session.organizationNom}
          gereLesMembres={droits.has("organisation.membre.gerer")}
          raccourcis={raccourcisCompte(ouverts, session.entreesMasquees)}
        />
      </div>

      <div className="flex flex-1 flex-col items-center py-6">
        <EmblemeMaria className="mb-3 size-[clamp(3rem,8vh,4.5rem)]" />
        <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">{session.organizationNom}</h1>
        <span aria-hidden className="mt-2 h-0.5 w-10 rounded-full bg-or" />
        <p className="mt-2 text-center text-sm text-[var(--encre-douce)]">
          {session.nom}
          {role && <> · {role}</>} · {total} module{total > 1 ? "s" : ""}
        </p>

        {depuisMasque && (
          <p role="status" className="mt-4 max-w-md rounded-xl border border-[var(--filet)] bg-[var(--surface)] px-4 py-3 text-center text-sm text-[var(--encre-douce)]">
            Cet écran n&apos;est pas ouvert pour votre compte. Adressez-vous à l&apos;administrateur si vous en avez besoin.
          </p>
        )}

        <BandeauInstallation />

        <BandeauAnniversaires prochains={anniversaires} lien={droits.has("planning.utiliser") ? "/anniversaires" : null} />

        {groupes.length === 0 && (
          <p className="mt-6 max-w-md rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-5 text-center text-sm text-[var(--encre-douce)]">
            Aucun module ne vous est encore ouvert dans cette entreprise. Adressez-vous à son responsable pour qu&apos;il vous attribue un rôle.
          </p>
        )}

        {/*
          Une carte par secteur. Colonnes CSS et non grille : des cartes de
          hauteurs différentes s'empilent sans laisser de trou.
        */}
        <div className="mt-[clamp(1.5rem,4vh,2.5rem)] w-full max-w-[80rem] columns-1 gap-5 md:columns-2 xl:columns-3">
          {secteurs.map((s) => (
            <section key={s.cle} aria-labelledby={`secteur-${s.cle}`} className="mb-5 break-inside-avoid rounded-[1.75rem] border border-[var(--filet)] bg-[var(--surface)] p-4 sm:rounded-[2rem] sm:p-5 shadow-[0_1px_2px_rgb(15_34_54/0.04),0_8px_24px_rgb(15_34_54/0.05)]">
              <h2 id={`secteur-${s.cle}`} className="flex items-center gap-2 text-base font-bold tracking-tight text-[var(--encre)]">
                <IconeModule cle={s.icone} className="size-5 text-[var(--encre-douce)]" />
                {s.titre}
                <span className="ml-auto rounded-full bg-[var(--surface-creuse)] px-2 py-0.5 text-xs font-semibold text-[var(--encre-douce)]">{s.tuiles.length}</span>
              </h2>
              <ul className="mt-4 grid grid-cols-4 gap-x-1.5 gap-y-4 sm:gap-x-2 md:grid-cols-3">
                {s.tuiles.map((t) => (
                  <Tuile key={t.href} {...t} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>

      {/* Sur téléphone, la signature est sous la barre d'onglets. */}
      <footer className="hidden justify-center pb-3 pt-2 lg:flex">
        <SignatureMaria />
      </footer>

      {/* Téléphone : la barre d'onglets reste collée au bas de l'écran, le menu s'ouvre en tiroir. */}
      <BarreOnglets
        className="sticky bottom-0 -mx-4"
        validations={decide}
        messagerie={entreesVisibles.has("/messagerie")}
        actions={actionsRapides(entreesVisibles)}
        signature={<SignatureMaria bandeau />}
      />
      <TiroirNavigation droits={[...droits]} modulesOuverts={ouverts} masquees={session.entreesMasquees} />
    </main>
  );
}

function Tuile({ href, libelle, description, icone }: { href: string; libelle: string; description: string; icone: CleIcone }) {
  return (
    <li>
      <Link href={href} title={description} className="group flex flex-col items-center gap-2 rounded-xl p-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-marque-500">
        <span className="flex size-14 items-center justify-center rounded-[28%] border border-[var(--filet)] bg-[var(--surface)] shadow-[0_1px_2px_rgb(15_34_54/0.05),0_4px_14px_rgb(15_34_54/0.06)] transition duration-200 ease-out group-hover:scale-110 group-hover:shadow-[0_6px_22px_rgb(15_34_54/0.12)] group-focus-visible:scale-110 min-[400px]:size-16 sm:size-20">
          <PastilleModule cle={icone} className="size-[66%] transition-transform duration-200 ease-out group-hover:scale-105" />
        </span>
        <span className="text-[11px] font-semibold leading-tight text-[var(--encre)] min-[400px]:text-xs sm:text-sm">{libelle}</span>
        <span className="sr-only">{description}</span>
      </Link>
    </li>
  );
}
