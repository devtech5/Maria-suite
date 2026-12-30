import { describe, expect, it } from "vitest";

import {
  enRetard,
  estDestinataire,
  gestesCourrier,
  gestesExamen,
  objetReponse,
  peutReprendre,
  peutTraiter,
  refusImputation,
  resumeSuivi,
  statutSoumis,
  typeImporte,
  voitCourrier,
  type ActeurCourrier,
  type CourrierVu,
  type ImputationVue,
} from "@/modules/courriers/regles";

const compte = (x: Partial<ActeurCourrier> = {}): ActeurCourrier => ({ userId: "u", estProprietaire: false, serviceIds: [], gerer: false, consulter: false, imputer: false, verifier: false, valider: false, estPdg: false, ...x });
const imputation = (x: Partial<ImputationVue> = {}): ImputationVue => ({ serviceId: "compta", destinataireUserId: null, imputeParUserId: "auteur", statut: "impute", ...x });
const ouvert: CourrierVu = { auteurId: "auteur", confidentiel: false, statut: "valide", importe: false };
const secret: CourrierVu = { ...ouvert, confidentiel: true };

describe("qui lit un courrier", () => {
  it("son auteur, son signataire et le département concerné ; pas les autres", () => {
    expect(voitCourrier(compte({ userId: "auteur" }), secret, [])).toBe(true);
    expect(voitCourrier(compte(), { ...secret, signataire: true }, [])).toBe(true);
    expect(voitCourrier(compte({ serviceIds: ["compta"] }), ouvert, [imputation()])).toBe(true);
    expect(voitCourrier(compte({ serviceIds: ["logistique"] }), ouvert, [imputation()])).toBe(false);
  });
  it("un confidentiel échappe à qui tient les documents, et au reste du département quand il est nominatif", () => {
    const tous = compte({ gerer: true, consulter: true, imputer: true });
    expect(voitCourrier(tous, ouvert, [])).toBe(true);
    expect(voitCourrier(tous, secret, [])).toBe(false);
    const nominatif = imputation({ destinataireUserId: "awa" });
    expect(estDestinataire(compte({ serviceIds: ["compta"] }), secret, nominatif)).toBe(false);
    expect(estDestinataire(compte({ serviceIds: ["compta"] }), ouvert, nominatif)).toBe(true);
    expect(voitCourrier(compte({ userId: "awa" }), secret, [nominatif])).toBe(true);
  });
});

describe("qui agit", () => {
  it("l'auteur ne répond pas à son propre courrier, même dans son département", () => {
    expect(peutTraiter(compte({ userId: "auteur", serviceIds: ["compta"] }), ouvert, imputation())).toBe(false);
    expect(peutTraiter(compte({ serviceIds: ["compta"] }), ouvert, imputation())).toBe(true);
    expect(peutTraiter(compte({ serviceIds: ["compta"] }), ouvert, imputation({ statut: "traite" }))).toBe(false);
  });
  it("transmis, un courrier ne se modifie ni ne se retire", () => {
    const auteur = compte({ userId: "auteur" });
    expect(gestesCourrier(auteur, { ...ouvert, statut: "brouillon" }, false)).toMatchObject({ modifier: true, retirer: true, soumettre: true });
    expect(gestesCourrier(auteur, ouvert, true)).toEqual({ modifier: false, soumettre: false, reprendre: false, retirer: false, imprimer: true, envoyer: true, imputer: true });
    expect(gestesCourrier(compte(), ouvert, false)).toMatchObject({ modifier: false, retirer: false, soumettre: false, reprendre: false, envoyer: false, imputer: false });
    expect(gestesCourrier(compte({ gerer: true, imputer: true }), secret, false).imputer).toBe(false);
  });
  it("une imputation reçue ne se reprend plus", () => {
    expect(peutReprendre(compte({ userId: "auteur" }), ouvert, imputation())).toBe(true);
    expect(peutReprendre(compte({ userId: "auteur" }), ouvert, imputation({ statut: "recu" }))).toBe(false);
  });
});

describe("l'examen avant la sortie", () => {
  const assistante = compte({ userId: "assistante", verifier: true, imputer: true });
  const pdg = compte({ userId: "pdg", valider: true, estPdg: true });
  const auteur = compte({ userId: "auteur" });

  it("rien ne s'imprime, ne s'envoie ni ne s'impute avant la validation, pour personne", () => {
    for (const statut of ["brouillon", "a_verifier", "a_valider"] as const)
      for (const a of [auteur, assistante, pdg, compte({ userId: "auteur", estProprietaire: true, verifier: true, valider: true })])
        expect(gestesCourrier(a, { ...ouvert, statut }, false)).toMatchObject({ imprimer: false, envoyer: false, imputer: false });
  });
  it("un courrier importé se distribue sans attendre, mais ne s'imprime ni ne s'envoie", () => {
    expect(gestesCourrier(auteur, { ...ouvert, statut: "brouillon", importe: true }, false)).toMatchObject({ imputer: true, imprimer: false, envoyer: false });
  });
  it("l'assistante vérifie, la PDG valide, et la PDG supplée l'assistante absente", () => {
    const verif = { ...ouvert, statut: "a_verifier" as const };
    const valid = { ...ouvert, statut: "a_valider" as const };
    expect(gestesExamen(assistante, verif)).toEqual({ verifier: true, valider: false, renvoyer: true });
    expect(gestesExamen(assistante, valid)).toEqual({ verifier: false, valider: false, renvoyer: false });
    expect(gestesExamen(pdg, verif)).toEqual({ verifier: false, valider: true, renvoyer: true });
    expect(gestesExamen(pdg, valid)).toEqual({ verifier: false, valider: true, renvoyer: true });
    expect(gestesExamen(auteur, valid)).toEqual({ verifier: false, valider: false, renvoyer: false });
    // Tenir tous les droits ne permet pas de valider son propre courrier, sauf au propriétaire.
    const support = compte({ userId: "auteur", verifier: true, valider: true });
    expect(gestesExamen(support, valid).valider).toBe(false);
    expect(gestesExamen({ ...support, estProprietaire: true }, valid).valider).toBe(true);
  });
  it("saute la vérification pour l'assistante ou sans assistante, et tout l'examen pour la PDG", () => {
    expect(statutSoumis(auteur, "auteur", ["assistante"])).toBe("a_verifier");
    expect(statutSoumis(assistante, "assistante", ["assistante"])).toBe("a_valider");
    expect(statutSoumis(auteur, "auteur", [])).toBe("a_valider");
    expect(statutSoumis(pdg, "pdg", ["assistante"])).toBe("valide");
    // Le brouillon d'un autre soumis par la PDG passe comme les autres.
    expect(statutSoumis(pdg, "auteur", ["assistante"])).toBe("a_verifier");
  });
  it("un confidentiel se lit pendant l'examen et par qui l'a décidé, pas avant", () => {
    expect(voitCourrier(assistante, { ...secret, statut: "brouillon" }, [])).toBe(false);
    expect(voitCourrier(assistante, { ...secret, statut: "a_verifier" }, [])).toBe(true);
    expect(voitCourrier(assistante, secret, [])).toBe(false);
    expect(voitCourrier(assistante, { ...secret, examinateurs: ["assistante", "pdg"] }, [])).toBe(true);
  });
  it("soumis, seul qui l'examine le corrige ; son auteur le reprend", () => {
    const verif = { ...ouvert, statut: "a_verifier" as const };
    expect(gestesCourrier(auteur, verif, false)).toMatchObject({ modifier: false, reprendre: true });
    expect(gestesCourrier(assistante, verif, false)).toMatchObject({ modifier: true, reprendre: false });
    expect(gestesCourrier(auteur, ouvert, false)).toMatchObject({ modifier: false, reprendre: true });
    expect(gestesCourrier(auteur, ouvert, true).reprendre).toBe(false);
  });
});

describe("imputation et suivi", () => {
  it("refuse sans département, à une date passée ou inconnue", () => {
    const s = { serviceIds: ["a"], instructions: "", delaiReponse: "", priorite: "normale" };
    expect(refusImputation(s, "2026-12-29")).toBeNull();
    expect(refusImputation({ ...s, serviceIds: [] }, "2026-12-29")).toMatch(/au moins un/);
    expect(refusImputation({ ...s, delaiReponse: "2026-12-28" }, "2026-12-29")).toMatch(/passée/);
    expect(refusImputation({ ...s, delaiReponse: "demain" }, "2026-12-29")).toMatch(/illisible/);
    expect(refusImputation({ ...s, priorite: "toString" }, "2026-12-29")).toMatch(/Priorité/);
  });
  it("résume et compte les retards", () => {
    expect(resumeSuivi([], false, false, "brouillon").libelle).toBe("Brouillon");
    expect(resumeSuivi([], false, false, "brouillon", true).libelle).toBe("À corriger");
    expect(resumeSuivi([], false, false, "a_valider").libelle).toBe("Conforme, à valider");
    expect(resumeSuivi([{ statut: "traite" }, { statut: "recu" }], false, false, "valide").libelle).toBe("Traité par 1 sur 2");
    expect(resumeSuivi([], false, true, "valide").libelle).toBe("Remis en réponse");
    expect(enRetard({ statut: "recu", delaiReponse: "2026-12-28" }, "2026-12-29")).toBe(true);
    expect(enRetard({ statut: "traite", delaiReponse: "2026-12-28" }, "2026-12-29")).toBe(false);
  });
  it("n'empile pas les « Réponse : »", () => {
    expect(objetReponse("Congés")).toBe("Réponse : Congés");
    expect(objetReponse("Réponse : Congés")).toBe("Réponse : Congés");
  });
});

describe("type d'un fichier importé", () => {
  it("se lit dans ses octets, pas dans son nom", () => {
    expect(typeImporte("lettre.png", new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe("application/pdf");
    expect(typeImporte("photo.jpg", new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(typeImporte("archive.zip", new Uint8Array([0x50, 0x4b, 3, 4]))).toBeNull();
    expect(typeImporte("page.pdf", new TextEncoder().encode("<script>"))).toBeNull();
    expect(typeImporte("ancien.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toBeNull();
  });
});
