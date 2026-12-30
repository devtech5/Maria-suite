import { Fragment } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TEXTES_EN, VERSION_EN } from "@/langue/en";
import { proprietesTraduites } from "@/langue/proprietes";
import { poserTextes, traduire } from "@/langue/traduire";
import { poserReglages, REGLAGES_PAR_DEFAUT } from "@/lib/reglages";
import { montantEnSaisie, montantSaisi } from "@/lib/saisie-montant";
import { fmtQuantite, lireQuantite } from "@/modules/projets/dqe-regles";

const enAnglais = (devise = "GHS") => {
  poserReglages({ ...REGLAGES_PAR_DEFAUT, langue: "en", devise });
  poserTextes({
    Enregistrer: "Save",
    Payée: "Paid",
    "{} facture{} en retard": "{1} overdue invoice(s)",
    "Facture {} du {}": "Invoice {} of {}",
    "Règlement {} : facture soldée.": "Payment {}: invoice settled.",
    Découverte: "Discovery",
  });
};
afterEach(() => {
  poserReglages(REGLAGES_PAR_DEFAUT);
  poserTextes(null);
});

describe("en français", () => {
  it("rien ne change, pas même l'objet des propriétés", () => {
    const props = { children: "Enregistrer", title: "Payée" };
    expect(traduire("Enregistrer")).toBe("Enregistrer");
    expect(proprietesTraduites("button", props)).toBe(props);
  });
  it("un dictionnaire chargé ne suffit pas à traduire", () => {
    poserTextes({ Enregistrer: "Save" });
    expect(traduire("Enregistrer")).toBe("Enregistrer");
  });
});

describe("en anglais", () => {
  beforeEach(() => enAnglais());

  it("traduit un texte connu, garde ses espaces, laisse l'inconnu en français", () => {
    expect(traduire(" Enregistrer ")).toBe(" Save ");
    expect(traduire("Texte jamais traduit")).toBe("Texte jamais traduit");
  });
  it("remet les valeurs à leur place, et laisse tomber le « s » du pluriel français", () => {
    expect(traduire("3 factures en retard")).toBe("3 overdue invoice(s)");
    expect(traduire("Facture FAC-2026-00001 du 3 janvier 2027")).toBe("Invoice FAC-2026-00001 of 3 January 2027");
    expect(traduire("Règlement REG-1 : facture soldée.")).toBe("Payment REG-1: invoice settled.");
  });
  it("traduit les dates entières, jamais un mois au milieu d'une phrase saisie", () => {
    expect(traduire("mardi 29 décembre 2026")).toBe("Tuesday 29 December 2026");
    expect(traduire("Loyer de janvier")).toBe("Loyer de janvier");
  });
  it("traduit une étiquette suivie d'une valeur", () => {
    expect(traduire("Découverte · 0")).toBe("Discovery · 0");
  });
  it("recolle une phrase coupée par des valeurs", () => {
    expect(proprietesTraduites("p", { children: [3, " facture", "s", " en retard"] }).children).toEqual(["3 overdue invoice(s)"]);
  });
  it("ne traduit que les balises : un composant reçoit ses textes intacts", () => {
    const Composant = () => null;
    const props = { children: "Enregistrer" };
    expect(proprietesTraduites(Composant, props)).toBe(props);
    expect(proprietesTraduites(Fragment, props).children).toBe("Save");
  });
  it("une option garde la valeur française qui s'enregistre", () => {
    expect(proprietesTraduites("option", { children: "Payée" })).toEqual({ children: "Paid", value: "Payée" });
    expect(proprietesTraduites("option", { children: "Payée", value: "payee" }).value).toBe("payee");
  });
  it("ne touche ni une saisie, ni un élément marqué translate=no", () => {
    expect(proprietesTraduites("textarea", { children: "Payée" }).children).toBe("Payée");
    expect(proprietesTraduites("span", { children: "Payée", translate: "no" }).children).toBe("Payée");
    expect(proprietesTraduites("input", { value: "Payée", defaultValue: "Payée" })).toMatchObject({ value: "Payée", defaultValue: "Payée" });
  });
  it("lit et écrit les montants à l'anglaise", () => {
    expect(montantSaisi("12,500")).toBe(1_250_000);
    expect(montantSaisi("12,500.75")).toBe(1_250_075);
    expect(montantSaisi("1.250")).toBeNaN();
    expect(montantEnSaisie(1_250_075)).toBe("12500.75");
  });
  it("lit une quantité avec ses virgules de milliers, et relit ce qu'elle a écrit", () => {
    expect(lireQuantite("12,500")).toBe(12_500_000);
    expect(lireQuantite("12.5")).toBe(12_500);
    expect(lireQuantite("12,5")).toBe(12_500);
    for (const v of [500, 12_500, 1_250_075, 12_500_000]) expect(lireQuantite(fmtQuantite(v))).toBe(v);
  });
  it("sans décimales aussi", () => {
    enAnglais("XOF");
    expect(montantSaisi("12,500")).toBe(12_500);
  });
});

describe("le dictionnaire anglais", () => {
  it("ne contient ni texte vide, ni valeur perdue", () => {
    const fautes = Object.entries(TEXTES_EN).filter(([fr, en]) => {
      if (!en.trim()) return true;
      const trous = fr.split("{}").length - 1;
      const rangs = [...en.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
      return rangs.length ? rangs.some((r) => r < 1 || r > trous) : en.split("{}").length - 1 !== trous;
    });
    expect(fautes).toEqual([]);
  });
  it("porte une version, pour que le navigateur ne garde pas l'ancien", () => {
    expect(VERSION_EN).toMatch(/^[0-9a-z]+$/);
  });
});
