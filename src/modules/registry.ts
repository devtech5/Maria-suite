/**
 * Registre des modules de Maria Suite.
 *
 * Les modules du périmètre ne sont pas autant de développements. Ils se
 * répartissent en trois couches :
 *
 *   · socle    — commun à tout métier, toujours présent
 *   · moteur   — construit une fois, servi à plusieurs métiers
 *   · metier   — préréglage posé sur un socle et des moteurs : écrans,
 *                catalogue de départ, comptes pré-affectés. Pas de code neuf.
 *
 * `key` est la valeur stockée dans `organization_modules.module_key` : ce qui y
 * est activé est ce que l'entreprise voit.
 */
import { deLaDirection } from "@/lib/reglages";

export type ModuleLayer = "socle" | "moteur" | "metier";

/**
 * Avancement du module, et il commande ce que l'application montre.
 *
 *   · planifie   — les écrans existent, mais ils lisent `src/lib/fixtures`.
 *                  Des chiffres inventés dans une interface finie.
 *   · en_cours   — les écrans lisent la base. Il manque des fonctions, pas des
 *                  données.
 *   · disponible — le périmètre annoncé est couvert.
 *
 * La frontière qui compte n'est pas entre `en_cours` et `disponible` : c'est
 * entre `planifie` et le reste. Montrer à un commerçant un stock qui n'est pas
 * le sien lui coûte sa confiance en une minute, et elle ne revient pas.
 */
export type ModuleStatus = "planifie" | "en_cours" | "disponible";

export interface ModuleDefinition {
  key: string;
  name: string;
  layer: ModuleLayer;
  status: ModuleStatus;
  /** Modules dont celui-ci a besoin pour fonctionner. */
  requires: string[];
  description: string;
}

export const MODULES: ModuleDefinition[] = [
  // ---------------------------------------------------------------- socle
  {
    key: "tiers",
    name: "Tiers & Commercial",
    layer: "socle",
    // Fichier tiers en base, avec contacts, comptes auxiliaires et soldes
    // déduits des écritures. Devis, factures, avoirs et règlements en base :
    // l'émission numérote, sort le stock et passe l'écriture dans une
    // transaction. Commerciaux et commissions à paliers. Les achats
    // fournisseurs ont leur module. Reste l'avoir partiel : une facture ne
    // s'annule aujourd'hui que par un avoir total.
    status: "en_cours",
    requires: [],
    description:
      "Clients, fournisseurs, devis, factures, achats, encours. Absorbe le CRM.",
  },
  {
    key: "stock",
    name: "Catalogue & Stock",
    layer: "socle",
    // En base : articles, familles, unités, modèles et variantes, codes
    // scannables, dépôts, mouvements typés dont l'ajustement d'inventaire,
    // valorisation au coût moyen pondéré, réapprovisionnement. Restent
    // l'inventaire tournant, les lots et les dates de péremption.
    status: "en_cours",
    requires: [],
    description:
      "Articles, dépôts, mouvements typés, inventaires, valorisation, lots.",
  },
  {
    key: "comptabilite",
    name: "Comptabilité",
    layer: "socle",
    // En base : plan de comptes SYSCOHADA, journaux, écritures équilibrées et
    // états financiers déduits du grand livre. Fiscalité : TVA mensuelle lue
    // dans les écritures, déclarée dans l'ordre (liquidation 4441/4449, mois
    // verrouillé), payée depuis la trésorerie ; impôt sur les bénéfices par
    // règle du pays attestée (taux, minimum forfaitaire), constaté avant la
    // clôture et payé en fractions l'année suivante ; clôture d'exercice
    // (131/139), affectation du résultat, réouverture motivée qui contrepasse.
    // Bilan cumulé et à-nouveaux lus dans les soldes, tableau des flux de
    // trésorerie (méthode indirecte, contrôlé par la classe 5), liasse
    // annuelle imprimable, notes annexes : calculées depuis les comptes, le
    // personnel et la fiche Entreprise, ou rédigées par le comptable. Reste
    // le dépôt au format de la DGI.
    status: "en_cours",
    requires: ["tiers"],
    description:
      "SYSCOHADA, journaux, états financiers, fiscalité. Consomme les écritures des autres modules.",
  },
  {
    key: "personnes",
    name: "Personnes & Rémunération",
    layer: "socle",
    // En base : collaborateurs et contrats, intervenants, pointages et bons de
    // paiement — le versement à un intervenant pose son écriture en 637.
    // Dossier du collaborateur avec ses pièces. Paie émise : barème par entreprise
    // attesté vérifié, bulletins numérotés et figés, écriture de paie,
    // salaires payés depuis la trésorerie, versements CNPS et impôt, état
    // mensuel des cotisations. Le bulletin se cale sur Présences : entrée ou
    // sortie dans le mois, congé sans solde et absences saisies retenus au
    // prorata des jours, congés payés pris et solde imprimés. Rappel de
    // salaire ou reprise de trop-perçu sur le bulletin, chiffré depuis les
    // mois validés après une augmentation rétroactive. État annuel DISA par
    // collaborateur, assiette retraite plafonnée mois par mois. Restent
    // l'allocation de congés payés et le fichier de dépôt au gabarit e-CNPS.
    status: "en_cours",
    requires: [],
    description:
      "Deux régimes : collaborateurs (contrat, bulletin, CNPS, ITS) et intervenants " +
      "(maçon, manœuvre, tâcheron, extra) payés à la journée, à la tâche ou à l'unité d'œuvre.",
  },
  {
    key: "documents",
    name: "Documents & Signature",
    layer: "socle",
    // En base : bibliothèque, rattachement polymorphe, échéances de validité,
    // demandes de signature et signataires. Le fichier vit dans un dépôt privé,
    // lu par URL signée. Signature à l'écran, interne ou par lien personnel,
    // PDF signé et certificat de preuve : signature SIMPLE, pas qualifiée.
    status: "en_cours",
    requires: [],
    description:
      "Pièces rattachées aux entités métier, permissions, signature électronique.",
  },

  {
    key: "archives",
    name: "Archives numériques",
    layer: "socle",
    // En base : espace d'archivage par personne, empreinte SHA-256 au dépôt,
    // retrait masquant pendant 24 h puis scellement, supervision par
    // l'administrateur légal avec vérification d'intégrité et journal des
    // accès. Restent la durée de conservation légale par nature de pièce et
    // l'export horodaté d'un dossier complet.
    status: "en_cours",
    requires: [],
    description:
      "Espace d'archivage de chaque utilisateur, intègre et tracé, consultable par l'administrateur légal.",
  },

  {
    key: "presences",
    name: "Présences et congés",
    layer: "socle",
    // En base : pointage automatique à la première activité du jour (compte
    // et fiche collaborateur), pointage et correction à la main, horaires et
    // retards, jours fériés du pays, demandes de congé numérotées et
    // décidées, soldes en centièmes de jour avec reprise et majorations.
    // Le sans solde accordé est retenu sur la paie du mois. Reste le badge QR.
    status: "en_cours",
    requires: ["personnes"],
    description: "Pointage automatique à la connexion, registre des présences, retards, congés et soldes.",
  },

  {
    key: "taches",
    name: "Tâches",
    layer: "socle",
    // En base : tâches numérotées, créées pour soi ou attribuées, exécutées
    // à faire → en cours → terminée avec compte rendu, annulation motivée,
    // réattribution journalisée. Restent les tâches récurrentes, les
    // sous-tâches et le rattachement à un projet ou à un client.
    status: "en_cours",
    requires: [],
    description: "Liste de tâches de chacun, attribution à un membre, exécution suivie et tracée.",
  },

  {
    key: "planning",
    name: "Planning",
    layer: "socle",
    // En base : horaires habituels par jour, créneaux de statut (occupé, en
    // mission, en courses, sur le terrain…) sans chevauchement, statut posé
    // « maintenant » pour une durée, vue de l'équipe et gestion par
    // l'encadrement. Restent les créneaux récurrents et le statut affiché
    // dans la messagerie.
    status: "en_cours",
    requires: [],
    get description() {
      return `Planning commun de l'équipe, agenda ${deLaDirection()}, semaines types et plannings des départements.`;
    },
  },

  {
    key: "achats",
    name: "Achats & Fournisseurs",
    layer: "socle",
    // En base : bons de commande, réceptions qui font entrer le stock au prix
    // commandé, factures fournisseurs comptabilisées (6xx/4451/401) avec
    // contrôle face à la réception, règlements depuis la trésorerie et
    // lettrage du 401, réassort préparé en brouillon. Restent l'avoir
    // fournisseur et le retour de marchandise.
    status: "en_cours",
    requires: ["tiers", "stock", "comptabilite", "tresorerie"],
    description: "Commandes fournisseurs, réceptions, factures d'achat, dettes et règlements.",
  },
  {
    key: "tresorerie",
    name: "Trésorerie",
    layer: "socle",
    // En base : caisses, banques et portefeuilles adossés à un compte de
    // classe 5, soldes lus dans les écritures ; virements internes en deux
    // temps par le 585 ; bons de caisse approuvés puis décaissés ; avances au
    // personnel (4251) justifiées ou remboursées ; arrêtés de caisse ;
    // mouvements libres (apport, emprunt, virement sans facture) ; charges
    // lues dans la classe 6, charges récurrentes ; rapprochement bancaire par
    // import CSV ; plan de trésorerie à 13 semaines. Restent l'import OFX et
    // les relevés mobile money.
    status: "en_cours",
    requires: ["comptabilite"],
    description: "Caisses, banques, mobile money, virements internes, petite caisse, avances, rapprochement bancaire, prévisions.",
  },

  {
    key: "communication",
    name: "Communication",
    layer: "socle",
    // En base : notifications internes (cloche), envois e-mail et WhatsApp
    // tracés un par un, pièces envoyées aux clients par lien signé, relances,
    // désinscriptions, messages groupés au personnel et aux clients.
    status: "en_cours",
    requires: [],
    description: "Notifications internes, envois aux clients par e-mail et WhatsApp, relances, messages groupés.",
  },
  {
    key: "messagerie",
    name: "Messagerie interne",
    layer: "socle",
    // En base : conversations privées et groupes, messages, pièces jointes,
    // accusés de lecture. Le rafraîchissement se fait par interrogation
    // régulière, pas de LISTEN/NOTIFY derrière le pooler en mode transaction.
    status: "en_cours",
    requires: [],
    description: "Discussions privées entre utilisateurs et groupes créés par l'administration.",
  },

  {
    key: "meeting",
    name: "Meeting",
    layer: "socle",
    // En base : réunions numérotées, programmées ou ouvertes sur-le-champ,
    // invités, feuille de présence au signal près, compte rendu. Images et
    // son en WebRTC par le serveur vidéo du module Sécurité (chacun publie un
    // flux en WHIP, lit les autres en WHEP), chaque flux autorisé par Maria
    // Suite. Dans la salle : main levée, réactions, discussion écrite, qui
    // parle. L'organisateur désactive ou réactive le lien, ou supprime la
    // réunion. Restent l'enregistrement et la réunion récurrente.
    status: "en_cours",
    requires: [],
    description: "Réunions d'équipe à distance : caméra, micro, partage d'écran, présence et compte rendu.",
  },

  {
    key: "reglement",
    name: "Règlement intérieur",
    layer: "socle",
    // En base : versions numérotées publiées par les ressources humaines
    // (préambule, articles en sommaire, date d'effet, ce qui change), texte
    // figé à la publication. Lecture bloquante : rien ne s'ouvre avant
    // « J'ai lu et j'accepte », horodaté par version. Suivi de qui a lu,
    // relance dans la cloche. Reste le règlement signé et visé, en pièce jointe.
    status: "en_cours",
    requires: [],
    description: "Règlement publié par les RH, lu et accepté par chacun avant d'utiliser le logiciel, à chaque nouvelle version.",
  },

  {
    key: "guide",
    name: "Guide d'utilisation",
    layer: "socle",
    // Contenu dans le code : un chapitre par entrée du menu, plus ceux de
    // tous, avec captures annotées. Même filtre que le menu. En base : les
    // chapitres lus et les passages du quiz ; suivi du parcours par les RH.
    // Aide « ? » de chaque écran vers sa section.
    status: "en_cours",
    requires: [],
    description: "Le guide de l'application, limité aux modules ouverts à chacun : parcours du nouveau venu, quiz, aide sur chaque écran.",
  },

  {
    key: "visiteurs",
    name: "Visiteurs",
    layer: "socle",
    // En base : points d'accueil (siège, chantiers, sites miniers) et leurs
    // agents, registre numéroté par accueil, rendez-vous annoncés avec QR
    // envoyé par WhatsApp, arrivée avec le numéro de la pièce (sans photo de
    // la pièce ni du visiteur), badge imprimé avec QR, sortie au
    // scan, personne visitée prévenue dans la cloche, présents à l'instant
    // pour l'évacuation. Aucune photo conservée (loi 2013-450).
    status: "en_cours",
    requires: [],
    description: "Registre des visiteurs par point d'accueil : numéro de la pièce d'identité, badge QR, présents à l'instant.",
  },

  {
    key: "courrier",
    name: "Courrier et colis",
    layer: "socle",
    // En base : registre unique des plis (arrivée CA-AAAA-NNNNN, départ
    // CD-AAAA-NNNNN), scan joint, imputation par la direction (personne,
    // service, instructions, délai), accusé de réception, traitement avec
    // la réponse partie, relance quotidienne des imputés en retard ; au
    // départ, transporteur, numéro de suivi, remise contre décharge.
    // Étiquette avec QR (`entity_codes`). Plis confidentiels masqués.
    status: "en_cours",
    requires: [],
    description: "Registre unique du courrier et des colis : imputation par la direction, accusé de réception, suivi des départs, relances.",
  },

  {
    key: "perdiem",
    name: "Perdiem",
    layer: "socle",
    // En base : barème des montants par jour tenu par la comptable (ajout,
    // modification, suppression ; une ligne déjà utilisée se retire au lieu de
    // s'effacer) et attributions PD-AAAA-NNNNN à un collaborateur, pour une
    // mission ou non, au montant du jour figé, payées ou annulées avec motif.
    status: "en_cours",
    requires: [],
    description: "Perdiem des collaborateurs en déplacement : barème des montants par jour, attributions, paiements.",
  },

  {
    key: "transmissions",
    name: "Transmissions",
    layer: "socle",
    // En base : bordereaux numérotés BT-AAAA-NNNNN, internes (mention,
    // accusé du destinataire, retour), sortants vers une entreprise (à
    // transmettre avant une date, transmis, accusés avec décharge, retour
    // avec avis : bon pour exécution, visé avec observations, refusé) et
    // entrants (attendus d'une entreprise avant une date, reçus, traités).
    // Pièces avec indice de révision, preuve jointe, relance quotidienne des
    // obligations en retard, bordereau imprimable avec QR.
    status: "en_cours",
    requires: [],
    description: "Bordereaux de transmission entre services et avec les entreprises : ce qu'on remet, ce qu'on attend, ce qui revient.",
  },

  {
    key: "magasin",
    name: "Magasins de chantier",
    layer: "metier",
    // En base : sites d'un projet, chacun avec son magasin et ses magasiniers ;
    // bons d'entrée (BE-) et de sortie (BS-) acceptés par qui conduit le
    // chantier ; matériel prêté et ses retours ; envois entre sites. Le stock
    // vient des mouvements du module Stock, sans que ses écrans soient ouverts.
    // Restent la réception d'une commande fournisseur par le magasinier et le
    // coût des sorties dans la marge du chantier.
    status: "en_cours",
    requires: ["projet"],
    description: "Matériel et matériaux de chaque site : bons d'entrée et de sortie, acceptations, prêts, magasiniers.",
  },

  {
    key: "support",
    name: "Support",
    layer: "socle",
    // En base : retours des utilisateurs (problème, idée, question), réponse
    // et statut suivis par l'auteur. Entre installations : un client relié
    // envoie ses retours à celle de l'éditeur et en reçoit les réponses.
    // Reste la capture d'écran jointe au retour.
    status: "en_cours",
    requires: [],
    description: "Les retours des utilisateurs pour améliorer l'application, et leurs réponses.",
  },

  {
    key: "besoins",
    name: "Expression de besoins",
    layer: "socle",
    // En base : formulaires EB-AAAA-NNNNN de plusieurs lignes, chacune
    // adressée à un département (services du Personnel) qui l'accepte, la
    // refuse avec motif, la fournit ou la réoriente. Le demandeur suit
    // chaque ligne. Accepter n'engage pas d'argent.
    status: "en_cours",
    requires: [],
    description: "Chacun demande ce qu'il lui faut dans un seul formulaire ; chaque besoin part au département concerné, qui y répond.",
  },

  {
    key: "pv",
    name: "Procès-verbaux",
    layer: "socle",
    // En base : procès-verbaux de réunion, comptes rendus et rapports.
    // Brouillon rédigé par chacun, soumis à la direction qui le renvoie
    // avec une remarque ou le publie : numéro PV-AAAA-NNNNN, texte figé,
    // diffusion à tout le personnel, à des services ou à des personnes,
    // accusé de lecture au choix et relance. Participants et présences
    // repris d'une réunion Meeting, décisions par point, actions changées
    // en tâches une à une. Nouvelle version sous le même numéro.
    status: "en_cours",
    requires: [],
    description: "Procès-verbaux, comptes rendus et rapports : rédigés, validés par la direction, diffusés au personnel avec accusé de lecture.",
  },

  {
    key: "contacts",
    name: "Contacts",
    layer: "socle",
    // En base : annuaire interne. Adresses e-mail professionnelles de
    // l'entreprise (domaine maria-groupe.com), affectées à un service puis à
    // une personne de ce service ; numéros de téléphone des collaborateurs
    // (professionnels ou personnels, ceux-ci réservés à qui tient l'annuaire).
    // Réutilise services et collaborateurs ; distinct des contacts clients
    // (`contacts_tiers`) et de la boîte mail de chacun.
    status: "en_cours",
    requires: [],
    description: "Annuaire de l'entreprise : adresses e-mail professionnelles par service, personnel et numéros de téléphone.",
  },

  {
    key: "bilan",
    name: "Bilan général",
    layer: "socle",
    // Aucun chiffre ne se saisit : tout se lit dans les modules, à la date
    // voulue. Seule exception, un exercice que l'application ne porte pas en
    // entier : la direction en saisit les totaux pour s'y comparer.
    status: "en_cours",
    requires: [],
    description: "Vue d'ensemble de l'entreprise pour la PDG et ses associés, par secteur et par pôle, comparée au point précédent.",
  },

  {
    key: "budgets",
    name: "Budgets des départements",
    layer: "socle",
    // En base : un budget par département et par exercice, en lignes par
    // poste. Brouillon, soumis, validé par la direction, validé par la
    // comptabilité, ou renvoyé et rejeté avec motif ; chaque pas est gardé.
    // Suivi prévu / réalisé sur les bons, dépenses, avances et factures.
    status: "en_cours",
    requires: [],
    description: "Budget annuel de chaque département : préparation, validation par la direction puis la comptabilité, suivi des dépenses.",
  },

  {
    key: "calculs",
    name: "Calculs chantier",
    layer: "socle",
    // En base : les ratios de l'entreprise (`reglages_calculs`). Les calculs
    // eux-mêmes sont des règles pures exécutées dans le navigateur, aux
    // formats ivoiriens (ciment en sacs de 50 kg, agglos de 40 × 20, fer en
    // barres de 12 m). Premier morceau du bureau d'études BTP : la note de
    // calcul rattachée à un projet et son passage au devis viendront ensuite.
    status: "en_cours",
    requires: [],
    description: "Quantités de matériaux d'un ouvrage : béton et fer, agglos, carrelage, pente, escalier, angle droit.",
  },

  {
    key: "prestataires",
    name: "Prestataires externes",
    layer: "socle",
    // En base : annuaire des indépendants (métiers, zone, tarif, déclaré ou
    // non) adossé à une fiche tiers, prestations de la demande au paiement,
    // avis et note moyenne, paiement comptabilisé avec retenue à la source.
    status: "en_cours",
    requires: ["tiers", "tresorerie"],
    description: "Plombiers, électriciens, photographes, monteurs vidéo : annuaire, prestations, avis et paiement.",
  },

  {
    key: "audit",
    name: "Audit interne",
    layer: "socle",
    // Les contrôles se calculent sur les vraies pièces ; les déclarations
    // couvrent ce que l'application ne voit pas ; les corrections se suivent
    // jusqu'à ce que le contrôle les confirme ; un audit arrêté ne bouge plus.
    status: "en_cours",
    requires: [],
    description: "Ce qui manque, est en retard ou ne concorde pas, avant un contrôle des impôts, de la CNPS ou de l'inspection du travail.",
  },
  {
    key: "consultants",
    name: "Cabinets consultants",
    layer: "socle",
    // En base : cabinets sous contrat adossés à une fiche tiers, missions
    // MC-AAAA-NNNNN, visites et réunions, rapports déposés, recommandations
    // confiées à un responsable. Rappels de terme et de retard. Aucun compte
    // pour le cabinet ; ses factures passent par Achats.
    status: "en_cours",
    requires: ["tiers"],
    description: "Cabinet comptable, QHSE, juridique : contrat, missions, rapports reçus et recommandations à appliquer.",
  },

  {
    key: "marches",
    name: "Appels d'offres et conventions",
    layer: "socle",
    // En base : soumissions aux appels d'offres avec dossier administratif à
    // cocher et alerte de date limite ; consultations lancées aux
    // fournisseurs, offres notées prix/technique, attribution ; conventions
    // avec préavis, reconduction tacite, avenants et résiliation.
    status: "en_cours",
    requires: ["tiers"],
    description: "Répondre aux appels d'offres, consulter des fournisseurs, suivre les conventions et leurs avenants.",
  },

  {
    key: "boite_mail",
    name: "Boîte mail",
    layer: "socle",
    // En base : la connexion IMAP/SMTP de chaque utilisateur, mot de passe
    // d'application chiffré. Les messages restent chez le fournisseur et se
    // lisent en direct ; affichage isolé, images distantes bloquées. Les
    // adresses @maria-groupe.com prennent d'elles-mêmes les serveurs Hostinger.
    status: "en_cours",
    requires: [],
    description: "Consulter et envoyer ses e-mails professionnels sans quitter l'application.",
  },

  {
    key: "securite",
    name: "Sécurité",
    layer: "socle",
    // En base : sites surveillés (magasins, entrepôts, bureaux) avec leur
    // enregistreur Hikvision ou Dahua, caméras par canal, relais du site
    // (clé dont seule l'empreinte est gardée, configuration go2rtc sans
    // secret). Images : relais → serveur vidéo MediaMTX → navigateur en
    // WebRTC, chaque publication et chaque lecture autorisées par Maria Suite,
    // chaque visionnage journalisé. Restent la main courante, les rondes des
    // gardiens, le registre des visiteurs et la relecture des enregistrements.
    status: "en_cours",
    requires: [],
    description: "Caméras des magasins, entrepôts et bureaux en direct, sur un mur d'images, avec le journal de qui regarde.",
  },

  // --------------------------------------------------------------- moteurs
  {
    key: "actifs",
    name: "Actifs / Biens & Maintenance",
    layer: "moteur",
    // En base : fiches d'actifs, interventions, relevés de compteur et
    // échéances à double déclencheur. Le coût d'entretien est la somme des
    // interventions, le compteur le dernier relevé. Restent l'amortissement,
    // la facturation des interventions sur actif de client et la récurrence
    // automatique des échéances honorées.
    status: "en_cours",
    requires: ["personnes"],
    description:
      "Fiche actif, affectation, interventions, échéances, coût de revient. " +
      "Porte parc informatique, parc automobile, flotte, garage et patrimoine.",
  },
  {
    key: "missions",
    name: "Missions & Terrain",
    layer: "moteur",
    // En base : missions, étapes validées dans l'ordre, preuves horodatées sur
    // l'appareil (photo, position, signature, note), formulaires de collecte,
    // file hors connexion de l'appareil rejouée dans l'ordre. Restent le
    // téléversement des photos hors réseau et la facturation des missions.
    status: "en_cours",
    requires: ["personnes"],
    description:
      "Mission assignée, étapes, preuves horodatées et géolocalisées, formulaires. " +
      "Porte projet, collecte terrain, livraison, BTP et agriculture.",
  },

  // -------------------------------------------------------------- métiers
  { key: "garage", name: "Garage", layer: "metier", status: "planifie", requires: ["actifs", "tiers"], description: "Interventions sur des actifs appartenant au client, donc facturables." },
  { key: "btp", name: "BTP", layer: "metier", status: "planifie", requires: ["missions", "stock", "personnes"], description: "Chantiers, matériaux, main-d'œuvre à la tâche." },
  { key: "livraison", name: "Livraison", layer: "metier", status: "planifie", requires: ["missions"], description: "Colis, déménagement, transfert." },
  {
    key: "parc_auto",
    name: "Parc automobile",
    layer: "metier",
    // En base : fiche véhicule (immatriculation, carte grise, énergie) posée
    // sur l'actif, carnet de carburant qui alimente le compteur, consommation
    // entre pleins complets, coût au kilomètre, échéances assurance, visite,
    // vignette et patente. Restent les sinistres et amendes.
    status: "en_cours",
    requires: ["actifs"],
    description: "Véhicules, conducteurs, carburant, kilométrage, entretiens, assurance, visite technique, vignette.",
  },
  {
    key: "parc_informatique",
    name: "Parc informatique",
    layer: "metier",
    // En base : fiche technique (série, système, réseau) posée sur l'actif,
    // utilisateur attribué, pannes et garanties par le moteur, licences
    // logicielles comptées par poste avec alerte de dépassement et d'expiration.
    status: "en_cours",
    requires: ["actifs"],
    description: "Ordinateurs, imprimantes, réseau, téléphones : utilisateur, garantie, pannes, licences logicielles.",
  },
  {
    key: "moyens_generaux",
    name: "Moyens généraux",
    layer: "metier",
    // En base : fournitures de bureau (catalogue, entrées chiffrées, remises
    // à un collaborateur ou un service, stock tiré des mouvements, alerte au seuil).
    // L'entretien des locaux passe par le moteur : un local est un actif de
    // type « local », avec ses interventions et ses échéances.
    status: "en_cours",
    requires: ["actifs", "personnes"],
    description: "Fournitures de bureau et entretien des locaux : stock, remises, nettoyage, réparations, contrôles.",
  },
  {
    key: "projet",
    name: "Projets et dépenses",
    layer: "metier",
    // En base : projets affectés à un responsable, budget suivi, dépenses en
    // circuit (demande, approbation par un autre, paiement avec écriture),
    // photos et preuves de paiement jointes. Restent les tâches et le planning.
    status: "en_cours",
    requires: [],
    description: "Projets, affectation, budget, dépenses tracées de la demande au paiement, photos et preuves.",
  },
  {
    key: "enquetes",
    name: "Enquêtes et satisfaction",
    layer: "metier",
    // En base : questionnaires composés par l'entreprise (notes, recommandation,
    // choix, oui/non, texte, nombre), rattachés à un projet, figés à la
    // première réponse ; réponses de terrain localisées, ou en ligne par un
    // lien public signé ; synthèse question par question et indice de
    // satisfaction. Restent la saisie hors connexion et l'envoi groupé du lien.
    status: "en_cours",
    requires: ["projet"],
    description: "Satisfaction des clients et enquêtes de terrain, rattachées aux projets : par un enquêteur ou par un lien public.",
  },
  { key: "collecte", name: "Collecte de données terrain", layer: "metier", status: "planifie", requires: ["missions"], description: "Formulaires hors connexion. Le cas qui exige le plus la synchronisation différée." },
];

const BY_KEY = new Map(MODULES.map((m) => [m.key, m]));

export function getModule(key: string): ModuleDefinition | undefined {
  return BY_KEY.get(key);
}

/**
 * Vrai quand les écrans du module lisent la base et non un jeu d'essai.
 *
 * C'est la seule question que pose l'application avant d'ouvrir un module à un
 * client. Un module inconnu du registre est fermé : mieux vaut une entrée
 * manquante qu'une entrée qui ment.
 */
export function estLivre(key: string): boolean {
  const definition = BY_KEY.get(key);
  return definition !== undefined && definition.status !== "planifie";
}

/** Les clés des modules livrés, dans l'ordre du registre. */
export const MODULES_LIVRES: string[] = MODULES.filter((m) =>
  estLivre(m.key),
).map((m) => m.key);
