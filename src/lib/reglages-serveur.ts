import "server-only";

import { and, asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { memberships, organizations, users } from "@/db/schema";

import { TEXTES_EN } from "@/langue/en";
import { poserTextes } from "@/langue/traduire";

import { initiales } from "./marque";
import { poserAdressesException, poserReglages, REGLAGES_PAR_DEFAUT } from "./reglages";
import { modeValide } from "./version";

/** L'installation d'origine : elle garde ses images de marque et le nom « Maria Suite ». */
const SLUG_MARIA = "maria-group";

/**
 * Lit les réglages de l'entreprise et les pose pour tout le serveur.
 * Appelé au démarrage, puis après chaque enregistrement d'« Entreprise ».
 * Base sans entreprise : les valeurs d'origine restent.
 */
export async function chargerReglages(): Promise<void> {
  const [o] = await db.select().from(organizations).orderBy(asc(organizations.createdAt)).limit(1);
  if (!o) {
    poserTextes(null);
    return poserReglages(null);
  }

  poserTextes(o.langue === "en" ? TEXTES_EN : null);
  const maria = o.slug === SLUG_MARIA;
  const d = REGLAGES_PAR_DEFAUT;
  poserReglages({
    application: o.nomApplication ?? (maria ? d.application : o.langue === "en" ? "Workspace" : "Espace de gestion"),
    nomCourt: o.nomCourt ?? (maria ? d.nomCourt : o.name),
    raisonSociale: o.name,
    slogan: o.slogan ?? "",
    marque: maria ? "maria" : "propre",
    logo: o.logo ? `/api/marque/logo?v=${o.version}` : null,
    couleur: o.couleurDocuments ?? d.couleur,
    couleurSecondaire: o.couleurSecondaire ?? d.couleurSecondaire,
    domaines: o.domainesEmail.length > 0 || !maria ? o.domainesEmail : d.domaines,
    prefixeMatricule: o.prefixeMatricule ?? (maria ? d.prefixeMatricule : initiales(o.nomCourt ?? o.name)),
    direction: o.titreDirection ?? (maria ? d.direction : "la Direction"),
    organe: o.organeSupreme ?? "",
    pays: o.countryCode,
    devise: o.currency,
    fuseau: o.timezone,
    langue: o.langue,
    tauxTva: o.tauxTvaDefaut,
    parametres: o.parametres,
    textes: o.textes,
    mention: o.mentionPied ?? d.mention,
    miseAJour: modeValide(o.modeMiseAJour) ? o.modeMiseAJour : maria ? d.miseAJour : "proposee",
    ville: o.city ?? (maria ? d.ville : ""),
  });

  // Le propriétaire entre toujours, même si son adresse est hors des domaines :
  // une faute de frappe dans un domaine ne ferme pas l'application à tous.
  const proprietaires = await db
    .select({ email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, o.id), eq(memberships.isOwner, true)));
  poserAdressesException(proprietaires.flatMap((p) => (p.email ? [p.email] : [])));
}
