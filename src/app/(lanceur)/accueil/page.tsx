import type { Metadata } from "next";
import Link from "next/link";

import { MenuCompte } from "@/components/coque/menu-compte";
import { Calculette } from "@/components/coque/calculette";
import { Cloche } from "@/components/coque/cloche";
import { PastilleModule } from "@/components/coque/icone-module";
import { EmblemeMaria, SignatureMaria } from "@/components/coque/signature";
import { BandeauAnniversaires } from "@/components/personnes/anniversaires";
import { exigerEntreprise } from "@/lib/auth/dal";
import { nomDuRole } from "@/lib/auth/roles";
import { droitsActifs } from "@/lib/droits/garde";
import { definitionDroit } from "@/lib/droits/catalogue";
import { moduleOuvert, modulesOuverts } from "@/lib/modules/garde";
import { groupesVisibles, raccourcisCompte, type CleIcone } from "@/lib/navigation";
import { anniversairesPour } from "@/modules/personnes/anniversaires-annonces";
import { categoriesVisibles } from "@/modules/validations/regles";

export const metadata: Metadata = { title: "Accueil" };

/**
 * Écran d'arrivée après connexion : tous les modules que CETTE session peut
 * ouvrir, rangés par famille comme dans la barre du haut.
 *
 * Un lanceur plein écran, sans barre du haut ni fil d'Ariane, à la manière
 * d'un écran de téléphone : une icône, un nom, rien d'autre — on reconnaît une icône plus vite qu'on ne lit une phrase. La
 * description reste en infobulle et pour les lecteurs d'écran.
 *
 * Un collaborateur y voit ses modules et ses tâches ; un gérant, l'entreprise
 * entière. Rien n'y figure qui refuserait ensuite l'entrée : même filtre que
 * la barre (droit du rôle ET module ouvert), même liste (`lib/navigation`).
 */
export default async function PageAccueil() {
  const session = await exigerEntreprise();
  const [droits, role] = await Promise.all([droitsActifs(), nomDuRole(session.roleId)]);
  const ouverts = modulesOuverts();
  // Les anniversaires de la semaine, pour tous : la direction voit l'âge et tout le monde.
  const anniversaires = ouverts.includes("personnes")
    ? (await anniversairesPour(session.organizationId, { direction: droits.has("personnes.salarie.gerer"), horizon: 7 })).prochains
    : [];
  const groupes = groupesVisibles(droits, ouverts);
  const total = groupes.reduce((s, g) => s + g.modules.length, 0);

  type EntreeTuile = { href: string; libelle: string; description: string; icone: CleIcone };
  const tableauDeBord: EntreeTuile = { href: "/", libelle: "Tableau de bord", description: "Où est l'argent, ce que la journée a produit, ce qui attend une décision.", icone: "tableau-de-bord" };

  const validations: EntreeTuile = { href: "/validations", libelle: "Validations", description: "Tout ce qui attend une décision, et ce qui a été décidé ce mois-ci.", icone: "validations" };
  const decide = categoriesVisibles(droits, (d) => moduleOuvert(definitionDroit(d).moduleKey)).length > 0;

  // Le tableau de bord et les validations ouvrent la grille, les modules suivent dans l'ordre de la barre.
  const tuiles: EntreeTuile[] = [tableauDeBord, ...(decide ? [validations] : []), ...groupes.flatMap((g) => g.modules)];

  return (
    <main className="flex flex-1 flex-col px-4 pt-3 lg:px-10">
      {/* Seul reste du bandeau : le coin des notifications et du compte. */}
      <div className="flex items-center justify-end gap-1">
        <Calculette />
        <Cloche />
        <MenuCompte
          ouverture="bas"
          nomUtilisateur={session.nom}
          entrepriseActive={session.organizationNom}
          gereLesMembres={droits.has("organisation.membre.gerer")}
          raccourcis={raccourcisCompte(ouverts)}
        />
      </div>

      {/*
        Grille centrée dans l'écran, sans défilement sur un ordinateur : une
        seule grille, rangée par famille (même ordre que la barre du haut),
        sans intertitres — cinq titres de section coûtent cinq rangées.
        Tailles et écarts suivent la hauteur de l'écran (vh), pour tenir sur
        un portable de 768 px comme sur un grand moniteur.
      */}
      <div className="flex flex-1 flex-col items-center justify-center py-6">
        <EmblemeMaria className="mb-3 size-[clamp(3rem,8vh,4.5rem)]" />
        <h1 className="text-center text-2xl font-bold tracking-tight sm:text-3xl">{session.organizationNom}</h1>
        <span aria-hidden className="mt-2 h-0.5 w-10 rounded-full bg-or" />
        <p className="mt-2 text-center text-sm text-[var(--encre-douce)]">
          {session.nom}
          {role && <> · {role}</>} · {total} module{total > 1 ? "s" : ""}
        </p>

        <BandeauAnniversaires prochains={anniversaires} lien={droits.has("planning.utiliser") ? "/anniversaires" : null} />

        {groupes.length === 0 && (
          <p className="mt-6 max-w-md rounded-xl border border-dashed border-[var(--filet)] bg-[var(--surface)] p-5 text-center text-sm text-[var(--encre-douce)]">
            Aucun module ne vous est encore ouvert dans cette entreprise. Adressez-vous à son responsable pour qu&apos;il vous attribue un rôle.
          </p>
        )}

        {/* `flex-wrap` et non `grid` : une dernière rangée incomplète reste centrée. */}
        <ul className="mt-[clamp(1.5rem,5vh,3rem)] flex max-w-[72rem] flex-wrap justify-center gap-y-[clamp(1rem,3.5vh,2.25rem)]">
          {tuiles.map((t) => (
            <Tuile key={t.href} {...t} />
          ))}
        </ul>
      </div>

      <footer className="flex justify-center pb-3 pt-2">
        <SignatureMaria />
      </footer>
    </main>
  );
}

function Tuile({ href, libelle, description, icone }: { href: string; libelle: string; description: string; icone: CleIcone }) {
  return (
    <li className="w-28 sm:w-36 xl:w-40">
      <Link href={href} title={description} className="group flex flex-col items-center gap-2 rounded-xl p-1 text-center outline-none focus-visible:ring-2 focus-visible:ring-marque-500">
        <span className="flex size-20 items-center justify-center rounded-[28%] border border-[var(--filet)] bg-[var(--surface)] shadow-[0_1px_2px_rgb(15_34_54/0.05),0_4px_14px_rgb(15_34_54/0.06)] transition duration-200 ease-out group-hover:scale-110 group-hover:shadow-[0_6px_22px_rgb(15_34_54/0.12)] group-focus-visible:scale-110 sm:size-[clamp(4.75rem,11.5vh,6.25rem)]">
          <PastilleModule cle={icone} className="size-[66%] transition-transform duration-200 ease-out group-hover:scale-105" />
        </span>
        <span className="text-sm font-semibold leading-tight text-[var(--encre)] sm:text-[15px]">{libelle}</span>
        <span className="sr-only">{description}</span>
      </Link>
    </li>
  );
}
