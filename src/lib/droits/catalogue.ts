/**
 * Catalogue des droits, et rôles préréglés.
 *
 * Le catalogue est alimenté par le CODE, jamais par l'utilisateur : une
 * permission n'existe que si une action serveur ou un écran la vérifie. La
 * table `permissions` n'en est que le reflet en base, synchronisé par
 * `pnpm db:droits`, et sert de clé étrangère aux rôles qu'une entreprise crée
 * elle-même.
 *
 * D'où la règle de résolution, volontairement asymétrique :
 *
 *   · rôle préréglé (`proprietaire`, `gerant`, `caissier`…) → droits lus ICI.
 *     Aucune requête, et un déploiement qui ajoute une permission la donne
 *     immédiatement aux rôles concernés, sans migration de données.
 *   · rôle créé par l'entreprise → droits lus dans `role_permissions`.
 *
 * Ce fichier ne dépend de rien : ni base, ni React, ni `server-only`. C'est ce
 * qui permet de le tester sans base, et de le réutiliser plus tard côté client
 * hors connexion — la caisse doit savoir qui a le droit d'annuler un ticket
 * même quand le réseau est tombé.
 */
import { deLaDirection } from "@/lib/reglages";

export interface DefinitionDroit {
  cle: string;
  /** Module du registre auquel le droit se rattache — l'assiette de facturation. */
  moduleKey: string;
  libelle: string;
  description?: string;
}

/**
 * `organisation` n'est pas un module du registre : c'est le transverse — les
 * membres, les paramètres, l'abonnement. Il ne se vend pas, il ne se coupe pas.
 */
const TRANSVERSE = "organisation";

/**
 * Supprimer n'est pas gérer : c'est effacer une fiche saisie par erreur et
 * jamais utilisée (suppression logique, tracée). Une fiche qui a servi se met
 * en off et garde son historique. Droit à part, que seuls le propriétaire et
 * le gérant tiennent d'office.
 */
const SUPPRESSION =
  "Effacer une fiche saisie par erreur et jamais utilisée. Une fiche qui a servi " +
  "ne se supprime pas : elle se met en off et garde son historique.";

export const DROITS = [
  // ---------------------------------------------------------------- tiers
  {
    cle: "tiers.fiche.consulter",
    moduleKey: "tiers",
    libelle: "Consulter les tiers",
    description: "Voir la liste des clients et des fournisseurs, et leurs encours.",
  },
  {
    cle: "tiers.fiche.gerer",
    moduleKey: "tiers",
    libelle: "Gérer les tiers",
    description: "Créer, modifier et archiver un client ou un fournisseur.",
  },
  {
    cle: "tiers.fiche.supprimer",
    moduleKey: "tiers",
    libelle: "Supprimer un tiers ou un commercial",
    description: SUPPRESSION,
  },

  // ---------------------------------------------------------------- stock
  {
    cle: "stock.article.consulter",
    moduleKey: "stock",
    libelle: "Consulter le catalogue et le stock",
  },
  {
    cle: "stock.article.gerer",
    moduleKey: "stock",
    libelle: "Gérer les articles",
    description: "Créer, modifier et archiver un article, fixer son prix.",
  },
  {
    cle: "stock.depot.gerer",
    moduleKey: "stock",
    libelle: "Gérer les dépôts",
    description: "Ouvrir et fermer un dépôt, un magasin, un véhicule de tournée.",
  },
  {
    cle: "stock.mouvement.saisir",
    moduleKey: "stock",
    libelle: "Saisir un mouvement de stock",
    description: "Entrée, sortie, transfert, correction d'inventaire.",
  },
  {
    cle: "stock.mouvement.administrer",
    moduleKey: "stock",
    libelle: "Administrer les mouvements de stock",
    description:
      "Modifier, annuler ou supprimer un mouvement saisi à la main : un contre-mouvement daté du jour le compense, " +
      "jamais de réécriture. Un mouvement né d'une pièce (réception, facture) se corrige par sa pièce.",
  },

  // --------------------------------------------------------- comptabilité
  {
    cle: "comptabilite.ecriture.consulter",
    moduleKey: "comptabilite",
    libelle: "Consulter la comptabilité",
  },
  {
    cle: "comptabilite.ecriture.enregistrer",
    moduleKey: "comptabilite",
    libelle: "Enregistrer une écriture",
    description: "Comptabiliser une pièce, saisir une écriture au journal.",
  },
  {
    cle: "comptabilite.fiscalite.declarer",
    moduleKey: "comptabilite",
    libelle: "Déclarer et payer la TVA",
    description:
      "Déposer la déclaration de TVA d'un mois terminé — elle passe la liquidation et " +
      "verrouille le mois — puis payer la TVA due depuis la trésorerie.",
  },
  {
    cle: "comptabilite.exercice.cloturer",
    moduleKey: "comptabilite",
    libelle: "Clôturer un exercice",
    description:
      "Constater l'impôt sur les bénéfices, déterminer le résultat de l'année et fermer l'exercice, affecter le résultat. " +
      "Rouvrir un exercice clos, motif à l'appui : la clôture est contrepassée, jamais effacée. " +
      "Rédiger les notes annexes que les écritures ne fournissent pas (sûretés, méthodes, engagements).",
  },

  // ----------------------------------------------------------- personnes
  {
    cle: "personnes.consulter",
    moduleKey: "personnes",
    libelle: "Consulter le personnel",
    description: "Voir les collaborateurs, les intervenants et ce qui leur est dû.",
  },
  {
    cle: "personnes.salarie.gerer",
    moduleKey: "personnes",
    libelle: "Gérer les collaborateurs",
    description: "Embaucher, modifier un contrat, sortir des effectifs.",
  },
  {
    cle: "personnes.dossier.consulter",
    moduleKey: "personnes",
    libelle: "Consulter les dossiers du personnel",
    description:
      "Voir les pièces des collaborateurs — identité, CMU, casier, RIB, CV — et en ouvrir " +
      "les fichiers. Données sensibles : chaque ouverture est tracée au journal.",
  },
  {
    cle: "personnes.dossier.gerer",
    moduleKey: "personnes",
    libelle: "Tenir les dossiers du personnel",
    description: "Compléter l'état civil, la photo et les pièces d'un collaborateur, en retirer une déposée par erreur.",
  },
  {
    cle: "personnes.intervenant.gerer",
    moduleKey: "personnes",
    libelle: "Gérer les intervenants",
    description: "Ouvrir la fiche d'un maçon, d'un extra, d'un chauffeur occasionnel.",
  },
  {
    cle: "personnes.fiche.supprimer",
    moduleKey: "personnes",
    libelle: "Supprimer un collaborateur ou un intervenant",
    description: SUPPRESSION,
  },
  {
    cle: "personnes.pointage.saisir",
    moduleKey: "personnes",
    libelle: "Pointer un intervenant",
    description:
      "Constater les journées, les tâches ou les unités d'œuvre réalisées. " +
      "Le geste du chef d'équipe, sur le chantier.",
  },
  {
    cle: "personnes.paiement.regler",
    moduleKey: "personnes",
    libelle: "Régler un intervenant",
    description:
      "Émettre un bon de paiement. Geste de décaissement : il sort de l'argent " +
      "de la caisse, il est séparé du pointage à dessein.",
  },
  {
    cle: "personnes.paiement.administrer",
    moduleKey: "personnes",
    libelle: "Administrer les bons de paiement",
    description:
      "Voir tous les bons de paiement des intervenants, les modifier, les annuler ou les supprimer. " +
      "Un montant ou un moyen changé, une annulation ou une suppression contrepassent l'écriture, datée du jour ; " +
      "le numéro n'est jamais réattribué.",
  },

  {
    cle: "personnes.paie.preparer",
    moduleKey: "personnes",
    libelle: "Préparer la paie",
    description: "Calculer les bulletins du mois, saisir primes, indemnités et retenues.",
  },
  {
    cle: "personnes.paie.valider",
    moduleKey: "personnes",
    libelle: "Valider la paie et son barème",
    description:
      "Attester le barème CNPS et l'impôt sur salaire, puis valider la paie du mois : " +
      "les bulletins sont numérotés, figés et passés en comptabilité.",
  },
  {
    cle: "personnes.paie.administrer",
    moduleKey: "personnes",
    libelle: "Administrer les bulletins de paie",
    description:
      "Voir tous les bulletins, modifier ou retirer un bulletin en préparation, et annuler ou rééditer un bulletin validé " +
      "tant que la CNPS et l'impôt du mois ne sont pas versés : sa part de l'écriture de paie, et son paiement s'il est payé, " +
      "sont contrepassés ; le numéro reste, barré. Le collaborateur est prévenu.",
  },
  {
    cle: "personnes.paie.payer",
    moduleKey: "personnes",
    libelle: "Payer les salaires et les déclarations",
    description: "Verser les salaires nets, les cotisations CNPS et l'impôt retenu depuis la trésorerie.",
  },

  // -------------------------------------------------------------- actifs
  {
    cle: "actifs.consulter",
    moduleKey: "actifs",
    libelle: "Consulter les actifs",
    description: "Voir le parc, son coût d'entretien et ses échéances.",
  },
  {
    cle: "actifs.fiche.gerer",
    moduleKey: "actifs",
    libelle: "Gérer les actifs",
    description:
      "Ouvrir une fiche, l'affecter à quelqu'un, changer son état de service.",
  },
  {
    cle: "actifs.fiche.supprimer",
    moduleKey: "actifs",
    libelle: "Supprimer un actif",
    description: SUPPRESSION,
  },
  {
    cle: "actifs.intervention.saisir",
    moduleKey: "actifs",
    libelle: "Saisir une intervention",
    description: "Entretien, réparation, contrôle, et le relevé de compteur qui va avec.",
  },
  {
    cle: "actifs.echeance.gerer",
    moduleKey: "actifs",
    libelle: "Gérer les échéances",
    description: "Assurance, visite technique, garantie, entretien périodique.",
  },

  // -------------------------------------------------------- communication
  {
    cle: "communication.consulter",
    moduleKey: "communication",
    libelle: "Consulter les envois",
    description: "Voir le journal des e-mails et WhatsApp partis vers les clients et le personnel, et leurs échecs.",
  },
  {
    cle: "communication.client.notifier",
    moduleKey: "communication",
    libelle: "Écrire aux clients",
    description: "Envoyer un devis ou une facture au client, relancer une facture échue, enregistrer une désinscription.",
  },
  {
    cle: "communication.campagne.gerer",
    moduleKey: "communication",
    libelle: "Envoyer des messages groupés",
    description: "Préparer et envoyer un message à tout le personnel ou à une liste de clients.",
  },

  // ------------------------------------------------------------ présences
  {
    cle: "presences.consulter",
    moduleKey: "presences",
    libelle: "Consulter les présences de l'équipe",
    description: "Voir qui est là, les retards, le registre du mois et les soldes de congés de tous.",
  },
  {
    cle: "presences.gerer",
    moduleKey: "presences",
    libelle: "Gérer les présences",
    description: "Pointer ou corriger la présence d'un collaborateur, régler les horaires et les jours fériés.",
  },
  {
    cle: "presences.pointage.administrer",
    moduleKey: "presences",
    libelle: "Administrer les pointages",
    description:
      "Voir les pointages de chaque jour, les modifier (arrivée, départ, motif) ou les supprimer. " +
      "Chaque geste est motivé et tracé, et la personne pointée en est prévenue.",
  },
  {
    cle: "conges.demander",
    moduleKey: "presences",
    libelle: "Demander un congé",
    description: "Voir son pointage et son solde, demander un congé ou une absence pour soi.",
  },
  {
    cle: "conges.valider",
    moduleKey: "presences",
    libelle: "Accorder les congés",
    description: "Accorder ou refuser une demande, saisir un congé pour un collaborateur, ajuster un solde.",
  },
  {
    cle: "conges.administrer",
    moduleKey: "presences",
    libelle: "Administrer les congés",
    description:
      "Voir tous les congés de l'équipe, les modifier, les annuler ou les supprimer, même accordés ou entamés. " +
      "Chaque geste est tracé et le collaborateur en est prévenu ; un bulletin de paie déjà établi ne change pas.",
  },
  {
    cle: "conges.permission.administrer",
    moduleKey: "presences",
    libelle: "Administrer les permissions et absences",
    description:
      "Voir toutes les permissions et absences de l'équipe, les modifier, les annuler ou les supprimer, " +
      "même accordées ou entamées. Chaque geste est tracé et le collaborateur en est prévenu.",
  },

  // ------------------------------------------------------------- planning
  {
    cle: "planning.utiliser",
    moduleKey: "planning",
    libelle: "Tenir son planning",
    description: "Déclarer ses horaires habituels et son statut — occupé, en mission, en courses, sur le terrain — maintenant ou à l'avance.",
  },
  {
    cle: "planning.equipe.consulter",
    moduleKey: "planning",
    libelle: "Voir le planning de l'équipe",
    description: "Savoir qui est disponible maintenant, et le statut de chacun sur la semaine.",
  },
  {
    cle: "planning.gerer",
    moduleKey: "planning",
    libelle: "Gérer le planning de tous",
    description: "Poser, modifier ou supprimer le statut, les créneaux et les horaires de n'importe quel membre, et l'affecter à un renfort ou à une supervision.",
  },
  {
    cle: "planning.direction.gerer",
    moduleKey: "planning",
    get libelle() {
      return `Tenir l'agenda ${deLaDirection()}`;
    },
    description:
      "Poser et déplacer ses rendez-vous, appliquer les programmes de semaine, placer un imprévu en priorité. " +
      "Donne aussi à lire l'objet des rendez-vous confidentiels.",
  },
  {
    cle: "planning.departement.valider",
    moduleKey: "planning",
    libelle: "Valider le planning des départements",
    description: "Accepter ou renvoyer le planning qu'un département propose pour ses projets, et en préparer pour n'importe lequel.",
  },

  // ----------------------------------------------------------- messagerie
  {
    cle: "messagerie.utiliser",
    moduleKey: "messagerie",
    libelle: "Utiliser la messagerie",
    description: "Écrire en privé aux autres utilisateurs et participer aux groupes dont on est membre.",
  },
  {
    cle: "messagerie.groupe.gerer",
    moduleKey: "messagerie",
    libelle: "Créer et animer les groupes",
    description: "Créer un groupe de discussion, y ajouter ou en retirer des membres.",
  },

  // --------------------------------------------------------- prestataires
  {
    cle: "prestataires.consulter",
    moduleKey: "prestataires",
    libelle: "Consulter les prestataires",
    description: "Voir l'annuaire des prestataires, leurs prestations et l'avis qu'on en a.",
  },
  {
    cle: "prestataires.gerer",
    moduleKey: "prestataires",
    libelle: "Gérer les prestataires",
    description: "Inscrire un prestataire, lui confier une prestation, en constater la réalisation, la noter.",
  },
  {
    cle: "prestataires.payer",
    moduleKey: "prestataires",
    libelle: "Payer les prestataires",
    description: "Régler une prestation réalisée depuis la trésorerie, retenue à la source comprise.",
  },

  // --------------------------------------------------------- consultants
  {
    cle: "consultants.consulter",
    moduleKey: "consultants",
    libelle: "Consulter les cabinets consultants",
    description: "Voir les cabinets qui suivent l'entreprise, leurs missions, leurs rapports et leurs recommandations. Ni les contrats, ni les honoraires.",
  },
  {
    cle: "consultants.gerer",
    moduleKey: "consultants",
    libelle: "Gérer les cabinets consultants",
    description: "Inscrire un cabinet, tenir son contrat et ses honoraires, lui confier une mission, déposer ses rapports, distribuer ses recommandations.",
  },

  // -------------------------------------------------------------- marchés
  {
    cle: "marches.consulter",
    moduleKey: "marches",
    libelle: "Consulter les marchés",
    description: "Voir les appels d'offres en cours, les consultations de fournisseurs et les conventions.",
  },
  {
    cle: "marches.soumission.gerer",
    moduleKey: "marches",
    libelle: "Répondre aux appels d'offres",
    description: "Ouvrir une soumission, tenir son dossier administratif, la déposer, en noter le résultat.",
  },
  {
    cle: "marches.consultation.gerer",
    moduleKey: "marches",
    libelle: "Consulter des fournisseurs",
    description: "Lancer une mise en concurrence, inviter des fournisseurs, saisir et comparer leurs offres, attribuer.",
  },
  {
    cle: "marches.convention.gerer",
    moduleKey: "marches",
    libelle: "Gérer les conventions",
    description: "Enregistrer une convention, ses avenants, sa résiliation, et le document signé.",
  },

  // ------------------------------------------------------------ boîte mail
  {
    cle: "boite_mail.utiliser",
    moduleKey: "boite_mail",
    libelle: "Utiliser sa boîte mail dans l'application",
    description: "Connecter SA propre adresse e-mail et la consulter sans quitter l'application. Personne d'autre n'y accède.",
  },

  // ----------------------------------------------------------- parc auto
  {
    cle: "parc_auto.consulter",
    moduleKey: "parc_auto",
    libelle: "Consulter le parc automobile",
    description: "Voir les véhicules, leur kilométrage, leur carburant et leurs échéances.",
  },
  {
    cle: "parc_auto.vehicule.gerer",
    moduleKey: "parc_auto",
    libelle: "Gérer les véhicules",
    description: "Ouvrir la fiche d'un véhicule, compléter sa carte grise, lui attribuer un conducteur.",
  },
  {
    cle: "parc_auto.carburant.saisir",
    moduleKey: "parc_auto",
    libelle: "Saisir les pleins de carburant",
    description: "Noter un plein : volume, montant, kilométrage. Le geste du conducteur ou du chef de parc.",
  },

  // --------------------------------------------------- parc informatique
  {
    cle: "parc_informatique.consulter",
    moduleKey: "parc_informatique",
    libelle: "Consulter le parc informatique",
    description: "Voir les équipements, leurs utilisateurs, leurs garanties et les licences.",
  },
  {
    cle: "parc_informatique.equipement.gerer",
    moduleKey: "parc_informatique",
    libelle: "Gérer les équipements informatiques",
    description: "Ouvrir la fiche d'un équipement, compléter sa fiche technique, l'attribuer à un utilisateur.",
  },
  {
    cle: "parc_informatique.licence.gerer",
    moduleKey: "parc_informatique",
    libelle: "Gérer les licences logicielles",
    description: "Enregistrer une licence, voir sa clé, l'installer sur un poste ou l'en retirer.",
  },

  // ---------------------------------------------------- moyens généraux
  {
    cle: "moyens_generaux.consulter",
    moduleKey: "moyens_generaux",
    libelle: "Consulter les moyens généraux",
    description: "Voir les fournitures de bureau, leur stock, et l'entretien des locaux.",
  },
  {
    cle: "moyens_generaux.gerer",
    moduleKey: "moyens_generaux",
    libelle: "Gérer les moyens généraux",
    description: "Ajouter une fourniture, enregistrer un achat ou une remise, ouvrir la fiche d'un local.",
  },

  // ---------------------------------------------------------- facturation
  {
    cle: "commercial.piece.consulter",
    moduleKey: "tiers",
    libelle: "Consulter les devis et factures",
    description: "Voir les pièces commerciales, leurs règlements et ce qui reste dû.",
  },
  {
    cle: "commercial.piece.gerer",
    moduleKey: "tiers",
    libelle: "Établir devis et factures",
    description:
      "Préparer un brouillon, l'émettre, convertir un devis. L'émission d'une " +
      "facture sort le stock et passe l'écriture.",
  },
  {
    cle: "commercial.piece.annuler",
    moduleKey: "tiers",
    libelle: "Annuler une facture",
    description: "Émettre l'avoir qui annule une facture. Défait une recette : à réserver.",
  },
  {
    cle: "commercial.devis.administrer",
    moduleKey: "tiers",
    libelle: "Administrer les devis",
    description:
      "Modifier un devis déjà envoyé, accepté ou refusé (une nouvelle version est émise, l'ancienne annulée), " +
      "annuler ou supprimer tout devis pas encore facturé.",
  },
  {
    cle: "commercial.avoir.administrer",
    moduleKey: "tiers",
    libelle: "Administrer les avoirs",
    description:
      "Annuler un avoir émis (écriture contrepassée, retour en stock défait ; la facture qu'il annulait redevient " +
      "à encaisser) ou le supprimer. Défait une annulation : à réserver.",
  },
  {
    cle: "commercial.facture.administrer",
    moduleKey: "tiers",
    libelle: "Administrer les factures clients",
    description:
      "Rectifier une facture émise (avoir puis nouvelle facture, règlements reportés), l'annuler même réglée " +
      "(règlements contrepassés) ou la supprimer avec son avoir. Les numéros ne sont jamais réattribués.",
  },
  {
    cle: "commercial.reglement.encaisser",
    moduleKey: "tiers",
    libelle: "Encaisser un règlement client",
    description: "Enregistrer un paiement reçu sur une facture.",
  },
  {
    cle: "commercial.commission.gerer",
    moduleKey: "tiers",
    libelle: "Gérer les commerciaux et leurs commissions",
    description:
      "Créer les commerciaux, fixer leurs règles de commission (part fixe, taux, paliers), " +
      "suivre leurs réalisations et valider la commission du mois.",
  },
  {
    cle: "commercial.commission.payer",
    moduleKey: "tiers",
    libelle: "Payer les commissions",
    description: "Verser une commission validée depuis la trésorerie, ou l'ajouter au bulletin de paie d'un collaborateur.",
  },
  {
    cle: "commercial.prospection.planifier",
    moduleKey: "tiers",
    libelle: "Élaborer son plan de prospection",
    description:
      "Le commercial établit ses plans de prospection : zone, objectifs, prospects et leur type, " +
      "visites et appels planifiés, comptes rendus. Il ne voit que les siens.",
  },
  {
    cle: "commercial.prospection.superviser",
    moduleKey: "tiers",
    libelle: "Superviser la prospection",
    description: "Voir et suivre les plans de prospection de tous les commerciaux, en établir pour eux.",
  },

  // ------------------------------------------------------------- missions
  {
    cle: "missions.consulter",
    moduleKey: "missions",
    libelle: "Consulter les missions",
    description: "Voir les missions, leurs étapes et les preuves rapportées.",
  },
  {
    cle: "missions.mission.gerer",
    moduleKey: "missions",
    libelle: "Gérer les missions",
    description:
      "Ouvrir une mission, l'attribuer, la déclarer échouée ou l'annuler. " +
      "Séparé de la saisie terrain : celui qui planifie n'est pas celui qui rapporte.",
  },
  {
    cle: "missions.terrain.saisir",
    moduleKey: "missions",
    libelle: "Rapporter du terrain",
    description:
      "Valider une étape, joindre une photo, une position, une signature, une note, " +
      "répondre à un formulaire. Le geste du chef d'équipe ou du livreur.",
  },
  {
    cle: "missions.ordre.emettre",
    moduleKey: "missions",
    libelle: "Émettre des ordres de mission",
    description: "Voir ses ordres de mission ; en préparer pour son département, quand la direction l'a ouvert, et les soumettre.",
  },
  {
    cle: "missions.ordre.reviser",
    moduleKey: "missions",
    libelle: "Réviser les ordres de mission",
    description:
      "Voir les ordres de tous les départements, les corriger, les réviser, les renvoyer ou les rejeter avant la validation. " +
      "Le geste de l'assistant(e) de direction.",
  },
  {
    cle: "missions.ordre.valider",
    moduleKey: "missions",
    libelle: "Valider les ordres de mission",
    description:
      "Valider définitivement un ordre avant qu'il parte à la comptabilité, l'annuler, et choisir les départements qui en émettent. " +
      "Le geste de la PDG.",
  },
  {
    cle: "missions.ordre.regler",
    moduleKey: "missions",
    libelle: "Mettre en paiement les ordres de mission",
    description: "Recevoir les ordres validés et ouvrir leurs perdiem et leur bon de caisse. Le geste de la comptable.",
  },
  {
    cle: "missions.formulaire.gerer",
    moduleKey: "missions",
    libelle: "Composer les formulaires",
    description: "Créer un formulaire de collecte et choisir ses champs.",
  },

  // ----------------------------------------------------------- documents
  {
    cle: "documents.consulter",
    moduleKey: "documents",
    libelle: "Consulter les documents",
    description: "Voir la bibliothèque et ouvrir une pièce jointe.",
  },
  {
    cle: "documents.gerer",
    moduleKey: "documents",
    libelle: "Déposer et retirer un document",
    description:
      "Joindre une pièce à un client, un collaborateur, un actif. Retirer un document " +
      "efface son fichier pour de bon.",
  },
  {
    cle: "documents.signature.demander",
    moduleKey: "documents",
    libelle: "Demander une signature",
    description: "Ouvrir une demande et désigner ses signataires.",
  },
  {
    cle: "documents.signature.signer",
    moduleKey: "documents",
    libelle: "Signer",
    description:
      "Apposer SA signature sur un document qu'on nous demande de signer, depuis son " +
      "compte. Personne ne signe à la place d'un autre.",
  },
  {
    cle: "documents.signature.registre",
    moduleKey: "documents",
    libelle: "Tenir le registre des signatures",
    description:
      "Voir et imprimer tout ce qui a été signé dans l'entreprise, contrats et bulletins " +
      "compris. Sans ce droit, chacun n'y retrouve que ce qu'il a signé ou fait signer.",
  },
  {
    cle: "documents.courrier.rediger",
    moduleKey: "documents",
    libelle: "Tenir les courriers de l'entreprise",
    description:
      "Voir, corriger, envoyer et imputer les courriers rédigés par les autres, sauf les confidentiels. " +
      "Rédiger les siens ne demande aucun droit : tout compte le peut.",
  },

  // ------------------------------------------------------------- archives
  {
    cle: "archives.consulter",
    moduleKey: "archives",
    libelle: "Consulter ses archives",
    description: "Voir son espace d'archivage et rouvrir ce qu'on y a déposé.",
  },
  {
    cle: "archives.deposer",
    moduleKey: "archives",
    libelle: "Archiver des données",
    description:
      "Déposer des fichiers dans son espace, modifier leur titre, rubrique ou dossier, " +
      "les désactiver puis les réactiver, et les supprimer pendant le délai de correction.",
  },
  {
    cle: "archives.dossier.gerer",
    moduleKey: "archives",
    libelle: "Gérer les dossiers d'archives",
    description:
      "Créer un dossier partagé, le renommer, décider quels membres le voient et " +
      "s'ils peuvent y déposer. Celui qui gère les dossiers les voit tous.",
  },
  {
    cle: "archives.superviser",
    moduleKey: "archives",
    libelle: "Superviser les archives",
    description:
      "Voir et ouvrir les archives de tous les membres, désactivées comprises, les modifier, " +
      "les désactiver, les réactiver ou les supprimer, vérifier leur intégrité et lire le " +
      "journal des accès. Propriétaire et gérant par défaut. " +
      "Chaque ouverture est tracée.",
  },

  // --------------------------------------------------------------- tâches
  {
    cle: "taches.consulter",
    moduleKey: "taches",
    libelle: "Consulter ses tâches",
    description: "Voir les tâches qu'on exécute et celles qu'on a confiées.",
  },
  {
    cle: "taches.executer",
    moduleKey: "taches",
    libelle: "Créer et exécuter ses tâches",
    description: "Se créer une tâche, la commencer, la terminer avec son compte rendu.",
  },
  {
    cle: "taches.attribuer",
    moduleKey: "taches",
    libelle: "Attribuer les tâches",
    description:
      "Confier une tâche à un autre membre, la réattribuer, voir toutes les tâches de " +
      "l'entreprise et agir sur chacune.",
  },
  {
    cle: "taches.rapport.suivre",
    moduleKey: "taches",
    libelle: "Suivre les rapports journaliers",
    description:
      "Voir les rapports journaliers de tous les collaborateurs, service par service, les " +
      "valider ou les renvoyer, imprimer le récap du jour et le rapport global de la semaine. Le " +
      "supérieur hiérarchique valide déjà ceux de son équipe sans ce droit.",
  },
  {
    cle: "taches.evaluer",
    moduleKey: "taches",
    libelle: "Évaluer les collaborateurs",
    description:
      "Voir le classement des collaborateurs sur les tâches qu'on leur a fixées (pourcentage " +
      "de réalisation, note sur 20), établir leur évaluation d'une période, y ajouter une " +
      "appréciation et la publier. Chaque collaborateur lit les siennes une fois publiées.",
  },

  // -------------------------------------------------------------- meeting
  {
    cle: "meeting.participer",
    moduleKey: "meeting",
    libelle: "Participer aux réunions",
    description: "Voir les réunions où l'on est invité, entrer dans la salle, parler, se montrer et partager son écran.",
  },
  {
    cle: "meeting.organiser",
    moduleKey: "meeting",
    libelle: "Organiser les réunions",
    description:
      "Programmer une réunion ou en ouvrir une sur-le-champ, inviter, la terminer pour tous, " +
      "l'annuler et rédiger son compte rendu — y compris celles d'un autre organisateur.",
  },

  // --------------------------------------------------- règlement intérieur
  {
    cle: "reglement.consulter",
    moduleKey: "reglement",
    libelle: "Lire le règlement intérieur",
    description:
      "Lire le règlement en vigueur et ses versions précédentes. Accordé à tous les " +
      "comptes, quel que soit le rôle : le règlement s'impose à chacun.",
  },
  {
    cle: "reglement.gerer",
    moduleKey: "reglement",
    libelle: "Publier le règlement intérieur",
    description:
      "Rédiger une nouvelle version, la publier avec sa date d'effet, voir qui l'a lue " +
      "et acceptée, relancer les retardataires.",
  },

  // --------------------------------------------------- guide d'utilisation
  {
    cle: "guide.consulter",
    moduleKey: "guide",
    libelle: "Lire le guide d'utilisation",
    description:
      "Lire le guide des modules qui vous sont ouverts, suivre son parcours et passer " +
      "le quiz. Accordé à tous les comptes, quel que soit le rôle.",
  },
  {
    cle: "guide.suivre",
    moduleKey: "guide",
    libelle: "Suivre la formation des nouveaux venus",
    description: "Voir où en est chacun dans le parcours du guide et ses résultats au quiz.",
  },

  // ------------------------------------------------------------- visiteurs
  {
    cle: "visiteurs.accueillir",
    moduleKey: "visiteurs",
    libelle: "Accueillir les visiteurs",
    description:
      "Enregistrer l'arrivée et la sortie des visiteurs, relever leur pièce d'identité, " +
      "imprimer leur badge, dans les points d'accueil qu'on tient.",
  },
  {
    cle: "visiteurs.annoncer",
    moduleKey: "visiteurs",
    libelle: "Annoncer un visiteur",
    description: "Annoncer un rendez-vous à l'accueil et envoyer au visiteur son QR d'entrée par WhatsApp.",
  },
  {
    cle: "visiteurs.superviser",
    moduleKey: "visiteurs",
    libelle: "Superviser tous les accueils",
    description:
      "Voir le registre et les présents de tous les points d'accueil, créer les accueils " +
      "et désigner leurs agents.",
  },

  // ------------------------------------------------------ courrier et colis
  {
    cle: "courrier.consulter",
    moduleKey: "courrier",
    libelle: "Consulter le registre du courrier",
    description: "Voir tous les plis arrivés et partis, sauf l'objet et le scan des plis confidentiels qui ne vous sont pas imputés.",
  },
  {
    cle: "courrier.enregistrer",
    moduleKey: "courrier",
    libelle: "Enregistrer le courrier",
    description:
      "Enregistrer les plis arrivés et partis, joindre leur scan, imprimer l'étiquette, " +
      "noter l'expédition (transporteur, suivi) et la remise contre décharge.",
  },
  {
    cle: "courrier.imputer",
    moduleKey: "courrier",
    libelle: "Imputer le courrier",
    description: "Attribuer un courrier arrivé à une personne et à un service, avec des instructions et un délai de réponse.",
  },
  {
    cle: "courrier.recevoir",
    moduleKey: "courrier",
    libelle: "Recevoir son courrier",
    description: "Voir le courrier qui vous est imputé, en accuser réception et le traiter. Accordé à tous les comptes.",
  },
  {
    cle: "courrier.rediger",
    moduleKey: "courrier",
    libelle: "Écrire un courrier",
    description: "Écrire ou importer un courrier sur le papier à en-tête, l'imprimer, l'envoyer, l'imputer à un département, et répondre à ceux adressés au sien. Accordé à tous les comptes.",
  },

  // ---------------------------------------------------------- transmissions
  {
    cle: "transmissions.emettre",
    moduleKey: "transmissions",
    libelle: "Transmettre des pièces",
    description:
      "Établir un bordereau de transmission — à un autre service, à une entreprise, ou pour " +
      "attendre ce qu'une entreprise doit nous remettre — et suivre ceux qu'on a établis.",
  },
  {
    cle: "transmissions.superviser",
    moduleKey: "transmissions",
    libelle: "Superviser les transmissions",
    description: "Voir tous les bordereaux de l'entreprise, leurs retards et leurs retours.",
  },
  {
    cle: "transmissions.recevoir",
    moduleKey: "transmissions",
    libelle: "Recevoir des transmissions",
    description: "Voir les bordereaux qui vous sont adressés, en accuser réception et rendre votre retour. Accordé à tous les comptes.",
  },

  // -------------------------------------------------- magasins de chantier
  {
    cle: "magasin.utiliser",
    moduleKey: "magasin",
    libelle: "Voir les magasins de ses chantiers",
    description: "Voir les magasins des sites qu'on tient ou des chantiers qu'on conduit, et y accepter les bons. Accordé à tous les comptes : l'affectation décide des sites.",
  },
  {
    cle: "magasin.tenir",
    moduleKey: "magasin",
    libelle: "Tenir un magasin de chantier",
    description: "Pouvoir être affecté à un ou plusieurs sites comme magasinier, et y établir les bons d'entrée et de sortie.",
  },
  {
    cle: "magasin.superviser",
    moduleKey: "magasin",
    libelle: "Superviser les magasins de chantier",
    description: "Voir tous les magasins, ouvrir les sites, affecter les magasiniers, accepter ou annuler les bons de tous les chantiers.",
  },

  // -------------------------------------------------------------- besoins
  {
    cle: "besoins.exprimer",
    moduleKey: "besoins",
    libelle: "Exprimer ses besoins",
    description: "Envoyer un formulaire de besoins aux départements concernés, suivre leurs réponses, et répondre à ceux adressés à son propre département. Accordé à tous les comptes.",
  },
  {
    cle: "besoins.superviser",
    moduleKey: "besoins",
    libelle: "Superviser les besoins",
    description: "Voir les besoins de tous les départements et y répondre à leur place.",
  },

  // ------------------------------------------------------------- support
  {
    cle: "support.utiliser",
    moduleKey: "support",
    libelle: "Écrire au support",
    description: "Signaler un problème, proposer une idée ou poser une question sur l'application, et suivre la réponse. Accordé à tous les comptes.",
  },
  {
    cle: "support.traiter",
    moduleKey: "support",
    libelle: "Traiter les retours de l'entreprise",
    description: "Lire les retours de tous les comptes de l'entreprise et y répondre.",
  },
  {
    cle: "support.clients",
    moduleKey: "support",
    libelle: "Traiter les retours des clients",
    description: "Chez l'éditeur de l'application : lire les retours des entreprises clientes et y répondre. Sans effet dans les autres installations.",
  },

  // ------------------------------------------------------- procès-verbaux
  {
    cle: "pv.consulter",
    moduleKey: "pv",
    libelle: "Lire les procès-verbaux",
    description:
      "Lire les procès-verbaux, comptes rendus et rapports qui vous sont diffusés, et en accuser " +
      "réception. Accordé à tous les comptes.",
  },
  {
    cle: "pv.rediger",
    moduleKey: "pv",
    libelle: "Rédiger des procès-verbaux",
    description: "Rédiger un procès-verbal, un compte rendu ou un rapport et le soumettre à la direction. Accordé à tous les comptes.",
  },
  {
    cle: "pv.valider",
    moduleKey: "pv",
    libelle: "Valider et publier les procès-verbaux",
    description:
      "Relire les procès-verbaux soumis, les renvoyer avec une remarque ou les publier et les " +
      "diffuser ; voir tous les procès-verbaux de l'entreprise et qui les a lus.",
  },

  // ---------------------------------------------------------------- contacts
  {
    cle: "contacts.consulter",
    moduleKey: "contacts",
    libelle: "Consulter l'annuaire",
    description:
      "Lire l'annuaire de l'entreprise : nom et prénoms, service, poste, adresses e-mail " +
      "professionnelles et numéros professionnels des collaborateurs. Les numéros personnels " +
      "restent réservés à ceux qui tiennent l'annuaire.",
  },
  {
    cle: "contacts.gerer",
    moduleKey: "contacts",
    libelle: "Tenir l'annuaire",
    description:
      "Lister les adresses e-mail professionnelles, les affecter à un service puis à une personne " +
      "de ce service, ajouter ou retirer les numéros de téléphone des collaborateurs. Donne aussi " +
      "accès aux numéros personnels.",
  },

  // --------------------------------------------------------------- budgets
  {
    cle: "budgets.consulter",
    moduleKey: "budgets",
    libelle: "Consulter le budget de son département",
    description: "Voir le budget de son département, l'avancement de sa validation et ce qui en est déjà dépensé. Accordé à tous les comptes.",
  },
  {
    cle: "budgets.preparer",
    moduleKey: "budgets",
    libelle: "Préparer le budget de son département",
    description: "Saisir les lignes du budget de son département et le soumettre à la direction. Accordé à tous les comptes.",
  },
  {
    cle: "budgets.direction.valider",
    moduleKey: "budgets",
    libelle: "Valider les budgets pour la direction",
    description:
      "Première validation : voir les budgets de tous les départements, les valider, les renvoyer pour correction ou les " +
      "rejeter, et rouvrir un budget validé. Le geste de la PDG.",
  },
  {
    cle: "bilan.consulter",
    moduleKey: "bilan",
    libelle: "Consulter le bilan général",
    description:
      "La vue d'ensemble de l'entreprise pour la PDG et ses associés : finances, chantiers, clients, équipe, pôles, " +
      "comparés au point précédent. Coché ici, ce droit ne vaut que pour la PDG, ses associés et l'administrateur : " +
      "la PDG l'ouvre aux autres comptes depuis Bilan › Accès.",
  },
  {
    cle: "audit.consulter",
    moduleKey: "audit",
    libelle: "Tenir l'audit interne",
    description:
      "Tout ce qui manque, est en retard ou ne concorde pas dans l'entreprise, avant un contrôle fiscal, social ou du travail : " +
      "lire les constats, y répondre, confier les corrections, arrêter un audit. Coché ici, ce droit ne vaut que pour la PDG et " +
      "l'administrateur : la PDG l'ouvre aux autres comptes depuis Audit interne › Accès.",
  },
  {
    cle: "budgets.comptabilite.valider",
    moduleKey: "budgets",
    libelle: "Valider les budgets pour la comptabilité",
    description:
      "Seconde validation, après la direction : voir les budgets de tous les départements, les valider, les renvoyer ou les " +
      "rejeter, et corriger le département d'une dépense.",
  },

  // ---------------------------------------------------------------- perdiem
  {
    cle: "perdiem.consulter",
    moduleKey: "perdiem",
    libelle: "Consulter les perdiem",
    description: "Voir le barème des perdiem et ceux attribués aux collaborateurs.",
  },
  {
    cle: "perdiem.gerer",
    moduleKey: "perdiem",
    libelle: "Gérer les perdiem",
    description:
      "Ajouter, modifier et supprimer les montants du barème ; attribuer un perdiem à un collaborateur, le payer ou l'annuler. " +
      "C'est le rôle de la comptable.",
  },

  // ------------------------------------------------------ projets et dépenses
  {
    cle: "projet.consulter",
    moduleKey: "projet",
    libelle: "Consulter les projets et dépenses",
    description: "Voir les projets, leur budget consommé, leurs photos et le circuit de chaque dépense.",
  },
  {
    cle: "projet.gerer",
    moduleKey: "projet",
    libelle: "Gérer les projets",
    description: "Créer un projet, l'affecter à un responsable, changer son statut, ajouter photos et pièces.",
  },
  {
    cle: "projet.terrain.collecter",
    moduleKey: "projet",
    libelle: "Relever sur le terrain",
    description:
      "Voir les projets qui vous sont confiés (comme agent, superviseur ou chef de projet) et y relever ce qui est constaté, " +
      "avec photo et position GPS. Accordé à tous les comptes : seuls les projets où vous êtes en poste apparaissent.",
  },
  {
    cle: "projet.situations.gerer",
    moduleKey: "projet",
    libelle: "Établir les situations de travaux",
    description:
      "Fixer les conditions du marché d'un projet (montant HT, retenue de garantie, avance de démarrage, TVA), " +
      "établir chaque situation de travaux numérotée, et annuler la dernière avec un motif.",
  },

  {
    cle: "projet.dqe.gerer",
    moduleKey: "projet",
    libelle: "Établir le DQE d'un chantier",
    description:
      "Composer le devis quantitatif et estimatif d'un projet : ajouter des postes depuis la bibliothèque d'ouvrages " +
      "ou en saisie libre, coller un DQE depuis un tableur, corriger quantités et prix, voir le déboursé sec et la marge. " +
      "En tirer un devis client demande en plus le droit de faire des devis.",
  },
  {
    cle: "projet.ouvrages.gerer",
    moduleKey: "projet",
    libelle: "Tenir la bibliothèque d'ouvrages",
    description:
      "Créer, corriger et désactiver les ouvrages réutilisables des DQE : désignation, unité, déboursé sec " +
      "(matériaux, main-d'œuvre, matériel), coefficient de vente et prix unitaire.",
  },

  // ---------------------------------------------------------------- calculs
  {
    cle: "calculs.utiliser",
    moduleKey: "calculs",
    libelle: "Calculer les quantités d'un chantier",
    description:
      "Béton et fer, maçonnerie d'agglos, carrelage, pente, escalier, angle droit : " +
      "les quantités de matériaux d'un ouvrage, selon les ratios de l'entreprise. Enregistrer " +
      "un calcul en note numérotée sur un projet ; en tirer un devis ou une commande demande " +
      "en plus le droit de faire des devis ou de passer des commandes.",
  },
  {
    cle: "calculs.regler",
    moduleKey: "calculs",
    libelle: "Régler les ratios des calculs",
    description:
      "Fixer les dosages du béton et du mortier, les agglos au m², les pertes et les conditionnements " +
      "(sac de ciment, barre de fer), et les attester ; associer chaque matériau à son article " +
      "du catalogue ; annuler la note d'un autre.",
  },
  {
    cle: "depense.demander",
    moduleKey: "projet",
    libelle: "Demander une dépense",
    description: "Saisir un achat à faire, avec son devis, et joindre les justificatifs.",
  },
  {
    cle: "depense.approuver",
    moduleKey: "projet",
    libelle: "Approuver une dépense",
    description:
      "Accepter ou rejeter une demande. Jamais la sienne, sauf pour le propriétaire : " +
      "celui qui demande n'est pas celui qui autorise.",
  },
  {
    cle: "depense.payer",
    moduleKey: "projet",
    libelle: "Payer une dépense",
    description: "Sortir l'argent d'une dépense approuvée, joindre la preuve. Passe l'écriture.",
  },
  {
    cle: "depense.administrer",
    moduleKey: "projet",
    libelle: "Administrer les dépenses",
    description:
      "Modifier toute dépense, même approuvée ou payée, l'annuler même payée, ou la supprimer. Payée, son écriture " +
      "est contrepassée et, pour une modification, une nouvelle passée, datées du jour. N'approuve pas : une dépense " +
      "approuvée qu'il modifie repasse à l'approbation.",
  },

  // -------------------------------------------------------------- sécurité
  {
    cle: "securite.consulter",
    moduleKey: "securite",
    libelle: "Consulter les sites surveillés",
    description: "Voir les sites, leurs caméras et l'état de leurs relais — pas les images.",
  },
  {
    cle: "securite.visionner",
    moduleKey: "securite",
    libelle: "Regarder les caméras",
    description: "Ouvrir le mur d'images en direct. Chaque caméra ouverte est inscrite au journal.",
  },
  {
    cle: "securite.gerer",
    moduleKey: "securite",
    libelle: "Gérer la vidéosurveillance",
    description: "Déclarer les sites et les caméras, émettre la clé d'un relais, télécharger sa configuration.",
  },
  {
    cle: "securite.fiche.supprimer",
    moduleKey: "securite",
    libelle: "Supprimer un site ou une caméra",
    description: SUPPRESSION,
  },

  // -------------------------------------------------------------- enquêtes
  {
    cle: "enquetes.consulter",
    moduleKey: "enquetes",
    libelle: "Consulter les enquêtes",
    description: "Voir les enquêtes, leurs résultats et la satisfaction mesurée.",
  },
  {
    cle: "enquetes.gerer",
    moduleKey: "enquetes",
    libelle: "Gérer les enquêtes",
    description: "Composer un questionnaire, ouvrir et clore une enquête, envoyer le lien public.",
  },
  {
    cle: "enquetes.saisir",
    moduleKey: "enquetes",
    libelle: "Recueillir des réponses",
    description: "Remplir le questionnaire sur le terrain, répondant après répondant.",
  },

  // ---------------------------------------------------------------- achats
  {
    cle: "achats.consulter",
    moduleKey: "achats",
    libelle: "Consulter les achats",
    description: "Voir les commandes fournisseurs, les réceptions, les factures et les dettes.",
  },
  {
    cle: "achats.commande.gerer",
    moduleKey: "achats",
    libelle: "Passer les commandes fournisseurs",
    description: "Préparer, envoyer et annuler un bon de commande ; préparer le réassort.",
  },
  {
    cle: "achats.commande.administrer",
    moduleKey: "achats",
    libelle: "Administrer les commandes fournisseurs",
    description:
      "Modifier une commande déjà envoyée tant que rien n'est reçu ni facturé, abandonner le reliquat d'une commande " +
      "reçue en partie, supprimer toute commande sans réception ni facture.",
  },
  {
    cle: "achats.reception.saisir",
    moduleKey: "achats",
    libelle: "Réceptionner la marchandise",
    description: "Constater ce qui est livré au dépôt. Fait entrer le stock au prix commandé.",
  },
  {
    cle: "achats.reception.administrer",
    moduleKey: "achats",
    libelle: "Administrer les réceptions",
    description:
      "Modifier les quantités d'une réception, l'annuler ou la supprimer. Le stock suit par mouvements de correction " +
      "datés du jour ; ce qui est déjà facturé ne se retire pas.",
  },
  {
    cle: "achats.facture.saisir",
    moduleKey: "achats",
    libelle: "Enregistrer les factures fournisseurs",
    description: "Saisir et comptabiliser une facture fournisseur, l'annuler tant qu'elle n'est pas réglée.",
  },
  {
    cle: "achats.facture.administrer",
    moduleKey: "achats",
    libelle: "Administrer les factures fournisseurs",
    description:
      "Modifier toute facture fournisseur, l'annuler même réglée, ou la supprimer. L'écriture de la facture et celles " +
      "de ses règlements sont contrepassées, datées du jour ; une modification des lignes passe une nouvelle écriture.",
  },
  {
    cle: "achats.reglement.payer",
    moduleKey: "achats",
    libelle: "Régler les fournisseurs",
    description: "Payer une facture fournisseur depuis un compte de trésorerie. Passe l'écriture et lettre le compte.",
  },

  // ------------------------------------------------------------ trésorerie
  {
    cle: "tresorerie.consulter",
    moduleKey: "tresorerie",
    libelle: "Consulter la trésorerie",
    description: "Voir les caisses, banques et portefeuilles, leurs soldes, les virements, les avances et le plan de trésorerie.",
  },
  {
    cle: "tresorerie.compte.gerer",
    moduleKey: "tresorerie",
    libelle: "Gérer les comptes de trésorerie",
    description: "Ouvrir une caisse, une banque, un portefeuille mobile money ; fixer son seuil et son responsable.",
  },
  {
    cle: "tresorerie.compte.supprimer",
    moduleKey: "tresorerie",
    libelle: "Supprimer un compte de trésorerie",
    description: SUPPRESSION,
  },
  {
    cle: "tresorerie.virement.saisir",
    moduleKey: "tresorerie",
    libelle: "Virements internes",
    description: "Alimenter une caisse, verser en banque, transférer d'un compte à l'autre, constater l'arrivée.",
  },
  {
    cle: "tresorerie.bon.demander",
    moduleKey: "tresorerie",
    libelle: "Demander un bon de caisse",
    description: "Demander une dépense payée par la petite caisse, et suivre sa propre demande.",
  },
  {
    cle: "tresorerie.bon.approuver",
    moduleKey: "tresorerie",
    libelle: "Approuver les bons de caisse",
    description:
      "Accepter ou refuser une demande de dépense de caisse. Jamais la sienne, sauf pour le " +
      "propriétaire : celui qui demande n'est pas celui qui autorise.",
  },
  {
    cle: "tresorerie.bon.administrer",
    moduleKey: "tresorerie",
    libelle: "Administrer les bons de caisse",
    description:
      "Voir tous les bons de caisse, les modifier, les annuler ou les supprimer, quel que soit leur demandeur, " +
      "même décaissés : l'écriture est alors contrepassée, datée du jour. N'approuve pas : un bon approuvé qu'il " +
      "modifie repasse à l'approbation.",
  },
  {
    cle: "tresorerie.commande.administrer",
    moduleKey: "tresorerie",
    libelle: "Administrer les bons de commande internes",
    description:
      "Voir tous les bons de commande internes, les modifier, les annuler ou les supprimer, quel que soit leur " +
      "demandeur. N'approuve pas : un bon approuvé qu'il modifie repasse à l'approbation.",
  },
  {
    cle: "tresorerie.avance.administrer",
    moduleKey: "tresorerie",
    libelle: "Administrer les avances au personnel",
    description:
      "Voir les avances au personnel, les modifier (caisse, montant, motif, échéance), les annuler ou les supprimer. " +
      "Un montant ou une caisse changés, une annulation ou une suppression contrepassent les écritures, datées du jour ; " +
      "le numéro n'est jamais réattribué.",
  },
  {
    cle: "tresorerie.caisse.tenir",
    moduleKey: "tresorerie",
    libelle: "Tenir la caisse de dépenses",
    description: "Décaisser les bons approuvés, remettre et régulariser les avances, arrêter une caisse. Passe les écritures.",
  },
  {
    cle: "tresorerie.rapprocher",
    moduleKey: "tresorerie",
    libelle: "Rapprochement bancaire",
    description: "Importer un relevé, pointer ses lignes face aux écritures, comptabiliser frais et intérêts bancaires.",
  },
  {
    cle: "tresorerie.mouvement.saisir",
    moduleKey: "tresorerie",
    libelle: "Saisir les mouvements de trésorerie",
    description:
      "Enregistrer une entrée ou une sortie sur une caisse, une banque ou un portefeuille : versement " +
      "d'un client, paiement d'un fournisseur ou d'un prestataire, apport, prêt, frais. Passe l'écriture " +
      "et imprime l'ordre de virement. Annuler un mouvement le contre-passe.",
  },
  {
    cle: "tresorerie.charges.gerer",
    moduleKey: "tresorerie",
    libelle: "Gérer les charges récurrentes et les budgets",
    description:
      "Déclarer loyer, électricité, abonnements ; préparer la dépense de chaque échéance ; fixer " +
      "l'enveloppe mensuelle de chaque famille de charges. La dépense préparée attend toujours " +
      "l'approbation d'un autre membre.",
  },

  // --------------------------------------------------------- organisation
  {
    cle: "organisation.membre.gerer",
    moduleKey: TRANSVERSE,
    libelle: "Gérer les membres",
    description: "Inviter quelqu'un, changer son rôle, révoquer son accès.",
  },
  {
    cle: "rapports.consulter",
    moduleKey: TRANSVERSE,
    libelle: "Ouvrir les rapports",
    description:
      "Accéder à l'espace des rapports et les exporter vers Excel. Chaque rapport exige en plus le droit " +
      "de consulter son module : un caissier qui l'aurait ne verrait pas la paie.",
  },
  {
    cle: "organisation.journal.consulter",
    moduleKey: TRANSVERSE,
    libelle: "Consulter le journal d'activité",
    description:
      "Voir qui s'est connecté, déconnecté, et qui a créé, modifié, attribué ou " +
      "supprimé quoi, quand et depuis quel appareil. Exporter le journal.",
  },
  {
    cle: "organisation.journal.equipe",
    moduleKey: TRANSVERSE,
    libelle: "Consulter le journal de son équipe",
    description:
      "Voir les connexions et les gestes de ceux qui dépendent de soi dans " +
      "l'organigramme, sans le détail de ce qui a été modifié.",
  },
  {
    cle: "organisation.parametres.gerer",
    moduleKey: TRANSVERSE,
    libelle: "Gérer l'entreprise",
    description:
      "Identité de l'entreprise, modules souscrits, abonnement. " +
      "Ce qui engage financièrement reste au propriétaire.",
  },
  {
    cle: "organisation.reprise.importer",
    moduleKey: TRANSVERSE,
    libelle: "Reprendre l'existant",
    description:
      "Importer articles, clients, fournisseurs et stock initial, et reprendre les dettes, " +
      "créances et soldes de trésorerie antérieurs. Passe des écritures d'ouverture.",
  },
] as const satisfies readonly DefinitionDroit[];

export type Droit = (typeof DROITS)[number]["cle"];

export const TOUS_LES_DROITS: readonly Droit[] = DROITS.map((d) => d.cle);

const CLES = new Set<string>(TOUS_LES_DROITS);

/**
 * Droits de tout compte rattaché, quel que soit son rôle — préréglé ou
 * composé par l'entreprise. Lire le règlement intérieur ne se retire à
 * personne : il s'impose à chacun, et chacun doit pouvoir le relire. Le
 * guide d'utilisation non plus : il n'explique que ce qu'on peut ouvrir.
 * Recevoir le courrier qu'on vous impute non plus : la direction impute à
 * qui elle veut. Écrire un courrier non plus. Sa boîte mail et la demande de bon de caisse non plus, à la
 * demande du propriétaire : tout compte consulte ses e-mails et demande une
 * dépense de caisse ; l'approbation et le décaissement restent à qui les tient.
 *
 * Ajoutés par la garde des droits (`droitsActifs`) avant les restrictions :
 * un module coupé pour l'entreprise les retire comme les autres. Ils ne se
 * proposent pas à la composition d'un rôle, où une case sans effet tromperait.
 */
export const DROITS_DE_TOUS: readonly Droit[] = [
  "reglement.consulter",
  "guide.consulter",
  "courrier.recevoir",
  "courrier.rediger",
  "transmissions.recevoir",
  "besoins.exprimer",
  "support.utiliser",
  // Sans affectation ni chantier conduit, l'écran est vide.
  "magasin.utiliser",
  "projet.terrain.collecter",
  "pv.consulter",
  "pv.rediger",
  "boite_mail.utiliser",
  "tresorerie.bon.demander",
  // Être désigné signataire suffit : on ne signe que ce qu'on vous a adressé.
  "documents.signature.signer",
  "budgets.consulter",
  "budgets.preparer",
  // Chacun lit les ordres qui l'envoient en mission ; émettre dépend du département.
  "missions.ordre.emettre",
  // Le planning commun se lit par tous les comptes (demande du 29 décembre 2026).
  "planning.utiliser",
  "planning.equipe.consulter",
];

/** Les droits d'un rôle, augmentés de ceux de tout compte. */
export function avecDroitsDeTous(droits: ReadonlySet<Droit>): Set<Droit> {
  return new Set([...droits, ...DROITS_DE_TOUS]);
}

export function droitConnu(cle: string): cle is Droit {
  return CLES.has(cle);
}

export function definitionDroit(cle: Droit): DefinitionDroit {
  // Le catalogue est figé à la compilation : une clé typée y est toujours.
  return DROITS.find((d) => d.cle === cle) as DefinitionDroit;
}

/**
 * Une entrée du catalogue, sa clé resserrée sur les droits qui existent.
 *
 * `DefinitionDroit` sert à déclarer le catalogue et accepte n'importe quelle
 * chaîne ; ce type-ci sert à le lire, et ne laisse passer qu'un droit connu.
 */
export interface EntreeCatalogue extends Omit<DefinitionDroit, "cle"> {
  cle: Droit;
}

export interface GroupeCatalogue {
  moduleKey: string;
  droits: EntreeCatalogue[];
}

/**
 * Le catalogue groupé par module, dans l'ordre de déclaration.
 *
 * Sert à composer un rôle : une liste plate de vingt-trois cases à cocher ne
 * se lit pas, alors que « Stock : consulter, gérer les articles, gérer les
 * dépôts, saisir un mouvement » se décide d'un coup d'œil. Le libellé du
 * module est résolu par l'appelant, dans le registre — ce fichier ne dépend
 * de rien.
 */
export function droitsParModule(): GroupeCatalogue[] {
  const groupes: GroupeCatalogue[] = [];

  for (const droit of DROITS) {
    const groupe = groupes.find((g) => g.moduleKey === droit.moduleKey);
    if (groupe) groupe.droits.push(droit);
    else groupes.push({ moduleKey: droit.moduleKey, droits: [droit] });
  }

  return groupes;
}

/**
 * Ce qu'un rôle peut recevoir, compte tenu de qui le compose.
 *
 * On n'accorde que ce que l'on détient soi-même. Sans cette règle, un gérant
 * composerait un rôle portant des droits qu'il n'a pas — l'abonnement, par
 * exemple — et le confierait à quelqu'un d'autre : le plafond de ses propres
 * droits deviendrait contournable en deux gestes.
 *
 * Les clés inconnues tombent au passage : le catalogue est la seule autorité
 * sur ce qui existe.
 */
export function droitsAccordables(
  detenus: ReadonlySet<Droit>,
  demandes: readonly string[],
): Droit[] {
  const retenus: Droit[] = [];

  for (const demande of demandes) {
    if (droitConnu(demande) && detenus.has(demande) && !retenus.includes(demande)) {
      retenus.push(demande);
    }
  }

  return retenus;
}

/**
 * Droits d'un rôle que l'on ne détient pas soi-même. Attribuer un rôle,
 * c'est accorder ses droits : on n'accorde que ce que l'on détient
 * (`droitsAccordables`). Sans cette règle, un gérant ouvrirait à un tiers
 * les paramètres de l'entreprise en lui donnant un rôle plus large que le
 * sien. Le propriétaire détient tout ; les droits de tous ne comptent pas.
 */
export function droitsHorsPortee(detenus: ReadonlySet<Droit>, droitsDuRole: readonly Droit[]): Droit[] {
  return droitsDuRole.filter((d) => !detenus.has(d) && !DROITS_DE_TOUS.includes(d));
}

// --------------------------------------------------------------------- rôles

/**
 * Rôles préréglés, fournis par Maria Suite.
 *
 * Ils correspondent aux fonctions qu'on rencontre réellement dans une boutique
 * ou un maquis d'Abidjan, pas à une hiérarchie théorique. Une entreprise qui
 * n'y trouve pas son compte crée son propre rôle : celui-là tire ses droits de
 * la base.
 */
export interface PresetRole {
  cle: string;
  nom: string;
  description: string;
  droits: readonly Droit[];
  /**
   * Modules sans lesquels le rôle n'a pas d'objet : un serveur sans
   * restaurant ni maquis, un caissier sans caisse. Quand ils sont tous coupés
   * pour l'entreprise, le rôle n'est ni créé à l'installation ni proposé.
   * Absent pour un rôle transverse.
   */
  modules?: readonly string[];
}

/**
 * Les caméras : demande du propriétaire, 17 décembre 2026. Elles ne
 * s'ouvrent qu'au propriétaire, à la PDG et au responsable informatique et
 * communication ; elles disparaissent de toutes les autres interfaces, quel
 * que soit le rôle, fourni ou composé.
 */
export const DROITS_CAMERAS = [
  "securite.consulter",
  "securite.visionner",
  "securite.gerer",
  "securite.fiche.supprimer",
] as const satisfies readonly Droit[];

const CAMERAS = new Set<string>(DROITS_CAMERAS);

/**
 * Vrai si le rôle de cette clé peut tenir les caméras. La clé d'un rôle de
 * poste est tirée de son libellé (« pdg », « responsable-informatique-et-
 * communication ») ; une copie modifiée d'un rôle fourni porte « -modifie ».
 */
export function rolePeutVoirCameras(cleRole: string | null | undefined): boolean {
  return cleRole ? /^(poste )?(proprietaire|pdg|responsable informatique( et communication)?)( modifie( \d+)?)?$/.test(motsDeCle(cleRole)) : false;
}

const motsDeCle = (cleRole: string) =>
  cleRole
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const PDG = "pdg|president directeur general|presidente directrice generale";

/** Le rôle de la PDG, et lui seul : pas celui de son assistante. */
export const estRolePdg = (cleRole: string | null | undefined): boolean => (cleRole ? new RegExp(`^(poste )?(${PDG})( modifie( \\d+)?)?$`).test(motsDeCle(cleRole)) : false);

/**
 * Qui voit le bilan général sans rien demander : l'administrateur, la PDG et
 * ses associés (décision du propriétaire, 29 décembre 2026). Cocher le droit
 * sur un autre rôle ne l'ouvre pas : la PDG l'ouvre compte par compte
 * (`acces_bilan`), et peut le fermer à chacun, administrateur compris.
 */
export const roleVoitBilan = (cleRole: string | null | undefined): boolean =>
  cleRole ? new RegExp(`^(poste )?(proprietaire|associe|responsable informatique|${PDG})( modifie( \\d+)?)?$`).test(motsDeCle(cleRole)) : false;

/** La décision de la PDG pour un compte passe avant son rôle ; sans décision, le rôle décide. */
export const appliquerDecisionBilan = (droits: ReadonlySet<Droit>, ouvert: boolean | undefined, moduleCoupe: boolean): Set<Droit> =>
  appliquerDecisions(droits, { bilan: ouvert }, new Set(moduleCoupe ? ["bilan"] : []));

/**
 * Qui tient l'audit interne sans rien demander : l'administrateur et la PDG.
 * Il montre des salaires et des noms : un associé, qui lit le bilan, n'y entre
 * pas. Même règle pour le reste : la PDG décide compte par compte (`acces_audit`).
 */
export const roleVoitAudit = (cleRole: string | null | undefined): boolean =>
  cleRole ? new RegExp(`^(poste )?(proprietaire|responsable informatique|${PDG})( modifie( \\d+)?)?$`).test(motsDeCle(cleRole)) : false;

/** Les modules dont la PDG règle l'accès compte par compte, et le droit que sa décision touche. */
export const ACCES_DECIDES = { bilan: "bilan.consulter", audit: "audit.consulter" } as const satisfies Record<string, Droit>;
export type ModuleDecide = keyof typeof ACCES_DECIDES;
export type DecisionsPdg = Partial<Record<ModuleDecide, boolean>>;

/** Applique toutes les décisions de la PDG pour un compte. */
export function appliquerDecisions(droits: ReadonlySet<Droit>, decisions: DecisionsPdg, modulesCoupes: ReadonlySet<string>): Set<Droit> {
  const effectifs = new Set(droits);
  for (const cle of Object.keys(ACCES_DECIDES) as ModuleDecide[]) {
    if (decisions[cle] === false) effectifs.delete(ACCES_DECIDES[cle]);
    if (decisions[cle] === true && !modulesCoupes.has(cle)) effectifs.add(ACCES_DECIDES[cle]);
  }
  return effectifs;
}

/** Les droits sans les caméras, le bilan général ni l'audit interne, sauf pour les rôles qui les tiennent. */
function sansDroitsReserves(cleRole: string | null | undefined, droits: readonly Droit[]): Droit[] {
  const [cameras, bilan, audit] = [rolePeutVoirCameras(cleRole), roleVoitBilan(cleRole), roleVoitAudit(cleRole)];
  return droits.filter((d) => (cameras || !CAMERAS.has(d)) && (bilan || d !== "bilan.consulter") && (audit || d !== "audit.consulter"));
}

/** Chacun archive ce qui le concerne ; l'administration — propriétaire et gérant — voit tout. */
const ARCHIVAGE_PERSONNEL = ["archives.consulter", "archives.deposer"] as const satisfies readonly Droit[];

/**
 * La comptable a la main sur toute la rubrique Finance — comptabilité,
 * trésorerie, paie, perdiem, bons de caisse — comme le propriétaire :
 * saisir, modifier, approuver, administrer. Demande du propriétaire,
 * 17 décembre 2026 (avant : elle tenait la trésorerie sans en approuver
 * les dépenses).
 */
const FINANCE_COMPTABLE = [
  "documents.signature.registre",
  "comptabilite.ecriture.consulter",
  "comptabilite.ecriture.enregistrer",
  "comptabilite.fiscalite.declarer",
  "comptabilite.exercice.cloturer",
  "rapports.consulter",
  "tresorerie.consulter",
  "tresorerie.compte.gerer",
  "tresorerie.compte.supprimer",
  "tresorerie.virement.saisir",
  "tresorerie.bon.demander",
  "tresorerie.bon.approuver",
  "tresorerie.bon.administrer",
  "tresorerie.commande.administrer",
  "tresorerie.avance.administrer",
  "tresorerie.caisse.tenir",
  "tresorerie.rapprocher",
  "tresorerie.mouvement.saisir",
  "tresorerie.charges.gerer",
  "personnes.consulter",
  "personnes.paie.preparer",
  "personnes.paie.valider",
  "personnes.paie.administrer",
  "personnes.paie.payer",
  "perdiem.consulter",
  "perdiem.gerer",
  "budgets.comptabilite.valider",
  "missions.ordre.regler",
  // Le cabinet comptable est son interlocuteur.
  "consultants.consulter",
  "consultants.gerer",
] as const satisfies readonly Droit[];

/** Chacun tient sa liste de tâches ; attribuer aux autres reste à l'encadrement. */
const TACHES_PERSONNELLES = ["taches.consulter", "taches.executer", "conges.demander"] as const satisfies readonly Droit[];

/** Chacun dit où il est ; voir et modifier le planning des autres reste à l'encadrement. */
const PLANNING_PERSONNEL = ["planning.utiliser"] as const satisfies readonly Droit[];
/** Lire l'annuaire : chaque collaborateur y cherche un collègue. Les numéros personnels n'y figurent pas. */
const ANNUAIRE_PERSONNEL = ["contacts.consulter"] as const satisfies readonly Droit[];

/**
 * Ce que tout rôle préréglé de collaborateur reçoit : écrire, se réunir,
 * trouver un collègue, suivre ses tâches et son planning, demander un congé,
 * archiver ses pièces. S'y ajoute `DROITS_DE_TOUS` (règlement, guide, PV,
 * courrier et transmissions reçus, terrain, boîte mail, bon de caisse).
 */
const SOCLE_COLLABORATEUR = [
  ...ARCHIVAGE_PERSONNEL,
  ...TACHES_PERSONNELLES,
  ...PLANNING_PERSONNEL,
  ...ANNUAIRE_PERSONNEL,
  "messagerie.utiliser",
  "meeting.participer",
] as const satisfies readonly Droit[];

const CONSULTATION_COMMERCE = [
  "tiers.fiche.consulter",
  "stock.article.consulter",
  "commercial.piece.consulter",
] as const satisfies readonly Droit[];

export const PRESETS_ROLES = [
  {
    cle: "proprietaire",
    nom: "Propriétaire",
    description: "Tous les droits, y compris l'abonnement.",
    droits: TOUS_LES_DROITS,
  },
  {
    cle: "gerant",
    nom: "Gérant",
    description:
      "Tient l'exploitation au quotidien. Tout sauf ce qui engage " +
      "financièrement l'entreprise.",
    // Sans les caméras : elles restent au propriétaire, à la PDG et au
    // responsable informatique et communication (`DROITS_CAMERAS`).
    // Ni la validation des budgets pour la direction : c'est le geste de la PDG.
    // Ni le bilan général : la PDG et ses associés (29 décembre 2026).
    // Ni l'audit interne, qui relève aussi ce que la gérance a approuvé.
    // Ni l'agenda de la Présidente, dont certains rendez-vous sont confidentiels.
    // Ni les retours des entreprises clientes : le propriétaire et l'administrateur.
    // Ni le circuit des ordres de mission : l'assistant(e), la PDG, la comptable.
    droits: TOUS_LES_DROITS.filter(
      (cle) => cle !== "support.clients" && cle !== "missions.ordre.reviser" && cle !== "missions.ordre.valider" && cle !== "missions.ordre.regler" && cle !== "organisation.parametres.gerer" && cle !== "budgets.direction.valider" && cle !== "planning.direction.gerer" && cle !== "bilan.consulter" && cle !== "audit.consulter" && !CAMERAS.has(cle),
    ),
  },
  {
    cle: "responsable_informatique",
    nom: "Responsable informatique",
    description:
      "Support et dépannage des collaborateurs : tous les droits, comme le propriétaire, pour " +
      "voir et reprendre ce que chacun voit. Seul qui détient tous ces droits peut l'attribuer.",
    droits: TOUS_LES_DROITS,
  },
  {
    // Un associé regarde, il ne travaille pas dans l'application : ni tâches,
    // ni congés, ni planning.
    cle: "associe",
    modules: ["bilan"],
    nom: "Associé(e)",
    description: "Associé de l'entreprise : le bilan général, en lecture. Aucun module de gestion, aucune fiche nominative.",
    droits: ["bilan.consulter", "messagerie.utiliser", "meeting.participer", "contacts.consulter"],
  },
  {
    cle: "gerant_adjoint",
    nom: "Gérant adjoint",
    description:
      "Seconde la gérance et la remplace en son absence pour l'organisation : équipe, planning, " +
      "projets, courrier, documents, accueil, moyens généraux. Rien de ce qui touche à l'argent " +
      "(trésorerie, caisse, paie, comptabilité, achats, facturation) ; congés, permissions et " +
      "procès-verbaux attendent la décision de la gérance.",
    droits: [
      "tiers.fiche.consulter",
      "tiers.fiche.gerer",
      "stock.article.consulter",
      "stock.depot.gerer",
      "stock.mouvement.saisir",
      "magasin.superviser",
      "presences.consulter",
      "presences.gerer",
      "planning.equipe.consulter",
      "planning.gerer",
      "planning.departement.valider",
      "messagerie.groupe.gerer",
      "prestataires.consulter",
      "prestataires.gerer",
      "marches.consulter",
      "boite_mail.utiliser",
      "parc_auto.consulter",
      "parc_auto.vehicule.gerer",
      "parc_informatique.consulter",
      "parc_informatique.equipement.gerer",
      "parc_informatique.licence.gerer",
      "moyens_generaux.consulter",
      "moyens_generaux.gerer",
      "commercial.prospection.planifier",
      "commercial.prospection.superviser",
      "missions.consulter",
      "missions.mission.gerer",
      "missions.terrain.saisir",
      "missions.formulaire.gerer",
      "documents.consulter",
      "documents.gerer",
      "documents.signature.demander",
      "documents.courrier.rediger",
      "archives.dossier.gerer",
      "taches.attribuer",
      "taches.rapport.suivre",
      "meeting.organiser",
      "guide.suivre",
      "visiteurs.accueillir",
      "visiteurs.annoncer",
      "visiteurs.superviser",
      "courrier.consulter",
      "courrier.enregistrer",
      "courrier.imputer",
      "transmissions.emettre",
      "transmissions.superviser",
      "pv.consulter",
      "projet.consulter",
      "projet.gerer",
      "projet.dqe.gerer",
      "projet.ouvrages.gerer",
      "projet.terrain.collecter",
      "calculs.utiliser",
      "enquetes.consulter",
      "enquetes.gerer",
      "enquetes.saisir",
      ...SOCLE_COLLABORATEUR,
    ],
  },
  {
    cle: "magasinier",
    modules: ["magasin"],
    nom: "Magasinier",
    description:
      "Tient le magasin des sites qu'on lui confie : bons d'entrée et de sortie du matériel et des matériaux, " +
      "prêts et retours. Ses bons sont acceptés par le chef de projet ou le conducteur de travaux. Ne voit aucun prix.",
    // Ni les mouvements de stock ni les réceptions d'achat : ils feraient
    // entrer ou sortir de la marchandise sans bon accepté.
    droits: [
      "magasin.tenir",
      "tresorerie.bon.demander",
      "visiteurs.annoncer",
      "transmissions.emettre",
      ...ARCHIVAGE_PERSONNEL,
      ...TACHES_PERSONNELLES,
      ...PLANNING_PERSONNEL,
      ...ANNUAIRE_PERSONNEL,
      "messagerie.utiliser",
      "meeting.participer",
    ],
  },
  {
    cle: "secretaire",
    nom: "Secrétaire",
    description:
      "Accueille, oriente et répond au téléphone : voit à tout moment qui est disponible, " +
      "en mission, en courses ou sur le terrain. Consulte le planning de l'équipe sans le modifier. " +
      "Rédige les courriers officiels.",
    droits: [
      "planning.equipe.consulter",
      "tiers.fiche.consulter",
      "documents.consulter",
      "documents.courrier.rediger",
      "boite_mail.utiliser",
      "visiteurs.accueillir",
      "visiteurs.annoncer",
      "courrier.consulter",
      "courrier.enregistrer",
      "transmissions.emettre",
      ...ARCHIVAGE_PERSONNEL,
      ...TACHES_PERSONNELLES,
      ...PLANNING_PERSONNEL,
      ...ANNUAIRE_PERSONNEL,
      "messagerie.utiliser",
      "meeting.participer",
      "meeting.organiser",
    ],
  },
  {
    cle: "commercial",
    nom: "Commercial",
    description:
      "Prospecte et suit ses clients : élabore son plan de prospection, enregistre les clients " +
      "et leur type, prépare devis et factures. N'encaisse pas.",
    droits: [
      "tiers.fiche.consulter",
      "tiers.fiche.gerer",
      "commercial.piece.consulter",
      "commercial.piece.gerer",
      "commercial.prospection.planifier",
      "stock.article.consulter",
      "communication.consulter",
      "boite_mail.utiliser",
      "visiteurs.annoncer",
      "transmissions.emettre",
      ...ARCHIVAGE_PERSONNEL,
      ...TACHES_PERSONNELLES,
      ...PLANNING_PERSONNEL,
      ...ANNUAIRE_PERSONNEL,
      "messagerie.utiliser",
      "meeting.participer",
    ],
  },
  {
    cle: "comptable",
    nom: "Comptable",
    description:
      "A la main sur toute la rubrique Finance, comme le propriétaire : comptabilité, trésorerie " +
      "(comptes, mouvements, caisse, approbation des bons), paie (préparer, valider, payer, barème), " +
      "perdiem. Voit tout ce qui produit une écriture ; ne touche pas au stock.",
    droits: [
      ...CONSULTATION_COMMERCE,
      ...FINANCE_COMPTABLE,
      "tiers.fiche.gerer",
      "achats.consulter",
      "achats.facture.saisir",
      "achats.reglement.payer",
      "communication.consulter",
      "communication.client.notifier",
      "boite_mail.utiliser",
      "visiteurs.annoncer",
      "transmissions.emettre",
      ...ARCHIVAGE_PERSONNEL,
      ...TACHES_PERSONNELLES,
      ...PLANNING_PERSONNEL,
      ...ANNUAIRE_PERSONNEL,
      "messagerie.utiliser",
      "meeting.participer",
    ],
  },
  {
    cle: "responsable_rh",
    modules: ["personnes", "presences"],
    nom: "Responsable RH",
    description:
      "Tient le personnel : dossiers, contrats, congés et permissions à décider, " +
      "planning de l'équipe, intervenants et préparation de la paie. Ne la valide pas.",
    droits: [
      "personnes.consulter",
      "personnes.salarie.gerer",
      "personnes.dossier.consulter",
      "personnes.dossier.gerer",
      "personnes.intervenant.gerer",
      "personnes.pointage.saisir",
      "personnes.paie.preparer",
      "conges.valider",
      "presences.consulter",
      "planning.equipe.consulter",
      "taches.rapport.suivre",
      "perdiem.consulter",
      "boite_mail.utiliser",
      "visiteurs.annoncer",
      "transmissions.emettre",
      ...SOCLE_COLLABORATEUR,
    ],
  },
  {
    cle: "chef_projet",
    modules: ["projet"],
    nom: "Chef de projet",
    description:
      "Conduit les projets et les chantiers : missions, calculs, intervenants, prestataires " +
      "et matériels. Demande les dépenses et les bons de caisse, attribue les tâches de son équipe.",
    droits: [
      "projet.consulter",
      "projet.gerer",
      "projet.dqe.gerer",
      "projet.ouvrages.gerer",
      "calculs.utiliser",
      "missions.consulter",
      "missions.mission.gerer",
      "missions.terrain.saisir",
      "personnes.consulter",
      "personnes.pointage.saisir",
      "prestataires.consulter",
      "actifs.consulter",
      "actifs.intervention.saisir",
      "depense.demander",
      "tresorerie.bon.demander",
      "taches.attribuer",
      "planning.equipe.consulter",
      "visiteurs.annoncer",
      "transmissions.emettre",
      ...SOCLE_COLLABORATEUR,
    ],
  },
  {
    cle: "logistique",
    modules: ["parc_auto", "parc_informatique", "actifs", "moyens_generaux"],
    nom: "Logistique / moyens généraux",
    description:
      "Tient les véhicules, le parc informatique, le matériel et les fournitures. " +
      "Demande les bons de caisse de son service.",
    droits: [
      "parc_auto.consulter",
      "parc_auto.vehicule.gerer",
      "parc_auto.carburant.saisir",
      "parc_informatique.consulter",
      "parc_informatique.equipement.gerer",
      "actifs.consulter",
      "actifs.fiche.gerer",
      "actifs.intervention.saisir",
      "actifs.echeance.gerer",
      "moyens_generaux.consulter",
      "moyens_generaux.gerer",
      "magasin.superviser",
      "tresorerie.bon.demander",
      "visiteurs.annoncer",
      "transmissions.emettre",
      ...SOCLE_COLLABORATEUR,
    ],
  },
  {
    cle: "accueil_securite",
    modules: ["visiteurs", "courrier"],
    nom: "Accueil / sécurité",
    description: "Reçoit les visiteurs, enregistre le courrier et les colis.",
    droits: [
      "visiteurs.accueillir",
      "visiteurs.annoncer",
      "courrier.consulter",
      "courrier.enregistrer",
      ...SOCLE_COLLABORATEUR,
    ],
  },
  {
    cle: "collaborateur",
    nom: "Collaborateur",
    description:
      "Le compte de base : messagerie, réunions, annuaire, tâches, planning, congés, archives " +
      "personnelles, ses missions et ses demandes de bon de caisse.",
    droits: [
      "missions.consulter",
      "missions.terrain.saisir",
      "tresorerie.bon.demander",
      "visiteurs.annoncer",
      ...SOCLE_COLLABORATEUR,
    ],
  },
] as const satisfies readonly PresetRole[];

const PRESET_PAR_CLE = new Map<string, PresetRole>(
  PRESETS_ROLES.map((preset) => [preset.cle, preset]),
);

/**
 * Vrai si le rôle préréglé a un objet quand ces modules sont coupés : un
 * rôle transverse toujours, un rôle de métier tant qu'un de ses modules
 * reste ouvert.
 */
export function presetEnService(preset: PresetRole, coupes: ReadonlySet<string> | readonly string[]): boolean {
  const ensemble = coupes instanceof Set ? coupes : new Set(coupes as readonly string[]);
  return !preset.modules || preset.modules.some((m) => !ensemble.has(m));
}

export function presetRole(cle: string | null | undefined): PresetRole | undefined {
  return cle ? PRESET_PAR_CLE.get(cle) : undefined;
}

// ----------------------------------------------------------------- résolution

export interface ContexteDroits {
  /** Clé du rôle porté par le rattachement — `null` si le rôle a été supprimé. */
  cleRole: string | null;
  /** Créateur de l'entreprise. Ne peut jamais se retrouver enfermé dehors. */
  estProprietaire: boolean;
  /**
   * Accords lus dans `role_permissions`. Ne servent qu'aux rôles créés par
   * l'entreprise : un rôle préréglé tire les siens du code.
   */
  accords?: readonly string[];
}

/**
 * Droits effectifs d'un rattachement.
 *
 * Le propriétaire a tout, sans condition : l'entreprise lui appartient, et une
 * configuration malheureuse ne doit pas pouvoir lui fermer sa propre porte.
 *
 * Tout le reste échoue fermé — rôle inconnu, rôle sans accord, clé inventée :
 * l'ensemble est vide, et chaque vérification refuse.
 */
export function resoudreDroits(contexte: ContexteDroits): Set<Droit> {
  if (contexte.estProprietaire) return new Set(TOUS_LES_DROITS);

  const preset = presetRole(contexte.cleRole);
  if (preset) return new Set(sansDroitsReserves(contexte.cleRole, preset.droits));

  const effectifs = new Set<Droit>();
  for (const accord of contexte.accords ?? []) {
    // Une clé disparue du catalogue — droit renommé, module retiré — ne donne
    // plus rien. La ligne reste en base, elle ne décide plus.
    if (droitConnu(accord)) effectifs.add(accord);
  }
  // Une case « caméras » cochée sur un rôle composé ne les ouvre pas : elles
  // restent au propriétaire, à la PDG et au responsable informatique.
  return new Set(sansDroitsReserves(contexte.cleRole, [...effectifs]));
}

/**
 * Les rôles FOURNIS se modifient et se suppriment seulement par qui détient
 * TOUS les droits : le propriétaire, le responsable informatique. Un rôle
 * fourni peut ouvrir n'importe quel droit, et l'on ne dispose que de ce que
 * l'on détient. Le rôle de propriétaire, lui, ne se touche jamais.
 */
export function administreRolesFournis(detenus: ReadonlySet<Droit>): boolean {
  return TOUS_LES_DROITS.every((droit) => detenus.has(droit));
}

/**
 * Clé d'un rôle fourni que l'entreprise a modifié : il devient un rôle
 * composé, détaché du code, sous une clé qui n'est celle d'aucun préréglage
 * ni d'aucun rôle existant.
 */
export function cleDuRoleDetache(cle: string, prises: ReadonlySet<string>): string {
  const base = `${cle}-modifie`.slice(0, 60);
  let candidate = base;
  for (let n = 2; prises.has(candidate) || presetRole(candidate); n += 1) candidate = `${base}-${n}`;
  return candidate;
}
