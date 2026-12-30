# Feuille de route — nouveaux modules

Décisions de la direction de MARIA GROUP SARL (questionnaire du 10 novembre
2026). Elles cadrent le développement ; une décision qui change se corrige
ici avant de toucher le code.

## Ordre de développement

1. **Règlement intérieur** et **Guide d'utilisation** — rapides, utiles à tous.
2. **Visiteurs**
3. **Courrier et colis**
4. **Transmissions** (ajouté le 11 novembre 2026)
5. **Immobilier et lotissement** — *reporté à plus tard* (décision du 11 novembre
   2026) : rien n'est développé ; les décisions ci-dessous restent valables.
6. **BTP et suivi-contrôle** — le plus gros.

## Règlement intérieur

**Livré** (`src/modules/reglement/`).

- Publié par les RH, versionné (date d'effet, articles en sommaire).
- **Lecture bloquante** : « J'ai lu et j'accepte » à la première connexion et à
  chaque nouvelle version, avant d'accéder au logiciel. Horodaté par version.
- Les RH voient qui a lu, et relancent.
- Lisible à tout moment dans l'application.

## Guide d'utilisation

**Livré** (`src/modules/guide/`). Captures annotées pour les écrans
principaux ; les autres chapitres en recevront à mesure que la base de
démonstration se remplit (`pnpm guide:captures`).

- Guide **de l'application** uniquement : un chapitre par module, avec captures
  annotées. Pas de pages libres rédigées par l'entreprise.
- Ne montre que les modules ouverts à la personne (même filtre que le menu).
- Parcours du nouveau venu avec progression, **et un quiz** de validation ;
  les RH voient qui a terminé.
- Aide contextuelle : un « ? » sur chaque écran ouvre la section du guide.

## Visiteurs

**Livré** (`src/modules/visiteurs/`). Le QR envoyé par WhatsApp est un lien
vers une page qui l'affiche : l'API WhatsApp n'envoie une image qu'avec un
modèle approuvé par Meta.

- **Plusieurs points d'accueil** : siège, chantiers, sites miniers ; chaque
  accueil a son registre, la direction voit tout.
- Type et numéro de la pièce d'identité, **sans photo** de la pièce ni du
  visiteur (retirées le 29 décembre 2026 à la demande du propriétaire).
- Photos prises avant cette date **toutes effacées**, sur la même demande. Le
  registre (nom, heure, motif, numéro de la pièce) reste.
- Badge : pas de préférence exprimée — par défaut, badge imprimé avec QR à
  l'accueil, et QR envoyé par WhatsApp pour un rendez-vous enregistré à l'avance.
- La personne visitée est prévenue dans la cloche ; liste des présents à
  l'instant (évacuation).

## Courrier et colis

**Livré** (`src/modules/courrier/`).

- **Registre unique** pour l'entreprise : arrivée `CA-AAAA-NNNNN`, départ
  `CD-AAAA-NNNNN` (`document_sequences`).
- **Imputation par la direction** : le secrétariat enregistre, la DG attribue à
  un service ou une personne, avec instructions et délai de réponse.
- Pièce scannée jointe, accusé de réception du destinataire, transporteur et
  numéro de suivi au départ, décharge, relance des courriers sans réponse.
- Étiquette colis avec QR (`entity_codes`).

## Transmissions

**Livré** (`src/modules/transmissions/`). Décidé le 11 novembre 2026 : un
module, trois usages.

- **Interne** : un service transmet un dossier ou des pièces à un autre
  (contrat à la DAF, facture au comptable, rapport au DG), par bordereau
  numéroté avec sa mention — pour attribution, avis, signature, visa,
  information, classement — et accusé de réception du destinataire. On sait
  qui détient le dossier, depuis quand.
- **Technique** : plans, notes de calcul, rapports transmis au maître
  d'ouvrage ou au bureau de contrôle avec leur indice de révision, puis leur
  retour : bon pour exécution, visé avec observations, refusé.
- **Avec les entreprises** : ce qu'une entreprise DOIT NOUS transmettre et ce
  que NOUS DEVONS lui transmettre, avec une date limite, une relance, la preuve
  de l'envoi ou de la réception.

## Contacts

**Livré** (`src/modules/contacts/`). Demande du propriétaire, 12 novembre 2026 :
l'annuaire INTERNE de l'entreprise (pas les contacts clients, `contacts_tiers`).

- **Adresses e-mail professionnelles** (`@maria-groupe.com`) : on les liste, on
  les **affecte au service, puis à une personne de ce service**. Une adresse
  commune reste au service ; un titulaire qui change de service la fait passer
  « à revoir ».
- **Personnel** : nom et prénoms, service, poste, adresses et **plusieurs
  numéros de téléphone** par collaborateur (mobile, fixe, WhatsApp ; professionnel
  ou personnel).
- Les numéros sont des données personnelles : `contacts.consulter` lit
  l'annuaire et les numéros professionnels ; `contacts.gerer` tient les
  adresses et les numéros, et seul lit les numéros personnels et l'e-mail
  personnel du collaborateur (précisé le 12 novembre : l'annuaire en tient compte).
- Une quatrième exigence de la demande n'a pas été écrite (puce vide) : à
  confirmer avec le propriétaire.

## Immobilier et lotissement

> Reporté à plus tard (11 novembre 2026). Ne pas commencer sans nouvelle
> instruction de la direction.

- Biens **propres et confiés par des tiers** (mandat de gestion) : honoraires,
  reversement au propriétaire, relevé de gérance.
- Location : baux, quittances numérotées, caution, relances, état des lieux
  avec photos.
- Lotissement : **plan cliquable** (image du plan, chaque lot coloré selon son
  statut libre / réservé / vendu) **et liste** ; souscripteurs, échéancier,
  lettre d'attribution, pièces foncières.

## BTP et suivi-contrôle

- Contrôle **interne et externe** : missions de contrôle facturées à des maîtres
  d'ouvrage tiers, en plus de nos propres chantiers.
- Situations de travaux : **retenue de garantie de 5 %** par défaut, modifiable
  par marché ; avance de démarrage, TVA 18 %.
  **Lot 1 livré** (décembre 2026) : conditions du marché sur le projet,
  situations numérotées `SIT-AAAA-NNNNN` calculées en cumul, décompte
  consultable et imprimable. À confirmer : retenue appliquée au HT, avance
  remboursée au prorata par défaut (seuils réglables par marché). Plus tard :
  facture au client depuis la situation, libération de la retenue à la
  réception, situation détaillée par poste du DQE.
- Bureau d'études (DQE, BPU, métrés), journal de chantier, PV, non-conformités,
  essais, réceptions avec réserves, cautions bancaires.

### Calculs chantier (lots 1 et 2 livrés le 16 novembre 2026)

Inspiré de baticalcul.fr, adapté aux chantiers ivoiriens (`src/modules/calculs/`).

- **Lot 1, livré** : béton et fer (sacs de 50 kg, barres de 12 m, ratio
  d'armatures par ouvrage), agglos de 10, 15 et 20 avec mortier de pose,
  carrelage (cartons, colle ou mortier, plinthes), pente, escalier, angle
  droit. Ratios réglables par l'entreprise, « à vérifier » jusqu'à
  attestation. Calcul dans le navigateur, sans réseau.
- **Lot 2, livré le 16 novembre 2026** : note de calcul numérotée
  `NC-AAAA-NNNNN` rattachée à un projet, figée ; matériaux reliés aux
  articles du catalogue pour chiffrer ; devis brouillon au client du projet
  et commande brouillon au fournisseur ; notes listées sur la fiche projet.
- Plus tard : comparer le consommé du chantier (sorties de dépôt) aux
  quantités des notes, comme prévu pour le DQE.
- À confirmer par un conducteur de travaux : les ratios de départ (dosages,
  fer au m³, mortier au m², pièces par carton).

### Preuves de livraison et de paiement (proposition, à confirmer)

Chaque franc et chaque sac de ciment se rattachent à un chantier, avec sa
preuve, sur le modèle des projets (dépense + pièce) et des achats (commande,
réception) déjà en place :

- **Livraison sur chantier** : bon de commande (Achats) rattaché au chantier ;
  à l'arrivée, le chef de chantier saisit la réception depuis son téléphone —
  quantités reçues, écart avec la commande, **photo du bon de livraison signé
  et du matériel déchargé**, position GPS et heure prises par l'appareil,
  nom du livreur. Le stock du chantier (dépôt) monte, le reste à livrer se lit.
- **Consommation** : sortie du dépôt chantier vers un lot de travaux, pour
  comparer le consommé au métré du DQE.
- **Paiement fournisseur** : rapproché de la commande et de la réception —
  jamais payé plus que reçu sans dérogation ; preuve jointe (reçu, capture
  mobile money, avis de virement), passage en trésorerie et en comptabilité.
- **Main-d'œuvre** : pointage des intervenants sur le chantier, bon de
  paiement signé ou payé par mobile money avec sa référence.
- **Côté client** : situation de travaux validée (avancement, retenue 5 %,
  avance), facture, encaissement avec sa preuve.
- **Tableau du chantier** : budget, engagé, livré, payé, encaissé ; alertes
  sur une livraison sans preuve ou un paiement sans réception.

## Nettoyage de la plateforme

- **Supprimés définitivement** : Commerce, Restaurant, Maquis, Hôtel,
  Réservations, Billetterie, Point de vente mobile money, écran Caisse. Leurs
  tables sont supprimées **seulement si elles sont vides** ; une table qui
  contient des données est gardée et signalée.
- **Gardés** : Stock, catalogue d'articles et tables de ventes — Achats et
  Devis/factures en dépendent.
- **Enquêtes reste actif.**

## Hors ligne (demandé le 17 novembre 2026)

**Décision** : toute la plateforme doit fonctionner avec ou sans réseau.
Chantier long : il démarre à la prochaine session de travail.

**Déjà en place** : application installable et page « Pas de connexion »
(#55) ; identifiants produits par le client (`newId()`) ; colonnes
`version`, `updated_at`, `deleted_at` sur 123 des 165 tables ; tables
`sync_mutations`, `change_log`, `sync_cursors` (créées, mais rien ne les
alimente encore) ; file locale IndexedDB du terrain
(`src/lib/terrain/file-locale.ts`), qui ne sert qu'aux Missions et seulement
si l'écran est déjà ouvert.

**Ce qui bloque aujourd'hui** : les 156 écrans sont rendus par le serveur et
les écritures passent par des actions serveur (58 fichiers). Sans réseau,
aucun écran ne s'ouvre et aucune action ne part. Les identifiants d'action
changent à chaque déploiement : une action mise en file ne peut pas être
rejouée telle quelle, il faut une API de synchronisation stable.

### Architecture

1. **Base locale** : IndexedDB par compte. Elle se remplit par
   `GET /api/sync/tirer?depuis=<seq>` (lecture de `change_log`, filtrée par
   `organization_id` et par les droits du compte).
2. **Journal des changements** : un déclencheur PostgreSQL par table
   réplicable incrémente `version` et écrit dans `change_log`. Le code de
   chaque module reste inchangé.
3. **Écritures** : les mutations vont en file locale, puis passent par
   `POST /api/sync/pousser`, idempotent par l'identifiant client
   (`sync_mutations`). Côté serveur, un registre associe chaque type de
   mutation à la fonction `…Dans(tx, …)` existante du module (modèle :
   `rapporterTerrain`). Les droits et les contrôles sont rejoués au serveur.
4. **Conflits** : `base_version` est comparée à `version`. Un écart passe la
   mutation en `conflit`, montré à la personne. Rien ne se fusionne
   automatiquement sur l'argent, les quantités ou la numérotation.
5. **Numérotation** : une pièce créée hors ligne reçoit son numéro définitif
   à la synchronisation (statut « en attente de numéro »). Le ticket hors
   ligne porte l'identifiant et son QR, jamais un numéro inventé.
6. **Écrans** : le service worker garde l'enveloppe de l'application, et
   chaque écran lit la base locale quand le réseau manque. C'est l'essentiel
   du travail, module par module.
7. **Fichiers et photos** : stockés dans IndexedDB, envoyés à la
   synchronisation (même chemin `src/lib/stockage`).

**Restent en ligne par nature** : Meeting (vidéo), boîte mail (IMAP/SMTP),
envois WhatsApp, liens publics, vérification des URL signées.

### Lots

| Lot | Contenu | Risque |
|---|---|---|
| 0 — Socle | Déclencheurs `change_log`, API tirer/pousser, base locale, file générique, indicateur « hors ligne / à envoyer » | Moyen |
| 1 — Lecture | Tous les écrans consultables hors ligne depuis la base locale | Faible |
| 2 — Terrain | Missions, pointage des intervenants, présences, visiteurs, calculs chantier | Moyen |
| 3 — Gestion | Tâches, PV, courrier, transmissions, congés et permissions, planning | Moyen |
| 4 — Pièces et argent | Devis, factures, achats, trésorerie, comptabilité, paie | Élevé |

Chaque lot fait l'objet d'une ou plusieurs PR, avec des tests d'intégration
de la synchronisation (rejeu, doublon, conflit, numérotation).

### Tranché par la direction (17 décembre 2026)

Les quatre points ci-dessous sont validés tels que proposés : données
chiffrées et effacées à la déconnexion, 72 heures, déverrouillage hors
ligne par le mot de passe, écrans exclus = paie, validations, comptabilité,
trésorerie (sauf demande de bon), comptes et droits, Meeting, mail, WhatsApp.

**Lot 1 livré** (socle réduit + premières saisies) : instantané par compte
plutôt que `change_log` (les déclencheurs restent à faire pour les lots
suivants), écran `/hors-ligne`, synchro automatique et bouton
« Synchroniser les données ». Hors ligne : consultation des chantiers
(journal récent, pointage du jour), de mes tâches, de mes bons et de
l'annuaire ; saisies du journal du jour, arrivées et départs, demande de
bon de caisse, démarrer / terminer une tâche. Restent en ligne pour
l'instant : photos et matériel du journal, tout le reste des modules.

### Points tranchés (rappel de la proposition)

- **Données sur l'appareil** : les chiffrer avec une clé dérivée du mot de
  passe (plus sûr sur un appareil partagé, déverrouillage obligatoire), ou
  les stocker en clair. Proposé : chiffrées, et effacées à la déconnexion.
- **Durée maximale hors ligne** : au-delà, l'appareil exige le réseau pour
  revalider le compte. Proposé : 72 heures.
- **Déverrouillage hors ligne** : le mot de passe se vérifie contre une
  empreinte locale. Un compte désactivé entre-temps ne le découvre qu'au
  retour du réseau.
- **Écrans exclus du hors ligne**, au-delà de ceux qui restent en ligne par
  nature.

## Commercialisation

Demande du 30 décembre 2026 : rendre l'application vendable en Afrique, en
Europe, en Amérique et en Asie. La FNE y entre, **sans être obligatoire** tant
que la direction financière ne l'a pas revue.

1. Identité et pays propres à chaque installation : **livré**.
2. FNE, facultative : **livrée**, éteinte par défaut. Restent, avec la direction
   financière : inscription sur la plateforme d'essai, essais réels, spécimens
   et validation par la DGI, visuel officiel de la FNE à poser sur la facture,
   sens exact du champ `discount` et des montants d'un client étranger.
3. Double vérification à la connexion (facultative, par compte), rappels sans
   visite, alertes de panne, en-têtes de sécurité : **livrés**.
4. Avoirs partiels, avoirs fournisseurs, tâches répétées : **livrés**. Pas
   encore : remboursement d'une part déjà payée par avoir partiel, avoir partiel
   sur une facture de situation.
5. Centimes (euro, dollar, dinar…) : **livrés**. Pas encore : ouvrages et prix
   de départ hors franc CFA.
6. Langue anglaise : **livrée** pour les menus, le tableau de bord, les ventes,
   les achats, le stock, la trésorerie et les projets. Encore en français :
   personnel, tâches, planning, documents, comptabilité, paie, guide, courriels.
7. Règles et intitulés réglables : **livrés**. Délais, seuils, taux et horaires
   sur « Entreprise › Règles », textes de l'écran sur « Entreprise ›
   Application ». Pas encore : les statuts et les étapes des circuits.
8. Plans comptables et paies des autres pays.
