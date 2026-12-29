/**
 * Recommandations générales de la maison sur la gestion d'un ouvrage, jointes
 * en annexe quand le rédacteur les demande. Texte tiré des rapports du pôle
 * BTP : il se corrige ici, une fois pour tous les rapports.
 */
export const RECOMMANDATIONS_GENERALES: { titre: string; points: { titre: string; texte: string }[] }[] = [
  {
    titre: "Dispositions pratiques de gestion de l'ouvrage",
    points: [
      { titre: "Séparer les rôles", texte: "Le maître d'ouvrage finance et valide les grandes étapes, la maîtrise d'œuvre ou le bureau de contrôle vérifie, l'entreprise exécute. Un contrôle technique indépendant évite d'être juge et partie." },
      { titre: "Payer selon l'avancement physique", texte: "Pas de versement forfaitaire non justifié : chaque tranche répond à une situation de travaux vérifiée sur site, avec attachements chiffrés, photos datées et visa technique." },
      { titre: "Maîtriser les approvisionnements et la trésorerie", texte: "Suivre les bons de commande, les entrées et sorties de stock et les avances aux fournisseurs. Un compte ou une comptabilité propre au chantier empêche que ses fonds servent ailleurs." },
      { titre: "Vérifier la situation juridique, fiscale et les assurances", texte: "Régularité fiscale et sociale, permis de construire et autorisations, caution de bonne exécution, retenue de garantie de 5 % à 10 %, assurances en cours de validité (responsabilité civile, tous risques chantier, décennale)." },
      { titre: "Tenir le dossier du chantier", texte: "Plans visés « Bon pour exécution », planning à jour, journal de chantier, comptes rendus de réunion, ordres de service et avenants signés." },
    ],
  },
  {
    titre: "Préparation et lancement",
    points: [
      { titre: "Contrôler le DQE et le budget", texte: "Métrés cohérents, prix unitaires au niveau du marché, aucune omission, provision pour imprévus de 5 % à 10 % selon l'ouvrage." },
      { titre: "Valider le planning d'exécution", texte: "Chemin critique, délais des matériaux importés, effectifs, encadrement et matériel suffisants." },
      { titre: "Signer un contrat complet", texte: "Livrables, échéancier des paiements, pénalités de retard, révision ou fermeté des prix, approbation des travaux modificatifs." },
      { titre: "Contrôler l'installation du site", texte: "Implantation topographique, clôture, gardiennage, stockage à l'abri, hygiène et sécurité." },
    ],
  },
  {
    titre: "Réalisation",
    points: [
      { titre: "Contrôler l'avancement et la qualité", texte: "Comparer les ouvrages exécutés au planning, aux plans validés et aux normes : essais du béton, conformité des aciers, étanchéité." },
      { titre: "Tenir une réunion de chantier par semaine", texte: "Points de blocage, arbitrages et engagements consignés dans un procès-verbal diffusé sous 48 heures." },
      { titre: "Vérifier les décomptes et encadrer les avenants", texte: "Aucun paiement sans contrôle de l'avancement réel et déduction des avances ; aucun travail supplémentaire sans avenant chiffré et signé." },
      { titre: "Traiter les risques et les malfaçons", texte: "Les signaler sans délai et par écrit, avec un plan d'action et des échéances fermes." },
    ],
  },
  {
    titre: "Clôture et livraison",
    points: [
      { titre: "Préparer la réception", texte: "Visite technique complète, lot par lot, pour relever les imperfections, les essais manquants et les finitions inachevées." },
      { titre: "Établir le procès-verbal de réception", texte: "Réception contradictoire, avec ou sans réserve : elle transfère la garde de l'ouvrage et fait courir les garanties légales." },
      { titre: "Lever les réserves et arrêter les comptes", texte: "Reprises dans le délai, dossier des ouvrages exécutés, puis décompte définitif avant de libérer la retenue de garantie." },
    ],
  },
];
