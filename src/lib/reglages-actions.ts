"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { memberships, organizations, users } from "@/db/schema";
import { tracer } from "@/lib/audit";
import { exigerEntreprise } from "@/lib/auth/dal";
import { refusDroit } from "@/lib/droits/garde";
import type { Resultat } from "@/lib/identite-actions";
import { DEVISES, paysDe } from "@/lib/pays";
import { lireParametres, lireTextesPropres, MENTION_MAX } from "@/lib/parametres";
import { fuseauValide, reglages } from "@/lib/reglages";
import { chargerReglages } from "@/lib/reglages-serveur";
import { compterMontants } from "@/lib/reglages-devise";

const DOMAINE = /^(?=.{4,120}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,}$/;
/** Messageries ouvertes à tous : les admettre ouvrirait l'application au monde entier. */
const DOMAINES_PUBLICS = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.fr", "outlook.com", "outlook.fr", "hotmail.com", "hotmail.fr", "live.com", "live.fr", "icloud.com", "proton.me", "protonmail.com", "aol.com", "orange.fr"]);

const application = z.object({
  application: z.string().trim().min(2, "Donnez un nom à l'application.").max(40, "Nom de l'application : 40 caractères au plus."),
  nomCourt: z.string().trim().min(2, "Le nom court est requis.").max(24, "Nom court : 24 caractères au plus."),
  direction: z.string().trim().regex(/^(?:la |le |l')\p{L}[\p{L}\s'’-]{1,40}$/u, "Titre du dirigeant : avec son article, « la Présidente », « le Directeur général »."),
  organe: z.string().trim().max(60, "Organe au-dessus du dirigeant : 60 caractères au plus."),
  prefixeMatricule: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,6}$/, "Préfixe du matricule : une à six lettres ou chiffres."),
  mention: z.string().trim().max(MENTION_MAX, `Mention : ${MENTION_MAX} caractères au plus.`),
  domaines: z.array(z.string().trim().toLowerCase().transform((d) => d.replace(/^@/, ""))).min(1, "Au moins un domaine d'adresses.").max(10),
});

/** Nom de l'application, titre du dirigeant, matricules et adresses admises. */
export async function modifierApplication(saisie: z.input<typeof application>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const analyse = application.safeParse(saisie);
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  const v = { ...analyse.data, domaines: [...new Set(analyse.data.domaines)] };
  for (const d of v.domaines) {
    if (!DOMAINE.test(d)) return { ok: false, message: `« ${d} » n'est pas un domaine : écrivez la partie après le @, par exemple entreprise.com.` };
    if (DOMAINES_PUBLICS.has(d)) return { ok: false, message: `« ${d} » est ouvert à tout le monde : seul un domaine de l'entreprise convient.` };
  }

  // Retirer un domaine fermerait la porte à ceux qui l'utilisent : on le refuse
  // tant qu'un compte actif en dépend. Le propriétaire, lui, entre toujours.
  const comptes = await db
    .select({ email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, session.organizationId), eq(memberships.status, "actif"), eq(memberships.isOwner, false)));
  const exclus = comptes.filter((c) => c.email && !v.domaines.includes(c.email.toLowerCase().split("@")[1] ?? ""));
  if (exclus.length > 0) {
    const domaines = [...new Set(exclus.map((c) => `@${c.email!.split("@")[1]}`))].join(", ");
    return { ok: false, message: `${exclus.length} compte${exclus.length > 1 ? "s" : ""} actif${exclus.length > 1 ? "s" : ""} en ${domaines} ne pourrai${exclus.length > 1 ? "en" : ""}t plus entrer. Gardez ce domaine, ou fermez d'abord ces comptes.` };
  }

  await db
    .update(organizations)
    .set({
      nomApplication: v.application,
      nomCourt: v.nomCourt,
      titreDirection: v.direction,
      organeSupreme: v.organe,
      prefixeMatricule: v.prefixeMatricule,
      domainesEmail: v.domaines,
      mentionPied: v.mention,
      updatedAt: new Date(),
      version: sql`${organizations.version} + 1`,
    })
    .where(eq(organizations.id, session.organizationId));
  await chargerReglages();
  await tracer({ action: "organisation.application", entite: "organisation", entiteId: session.organizationId, apres: v });
  revalidatePath("/", "layout");
  return { ok: true, message: "Enregistré. Le nom et les adresses valent dès maintenant pour tout le monde." };
}

const pays = z.object({
  pays: z.string().refine((c) => paysDe(c) !== undefined, "Choisissez un pays de la liste."),
  devise: z.string().refine((d) => DEVISES.includes(d), "Choisissez une devise de la liste."),
  fuseau: z.string().max(60).refine(fuseauValide, "Fuseau horaire inconnu."),
  langue: z.enum(["fr", "en"], "Choisissez la langue des écrans."),
  tauxTva: z.number().int("Taux de taxe : deux décimales au plus.").min(0, "Taux de taxe négatif.").max(5000, "Taux de taxe : 50 % au plus."),
});

/** Pays, devise, fuseau et taux proposé. La devise se fige au premier montant enregistré. */
export async function modifierPays(saisie: z.input<typeof pays>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const analyse = pays.safeParse(saisie);
  if (!analyse.success) return { ok: false, message: analyse.error.issues[0].message };
  const v = analyse.data;

  const [avant] = await db
    .select({ pays: organizations.countryCode, devise: organizations.currency, fuseau: organizations.timezone, langue: organizations.langue, tauxTva: organizations.tauxTvaDefaut })
    .from(organizations)
    .where(eq(organizations.id, session.organizationId));
  if (!avant) return { ok: false, message: "Entreprise introuvable." };
  if (v.devise !== avant.devise && (await compterMontants(session.organizationId)) > 0) {
    return { ok: false, message: `Des montants sont déjà enregistrés en ${avant.devise} : changer la devise les renommerait sans les convertir.` };
  }

  await db
    .update(organizations)
    .set({ countryCode: v.pays, currency: v.devise, timezone: v.fuseau, langue: v.langue, tauxTvaDefaut: v.tauxTva, updatedAt: new Date(), version: sql`${organizations.version} + 1` })
    .where(eq(organizations.id, session.organizationId));
  await chargerReglages();
  await tracer({ action: "organisation.pays", entite: "organisation", entiteId: session.organizationId, avant, apres: v });
  revalidatePath("/", "layout");
  return { ok: true, message: "Pays enregistré. Les pièces déjà émises gardent leurs taux." };
}

/** Délais, seuils, taux et horaires de l'entreprise (`src/lib/parametres.ts`). */
export async function modifierParametres(saisie: Record<string, number>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  if (typeof saisie !== "object" || saisie === null) return { ok: false, message: "Saisie illisible." };
  const lu = lireParametres({ ...reglages().parametres, ...saisie });
  if ("erreur" in lu) return { ok: false, message: lu.erreur };
  return poser(session.organizationId, "organisation.regles", { parametres: lu.valeurs }, "Règles enregistrées. Elles valent dès maintenant pour tout le monde.");
}

const intitules = z.array(z.object({ de: z.string().max(1000), vers: z.string().max(1000) })).max(1000);

/** Les intitulés de l'écran que l'entreprise écrit à sa façon. */
export async function modifierTextes(saisie: z.input<typeof intitules>): Promise<Resultat> {
  const session = await exigerEntreprise();
  const refus = await refusDroit("organisation.parametres.gerer");
  if (refus) return { ok: false, message: refus.erreur };
  const analyse = intitules.safeParse(saisie);
  if (!analyse.success) return { ok: false, message: "Saisie illisible." };
  const lu = lireTextesPropres(analyse.data);
  if ("erreur" in lu) return { ok: false, message: lu.erreur };
  return poser(session.organizationId, "organisation.intitules", { textes: lu.textes }, "Intitulés enregistrés pour tout le monde.");
}

async function poser(organizationId: string, action: string, valeurs: { parametres: Record<string, number> } | { textes: Record<string, string> }, message: string): Promise<Resultat> {
  const [avant] = await db.select({ parametres: organizations.parametres, textes: organizations.textes }).from(organizations).where(eq(organizations.id, organizationId));
  if (!avant) return { ok: false, message: "Entreprise introuvable." };
  await db
    .update(organizations)
    .set({ ...valeurs, updatedAt: new Date(), version: sql`${organizations.version} + 1` })
    .where(eq(organizations.id, organizationId));
  await chargerReglages();
  await tracer({ action, entite: "organisation", entiteId: organizationId, avant: "textes" in valeurs ? { textes: avant.textes } : { parametres: avant.parametres }, apres: valeurs });
  revalidatePath("/", "layout");
  return { ok: true, message };
}
