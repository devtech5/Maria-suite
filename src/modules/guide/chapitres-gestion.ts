import type { Chapitre } from "./regles";

/** Commerce, finance, terrain, biens, documents, sécurité, pilotage et administration. */
export const CHAPITRES_GESTION: Chapitre[] = [
  // ------------------------------------------------------------- commerce
  {
    cle: "clients",
    titre: "Clients",
    entree: "/commercial",
    resume: "Le fichier des clients, leurs contacts, leur encours et ce qu'ils doivent.",
    sections: [
      {
        ancre: "fiche",
        titre: "La fiche client",
        texte: [
          "Chaque client a sa fiche et son type : particulier, entreprise, ONG, mutuelle, association ou coopérative. Les puces au-dessus de la liste filtrent par type ; le type se corrige sur la fiche. Coordonnées, N° de compte contribuable (NCC), contacts, délai de règlement et encours autorisé. Son compte auxiliaire est créé d'office en comptabilité ; le solde dû se lit dans les écritures, jamais saisi à la main.",
          "Une fiche saisie par erreur et jamais utilisée peut se supprimer ; une fiche qui a servi se met en off et garde son historique.",
        ],
      },
      {
        ancre: "relation",
        titre: "La relation client",
        texte: [
          "Sous le nom du client, ses étiquettes (« VIP », « Mutuelle santé », « Plateau »…) : « Ajouter des étiquettes » les pose, séparées par des virgules. Les puces « # » au-dessus de la liste filtrent par étiquette.",
          "« Relation client » sur la fiche : le dernier contact (échange noté, devis ou facture envoyés, relance, action de prospection) et le prochain suivi. « Noter un échange » garde la trace d'une visite ou d'un appel avec son compte rendu ; « Planifier un suivi » fixe un rappel à une date, pour vous ou un collègue : le jour venu, il arrive dans la cloche. Un suivi fait se marque « Fait » avec son compte rendu.",
          "La puce « Sans contact depuis 60 j » liste les clients à reprendre. Les affaires en cours du client et les derniers messages envoyés s'affichent aussi sur sa fiche.",
        ],
        etapes: ["Ouvrir la fiche du client.", "Noter l'échange ou planifier le suivi.", "Le jour venu : rappel dans la cloche, puis « Fait » avec le compte rendu."],
      },
    ],
    quiz: [
      {
        cle: "clients-solde",
        question: "D'où vient le solde dû d'un client ?",
        choix: ["Il se saisit sur la fiche", "Il se lit dans les écritures comptables : factures et règlements", "Du tableur du commercial"],
        bonne: 1,
        explication: "Le solde se déduit des écritures : il ne peut pas diverger de la comptabilité.",
      },
    ],
  },
  {
    cle: "fournisseurs",
    titre: "Fournisseurs",
    entree: "/commercial/fournisseurs",
    resume: "Le fichier des fournisseurs et ce qu'on leur doit.",
    sections: [
      {
        ancre: "fiche",
        titre: "La fiche fournisseur",
        texte: [
          "Comme un client, un fournisseur a sa fiche, ses contacts et son compte auxiliaire (401). Un clic sur sa ligne ouvre la fiche : identité, achats, solde dû, contacts, derniers mouvements. Ses commandes, factures et règlements passent par le module Achats.",
          "Un fournisseur est local (du pays de l'entreprise) ou international, avec son pays : on le précise à la création, et on peut le corriger sur la fiche. Les puces au-dessus du tableau filtrent les locaux et les internationaux ; l'identifiant fiscal affiché suit son pays.",
        ],
      },
    ],
    quiz: [],
  },
  {
    cle: "prospection",
    titre: "Prospection",
    entree: "/commercial/prospection",
    resume: "Élaborer son plan de prospection, approcher chaque prospect selon son type, et le suivre jusqu'à ce qu'il devienne client.",
    sections: [
      {
        ancre: "plan",
        titre: "Élaborer un plan",
        chemin: "/commercial/prospection",
        texte: [
          "« Nouveau plan » : un titre, la période (un an au plus), la zone couverte, les cibles, et les objectifs — contacts à réaliser, nouveaux clients, chiffre d'affaires visé. Le plan reçoit son numéro PP-AAAA-NNNNN.",
          "Un commercial ne voit que ses plans ; la direction voit ceux de tous et peut en établir pour eux. En tête de l'écran : les actions du jour et celles en retard, tous plans confondus.",
        ],
        etapes: ["Nouveau plan : période, zone, objectifs.", "Ajouter les prospects avec leur type.", "Planifier visites et appels.", "Après chaque action : le compte rendu."],
      },
      {
        ancre: "prospects",
        titre: "Prospects et actions",
        texte: [
          "Chaque prospect a son type — particulier, entreprise, ONG, mutuelle, association, coopérative —, la personne à voir, le besoin repéré et le potentiel estimé. Ses actions (visite, appel, WhatsApp, e-mail, rendez-vous, démonstration) se planifient à une date.",
          "Le compte rendu d'une action dit où en est le prospect — en discussion, intéressé, ou perdu avec le motif — et peut planifier l'action suivante d'un geste.",
          "« Devenu client » crée sa fiche client avec son type, sa référence et son compte 411 ; la personne rencontrée devient son contact. S'il était déjà au fichier, on rattache sa fiche.",
        ],
      },
    ],
    quiz: [
      {
        cle: "prospection-perdu",
        question: "Une mutuelle refuse votre offre. Que faites-vous dans le plan ?",
        choix: ["Je supprime le prospect", "Je le passe « perdu » en notant le motif", "Je ne touche à rien"],
        bonne: 1,
        explication: "Le motif de perte sert au plan suivant ; une piste perdue peut d'ailleurs se rouvrir.",
      },
    ],
  },
  {
    cle: "affaires",
    titre: "Affaires",
    entree: "/commercial/affaires",
    resume: "Suivre chaque vente espérée de la découverte à la signature, prévoir les ventes et ne laisser aucun devis sans relance.",
    sections: [
      {
        ancre: "pipeline",
        titre: "Le pipeline",
        chemin: "/commercial/affaires",
        texte: [
          "« Nouvelle affaire » : un titre, le client — ou un prospect pas encore client —, le montant espéré, l'étape, la probabilité de signer et la date de signature prévue ; on peut y rattacher le devis remis. Elle reçoit son numéro AFF-AAAA-NNNNN.",
          "Le tableau a une colonne par étape : découverte, proposition, négociation, gagnée, perdue. On glisse une carte d'une colonne à l'autre (sur téléphone, la liste « Étape » de la carte). Une affaire perdue demande son motif ; une affaire gagnée est close, la suite se fait dans les factures. Un prospect devenu client emporte ses affaires sur sa fiche client.",
          "Un commercial voit ses affaires ; la direction voit celles de tous et peut filtrer par commercial.",
        ],
        etapes: ["Nouvelle affaire : client, montant, date prévue.", "La faire avancer de colonne en colonne.", "Gagnée : facturer ; perdue : noter le motif."],
      },
      {
        ancre: "previsions",
        titre: "Prévisions et conversion",
        texte: [
          "La prévision pondérée additionne, pour chaque affaire en cours, son montant multiplié par sa probabilité. « Prévisions et conversion » la range par mois de signature, montre l'entonnoir de la prospection (prospects, contactés, intéressés, devenus clients) et celui des affaires, avec le taux de passage d'une étape à l'autre, et un tableau par commercial.",
        ],
      },
      {
        ancre: "relances",
        titre: "À relancer",
        texte: [
          "Un devis envoyé, ni accepté ni refusé au bout de 5 jours ouvrés, passe « À relancer » : son auteur en reçoit le rappel dans la cloche, et « Relancer le client » (Devis et factures) envoie un message de relance par e-mail ou WhatsApp. L'onglet « À relancer » liste ces devis, les suivis clients du jour ou en retard, et les affaires dont la date de signature est passée.",
        ],
      },
    ],
    quiz: [
      {
        cle: "affaires-ponderee",
        question: "Une affaire de 2 000 000 F est en négociation à 75 %. Combien compte-t-elle dans la prévision pondérée ?",
        choix: ["2 000 000 F", "1 500 000 F", "Rien tant qu'elle n'est pas gagnée"],
        bonne: 1,
        explication: "La prévision pondérée retient le montant multiplié par la probabilité : 2 000 000 × 75 % = 1 500 000 F.",
      },
    ],
  },
  {
    cle: "activite-commerciale",
    titre: "Activité commerciale",
    entree: "/commercial/activite",
    resume: "Tenir la semaine d'un commercial : objectifs, visites de chantier, veille, rapport du vendredi, intégration et passation aux travaux.",
    sections: [
      {
        ancre: "semaine",
        titre: "La semaine et ses objectifs",
        chemin: "/commercial/activite",
        texte: [
          "Les objectifs de la semaine se lisent en tête : visites de chantier, rendez-vous, appels, rendez-vous avec des prescripteurs, opportunités et devis. La Gérance les fixe commercial par commercial avec « Fixer les objectifs » ; ils valent jusqu'à ce qu'elle les change.",
          "« Noter une activité » inscrit un appel, un rendez-vous, une visite de chantier ou un salon. Avec un compte rendu, l'activité est faite et compte dans les objectifs. À une date à venir, elle est prévue et se rappelle dans la cloche. Un architecte, un bureau d'études ou un économiste compte comme prescripteur.",
          "Les offres, les affaires gagnées, les ventes et les encaissements se calculent seuls d'après vos affaires, vos devis et vos factures.",
        ],
        etapes: ["Noter chaque visite, rendez-vous et appel.", "Suivre les jauges de la semaine.", "Changer de semaine pour comparer."],
      },
      {
        ancre: "veille",
        titre: "Veille chantiers",
        chemin: "/commercial/activite/veille",
        texte: [
          "« Repérer un chantier » garde ce qui se voit en tournée ou se lit dans les avis : permis de construire, appel d'offres, recommandation. On note le lieu, le stade, le maître d'ouvrage, l'architecte, le montant estimé et la date limite de remise de l'offre, qui passe en rouge à sept jours.",
          "« Créer l'affaire » envoie le chantier dans le pipeline, avec son client. Un chantier sans intérêt s'écarte avec son motif.",
        ],
      },
      {
        ancre: "rapport",
        titre: "Le rapport hebdomadaire à la Gérance",
        chemin: "/commercial/activite/rapports",
        texte: [
          "Le rapport est attendu avant le vendredi 16 h 30. Ses chiffres sont déjà remplis : ajoutez les faits marquants, les difficultés et la semaine suivante, puis « Transmettre à la Gérance ». Un rappel part à 15 h à qui n'a rien transmis, et la Gérance est prévenue des retards.",
          "Les chiffres se figent à la transmission. La Gérance marque le rapport vu, avec un mot si elle le souhaite ; il ne se modifie plus ensuite. « Imprimer » le sort en A4 pour signature.",
        ],
        etapes: ["Relire les chiffres de la semaine.", "Écrire les faits marquants.", "Transmettre avant vendredi 16 h 30."],
      },
      {
        ancre: "integration",
        titre: "Intégration à 30, 60 et 90 jours",
        chemin: "/commercial/activite/integration",
        texte: ["À l'arrivée d'un commercial, la Gérance ouvre son parcours : actions prioritaires et livrables de chaque mois. Le commercial coche ses actions, la Gérance valide les livrables et clôt le parcours avec un bilan."],
      },
      {
        ancre: "passation",
        titre: "Passer un chantier aux travaux",
        chemin: "/commercial/activite/passations",
        texte: [
          "Une affaire gagnée se confie au conducteur des travaux avec un dossier : travaux vendus, délais promis, points de vigilance, contact du client et pièces remises. Il la trouve dans Terrain / BTP, « Nouveaux chantiers ».",
          "Il accepte, et le chantier s'ouvre avec son client ; ou il demande un complément, et le dossier revient au commercial avec ce qui manque.",
        ],
      },
    ],
    quiz: [
      {
        cle: "activite-prescripteur",
        question: "Vous rencontrez l'architecte d'un futur immeuble. Comment ce rendez-vous compte-t-il comme rendez-vous prescripteur ?",
        choix: ["En le notant avec le métier « Architecte »", "En l'écrivant dans le compte rendu", "Il ne compte jamais"],
        bonne: 0,
        explication: "C'est le métier de la personne rencontrée qui en fait un prescripteur : architecte, bureau d'études ou économiste.",
      },
    ],
  },
  {
    cle: "commerciaux",
    titre: "Commercial",
    entree: "/commercial/commerciaux",
    resume: "Les commerciaux, leur chiffre d'affaires et leurs commissions à paliers.",
    sections: [
      {
        ancre: "commissions",
        titre: "Commissions",
        texte: [
          "Un commercial est interne ou externe. Interne : on le choisit dans la liste complète du personnel, sans rien ressaisir ; son compte, s'il en a un, reçoit ses tickets de caisse. Externe : un apporteur d'affaires qu'on enregistre sur place (nom, téléphone, e-mail, structure, ville) ; on le suit à part avec les puces Internes et Externes.",
          "Une facture rattachée à un commercial compte dans son chiffre d'affaires hors taxes ; la commission se calcule par paliers, puis se valide. Celle d'un collaborateur passe par sa paie, celle d'un externe se paie depuis la trésorerie.",
        ],
      },
    ],
    quiz: [],
  },
  {
    cle: "factures",
    titre: "Devis et factures",
    entree: "/commercial/factures",
    resume: "Du devis à la facture, au règlement et à la relance.",
    sections: [
      {
        ancre: "devis",
        titre: "Devis et factures",
        texte: [
          "Un devis se transforme en facture sans rien ressaisir. Émettre une facture lui donne son numéro, sans trou ni doublon, et passe l'écriture comptable ; la TVA est celle de la Côte d'Ivoire (18 %).",
          "Chaque ligne est un service : on le choisit dans la liste du catalogue, ou on le saisit. Un service nouveau est ajouté au catalogue à l'enregistrement du brouillon, au prix saisi (TVA 18 %, compte 706) ; deux lignes du même nom n'en créent qu'un.",
          "Le client n'est pas au fichier ? « + Nouveau client… » : on indique son nom et son type (particulier, entreprise, ONG, mutuelle, association, coopérative), et il est enregistré avec la pièce, avec sa référence et son compte 411. Une facture émise ne se modifie plus : elle s'annule par un avoir.",
        ],
        capture: {
          fichier: "factures",
          page: "/commercial/factures",
          alt: "La liste des devis et factures.",
          reperes: [{ cible: "main h1 >> nth=0", texte: "Devis, factures et avoirs, avec leur état." }],
        },
      },
      {
        ancre: "reglements",
        titre: "Encaisser et relancer",
        texte: ["Un règlement se saisit sur la facture, dans la caisse ou la banque qui reçoit. Une facture échue se relance par e-mail ou WhatsApp : le client reçoit un lien vers sa pièce."],
      },
      {
        ancre: "corriger-facture",
        titre: "Modifier, annuler, supprimer une facture émise",
        chemin: "/commercial/factures",
        texte: [
          "Cliquer une pièce dans la liste l'affiche en détail : lignes, totaux, règlements, reste dû.",
          "Qui annule les factures émet l'avoir tant qu'aucun règlement n'est reçu. Le droit « Administrer les factures clients » permet en plus : « Modifier » une facture émise — elle est annulée par un avoir et une facture rectificative est émise sous le numéro suivant, avec les règlements déjà reçus reportés ; l'annuler même réglée, ses règlements étant contrepassés ; la supprimer avec son avoir.",
          "Les numéros ne sont jamais réattribués et rien ne s'efface du journal : la suite des factures reste intacte pour la DGI.",
        ],
      },
      {
        ancre: "avoir-partiel",
        titre: "Avoir partiel : le client rend une partie",
        chemin: "/commercial/factures",
        texte: [
          "Le client rend deux sacs sur dix ? « Avoir partiel » reprend cette quantité, à son prix et avec sa part de la remise. La marchandise suivie revient en stock, le reste dû et le chiffre d'affaires baissent, et la facture reste émise pour le reste. Plusieurs avoirs partiels peuvent se suivre.",
          "Un avoir partiel ne dépasse pas le reste dû : une part déjà payée demande de rectifier la facture ou de l'annuler. Une facture qui porte un avoir partiel ne s'annule ni ne se modifie tant que cet avoir est en vigueur. Une facture de situation se corrige par sa situation.",
        ],
        etapes: ["Ouvrez la facture, puis « Avoir partiel ».", "Indiquez la quantité rendue sur chaque ligne et le motif.", "Vérifiez le montant et le nouveau reste dû, puis émettez."],
      },
      {
        ancre: "corriger-devis",
        titre: "Modifier, annuler, supprimer un devis envoyé",
        chemin: "/commercial/factures",
        texte: [
          "Qui établit les pièces annule un devis envoyé tant que le client ne l'a pas accepté. Le droit « Administrer les devis » permet en plus de le modifier, de l'annuler même accepté ou refusé, et de le supprimer.",
          "Un devis déjà envoyé ne se réécrit pas : « Modifier » émet une nouvelle version sous le numéro suivant, et l'ancienne passe annulée en nommant sa remplaçante. Un devis facturé ne se touche plus : on corrige sa facture.",
        ],
      },
      {
        ancre: "corriger-avoir",
        titre: "Annuler ou supprimer un avoir",
        chemin: "/commercial/factures",
        texte: [
          "Un avoir émis par erreur s'annule avec le droit « Administrer les avoirs » : son écriture est contrepassée et son retour en stock défait, datés du jour, et la facture qu'il annulait redevient à encaisser. Les règlements contrepassés à l'annulation de la facture se ressaisissent.",
          "Annuler un avoir partiel rend simplement son montant au reste dû de la facture. Un avoir ne se modifie pas. Pour changer un montant, on modifie la facture, qui émet elle-même l'avoir et la facture rectificative. L'avoir d'une facture rectifiée ne s'annule plus.",
        ],
      },
      {
        ancre: "certifier-fne",
        titre: "Certifier une facture auprès de la DGI (FNE)",
        chemin: "/commercial/factures",
        texte: [
          "La certification est facultative et ne concerne que la Côte d'Ivoire. Elle s'allume dans Entreprise, onglet FNE, avec la clé de l'espace FNE. Éteinte, rien ne change.",
          "Allumée, un bouton « Certifier la facture » paraît sous chaque facture émise, et l'onglet « À certifier » liste celles qui restent. Le numéro FNE et le code QR s'impriment ensuite sur la facture.",
          "Si la DGI ne répond pas, la facture passe « À vérifier » : cherchez-la dans l'espace FNE avant de la renvoyer, pour ne pas la certifier deux fois. Une facture certifiée ne se supprime plus : elle s'annule par un avoir, certifié à son tour.",
        ],
      },
    ],
    quiz: [
      {
        cle: "factures-correction",
        question: "Une facture émise comporte une erreur. Comment la corriger ?",
        choix: ["La modifier directement", "L'annuler par un avoir, puis émettre la bonne", "Supprimer la facture"],
        bonne: 1,
        explication: "Une facture émise est numérotée et comptabilisée : elle ne se modifie pas, elle s'annule par un avoir.",
      },
      {
        cle: "factures-numero",
        question: "Quand une facture reçoit-elle son numéro ?",
        choix: ["Dès le brouillon", "À l'émission, sans trou ni doublon", "À l'encaissement"],
        bonne: 1,
        explication: "Le numéro est attribué à l'émission, dans la même opération que l'écriture.",
      },
    ],
  },
  {
    cle: "achats",
    titre: "Achats",
    entree: "/achats",
    resume: "Commander, recevoir, contrôler la facture du fournisseur, la régler.",
    sections: [
      {
        ancre: "commandes",
        titre: "Commande et réception",
        chemin: "/achats",
        texte: ["Un bon de commande part au fournisseur une fois imprimé et signé dans ses deux cases, la comptable puis la PDG. À la livraison, la réception saisit ce qui est réellement arrivé : le stock monte au prix commandé, et ce qui reste à livrer se lit sur la commande."],
      },
      {
        ancre: "corriger-commande",
        titre: "Modifier, annuler, supprimer une commande fournisseur",
        chemin: "/achats/commandes",
        texte: [
          "Qui passe les commandes modifie et supprime son brouillon, et annule une commande tant que rien n'est reçu ni facturé.",
          "Le droit « Administrer les commandes fournisseurs » permet en plus de modifier une commande déjà envoyée tant que rien n'est reçu ni facturé (réimprimez et renvoyez le bon), d'abandonner le reliquat d'une commande reçue en partie — ce qui est reçu reste en stock — et de supprimer toute commande sans réception ni facture.",
        ],
      },
      {
        ancre: "corriger-reception",
        titre: "Corriger, annuler, supprimer une réception",
        chemin: "/achats/commandes",
        texte: [
          "Sur la commande, chaque réception s'affiche avec ses lignes. Le droit « Administrer les réceptions » permet de corriger les quantités reçues, la date et le bordereau, d'annuler la réception (motif) ou de la supprimer.",
          "Le stock ne se réécrit pas : chaque écart passe par un mouvement de correction daté du jour, et la commande retrouve son reste à recevoir. Jamais plus que commandé, jamais moins que ce qui est déjà facturé : corrigez d'abord la facture.",
        ],
      },
      {
        ancre: "factures",
        titre: "Facture fournisseur et règlement",
        chemin: "/achats/factures",
        texte: [
          "La facture du fournisseur se contrôle face à la réception : on ne paie pas ce qu'on n'a pas reçu. Elle passe en comptabilité, puis se règle depuis la trésorerie.",
          "Le fournisseur accorde un avoir (marchandise rendue, remise, erreur de prix) ? « Avoir », sur la ligne de la facture, réduit la dette du montant hors taxes repris, TVA comprise. Il ne dépasse pas le reste dû et ne touche pas au stock : la marchandise rendue sort par un mouvement de stock.",
          "L'onglet Dettes et règlements montre ce qui reste à payer, fournisseur par fournisseur.",
        ],
      },
      {
        ancre: "corriger-facture",
        titre: "Afficher, modifier, annuler, supprimer une facture fournisseur",
        chemin: "/achats/factures",
        texte: [
          "« Afficher » ouvre le détail d'une facture : ses lignes, ses totaux, son écriture et ses règlements.",
          "Qui saisit les factures en annule une tant qu'elle n'est pas réglée. Le droit « Administrer les factures fournisseurs » permet de la modifier, de l'annuler même réglée et de la supprimer.",
          "Rien ne se réécrit en comptabilité : si les lignes changent, l'écriture est contrepassée et une nouvelle passée, datées du jour, et le total ne descend pas sous ce qui est déjà réglé. Annulée ou supprimée, ses règlements sont contrepassés aussi et l'argent revient aux comptes qui l'avaient payé.",
        ],
      },
    ],
    quiz: [
      {
        cle: "achats-controle",
        question: "Face à quoi se contrôle une facture fournisseur ?",
        choix: ["Face au devis du fournisseur", "Face à la réception : ce qui a réellement été livré", "Face au budget de l'année"],
        bonne: 1,
        explication: "Comparer la facture à la réception évite de payer une marchandise jamais arrivée.",
      },
    ],
  },
  {
    cle: "stock",
    titre: "Stock",
    entree: "/stock",
    resume: "Articles, dépôts, mouvements, inventaire et réapprovisionnement.",
    sections: [
      {
        ancre: "articles",
        titre: "Articles",
        chemin: "/stock/articles",
        texte: ["Un article porte sa famille, son unité, son prix et un ou plusieurs codes scannables (EAN du fabricant et code interne). Un seuil d'alerte signale l'article à réapprovisionner."],
      },
      {
        ancre: "mouvements",
        titre: "Mouvements",
        chemin: "/stock/mouvements",
        texte: ["Toute entrée, sortie, transfert entre dépôts ou ajustement d'inventaire est un mouvement daté et tracé : le stock n'est jamais saisi directement, il se déduit des mouvements. Il est valorisé au coût moyen pondéré."],
      },
      {
        ancre: "corriger-mouvement",
        titre: "Modifier, annuler, supprimer un mouvement",
        chemin: "/stock/mouvements",
        texte: [
          "Un mouvement saisi à la main se corrige avec le droit « Administrer les mouvements de stock ». Il ne se réécrit jamais : l'annuler enregistre un contre-mouvement de quantité opposée, daté du jour ; le modifier l'annule puis le ressaisit ; le supprimer retire du journal la ligne et son contre-mouvement, qui se compensent. Un transfert se corrige des deux côtés.",
          "Un mouvement né d'une réception, d'une facture ou d'un avoir se corrige par sa pièce, jamais depuis le journal.",
        ],
      },
    ],
    quiz: [
      {
        cle: "stock-ajustement",
        question: "L'inventaire trouve 3 sacs de moins qu'à l'écran. Que faire ?",
        choix: ["Corriger le chiffre du stock", "Saisir un ajustement d'inventaire, qui reste tracé", "Ne rien faire"],
        bonne: 1,
        explication: "Le stock se déduit des mouvements : l'écart se constate par un ajustement daté.",
      },
    ],
  },

  // -------------------------------------------------------------- terrain
  {
    cle: "projets",
    titre: "Projets",
    entree: "/projets",
    resume: "Projets, budget, et dépenses justifiées de la demande au paiement.",
    sections: [
      {
        ancre: "projets",
        titre: "Projets et budget",
        chemin: "/projets",
        texte: ["Un projet a un responsable et un budget. Chaque dépense s'y rattache : on voit à tout moment l'engagé, le payé et le reste."],
      },
      {
        ancre: "depenses",
        titre: "Le circuit d'une dépense",
        chemin: "/projets/depenses",
        texte: ["Une dépense se demande, s'approuve par une autre personne que celle qui l'a demandée, puis se paie : le paiement passe l'écriture. Photos et preuve de paiement (reçu, capture mobile money) se joignent à la dépense."],
        etapes: ["Nouvelle dépense : montant, motif, pièce.", "Approbation par un responsable.", "Paiement, avec sa preuve."],
      },
      {
        ancre: "corriger-depense",
        titre: "Afficher, modifier, annuler, supprimer une dépense",
        chemin: "/projets/depenses",
        texte: [
          "« Afficher » ouvre le détail d'une dépense : qui l'a demandée, approuvée, payée, avec quel moyen et quelle écriture.",
          "Le demandeur modifie ou supprime sa demande tant qu'elle attend l'approbation. Le droit « Administrer les dépenses » permet de modifier, annuler ou supprimer toute dépense, même payée.",
          "Une dépense payée ne se réécrit jamais : si son montant, sa nature, sa TVA ou son projet changent, l'écriture du paiement est contrepassée et une nouvelle passée, datées du jour. Annulée ou supprimée, l'argent revient au compte qui l'avait payée. Une dépense approuvée modifiée par quelqu'un qui ne peut pas l'approuver repasse à l'approbation.",
        ],
      },
      {
        ancre: "situations",
        titre: "Situations de travaux",
        chemin: "/projets",
        texte: [
          "Sur la fiche d'un chantier, « Fixer les conditions du marché » : montant HT (repris du prix de vente), retenue de garantie (5 % par défaut), avance de démarrage et seuils de son remboursement, TVA (18 %). Elles se figent à la première situation.",
          "Chaque situation déclare le CUMUL HT des travaux exécutés à date. Le décompte (cumul, situations précédentes, cette situation) se lit avant d'enregistrer : TVA, retenue de garantie, remboursement de l'avance et net à payer. La situation reçoit son numéro SIT-AAAA-NNNNN et ne se modifie plus.",
          "Seule la dernière situation s'annule, avec un motif : la suivante repartira du cumul précédent. Le droit « Établir les situations de travaux » est nécessaire.",
        ],
        etapes: ["Fixer les conditions du marché.", "Établir la situation : cumul HT à date et date d'arrêté.", "Ouvrir son numéro pour lire et imprimer le décompte."],
      },
      {
        ancre: "ouvrages",
        titre: "Bibliothèque d'ouvrages",
        chemin: "/projets/ouvrages",
        texte: [
          "Un ouvrage est un prix unitaire réutilisable : code, lot, désignation, unité, et son déboursé sec par unité (matériaux, main-d'œuvre, matériel). Le coefficient de vente (1,30 par défaut) propose le prix ; on retient ce prix ou un autre.",
          "Un ouvrage ne se supprime pas : il se désactive et ne se propose plus aux DQE. Les DQE qui l'ont repris gardent leur copie. Droit « Tenir la bibliothèque d'ouvrages ».",
        ],
      },
      {
        ancre: "dqe",
        titre: "DQE d'un chantier",
        chemin: "/projets",
        texte: [
          "Sur la fiche d'un chantier, « Établir le DQE » : ajoutez les postes depuis la bibliothèque (désignation, unité, prix et déboursé sont recopiés), en poste libre, ou collez des lignes copiées d'Excel (désignation, unité, quantité, prix unitaire) dans un lot.",
          "Le DQE se range par lot dans l'ordre du chantier, avec sous-totaux, TVA et total TTC en lettres. Trois lectures s'impriment : le DQE, le bordereau des prix unitaires (prix en chiffres et en lettres) et le déboursé sec avec la marge, document interne.",
          "« Préparer le devis client » crée un devis brouillon dans la facturation, une ligne par poste, au client du projet. Droit « Établir le DQE d'un chantier ».",
        ],
        etapes: ["Remplir la bibliothèque d'ouvrages.", "Ajouter les postes et leurs quantités.", "Imprimer le DQE ou le bordereau, puis préparer le devis."],
      },
      {
        ancre: "avancement-projet",
        titre: "Avancement d'un projet",
        chemin: "/projets",
        texte: [
          "Chaque projet porte une barre d'avancement, dans la liste et en tête de sa fiche. Le pourcentage vient de la source la plus précise : les tâches relevées dans l'onglet « Planning », sinon la dernière situation de travaux rapportée au marché, sinon le pourcentage écrit au journal de chantier. La source et sa date s'affichent dessous ; un projet terminé est à 100 %.",
          "« Non renseigné » ne veut pas dire 0 % : aucune des trois sources n'a encore été remplie. L'avancement des travaux ne se confond pas avec la part du budget dépensée, affichée plus bas.",
        ],
      },
      {
        ancre: "planning-projet",
        titre: "Planning du projet (Gantt et MS Project)",
        chemin: "/projets",
        texte: [
          "Onglet « Planning » d'un projet : phases, tâches et jalons, reliés par des dépendances. Les dates se calculent des durées en jours travaillés ; repousser une tâche repousse celles qui l'attendent. Le chemin critique, en rouge, réunit les tâches sans marge : tout retard y repousse la fin du projet.",
          "« Figer la référence » garde les dates promises : la barre grise sous chaque tâche montre l'écart. L'équipe du projet relève l'avancement en touchant une tâche ; la courbe compare le prévu et le réel, et la charge dit qui est pris sur plusieurs tâches à la fois.",
          "Le planning peut partir du DQE, ou d'un fichier MS Project enregistré au format XML ; il s'exporte de même vers MS Project. Le chef de projet et l'encadrement le bâtissent.",
        ],
        etapes: ["Ajouter les phases et les tâches, ou partir du DQE.", "Relier les tâches et donner leurs durées.", "Figer la référence, puis relever l'avancement chaque semaine."],
      },
      {
        ancre: "budget-chantier",
        titre: "Tableau de bord et budget par poste",
        chemin: "/projets",
        texte: [
          "En tête de la fiche d'un chantier : marché HT et travaux situés, avancement face au budget consommé, trésorerie du chantier (encaissé moins payé) et alertes.",
          "« Budget par poste » confronte le déboursé sec de chaque poste du DQE à ce qui est engagé : sous contrôle, à surveiller dès 80 %, dépassement au-delà. Chaque dépense se rattache à son poste dès la demande, ou après coup sur cet écran.",
        ],
      },
      {
        ancre: "nouveaux-chantiers",
        titre: "Nouveaux chantiers confiés par les commerciaux",
        chemin: "/projets/passations",
        texte: ["Quand un commercial gagne une affaire, il vous en confie le dossier : travaux vendus, délais promis, pièces remises et points de vigilance. « Accepter et ouvrir le chantier » crée le projet avec son client ; « Demander un complément » renvoie le dossier avec ce qui manque."],
      },
      {
        ancre: "rapports-visite",
        titre: "Rapports de visite",
        chemin: "/projets/visites",
        texte: [
          "La visite d'un site ou d'un terrain, avant ou pendant un projet. Deux modèles : la visite courte tient en général sur une page (photos, constats, à faire, avis) ; la visite complète range les constats par corps d'état et ajoute les chiffres et une couverture. On passe de l'une à l'autre sans rien perdre.",
          "La saisie se fait sur place, au téléphone, étape par étape. Les photos se numérotent seules et chaque constat « À reprendre » devient un travail à faire. Sans réseau, tout se garde sur l'appareil et part au retour du réseau : « Visites », dans le mode hors ligne, permet aussi d'en commencer un.",
          "Transmis, le rapport reçoit son numéro RV-AAAA-NNNNN et attend sa relecture : le responsable de projets le corrige, le valide ou le renvoie avec un motif. Le rédacteur puis le responsable le signent. Validé, il ne bouge plus et la direction est prévenue. Les pièces demandées restent suivies jusqu'à leur réception.",
        ],
        etapes: ["Ouvrir Rapports de visite, puis Nouveau rapport.", "Choisir le modèle, relever la position, noter les présents.", "Ajouter constats et photos, puis les suites et l'avis.", "Transmettre, puis signer.", "« Aperçu et PDF » l'imprime ou l'enregistre."],
      },
      {
        ancre: "technicien",
        titre: "Espace technicien : préparer un chantier",
        chemin: "/projets/technicien",
        texte: [
          "« Espace technicien » montre, pour chaque chantier ouvert, où en sont la préparation, le rapport de la semaine et les réserves à lever.",
          "L'onglet « Préparation » d'un chantier porte le plan de travail : quinze jours d'études (plans, faisabilité, métré, DQE, déboursé sec), puis sept jours de planification (tâches, consultations, planning, commandes, installation, consignes). « Remplir la préparation » donne l'avis de faisabilité, les contraintes et le matériel réuni : protections et appareils de contrôle.",
          "Quand tout est réuni, le conducteur de travaux déclare le chantier prêt à démarrer. Tant qu'il manque quelque chose, l'écran dit quoi.",
        ],
        etapes: ["Ouvrir le plan de travail.", "Cocher chaque étape faite et indiquer le matériel réuni.", "Faire déclarer le chantier prêt à démarrer."],
      },
      {
        ancre: "controles-hebdo",
        titre: "Contrôles, réserves et rapport de la semaine",
        texte: [
          "« Nouveau contrôle », dans l'onglet « Contrôles », sert à la qualité, à la sécurité et à la réception d'un ouvrage. Chaque point non conforme ouvre une réserve avec sa date limite ; « Lever » la ferme en disant ce qui a été corrigé. Un contrôle enregistré ne se réécrit pas : on en refait un.",
          "L'onglet « Rapport hebdo » additionne les fiches journalières : jours tenus, journées d'ouvrier, quantités exécutées, livraisons, incidents, contrôles. Il reste à écrire le bilan, les difficultés, les besoins et la semaine suivante, puis à transmettre au conducteur de travaux. Les chiffres se figent alors.",
          "Plan de travail, rapport et procès-verbal de contrôle s'impriment en A4 et se signent dans l'application.",
        ],
      },
      {
        ancre: "suivi-travaux",
        titre: "Suivi des travaux : la fiche journalière",
        chemin: "/projets/suivi",
        texte: [
          "« Suivi des travaux », dans Terrain / BTP, liste les chantiers ouverts : choisissez le vôtre, puis remplissez la fiche du jour. Elle suit la fiche papier : site, exécutant, bailleur de fonds, conditions climatiques, personnel par fonction, matériaux, matériels, travaux exécutés et observations.",
          "Le site, l'exécutant, le bailleur, les fonctions et les travaux non achevés sont repris de la fiche précédente. Le cumul et l'avancement de chaque ouvrage se calculent seuls : gardez la même désignation et la même unité d'un jour à l'autre.",
        ],
        etapes: ["Ouvrir Suivi des travaux et choisir le chantier.", "Remplir la fiche, enregistrer en cours de journée.", "Soumettre le soir, puis imprimer pour signature."],
      },
      {
        ancre: "journal-chantier",
        titre: "Journal de chantier",
        chemin: "/projets/journal",
        texte: [
          "Le journal est une fiche à part de la fiche de suivi : site, centre d'exploitation, entreprise, conditions atmosphériques, moyens matériels et humains, travaux réalisés, contrôles, incidents et arrêts, observations. Il se tient lui aussi une fois par jour et par chantier, avec ses photos.",
          "Suivi et journal se soumettent et se valident séparément. Validés par le conducteur de travaux, ils ne se modifient plus. « Imprimer » les sort en A4 pour signature ; « Fiche vierge » sert à les remplir à la main.",
        ],
      },
      {
        ancre: "generateur",
        titre: "Générateur de devis",
        chemin: "/projets/generateur",
        texte: [
          "Type de bâtiment, surface au sol, niveaux et finition : le générateur propose un DQE de départ, lot par lot, chiffré aux prix de la bibliothèque (codes GEN-…) ou à des prix indicatifs.",
          "Ce sont des ordres de grandeur à vérifier : versé dans le DQE d'un projet, il se relit et se corrige poste par poste, puis devient un devis client.",
        ],
        etapes: ["Choisir le type, la surface, les niveaux et la finition.", "Verser au DQE du projet.", "Relire le DQE et préparer le devis."],
      },
    ],
    quiz: [
      {
        cle: "projets-approbation",
        question: "Peut-on approuver sa propre demande de dépense ?",
        choix: ["Oui", "Non : une autre personne l'approuve", "Oui, si le montant est faible"],
        bonne: 1,
        explication: "Demander et approuver sont deux gestes de deux personnes : c'est le contrôle.",
      },
    ],
  },
  {
    cle: "calculs",
    titre: "Calculs chantier",
    entree: "/calculs",
    resume: "Les quantités de matériaux d'un ouvrage : béton et fer, agglos, carrelage, pente, escalier, angle droit.",
    sections: [
      {
        ancre: "calculer",
        titre: "Calculer un ouvrage",
        chemin: "/calculs",
        texte: [
          "Choisissez le calcul, saisissez les dimensions en mètres (0,12 pour 12 cm) : le résultat s'affiche à chaque frappe, sans enregistrer. Les formats sont ceux de nos chantiers : ciment en sacs de 50 kg, agglos de 40 × 20 en 10, 15 ou 20, fer en barres de 12 m.",
          "Ce qui s'achète s'arrondit toujours au-dessus, pertes comprises : un sac qui manque arrête le coulage. Le fer est une estimation par ratio ; le plan de ferraillage fait foi.",
          "Une fois la page ouverte, le calcul marche sans réseau : il se fait dans l'appareil. « Imprimer ou enregistrer en PDF » garde le résultat.",
        ],
        etapes: ["Ouvrez le calcul voulu.", "Saisissez les dimensions.", "Lisez les quantités à commander, ou imprimez-les."],
      },
      {
        ancre: "notes",
        titre: "Notes de calcul, devis et commande",
        chemin: "/calculs/notes",
        texte: [
          "Sous un résultat, « Enregistrer sur un projet » fige le calcul en note numérotée (NC-AAAA-NNNNN) : la saisie, le résultat, les ratios du jour et les matériaux à acheter. Le serveur refait le calcul ; changer un ratio demain ne change pas la note d'hier. Une note ne se corrige pas : elle s'annule avec un motif, et l'on en fait une autre.",
          "Sur la note, chaque matériau prend l'article du catalogue qui lui est associé, au prix du catalogue. « Préparer le devis » fait un devis brouillon au client du projet, au prix de vente ; « Préparer la commande » fait une commande brouillon au fournisseur choisi, au prix d'achat. Les deux se relisent ensuite dans leurs modules avant de partir.",
          "Un article doit se compter dans l'unité du matériau : le ciment en sacs (pièces), le sable et le gravier en m³, le fer en barres, ou en kg sans diamètre. Sinon la ligne est refusée plutôt que convertie de travers.",
        ],
        etapes: ["Calculez, puis « Enregistrer sur un projet ».", "Sur la note, vérifiez l'article de chaque matériau.", "Préparez le devis ou la commande, puis relisez-les."],
      },
      {
        ancre: "articles",
        titre: "Associer les matériaux aux articles",
        chemin: "/calculs/articles",
        texte: ["Qui règle les calculs associe une fois pour toutes chaque matériau (ciment, sable, fer HA10, agglo de 15, carreau 60 × 60…) à l'article du catalogue qui se commande et se vend. Seuls les articles de la même unité se proposent."],
      },
      {
        ancre: "ratios",
        titre: "Les ratios de l'entreprise",
        chemin: "/calculs/reglages",
        texte: [
          "Dosages du béton et du mortier, agglos au m², pertes, poids du sac de ciment : ce sont des réglages de l'entreprise, tenus par qui a le droit de régler les calculs. Tant qu'ils ne sont pas attestés, chaque calcul affiche « ratios à vérifier ».",
          "Changer un ratio sans cocher l'attestation le remet « à vérifier ».",
        ],
      },
    ],
    quiz: [
      {
        cle: "calculs-arrondi",
        question: "Le calcul donne 17,6 sacs de ciment. Combien en commande-t-on ?",
        choix: ["17", "18", "17,6"],
        bonne: 1,
        explication: "Ce qui s'achète s'arrondit toujours au-dessus : un sac de trop reste en stock, un sac qui manque arrête le chantier.",
      },
      {
        cle: "calculs-note",
        question: "Un ratio change après l'enregistrement d'une note. Que devient la note ?",
        choix: ["Elle se recalcule", "Elle garde le calcul et les ratios du jour où elle a été faite", "Elle est annulée"],
        bonne: 1,
        explication: "Une note est figée : saisie, résultat et ratios du jour sont copiés. Pour un autre calcul, on fait une autre note.",
      },
      {
        cle: "calculs-fer",
        question: "Pour le fer d'une dalle, qu'est-ce qui fait foi ?",
        choix: ["Le ratio du calcul", "Le plan de ferraillage", "L'habitude du ferrailleur"],
        bonne: 1,
        explication: "Le calcul estime le fer par un ratio au m³ ; le plan de ferraillage donne les vraies quantités.",
      },
    ],
  },
  {
    cle: "missions",
    titre: "Missions",
    entree: "/missions",
    resume: "Missions de terrain : étapes, preuves horodatées et géolocalisées, formulaires.",
    sections: [
      {
        ancre: "etapes",
        titre: "Étapes et preuves",
        texte: [
          "Une mission assignée se déroule par étapes, validées dans l'ordre. Chaque étape peut exiger une preuve prise sur l'appareil : photo, position, signature ou note, horodatées au moment même.",
          "Sans réseau, la saisie attend dans l'appareil et part dans l'ordre au retour de la connexion.",
        ],
      },
      {
        ancre: "intervenants",
        titre: "Budget et intervenants",
        texte: [
          "Une mission est confiée à un collaborateur. Dans son exécution, on peut confier une tâche précise — manutention, vendeuse, nettoyage — à un intervenant, une entreprise ou un prestataire. La mission est alors budgétisée : « Budget et intervenants », sous la mission, fixe le budget, et chaque tâche confiée s'impute dessus ; on ne dépasse pas ce qui reste.",
          "L'intervenant est payé sur place : « Payer sur place » demande la date, le moyen, le nom de qui reçoit, et la DÉCHARGE signée (photo ou fichier). Sans décharge, le paiement n'est pas enregistré ; une fois payé, la décharge se consulte dans la plateforme comme preuve.",
        ],
        etapes: ["Fixer le budget de la mission.", "Confier une tâche : qui, quoi, combien.", "Sur place : payer, photographier la décharge."],
      },
      {
        ancre: "suivi",
        titre: "Suivi terrain",
        chemin: "/missions/suivi",
        texte: ["Le suivi montre l'avancement de chaque mission en cours et ce que le terrain a fait remonter."],
      },
    ],
    quiz: [
      {
        cle: "missions-hors-ligne",
        question: "Vous validez une étape sans réseau. Que devient la saisie ?",
        choix: ["Elle est perdue", "Elle attend sur l'appareil et part au retour du réseau", "Il faut la refaire au bureau"],
        bonne: 1,
        explication: "La file hors connexion rejoue les saisies dans l'ordre dès que le réseau revient.",
      },
    ],
  },
  {
    cle: "consultants",
    titre: "Consultants",
    entree: "/consultants",
    resume: "Cabinet comptable, QHSE, juridique : contrat, missions, rapports et recommandations.",
    sections: [
      {
        ancre: "cabinets",
        titre: "Suivre un cabinet",
        chemin: "/consultants",
        texte: [
          "Un cabinet consultant suit l'entreprise dans la durée, sous contrat : cabinet comptable, QHSE, juridique. Le prestataire, lui, vient pour une prestation puis se fait payer. S'il est déjà fournisseur, choisissez-le dans la liste : sa fiche est reprise.",
          "Sa fiche réunit le contrat, les missions, les rapports déposés, les visites et les recommandations. « Imprimer le suivi » sort le tout sur papier à en-tête, sans les honoraires.",
          "La cloche prévient avant la fin du contrat, et quand une mission ou une recommandation est en retard. Ses factures se saisissent dans Achats.",
        ],
        etapes: ["« Ajouter un cabinet » : nom, domaine, fin du contrat.", "« Confier une mission », avec son échéance.", "« Déposer un rapport » à sa réception."],
      },
      {
        ancre: "recommandations",
        titre: "Appliquer les recommandations",
        chemin: "/consultants/recommandations",
        texte: [
          "Chaque recommandation se confie à une personne, avec une date. Elle est prévenue, et déclare « Appliquée » en disant ce qui a été fait. Seul qui gère les cabinets peut l'écarter, avec un motif.",
        ],
      },
    ],
    quiz: [],
  },
  {
    cle: "prestataires",
    titre: "Prestataires",
    entree: "/prestataires",
    resume: "Plombiers, électriciens, photographes : annuaire, prestations, avis et paiement.",
    sections: [
      {
        ancre: "annuaire",
        titre: "Annuaire et prestations",
        texte: ["L'annuaire classe les indépendants par métier et par zone, avec leur tarif. Une prestation va de la demande au paiement ; l'avis laissé à la fin nourrit la note moyenne. Le paiement passe en comptabilité avec la retenue à la source due."],
      },
    ],
    quiz: [],
  },
  {
    cle: "enquetes",
    titre: "Enquêtes",
    entree: "/enquetes",
    resume: "Questionnaires de satisfaction, réponses de terrain ou en ligne, synthèse.",
    sections: [
      {
        ancre: "questionnaires",
        titre: "Questionnaires et réponses",
        texte: ["Un questionnaire se compose de questions (note, recommandation, choix, oui/non, texte, nombre). Il se fige à la première réponse, pour que toutes les réponses se comparent. Les réponses se recueillent sur le terrain ou par un lien envoyé ; la synthèse se lit question par question."],
      },
    ],
    quiz: [],
  },

  // ---------------------------------------------------------------- biens
  {
    cle: "parc-auto",
    titre: "Parc auto",
    entree: "/parc-auto",
    resume: "Véhicules, carburant, coût au kilomètre, assurances et visites.",
    sections: [
      {
        ancre: "carburant",
        titre: "Carburant et échéances",
        texte: ["Chaque plein se saisit avec le compteur : la consommation se calcule entre deux pleins complets, et le coût au kilomètre en découle. Assurance, visite technique, vignette et patente s'annoncent avant leur échéance."],
      },
    ],
    quiz: [
      {
        cle: "parc-auto-plein",
        question: "Entre quoi se calcule la consommation d'un véhicule ?",
        choix: ["Entre deux pleins complets", "Entre deux visites techniques", "Sur le mois civil"],
        bonne: 0,
        explication: "Seuls deux pleins complets encadrent exactement le carburant consommé.",
      },
    ],
  },
  {
    cle: "parc-informatique",
    titre: "Parc informatique",
    entree: "/parc-informatique",
    resume: "Ordinateurs et équipements, utilisateurs, pannes, garanties et licences.",
    sections: [
      {
        ancre: "equipements",
        titre: "Équipements et licences",
        texte: ["Chaque équipement a sa fiche technique et son utilisateur. Les licences logicielles se comptent par poste : un dépassement ou une expiration proche se signale."],
      },
    ],
    quiz: [],
  },
  {
    cle: "materiels",
    titre: "Matériels",
    entree: "/actifs",
    resume: "Engins et matériels : interventions, compteurs, échéances, coût d'entretien.",
    sections: [
      {
        ancre: "fiches",
        titre: "Fiches, interventions et échéances",
        texte: ["Le coût d'entretien d'un matériel est la somme de ses interventions ; son compteur, le dernier relevé. Une échéance se déclenche à une date ou à un compteur, au premier atteint."],
      },
    ],
    quiz: [],
  },
  {
    cle: "moyens-generaux",
    titre: "Moyens généraux",
    entree: "/moyens-generaux",
    resume: "Fournitures de bureau et entretien des locaux.",
    sections: [
      {
        ancre: "fournitures",
        titre: "Fournitures",
        texte: ["Les fournitures entrent avec leur coût et se remettent à un collaborateur ou à un service ; le stock se déduit des mouvements et une alerte signale le seuil. L'entretien des locaux se suit comme celui d'un matériel : interventions et échéances."],
      },
    ],
    quiz: [],
  },

  // -------------------------------------------------------------- finance
  {
    cle: "comptabilite",
    titre: "Comptabilité",
    entree: "/comptabilite",
    resume: "SYSCOHADA : écritures, états financiers, TVA et clôture.",
    sections: [
      {
        ancre: "fiches",
        titre: "Dépenses et caisse",
        chemin: "/comptabilite/fiches",
        texte: [
          "La fiche de dépenses et la fiche de caisse se remplissent d'elles-mêmes avec les bons décaissés, les dépenses payées, les règlements et les mouvements. Rien ne s'y saisit. La synthèse donne, mois par mois, les dépenses, les entrées, les sorties et le solde de caisse.",
          "Une avance sort de la caisse le jour de la remise, mais ne devient une dépense qu'à sa justification. Un virement de la caisse vers la banque est une sortie de caisse, pas une dépense.",
        ],
      },
      {
        ancre: "ecritures",
        titre: "Écritures",
        chemin: "/comptabilite/ecritures",
        texte: ["La plupart des écritures naissent seules : une facture, une paie, un règlement passent la leur. Une écriture saisie à la main doit être équilibrée — débit égal au crédit — sinon elle est refusée."],
      },
      {
        ancre: "chantiers",
        titre: "Rentabilité des chantiers",
        chemin: "/comptabilite/chantiers",
        texte: [
          "« Chantiers » dit quels chantiers rapportent réellement de l'argent. La marge compare les travaux exécutés (la dernière situation, ou le facturé s'il est plus élevé) à tous les coûts, hors taxes ; ce n'est pas l'encaissé moins le décaissé, qui se lit à part dans la trésorerie du chantier.",
          "Les dépenses de projet, les pointages et les prestations portent déjà leur chantier. Les factures fournisseurs, bons de caisse, avances justifiées, sorties de stock et versements de clients se rattachent dans « Imputer les pièces ». Une pièce laissée sans chantier reste en frais généraux.",
          "Une facture dont la marchandise est entrée en stock ne s'impute pas : ce sont ses sorties de stock qui coûtent au chantier, sinon il la paierait deux fois.",
          "Avant le démarrage, établissez le budget prévisionnel par nature de coût. Un chantier en cours sans budget est signalé en rouge.",
        ],
        etapes: ["Ouvrir le chantier et établir son budget.", "Chaque semaine, imputer les nouvelles pièces.", "Lire l'écart entre le prévu et le réel, nature par nature."],
      },
      {
        ancre: "immobilisations",
        titre: "Immobilisations et amortissements",
        chemin: "/comptabilite/immobilisations",
        texte: [
          "Un équipement qui sert plusieurs années ne se compte pas en charge d'un coup : son usure se répartit sur sa durée. Chaque actif de l'entreprise reçoit ici un plan : catégorie, valeur, date de mise en service et durée. La durée proposée suit l'usage ; le comptable la confirme. Les annuités s'affichent pendant la saisie.",
          "L'amortissement est linéaire, au prorata du temps la première année. Un bien déjà amorti dans une autre comptabilité se reprend avec le premier exercice tenu ici et les amortissements déjà pratiqués.",
          "Une fois l'exercice terminé, « Passer les dotations » écrit une seule opération diverse au 31 décembre. Elle se passe avant de constater l'impôt et de clôturer, et s'annule tant que l'exercice reste ouvert.",
          "Un avertissement compare les plans aux comptes d'immobilisation : un achat passé en charge se corrige avant de l'amortir. La vente ou la mise au rebut arrête l'amortissement.",
          "« Vendre ou sortir » compare le prix de vente à la valeur restante : au-dessus, un gain ; en dessous, une perte. Les écritures se passent seules, encaissement compris. Le prix conseillé est une aide : la valeur restante, jamais sous 10 % du prix d'achat, réduite si le bien est en état moyen ou mauvais. Ces parts se règlent dans Entreprise › Règles, et le prix de vente reste libre.",
        ],
        etapes: ["Établir le plan de chaque équipement.", "En fin d'exercice, vérifier l'écart avec la comptabilité.", "Passer les dotations, puis constater l'impôt et clôturer."],
      },
      {
        ancre: "programme",
        titre: "Programme et échéances",
        chemin: "/comptabilite/programme",
        texte: [
          "La semaine du service comptable, telle que la direction l'a fixée : lundi les besoins des chantiers, mardi les achats, mercredi les encaissements, jeudi le personnel, vendredi la caisse et la banque, et la fin de mois. Chaque tâche mène à ses écrans et se coche ; les cases se vident d'elles-mêmes à la période suivante.",
          "Les échéances rassemblent ce qui reste à déclarer ou à payer : TVA, CNPS, impôt sur salaires, impôt sur les bénéfices, avec leur montant. Elles disparaissent une fois réglées sur leur écran.",
          "Les autres obligations (patente, DISA, déclaration de résultat) s'ajoutent à la main, avec leur date et leur périodicité. « Fait » passe à l'échéance suivante. Confirmez les dates proposées avec le comptable ou le centre des impôts.",
          "La cloche prévient sept jours avant chaque échéance, puis une fois si elle est dépassée.",
        ],
        etapes: ["Ajouter les obligations propres à l'entreprise.", "Chaque jour, ouvrir le programme et cocher ce qui est fait.", "Régler les échéances avant leur date."],
      },
      {
        ancre: "dossiers",
        titre: "Dossier mensuel de la direction",
        chemin: "/comptabilite/dossiers",
        texte: [
          "Chaque mois, la direction reçoit neuf pièces : recettes et dépenses, trésorerie, créances clients, dettes fournisseurs, état par chantier, achats et consommations de matériaux, paie et charges sociales, obligations fiscales, et la note de recommandations du comptable. Les huit premières se calculent seules ; seule la note se rédige.",
          "« Transmettre à la direction » fige les états tels qu'ils sont et prévient la direction dans la cloche. Une écriture passée ensuite ne change pas ce qu'elle a reçu. Pour corriger, « Reprendre le dossier », puis le transmettre de nouveau.",
          "Le dossier est attendu avant le 10 du mois suivant. À partir du 5, la cloche le rappelle à qui tient la comptabilité, puis chaque semaine.",
        ],
        etapes: ["Terminer les saisies du mois et imputer les pièces aux chantiers.", "Relire les huit états.", "Rédiger la note, puis transmettre.", "Imprimer le dossier pour signature."],
      },
      {
        ancre: "fiscalite",
        titre: "Fiscalité",
        chemin: "/comptabilite/fiscalite",
        texte: [
          "La TVA du mois se lit dans les écritures, se déclare dans l'ordre des mois, puis se paie depuis la trésorerie ; un mois déclaré est verrouillé.",
          "En fin d'année, l'impôt sur les bénéfices se constate d'abord : on saisit réintégrations, déductions et chiffre d'affaires, l'écriture est datée du 31 décembre et l'impôt se paie l'année suivante en fractions. La clôture est refusée tant que l'impôt n'est pas constaté.",
          "Une fois l'exercice clos, son résultat s'affecte à la date de la décision : réserve légale, autres réserves, dividendes, report à nouveau. Rouvrir un exercice clos exige un motif ; affectation et clôture sont contrepassées, jamais effacées. La liasse annuelle (DSF) s'imprime pour remplir le formulaire de la DGI.",
        ],
      },
      {
        ancre: "regle-impot",
        titre: "Règle d'impôt",
        chemin: "/comptabilite/fiscalite/impot",
        texte: [
          "Le taux, le minimum forfaitaire et les échéances des fractions viennent du pays de l'entreprise. La règle reste « à vérifier » tant que le comptable ne l'a pas attestée ; la modifier sans l'attester l'y remet.",
        ],
      },
      {
        ancre: "etats",
        titre: "États financiers",
        chemin: "/comptabilite/etats",
        texte: [
          "Le bilan se calcule à la date choisie à partir des soldes cumulés ; le résultat d'un exercice non clôturé figure au passif. Les à-nouveaux ne sont pas des écritures recopiées : la balance d'ouverture d'un exercice est la situation de la veille de son premier jour.",
          "Le tableau des flux de trésorerie part de la capacité d'autofinancement et la corrige de ce qui a bougé au bilan : stocks, créances, dettes, investissements, capital, emprunts. Sa dernière ligne doit égaler la trésorerie du bilan ; un écart signalé en rouge veut dire qu'un mouvement n'est classé nulle part, et le tableau ne se reporte pas tant qu'il n'est pas expliqué.",
          "« Notes annexes » imprime les notes que la comptabilité établit seule : chaque poste détaillé compte par compte et comparé à l'exercice précédent, les mouvements des immobilisations, amortissements et dépréciations, les plus-values de cession et la fiche de synthèse. Les notes qui demandent une information hors des écritures (sûretés, méthodes, engagements, informations sociales) se rédigent dans « Notes à rédiger », exercice par exercice, ou se déclarent « néant » ; « Reprendre les textes » recopie ceux de l'exercice précédent, à relire. Une note laissée vide s'imprime « à rédiger ».",
          "Trois notes lisent aussi d'autres écrans : le capital (13) prend la valeur nominale d'une part dans la fiche Entreprise, les effectifs (27B) la catégorie de chaque poste dans « Équipe › Postes » et le sexe et la nationalité de la fiche du collaborateur, et les cinq derniers exercices (31) l'effectif moyen. Une donnée manquante est signalée sous la note.",
        ],
      },
    ],
    quiz: [
      {
        cle: "compta-equilibre",
        question: "Une écriture saisie à la main n'est pas équilibrée. Que se passe-t-il ?",
        choix: ["Elle est enregistrée avec un avertissement", "Elle est refusée", "La différence va au compte d'attente"],
        bonne: 1,
        explication: "Toute écriture doit porter autant au débit qu'au crédit.",
      },
      {
        cle: "compta-cloture-impot",
        question: "Peut-on clôturer un exercice dont l'impôt sur les bénéfices n'est pas constaté ?",
        choix: ["Oui, l'impôt se constate après", "Non, la clôture est refusée", "Oui, si le résultat est une perte"],
        bonne: 1,
        explication: "L'impôt se constate avant la clôture, après saisie des réintégrations et déductions.",
      },
    ],
  },
  {
    cle: "perdiem",
    titre: "Perdiem",
    entree: "/perdiem",
    resume: "Le barème des montants par jour et les perdiem des collaborateurs en mission.",
    sections: [
      {
        ancre: "bareme",
        titre: "Le barème",
        chemin: "/perdiem/bareme",
        texte: [
          "La comptable tient le barème : une ligne par situation — Abidjan, Intérieur du pays, Zone minière, International — avec le montant PAR JOUR en francs entiers. Elle ajoute une ligne, la modifie, la supprime.",
          "Modifier un montant ne réécrit pas les perdiem déjà attribués : ils gardent celui qu'ils avaient. Une ligne qui a déjà servi ne s'efface pas, elle se retire du barème ; une ligne jamais utilisée s'efface.",
        ],
      },
      {
        ancre: "attribuer",
        titre: "Attribuer et payer un perdiem",
        chemin: "/perdiem",
        texte: [
          "« Attribuer un perdiem » : le collaborateur, la ligne du barème, le nombre de jours, et si besoin la mission. Le montant se calcule sous vos yeux (jours × montant du jour) et se fige à l'attribution ; le perdiem reçoit son numéro PD-AAAA-NNNNN.",
          "« Payer » enregistre la date, le moyen (espèces, mobile money, virement) et une référence. Un perdiem à payer peut s'annuler, avec un motif ; payé, il ne revient plus en arrière.",
        ],
        etapes: ["Fixer les montants dans « Barème ».", "Attribuer : collaborateur, barème, jours.", "Payer : date, moyen, référence."],
      },
    ],
    quiz: [
      {
        cle: "perdiem-fige",
        question: "Le barème passe de 15 000 à 20 000 F par jour. Que deviennent les perdiem déjà attribués ?",
        choix: ["Ils passent à 20 000 F par jour", "Ils gardent 15 000 F par jour", "Ils sont annulés"],
        bonne: 1,
        explication: "Le montant du jour est figé à l'attribution : le barème change pour les attributions suivantes seulement.",
      },
    ],
  },
  {
    cle: "tresorerie",
    titre: "Trésorerie",
    entree: "/tresorerie",
    resume: "Caisses, banques et mobile money : soldes, virements, charges et prévisions.",
    sections: [
      {
        ancre: "comptes",
        titre: "Comptes et mouvements",
        chemin: "/tresorerie",
        texte: ["Chaque caisse, banque ou portefeuille mobile money a son solde, lu dans les écritures. Un virement entre deux comptes se fait en deux temps : sortie, puis arrivée. Un relevé bancaire s'importe pour rapprocher."],
      },
      {
        ancre: "previsions",
        titre: "Charges et prévisions",
        chemin: "/tresorerie/previsions",
        texte: ["Les charges récurrentes (loyer, abonnements) se déclarent une fois ; le plan de trésorerie montre les treize semaines à venir."],
      },
      {
        ancre: "charges-fixes",
        titre: "Le point des charges fixes",
        chemin: "/tresorerie/charges/fixes",
        texte: [
          "« Nouvelle charge fixe », sur l'écran Charges, déclare un abonnement, une facture récurrente, un loyer ou une assurance, avec son montant, sa fréquence et sa prochaine échéance.",
          "Le bouton « Charges fixes » fait le point du mois : les salaires (coût employeur de la paie, ou salaires de base si elle n'est pas préparée), puis chaque charge fixe par type, avec l'état de son échéance — à préparer, en retard, préparée, payée — ce qui est déjà payé et ce qui reste.",
        ],
      },
    ],
    quiz: [],
  },
  {
    cle: "budgets",
    titre: "Budgets",
    entree: "/budgets",
    resume: "Le budget annuel de votre département : le préparer, le faire valider, suivre ce qui est dépensé.",
    sections: [
      {
        ancre: "preparer",
        titre: "Préparer et soumettre un budget",
        chemin: "/budgets",
        texte: [
          "Chaque collaborateur prépare le budget de SON département, celui de sa fiche au Personnel : une ligne par dépense prévue, son poste, son montant sur l'année en francs TTC, et sa raison. Un département a un seul budget par année.",
          "« Enregistrer » garde un brouillon. « Soumettre à la direction » lance le circuit : la direction (PDG) l'examine et le valide, puis la comptabilité. Chacun est prévenu dans la cloche quand vient son tour.",
          "Un budget renvoyé porte le motif : corrigez-le, puis soumettez-le de nouveau, il repasse par la direction. Un budget rejeté se remplace par un autre.",
        ],
        etapes: ["« Préparer le budget ».", "Ajouter les lignes, puis « Soumettre à la direction ».", "Suivre l'étape en haut du budget."],
      },
      {
        ancre: "suivre",
        titre: "Suivre ce qui est dépensé",
        texte: [
          "Le budget compare, poste par poste, le prévu et le dépensé : bons de caisse décaissés, dépenses payées, avances justifiées, factures fournisseurs. Les salaires n'y sont pas, ni les dépenses des chantiers, qui ont leur propre budget.",
          "Une dépense va au département de qui l'a demandée. La comptabilité corrige le département ou le poste dans « Dépenses par département », où attendent les factures fournisseurs.",
          "Un budget prévoit, il n'autorise pas une dépense : chaque bon s'approuve toujours, dans la limite des pouvoirs de dépense.",
        ],
      },
    ],
    quiz: [
      {
        cle: "budgets-circuit",
        question: "Qui valide le budget d'un département ?",
        choix: ["La comptabilité, puis la direction", "La direction, puis la comptabilité", "Le département lui-même"],
        bonne: 1,
        explication: "La direction (PDG) l'examine d'abord ; la comptabilité donne la dernière validation.",
      },
    ],
  },
  {
    cle: "bons",
    titre: "Bons de caisse",
    entree: "/tresorerie/caisse",
    resume: "Demander de l'argent pour une dépense, le faire approuver, le justifier.",
    sections: [
      {
        ancre: "circuit",
        titre: "Le circuit d'un bon",
        texte: [
          "Un bon se demande avec son motif et son montant. Il s'approuve par une autre personne, puis se décaisse de la caisse choisie. Une avance au personnel se justifie ensuite, ou se rembourse.",
          "Chaque étape prévient la suivante dans la cloche : qui doit approuver, qui doit payer.",
          "Une fois le bon décaissé, son demandeur rapporte la facture ou le reçu : « Déposer la preuve » sur le bon l'archive, scellée, dans le dossier « Factures et reçus » des Archives. Tant qu'elle manque, le bon porte « Preuve attendue » et le demandeur est relancé dans la cloche deux jours après le décaissement, puis tous les trois jours. Il peut toujours demander d'autres bons.",
          "« Afficher » ouvre la pièce dans l'application, prête à imprimer : montant en chiffres et en lettres, circuit du bon, et cases de signature du bénéficiaire, de la comptable et de la PDG, déjà nommées et datées d'après le Personnel.",
          "Les avances au personnel ont les mêmes gestes : « Afficher » ouvre la pièce de l'avance dans l'application, prête à imprimer et à faire signer (montant en lettres, objet, échéance, justifications et remboursements, reste à régulariser, visas nommés et datés). Qui détient le droit « Administrer les avances au personnel » les modifie (caisse, montant, motif, échéance), les annule ou les supprime : la remise et ses régularisations sont contrepassées, datées du jour, et le montant ne descend jamais sous ce qui est déjà justifié ou rendu.",
          "Le demandeur corrige, annule ou supprime son bon tant qu'il n'est pas décaissé ; qui approuve, ou qui détient le droit « Administrer les bons de caisse », touche à tous les bons, même décaissés : l'écriture est alors contrepassée, datée du jour, et l'argent revient en caisse. Administrer n'est pas approuver : un bon approuvé qu'il modifie repasse à l'approbation.",
        ],
        etapes: ["Demander un bon : motif, montant.", "Approbation par un responsable.", "Décaissement, puis justificatif."],
      },
      {
        ancre: "commande-interne",
        titre: "Le bon de commande interne",
        chemin: "/tresorerie/caisse/commandes",
        texte: [
          "Le bon de commande interne chiffre un besoin du personnel : ordinateurs par poste, téléphones, abonnements, fournitures. Chaque ligne porte sa rubrique, sa désignation, sa quantité et son prix unitaire ; le total se calcule seul.",
          "Une remise se saisit sur une ligne (une carte de visite offerte : 100 %) ou sur l'ensemble du bon, en pourcentage ou en francs : choisir « % » ou « F » à côté du champ. Le bon garde toujours un montant à payer.",
          "Il ne s'adresse à aucun fournisseur : c'est le bon de commande standard, dans Achats, qui part chez le fournisseur et se suit jusqu'à la réception.",
          "Comme un bon de caisse, il s'approuve par une autre personne. « Afficher » ouvre la pièce dans l'application, prête à imprimer : lignes par rubrique, sous-totaux, remises, total en lettres, et cases de signature du bénéficiaire, de la comptable et de la PDG, déjà nommées et datées. Les noms viennent du Personnel : le collaborateur en poste de Comptable, celui de PDG.",
          "Le demandeur le modifie, l'annule ou le supprime ; qui approuve, ou qui détient le droit « Administrer les bons de commande internes », le fait pour tous les bons. Administrer n'est pas approuver : un bon approuvé qu'il modifie repasse à l'approbation.",
        ],
        etapes: ["Onglet « Bons de commande internes », puis « Nouveau bon de commande ».", "Saisir l'objet et les lignes, regroupées par rubrique, et la remise s'il y en a une.", "Approbation, puis « Afficher » et impression pour les visas."],
      },
      {
        ancre: "tableau-caisse",
        titre: "Le tableau de caisse",
        chemin: "/tresorerie/caisse/tableau",
        texte: [
          "L'onglet « Tableau de caisse » retrace tout ce qui est entré et sorti d'une caisse sur une période : bons décaissés, avances, justifications et remboursements, mouvements, virements, arrêtés. Rien ne s'y saisit : il se lit dans la comptabilité.",
          "Les opérations sont regroupées par jour : solde d'ouverture, chaque opération avec sa pièce, le total du jour et le solde du soir. En bas, les totaux des entrées et des sorties et le solde final, en chiffres et en lettres.",
          "La feuille s'imprime telle quelle, avec les cases de visa du caissier (le responsable de la caisse), de la comptable et de la PDG.",
          "Il s'ouvre à qui consulte la trésorerie ou tient une caisse.",
        ],
        etapes: ["Onglet « Tableau de caisse ».", "Choisir la caisse et la période, puis « Afficher ».", "« Imprimer » pour les visas."],
      },
    ],
    quiz: [
      {
        cle: "bons-commande-interne",
        question: "Où se fait la commande adressée à un fournisseur ?",
        choix: ["Dans le bon de commande interne", "Dans Achats, par le bon de commande standard", "Dans un bon de caisse"],
        bonne: 1,
        explication: "Le bon de commande interne exprime un besoin du personnel ; la commande au fournisseur se passe dans Achats.",
      },
      {
        cle: "bons-approbation",
        question: "Qui approuve votre bon de caisse ?",
        choix: ["Vous-même", "Une autre personne, qui en a le droit", "Le caissier qui paie"],
        bonne: 1,
        explication: "Celui qui demande n'approuve pas : la règle vaut pour toutes les dépenses.",
      },
    ],
  },

  // ------------------------------------------------- documents et archives
  {
    cle: "documents",
    titre: "Fichiers",
    entree: "/documents",
    resume: "Pièces jointes aux fiches et échéances de validité.",
    sections: [
      {
        ancre: "documents",
        titre: "Documents",
        chemin: "/documents",
        texte: ["Un document se rattache à une fiche (collaborateur, véhicule, client…) et peut porter une date d'expiration : il s'annonce avant d'expirer. Les fichiers ne s'ouvrent que par un lien valable quelques minutes."],
      },
    ],
    quiz: [],
  },
  {
    cle: "signatures",
    titre: "Signatures",
    entree: "/documents/signatures",
    resume: "Faire signer un PDF à l'écran, en interne ou par un prestataire, et garder la preuve.",
    sections: [
      {
        ancre: "faire-signer",
        titre: "Faire signer un document",
        chemin: "/documents/signatures",
        texte: [
          "« Faire signer un document » demande un PDF ou une photo. Ajoutez ensuite les signataires : un collaborateur signe depuis son compte, un extérieur (prestataire, client) depuis un lien personnel, sans compte.",
          "Choisissez l'ordre (l'un après l'autre, ou tous ensemble), la date limite et la relance automatique. Puis posez sur la page la zone de signature de chacun ; paraphe, date, nom et mention sont facultatifs.",
          "Un extérieur se prévient par e-mail ou WhatsApp. Si l'envoi automatique n'est pas branché, sa fiche propose « Envoyer par WhatsApp », « Copier le lien » et « Faire signer sur cet appareil ». Son code de sécurité se donne de vive voix, jamais avec le lien.",
        ],
      },
      {
        ancre: "signer",
        titre: "Signer",
        chemin: "/a-signer",
        texte: [
          "Un document à signer s'annonce dans la cloche et reste dans « À signer », au menu de votre compte. Lisez-le, touchez la zone, signez au doigt, puis validez. Votre signature peut être gardée pour la fois suivante ; vous seul pouvez l'utiliser.",
          "Vous pouvez refuser de signer, en disant pourquoi : la demande s'arrête pour tous.",
          "Quand tous ont signé, le PDF signé porte un certificat (dates, adresses, appareils) et s'archive chez le demandeur, rubrique « Documents signés ».",
        ],
      },
    ],
    quiz: [
      {
        cle: "signatures-code",
        question: "Comment donner son code de sécurité à un prestataire ?",
        choix: ["De vive voix", "Dans le même message que le lien", "Il le choisit lui-même"],
        bonne: 0,
        explication: "Le lien peut être lu par un autre ; le code dit de vive voix prouve que c'est bien lui.",
      },
    ],
  },
  {
    cle: "documents-signes",
    titre: "Documents signés",
    entree: "/signatures",
    resume: "Signer les fiches de l'application à l'écran, et retrouver tout ce qui a été signé.",
    sections: [
      {
        ancre: "signer-une-fiche",
        titre: "Signer une fiche",
        chemin: "/a-signer",
        texte: [
          "Bon de caisse, bon de commande, avance, congé, permission, évaluation, contrat, bulletin, rapport, fiche de chantier… : toute fiche qui s'imprime avec une case de signature se signe aussi à l'écran. Ouvrez-la : au-dessus de la feuille, vous voyez qui a signé, qui manque, et votre bouton « Signer ».",
          "On signe dans l'ordre de la hiérarchie : votre tour vient quand la case précédente est signée, et la cloche vous prévient. « À signer », au menu de votre compte, réunit les fiches qui vous attendent.",
          "Une personne présente sans compte signe sur votre appareil avec « Faire signer ici ». Si la fiche est corrigée ensuite, sa signature tombe et se redemande. Imprimer et signer à la main reste possible à tout moment.",
        ],
      },
      {
        ancre: "registre-signatures",
        titre: "Le registre et les circuits",
        chemin: "/signatures",
        texte: [
          "Le registre réunit les fiches, les documents déposés et les procès-verbaux signés, avec chaque signataire et l'heure. Cherchez par numéro, objet ou nom, choisissez une période, puis « Imprimer le registre ». Sans le droit de tenir le registre, vous y voyez ce que vous avez signé ou fait signer.",
          "La direction règle dans « Circuits de signature » qui signe chaque fiche et dans quel ordre. Le responsable hiérarchique vient de l'organigramme du Personnel.",
        ],
      },
    ],
    quiz: [
      {
        cle: "documents-signes-corrige",
        question: "Un bon déjà signé change de montant. Que devient la signature ?",
        choix: ["Elle reste valable", "Elle tombe : il faut signer de nouveau", "Le bon est annulé"],
        bonne: 1,
        explication: "On signe ce qu'on a lu : la fiche corrigée se signe à nouveau, et le registre garde la trace de la première signature.",
      },
    ],
  },
  {
    cle: "courrier",
    titre: "Courrier et colis",
    entree: "/courrier",
    resume: "Le registre unique des plis arrivés et partis, l'imputation, les décharges.",
    sections: [
      {
        ancre: "registre",
        titre: "Enregistrer un pli",
        chemin: "/courrier",
        texte: [
          "Chaque pli arrivé reçoit son numéro CA-AAAA-NNNNN, chaque pli parti CD-AAAA-NNNNN : un seul registre pour toute l'entreprise. Enregistrez l'expéditeur (ou le destinataire), l'objet, la nature et le canal, puis scannez le pli par la caméra ou joignez le PDF.",
          "Un pli confidentiel ne montre son objet et son scan qu'à la direction et à son destinataire. L'étiquette QR se colle sur le colis : son scan ouvre la fiche.",
        ],
      },
      {
        ancre: "imputer",
        titre: "Imputer",
        chemin: "/courrier/a-imputer",
        texte: ["La direction est prévenue de chaque arrivée. Elle impute le courrier à une personne, avec un service, des instructions et une date de réponse attendue ; la personne en est prévenue dans la cloche. Un courrier non traité à sa date est relancé chaque jour, à elle et à la direction."],
      },
      {
        ancre: "depart",
        titre: "Les départs",
        texte: ["Un pli au départ s'expédie (transporteur, numéro de suivi), puis se remet contre décharge : le nom de qui l'a reçu, et la photo de la décharge signée."],
      },
    ],
    quiz: [
      {
        cle: "courrier-numero",
        question: "Quel numéro reçoit un courrier ARRIVÉ ?",
        choix: ["CD-AAAA-NNNNN", "CA-AAAA-NNNNN", "Le numéro de l'expéditeur"],
        bonne: 1,
        explication: "CA pour l'arrivée, CD pour le départ : un registre unique, numéroté sans trou.",
      },
      {
        cle: "courrier-imputation",
        question: "Qui impute un courrier arrivé ?",
        choix: ["Le secrétariat qui l'enregistre", "La direction", "Le premier qui l'ouvre"],
        bonne: 1,
        explication: "Le secrétariat enregistre, la direction impute, avec instructions et délai de réponse.",
      },
    ],
  },
  {
    cle: "mon-courrier",
    titre: "Mon courrier",
    entree: "/courrier/mon-courrier",
    resume: "Le courrier qui vous est imputé : accuser réception, répondre, classer.",
    sections: [
      {
        ancre: "recevoir",
        titre: "Recevoir et traiter",
        chemin: "/courrier/mon-courrier",
        texte: [
          "Quand la direction vous impute un courrier, la cloche vous prévient. Ouvrez-le, lisez ses instructions et son scan, puis « Accuser réception ».",
          "Une fois la réponse partie, « Marquer traité » en choisissant le pli de réponse, ou classez-le avec une note. Passé la date de réponse attendue, vous êtes relancé chaque jour.",
        ],
        etapes: ["Ouvrir le courrier depuis la cloche ou « Mon courrier ».", "Accuser réception.", "Répondre, puis marquer traité."],
      },
    ],
    quiz: [
      {
        cle: "mon-courrier-retard",
        question: "Un courrier imputé dépasse sa date de réponse. Que se passe-t-il ?",
        choix: ["Rien", "Une relance chaque jour, à vous et à la direction", "Il est réimputé automatiquement"],
        bonne: 1,
        explication: "La relance part une fois par jour tant que le courrier n'est pas traité.",
      },
    ],
  },
  {
    cle: "transmissions",
    titre: "Transmissions",
    entree: "/transmissions",
    resume: "Bordereaux de transmission : entre services, vers une entreprise, ou attendus d'elle.",
    sections: [
      {
        ancre: "bordereau",
        titre: "Établir un bordereau",
        chemin: "/transmissions",
        texte: [
          "Un bordereau (BT-AAAA-NNNNN) liste les pièces transmises — désignation, référence, indice de révision pour un plan, nombre d'exemplaires, original ou copie — avec sa mention : pour attribution, avis, signature, visa, information…",
          "Interne : le destinataire est prévenu, accuse réception, puis rend son retour. Vers une entreprise : posez la date limite, enregistrez l'envoi et la décharge signée, puis son retour (bon pour exécution, visé avec observations, refusé). D'une entreprise : notez ce qu'elle doit nous remettre et avant quand ; vous êtes relancé si rien n'arrive.",
        ],
        etapes: ["Choisir l'onglet : interne, à une entreprise, d'une entreprise.", "Lister les pièces et la mention.", "Imprimer le bordereau, le faire signer, joindre la décharge."],
      },
    ],
    quiz: [
      {
        cle: "transmissions-retard",
        question: "Une entreprise devait nous remettre une attestation avant hier et rien n'est arrivé. Que fait Maria Suite ?",
        choix: ["Rien", "Elle relance chaque jour la personne qui suit le bordereau", "Elle écrit à l'entreprise"],
        bonne: 1,
        explication: "Une transmission attendue en retard est relancée au responsable, une fois par jour.",
      },
    ],
  },
  {
    cle: "mes-transmissions",
    titre: "Mes transmissions",
    entree: "/transmissions/recues",
    resume: "Les pièces que vos collègues vous transmettent.",
    sections: [
      {
        ancre: "recevoir",
        titre: "Recevoir et rendre",
        chemin: "/transmissions/recues",
        texte: ["Un collègue vous transmet un dossier : la cloche vous prévient. Ouvrez le bordereau, accusez réception — l'émetteur le voit —, puis rendez votre retour : avis, signature, observations."],
      },
    ],
    quiz: [],
  },
  {
    cle: "courriers",
    titre: "Courriers",
    entree: "/courriers",
    resume: "Écrire ou importer un courrier sur papier à en-tête, l'imprimer, l'envoyer, l'imputer à un département.",
    sections: [
      {
        ancre: "ecrire",
        titre: "Écrire un courrier",
        chemin: "/courriers/nouveau",
        texte: [
          "« Écrire un courrier » : destinataire, objet, corps. Le logo, les coordonnées et les mentions légales de l'entreprise se posent d'eux-mêmes ; l'aperçu montre la feuille telle qu'elle s'imprimera. Le numéro s'attribue à l'enregistrement.",
          "« Mise en forme du texte » change la police et la taille : A− et A+ par demi-point, ou une taille choisie dans la liste. L'en-tête et le pied de page gardent la charte.",
          "« Confidentiel » réserve la lecture à vous, au signataire, aux destinataires et au propriétaire de l'entreprise.",
        ],
      },
      {
        ancre: "importer",
        titre: "Importer une photo, un Word ou un PDF",
        chemin: "/courriers/importer",
        texte: [
          "Choisissez le fichier, ou photographiez la lettre depuis le téléphone : le texte est récupéré et rangé dans le modèle (date, destinataire, objet, corps, signataire). La lecture se fait sur votre appareil. Le fichier d'origine reste joint au courrier.",
          "Relisez toujours, surtout les noms et les chiffres d'une photo. « Lignes laissées de côté » montre ce qui n'a pas trouvé sa place, souvent l'ancien en-tête. Un texte manuscrit et un ancien fichier .doc ne se lisent pas.",
        ],
      },
      {
        ancre: "transmettre",
        titre: "Imprimer, envoyer ou imputer",
        chemin: "/courriers",
        texte: [
          "Depuis la fiche du courrier : « Imprimer » sort la feuille ; « Envoyer » adresse un lien par e-mail ou WhatsApp ; « Imputer » le transmet à un ou plusieurs départements, avec des instructions, une date de réponse et une priorité.",
          "Une fois transmis, un courrier ne se modifie plus. Une imputation que personne n'a encore reçue se reprend. La cloche vous prévient à l'accusé de réception et à la réponse.",
        ],
        etapes: ["Ouvrir le courrier.", "« Imputer », puis cocher les départements.", "Suivre l'accusé de réception et la réponse dans « Suivi »."],
      },
      {
        ancre: "repondre",
        titre: "Répondre pour son département",
        chemin: "/courriers/recus",
        texte: [
          "« Reçus » réunit les courriers imputés à VOTRE département, celui de votre fiche au Personnel. Accusez réception, puis « Répondre » en quelques mots, ou « Répondre par courrier » pour une lettre à remettre une fois relue et signée. Un courrier arrivé par erreur se réoriente vers le bon département.",
        ],
      },
    ],
    quiz: [
      {
        cle: "courriers-imputer",
        question: "Votre lettre concerne la comptabilité et la logistique. Que faites-vous ?",
        choix: ["Deux courriers, un par département", "Un seul courrier, imputé aux deux départements", "Une impression à déposer dans chaque bureau"],
        bonne: 1,
        explication: "Un courrier s'impute à plusieurs départements ; chacun accuse réception et répond de son côté.",
      },
    ],
  },
  {
    cle: "magasin",
    titre: "Magasins de chantier",
    entree: "/magasin",
    resume: "Ce qui entre et ce qui sort de chaque chantier, avec l'accord du responsable.",
    sections: [
      {
        ancre: "bons",
        titre: "Établir un bon d'entrée ou de sortie",
        chemin: "/magasin/bons",
        texte: [
          "Tout ce qui entre au magasin d'un chantier fait l'objet d'un bon d'entrée, tout ce qui en sort d'un bon de sortie. Le premier bon, « Stock de départ ou surplus d'inventaire », enregistre ce qui est déjà sur place.",
          "Un matériau se consomme : ciment, fer, sable. Un matériel se prête et revient : bétonnière, brouette, échafaudage. Un article qui n'existe pas encore se crée directement depuis un bon d'entrée.",
          "Sans réseau, remplissez une « fiche vierge » à la main et recopiez-la plus tard, à sa date.",
        ],
        etapes: ["« Bon d'entrée » ou « Bon de sortie ».", "Choisir le magasin, puis un ou plusieurs articles avec leur quantité.", "« Envoyer à l'acceptation »."],
      },
      {
        ancre: "accepter",
        titre: "Accepter un bon",
        texte: [
          "Le chef de projet ou le conducteur de travaux reçoit le bon dans la cloche et le retrouve dans « Bons ». Il recompte, corrige une quantité en disant pourquoi, puis accepte ou refuse. Le stock ne bouge qu'à l'acceptation, et personne n'accepte son propre bon.",
          "Un envoi vers un autre site crée là-bas un bon d'arrivée : le magasinier qui reçoit l'accepte. S'il le refuse, la marchandise revient au stock du site de départ.",
        ],
      },
      {
        ancre: "stock",
        titre: "Suivre le stock",
        chemin: "/magasin/stock",
        texte: ["Pour chaque site : entré, sorti, reste. « Régler » fixe la quantité à partir de laquelle un article est signalé. « Entrée oubliée ? » veut dire qu'il est sorti plus que ce qui est entré : il manque un bon d'entrée."],
      },
      {
        ancre: "materiel",
        titre: "Matériel prêté",
        chemin: "/magasin/materiel",
        texte: ["Chaque matériel sorti reste affiché avec la personne qui le détient, jusqu'à son retour. « Enregistrer le retour » ouvre un bon d'entrée déjà rempli : il reste à dire dans quel état il revient."],
      },
      {
        ancre: "sites",
        titre: "Sites et magasiniers",
        chemin: "/magasin/sites",
        texte: ["Un projet peut se dérouler sur plusieurs sites, et chaque site a un ou plusieurs magasiniers. Un magasinier peut aussi tenir plusieurs sites. Le chef de projet ouvre le site et y affecte le magasinier, qui ne voit que les siens. Le tableau « Qui peut faire quoi » résume les accès."],
      },
    ],
    quiz: [
      {
        cle: "magasin-acceptation",
        question: "Vous venez d'établir un bon de sortie de 20 sacs de ciment. Quand le stock baisse-t-il ?",
        choix: ["Dès l'envoi du bon", "Quand le responsable du chantier accepte le bon", "À la fin du mois"],
        bonne: 1,
        explication: "Le stock ne bouge qu'à l'acceptation, donnée par une autre personne que l'auteur du bon.",
      },
    ],
  },
  {
    cle: "support",
    titre: "Support",
    entree: "/support",
    resume: "Donner votre avis sur l'application, proposer une idée ou signaler un problème.",
    sections: [
      {
        ancre: "ecrire",
        titre: "Écrire au support",
        chemin: "/support",
        texte: [
          "Un écran qui bloque, un calcul étonnant, une fonction qui manque, un avis : écrivez-le avec l'écran concerné. Chaque retour reçoit un numéro, et la cloche vous prévient de la réponse.",
          "Le support ne concerne que l'application. Pour du matériel ou des fournitures, passez par « Expression de besoins ».",
        ],
        etapes: ["« Donner mon avis ».", "Choisir problème, idée, avis ou question, et l'écran concerné.", "« Envoyer », puis suivre la réponse au même endroit."],
      },
    ],
    quiz: [
      {
        cle: "support-ou-besoin",
        question: "Un écran de l'application affiche une erreur. Où le signaler ?",
        choix: ["Dans Support", "Dans Expression de besoins", "Dans Courriers"],
        bonne: 0,
        explication: "Support reçoit tout ce qui touche à l'application ; Expression de besoins sert au matériel et aux services.",
      },
    ],
  },
  {
    cle: "besoins",
    titre: "Expression de besoins",
    entree: "/besoins",
    resume: "Demander ce qu'il vous faut : chaque besoin part au département concerné.",
    sections: [
      {
        ancre: "demander",
        titre: "Demander ce qu'il vous faut",
        chemin: "/besoins",
        texte: [
          "Un seul formulaire suffit pour plusieurs besoins : une ligne par besoin, avec le département concerné, la quantité, l'urgence et la raison. À l'envoi, chaque département reçoit dans la cloche les lignes qui le regardent.",
          "Vous suivez chaque ligne : en attente, acceptée, refusée avec son motif, fournie. La cloche vous prévient à chaque réponse, et quand tous les départements ont répondu. Une ligne encore en attente s'annule.",
        ],
        etapes: ["« Exprimer un besoin ».", "Une ligne par besoin, en choisissant le département.", "« Envoyer », puis suivre les réponses."],
      },
      {
        ancre: "traiter",
        titre: "Répondre pour son département",
        chemin: "/besoins/a-traiter",
        texte: [
          "« À traiter » réunit les besoins adressés à VOTRE département, celui de votre fiche au Personnel. Acceptez, refusez en disant pourquoi, ou marquez « Fourni » à la remise. Un besoin arrivé chez vous par erreur se réoriente vers le bon département.",
          "Accepter un besoin n'engage pas d'argent : l'achat passe toujours par un bon de caisse, une commande interne ou les Achats. On ne répond pas à sa propre demande.",
        ],
      },
    ],
    quiz: [
      {
        cle: "besoins-departements",
        question: "Il vous faut un ordinateur et des ramettes de papier, qui relèvent de deux départements. Que faites-vous ?",
        choix: ["Deux formulaires, un par département", "Un seul formulaire, avec le département sur chaque ligne", "Un message au gérant"],
        bonne: 1,
        explication: "Chaque ligne part d'elle-même au département choisi ; un seul formulaire suffit.",
      },
    ],
  },
  {
    cle: "ordres-mission",
    titre: "Ordres de mission",
    entree: "/ordres-mission",
    resume: "Demander un déplacement : le département émet, l'assistant(e) ou la direction révise, la direction valide, la comptabilité paie.",
    sections: [
      {
        ancre: "emettre",
        titre: "Émettre un ordre de mission",
        chemin: "/ordres-mission",
        texte: [
          "Tout déplacement professionnel hors de la commune du lieu de travail demande un ordre de mission. Il dit qui part, où, quand, pourquoi, par quel moyen, et ce que le déplacement coûte : perdiem par jour, départ et retour compris, et frais prévus. Le premier missionnaire est le chef de mission.",
          "Seuls les départements ouverts par la direction émettent. Si le vôtre ne l'est pas, vous voyez seulement les ordres qui vous envoient en déplacement.",
          "Au retour, un rapport écrit est remis au supérieur direct dans les cinq jours ouvrables.",
        ],
        etapes: ["« Nouvel ordre de mission ».", "Remplir la mission, les missionnaires et les frais.", "« Soumettre », puis suivre les étapes dans la cloche."],
      },
      {
        ancre: "circuit",
        titre: "Réviser, valider, mettre en paiement",
        chemin: "/ordres-mission",
        texte: [
          "L'assistant(e) ou la direction révise : corriger directement, marquer « Révisé », ou renvoyer au département avec un motif. La direction valide ensuite ; elle peut aussi valider sans attendre la révision. Personne ne révise ni ne valide sa propre demande ou son propre déplacement, sauf la direction.",
          "L'ordre validé s'imprime sur papier à en-tête et part à la comptabilité. « Mettre en paiement » ouvre un perdiem à payer par missionnaire et un bon de caisse déjà approuvé pour les frais.",
        ],
      },
    ],
    quiz: [
      {
        cle: "ordres-mission-circuit",
        question: "Votre ordre de mission vient d'être révisé par l'assistant(e). Que manque-t-il avant le paiement ?",
        choix: ["Rien, la comptabilité peut payer", "La validation de la direction", "Un nouvel envoi par le département"],
        bonne: 1,
        explication: "La direction valide après la révision ; la comptabilité ne paie qu'un ordre validé.",
      },
    ],
  },
  {
    cle: "dossiers-archives",
    titre: "Dossiers d'archives",
    entree: "/archives/dossiers",
    resume: "Les dossiers d'archives partagés.",
    sections: [
      {
        ancre: "dossiers",
        titre: "Dossiers partagés",
        texte: [
          "Un dossier rassemble les archives d'un même sujet. Chaque dépôt est intègre (empreinte) et chaque ouverture est tracée au journal des accès.",
          "Dans un dossier, « Nouveau sous-dossier » range plus finement, jusqu'à quatre niveaux. Un sous-dossier « comme le dossier parent » est vu par ceux qui voient son parent ; sinon on choisit ses membres, parmi ceux qui voient le parent. Un dossier qui contient des sous-dossiers ne se supprime pas.",
          "Deux sous-dossiers se remplissent tout seuls. « Bons de caisse » réunit tous les bons de caisse faits dans l'application. « Factures et reçus des bons de caisse » reçoit la preuve de chaque décaissement, rattachée à son bon, et liste les bons décaissés qui en attendent encore.",
        ],
      },
    ],
    quiz: [],
  },

  // -------------------------------------------------------------- sécurité
  {
    cle: "cameras",
    titre: "Caméras",
    entree: "/securite",
    resume: "Le mur d'images des sites surveillés.",
    sections: [
      {
        ancre: "mur",
        titre: "Mur d'images",
        texte: ["Les caméras de chaque site s'affichent en direct. Chaque visionnage est autorisé par Maria Suite et inscrit au journal."],
      },
    ],
    quiz: [],
  },
  {
    cle: "visiteurs",
    titre: "Visiteurs",
    entree: "/visiteurs",
    resume: "Annoncer un rendez-vous ; à l'accueil, enregistrer arrivées et sorties, relever la pièce d'identité, imprimer le badge.",
    sections: [
      {
        ancre: "annoncer",
        titre: "Annoncer un rendez-vous",
        chemin: "/visiteurs/rendez-vous",
        texte: [
          "Vous attendez quelqu'un ? Dans « Rendez-vous », « Annoncer un visiteur » : le point d'accueil, le jour, l'heure, son nom et son téléphone. L'accueil le voit dans ses attendus du jour, et le visiteur reçoit par WhatsApp un lien vers son QR d'entrée.",
          "Quand il arrive, vous êtes prévenu dans la cloche. Un rendez-vous qui ne tient plus s'annule de la liste.",
        ],
      },
      {
        ancre: "arrivee",
        titre: "Enregistrer une arrivée",
        chemin: "/visiteurs",
        texte: [
          "Chaque point d'accueil — siège, chantier, site minier — tient son registre. « Enregistrer une arrivée » demande le nom, le motif, la personne visitée et la pièce d'identité : son type et son numéro. Aucune photo n'est prise, ni de la pièce, ni du visiteur.",
          "La personne visitée est prévenue dans la cloche. Le badge s'imprime avec un QR : à la sortie, le scan du QR ouvre la fiche, et un bouton enregistre la sortie.",
        ],
        etapes: ["Enregistrer une arrivée : identité, motif, personne visitée.", "Relever le type et le numéro de la pièce.", "Imprimer le badge, le remettre au visiteur.", "À la sortie : scanner le badge, « Sortie »."],
      },
      {
        ancre: "attendus",
        titre: "Les visiteurs attendus",
        texte: ["Un rendez-vous annoncé par un collègue apparaît dans « Attendus aujourd'hui ». Le visiteur présente le QR reçu par WhatsApp : son scan ouvre sa fiche, prête pour l'arrivée ; il ne reste qu'à relever sa pièce."],
      },
      {
        ancre: "presents",
        titre: "Présents et registre",
        chemin: "/visiteurs/presents",
        texte: [
          "« Présents » liste qui est sur place, accueil par accueil, avec une case à cocher : c'est la liste d'appel en cas d'évacuation, à imprimer d'un geste.",
          "Le registre se consulte par période et se fouille par nom, numéro ou pièce. « Imprimer ou enregistrer en PDF » le sort sur papier à en-tête, avec la période et la recherche affichées. Il garde le numéro de la pièce, jamais de photo.",
        ],
      },
    ],
    quiz: [
      {
        cle: "visiteurs-photos",
        question: "Que relève-t-on de la pièce d'identité d'un visiteur ?",
        choix: ["Une photo recto et verso", "Son type et son numéro, sans photo", "Rien du tout"],
        bonne: 1,
        explication: "Données personnelles : le numéro de la pièce suffit, aucune photo de la pièce ni du visiteur n'est prise.",
      },
      {
        cle: "visiteurs-evacuation",
        question: "Une alarme incendie se déclenche. Où trouver la liste des visiteurs à faire sortir ?",
        choix: ["Dans le registre du mois", "Dans « Présents », imprimable", "Dans la messagerie"],
        bonne: 1,
        explication: "« Présents » donne, à l'instant, qui est sur place, accueil par accueil.",
      },
      {
        cle: "mes-visiteurs-qr",
        question: "Comment votre visiteur reçoit-il son QR d'entrée ?",
        choix: ["Il le demande à l'accueil", "Par WhatsApp, quand vous annoncez le rendez-vous", "Par courrier"],
        bonne: 1,
        explication: "Annoncer le rendez-vous envoie au visiteur un lien vers son QR d'entrée.",
      },
    ],
  },
  {
    cle: "marches",
    titre: "Marchés et conventions",
    entree: "/marches",
    resume: "Appels d'offres, consultations de fournisseurs et conventions.",
    sections: [
      {
        ancre: "soumissions",
        titre: "Soumissions",
        chemin: "/marches",
        texte: ["Une soumission à un appel d'offres porte son dossier administratif à cocher et sa date limite, annoncée à l'avance."],
      },
      {
        ancre: "conventions",
        titre: "Consultations et conventions",
        chemin: "/marches/conventions",
        texte: ["Une consultation de fournisseurs note les offres sur le prix et la technique avant d'attribuer. Une convention suit son préavis, sa reconduction tacite, ses avenants et sa résiliation."],
      },
    ],
    quiz: [],
  },

  // ---------------------------------------------------- pilotage, admin
  {
    cle: "rapports",
    titre: "Rapports",
    entree: "/rapports",
    resume: "Chaque module en chiffres, imprimable et exportable vers Excel.",
    sections: [
      {
        ancre: "rapports",
        titre: "Lire et exporter",
        texte: ["Les rapports ne montrent que les modules qui vous sont ouverts. Chacun s'imprime ou s'exporte en CSV pour Excel."],
      },
    ],
    quiz: [],
  },
  {
    cle: "journal",
    titre: "Journal d'activité",
    entree: "/journal",
    resume: "Qui a fait quoi, et quand.",
    sections: [
      {
        ancre: "journal",
        titre: "La trace de chaque geste",
        texte: ["Connexions, émissions, approbations, modifications : chaque geste qui compte laisse une trace, avec son auteur, l'heure, l'adresse et l'appareil.", "La direction lit le journal de toute l'entreprise. L'assistant(e) de la PDG y lit celui de son équipe, d'après l'organigramme : connexions, déconnexions et gestes de chacun, sans le détail des modifications."],
      },
    ],
    quiz: [],
  },
  {
    cle: "utilisateurs",
    titre: "Utilisateurs, rôles et modules",
    entree: "/membres",
    resume: "Inviter, attribuer un rôle, composer un rôle, ouvrir ou couper un module, masquer des écrans à une personne.",
    sections: [
      {
        ancre: "inviter",
        titre: "Inviter un utilisateur",
        chemin: "/membres",
        texte: ["Seules les adresses @maria-groupe.com peuvent recevoir un compte. L'invité reçoit un mot de passe provisoire, à changer à sa première connexion, et le rôle qu'on lui attribue."],
      },
      {
        ancre: "roles",
        titre: "Rôles et modules",
        chemin: "/membres/roles",
        texte: [
          "Un rôle préréglé (gérant, comptable, secrétaire…) vient de Maria Suite ; un rôle composé choisit ses droits case par case. On n'accorde que les droits que l'on détient soi-même.",
          "Chaque poste du personnel (architecte, gardien, PDG…) est aussi un rôle, rangé sous « Postes » dans la liste : un rôle composé à son nom, avec les droits du compte de base et ceux de son métier, qui se modifient ici. Un poste qui est déjà un rôle préréglé (comptable, commercial…) y renvoie sans doublon.",
          "« Pouvoirs de dépense », au bas de l'écran, fixe jusqu'à quel montant chaque rôle approuve seul une dépense de projet, un bon de caisse ou un bon de commande interne. Au-delà, l'approbation est refusée et la demande attend le propriétaire ou un rôle au plafond plus élevé. Seul le propriétaire fixe ces plafonds, et il n'en a pas lui-même.",
          "L'onglet Modules ouvre ou coupe un module pour toute l'entreprise : coupé, il disparaît du menu et du guide.",
        ],
      },
      {
        ancre: "menu",
        titre: "Masquer des écrans à une personne",
        texte: [
          "Ouvrez un utilisateur dans la liste : la section « Menu » reprend chaque entrée du menu, une à une (Caméras, Visiteurs, Perdiem, Enquêtes, Mon courrier, Mon terrain…). Un interrupteur la montre ou la masque pour ce seul compte, sans toucher à son rôle.",
          "Masquée, l'entrée disparaît de son menu, de son accueil et de sa recherche, et sa page ne s'ouvre plus, même par son adresse. Masquer retire, n'accorde jamais. Les écrans d'administration ne se masquent pas, et le propriétaire voit toujours tout.",
        ],
      },
    ],
    quiz: [
      {
        cle: "membres-adresse",
        question: "Quelles adresses peuvent recevoir un compte Maria Suite ?",
        choix: ["Toute adresse e-mail", "Les adresses @maria-groupe.com", "Les adresses Gmail des collaborateurs"],
        bonne: 1,
        explication: "La plateforme n'admet que le domaine de l'entreprise (et l'adresse du super administrateur).",
      },
    ],
  },
  {
    cle: "donnees",
    titre: "Données",
    entree: "/donnees",
    resume: "Toutes les lignes de tous les modules : voir, modifier, désactiver, supprimer. Réservé au propriétaire.",
    sections: [
      {
        ancre: "tables",
        titre: "Toutes les tables, par module",
        chemin: "/donnees",
        texte: [
          "La console range chaque table de l'entreprise sous son module, avec son nombre de lignes. Une table ouvre ses lignes, les plus récentes d'abord ; la recherche porte sur leur texte.",
          "Une ligne montre tous ses champs. Un champ qui désigne une autre ligne y mène d'un clic, et « Utilisée par » liste les lignes qui la désignent.",
        ],
      },
      {
        ancre: "gestes",
        titre: "Modifier, désactiver, supprimer",
        texte: [
          "Modifier change les champs saisis ; l'identifiant, le numéro, l'entreprise et les dates de suivi ne se touchent pas. Désactiver retire une fiche des listes de son module sans l'effacer.",
          "Supprimer met la ligne à la corbeille, d'où elle se restaure. Une ligne de la corbeille sans numéro et que plus rien ne désigne peut être effacée définitivement.",
          "Une ligne comptabilisée ou une pièce numérotée figée (facture émise, bon décaissé) reste en lecture seule : elle se corrige dans son module, par avoir ou contre-passation. Chaque geste est inscrit au journal d'activité.",
        ],
      },
    ],
    quiz: [],
  },
  {
    cle: "bilan",
    titre: "Bilan",
    entree: "/bilan",
    resume: "L'entreprise d'un seul regard, comparée au point précédent. Pour la PDG et ses associés.",
    sections: [
      {
        ancre: "lire",
        titre: "Lire le bilan général",
        chemin: "/bilan",
        texte: [
          "Choisissez l'exercice, puis l'année entière, un semestre ou un trimestre. Chaque chiffre est comparé au point précédent : la même période un an avant, ou la période juste avant. Une période en cours se compare au même nombre de jours.",
          "Une évolution en vert est une bonne nouvelle, en rouge une mauvaise : moins de créances est en vert. Un chiffre qui informe sans se juger, comme l'effectif, reste en gris.",
          "« Point précédent incomplet » veut dire que l'application n'a pas toutes les données de cette période : aucun écart n'est alors calculé.",
        ],
      },
      {
        ancre: "reference",
        titre: "Saisir les chiffres d'un exercice passé",
        texte: [
          "Quand l'application ne porte pas l'année précédente en entier, un lien permet d'en saisir les totaux. Laissez vide ce que vous ignorez. Ces chiffres sont marqués d'un astérisque et ne touchent à aucune écriture.",
          "La saisie demande aussi le droit d'enregistrer des écritures comptables : un associé lit le bilan, il ne le modifie pas.",
        ],
      },
      {
        ancre: "acces",
        titre: "Choisir qui voit le bilan",
        chemin: "/bilan/acces",
        texte: [
          "D'office, le bilan s'ouvre à la PDG, à ses associés et à l'administrateur. « Qui voit le bilan » montre à la PDG tous les comptes actifs : elle ouvre ou ferme le module à chacun, administrateur compris.",
          "Un associé reçoit son compte dans Utilisateurs, « Nouveau compte », « Un associé, sans fiche au personnel » : il ne compte pas dans l'effectif.",
        ],
      },
      {
        ancre: "imprimer",
        titre: "Imprimer pour une réunion",
        texte: ["« Imprimer ou enregistrer en PDF » donne le bilan sur papier à en-tête, montants au franc près. L'actif et le passif restent dans Comptabilité, États financiers."],
      },
    ],
    quiz: [],
  },
  {
    cle: "audit",
    titre: "Audit interne",
    entree: "/audit",
    resume: "Ce qu'un contrôle des impôts, de la CNPS ou de l'inspection du travail relèverait, et qui le corrige.",
    sections: [
      {
        ancre: "constats",
        titre: "Lire les constats",
        chemin: "/audit",
        texte: [
          "L'application relit ses propres pièces : déclarations en retard, paiements en espèces au-dessus du plafond, bons sans facture, salariés sans numéro CNPS, caisse négative, comptes de personnes parties. Personne ne coche ces contrôles.",
          "Ouvrez un constat : il dit le risque, ce qu'il faut faire, le texte de loi quand il y en a un, et chaque élément concerné. « Corriger » mène à l'écran où l'élément se règle ; il quitte la liste de lui-même une fois réglé.",
          "« Non contrôlé » et « Rien à contrôler » ne veulent pas dire conforme : l'application n'a pas pu juger, ou n'a encore aucune donnée.",
        ],
      },
      {
        ancre: "justifier",
        titre: "Justifier un élément normal",
        texte: ["Un élément relevé peut être normal : une paie faite avant l'arrivée de l'application, une dépense approuvée par le seul dirigeant. « Justifier » le retire de la liste avec une explication, qui reste au rapport avec votre nom. Une vraie erreur se corrige, elle ne se justifie pas."],
      },
      {
        ancre: "verifier",
        titre: "Vérifier sur place",
        chemin: "/audit/declarations",
        texte: ["Affichages, registre d'employeur, extincteurs, patente payée : l'application ne peut pas les voir. Allez voir, puis répondez conforme, non conforme ou sans objet. Chaque réponse porte votre nom et se redemande après quelques mois."],
      },
      {
        ancre: "corrections",
        titre: "Confier une correction",
        chemin: "/audit/corrections",
        texte: [
          "Depuis un constat, « Confier une correction » désigne une personne et une date. Elle est prévenue, puis rappelée si la date passe. Elle ne voit que ses corrections, pas l'audit.",
          "Quand elle répond « C'est fait », l'application relit les pièces : si le problème est toujours là, la correction s'affiche « Faite, mais le problème persiste ».",
        ],
      },
      {
        ancre: "arreter",
        titre: "Arrêter et imprimer un audit",
        chemin: "/audit/historique",
        texte: ["« Arrêter l'audit » fige l'état du jour sous un numéro. Le rapport s'imprime sur papier à en-tête, et l'audit suivant montre ce qui est réglé et ce qui est nouveau."],
      },
      {
        ancre: "acces",
        titre: "Choisir qui voit l'audit",
        chemin: "/audit/acces",
        texte: ["D'office, l'audit s'ouvre à la PDG et à l'administrateur. La PDG l'ouvre ou le ferme à chaque compte, par exemple à la comptable. Il montre des salaires et des noms."],
      },
      {
        ancre: "limites",
        titre: "Ce que l'audit ne fait pas",
        texte: ["Il aide à trouver et à corriger avant un contrôle. Il ne remplace ni le comptable ni un conseil fiscal, et ne garantit pas l'absence de redressement. Les règles marquées « À confirmer » doivent être relues par le comptable."],
      },
    ],
    quiz: [],
  },
  {
    cle: "entreprise",
    titre: "Entreprise",
    entree: "/entreprise",
    resume: "Les paramètres de l'entreprise.",
    sections: [
      {
        ancre: "parametres",
        titre: "Paramètres",
        texte: ["Raison sociale, identifiants fiscaux (NCC), adresse, logo et délai de verrouillage de l'écran (5, 10 ou 15 minutes) se règlent ici."],
      },
      {
        ancre: "application",
        titre: "Application : nom et adresses admises",
        texte: [
          "Onglet « Application » : le nom de l'application, le nom court affiché en haut du menu, le titre du dirigeant, l'organe placé au-dessus de lui en tête de l'organigramme (l'Assemblée des associés, par exemple) et le début des matricules. Les matricules déjà donnés ne changent pas.",
          "Seules les adresses des domaines listés peuvent se connecter. Un domaine encore utilisé par un compte actif ne se retire pas, et les messageries ouvertes à tous (Gmail, Yahoo…) sont refusées.",
        ],
      },
      {
        ancre: "intitules",
        titre: "Changer un intitulé de l'écran",
        texte: [
          "« Changer les intitulés », sur l'onglet « Application » : recopiez un texte tel qu'il est écrit à l'écran, majuscules comprises, puis écrivez celui qui doit le remplacer. « Clients » peut ainsi devenir « Donneurs d'ordre » partout où il figure seul.",
          "Un mot au milieu d'une phrase ne change pas : c'est le texte entier du menu, du bouton ou du titre qui se remplace. « Retirer » la ligne rend l'intitulé d'origine. Les courriels et les tableurs exportés gardent les mots d'origine.",
          "La mention en bas des écrans se change ou s'efface sur l'onglet « Application ».",
        ],
      },
      {
        ancre: "regles",
        titre: "Règles de gestion",
        texte: [
          "Onglet « Règles » : les délais, les seuils, les taux et les horaires que suit l'application. Relance d'un devis, retenue de garantie, période d'essai, part de l'évaluation, heure du rappel journalier, durée des liens : chaque valeur se change ici, sans développeur.",
          "Une valeur changée affiche celle de départ, et « Rétablir » y revient. Les limites de chaque règle sont vérifiées à l'enregistrement.",
          "Une règle vaut dès qu'elle est enregistrée. Une évaluation déjà publiée, une situation établie ou un document signé gardent celles de leur date.",
        ],
      },
      {
        ancre: "pays",
        titre: "Pays, monnaie et langue",
        texte: [
          "Onglet « Pays » : choisir un pays propose sa monnaie, son taux de taxe et son heure locale. Chaque valeur reste modifiable ; faites confirmer le taux par votre comptable.",
          "La monnaie se fige dès le premier montant enregistré. La liste de droite dit ce que l'application couvre déjà dans ce pays, et ce qui reste à compléter.",
          "Une monnaie à centimes (euro, dollar…) se saisit et s'imprime avec eux : « 12,50 » ou « 12.50 ». Le franc CFA n'en a pas, et une virgule y est refusée. Les prix de départ des ouvrages, établis en francs CFA, ne sont proposés que dans cette monnaie.",
          "La langue des écrans se choisit au même endroit : français ou anglais, pour toute l'entreprise. Ce que vos équipes écrivent n'est jamais traduit. En anglais, les nombres s'écrivent à l'anglaise : « 12,500.75 ».",
        ],
      },
    ],
    quiz: [],
  },
];
