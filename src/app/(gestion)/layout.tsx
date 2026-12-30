import { BandeauDemo } from "@/components/coque/bandeau-demo";
import { SignatureMaria } from "@/components/coque/signature";
import { BarreLaterale, EnTete } from "@/components/coque/barre-laterale";
import { BarreOnglets } from "@/components/coque/barre-onglets";
import { BasculeTheme, SynchroTheme } from "@/components/coque/bascule-theme";
import { Calculette } from "@/components/coque/calculette";
import { Cloche } from "@/components/coque/cloche";
import { SynchroHorsLigne } from "@/components/coque/synchro-hors-ligne";
import { FilAriane } from "@/components/coque/fil-ariane";
import type { OptionSelecteur } from "@/components/coque/selecteur";
import { VerrouInactivite } from "@/components/coque/verrou-inactivite";
import { AideContextuelle } from "@/components/guide/aide-contextuelle";
import { exigerEntreprise } from "@/lib/auth/dal";
import { definitionDroit } from "@/lib/droits/catalogue";
import { droitsActifs } from "@/lib/droits/garde";
import { moduleOuvert, modulesOuverts } from "@/lib/modules/garde";
import { groupesVisibles } from "@/lib/navigation";
import { actionsRapides } from "@/lib/navigation-mobile";
import { categoriesVisibles } from "@/modules/validations/regles";
import { chapitres, RACINES } from "@/modules/guide/chapitres";
import { chapitresPour, cheminsAide } from "@/modules/guide/regles";
import { annoncerApresReponse } from "@/modules/personnes/anniversaires-annonces";
import { pointerApresReponse } from "@/modules/presences/pointage";
import { purgerApresReponse } from "@/modules/visiteurs/requetes";
import { rappelerActiviteApresReponse } from "@/modules/activite-commerciale/rappels";
import { rappelerRapportsApresReponse } from "@/modules/taches/rapports";
import { relancerApresReponse } from "@/modules/courrier/requetes";
import { relancerCourriersApresReponse } from "@/modules/courriers/donnees";
import { relancerApresReponse as relancerTransmissions } from "@/modules/transmissions/requetes";
import { rappelerApresReponse as rappelerSuivisClients } from "@/modules/crm/rappels";
import { relancerDossierApresReponse } from "@/modules/comptabilite/dossier";
import { rappelerEcheancesApresReponse } from "@/modules/comptabilite/programme";
import { relancerSignaturesApresReponse } from "@/modules/documents/signatures/relances";
import { relancerPreuvesApresReponse } from "@/modules/tresorerie/rappels-preuves";
import { jourLocal } from "@/modules/presences/calcul";

/**
 * Coque des écrans de gestion.
 *
 * Une barre latérale bleu nuit porte tous les domaines en intertitres
 * (FINANCE) et leurs entrées (Comptabilité, Trésorerie) ; chaque module garde
 * ses sections en pastilles. Au-dessus du contenu, un en-tête clair : le
 * contexte de travail — entreprise, exercice — la recherche, les outils et
 * le compte. Sur téléphone, la barre latérale passe en tiroir.
 *
 * La caisse n'en fait pas partie : elle occupe tout l'écran, sans navigation.
 * Un caissier n'a rien à chercher pendant un encaissement.
 *
 * La session est exigée ici et pas seulement dans `proxy.ts` : ce dernier ne
 * regarde que la présence d'un cookie, qui peut porter un jeton révoqué.
 */
export default async function LayoutGestion({ children }: LayoutProps<"/">) {
  // Sans rattachement actif à l'entreprise, il n'y a ni rôle ni droit :
  // `exigerEntreprise` renvoie vers l'écran qui l'explique.
  const session = await exigerEntreprise();
  // Ouvrir un écran, c'est être là : le pointage du jour se pose ou s'étend.
  pointerApresReponse(session.organizationId, session.userId);
  // Les anniversaires du jour s'annoncent au premier passage, après la réponse.
  annoncerApresReponse(session.organizationId);
  // Photos de visiteurs encore stockées : effacées après la réponse, au plus une fois l'heure.
  purgerApresReponse(session.organizationId);
  // Courrier imputé resté sans réponse à son délai : relancé, au plus une fois par jour et par pli.
  relancerApresReponse(session.organizationId);
  // Courriers rédigés ici, imputés à un département et restés sans réponse à leur délai.
  relancerCourriersApresReponse(session.organizationId);
  // Transmissions attendues ou dues, date limite passée : le responsable est relancé.
  relancerTransmissions(session.organizationId);
  // Suivis clients du jour et devis restés sans réponse : rappelés dans la cloche.
  rappelerSuivisClients(session.organizationId);
  // Rapport commercial de la semaine : rappelé le vendredi à 15 h, signalé à la Gérance passé 16 h 30.
  rappelerActiviteApresReponse(session.organizationId);
  // Rapport du jour non soumis à 17 h 30, récap de la semaine prêt le vendredi soir : rappelés dans la cloche.
  rappelerRapportsApresReponse(session.organizationId);
  // Dossier financier du mois précédent pas encore remis à la direction : rappelé au comptable.
  relancerDossierApresReponse(session.organizationId);
  // Échéance fiscale à moins de sept jours, ou dépassée : rappelée à qui déclare.
  rappelerEcheancesApresReponse(session.organizationId);
  // Bon de caisse décaissé sans facture ni reçu : son demandeur est relancé.
  relancerPreuvesApresReponse(session.organizationId);
  // Demandes de signature : date limite passée, signataire à relancer.
  relancerSignaturesApresReponse(session.organizationId);
  const droits = [...(await droitsActifs())];
  const ouverts = modulesOuverts();
  // Le « ? » de chaque écran : les sections du guide que cette session peut lire.
  const visibles = groupesVisibles(droits, ouverts, session.entreesMasquees);
  // Barre d'onglets du téléphone : mêmes entrées visibles que le menu.
  const entreesVisibles = new Set(visibles.flatMap((g) => g.modules.map((m) => m.href)));
  const decide = categoriesVisibles(droits, (d) => moduleOuvert(definitionDroit(d).moduleKey)).length > 0;
  const aides = visibles.some((g) => g.modules.some((m) => m.href === "/guide"))
    ? cheminsAide(chapitresPour(chapitres(), visibles.flatMap((g) => g.modules.map((m) => m.href))), RACINES)
    : null;

  // L'exercice suit l'année civile et ne se choisit pas encore ici : proposer
  // d'en changer avant de savoir le faire serait un leurre.
  const annee = jourLocal(new Date()).slice(0, 4);
  const exerciceCourant: OptionSelecteur = {
    id: annee,
    libelle: `Exercice ${annee}`,
    badge: "ouvert",
    detail: `Du 01/01/${annee} au 31/12/${annee}`,
  };

  return (
    /**
     * La coque occupe exactement la hauteur de la fenêtre et ne défile pas :
     * `h-dvh` plutôt que `min-h-dvh`, et le débordement est coupé ici. Le seul
     * élément qui défile est le contenu, plus bas.
     *
     * C'est ce qui garde la barre latérale et l'en-tête à l'écran en
     * permanence. Avec une page qui défile d'un bloc, ils disparaissaient dès
     * le premier écran de liste — et sur un catalogue de quatre cents articles,
     * changer de module obligeait à remonter tout le tableau.
     *
     * `dvh` et non `vh` : sur un téléphone, la barre d'adresse se rétracte au
     * défilement et `vh` laisse alors une bande morte en bas de l'écran.
     */
    <>
      <div id="coque-gestion" className="flex h-dvh overflow-hidden print:block print:h-auto print:overflow-visible">
        {/* À l'impression, seule la page sort : ni bandeaux, ni menu, ni en-tête. */}
        <div className="contents print:hidden">
          <BarreLaterale droits={droits} modulesOuverts={ouverts} masquees={session.entreesMasquees} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col print:block">
          <div className="contents print:hidden">
            <BandeauDemo />
            <EnTete
              droits={droits}
              modulesOuverts={ouverts}
              masquees={session.entreesMasquees}
              nomUtilisateur={session.nom}
              entrepriseActive={session.organizationNom}
              contexte={<FilAriane entreprise={session.organizationNom} exercice={exerciceCourant} exercices={[exerciceCourant]} />}
              outils={
                <>
                  {/* Sur téléphone, la bascule reste à l'accueil : l'en-tête n'a pas la place. */}
                  <span className="hidden sm:contents">
                    <BasculeTheme />
                  </span>
                  {aides && <AideContextuelle aides={aides} />}
                  <Calculette />
                  <SynchroHorsLigne />
                  <Cloche />
                </>
              }
            />
          </div>

          {/*
            Le contenu est le conteneur de défilement. `min-h-0` est
            indispensable : un enfant de flexbox refuse par défaut de devenir
            plus petit que son contenu, et sans lui `overflow-y-auto` n'a rien
            à faire déborder — la page recommencerait à défiler d'un bloc.
          */}
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 lg:px-8 lg:py-6 print:overflow-visible print:p-0">
            {children}
          </main>

          {/* Pied de page de la plateforme : sa signature. Hors impression, et jamais sur un document de l'entreprise. Sur téléphone, elle passe sous la barre d'onglets. */}
          <footer className="hidden shrink-0 bg-nuit py-1.5 lg:block print:hidden">
            <SignatureMaria bandeau />
          </footer>

          <BarreOnglets validations={decide} messagerie={entreesVisibles.has("/messagerie")} actions={actionsRapides(entreesVisibles)} signature={<SignatureMaria bandeau />} />
        </div>
      </div>
      <SynchroTheme theme={session.theme} />
      <VerrouInactivite
        cible="coque-gestion"
        delaiMinutes={session.delaiVerrouillage}
        nom={session.nom}
        email={session.email}
        entreprise={session.organizationNom}
      />
    </>
  );
}
