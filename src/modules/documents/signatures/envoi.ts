import "server-only";

import { courrielConfigure, envoyerCourriel } from "@/lib/courriel";
import { urlAbsolue } from "@/lib/liens-publics";
import { envoyerWhatsApp, whatsappConfigure } from "@/lib/whatsapp";
import { notifier } from "@/modules/communication/notifications";

import { noterEvenement, pourEnvoi, produireFinal, signatairesDeDemande, type Suite } from "./donnees";
import { JOUR, messageInvitation } from "./messages";
import { nomApplication } from "@/lib/reglages";

/**
 * Prévient les signataires : la cloche pour un compte, l'e-mail et WhatsApp
 * pour un extérieur, selon ce qui est renseigné ET branché. Ce qui est parti,
 * ou pas, s'inscrit à la piste d'audit ; quand rien n'a pu partir, le
 * demandeur l'apprend et transmet le lien lui-même.
 */
export async function prevenirSignataires(organizationId: string, ids: readonly string[], genre: "invitation" | "relance"): Promise<{ aTransmettre: string[] }> {
  const aTransmettre: string[] = [];
  for (const { s, d, document, entreprise, demandeur, jeton } of await pourEnvoi(organizationId, ids)) {
    let detail: string;
    if (s.userId) {
      await notifier(organizationId, [s.userId], {
        categorie: "signature",
        titre: `${genre === "relance" ? "Rappel, à signer" : "À signer"} : ${document}`,
        corps: `Demandé par ${demandeur ?? entreprise}, avant le ${JOUR.format(d.expireLe)}.${d.message ? ` « ${d.message} »` : ""}`,
        lien: `/a-signer/${s.id}`,
      });
      detail = `${s.nom}, notification dans ${nomApplication()}`;
    } else {
      const texte = messageInvitation({ nom: s.nom, entreprise, demandeur, document, expireLe: d.expireLe, lien: urlAbsolue(`/signer/${jeton}`), message: d.message, avecCode: s.codeChiffre !== null, rappel: genre === "relance" });
      const partis: string[] = [];
      if (s.email && courrielConfigure()) {
        const r = await envoyerCourriel({ a: s.email, sujet: `${genre === "relance" ? "Rappel : " : ""}${entreprise} vous demande de signer « ${document} »`, texte });
        if (r.ok) partis.push(`e-mail à ${s.email}`);
      }
      if (s.telephone && whatsappConfigure()) {
        const r = await envoyerWhatsApp(s.telephone, texte);
        if (r.ok) partis.push(`WhatsApp au ${s.telephone}`);
      }
      if (partis.length === 0) aTransmettre.push(s.nom);
      detail = `${s.nom}, ${partis.join(" et ") || "lien à transmettre par le demandeur"}`;
      if (partis.length === 0 && d.userId) {
        await notifier(organizationId, [d.userId], {
          categorie: "signature",
          titre: `Lien à transmettre à ${s.nom}`,
          corps: `${d.reference} · ${document}. Copiez son lien de signature ou envoyez-le par WhatsApp.`,
          lien: `/documents/signatures/${d.id}`,
        });
      }
    }
    await noterEvenement(organizationId, d.id, { type: genre, acteur: nomApplication(), signataireId: s.id, detail });
  }
  return { aTransmettre };
}

/** Après une signature : invite les suivants, ou produit le PDF signé et prévient tout le monde. */
export async function donnerSuite(suite: Suite): Promise<void> {
  const { organizationId, demandeId, reference } = suite;
  await prevenirSignataires(organizationId, suite.invites, "invitation");
  const lien = `/documents/signatures/${demandeId}`;
  if (!suite.complete) {
    if (suite.demandeurUserId) {
      await notifier(organizationId, [suite.demandeurUserId], { categorie: "signature", titre: `${suite.nom} a signé`, corps: `${reference} · il manque encore des signatures.`, lien });
    }
    return;
  }
  await produireFinal(organizationId, demandeId).catch((erreur) => console.error(`Signature ${reference} : PDF signé non produit, il le sera à la première ouverture`, erreur));
  const equipe = await signatairesDeDemande(demandeId);
  const comptes = new Set(equipe.flatMap((s) => (s.userId ? [s.userId] : [])));
  if (suite.demandeurUserId) comptes.add(suite.demandeurUserId);
  await notifier(organizationId, [...comptes], { categorie: "signature", titre: `Document signé par tous : ${reference}`, corps: "L'exemplaire signé et son certificat sont prêts.", lien });
  // Les extérieurs retrouvent leur exemplaire au même lien.
  for (const { s, document, entreprise, jeton } of await pourEnvoi(organizationId, equipe.filter((x) => !x.userId).map((x) => x.id))) {
    const texte = `Bonjour ${s.nom},\n\n« ${document} » est signé par tous. Votre exemplaire et son certificat de preuve : ${urlAbsolue(`/signer/${jeton}`)}\n\n${entreprise}`;
    if (s.email && courrielConfigure()) await envoyerCourriel({ a: s.email, sujet: `Document signé : ${document}`, texte });
    if (s.telephone && whatsappConfigure()) await envoyerWhatsApp(s.telephone, texte);
  }
}

export async function annoncerRefus(suite: Suite, motif: string): Promise<void> {
  if (!suite.demandeurUserId) return;
  await notifier(suite.organizationId, [suite.demandeurUserId], {
    categorie: "signature",
    titre: `${suite.nom} a refusé de signer`,
    corps: `${suite.reference} · ${motif}`,
    lien: `/documents/signatures/${suite.demandeId}`,
  });
}
