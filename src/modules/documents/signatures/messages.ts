export const JOUR = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Abidjan" });

/** Le mot qui accompagne le lien, envoyé par l'application ou recopié par le demandeur. Le code n'y figure jamais. */
export function messageInvitation(m: {
  nom: string;
  entreprise: string;
  demandeur: string | null;
  document: string;
  expireLe: Date;
  lien: string;
  message?: string | null;
  avecCode: boolean;
  rappel?: boolean;
}): string {
  return [
    `Bonjour ${m.nom},`,
    `${m.rappel ? "Rappel : " : ""}${m.demandeur ? `${m.demandeur} (${m.entreprise})` : m.entreprise} vous demande de signer « ${m.document} » avant le ${JOUR.format(m.expireLe)}.`,
    m.message ? `« ${m.message} »` : null,
    `Lisez et signez depuis votre téléphone, sans compte : ${m.lien}`,
    m.avecCode ? "Un code à six chiffres vous sera donné de vive voix." : null,
    "Ce lien vous est personnel : ne le transmettez pas.",
  ]
    .filter(Boolean)
    .join("\n\n");
}
