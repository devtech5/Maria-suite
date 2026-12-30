import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";

import { entrepriseDeLEnvironnement, ENTREPRISE, proprietaireDeLEnvironnement } from "@/db/installation";
import { ADRESSE_PROPRIETAIRE, adresseAutorisee, emailProfessionnelNormalise } from "@/lib/auth/identifiants";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { contrasteAvecBlanc, couleurPorteuse, imageMarque, initiales, stylesMarque } from "@/lib/marque";
import { couverturePays, PAYS, paysDe, referentielPays } from "@/lib/pays";
import { dateLocale, deLaDirection, fuseauValide, motifAdressePro, poserAdressesException, poserReglages, REGLAGES_PAR_DEFAUT, scriptReglages, symboleDevise, type Reglages } from "@/lib/reglages";
import { formaterMatricule } from "@/modules/personnes/calcul";

const AUTRE: Reglages = {
  ...REGLAGES_PAR_DEFAUT, application: "Teranga Gestion", nomCourt: "TERANGA BTP", raisonSociale: "Teranga BTP SA", marque: "propre",
  couleur: "#F2C230", domaines: ["teranga.example", "teranga.sn"], prefixeMatricule: "TB", direction: "le Directeur général", pays: "SN", fuseau: "Asia/Tokyo",
};

afterEach(() => {
  poserReglages(null);
  poserAdressesException([]);
});

describe("réglages de l'installation", () => {
  it("garde MARIA GROUP telle quelle sans réglage", () => {
    expect(symboleDevise()).toBe("FCFA");
    expect(deLaDirection()).toBe("de la Présidente");
    expect(imageMarque("logo")).toBe("/marque/logo-maria-group.svg");
    expect(stylesMarque()).toBe("");
    expect(formaterMatricule("2026-01-05", 7)).toBe("MG-2601-007");
  });

  it("ferme l'installation d'un autre client aux adresses de MARIA GROUP", () => {
    poserReglages(AUTRE);
    expect(adresseAutorisee("awa@maria-groupe.com")).toBe(false);
    expect(adresseAutorisee(ADRESSE_PROPRIETAIRE)).toBe(false);
    expect(adresseAutorisee("awa@teranga.sn")).toBe(true);
    expect(adresseAutorisee("awa@faux-teranga.sn")).toBe(false);
    expect(adresseAutorisee("patron@gmail.com")).toBe(false);
    poserAdressesException(["Patron@Gmail.com"]);
    expect(adresseAutorisee("patron@gmail.com")).toBe(true);
    expect(emailProfessionnelNormalise("patron@gmail.com")).toBeNull();
  });

  it("n'admet personne quand aucun domaine n'est réglé", () => {
    poserReglages({ ...AUTRE, domaines: [] });
    expect(adresseAutorisee("awa@")).toBe(false);
    expect(adresseAutorisee("awa@entreprise.com")).toBe(false);
  });

  it("accepte dans les formulaires les domaines de l'entreprise, majuscules comprises", () => {
    poserReglages(AUTRE);
    const motif = new RegExp(`^(?:${motifAdressePro()})$`, "v");
    expect(motif.test("Awa@Teranga.SN")).toBe(true);
    expect(motif.test("awa@terangaXsn")).toBe(false);
  });

  it("ne montre jamais le logo d'une autre entreprise", () => {
    poserReglages(AUTRE);
    expect(imageMarque("logo")).toMatch(/^data:image\/svg\+xml,/);
    poserReglages({ ...AUTRE, logo: "/api/marque/logo?v=3" });
    expect(imageMarque("filigrane")).toBe("/api/marque/logo?v=3");
    expect(initiales("Société Korhogo Bâtiment")).toBe("SK");
    expect(initiales("Nordika")).toBe("NO");
  });

  it("assombrit une couleur trop claire pour porter du texte blanc", () => {
    expect(contrasteAvecBlanc(couleurPorteuse("#F2C230"))).toBeGreaterThanOrEqual(7);
    expect(couleurPorteuse("#162E49")).toBe("#162E49");
  });

  it("accorde le titre du dirigeant", () => {
    poserReglages(AUTRE);
    expect(deLaDirection()).toBe("du Directeur général");
  });

  it("écrit les dates et le SQL au fuseau en cours, même depuis une constante de module", () => {
    const format = dateLocale({ dateStyle: "short", timeStyle: "short" });
    const fragment = sql`(x at time zone ${FUSEAU_SQL})::date`;
    const minuit = new Date("2026-12-31T20:00:00Z");
    expect(format.format(minuit)).toContain("31/12/2026");
    poserReglages(AUTRE);
    expect(format.format(minuit)).toContain("01/01/2027");
    expect(new PgDialect().sqlToQuery(fragment)).toMatchObject({ sql: "(x at time zone ('Asia/Tokyo'))::date", params: [] });
  });

  it("n'écrit jamais un fuseau douteux dans une requête, ni une balise dans la page", () => {
    expect(fuseauValide("UTC'; drop table users; --")).toBe(false);
    poserReglages({ ...AUTRE, fuseau: "x' or '1'='1" });
    expect(new PgDialect().sqlToQuery(sql`${FUSEAU_SQL}`).sql).toBe("('UTC')");
    expect(scriptReglages({ ...AUTRE, nomCourt: "</script><script>alert(1)" })).not.toContain("</script>");
  });
});

describe("référentiel des pays", () => {
  it("n'a que des pays complets, uniques, au fuseau et à la devise connus", () => {
    expect(new Set(PAYS.map((p) => p.code)).size).toBe(PAYS.length);
    const devises = new Set(Intl.supportedValuesOf("currency"));
    for (const p of PAYS) {
      expect(p.code, p.nom).toMatch(/^[A-Z]{2}$/);
      expect(fuseauValide(p.fuseau), p.fuseau).toBe(true);
      expect(devises.has(p.devise), p.devise).toBe(true);
      for (const t of [p.nom, p.taxe, p.identifiantFiscal, p.identifiantFiscalLong, p.registre]) expect(t, p.code).toBeTruthy();
      if (p.tauxBp !== null) expect(p.tauxBp >= 0 && p.tauxBp <= 5000, p.code).toBe(true);
    }
  });

  it("garde les sigles d'origine et reste neutre pour un pays inconnu", () => {
    expect(referentielPays("CI").identifiantFiscal).toBe("NCC");
    expect(referentielPays("sn").identifiantFiscal).toBe("NINEA");
    expect(referentielPays("XX").identifiantFiscal).toBe("N° contribuable");
    expect(paysDe("CM")?.tauxBp).toBe(1925);
  });

  it("dit franchement ce qui manque hors de Côte d'Ivoire", () => {
    const etat = (code: string, sujet: string) => couverturePays(paysDe(code)!, false).find((c) => c.sujet === sujet)?.etat;
    expect(etat("CI", "Paie")).toBe("pret");
    expect(etat("SN", "Comptabilité")).toBe("pret");
    expect(etat("SN", "Paie")).toBe("a_construire");
    expect(etat("FR", "Montants")).toBe("pret");
    expect(etat("FR", "Comptabilité")).toBe("a_construire");
  });
});

describe("installation d'un autre client", () => {
  it("installe MARIA GROUP sans variable", () => {
    expect(entrepriseDeLEnvironnement({})).toBe(ENTREPRISE);
  });
  it("reprend devise, fuseau et taux du pays", () => {
    expect(entrepriseDeLEnvironnement({ ENTREPRISE_NOM: "Nordika Études", ENTREPRISE_PAYS: "ma", ENTREPRISE_DOMAINES: "@Nordika.MA, nordika.com" })).toMatchObject({
      slug: "nordika-etudes", devise: "MAD", fuseau: "Africa/Casablanca", tauxTva: 2000, domaines: ["nordika.ma", "nordika.com"],
    });
  });
  it("exige le pays et l'adresse du propriétaire", () => {
    expect(() => entrepriseDeLEnvironnement({ ENTREPRISE_NOM: "X SA" })).toThrow(/ENTREPRISE_PAYS/);
    expect(() => proprietaireDeLEnvironnement({ ENTREPRISE_NOM: "X SA" })).toThrow(/MARIA_ADMIN_EMAIL/);
  });
});
