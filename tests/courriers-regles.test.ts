import { describe, expect, it } from "vitest";

import {
  enRetard,
  estDestinataire,
  gestesCourrier,
  objetReponse,
  peutReprendre,
  peutTraiter,
  refusImputation,
  resumeSuivi,
  typeImporte,
  voitCourrier,
  type ActeurCourrier,
  type ImputationVue,
} from "@/modules/courriers/regles";

const compte = (x: Partial<ActeurCourrier> = {}): ActeurCourrier => ({ userId: "u", estProprietaire: false, serviceIds: [], gerer: false, consulter: false, imputer: false, ...x });
const imputation = (x: Partial<ImputationVue> = {}): ImputationVue => ({ serviceId: "compta", destinataireUserId: null, imputeParUserId: "auteur", statut: "impute", ...x });
const ouvert = { auteurId: "auteur", confidentiel: false };
const secret = { auteurId: "auteur", confidentiel: true };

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
    expect(gestesCourrier(auteur, ouvert, false)).toEqual({ modifier: true, retirer: true, envoyer: true, imputer: true });
    expect(gestesCourrier(auteur, ouvert, true)).toEqual({ modifier: false, retirer: false, envoyer: true, imputer: true });
    expect(gestesCourrier(compte(), ouvert, false)).toEqual({ modifier: false, retirer: false, envoyer: false, imputer: false });
    expect(gestesCourrier(compte({ gerer: true, imputer: true }), secret, false).imputer).toBe(false);
  });
  it("une imputation reçue ne se reprend plus", () => {
    expect(peutReprendre(compte({ userId: "auteur" }), ouvert, imputation())).toBe(true);
    expect(peutReprendre(compte({ userId: "auteur" }), ouvert, imputation({ statut: "recu" }))).toBe(false);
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
    expect(resumeSuivi([], false, false).libelle).toBe("Non transmis");
    expect(resumeSuivi([{ statut: "traite" }, { statut: "recu" }], false, false).libelle).toBe("Traité par 1 sur 2");
    expect(resumeSuivi([], false, true).libelle).toBe("Remis en réponse");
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
