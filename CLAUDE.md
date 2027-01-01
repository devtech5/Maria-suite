@AGENTS.md

# Maria Suite — conventions

ERP de **MARIA GROUP SARL**, en Côte d'Ivoire. Une seule entreprise : pas
d'inscription publique, pas d'abonnement, pas de choix d'entreprise. Elle
naît avec `pnpm installer`, les comptes s'ajoutent par invitation.
Next.js (App Router) · TypeScript · PostgreSQL · Drizzle. Nouveaux modules :
décisions et ordre dans `FEUILLE-DE-ROUTE.md`.

## Règles non négociables

### L'argent est un entier

Un montant est un entier, dans la plus petite unité de sa devise. Le franc CFA
n'a pas de subdivision : 2 900 XOF se stocke `2900`.

Jamais de flottant, y compris pour un total intermédiaire ou une moyenne.
Toute division passe par `divideMoney`, toute ventilation par `allocate` ou
`allocateByWeights` (`src/lib/money.ts`), qui garantissent que la somme des
parts retombe exactement sur le total.

### Rien n'existe hors d'une entreprise

Toute table métier porte `organization_id`. Aucune requête ne s'écrit sans
filtrer dessus. Maria Suite ne sert qu'une entreprise, mais la colonne et le
filtre restent : retirer l'un ou l'autre demanderait une migration
destructive, et la session sélectionne d'elle-même l'unique entreprise.

### Un utilisateur n'est pas une personne

Trois natures distinctes, jamais fusionnées :

| Table | Qui | Ce qu'elle porte |
|---|---|---|
| `users` | Celui qui ouvre le logiciel | Compte, rôle, permissions |
| `employees` | Salarié déclaré | Contrat, bulletin, CNPS, ITS |
| `workers` | Intervenant | Pointage, taux, bon de paiement |

Un maçon, un manœuvre, un tâcheron, un chauffeur occasionnel, un serveur extra
ou un coach n'ouvre jamais l'application et n'a pas de bulletin de paie. Il est
payé à la journée, à la tâche ou à l'unité d'œuvre. Le régime intervenant sert
au BTP, à la livraison, au maquis, au garage, au salon et à l'agriculture.

### Le hors-ligne se décide maintenant

Les identifiants sont produits par le client (`newId()`, UUID v7). Une vente
encaissée sans réseau porte déjà son identifiant définitif au moment où le
ticket s'imprime.

Toute table réplicable porte `version`, `updated_at` et `deleted_at` — une
suppression se réplique, donc elle est logique. Les écritures passent par
`sync_mutations` (idempotent, l'identifiant vient du client) et alimentent
`change_log` (ordonné, sert au rattrapage et à l'historique).

### Aucun référentiel étranger en dur

Le concurrent vend en Côte d'Ivoire des écrans calibrés pour le Sénégal :
NINEA, DGID, IPRES, CSS, TRIMF. Chez nous, l'identifiant fiscal, les organismes
sociaux, les taux et les déclarations viennent du pays de l'entreprise.
En Côte d'Ivoire : NCC, DGI, CNPS, ITS, IGR, TVA 18 %.

Ne jamais réécrire en dur « FCFA », « Africa/Abidjan », « Maria Suite »,
« MARIA GROUP », « @maria-groupe.com », « la Présidente » ou 1800 : voir
« Une installation par client ».

### Toute pièce est numérotée

Ticket, facture, devis, bon de transfert, contrat : numéro séquentiel, sans
trou ni doublon, via `document_sequences`. L'attribution se fait dans la
transaction qui crée la pièce, par `UPDATE ... RETURNING` — jamais un `SELECT`
suivi d'un `UPDATE`, sinon deux caisses simultanées produisent le même numéro.

Format issu du terrain (ticket SOCOCE, Yopougon) : `05-00066854/G` —
préfixe, compteur sur 8 chiffres, suffixe. D'où `prefix` / `padding` / `suffix`
plutôt qu'un format figé.

## Règles de modélisation

### Une ligne de vente peut en porter d'autres

Cas type : un magasin de pièces détachées vend une pièce, et le client demande
qu'elle soit montée. Le montage est facturé en plus.

Ce n'est pas un module. Une ligne de vente porte `parent_line_id` et un
`line_kind` parmi `article`, `prestation`, `frais`. La prestation est une ligne
fille rattachée à la pièce vendue.

Conséquences à respecter :

- La prestation pointe vers un article de **type service**, avec son propre prix
  et son propre compte comptable. Vente de marchandise et vente de service ne se
  ventilent pas sur le même compte SYSCOHADA, et leur régime de TVA peut différer.
- La prestation peut porter un exécutant (`worker_id`) et un coût de
  main-d'œuvre, sans quoi la marge réelle de l'opération est fausse.
- Supprimer la ligne mère supprime ses filles. Un montage sans pièce n'a pas de sens.
- Le ticket imprime la prestation sous sa pièce, en retrait.

Le même mécanisme sert au-delà des pièces détachées : meuble et assemblage,
climatiseur et installation, pneu et équilibrage, tissu et couture, matériaux
et transport sur chantier, bouteille de gaz et consigne.

### Tout objet créé peut porter un code scannable

Article, engin, ordinateur du parc, plat de la carte, modèle d'atelier,
employé, ticket, contrat, chambre, colis : chacun peut recevoir un ou plusieurs
codes via `entity_codes`.

- Plusieurs codes par entité, jamais une colonne unique. Un article porte l'EAN
  du fabricant **et** notre code interne ; les deux doivent répondre au scan.
- Le type suit l'usage : QR pour un badge ou un ticket, EAN-13 pour un produit
  du commerce, Code 128 pour une étiquette de rayon, NFC pour un accès.
- `token` est la clé de résolution universelle : un scan retrouve l'entité sans
  savoir d'avance de quel type d'objet il s'agit.
- La résolution doit marcher **sans réseau** quand l'appareil détient la donnée.
  `target_url` ne sert qu'au scan par un téléphone tiers — un client qui vérifie
  un reçu, un agent qui contrôle un badge.
- Un code se remplace sans toucher l'entité : étiquette abîmée, badge perdu.

C'est ce qui alimente les étiquettes de rayon, le code-barres en pied de ticket
et les cartes professionnelles personnalisées des employés.

## Structure

```
src/
  app/                 routes Next
  db/
    index.ts           connexion, pool mis en cache en développement
    schema/            socle transverse uniquement
  lib/                 money, ids — utilitaires sans dépendance métier
  modules/
    registry.ts        les modules en 3 couches : socle, moteur, métier
```

Le schéma sous `db/schema` ne contient que le socle : entreprises, comptes,
droits, numérotation, audit, synchronisation. Les tables métier vivent dans
leur module et sont réexportées depuis `db/schema/index.ts`.

## Travail terminé : commit, push, PR et fusion, sans attendre

Consigne du propriétaire, valable pour toute modification : dès qu'un
travail est fini et vérifié, il se committe, se pousse sur la branche de
travail, part en pull request vers `main` et se fusionne (squash) dès que la
CI est verte — sans redemander à chaque fois. Un travail laissé dans l'arbre
de travail se perd avec la session.

**On ne rend compte qu'après la fusion.** Committer, pousser, attendre la CI
verte et fusionner, PUIS annoncer l'avancée au propriétaire — pas avant : il
teste sur la production, donc sur `main`. Si la CI échoue, corriger d'abord.

Fusionner dans `main`, c'est mettre en production : Dokploy redéploie à
chaque push sur `main` et applique les migrations au démarrage. D'où les
garde-fous, eux non négociables : les vérifications ci-dessous passent
avant, la CI est verte sur la tête de la PR, aucun conflit ; jamais de
force-push, jamais de fusion d'une PR rouge.

## Avant chaque commit

`pnpm lint`, `pnpm typecheck` **et** `pnpm test` doivent passer. Les trois, pas
l'un ou l'autre : le build Next réussit malgré des erreurs ESLint, et une
erreur est ainsi restée plusieurs jours dans le dépôt — `registry.ts`
assignait la variable réservée `module`.

Attention en vérifiant à la main : `pnpm verify | tail` renvoie le code de
`tail`, pas celui de pnpm. Un échec de lint y passe pour un succès. Rediriger
vers un fichier et lire `$?`.

`lint` tourne avec `--max-warnings 0` : un avertissement fait échouer le
commit. Sans cela le hook ne bloquait rien, puisque ESLint sort en code 0 tant
qu'il n'y a que des avertissements. L'arbre est à zéro aujourd'hui, il y reste.

C'est automatisé, pas laissé à la discipline. Le hook `.githooks/pre-commit`
lance les trois ; `pnpm install` configure `core.hooksPath` tout seul via le
script `prepare`. En cas d'urgence, `git commit --no-verify` passe outre.

Pour lancer les trois à la main : `pnpm verify`.

### Ce que les tests couvrent

Le **calcul**, et lui seul : l'argent, les quantités, la numérotation, le
réapprovisionnement. Une erreur d'affichage se voit ; un franc perdu par ligne,
non — il se découvre à la déclaration de TVA, six mois plus tard.

Les tests unitaires vivent dans `tests/`, tournent sous Vitest et ne touchent
jamais la base. Ce qui passe par PostgreSQL se vérifie contre une vraie base,
avec ses contraintes et sa numérotation : un test à double simulerait
justement la partie qui casse. C'est `tests/integration/` (`pnpm test:base`) :
PGlite en mémoire, toutes migrations appliquées, `globalThis.mariaDb`
installé pour que `@/db` le retrouve. `pnpm verify`, le hook et la CI lancent
les deux.

`vitest.config.mts` neutralise `server-only` — le paquet lève une exception
hors d'un bundler React, ce qui rendrait intestable un module serveur, y
compris ses fonctions purement arithmétiques. Même piège en ligne de commande :
un script `tsx` qui importe un tel module se lance avec
`npx tsx --conditions=react-server`.

## Commandes

```bash
pnpm dev                      # serveur de développement
pnpm dev:local                # idem, sur une base locale PGlite (.pglite/), sans PostgreSQL installé
pnpm verify                   # analyse statique + types + tests
pnpm test                     # tests unitaires seuls
pnpm test:watch               # les mêmes, en continu
pnpm db:generate              # génère la migration depuis le schéma
pnpm db:migrate               # applique les migrations
pnpm db:check                 # connexion, tables, RLS
pnpm db:studio                # inspecteur de base
```

Copier `.env.example` vers `.env.local` avant le premier démarrage.

## Les fichiers vivent dans un dépôt, pas dans la base

Le module Documents joint des pièces aux entités métier. Le fichier ne va pas
en base : il part dans le dossier `STOCKAGE_LOCAL` (un volume persistant et
sauvegardé), et seule sa clé est stockée.

Tout passe par `src/lib/stockage/` — une interface, un adaptateur derrière
(`local.ts`, le disque), comme `src/lib/auth/canaux/` pour l'envoi des codes.
Le reste de l'application ne connaît que l'interface : passer un jour à un
stockage objet (S3) revient à écrire un adaptateur. **Aucun SDK d'hébergeur** :
la plateforme ne dépend que de PostgreSQL et du système de fichiers.

**Aucun lien direct ne fonctionne.** Chaque ouverture passe par `/fichiers/…`
avec une URL signée HMAC (`AUTH_SECRET`) valable cinq minutes, demandée au clic
et jamais rendue dans le HTML — une adresse posée dans une page en cache
resterait valable pour qui la retrouve.

Le chemin d'un fichier commence par l'identifiant de l'entreprise
(`<org>/<document>.<ext>`), pour isoler sur le préfixe comme `organization_id`
isole les lignes.

Sans `STOCKAGE_LOCAL`, le module reste utilisable : les fiches se créent, les
échéances se suivent, et seul l'ajout de pièce refuse en disant pourquoi.

**15 Mo par fichier soumis**, partout (`src/lib/taille-fichiers.ts` :
`refusTailleFichier`, `refusTailleFichiers`), sauf le dépôt dans un dossier
partagé des archives : 50 Mo (`TAILLE_MAX_FICHIER_DOSSIER`, `tailleMax` de
`ChoixFichiers`) ; plusieurs fichiers partent
ensemble jusqu'à 100 Mo, et `ChoixFichiers` écarte un fichier trop lourd dès
le choix. Les plafonds des requêtes suivent : `serverActions.bodySizeLimit`
ET `proxyClientMaxBodySize` dans `next.config.ts` — sans ce dernier, le
proxy TRONQUE en silence tout corps de plus de 10 Mo —, `max_size` du
`Caddyfile` en MiB ; `tests/taille-fichiers.test.ts` les vérifie. Gardent
leur plafond : un e-mail (15 Mo en tout, base64 compris il reste sous les
25 Mo des serveurs), les imports de texte (CSV, règlement) et les photos de
visiteurs, réduites dans le navigateur.

**Barre de progression : le fichier part avant le formulaire.** Un fichier
choisi part aussitôt, par XHR (seul moyen de suivre l'envoi), vers
`/api/televersements` : dépôt temporaire `<org>/televersements/<uuid>`,
jeton signé en retour (compte, entreprise, nom, type, taille, 24 h). Le
formulaire envoie ensuite le jeton, pas le fichier ; l'action serveur
appelle `resoudreTeleversements(donnees)` EN PREMIER, qui remet à sa place
le `File` d'origine. Côté écran : `ChoixFichiers` le fait de lui-même ; un
`<input type="file">` simple porte `data-televersement` ; un `FormData` bâti
à la main passe chaque fichier par `versJeton`. `PanneauTeleversements`
(layout racine) affiche les barres et retient l'envoi du formulaire tant
qu'un fichier part. Les fichiers partent UN PAR UN, et aucune veille ne
coupe un envoi qui ne signale pas sa progression : sur iPad, WebKit la
signale mal et suspend la page, et la veille de 60 s coupait des envois qui
avançaient. Seul plafond : 15 minutes par fichier. L'envoi préalable accepte
le plus grand des plafonds (`TAILLE_MAX_TELEVERSEMENT`) ; chaque action
applique le sien après `resoudreTeleversements`. Un envoi préalable qui
échoue n'empêche rien : le fichier part alors avec le formulaire, comme avant. Toute NOUVELLE action
qui reçoit un fichier commence par `resoudreTeleversements`. Les envois
jamais repris sont purgés après un jour (`purgerTeleversements`).

**Retour au clic et chargement.** `IndicateurActivite` (layout racine) :
onde sous le doigt à chaque appui, barre fine en haut de l'écran pendant
une navigation ou une action serveur (`src/lib/activite.ts`). Chaque module
porte un `loading.tsx` (squelette `SqueletteEcran`) : la page répond dès le
clic au lieu d'attendre le rendu serveur. Un nouveau module de premier
niveau en reçoit un.

## Base locale sans serveur : PGlite

`pnpm dev:local` démarre l'application sur PGlite, un vrai PostgreSQL compilé
en WebAssembly qui tourne dans le processus Node. Les données vivent dans
`.pglite/` (ignoré par git). Au démarrage, `instrumentation.ts` ouvre la base,
applique les migrations et recopie le catalogue des droits.

Deux limites à connaître : un seul processus ouvre le dossier (les scripts
`db:*` ne peuvent pas y accéder pendant que le serveur tourne), et
`db.execute` y rend `{ rows }` — `src/db/pglite.ts` le ramène au tableau que
rend postgres-js. Jamais en production.

Les pièces jointes (photos de projet, preuves de paiement, documents) vont
alors dans `.pglite/fichiers/`, par le même adaptateur disque qu'en
production, où le dossier vit sur un volume sauvegardé ; jamais sur un disque
éphémère.

Après un arrêt brutal pendant une installation, Turbopack peut servir des
404 sur toutes les routes : supprimer `.next/dev` et relancer.

## Impressions : toujours sur papier à en-tête

Demande du propriétaire (30 décembre 2026) : tout ce qui s'imprime porte le
papier à en-tête, sans exception.

- **Écran de gestion** : rien à faire. `PapierImpression`, posé une fois dans
  `(gestion)/layout.tsx`, met l'en-tête et le pied sur chaque feuille, retire
  boutons, recherches et filtres, et montre en entier un tableau qui défile
  (règles `.papier-*` de `globals.css`). Ne pas remettre d'en-tête dans la page.
  Ce qui reste à cacher prend `print:hidden` ; un tableau large se couche avec
  `<style>{"@page { size: A4 landscape; }"}</style>`.
- **Pièce A4** (`/imprimer/...`) : `FeuilleA4` avec `PapierEnTete` et
  `PiedDocument`. `tests/papier-entete.test.ts` refuse une page sans en-tête,
  sauf les cartes, badges et étiquettes, trop petits pour une feuille A4.
- L'impression est toujours en clair, même en thème sombre.
- **Siège** : `siegeSocial` (`src/lib/pied-document.ts`). La mention « Siège
  social : … » l'emporte sur l'adresse, qui s'imprime alors « Bureau secondaire ».

## Déploiement sur VPS

`DEPLOIEMENT.md` décrit la pile : `Dockerfile` (Next `output: "standalone"`),
`docker-compose.prod.yml` (application, PostgreSQL 18, Caddy, sauvegarde
quotidienne). `MIGRATIONS_AU_DEMARRAGE=1` fait appliquer migrations et droits
par `instrumentation.ts` au démarrage (`src/db/demarrage.ts`).

La production tourne sur Dokploy : build **Dockerfile**
(Nixpacks prend Node 18, où pnpm 11 plante ; l'image est en Node 26 LTS,
qui ne livre plus corepack : pnpm s'y installe par npm à la version de
`packageManager`), base PostgreSQL gérée par Dokploy
sur le réseau interne, volume nommé sur `/donnees/fichiers`. Section « Avec
Dokploy » de `DEPLOIEMENT.md`.

## Entreprise unique

`pnpm installer` (ou `node scripts/installer.cjs` dans l'image) crée
MARIA GROUP SARL, ses rôles préréglés et son propriétaire —
`michael.kadio05@gmail.com`, super administrateur du logiciel, sauf
`MARIA_ADMIN_EMAIL` — avec un mot de passe provisoire. Idempotent ; refuse une base qui porte une autre
entreprise. Logique commune dans `src/db/installation.ts` : avec
`MIGRATIONS_AU_DEMARRAGE=1`, `MARIA_ADMIN_MOT_DE_PASSE` renseignée la lance
aussi au démarrage, sans jamais toucher un compte existant.
Un compte sans rattachement actif aboutit sur `/sans-acces`.

**Effacer les données d'essai** : `node scripts/effacer-donnees.cjs` (état
des lieux), puis `--confirmer "MARIA GROUP SARL"` après une sauvegarde.
Garde socle, comptes, droits, modules, référentiels et réglages
(`TABLES_GARDEES`, `src/db/effacement.ts`), vide tout le reste d'un seul
`TRUNCATE` et remet la numérotation à 1. Toute NOUVELLE table de réglage
s'ajoute à `TABLES_GARDEES`, sinon elle serait effacée. Sans terminal :
`EFFACER_DONNEES_CONFIRMATION="MARIA GROUP SARL"` au démarrage, une seule
fois — `organizations.donnees_effacees_le` interdit tout effacement au
démarrage suivant.

Commerce, restaurant, maquis, hôtel, réservations, billetterie, point de vente
mobile money et caisse ont été **retirés de la plateforme** (migration 0074) :
code, écrans, droits et rôles supprimés ; leurs tables supprimées seulement si
elles étaient vides (sinon gardées, signalées au journal). Stock, catalogue et
tables de ventes restent : Achats et Devis/factures en dépendent. Stock et
enquêtes sont coupés à la naissance (`MODULES_COUPES_A_LA_NAISSANCE`) ; un
module coupé se rallume dans « Utilisateurs › Modules », où il est replié, et
disparaît sinon du menu, de l'accueil et de la composition des rôles. Un rôle
préréglé de métier (champ `modules` de `PRESETS_ROLES`, le magasinier) n'est
créé que là où l'un de ses modules est ouvert, à l'installation comme au
démarrage (`synchroniserDroits`).

**Un rôle par poste.** Chaque poste actif du référentiel (`postes`) est
proposé comme rôle dans « Utilisateurs », groupe « Postes »
(`OptionsRoles`). Règles pures dans `src/lib/droits/roles-postes.ts` : un
poste qui EST un rôle fourni sous un autre accord (« Commercial(e) »,
« Responsable des ressources humaines ») s'y rattache, sans doublon ;
sinon un rôle COMPOSÉ à son nom reçoit les droits de Collaborateur plus
ceux de sa famille de métier (`FAMILLES_POSTES`, premier motif qui répond),
et se recompose dans l'onglet Rôles. La famille « assistance_direction »
(`DROITS_ASSISTANCE`, migration 0176) couvre aussi le poste « Assistant(e) ».
La famille « reception » (Réceptionniste,
migration 0132) ajoute au secrétariat la main sur présences, congés,
permissions et planning de l'équipe (`DROITS_RECEPTION`) ; depuis le
18 décembre 2026 (migration 0141), la main entière sur Présences et congés
et Visiteurs, reprise des cahiers papier comprise (voir ces chapitres), sauf
accorder : depuis le 30 décembre (0176), elle saisit, le responsable décide. Pose en base : `poserRolesDesPostes`
(`src/db/roles-postes.ts`) au démarrage, à l'ajout d'un poste et à sa
remise dans la liste ; une seule fois par poste (`postes.role_propose_le`) :
un rôle supprimé ne revient pas. `postes.role_id` les relie ; renommer le
poste renomme le rôle composé qui portait encore l'ancien nom.

**Ouvert à tous les comptes** (`DROITS_DE_TOUS`, `src/lib/droits/catalogue.ts`) :
règlement, guide, courrier et transmissions reçus, terrain, PV, et, à la
demande du propriétaire, boîte mail, demande de bon de caisse et budget de
son département. Ajoutés à
tout rôle, préréglé ou composé, avant les restrictions (module coupé,
modules par rôle, niveau de la personne) ; sans case à la composition d'un
rôle. La réceptionniste
n'a ni bon de caisse, ni bon de commande interne, ni budget
(`ENTREES_RETIREES`, 30 décembre 2026) : menu, page et actions. Demander un bon n'ouvre que « Bon de caisse » : l'entrée
« Trésorerie » du menu suit `tresorerie.consulter`.

**Responsable informatique** (rôle fourni `responsable_informatique`,
migration 0123) : TOUS les droits, comme le propriétaire, pour le support
des collaborateurs ; le poste du même nom (service DSI) s'y rattache. Restent
au seul propriétaire (`estProprietaire`) : console des données, modules par
rôle, suppression d'un compte, compte du propriétaire, approbation de ses
propres demandes. **On n'attribue qu'un rôle dont on détient tous les
droits** (`droitsHorsPortee` contre `droitsDuRoleCourant`, droits du rôle
avant restrictions) : la liste d'Utilisateurs ne propose pas les autres, et
`ajouterMembre` comme `changerRoleMembre` les refusent. Un gérant n'attribue
donc pas ce rôle.

**Menu par compte.** Sur `/membres/[id]`, section « Menu » : chaque entrée
de `GROUPES_MODULES` se masque pour UN compte (`memberships.entrees_masquees`,
tableau de `href`, action `basculerEntreeMenu`, droit
`organisation.membre.gerer`, tracée `membre.menu`). Masquer retire, n'accorde
jamais ; ni le propriétaire, ni soi-même, ni l'administration
(`entreeMasquable` : module `organisation`). L'entrée sort du menu, de
l'accueil, de la recherche, du guide, des raccourcis et du tableau de bord
(`groupesVisibles`, `raccourcisCompte`, `cheminMasque`), et `exigerEntreprise`
renvoie vers `/accueil?masque=1` toute page qui en relève, même par
l'adresse : le proxy passe le chemin dans l'en-tête `x-maria-chemin`.
L'entrée la plus précise décide (masquer « Trésorerie » laisse « Bon de
caisse ») ; la fiche d'un objet (`…/<uuid>`) reste ouverte si une autre entrée
du même module est visible (« Mon courrier » ouvre `/courrier/<id>`). Une
nouvelle entrée de menu se masque d'elle-même.

**Journal d'activité.** `accesJournal` (`src/lib/journal-acces.ts`) décide pour
la page et l'export : `organisation.journal.consulter` lit tout ;
`organisation.journal.equipe` (assistance de direction, migration 0178) ne lit
que les comptes de son équipe (`equipeDe`), sans le détail avant/après, ni à
l'écran, ni à l'export, ni par la recherche : un salaire s'y lirait.

**Adresses admises — règle stricte.** Seules deux sortes d'adresses ouvrent
la plateforme : `michael.kadio05@gmail.com`, seule adresse Gmail permise, et
les adresses du domaine exact `@maria-groupe.com`. Une seule fonction en
décide, `adresseAutorisee` (`src/lib/auth/identifiants.ts`), appliquée à la
connexion, à la session en cours (`lireSession`), à l'invitation d'un
membre, au « mot de passe oublié » et à l'installation. Tout nouveau chemin
qui crée un compte ou ouvre une session passe par elle.

Les colonnes d'abonnement d'`organizations` et la table
`paiements_abonnement` sont des vestiges : plus rien ne les lit.

## Console des données

`/donnees` (`src/modules/donnees/`, règles pures dans `regles.ts`) : toutes
les tables de l'entreprise, rangées par module, et pour chaque ligne voir,
modifier, désactiver (colonne `actif`), supprimer. **Réservée au
propriétaire** (`estProprietaire`, revérifié par la page ET chaque action ;
l'entrée de menu suit `organisation.parametres.gerer`).

Le catalogue (`catalogue.ts`) se lit dans le schéma Drizzle : toute table qui
porte `organization_id` y entre d'elle-même. Un nouveau schéma de module
s'ajoute à `GROUPES` pour se ranger sous son module, sinon il tombe dans
« Autres » et `tests/donnees.test.ts` échoue. Seul le catalogue nomme une
table ou une colonne dans une requête (`sql.identifier`), jamais la saisie.

Garde-fous, non négociables :
- un secret (`_hash`, `_chiffre`, mot de passe, clé privée) n'est jamais lu ;
- identifiant, entreprise, numéro, version, dates de suivi, clés étrangères
  et horodatages restent en lecture seule ; un montant se saisit en entier ;
- une ligne comptabilisée (colonne `ecriture*` renseignée) ou une pièce
  numérotée au statut figé (`STATUTS_FIGES`) ne se modifie ni ne se
  supprime : son module la corrige, par avoir ou contre-passation. La
  comptabilité, la numérotation, l'audit, les comptes et les rôles
  (`TABLES_LECTURE_SEULE`) se lisent seulement ;
- supprimer = corbeille (`deleted_at`), d'où l'on restaure. L'effacement
  définitif ne vaut que pour une ligne à la corbeille, sans numéro, que plus
  rien ne désigne ;
- chaque geste passe au journal d'audit (`donnees.*`, avant et après), avec
  `updated_at` et `version`.

Une ligne à la corbeille reste visible dans un écran de module qui ne filtre
pas `deleted_at is null` : quand un module gagne sa propre suppression, ses
requêtes filtrent les supprimées (cas des bons de caisse).

## Verrouillage après inactivité

**DÉSACTIVÉ partout** à la demande du propriétaire : `VERROUILLAGE_AUTOMATIQUE
= false` (`src/lib/auth/verrou.ts`). L'écran ne se voile plus de lui-même,
`sessionVerrouillee` ne lit plus que `verrouillee_le` (verrou demandé à la
main, qui reste), `signalerPresence` ne voile plus une session restée
inactive, et `/entreprise` ne propose plus de délai. La déconnexion après
30 minutes sans activité, elle, demeure. Ce qui suit décrit le mécanisme,
rétabli en remettant `true`.

Sans souris, clavier ni toucher pendant `organizations.delai_verrouillage_minutes`
(15 par défaut ; 5, 10 ou 15 sur `/entreprise`), l'écran se voile et ne s'ouvre
qu'avec le mot de passe ; la page reste montée, la saisie est conservée.
`exigerSession` refuse toute page et toute action à une session verrouillée
(`sessions.verrouillee_le`, ou `last_seen_at` plus vieux que délai + marge) :
recharger ne contourne pas le voile. Règles pures : `src/lib/auth/verrou.ts`.

**Déconnexion après 30 minutes sans activité** (`DECONNEXION_INACTIVITE_MINUTES`,
`sessionEchue`) : `lireSession` révoque la session et l'écran voilé part vers
`/connexion?expiree=1`. La durée de 30 jours n'est plus qu'un plafond. La
salle Meeting affichée (onglet visible, non voilée) envoie
`maintenirSession` chaque minute : `sessions.maintenue_le` les tient ouvertes
sans toucher `last_seen_at`, donc sans lever ni retarder le verrou de la
gestion.

**La salle Meeting est exemptée** : elle passe
`exigerEntreprise({ malgreVerrou: true })` — page, entrée, signal de
présence, « Terminer pour tous ». Toute nouvelle action appelée depuis la
salle doit en faire autant, sinon un onglet de gestion voisin qui se voile
cache la réunion. Elle vit hors de la coque de gestion, avec
`VerrouInactivite mode="presence"` : seul un verrou demandé à la main la
voile. Nulle part ailleurs.

## Bienvenue après la connexion

Une connexion réussie mène à `/bienvenue` (hors coque) : « Bonjour » de 4 h à
midi, « Bonsoir » ensuite, heure d'Abidjan, avec un message selon que c'est la
toute première connexion, la première du jour ou un retour (déduit de
`sessions.created_at`, `connexionPrecedente`). Textes et durée :
`src/lib/bienvenue.ts`. L'écran s'efface seul (`DUREE_BIENVENUE_MS`) vers la
page demandée avant la connexion (`suite`), sinon le tableau de bord ;
`/accueil` n'est pas une page demandée. Tableau vide pour le compte
(`tableauVide`) : accueil. Le mot de passe provisoire et le règlement
ramènent aussi à `/bienvenue`.

## Présences : pointage automatique

Tout compte qui ouvre un écran est pointé présent : `pointerApresReponse`
(`src/modules/presences/pointage.ts`) dans les coques gestion et accueil, la
salle Meeting et le signal de présence du verrou. La première activité du jour pose
l'arrivée, les suivantes la dernière activité ; au plus une écriture toutes
les cinq minutes par compte, APRÈS la réponse (`after`), jamais bloquante.
Pas seulement à la connexion : une session dure trente jours.

Onglet « Saisir une journée » (`/presences/saisie?jour=`, droit
`presences.gerer`) : reprise du cahier de présence, une ligne par
collaborateur en poste ce jour-là, arrivée et départ, motif commun ;
`pointerJournee` appelle `pointerManuellementPour` ligne par ligne. Les jours
et cases du registre y mènent ; le registre saute à un mois au choix.

Onglet `/presences/pointages` (un jour au choix). Droit à part
`presences.pointage.administrer` : corriger les heures d'un pointage (le
jour ne bouge pas, la ligne passe en « manuel », `refusCorrectionPointage`)
ou le mettre à la corbeille, motif obligatoire dans les deux cas, tracé
avant/après, personne prévenue. Un pointage supprimé reste supprimé : le
pointage automatique du jour met à jour la ligne sans toucher `deleted_at` ;
seul un pointage à la main (`pointerManuellementPour`) la rétablit.

Jours de congé en CENTIÈMES entiers (2,2 j = 220), jamais en flottant. Le jour
se calcule dans le fuseau de l'entreprise (`organizations.timezone`). La règle
d'acquisition vient du pays (`regleConges`) et reste « à vérifier » tant que
personne ne l'a attestée, comme le barème de paie.

**Qui décide** (organigramme du 30 décembre 2026) : `conges.valider` accorde
pour toute l'entreprise ; sans lui, un supérieur accorde les congés et
permissions de SON équipe, à tous les niveaux (`equipeDe`,
`src/modules/personnes/equipe.ts`), et valide de même ses rapports
journaliers. Qui administre sans accorder saisit une demande, pas un congé.

**Permissions et absences** (`/presences/permissions`, table
`demandes_permission`, règles pures dans `src/modules/presences/permissions.ts`) :
une permission couvre quelques heures d'un jour travaillé (départ, retour),
une absence une à 31 journées entières. Numéro `PERM-AAAA-NNNNN`, mêmes droits
que les congés (`conges.demander`, `conges.valider`). Le responsable accorde
en fixant le TRAITEMENT — payée, à récupérer, déduite des congés, non payée —
ou refuse avec motif. « Déduite des congés » fige `centiemes_deduits`
(minutes rapportées à la journée arrivée → départ des réglages) et
`soldesConges` les compte dans le pris. Aucun chevauchement avec un congé ni
avec une autre permission en cours ; régularisation par le salarié dans les
30 jours. Une absence accordée s'affiche « AU » au registre, pas « absent ».
Droit à part, `conges.permission.administrer` (le propriétaire et le gérant
d'office, tout rôle composé qui le coche) : voir celles de l'équipe, les
modifier (en attente ou accordée, même entamée : numéro et décision restent,
`centiemes_deduits` recalculés), les annuler, les mettre à la corbeille
(`deleted_at`, tout statut). Qui peut quoi : `gestesPermission`, même calcul
pour l'écran et l'action. Tracé avant/après, collaborateur prévenu.

Même chose pour les congés, droit à part `conges.administrer` : modifier
(nature, dates, demi-journées, motif, justificatif ; jours recomptés, pas
de plafond de solde), annuler, mettre à la corbeille. Règle :
`gestesConge` (`calcul.ts`). Un bulletin de paie déjà établi ne bouge pas :
il a figé les congés du mois ; seules les paies suivantes voient le
changement.

## Rôles fournis : modifier, supprimer

Qui détient TOUS les droits (`administreRolesFournis` sur
`droitsDuRoleCourant` : le propriétaire, le responsable informatique)
modifie et supprime aussi les rôles fournis, jamais celui de propriétaire
(`src/app/(gestion)/membres/roles/actions.ts`). Modifier un rôle fourni le
DÉTACHE : même identifiant (porteurs et postes le suivent), clé
`<cle>-modifie` (`cleDuRoleDetache`), `is_system` faux, droits dans
`role_permissions` ; une ligne témoin à la corbeille garde la clé
d'origine pour que `synchroniserDroits` ne recrée pas le préréglage.
Supprimer un rôle fourni le met à la corbeille (`roles.deleted_at`), refusé
s'il est porté ou désigné par un poste. Toute lecture de `roles` qui liste
ou attribue filtre `deleted_at is null`.

## Bulletins de paie : corriger après validation

Une paie validée a numéroté ses bulletins (`BUL-AAAA-MM-NNNN`) et passé
l'écriture du mois. Droit `personnes.paie.administrer` : ANNULER un bulletin
validé (`annulerBulletinDans`) contrepasse sa part de l'écriture du mois — ou
sa propre écriture s'il a été réédité — et son paiement s'il était payé ;
il garde son numéro, reste visible barré (`annule_le`, motif obligatoire) et
ne compte plus nulle part : toute requête qui cumule des bulletins filtre
`annule_le IS NULL`. RÉÉDITER (`reediterBulletinDans`) émet un nouveau
bulletin du même mois sous le numéro suivant, sur le barème appliqué ce
mois-là, avec sa propre `ecriture` et `remplace_id`. « Modifier » un bulletin
validé = annuler + rééditer, dans une transaction. Refusé dès que la CNPS ou
l'impôt du mois sont versés (`refusAnnulationBulletin`) : on corrige alors par
un rappel le mois suivant. Corrections datées du jour, jamais avant la fin du
mois de paie (`dateCorrectionPaie`). Un bulletin numéroté ne se supprime
jamais ; en préparation, « Supprimer » le retire (suppression logique, qui
tient à la préparation suivante). Unicité par collaborateur et par mois :
index partiel sur les bulletins non annulés. Règle unique : `gestesBulletin`.

## Salaire convenu : en brut ou en net

`employees.net_convenu` nul : l'accord porte sur `salaire_base`, le brut. Porté,
il fait foi et `salaire_base` s'en déduit (`brutPourNet`, `paie/calcul.ts`), au
franc près : un franc de brut ajoute au plus un franc de net, donc aucun net
n'est sauté. Le net convenu vaut pour un mois complet, hors primes, indemnités
et retenues ; une absence se retient sur le brut.

Le brut suit : préparation et validation du mois, parts changées sur le
bulletin, situation familiale de la fiche, barème enregistré
(`recalerBrutsDans`). Le bulletin recopie `net_convenu` ; rééditer avec un
autre salaire de base l'efface, le brut saisi fait foi. Proposé en Côte
d'Ivoire seulement (`netConvenuPossible`), où la paie existe.

## Bons de paiement des intervenants : corriger

`src/modules/personnes/correction-bons-paiement.ts`. Droit
`personnes.paiement.administrer` : modifier (montant ou moyen changés →
contre-passation et nouvelle écriture, datées du jour ; référence et notes
seules → aucune écriture, `bonToucheArgent`), annuler (motif, contre-passation,
`annule_le` : le bon reste visible barré et sort du « réglé », donc du reste
dû), supprimer (corbeille, contre-passation d'abord s'il n'était pas annulé).
Toute somme de `bons_paiement` filtre `annule_le IS NULL`. Règle :
`gestesBonPaiement` (`paie.ts`). Liste en bas de `/rh/intervenants`.

## Bons de caisse : administrer

Modifier, annuler et supprimer un bon de caisse existaient
(`src/modules/tresorerie/correction-bons.ts`) pour son demandeur et qui
approuve. Droit à part `tresorerie.bon.administrer` : touche à TOUS les bons,
même décaissés (contre-passation datée du jour), sans les approuver — un bon
approuvé qu'il modifie repasse à l'approbation (`peutApprouver` ne lit que
`approuve`). Passé en `administre` dans l'acteur (`exigerDroitSur`,
`annulerBonDans`). Voit tous les bons, entre en Trésorerie par la caisse.

Aperçu du bon DANS la coque de gestion (`/tresorerie/caisse/bons/[id]`, qui
s'efface à l'impression ; `/imprimer/bon-caisse/[id]` y redirige), visas
nommés comme pour le bon de commande interne et datés : le décaissement pour
le bénéficiaire, l'approbation pour la comptable et la PDG.

Même aperçu pour l'avance au personnel (`/tresorerie/caisse/avances/[id]`,
`avanceTresorerie`), visas datés de la remise. Onglet « Tableau de caisse »
(`/tresorerie/caisse/tableau`, `tresorerie.consulter` ou
`tresorerie.caisse.tenir`) : relevé d'une caisse sur une période
(`releveCompte`), regroupé par jour (`tableauDeCaisse` : report, totaux du
jour, solde du soir), solde final en lettres, visas du caissier (responsable
du compte), de la comptable et de la PDG.

## Bons de commande internes : administrer

Droit `tresorerie.commande.administrer`, même logique que
`tresorerie.bon.administrer` : modifier, annuler, supprimer tout bon de
commande interne quel que soit le demandeur (`administre` dans l'acteur de
`creation-commandes-internes.ts`), sans approuver ; voit tous les bons.

Remise en % (points de base) ou en francs, sur une ligne
(`lignes[].remise`, JSON) ou sur le bon (`remise_mode`, `remise_valeur`) ;
`total` est le NET, jamais nul (`lireRemiseCommande`). Aperçu DANS la coque
de gestion (`/tresorerie/caisse/commandes/[id]`, qui s'efface à
l'impression ; `/imprimer/commande-interne/[id]` y redirige). Visas nommés
d'après le Personnel (`titulairesDesPostes` : postes Comptable et PDG) et
datés : le bon pour le bénéficiaire, l'approbation pour les visas.

## Dépenses de projet : administrer

`src/modules/projets/correction-depenses.ts`. Le demandeur modifie ou
supprime sa demande tant qu'elle attend. Droit `depense.administrer` :
modifier toute dépense (payée : montant, nature, TVA ou projet changés →
contre-passation et nouvelle écriture datées du jour, sur le même compte de
trésorerie, `depenseToucheEcriture`), annuler même payée (motif,
contre-passation, `annulation_ecriture` ; elle reste visible, barrée),
supprimer (corbeille, contre-passation d'abord si payée). Une dépense
approuvée modifiée par qui ne peut l'approuver repasse à l'approbation.
Règle : `gestesDepense` (`calcul.ts`).

## Factures fournisseurs : administrer

`src/modules/achats/correction-factures.ts`. `achats.facture.saisir` annule
une facture non réglée. Droit `achats.facture.administrer` : modifier
(lignes changées → contre-passation et nouvelle écriture datées du jour,
pièces `FF-…-C1`, `-C2`… ; jamais sous le déjà réglé, `refusTotalFacture` ;
numéro, dates, échéance seuls → aucune écriture, `lignesFactureChangent`),
annuler même réglée (motif ; contre-passe chaque règlement, du plus récent
au plus ancien, puis la facture ; `reglements_fournisseur.annule_le`,
`annulation_ecriture`, lettrage du 401), supprimer (corbeille, mêmes
contre-passations d'abord si elle n'était pas annulée). Toute somme de
`reglements_fournisseur` filtre `annule_le IS NULL`. Le fournisseur ne
change pas. Règle : `gestesFacture` (`calcul.ts`).

## Factures clients : administrer

`src/modules/facturation/correction-factures.ts`. Une facture émise ne se
réécrit jamais. `commercial.piece.annuler` l'annule par avoir tant
qu'aucun règlement n'est reçu. Droit `commercial.facture.administrer` :
« Modifier » = rectifier (`corrigerFactureDans`) — règlements contrepassés
(`reglements_piece.annule_le`, pièces `FAC-…-R1`…), avoir sur l'ancienne,
nouvelle facture émise sous le numéro suivant (`remplace_id`), règlements
reportés dessus, datés du jour, sur le compte qui les avait reçus ; même
client, jamais sous l'encaissé. Annuler même réglée (règlements
contrepassés, puis avoir). Supprimer : annule d'abord si émise, puis met la
facture ET son avoir à la corbeille (le CA des commissions reste juste).
Toute somme de `reglements_piece` filtre `annule_le IS NULL`. Règle :
`gestesFactureClient` (`calcul.ts`).

## Devis : administrer

Même module (`correction-factures.ts`, `annulerDevisDans`,
`modifierDevisDans`, `supprimerDevisDans`). `commercial.piece.gerer`
annule un devis envoyé, pas encore accepté. Droit
`commercial.devis.administrer` : modifier un devis envoyé, accepté ou
refusé (nouvelle version émise sous le numéro suivant, `remplace_id` ;
l'ancienne passe annulée, « Remplacé par … »), annuler, supprimer
(corbeille). Un devis converti (facturé) ne se touche plus. Règle :
`gestesDevis` (`calcul.ts`).

## Avoirs : administrer

`annulerAvoirDans`, `supprimerAvoirDans` (`correction-factures.ts`), droit
`commercial.avoir.administrer`. Annuler un avoir émis : écriture
contrepassée (`AVO-…-A`), retour en stock défait, lettrage 411 de la
facture et de l'avoir défait puis refait, la facture d'origine repasse
« émise ». Refusé si la facture a une rectificative (`remplace_id`).
Supprimer : annule d'abord s'il est émis, puis corbeille. Un avoir ne se
modifie pas. Les commissions ignorent un avoir annulé. Règle :
`gestesAvoir` (`calcul.ts`).

## Avoirs partiels et avoirs des fournisseurs

**Client** (`facturation/avoirs-partiels.ts`) : un avoir partiel reprend des
quantités de lignes, la facture reste `emise`. C'est cela qui le distingue de
l'avoir total, dont la facture est `annulee`. `pieces_commerciales`
`.avoirs_partiels` (TTC) et `.avoirs_partiels_ht`, refaits par
`recalculerAvoirsDans` depuis les avoirs émis, jamais écrits ailleurs.
`net_a_payer` les déduit : le reste dû se calcule TOUJOURS sur `net_a_payer`.
Le chiffre d'affaires se somme en `total_ht - avoirs_partiels_ht`, à la date
de la facture ; les commissions, elles, soustraient les pièces `avoir`.
`lignes_piece.ligne_origine_id` relie la ligne d'avoir à celle de la facture.
Jamais au-delà du reste dû (deux francs d'arrondi de TVA tolérés), jamais sur
une facture de situation. Une facture qui en porte ne s'annule, ne se rectifie
et ne se supprime pas.

**Fournisseur** (`achats/avoirs.ts`, table `avoirs_fournisseur`) : montant HT
repris par ligne, écriture d'achat contrepassée pour cette part, sans effet
sur le stock. `factures_fournisseur.avoirs` et `.avoirs_ht` se déduisent de
toute dette et de tout coût : `total_ttc - avoirs - règlements`. Droits :
saisir ou administrer les factures ; annuler un avoir, administrer.

## Tâches répétées

`taches_recurrentes`, `taches/recurrences.ts` : un modèle crée une tâche
ordinaire (`taches.recurrence_id`) à l'approche de chaque échéance, depuis
`lancerRappels`. Les dates se comptent depuis la PREMIÈRE échéance
(`recurrences-regles.ts`) : un 31 revient au 31 après février. Un serveur
éteint ne rattrape pas les échéances passées. L'exécutant parti du Personnel,
ou l'auteur sans accès, arrête le modèle et prévient.

## Bons de commande fournisseurs : administrer

`src/modules/achats/creation.ts` (`modifierCommandeDans`,
`annulerCommandeDans`, `supprimerCommandeDans`, paramètre `administre`).
`achats.commande.gerer` : brouillon modifié ou supprimé, commande annulée
sans réception ni facture active. Droit `achats.commande.administrer` :
modifier une commande ENVOYÉE sans réception ni facture (réceptions et
factures pointent ses lignes), abandonner le reliquat d'une commande
`partielle` (annulée, le reçu reste), supprimer (corbeille) toute commande
sans réception ni facture active. Règle : `gestesCommande` (`calcul.ts`).

## Réceptions : administrer

`src/modules/achats/correction-receptions.ts`, droit
`achats.reception.administrer`. Modifier (quantités, date, bordereau) :
un mouvement de stock par écart, daté du jour, pièce `BR-…-C`
(`refusQuantitesReception` : jamais au-delà du commandé, jamais sous le
facturé). Annuler (motif, `receptions_achat.annule_le`) : tout ressort du
stock, la réception ne compte plus dans le reçu (`lignesSuivies` exclut
les réceptions annulées ou supprimées), le statut de la commande est
recalculé. Supprimer : annule d'abord, puis corbeille. Règle :
`gestesReception` (`calcul.ts`).

## Mouvements de stock : administrer

`src/modules/stock/correction-mouvements.ts`, droit
`stock.mouvement.administrer`, seulement pour une saisie manuelle
(`origine_type` nul). Un mouvement reste immuable : annuler = contre-mouvement
de quantité opposée (origine `mouvement_annule`, pièce `…-A`, daté du jour)
et `annule_le` sur la ligne ; modifier = annuler puis ressaisir (pièce
`…-M`, même article, dépôt et sens) ; supprimer = annuler puis corbeille de
la ligne ET de son contre-mouvement. Un transfert se traite d'un bloc
(`groupe_id`). Ce qui vient d'une pièce se corrige par la pièce. Règle :
`gestesMouvement` (`gestes.ts`).

## Point des charges fixes

`charges_recurrentes.genre` (abonnement, facture, loyer, assurance, autre ;
`GENRES_CHARGE`). Bouton « Charges fixes » de `/tresorerie/charges` vers
`/tresorerie/charges/fixes` (`tresorerie.consulter`) : salaires du mois
(`salairesDuMois` : paie non annulée si elle existe, sinon somme des salaires
de base en poste), charges fixes actives par type avec l'état de l'échéance
du mois (`etatEcheanceDuMois`), totaux dû / payé / reste
(`totauxChargesFixes`).

## Avances au personnel : corriger

`src/modules/tresorerie/correction-avances.ts`. Droit
`tresorerie.avance.administrer` : modifier (caisse ou montant changés →
contre-passation de la remise et nouvelle remise, datées du jour ; jamais sous
le déjà régularisé, `refusMontantAvance`, et l'avance se solde ou se rouvre
selon le reste), annuler (motif ; contre-passe la remise ET chaque
régularisation, de la plus récente à la plus ancienne ; `annule_le`, elle
reste visible barrée et ne se régularise plus), supprimer (corbeille, mêmes
contre-passations d'abord si elle n'était pas annulée). Pièces de correction
`AV-AAAA-NNNNN-C1`, `-C2`… Toute requête sur les avances ouvertes filtre
`annule_le IS NULL`. Règle : `gestesAvance` (`calcul.ts`).

## Dossier du collaborateur : pièces et documents administratifs

Natures de pièce (`src/modules/personnes/pieces.ts`, enum
`nature_piece_employe`) : en plus des anciennes, `reglement_interieur`
(signé, fichier exigé, bouton « Joindre le règlement intérieur »),
`carte_consulaire`, `certificat_residence`. Pièce d'identité à l'embauche :
`PIECES_IDENTITE` (CNI, passeport, carte consulaire, permis) ; un permis
porte ses catégories en `precision` (`categoriesPermis`, cases A à E).
`employees.telephone_professionnel` : le « contact professionnel », distinct
du téléphone personnel ; `fusionnerNumeros` le range en « professionnel »,
donc visible de tous dans l'annuaire.

Documents administratifs (`DOCUMENTS_ADMINISTRATIFS` : casier judiciaire,
certificat de résidence, extrait de naissance, carte CMU) : `suiviDocuments`
dit, pour chacun, à fournir / fourni / à renouveler (30 jours) / périmé /
sans péremption saisie, sur la pièce la plus récente. Fiche du collaborateur
(section du dossier) et vue d'ensemble `/rh/documents` (droits du dossier).

Bons de caisse : « Annuler le décaissement » (`annulerDecaissementDans`, qui
tient la caisse, approuve ou administre ; motif) contrepasse l'écriture, rend
l'argent à la caisse et remet le bon à « approuvé » ; redécaissé, sa pièce
prend le rang suivant (`BC-…-N`).

**Jour férié par note de service** (`/presences/notes`, table
`notes_service`, règles pures dans `notes-regles.ts`, base dans `notes.ts`) :
la direction déclare fériée et payée une journée travaillée d'ordinaire. Qui
tient les présences ou l'agenda de la direction prépare ; seul
`budgets.direction.valider` publie et annule. Publier attribue
`NDS-AAAA-NNNNN`, pose les jours dans `jours_feries` avec `note_id` et prévient
tous les comptes, dans cet ordre. Registre, planning, congés et paie lisent
`jours_feries` : rien d'autre à brancher. Annuler retire les seuls jours que la
note a posés ; un tel jour ne se retire pas depuis les Réglages. Un congé déjà
accordé garde son décompte. Un jour férié, personne n'est en retard.

## Planning commun, agenda de la Présidente, plannings de département

`src/modules/planning/`. Tous les comptes lisent `/planning` (droits
`planning.utiliser` et `planning.equipe.consulter` dans `DROITS_DE_TOUS`) :
qui fait quoi, qui est sorti, qui est disponible, heure par heure.

- **On ne copie rien.** Congés, permissions, missions, perdiem, réunions,
  tâches, visiteurs, prospection, fiches de chantier, agenda, plannings de
  département validés et semaines types se LISENT dans leur module
  (`periodesDeduites`, `requetes.ts` ; règles pures dans `deduites.ts`). Un
  nouveau document daté s'y ajoute par une `periodeX`, une entrée de
  `SOURCES` et sa requête ; jamais en écrivant dans `creneaux_planning`.
- **Ce qui reste masqué** : nature d'un congé, motif d'une permission,
  montant d'un perdiem, nom d'un visiteur ou d'un prospect, objet d'un
  rendez-vous confidentiel. Titre et lieu d'une tâche ou d'une mission se
  lisent de tous. Le masquage se fait au serveur, pas à l'affichage.
- `sansHeure` (tâche sans heures) et `habituel` (semaine type au bureau)
  informent sans rendre indisponible : `etatActuel` les ignore.
- **Agenda** (`/planning/agenda`, droit `planning.direction.gerer` : PDG et
  assistance de direction, pas le Gérant). Titulaire : `titulaireAgenda`
  (réglage, sinon le compte PDG). Un rendez-vous ordinaire ne prend jamais
  une place occupée ; un IMPRÉVU passe toujours, et ce qu'il heurte devient
  « à replacer », se décale, ou s'écourte s'il est entamé (`effetUrgence`).
  Tout passe par le verrou `verrouiller(tx)` ; dans la transaction, on ne lit
  que par `tx`, sinon la connexion unique de PGlite se bloque.
- **Programmes** (`programmes_agenda`) : portée `direction`, appliqués ils
  posent de vrais rendez-vous (index unique `programme_id, cle_programme`) ;
  portée `equipe`, ce sont les SEMAINES TYPES d'un métier, attribuées par
  `semaines_types` et lues en direct, une à la fois par personne. Une absence
  ou un jour férié les efface. Modèles de départ : `modeles.ts`.
- **Départements** (`plannings_departement`, `PLD-AAAA-NNNNN`) : brouillon,
  proposé, validé ou à corriger, sur des projets `en_cours`. Le département
  propose, le droit `planning.departement.valider` décide, jamais sur sa
  propre proposition sauf le propriétaire (`gestesDepartement`).
- **Suivi de la Présidente** (`/planning/agenda/suivi`, à qui tient
  l'agenda ; `suivi-regles.ts`, `suivi.ts`) : UN registre (`suivi_direction`),
  trois lectures d'après les modèles de l'assistante : réunions (tirées de
  l'agenda), décisions, plan d'action de la semaine en huit rubriques. Rien ne
  se recopie d'une semaine à l'autre : une ligne figure au plan de sa première
  semaine jusqu'à sa clôture (`auPlan`). Confiée à un collaborateur, elle
  devient une tâche ; le statut se lit des deux côtés (`statutEffectif`).
  Impression paysage `/imprimer/suivi-direction?vue=&semaine=`.

## Anniversaires des collaborateurs

`src/modules/personnes/anniversaires.ts` (règles pures) et
`anniversaires-annonces.ts` (base, cloche). Source : `employees.date_naissance`
des salariés en poste. Jour civil dans le fuseau de l'entreprise ; né un
29 février, fêté le 28 les années non bissextiles. Tout compte actif est
prévenu une fois dans les 7 jours qui précèdent, puis le jour même. La
direction (propriétaire et droit `personnes.salarie.gerer`) l'est avec l'âge,
et pour tous ; l'équipe sans l'âge, seulement si
`employees.anniversaire_annonce` (case de l'état civil). La personne ne reçoit
pas le rappel, mais les vœux le jour venu. Aucune tâche planifiée :
`annoncerApresReponse` dans les coques gestion et accueil (au plus une fois
par demi-heure et par processus), et l'index unique de
`anniversaires_annonces` fait partir chaque annonce une seule fois.
Affichage, pour tous : page `/anniversaires` (menu Équipe, droit
`planning.utiliser`), bandeau de l'accueil, calendrier du mois du planning.

## Règlement intérieur : lecture bloquante

`src/modules/reglement/` (règles pures dans `regles.ts`). Les RH (droit
`reglement.gerer`) rédigent une version article par article — un seul
brouillon à la fois, repris du texte de la dernière publiée — puis la
publient avec une date d'effet, jamais antérieure au jour (fuseau de
l'entreprise). La publication attribue le numéro (`document_sequences`, clé
`reglement`) et fige le texte : corriger, c'est publier une nouvelle version.
Tout le monde est prévenu dans la cloche.

**Le blocage vit dans `exigerEntreprise`**, à chaque page et à chaque action
(pas dans un layout, qui ne se rejoue pas d'une page à l'autre) : tant que la
version en vigueur n'est pas acceptée, tout renvoie vers `/lecture-reglement`,
hors coque, où « J'ai lu et j'accepte » ne se coche qu'une fois le texte
parcouru. L'acceptation est horodatée, une par version et par compte
(`reglement_acceptations`, IP et appareil). Une version publiée à l'avance
se lit et s'accepte dès sa publication, et ne bloque qu'à sa date d'effet.
`malgreReglement` exempte l'écran de lecture, la garde des droits et les
actions de la salle Meeting — nulle part ailleurs. Un module coupé ne bloque
personne.

`reglement.consulter` est dans `DROITS_DE_TOUS` : `droitsActifs` et
`utilisateursAyantDroit` l'ajoutent à tout rôle, préréglé ou composé, avant
les restrictions ; il ne se propose pas à la composition d'un rôle. Suivi des
lectures et relance (une par heure au plus) sur `/reglement/versions/[id]`.

## Guide d'utilisation

`src/modules/guide/`. Le guide de L'APPLICATION, écrit dans le code : un
chapitre par entrée du menu (`chapitres-*.ts`, champ `entree` = `href` de
`GROUPES_MODULES`), plus ceux de tous (premiers pas, règlement). **Même
filtre que le menu** (`chapitresPour` sur `groupesVisibles`) : on ne lit que
les modules qu'on peut ouvrir. Une entrée de menu ajoutée appelle son
chapitre ; `tests/guide.test.ts` vérifie que chaque chapitre pointe une
entrée réelle et que chaque question a sa bonne réponse.

Parcours du nouveau venu : chaque chapitre se marque lu (`guide_lectures`),
puis le quiz (`guide_quiz`, 80 % pour réussir) tire au plus 12 questions de
SES chapitres, une par chapitre d'abord. La graine est le compte et le
numéro d'essai : l'écran et la correction serveur tirent les mêmes
questions, les bonnes réponses ne descendent jamais au navigateur. Suivi par
les RH (`guide.suivre`) sur `/guide/suivi`. `guide.consulter` est dans
`DROITS_DE_TOUS`.

Aide « ? » de la barre du haut (`AideContextuelle`, coque de gestion) : la
section dont le `chemin` couvre l'écran, sinon le chapitre de l'entrée.

Captures annotées : `pnpm guide:captures` (`src/scripts/captures-guide.ts`)
photographie chaque `capture` déclarée sur une base de DÉMONSTRATION, place
les repères numérotés d'après leurs sélecteurs et écrit
`public/guide/*.jpg` et `captures.json`. Toute adresse e-mail est masquée
avant la prise ; revoir chaque image avant de la committer. Jamais contre la
production.

## Visiteurs

`src/modules/visiteurs/` (règles pures dans `regles.ts`). Plusieurs points
d'accueil (`accueils` : siège, chantiers, sites miniers), chacun son
registre et ses agents (`accueils_agents`) : `visiteurs.accueillir` ne voit
que les accueils qu'il tient, `visiteurs.superviser` tous (`accesVisiteurs`,
même règle pour pages et actions). `visiteurs.annoncer` annonce un
rendez-vous ; le visiteur reçoit par WhatsApp un lien public signé
(`/consulter/<jeton>`, objet `visite`) vers son QR d'entrée.

Visite numérotée `V-AAAA-NNNNN` (`document_sequences`, clé `visite`),
statuts attendue → présente → sortie, ou annulée ; jamais de retour. La pièce
est exigée à l'arrivée selon l'accueil (`piece_exigee`). La personne visitée
est prévenue dans la cloche.

Reprise du cahier papier (18 décembre 2026) : le formulaire d'arrivée porte
jour, heure d'arrivée (vide : maintenant) et heure de départ
(`horairesVisite`). Une date passée exige les deux heures ; avec un départ,
la visite naît « sortie », sans pièce exigée ni personne prévenue, numérotée
dans l'année de sa date (« Ajouter une visite » sur le registre). Le registre
s'imprime sur papier à en-tête (`/imprimer/registre-visiteurs`) : écran et
feuille lisent les mêmes filtres par `lireRegistreVisites`. « Modifier » sur la fiche (`modifierVisitePour`) corrige
identité, motif, pièce et heures, tracé avant/après. Photos recto, verso et visiteur prises par la
caméra : RETIRÉES le 29 décembre 2026 à la demande du propriétaire, le numéro
de la pièce suffit (données personnelles, loi 2013-450, ARTCI). Ne pas les remettre.

**Toutes les photos d'avant sont effacées**, sur sa décision du même jour :
`purgerApresReponse` dans la coque de gestion (au plus une fois l'heure et
par processus), fichiers d'abord, puis chemins à nul et
`photos_effacees_le` ; le registre reste. Badge au format carte
(`/imprimer/badge-visiteur/[id]`) dont le QR porte seulement
`/visiteurs/badge/<jeton>` : scanné par l'accueil, il ouvre la fiche, prête
pour l'arrivée ou la sortie. `/visiteurs/presents` : la liste d'évacuation.

Les QR viennent de `src/lib/qr.ts`, encodeur maison sans dépendance (mode
octet, versions 1 à 40), vérifié contre OpenCV à son écriture.

## Courrier et colis

`src/modules/courrier/` (règles pures dans `regles.ts`), table `plis` —
distincte de `courriers`, les lettres RÉDIGÉES du module Documents. Registre
unique : `CA-AAAA-NNNNN` à l'arrivée, `CD-AAAA-NNNNN` au départ
(`document_sequences`, clés `courrier:CA` et `courrier:CD`). Arrivée :
enregistré (secrétariat, `courrier.enregistrer`, scan par la caméra ou PDF)
→ imputé (direction, `courrier.imputer` : personne, service, instructions,
délai ; réimputable) → reçu (accusé par l'imputé) → traité (note, pli de
réponse). Départ : à expédier → expédié (transporteur, suivi) → remis
(nom et photo de la décharge). Chaque pli porte une étiquette QR
(`entity_codes`, type `pli`) qui mène à `/courrier/code/<jeton>`.

`courrier.recevoir` est dans `DROITS_DE_TOUS` : chacun voit le courrier qui
lui est imputé. Un pli confidentiel masque objet et scan (`masquer`,
`accesCourrier.voitContenu`) à qui ne l'impute, ne le reçoit ni ne l'a
enregistré. Relance des imputés en retard : `relancerApresReponse` dans la
coque de gestion, au plus une vérification par heure et une relance par jour
et par pli (`derniere_relance_le`).

## Courriers rédigés

`src/modules/courriers/` (règles pures dans `regles.ts`), sur la table
`courriers` du module Documents (numérotation, papier à en-tête, police :
`src/modules/documents/courriers.ts`). Distinct des `plis`, le courrier
physique reçu ou expédié. `courrier.rediger` est dans `DROITS_DE_TOUS` : tout
compte écrit ou importe. `documents.courrier.rediger` tient les courriers des
AUTRES. Un confidentiel ne se lit que par son auteur, son signataire, ses
destinataires et le propriétaire (`voitCourrier`).

Import : le texte se lit DANS le navigateur (`src/components/courriers/extraire.ts`) :
Word par `texte-fichier.ts`, PDF par pdfjs, photo et PDF scanné par
Tesseract servi depuis `public/ocr` — copie exacte des paquets npm, vérifiée
par `tests/courriers-lecture.test.ts` : à recopier à chaque mise à jour.
`lecture.ts` range ensuite le texte dans les champs ; ce qui n'entre nulle
part se montre (`ecarte`), jamais ne se tait. Le fichier reste joint
(`original_chemin`).

Imputation : une ligne d'`imputations_courrier` par département
(`services`), chacune avance seule : à recevoir → reçu → traité avec sa
réponse, qui peut être un autre courrier (`en_reponse_a`, remis ensuite).
L'auteur ne répond pas à son propre courrier. Département sans compte : qui
tient `courrier.imputer` répond, sauf confidentiel. Imputé, envoyé ou remis,
un courrier ne se modifie plus. Envoi à l'extérieur par lien signé de 60 jours
(`/consulter/<jeton>`), consigné dans `envois_courrier`. Relance quotidienne
des retards (`relancerCourriersApresReponse`, coque de gestion).

## Transmissions

`src/modules/transmissions/` (règles pures dans `regles.ts`). Bordereau
`BT-AAAA-NNNNN` (`document_sequences`, clé `transmission`), pièces en JSON
(désignation, référence, indice de révision, exemplaires, original, avis,
observation), mention (attribution, avis, signature, visa…). Trois sens :
interne (transmise → accusée par le seul destinataire → traitée, son retour),
sortante (à transmettre avant `date_limite` → transmise → accusée, décharge et
signataire → traitée, avis du bureau de contrôle) et entrante (attendue d'une
entreprise avant `date_limite` → reçue → traitée). L'avis d'ensemble est le
plus sévère des avis des pièces. Relance quotidienne au responsable des
obligations en retard (`relancerApresReponse`, coque de gestion).
`transmissions.recevoir` est dans `DROITS_DE_TOUS`. Bordereau A4 imprimable
(`/imprimer/bordereau/[id]`) avec cases « remis par » / « reçu par » et QR.

## Magasins de chantier

`src/modules/magasin`, écrans `/magasin`, menu « Terrain / BTP ». Un projet a
un ou plusieurs **sites** (`sites_projet`), un site a un ou plusieurs
magasiniers (`magasiniers_site`) et un magasinier plusieurs sites. Ouvrir un
site crée son dépôt : le module réutilise le moteur du Stock (dépôts,
articles, `enregistrerMouvementDans`), jamais ses écrans, qui restent coupés.

- **Un bon, puis une acceptation.** `bons_magasin` (BE-/BS-AAAA-NNNNN) ne
  touche pas au stock ; `deciderBonPour` écrit les mouvements, origine
  `bon_magasin`. L'auteur ne décide jamais son bon (`peutDecider`). Décident :
  chef de projet, superviseurs du projet, `magasin.superviser`, et pour une
  arrivée d'un autre site le magasinier du lieu. Accepter moins se justifie ;
  accepter plus se refuse.
- **Un transfert est deux bons** : la sortie acceptée crée le bon d'arrivée ;
  refusé, il rend la marchandise au site de départ.
- **Un prêt** se solde par des bons de retour (`bon_origine_id`) ; rendu hors
  service, il est soldé sans rentrer en rayon.
- **Annuler** compense chaque mouvement par son contraire. Un stock négatif se
  montre (« Entrée oubliée ? »), il ne bloque pas.
- **Aucun prix** dans le module. Le préréglage Magasinier n'a plus ni
  `stock.*` ni `achats.*` : ils feraient bouger la marchandise sans bon accepté.
- `ACCES_MAGASIN` (regles.ts) est le tableau « Qui peut faire quoi » : le tenir
  à jour avec les règles.
- Pas encore relié : la réception d'une commande d'achat (à ne pas saisir en
  double) et le coût des sorties dans la marge du chantier.

## Expression de besoins

`src/modules/besoins/` (règles pures dans `regles.ts`). Un formulaire
`EB-AAAA-NNNNN` (`document_sequences`, clé `expression_besoin`) porte
plusieurs lignes (`lignes_besoin`), chacune adressée à un département
(`services`). Le département d'un compte est celui de sa fiche au Personnel
(`employees.service`), jamais recopié. Chaque ligne avance seule : en attente
→ acceptée → fournie, ou refusée avec motif ; réorientée tant qu'elle attend ;
annulée par le demandeur. Tout collaborateur du département répond, sauf à sa
propre demande (`peutTraiter`) ; `besoins.superviser` répond pour tous et
reçoit ce que personne d'autre ne peut traiter. `besoins.exprimer` est dans
`DROITS_DE_TOUS`. Accepter n'engage pas d'argent : l'achat garde son circuit
(bon de caisse, commande interne, Achats).

## Ordres de mission

`src/modules/ordres-mission/` (règles pures dans `regles.ts`). À ne pas
confondre avec `missions` (travail de terrain par étapes). `OM-AAAA-NNNNN` est
numéroté à la première soumission. Circuit : brouillon → soumis (à réviser) →
révisé (à valider) → validé (chez la comptabilité) → réglé ; renvoi, rejet et
annulation exigent un motif. `gestesOrdre` décide seul de qui fait quoi, et
l'écran comme l'action passent par lui. Droits : `missions.ordre.emettre`
(tous), `.reviser` (Assistant(e), direction), `.valider` (direction), `.regler`
(comptabilité). Nul ne révise ni ne valide sa demande ou son propre départ,
sauf propriétaire et PDG. Règlement intérieur, article 11 : la PDG signe, ou
l'assistant(e) dans la limite de sa délégation. Cette délégation se donne par
le droit `.valider` et un pouvoir de dépense, sans code.

- Seuls les départements `services.ordres_mission` émettent ; la direction les
  choisit sur `/ordres-mission/departements`.
- `refusPlafond` est vérifié à la validation, sur le total.
- La mise en paiement crée, dans une transaction, un perdiem à payer par
  missionnaire (`attribuerDans`, montant figé de l'ordre, pas du barème du
  jour) et un bon de caisse approuvé pour les frais, au chef de mission. Rien
  n'est écrit en comptabilité avant le paiement de ces pièces.
- L'ordre s'imprime seulement une fois validé (`/imprimer/ordre-mission/[id]`).
- Au planning, l'ordre validé donne « En mission » ; ses perdiems en sont
  exclus pour ne pas compter le déplacement deux fois.

## Audit interne

`src/modules/audit-interne/`. Deux sources jamais mêlées : les CONTRÔLES
(`CONTROLES` dans `regles.ts`, un lecteur par clé dans `detection.ts`) se
calculent sur les vraies pièces ; les POINTS sont déclarés par quelqu'un et
expirent (`moisValables`). Un contrôle nouveau s'ajoute au catalogue, et le
typage réclame son lecteur. Un lecteur qui échoue rend « panne » sans gêner
les autres ; `examines: 0` rend « rien », et `impossible` dit pourquoi
l'application ne peut pas conclure : aucun des trois ne compte comme conforme.

La `cle` d'une cible ne change pas d'un jour à l'autre : une justification
(`justifications_audit`) s'y accroche. Elle retire l'élément de la liste, pas
du rapport. Une correction (COR-AAAA-NNNNN) déclarée faite est relue par son
contrôle (`verifierCorrection`). Un audit arrêté (AUD-AAAA-NNNNN) garde le
texte d'alors dans `contenu` et ne se recalcule jamais.

Les règles propres à un pays portent `pays: "CI"`. Une règle lue ailleurs
qu'au texte officiel porte `aConfirmer`, et l'écran le dit. Ne jamais écrire
que l'audit protège d'un redressement, ni ajouter de quoi cacher ou antidater
une pièce.

Accès : administrateur et PDG, pas l'associé ni le gérant. La PDG décide
compte par compte (`acces_audit`), par le même mécanisme que le bilan
(`src/lib/droits/acces-pdg.ts`). Le responsable d'une correction la voit et y
répond sans ce droit.

## Cabinets consultants

`src/modules/consultants/` (règles pures dans `regles.ts`). Un cabinet suit
l'entreprise sous contrat ; un prestataire vient pour une prestation. La fiche
(`cabinets_consultants`) s'adosse à un tiers fournisseur : coordonnées et
contacts y restent, ses factures passent par Achats. Missions `MC-AAAA-NNNNN`,
rencontres, pièces et recommandations pointent vers le cabinet.
`consultants.consulter` ne voit ni honoraires ni contrats, retirés dès
`requetes.ts` ; `consultants.gerer` tient tout. Le responsable d'une
recommandation la voit et y répond sans aucun droit sur le module. Les pièces
ne vont pas dans Documents, que d'autres comptes lisent. Rappels :
`rappelePour` garde la date annoncée, la repousser relance le rappel. Le
cabinet n'a pas de compte dans l'application.

## Contacts : l'annuaire interne

`src/modules/contacts/` (règles pures dans `regles.ts`). Tables
`adresses_pro` (adresses `@maria-groupe.com`, passées par `adresseAutorisee`)
et `numeros_collaborateurs`. Une adresse s'affecte au SERVICE d'abord
(`service_id`), puis à un collaborateur de CE service (`employee_id`, contrainte
`adresses_pro_titulaire_a_un_service`) : `motifRefusAffectation` compare le
service de la fiche (`employees.service`, texte) au libellé du référentiel.
Les services et les collaborateurs ne sont pas dupliqués ; l'adresse
professionnelle et le téléphone portés par la fiche s'ajoutent à l'affichage
(`fusionnerNumeros`) et « Reprendre les fiches » inscrit les adresses des fiches.

**Numéros et e-mail personnels sont des données personnelles.**
`contacts.consulter` ne voit que les numéros « professionnels » ; les numéros
« personnels » — dont celui de la fiche — et l'e-mail personnel de la fiche
(`employees.email`) ne sortent de `annuaireDe` que pour `contacts.gerer`
(`numerosVisibles`, `emailPersonnelVisible`, appliqués dans la requête, jamais
seulement à l'écran). L'e-mail personnel n'entre jamais dans `adresses_pro`.
L'export Excel (`/contacts/export`, SheetJS, `.xlsx`) suit la même règle :
`tableauAnnuaire` n'a de colonnes personnelles, et le classeur d'onglet
« Adresses e-mail », que pour `contacts.gerer` ; chaque export se trace.
Même règle pour l'impression (`/imprimer/annuaire`, papier à en-tête, par
service, « Imprimer ou enregistrer en PDF »), tracée aussi.
La carte de visite (`/imprimer/carte-visite/[id]`, 85 × 55 mm, recto et
verso, QR vCard `vcardCollaborateur`) ne porte JAMAIS de donnée personnelle,
quel que soit le droit : elle se donne à l'extérieur.

## Procès-verbaux

`src/modules/pv/` (règles pures dans `regles.ts`, base dans `donnees.ts`).
PV de réunion, compte rendu ou rapport : brouillon (tout compte,
`pv.rediger` dans `DROITS_DE_TOUS`) → à valider → publié par la direction
(`pv.valider`), qui peut aussi renvoyer avec une remarque. La publication
attribue `PV-AAAA-NNNNN` (`document_sequences`, clé `pv`), fige le texte et
crée une ligne `pv_lectures` par destinataire (tous, services du
référentiel via `employees.service`, ou comptes choisis ; jamais le
rédacteur). Accusé de lecture au choix du rédacteur, relance une fois
l'heure. Corriger = nouvelle version sous le même numéro (`revision`,
`remplace_id`), jamais réécrire. Un confidentiel ne part pas à « tous ».
Chaque action devient une tâche d'un clic (`actionEnTacheDans`) : la
publication vaut attribution. Pièces jointes (`pv_fichiers`, dépôt
`src/lib/stockage`, URL signée de deux minutes, mêmes droits que le PV) :
modifiables tant qu'il s'écrit (`piecesModifiables`), figées à la
publication ; une nouvelle version les reprend en pointant le même
fichier, qui ne quitte le dépôt que si plus aucune ligne ne le désigne. Tiré d'une réunion Meeting, le brouillon en
reprend objet, présences et compte rendu. Feuille A4 :
`/imprimer/pv/[id]`.

**Signatures** (`pv_signatures`, une par participant PRÉSENT, clé
`(pv_id, rang)` = rang dans `participants`) : seulement sur un PV publié.
Le participant qui a un compte signe pour lui ; le rédacteur ou la direction
recueille sur place la signature d'un extérieur ou d'un collègue
(`signaturePermise`, `recueillie_par_user_id`). Le tracé est un chemin SVG
en entiers dans un cadre 1000 × 400 (`verifierTrace`), stocké en base et
jamais un fichier ; horodaté avec IP et appareil, il ne se reprend pas.
Une nouvelle version se signe à nouveau. La relance couvre lectures et
signatures en attente.

**PV de chantier** (type `chantier`) : rattaché à un projet (`projet_id`,
exigé), numéroté dans la suite des réunions du projet (`numero_reunion`,
`numeroReunionSuivant`), il porte en JSON (`chantier`, `normaliserChantier`)
météo, arrêt pour intempéries, effectifs par entreprise et avancement par
lot (prévu, réalisé, en % ENTIERS ; retard dès 5 points). La réunion
suivante reprend la dernière publiée (`repriseChantier`) : participants,
entreprises, lots, lieu, diffusion et actions encore ouvertes (leur tâche
suit) ; la première part de l'équipe du projet. La fiche du projet liste
ses réunions. Le texte des points suit la mise en forme des
tâches (`src/modules/taches/mise-en-forme.ts`), rendue en éléments React.

## Signatures : faire signer un document

`src/modules/documents/signatures/` : `regles.ts` (pur, testé), `donnees.ts`
(toute la logique en base), `pdf.ts` (copie figée, tampons, certificat),
`envoi.ts`, `relances.ts`, `actions.ts` (demandeur), `actions-signataire.ts`
(signataire, compte ou lien). Écrans : `/documents/signatures`,
`/documents/signatures/[id]` (préparation puis suivi), `/a-signer` (compte),
`/signer/[jeton]` (public, extérieur).

- **On ne signe que sa propre place** : un collaborateur par son compte
  (`signataires.user_id`), un extérieur par son lien signé, plus un code à six
  chiffres si le demandeur l'exige (cinq erreurs le bloquent). Personne ne
  signe pour un autre, administrateur compris.
- **Le PDF est figé** à la préparation, avec son empreinte SHA-256 : c'est
  cette copie que tous voient et signent. PDF, JPEG et PNG seulement.
- Les zones se comptent en dix-millièmes de la page AFFICHÉE (rotation
  comprise), jamais en points PDF : écran et serveur posent au même endroit.
- `evenements_signature` est la piste d'audit : on y ajoute, on ne corrige pas.
- Le dernier signé, `produireFinal` compose le PDF et son certificat, puis
  l'archive chez le demandeur (rubrique « Documents signés »). Un échec ne
  perd aucune signature : la production se rejoue à l'ouverture suivante.
- `signatures_enregistrees` : la signature qu'un compte choisit de garder, lue
  et proposée à lui seul. Rien de tel par un lien : qui le détient ne doit pas
  pouvoir reposer une signature déjà faite.
- `public/pdfjs/` est une copie des fichiers de `pdfjs-dist` : à recopier à
  chaque montée de version (`tests/pdfjs-public.test.ts` le vérifie).
- Signature électronique SIMPLE, non qualifiée : l'écran et le certificat le
  disent, ne pas l'effacer.

## Signer les fiches de l'application

Demande de la direction (29 décembre 2026) : toute fiche générée qui porte
une case de signature se signe à l'écran, dans l'ordre de la hiérarchie, et
s'imprime toujours pour être signée à la main.
`src/modules/documents/visas/` : `regles.ts` (pur, testé : types de fiche,
`CIRCUITS_DEPART`, qui signe quoi), `postes.ts` (titulaires d'après le
Personnel, supérieur d'après l'organigramme), `fiches.ts` (une fonction par
type), `donnees.ts` (base), `attente.ts` (à signer, rappels), `registre.ts`.

- **Une nouvelle fiche avec une case de signature** : son type dans
  `TYPES_FICHE`, ses cases dans `CIRCUITS_DEPART`, sa fonction dans
  `fiches.ts`, puis `visasDeFiche` + `BarreVisas` dans sa page et
  `GrilleVisas` (ou `ZoneVisa`) dans son document. Une fiche vierge passe
  `casesVierges` : elle reste sur papier.
- `faits` = le FOND de la fiche, jamais son avancement. Son empreinte est
  celle de la signature : la fiche corrigée, la signature devient périmée, ne
  s'imprime plus et se redemande.
- La page vérifie le droit de lire, PUIS appelle `visasDeFiche`, qui remet un
  billet scellé d'une heure par case ; l'action `signerFiche` n'accepte que ce
  billet. `attenduSur` ouvre la lecture à qui doit signer.
- Une case revient au titulaire du poste ; à défaut, qui a le droit signe
  « P/o », sauf s'il a déjà signé cette fiche ou en tient une autre case.
  « Faire signer ici » recueille la signature d'une personne présente (`recueillie_par_user_id`).
- Circuits réglables par la direction sur `/signatures/circuits`
  (`circuits_signature`, `peutReglerCircuits`) : ordre, cases, postes ajoutés.
  Une case sans titulaire doté d'un compte n'arrête pas les suivantes.
- `signatures_fiches` ne se réécrit pas : retirer (motif) ou re-signer pose
  `retiree_le`. Registre `/signatures` (fiches, documents déposés, PV) : tout
  avec `documents.signature.registre`, sinon les siennes ; l'objet d'un PV
  confidentiel reste caché. Impression `/imprimer/registre-signatures`.

## Situations de travaux

`src/modules/projets/situations*.ts` (règles pures dans
`situations-regles.ts`, base dans `situations.ts`). Les conditions du
marché d'un projet (`conditions_situations`, une ligne par projet) :
montant HT (proposé depuis `projets.prix_vente`), retenue de garantie en
points de base (500 par défaut), avance de démarrage et seuils de son
remboursement (`remboursement_debut_bp` → `remboursement_fin_bp`, 0 → 10 000
par défaut : au prorata), TVA (1 800). Elles se figent dès qu'une situation
active existe.

Une situation (`situations_travaux`, `SIT-AAAA-NNNNN`, `document_sequences`
clé `situation_travaux`) déclare le CUMUL HT des travaux à date. Tout se
calcule en cumul (`cumulAu`), la situation est la différence avec le cumul
ENREGISTRÉ de la précédente (`decompter`) : pas d'arrondi qui s'accumule,
la dernière retombe sur le marché. Retenue sur le HT ; net à payer = HT +
TVA − retenue − remboursement d'avance. Produits en `BigInt`. `decompte` et
`conditions` sont figés en JSON. Le cumul progresse strictement, sans
dépasser le marché ; la date d'arrêté ne recule pas. Seule la dernière
s'annule (motif) ; le numéro reste, le rang se libère (index unique partiel
sur les actives). La ligne des conditions est verrouillée (`FOR UPDATE`) à
l'établissement comme à l'annulation. Droit : `projet.situations.gerer` ;
la lecture suit `projet.consulter`. Écrans : section de la fiche projet,
décompte à `/projets/[id]/situations/[situationId]`.

**Facture d'une situation** (`src/modules/facturation/situations.ts`,
droit `commercial.piece.gerer`) : émise aussitôt, sans brouillon, au client
du projet ; une ligne « Travaux exécutés » au HT de la période, compte 705,
taux du marché. `pieces_commerciales.situation_id` (une seule facture
vivante par situation, index partiel), `retenue_garantie`,
`avance_imputee` et `net_a_payer` (colonne GÉNÉRÉE = TTC − déductions).
Écritures : la facture, puis `FAC-…-DED` (4117 retenue et 4191 avance au
débit, 411 au crédit). Tout « reste dû » se calcule sur `net_a_payer`,
jamais sur `total_ttc`. Pas de rectification ; l'annulation par avoir
contrepasse aussi les déductions (`FAC-…-DED-A`) et libère la situation ;
l'avoir d'une telle facture ne s'annule pas. Une situation facturée ne
s'annule qu'après sa facture. L'avoir reprend compte et taux exacts des
lignes de la facture (`alignerLignesAvoir`).

## Rentabilité des chantiers

`src/modules/comptabilite/chantiers*.ts` (règles pures dans
`chantiers-regles.ts`), écrans `/comptabilite/chantiers`, `[id]` et
`imputer`. Née du programme comptable 2027 de la direction. Marge réelle =
travaux exécutés (cumul de la dernière situation, ou facturé HT s'il est plus
élevé) − coût réel HT ; jamais encaissé − payé, qui est la « trésorerie du
chantier » (TTC). Coût réel = dépenses approuvées ou payées + pointages +
prestations réalisées (qui portent déjà `projet_id`) + pièces imputées.

`imputations_chantier` rattache une pièce à UN chantier et une nature de coût
(`facture_fournisseur`, `bon_caisse`, `avance_justifiee`, `sortie_stock`,
`encaissement`) sans toucher à son circuit : le montant se relit sur la
pièce, corrigée ou annulée le chantier suit. Une facture dont la commande est
entrée en stock est refusée (`parStock`) : ses sorties coûtent au chantier.
Un bon de paiement d'intervenant n'est pas un coût (le pointage l'est déjà),
il ne compte que dans le payé. La nature proposée vient du compte de charge
(`posteDuCompte`, préfixe le plus long).

Coût prévu : `budgets_chantier` (par nature, HT), sinon déboursé du DQE,
sinon `projets.budget`. Un chantier en cours sans aucun des trois est signalé
(`manqueBudget`), sans blocage. Écrire demande
`comptabilite.ecriture.enregistrer`. `chantiersRentabilite(org, { au })`
arrête la lecture à une date.

## Dossier mensuel de la direction

`src/modules/comptabilite/dossier*.ts` (règles pures dans
`dossier-regles.ts`), écrans `/comptabilite/dossiers` et `[mois]`, impression
`/imprimer/dossier-mensuel/[mois]`. Huit états + la note du comptable, liste
fixée par le programme 2027 : `SECTIONS_DOSSIER` ne nomme que des clés de
rapports du registre, un état se corrige donc dans son rapport. Non transmis,
tout se calcule à l'ouverture ; `transmettrePour` fige les états dans
`dossiers_mensuels.contenu` et prévient la direction. Lire le
dossier demande `comptabilite.ecriture.consulter`, plus le droit de préparer
la paie pour la section 7 (`sectionOuverte`). Relance dès le 5 du mois suivant, puis
chaque semaine, à partir de janvier 2027 (`PREMIER_MOIS_RAPPELE`).

## Fiches de dépenses et de caisse

`/comptabilite/fiches` (`src/modules/comptabilite/fiches.ts`, règles pures dans
`fiches-regles.ts`) : les deux feuilles que la comptable tenait sur tableur, et
leur synthèse par mois. LUES dans les écritures, jamais saisies. `classement`
dit ce qui est une dépense : argent sorti contre une charge, un bien ou une
dette soldée ; ni virement interne, ni remise d'avance (la dépense naît à la
justification), ni écart de caisse. Les corrections d'une pièce se compensent à
l'intérieur d'un mois seulement (`compenserCorrections`), pour que le total
d'un mois déjà imprimé ne bouge plus. La fiche de caisse ne compense rien : son
solde est celui du tableau de caisse. Un nouveau circuit qui paie apparaît seul
s'il passe son écriture ; ajouter sa pièce à `pieces` pour nommer le bénéficiaire.

## Pouvoirs de dépense

`plafonds_approbation` : montant le plus élevé qu'un rôle approuve seul, fixé
par le propriétaire dans `/membres/roles` ; pas de ligne, pas de plafond.
`refusPlafond` (`src/modules/tresorerie/plafonds.ts`) se vérifie dans la
transaction de chaque approbation (dépense, bon de caisse, bon de commande
interne) et à chaque correction qui augmente un montant. Tout nouveau circuit
qui engage de l'argent doit l'appeler.

## Budgets des départements

`src/modules/budgets/` (règles pures dans `regles.ts`), écrans `/budgets`,
`[id]` et `depenses`. Demande de la direction (29 décembre 2026). Un
département est un `services` du Personnel ; celui d'un compte vient de sa
fiche (`employees.service`). Un budget vivant par département et par exercice
(`budgets_departement`, `BUD-AAAA-NNNNN` à la première soumission), lignes en
JSON, montants TTC. Circuit : brouillon → soumis → validé par la direction →
validé par la comptabilité ; à chaque étape, renvoi ou rejet avec motif, et
tout renvoi reprend au début. `gestesBudget` décide pour l'écran comme pour
l'action : qui soumet ne valide pas, qui valide pour la direction ne valide
pas pour la comptabilité, sauf le propriétaire. La `version` lue est exigée :
on ne valide que ce qu'on a lu. Chaque pas va dans `etapes_budget`.

Droits : `budgets.consulter` et `budgets.preparer` à tous (`DROITS_DE_TOUS`,
son département seulement), `budgets.direction.valider` (PDG, direction ;
PAS le gérant), `budgets.comptabilite.valider` (comptable, finance, gérant).
La réceptionniste n'établit aucun budget : l'entrée lui est retirée
(`ENTREES_RETIREES`, `rubriques.ts`), menu, tableau de bord, page et actions.

Un budget prévoit, il n'engage rien : il ne bloque aucune dépense et
`refusPlafond` ne s'y applique pas. Réalisé (`depenses.ts`) : bons décaissés,
dépenses payées sans projet, avances justifiées, factures fournisseurs, hors
pièces imputées à un chantier, hors paie. Le département est celui du
demandeur, lu au Personnel d'aujourd'hui (un collaborateur muté emporte ses
dépenses), sauf rattachement fixé dans `imputations_budget`.

## Immobilisations

`src/modules/comptabilite/amortissements*.ts`, écran
`/comptabilite/immobilisations`. Un plan (`plans_amortissement`) par actif de
l'entreprise, valeur recopiée. Linéaire, année de 360 jours ; la dotation est
la différence de deux cumuls arrondis, la somme retombe donc sur la base.
`passerDotationsDans` écrit une OD par exercice terminé (origine
`amortissement`, pièce `AMO-AAAA`), refusée après l'impôt constaté ou la
clôture ; une dotation passée fige le plan, sauf une sortie postérieure.
Comptes et durées par catégorie dans `amortissements-regles.ts`.

**Vente et sortie** (`cessions-regles.ts` pur, `cessions.ts`, table
`cessions_immobilisation`, numéro `CES-AAAA-NNNNN`, origine `cession`) : le
plan s'arrête au jour dit, l'actif passe « Cédé », une OD solde brut et usure
(le reste en 811/812), une autre constate le prix (485 contre 821/822, taxe en
4431), l'encaissement solde 485 en une fois. La dotation de l'année de sortie
passe avec les autres en fin d'exercice ; les années d'avant doivent être
passées. Une sortie ne se modifie pas : elle s'annule (motif), ses écritures
sont contrepassées à leur date. Le prix conseillé n'est PAS une règle fiscale
(`prixPlancherBien`, `prixEtatMoyen`, `prixEtatMauvais` dans les règles) : ne
pas le présenter comme telle. La taxe sur la vente se choisit à chaque fois :
le régime ivoirien des biens d'occasion n'a pas été vérifié.

## Programme comptable et échéances

`src/modules/comptabilite/programme*.ts`, écran `/comptabilite/programme`.
`echeancesFiscales` réunit TVA, CNPS, impôt sur salaires et fractions d'impôt
(calculées, jamais recopiées) et les `obligations_fiscales` saisies, dont
« Fait » avance la date. `rappelerEcheancesPour` regroupe les rappels en une
notification, une fois à J-7 et une fois en retard (`rappels_fiscaux`). Les
tâches de la semaine sont dans `programme-regles.ts`, cochées par période dans
`programme_comptable`.

## Calculs chantier

`src/modules/calculs/` (règles pures dans `regles.ts`). Béton et fer,
maçonnerie d'agglos, carrelage, pente, escalier (Blondel), angle droit
(3-4-5) : calculés DANS LE NAVIGATEUR à chaque frappe, sans aller-retour,
donc sans réseau une fois la page chargée. Tout en entiers — longueurs en
mm, volumes en litres, masses en kg, pentes en centièmes de %, angles en
centièmes de degré —, produits intermédiaires en `BigInt` ; la saisie
« 3,25 » se lit par `lireDecimal`, jamais par `parseFloat`. Ce qui s'achète
s'arrondit au-dessus (`diviserAuDessus`). Formats ivoiriens : ciment en
sacs de 50 kg, agglos 40 × 20 en 10, 15, 20, fer en barres de 12 m.

Les ratios (dosages, agglos au m², pertes, conditionnements) sont des
réglages de l'entreprise : une ligne `reglages_calculs` (JSON relu par
`normaliserReglages`, qui reprend la valeur de départ d'un ratio absent ou
hors bornes ; `verifierReglages` refuse, lui, une saisie hors bornes).
« À vérifier » tant que `calculs.regler` ne les a pas attestés ; les
modifier sans attester les y remet. Les grandeurs physiques (poids du fer,
Blondel) ne se règlent pas. Droits : `calculs.utiliser`, `calculs.regler`.

**Notes de calcul** (`notes.ts` pour les règles, `donnees.ts` pour la
base) : « Enregistrer sur un projet » envoie la SAISIE seule ;
`calculerNote` la relit et refait le calcul côté serveur, jamais le
résultat du navigateur. La note (`notes_calcul`, `NC-AAAA-NNNNN`,
`document_sequences` clé `note_calcul`) fige saisie, résultat, matériaux et
ratios du jour ; elle ne se modifie pas, elle s'annule avec motif (son
rédacteur, ou `calculs.regler`). Projet exigé, ni terminé ni annulé.
Un matériau (`Materiau` : clé, quantité en MILLIÈMES de son unité d'achat
— sacs et barres en pièces, sable et gravier en m³, fer sans diamètre en
kg) se relie à un article par `calculs_articles` (page « Articles »,
`calculs.regler`) ; un article d'une autre unité est REFUSÉ
(`refusArticle`), jamais converti. Devis brouillon au client du projet, au
prix de vente (`enregistrerBrouillonDans`, droit `commercial.piece.gerer`
en plus) ; commande brouillon au fournisseur choisi, au prix d'achat, TVA
et compte de l'article ou de sa famille (`creerCommandeDans`, droit
`achats.commande.gerer`). Chaque pièce tirée est notée dans
`notes_calcul_suites`. La fiche du projet liste ses notes.

## Application installable (PWA)

`src/app/manifest.ts` (servi à `/manifest.webmanifest`), icônes dans
`public/pwa/`, service worker `public/sw.js` inscrit en production seulement
(`src/app/enregistrer-sw.tsx`, `updateViaCache: "none"`, en-têtes sans cache
dans `next.config.ts`). Il ne met en cache QUE le statique (`/_next/static/`,
`/pwa/`, `/marque/`, `/polices/`) et l'écran hors ligne `/hors-ligne` (statique,
sans donnée, avec ses scripts), et `/hors-ligne.html` en secours. Sans
réseau, une navigation est renvoyée vers `/hors-ligne`. Jamais une page de
gestion, une API ni une pièce jointe : données de l'entreprise, appareils
partagés. Changer `VERSION` dans `sw.js` purge les anciens caches ; le
message `prechauffer` (envoyé à chaque synchronisation) recharge l'écran
hors ligne et ses scripts après un déploiement.

## Hors ligne et synchronisation (lot 1)

Décisions de la direction (17 décembre 2026) : données de l'appareil
CHIFFRÉES par une clé tirée du mot de passe et effacées à la déconnexion ;
72 heures au plus sans revalider le compte ; déverrouillage hors ligne par
le mot de passe ; jamais hors ligne : paie, validations, comptabilité,
trésorerie (sauf demande de bon), comptes et droits, Meeting, mail, WhatsApp.

- Règles pures : `src/lib/hors-ligne/regles.ts` (forme des saisies,
  `conflitJournal`, délais). Chiffrement : `chiffrement.ts` (PBKDF2 →
  enveloppe d'une clé AES-GCM non exportable ; un mauvais mot de passe ne
  l'ouvre pas, aucune empreinte stockée). Base locale : `base-locale.ts`
  (IndexedDB `maria-hors-ligne`, UN compte par appareil, tout chiffré sauf
  l'état des saisies). Synchro : `synchro.ts`.
- Clé : préparée au submit du formulaire de connexion
  (`preparerConnexion`), confirmée par la coque quand le serveur reconnaît
  la session (`confirmerConnexion` : un autre compte efface tout). Mot de
  passe redemandé après 30 min sans activité ; 10 essais faux effacent
  l'appareil. Un compte connecté avant le lot 1 doit se reconnecter une fois.
- `GET /api/sync/tirer` (`src/modules/synchro/tirer.ts`) : instantané
  filtré par les MÊMES accès que les écrans (`accesChantier`, `peut`,
  modules coupés, entrées masquées) ; annuaire sans donnée personnelle.
- `POST /api/sync/pousser` (`pousser.ts`) : idempotent par l'id de la saisie
  (`sync_mutations`), rejoue l'ACTION SERVEUR du module (droits, contrôles,
  numérotation, cloche, audit inchangés). Ids produits par l'appareil :
  présence (`pointerArriveePour(..., presenceId)`) et bon de caisse
  (`demanderBonDans(..., idImpose)`) ; le numéro vient du serveur. Page de
  journal : `base_version` comparée, conflit montré, « Garder ma version »
  renvoie avec `forcer`. En-tête `x-maria-synchro: 1` exigé (CSRF).
- Écran : `/hors-ligne` (`src/components/hors-ligne/`), route libre du
  proxy. Nuage de l'en-tête (`SynchroHorsLigne`, coque et accueil) :
  synchro à l'ouverture, au retour du réseau, au retour sur l'onglet, toutes
  les 10 min, et « Synchroniser les données ». Déconnexion :
  `FormulaireDeconnexion` (efface tout, prévient s'il reste des saisies).
- Ajouter une saisie hors ligne : type dans `TYPES_MUTATION` + `lireMutation`,
  branche dans `executer` (`pousser.ts`) qui appelle l'action existante, écran
  dans `src/components/hors-ligne/`, et une idempotence au module.

## Interrogations de fond et liens publics

Tout ce qui interroge le serveur en tâche de fond — la cloche, la
messagerie — lit la session par `session()` et rend un résultat VIDE si elle
est verrouillée, sans rediriger : une redirection ferait perdre la page
conservée sous le voile. Le navigateur suspend d'ailleurs ces interrogations
onglet caché ou écran verrouillé (`localStorage` `maria-verrou`).

Ce qu'un client ouvre sans compte (sa facture, sa désinscription) passe par
`src/lib/liens-publics.ts` : jeton signé HMAC, objet et expiration dedans,
rien en base. Les routes publiques sont listées dans `ROUTES_LIBRES` du proxy.

Un secret qu'il faut RELIRE (mot de passe d'application d'une boîte mail) se
chiffre avec `src/lib/chiffrement.ts` (AES-256-GCM, clé dérivée
d'`AUTH_SECRET` par usage) ; un mot de passe de connexion, lui, se hache.

## Meeting : réunions à distance

`src/modules/meeting/`. Images et son ne passent ni par l'application ni par
la base : chaque navigateur publie son flux au serveur vidéo du module
Sécurité (MediaMTX, WHIP) et lit ceux des autres (WHEP), sous
`m/<réunion>/<participant>/cam|ecran`. `/api/video/autorisation` aiguille sur
le préfixe du chemin (`s/` Sécurité, `m/` Meeting) ; un jeton de flux est
signé, propre à la réunion, valable deux minutes, renouvelé à chaque signal.
La salle se signale toutes les quatre secondes (`signalerPresence`, lu par
`session()` comme toute interrogation de fond) : présence, micro, écran
partagé, main levée, temps cumulé ; le même signal rapporte réactions et
messages de la discussion (`reunion_messages`). L'organisateur désactive le
lien (`reunions.lien_actif` : plus personne n'entre, lui excepté), le réactive,
ou supprime la réunion (terminée d'abord si elle est en cours, puis retirée de
toutes les listes). La salle (`src/app/(salle)/`, plein cadre) est exemptée
du verrou d'inactivité ; `reagirEnSalle` et `ecrireEnSalle`
passent `malgreVerrou` comme les autres actions de la salle.

## Reprise de l'existant

`/demarrage` (`src/modules/reprise/`) importe des CSV (articles, tiers avec
soldes, stock initial) et reprend les soldes de trésorerie. Une créance
reprise est une facture émise, une dette une facture fournisseur : elles se
règlent et se lettrent comme les autres. Contrepartie : le compte d'attente
4711, à reclasser par le comptable. Un fichier passe en entier ou pas du tout.

Fermé chez MARIA GROUP SARL : `REPRISE_OUVERTE = false`
(`src/modules/reprise/calcul.ts`) retire l'entrée de menu, rend l'écran en
404 et refuse les imports. Le code reste ; `true` rouvre le tout.

## La base est un PostgreSQL, n'importe lequel

Aucun hébergeur imposé. En production, le PostgreSQL géré par Dokploy, joint
par le réseau interne (`DATABASE_URL` seule). En développement, PGlite
(`pnpm dev:local`) ou le `docker-compose.yml`.

**Derrière un pooler en mode transaction** (PgBouncer, `pgbouncer=true` dans
l'URL), `src/db/index.ts` désactive les requêtes préparées, et les migrations
passent par `DATABASE_URL_MIGRATION`, une connexion directe : drizzle-kit exige
une session stable. Sans pooler, `DATABASE_URL_MIGRATION` reste vide.

**RLS est actif sur toutes les tables** et doit le rester : toute nouvelle
table l'active dans la migration qui la crée. Aucune policy n'est définie :
Maria Suite se connecte avec un rôle propriétaire, qui contourne RLS, et
l'isolation entre entreprises est assurée par le filtre `organization_id`.
RLS est la défense en profondeur — si un outil expose un jour le schéma
`public` (API REST automatique, rôle de lecture), rien n'y fuit.
`pnpm db:check` le vérifie.

## Activité commerciale

`src/modules/activite-commerciale`, écrans `/commercial/activite` (semaine, veille, rapports, intégration, passations)
et `/projets/passations` côté travaux. Mêmes droits que la prospection : `commercial.prospection.planifier` pour son
activité, `commercial.prospection.superviser` pour celle de tous.

- **Aucun chiffre ne se saisit.** `chiffresPeriode` lit les échanges, les actions de prospection, les affaires et les
  pièces. Un écran qui montre l'activité d'un commercial passe par lui, ou par `chiffresSemaine` et `objectifsDe`.
- Le journal est `echanges_clients` : `tiers_id` y est facultatif, un échange peut porter sur un chantier repéré, un
  projet ou une simple personne. Prescripteur : le métier de la personne (`PRESCRIPTEURS`, `tiers/informations.ts`).
- Les objectifs valent à partir d'un lundi et jusqu'aux suivants ; sans ligne, `OBJECTIFS_DEPART`.
- Un rapport par commercial et par semaine. Transmis : chiffres et objectifs figés. Vu par la Gérance : plus rien ne
  bouge. Attendu vendredi 16 h 30 ; rappels dans `rappels.ts`, une fois chacun.
- Une passation par affaire gagnée. L'acceptation par les travaux ouvre le projet ; le commercial n'en crée pas.
- Un devis se relance après 5 jours **ouvrés** (`limiteRelanceDevis`, `crm/regles.ts`).

## Rapports de visite

`src/modules/projets/visites*.ts` (règles pures : `visites-regles.ts`), écrans `src/components/visites`, menu
`/projets/visites`, onglet « Visites » du projet, impression `/imprimer/rapport-visite/[id]`. Une visite porte sur UN
site ou un terrain et peut précéder le projet : ne pas la confondre avec les relevés, le suivi ou le journal.

- Droits : `projet.consulter` rédige, `projet.gerer` relit. Un brouillon ne se lit que par son auteur.
- Brouillon, transmis (le numéro `RV-AAAA-NNNNN` naît ici), à corriger, validé (figé, sauf la réception des pièces).
- Deux modèles, une seule forme de données (`DonneesVisite`) : passer du complet au court ne perd rien.
- **Un seul écran de saisie**, `EditeurVisite`, en ligne et dans `/hors-ligne`. Il passe par `/api/visites` et non par
  des actions serveur : contenu, photos manquantes, puis transmission, chaque pas rejouable (ids nés sur l'appareil).
- Brouillons et photos sur l'appareil : base IndexedDB `maria-visites`, chiffrée par la clé du compte
  (`brouillons-visite.ts`), envoyée par `synchroniser`, effacée à la déconnexion.
- Le numéro d'une photo se calcule (`numerosPhotos`), il ne se stocke ni ne se tape.
- Les recommandations générales sont un texte unique : `visites-recommandations.ts`.

## Espace technicien BTP

`src/modules/technicien` : préparation, rapport de la semaine et contrôles d'un chantier. Menu `/projets/technicien`,
onglets `/projets/[id]/preparation`, `/hebdo` et `/controles`, impressions `/imprimer/plan-travail`, `/hebdo-chantier` et
`/controle-chantier`. L'accès est celui du journal (`accesChantier`) : `rediger` écrit, `valider` déclare prêt et vise.

- Les étapes et le matériel du plan sont des listes du code (`ETAPES`, `MATERIEL`) ; la base garde leurs **clés**. On
  change un libellé, jamais une clé.
- Un chantier n'est « prêt » que si `manquesAuDemarrage` est vide. C'est une déclaration : elle ne bloque ni le projet
  ni le journal.
- Le rapport de la semaine ADDITIONNE les fiches journalières (`chiffresDesFiches`), il ne se saisit pas. Suivi et
  journal du même jour : l'effectif le plus élevé, jamais la somme. Transmis, ses chiffres sont figés.
- Un contrôle ne se modifie pas. Chaque point non conforme crée sa réserve ; la lever demande une note.

## Journal et pointage de chantier

`src/modules/projets/journal*.ts` (règles pures dans `journal-regles.ts`,
base dans `journal.ts`, accès dans `journal-acces.ts`). Onglets « Journal »
et « Pointage » de la fiche projet (`/projets/[id]/journal`,
`/projets/[id]/pointage`, `?jour=AAAA-MM-JJ`, jour du fuseau de
l'entreprise, jamais à venir).

Journal : une page par chantier et par jour (`journaux_chantier`, index
unique partiel) — météo, arrêt pour intempéries, effectifs, travaux,
avancement en % ENTIER, EPI, matériel livré/consommé en JSON (quantités en
MILLIÈMES, `lireQuantiteSaisie`), incidents, décisions, photos
(`photos_journal_chantier`, dépôt `src/lib/stockage`, URL signée). Rédigée
par l'équipe en poste, le chef de projet ou `projet.gerer` ; soumise, elle
se valide ou se renvoie avec motif par le conducteur de travaux (le
superviseur du projet), le chef de projet ou `projet.gerer`
(`peutExaminer`). Validée, elle ne bouge plus.

Deux fiches DISTINCTES par chantier et par jour, d'après les deux modèles
papier du pôle BTP (`journaux_chantier.modele`, demande du propriétaire du
28 décembre 2026) : `suivi` (fiche journalière de suivi des travaux :
personnel, matériaux, matériels, quantités exécutées) et `journal` (moyens,
travaux, contrôles, incidents, observations). Chacune a son onglet
(`/projets/[id]/suivi`, `/projets/[id]/journal`), son entrée de menu
(`/projets/suivi`, `/projets/journal`), sa validation et son impression
(`/imprimer/suivi-chantier/[projet]?jour=`,
`/imprimer/journal-chantier/[projet]?jour=`, vierges sans `jour`) ; toute
requête sur la table filtre `modele`. Leurs rubriques propres sont dans la
colonne JSON `fiche` (règles pures : `journal-fiche.ts`). Le cumul par
ouvrage (même désignation, même unité) se calcule sur les fiches de suivi
antérieures et se FIGE à la validation. Le hors-ligne ne tient que le
journal et n'envoie pas `fiche`, qui reste alors telle quelle en base.

Pointage : `presences_chantier` (arrivée, départ, un passage par jour et par
intervenant). Au départ d'un intervenant payé À LA JOURNÉE, un pointage
immuable (`pointages`, `projet_id`) est écrit pour la fraction retenue
(journée, demi-journée) au taux de sa fiche ; annuler la présence écrit le
pointage inverse. `pointages.projet_id` et `bons_paiement.projet_id` /
`avance` donnent le bilan du chantier (`bilanChantier`) : dû, versé,
avances, reste dû (négatif : avance non couverte). Le formulaire de
pointage du Personnel propose aussi le projet.

## Planificateur de projet, façon MS Project

`src/modules/projets/planificateur*.ts` : calcul pur dans
`planificateur-regles.ts`, format MS Project dans `planificateur-mspdi.ts`,
base dans `planificateur.ts`, accès dans `planificateur-acces.ts`. Onglet
« Planning » de la fiche projet (`/projets/[id]/planning`,
`?vue=courbe|charge`). À ne pas confondre avec `modules/planning`, l'agenda
des personnes, ni avec le Gantt des tâches, qui n'est relié à aucun projet.

**Les dates prévues ne sont pas en base**, elles se calculent (CPM, en rangs
de jours ouvrés, fin exclue) des durées, des liens (`fd`, `dd`, `ff`, `df`
et décalage) et du « pas avant le ». Seules y sont les dates RÉELLES et la
référence figée. Une ligne qui en contient d'autres est une phase : ses
dates, son avancement et son montant viennent de ses tâches, et aucun lien
ni affectation ne la vise. Fériés : ceux des Présences. L'avancement global
pèse par montant quand toutes les tâches en ont un, sinon par durée ; il
s'historise un relevé par jour (`releves_planning`), qui fait la courbe
réelle.

Toute écriture passe par `modifier()` : la ligne `planificateurs` du projet
est verrouillée, si bien que deux gestes simultanés ne ferment pas une
boucle. Ce qui lit par `db` (fériés, équipe) se charge AVANT la transaction.

Bâtir : chef de projet ou `projet.gerer`. Relever l'avancement : l'équipe en
poste. Échange avec MS Project : XML (MSPDI) dans les deux sens ; le `.mpp`
est refusé avec la marche à suivre, une DTD aussi.

## Avancement d'un projet

Un seul pourcentage par projet, le même partout (liste, fiche, tableaux de
bord) : `avancementsProjets` (`src/modules/projets/avancement.ts`), règle pure
dans `avancement-regles.ts`. Terminé : 100 ; sinon le dernier relevé du
planning, sinon la dernière situation active, sinon le journal de chantier.
`taux` nul = « Non renseigné », jamais affiché 0 %. Ne pas relire
`journaux_chantier.avancement` ou une situation à la main pour dire où en est
un projet.

## Projets par année : reconduits, jamais recopiés

Demande de la direction (29 décembre 2026). `/projets?annee=` : règle pure
dans `src/modules/projets/annees.ts`, à reprendre partout où l'on range un
projet par année. Ouvert (préparation, en cours, suspendu), il figure dans
l'année en cours et les suivantes (« Reconduit de 2026 ») ; terminé ou
annulé, il s'arrête à l'année de sa clôture (`closLe` : `termine_le`,
corrigeable sur la fiche, ou la date d'annulation lue dans l'audit). C'est la
même ligne `projets` d'une année à l'autre : aucune copie, aucune tâche de
fin d'année. Une recherche sans année porte sur toutes les années.
`?modele=<id>` ouvre un nouveau projet prérempli d'après un ancien.

## Précisions d'une tâche : texte ou liste de points

Demande de la direction (18 décembre 2026). `taches.description` (texte,
20 000 caractères au plus, `DESCRIPTION_MAX`) prend deux formes au choix
dans le formulaire (`ChampDescription`) : un texte explicatif, mis en forme
comme les mises à jour (`mise-en-forme.ts` : puces, cases, gras), ou une
liste de points, écrite une case par ligne (`[ ] point`, `listeEnTexte`,
100 points au plus). `estListe` relit la forme. La fiche l'affiche par
`CorpsMessage` avec l'avancement des cases (`avancementCases`) ; les parties
de la tâche cochent un point tant qu'elle est ouverte
(`cocherDansDescriptionDans` : `basculerCoche`, version + 1, tracé
`tache.description.cocher`). Aucune migration. Les sous-tâches restent à
part : un point de liste n'a ni responsable ni échéance.

## Rapport journalier des tâches

`src/modules/taches/rapports*.ts` (règles pures dans `rapports-regles.ts`,
base dans `rapports.ts`). Table `rapports_journaliers` : UN rapport par
compte et par jour (index unique partiel), lignes en JSON (`LigneRapport` :
tâche ou activité hors tâche, statut en cours / terminée / bloquée,
avancement en % ENTIER, temps en MINUTES entières, relues par `lireLignes`),
difficultés, prévu demain. Brouillon → soumis (`RJT-AAAA-NNNNN`, clé
`rapport_journalier`, à la première soumission) → validé ou à reprendre
(motif). Validé, il ne bouge plus. Un jour se rattrape dans les 7 jours,
jamais à l'avance. Soumettre fait suivre les tâches liées : « en cours »
démarre une tâche à faire, « terminée » la termine avec le commentaire pour
compte rendu, seulement là où le geste est permis (`gestePermis`).

Examine (`peutExaminer`) : le supérieur de l'organigramme
(`employees.superieur_id` → son `user_id`) ou le droit
`taches.rapport.suivre` (Gérant, Gérant adjoint, Responsable RH, et qui a tous
les droits) ; jamais l'auteur. Écrans : `/taches/rapport` (le sien),
`/taches/rapports` (suivi du jour par service ; un supérieur voit son équipe
directe), `/taches/rapports/[id]`. Impressions : `/imprimer/rapport-journalier/[id]`,
fiche vierge `/imprimer/rapport-journalier`, récap
`/imprimer/rapport-taches?periode=jour|semaine&jour=` (semaine du lundi au
vendredi ; pas de rapport semestriel, retiré à la demande du propriétaire ;
réservé à `taches.rapport.suivre`).
Attendus : collaborateurs en poste avec un compte actif × jours ouvrés
(lundi à vendredi) écoulés. Rappels (`rappelerRapportsApresReponse`, coque de
gestion, une vérification par quart d'heure) : à 17 h 30 à qui n'a rien
soumis (lundi à vendredi), le vendredi à 18 h à qui suit les rapports ; une fois chacun
(`rapports_journaliers_rappels`).

## Évaluation des collaborateurs

Demande de la direction (18 décembre 2026) : évaluer chacun sur le travail
rendu, à partir des tâches qu'on lui a FIXÉES. `src/modules/taches/evaluations*.ts`
(règles pures dans `evaluations-regles.ts`, base dans `evaluations.ts`).
Comptent (`tachesFixees`) les tâches confiées au collaborateur (fiche du
Personnel ou son compte) par QUELQU'UN D'AUTRE, non annulées, dont
l'échéance tombe dans la période (sans échéance : la création). Poids = la
priorité (basse 1, normale 2, haute 3, urgente 4). Réalisation = part du
poids terminée ; à temps = part des terminées avant l'échéance (jour de fin
dans le fuseau de l'entreprise). Note des tâches : à temps 100 %, en retard
75 %, non terminée 0 ; une tâche non terminée pas encore échue ne compte pas.
Note finale = 70 % tâches + 30 % appréciation de la direction (facultative).
Notes en DIXIÈMES sur 20 (145 = 14,5), pourcentages entiers, arrondi entier.
Mentions : Excellent ≥ 16, Très bien ≥ 14, Bien ≥ 12, Passable ≥ 10.

Table `evaluations_collaborateurs` (`EVA-AAAA-NNNNN`, clé
`evaluation_collaborateur`) : une par collaborateur et période (établir deux
fois rend la même), chiffres et tâches FIGÉS au dernier calcul
(`taches_detail`, `calcule_au`). Brouillon (recalculé à chaque
enregistrement, retirable) → publiée (figée, le collaborateur est prévenu).
Droit `taches.evaluer` (propriétaire, responsable informatique, gérant, PDG
et direction par la migration 0144). Écrans : `/taches/evaluations`
(classement en direct de la période pour qui évalue ; « Mes évaluations »
publiées pour les autres), `/taches/evaluations/[id]`. Fiche d'évaluation A4 (`DocumentEvaluation`) :
`/imprimer/evaluation/[id]` (qui évalue, brouillon marqué ; le
collaborateur, la sienne publiée) et toutes celles d'une période, une page
chacune, `/imprimer/evaluations?debut=&fin=` (qui évalue). « Établir toutes
les fiches » (`etablirToutesDans`) crée celle de chaque collaborateur du
classement.

## Tableaux de bord par métier

`/` montre à chaque compte le résumé de **ses** modules. Le code est dans
`src/modules/tableaux/`, l'affichage dans `src/components/tableaux/`.

**Le métier choisit l'ordre, le droit décide du contenu.** `composition.ts`
associe chaque catégorie de rôle (`categorieDuRole`) à un profil : une liste
d'indicateurs, de cartes et de raccourcis. `blocPermis` retire ensuite ce que le
compte ne peut pas ouvrir : droit absent, module fermé ou rubrique masquée. Un
rôle créé demain reçoit donc un tableau sans une ligne de code, et cocher un
droit y fait apparaître le bloc. Un métier inconnu reçoit `collaborateur`.

**Chaque direction a le sien** : DAF, DRH, directeur technique, DSI ou RSI,
direction commerciale, architecte, assistanat, QHSE, mines. Leurs postes ont
leur famille dans `FAMILLES_POSTES` ; `encadre` réserve une famille à qui
dirige, si bien que l'assistant du DRH n'en reçoit pas les droits. Une famille
nouvelle demande son profil ici et sa place dans les rubriques du menu
(`rubriques.ts`), sinon le tableau reste presque vide.

Un bloc marqué `equipe` s'ouvre aussi sans son droit à qui a des collaborateurs
sous lui dans l'organigramme, et ne compte alors que son équipe (`equipeDe`).

**Ajouter un bloc** : une entrée dans `INDICATEURS` ou `CARTES` (avec ses
droits), son rendu sous la même clé dans `chiffres.ts` ou `cartes.tsx`, puis la
clé dans les profils concernés. Les lectures vont dans `donnees.ts`, derrière
`cache` : deux blocs qui lisent la même chose ne font qu'une requête.

**Un bloc qui échoue ne ferme que sa carte.** Chacun a son `Suspense` ; une
requête en erreur affiche « pas pu être lue » et le reste de la page tient.

**Les objectifs du commercial** se lisent dans « Activité commerciale »
(`chiffresSemaine`, `objectifsDe`) : ceux que la Gérance fixe, sinon ceux de la
feuille de route. Le superviseur lit la somme de l'équipe. Transformation et
délai d'offre reprennent les définitions de ce module : les deux écrans disent
la même chose, et un test le vérifie. Restent dans `objectifs.ts` la semaine
type, les étapes d'intégration et l'étude sous 15 jours du technicien.

**L'architecte d'intérieur** est aussi technicien BTP et chef de projet : sa
famille de poste (`architecture_interieure`) a les droits et le menu des
études, et n'est à part que pour son tableau, la vue du responsable projet avec
ses plans et ses finitions (`architecture.ts`). Finitions : tâches du planning
des chantiers en cours (lot du DQE, sinon mots du titre), à défaut la dernière
réunion de chantier que le compte peut lire. Plans : ses bordereaux envoyés
pour avis, visa ou signature.

**Projets de mes clients** : le commercial y lit le nom et l'avancement, jamais
un montant, et le lien n'existe qu'avec `projet.consulter`.

**Les entrées et sorties d'argent** se calculent sur le net de chaque écriture
des comptes de trésorerie : un virement interne s'annule, reprise et clôture
sont écartées.

`tests/integration/tableaux.test.ts` rend chaque bloc sur une entreprise vide
puis remplie (`semences-tableaux.ts`, données fictives) et vérifie qu'aucun rôle
ne lit un chiffre hors de ses droits.

## Bilan général

`/bilan` (Administration) donne à la PDG et à ses associés l'entreprise d'un seul
regard, par secteur, comparée au point précédent. **Ce n'est pas le bilan
comptable**, qui reste dans Comptabilité › États financiers. Règles pures dans
`src/modules/bilan/regles.ts`, lectures dans `mesures.ts`.

**Un écart ne compare que deux périodes entièrement connues.** Les données
commencent à la remise à zéro (`organizations.donnees_effacees_le`) ; avant,
l'écran dit « Point précédent incomplet » et n'affiche aucun écart. Une période
en cours se compare au même nombre de jours écoulés.

**Chiffres de référence** (`bilans_reference`) : les totaux d'un exercice que
l'application ne porte pas en entier, saisis à la main sur `/bilan/chiffres`. Ils
ne servent que si les données manquent, et face à une année en cours un flux
affiche « x % atteint », jamais un recul. Il faut `bilan.consulter` et
`comptabilite.ecriture.enregistrer`.

**Ajouter un indicateur** : une entrée dans `INDICATEURS_BILAN` (flux ou photo,
et le sens qui est une bonne nouvelle, ou aucun) et sa lecture dans le secteur
de `mesures.ts`. Une photo se lit au soir du dernier jour, jamais à l'instant.

**Accès : la PDG le tient.** D'office : propriétaire, responsable informatique,
PDG et « Associé(e) » (`roleVoitBilan`) ; coché sur un autre rôle, le droit
`bilan.consulter` ne s'ouvre pas. La PDG (`estRolePdg`) ouvre ou ferme le module
à chaque compte sur `/bilan/acces`, propriétaire compris : sa décision
(`acces_bilan`) passe avant le rôle (`appliquerDecisionBilan`). À qui elle l'a
fermé, attribuer un rôle qui l'ouvre est refusé. Sans compte PDG actif, le
propriétaire règle l'accès. Un associé reçoit un compte SANS fiche au Personnel
(`ajouterMembre`, `sansFiche`), seul rôle dans ce cas.

## Une installation par client

Le même code sert MARIA GROUP et d'autres entreprises, une installation (base,
fichiers, domaine) par entreprise. `src/lib/reglages.ts` porte ce qui change :
nom de l'application, nom court, domaines d'adresses, matricules, titre du
dirigeant, pays, devise, fuseau, taux de taxe proposé. Sans réglage, tout vaut
ce que MARIA GROUP utilise depuis l'origine.

- **Un seul porteur** : `globalThis.mariaReglages`, lu en base au démarrage et
  après chaque enregistrement (`chargerReglages`), posé dans le <head> pour le
  navigateur. Il part à tout visiteur, même sans session : rien de confidentiel
  n'y entre.
- **Ne pas lire un réglage au chargement d'un module** (`const X =
  symboleDevise()`) : il figerait la valeur par défaut. Une fonction, ou un
  accesseur (`get libelle()`). Dates : `dateLocale(...)`. SQL : `at time zone
  ${FUSEAU_SQL}`.
- **Images** : `imageMarque(...)` (`src/lib/marque.ts`). Sans logo déposé, les
  initiales de l'entreprise, jamais le logo de MARIA GROUP.
- **Accès** : `adresseAutorisee` lit les domaines ; le propriétaire entre
  toujours. L'adresse du propriétaire de MARIA GROUP ne vaut que chez elle.
- **Pays** : `src/lib/pays.ts`. Les taux sont des propositions, modifiables.
  `couverturePays` dit ce qui manque dans un pays : à tenir à jour avec le code.
  La taxe se nomme par `nomTaxe()`, les identifiants légaux par
  `referentielEntreprise()` : ni « TVA », ni « RCCM », ni « NCC » en dur sur un
  écran ou un document commun à tous les pays.
- **Devise** : figée au premier montant (`compterMontants`). Un montant
  reste un ENTIER, dans la plus petite unité de la devise : 1250 vaut 1 250 F
  en XOF et 12,50 € en EUR. On affiche par `fmt` et `symboleCourt()`, on lit et
  on préremplit par `src/lib/saisie-montant.ts`, jamais par `Number`, `parseInt`
  ni `toLocaleString` : l'erreur vaut ×100. `tests/montants-passage.test.ts` le
  garde. Un nombre qui n'est pas un montant passe par `fmtEntier`. Les prix de
  départ des ouvrages sont en francs CFA et ne se proposent que là
  (`prixDepartDisponibles`).
- **Installer un client** : `ENTREPRISE_NOM`, `ENTREPRISE_PAYS`,
  `ENTREPRISE_DOMAINES`, `ENTREPRISE_LANGUE` (`fr` ou `en`),
  `MARIA_ADMIN_EMAIL`, `MARIA_ADMIN_MOT_DE_PASSE`.

## Support et mises à jour

Demande du propriétaire (30 décembre 2026).

- **Version** (`src/lib/version.ts`) : l'heure de construction, inscrite dans le
  code au build. L'onglet compare la sienne à `/api/version`. Changer d'écran
  charge de toute façon la nouvelle version (`deploymentId`) : le bouton
  « Mettre à jour » ne fait que recharger. Jamais de rechargement d'office, une
  saisie en cours serait perdue.
- **Trois modes** (`organizations.mode_mise_a_jour`, `/entreprise/mises-a-jour`) :
  `proposee` (départ d'un client), `automatique`, `silencieuse` (départ de
  MARIA GROUP). « Mise à jour effectuée » vient une fois par compte
  (`users.version_vue`), jamais à la première connexion.
- **Support** (`src/modules/support/`) : `support.utiliser` à tous les comptes,
  `support.traiter` pour répondre dans l'entreprise.
- **Entre installations** : le client appelle l'éditeur
  (`POST /api/support/echange`, clé `SUPPORT_CLE`), jamais l'inverse. Ne partent
  que les champs de `retourTransmis` et la version : ni auteur, ni donnée
  d'écran. En ajouter un change ce que le formulaire promet. Même identifiant
  des deux côtés, donc un renvoi ne fait pas de doublon.
- L'éditeur est l'installation de MARIA GROUP (`estEditeur`) ; l'onglet
  « Clients » y suit `support.clients` (propriétaire, responsable informatique ;
  pas le gérant), et seul le propriétaire relie ou coupe un client. **Une installation cliente ne
  se met pas à jour elle-même** : elle demande, l'éditeur sauvegarde et déploie.
  Lui donner une clé de Dokploy lui donnerait la main sur tous les clients.

## Règles et intitulés réglables

Demande du propriétaire (30 décembre 2026) : rien de métier en dur.

- **Règles** (`src/lib/parametres.ts`, onglet `/entreprise/regles`) : délais,
  seuils, taux et horaires. Le code ne porte que la valeur de départ et ses
  bornes ; on lit par `parametre("cle")`, à l'usage, jamais au chargement d'un
  module. Une règle nouvelle s'ajoute au catalogue avec son libellé, et son
  texte anglais : l'écran la montre de lui-même. Seules les valeurs changées
  sont en base (`organizations.parametres`). Restent des constantes les limites
  techniques et les barèmes légaux, qui ont leur propre écran.
- **Ce qui est figé garde ses règles** : une pièce validée, signée ou publiée
  recopie celles qu'elle a suivies (`evaluations_collaborateurs.part_taches`).
- **Intitulés** (`organizations.textes`, `/entreprise/application/textes`) : un
  texte entier de l'écran remplacé par celui de l'entreprise, après traduction,
  par la même fabrique JSX que la langue. `translate="no"` protège une saisie.
  `textesIntacts()` dit si l'affichage peut passer sans rien regarder.
- **Mention** du bas d'écran : `reglages().mention`, vide pour aucune.

## Langue des écrans

Une langue par installation (`organizations.langue`), français par défaut. On
écrit toujours le code et les textes EN FRANÇAIS : le texte français est la clé
du dictionnaire (`src/langue/en/*.json`), et rien ne s'importe dans l'écran.

- **Où ça traduit** : la fabrique JSX (`jsxImportSource: "@/langue"`) passe les
  textes au dictionnaire quand ils entrent dans une balise, un fragment ou un
  `Link`. En français elle ne touche à rien. Un texte absent reste en français.
- **`{}` tient une valeur.** `"Facture {} émise"` ; `{1}`, `{2}` changent
  l'ordre ou laissent tomber le « s » d'un pluriel. `tests/langue.test.ts`
  refuse une valeur perdue.
- **Nouveau texte, nouvelle ligne** : `pnpm textes` compte ce qui manque par
  dossier, `pnpm textes src/app/…` en donne la liste.
- **Ce que les gens écrivent ne se traduit pas**, sauf si une saisie est mot
  pour mot un texte connu (« Travaux ») : poser alors `translate="no"` sur la
  balise.
- **Nombres** : `fmtNombre` pour écrire, `decimaleEnPoint` avant de lire une
  quantité, jamais `replace(",", ".")` : en anglais « 12,500 » vaut douze mille
  cinq cents.
- Hors des balises (courriels, notifications du téléphone, tableurs exportés),
  rien ne traduit : appeler `traduire(...)`.

## Facture normalisée (FNE)

`src/modules/fne/` : certification des factures par la DGI de Côte d'Ivoire.
**Facultative et éteinte par défaut** (décision du 30 décembre 2026) : ne jamais
en faire une condition d'émission. Réglage : Entreprise, onglet FNE
(`organisation.parametres.gerer`), visible en CI et en XOF seulement
(`fneDisponible`). Certifier : `commercial.piece.gerer`, sur la facture émise.

- **Jamais deux certifications.** La ligne `en_cours` est posée avant l'appel,
  par un INSERT que seul un `echec` laisse refaire. Sans réponse lisible, le
  statut est `incertaine` : on vérifie dans l'espace FNE (`leverDoute`), on ne
  renvoie pas d'office. L'appel reste hors transaction.
- **Certifiée en production, une pièce ne se supprime plus**
  (`refuserSiCertifiee`), et son avoir ne s'annule plus. L'avoir se certifie à
  son tour, avec les articles rendus par la DGI, dans l'ordre de nos lignes.
- **Clés** chiffrées, jamais rendues au navigateur ni au journal. L'adresse de
  production finit par `dgi.gouv.ci`, en HTTPS. Celle d'essai est en HTTP
  clair : factures d'essai seulement.
- **Remise** : déduite du prix unitaire, `discount` vaut 0, car la procédure de
  la DGI n'en dit pas l'unité.
- Une certification d'essai ne s'imprime que pour l'entreprise, marquée
  « Spécimen », jamais sur le lien public du client.
- Tests : `appel` remplace `fetch`. **Jamais essayée contre la vraie DGI.**

## Double vérification, rappels et pannes

- **Double vérification** (`src/lib/auth/double-verification.ts`, `totp.ts`) :
  facultative, chacun la règle depuis le menu de son compte
  (`/double-verification`). Entre le mot de passe et le code, il n'y a pas de
  session, seulement un cookie chiffré de cinq minutes. Un code se consomme
  dans une écriture conditionnelle. Le compteur d'échecs ne revient à zéro
  qu'après le code. Un nouveau mot de passe donné par un responsable retire la
  double vérification ; `installer --reinitialiser` le fait pour le
  propriétaire. Le lien « mot de passe oublié » n'y touche pas.
- **Rappels** : `lancerRappels` (`src/lib/rappels.ts`) les réunit tous. Un
  rappel nouveau s'y ajoute. La coque l'appelle à chaque page, et la minuterie
  (`src/lib/minuterie.ts`) tous les quarts d'heure par `/api/rappels`, avec un
  jeton dérivé d'`AUTH_SECRET`. `RAPPELS_AUTOMATIQUES=0` l'arrête. Un rappel
  n'a donc pas toujours de session ni d'en-têtes : ne pas s'y appuyer.
- **Pannes** : `alerterErreurs` prévient le propriétaire dans la cloche, une
  fois par heure au plus, sans le message d'erreur. Un serveur éteint est vu de
  l'extérieur par `.github/workflows/surveillance.yml`.
- **En-têtes de sécurité** : `next.config.ts`. `frame-ancestors 'self'` interdit
  d'afficher l'application dans le site d'un autre.
