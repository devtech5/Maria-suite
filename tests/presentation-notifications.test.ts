import { describe, expect, it } from "vitest";

import {
  familleDe,
  heureRelative,
  libelleJour,
  nouvellesAnnoncees,
  regrouper,
  type NotificationAffichee,
} from "@/modules/communication/presentation-notifications";

const FUSEAU = "Africa/Abidjan";
const MAINTENANT = new Date("2026-12-11T19:30:00Z");

function n(id: string, categorie: string, le: string, lue = false): NotificationAffichee {
  return { id, categorie, titre: id, corps: null, lien: null, lue, le };
}

describe("regrouper", () => {
  it("range par jour puis empile par module, la plus récente en tête", () => {
    const jours = regrouper(
      [
        n("c1", "conge", "2026-12-11T10:00:00Z"),
        n("t1", "tache", "2026-12-11T12:00:00Z"),
        n("c2", "conge", "2026-12-11T18:00:00Z", true),
        n("a1", "anniversaire", "2026-12-10T08:00:00Z"),
        n("v1", "visiteur", "2026-12-01T08:00:00Z"),
      ],
      MAINTENANT,
      FUSEAU,
    );
    expect(jours.map((j) => j.libelle)).toEqual(["Aujourd'hui", "Hier", "mardi 1 décembre"]);
    const [aujourdhui] = jours;
    expect(aujourdhui.piles.map((p) => p.categorie)).toEqual(["conge", "tache"]);
    expect(aujourdhui.piles[0].notifications.map((x) => x.id)).toEqual(["c2", "c1"]);
    expect(aujourdhui.piles[0].nonLues).toBe(1);
  });

  it("suit le fuseau de l'entreprise pour couper les jours", () => {
    // 23 h 30 à Abidjan (UTC) le 10, mais déjà le 11 à Paris.
    const liste = [n("x", "tache", "2026-12-10T23:30:00Z")];
    expect(regrouper(liste, MAINTENANT, FUSEAU)[0].libelle).toBe("Hier");
    expect(regrouper(liste, MAINTENANT, "Europe/Paris")[0].libelle).toBe("Aujourd'hui");
  });
});

describe("libelleJour", () => {
  it("donne l'année seulement hors de l'année en cours", () => {
    expect(libelleJour("2025-12-31", MAINTENANT, FUSEAU)).toBe("mercredi 31 décembre 2025");
  });
});

describe("heureRelative", () => {
  it("compte en minutes puis en heures, puis donne l'heure", () => {
    expect(heureRelative(new Date("2026-12-11T19:29:30Z"), MAINTENANT, FUSEAU)).toBe("à l'instant");
    expect(heureRelative(new Date("2026-12-11T19:25:00Z"), MAINTENANT, FUSEAU)).toBe("il y a 5 min");
    expect(heureRelative(new Date("2026-12-11T16:00:00Z"), MAINTENANT, FUSEAU)).toBe("il y a 3 h");
    expect(heureRelative(new Date("2026-12-11T08:05:00Z"), MAINTENANT, FUSEAU)).toBe("08:05");
    expect(heureRelative(new Date("2026-12-10T15:10:00Z"), MAINTENANT, FUSEAU)).toBe("hier, 15:10");
  });
});

describe("nouvellesAnnoncees", () => {
  const liste = [n("a", "tache", "2026-12-11T19:00:00Z"), n("b", "bon", "2026-12-11T19:10:00Z"), n("c", "bon", "2026-12-11T19:20:00Z", true)];

  it("n'annonce rien au premier relevé", () => {
    expect(nouvellesAnnoncees(liste, null)).toEqual([]);
  });

  it("annonce les non lues jamais vues", () => {
    expect(nouvellesAnnoncees(liste, new Set(["a"])).map((x) => x.id)).toEqual(["b"]);
  });
});

describe("familleDe", () => {
  it("garde lisible une catégorie inconnue", () => {
    expect(familleDe("conge").libelle).toBe("Congés et permissions");
    expect(familleDe("inconnue").libelle).toBe("Notifications");
  });
});
