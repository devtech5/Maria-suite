import { describe, expect, it } from "vitest";

import { momentConnexion, motDeBienvenue, salutation } from "@/lib/bienvenue";

// Abidjan est à l'heure UTC toute l'année.
const a = (heure: string, jour = "2026-12-29") => new Date(`${jour}T${heure}:00Z`);

describe("salutation", () => {
  it.each([
    ["03:59", "Bonsoir"],
    ["04:00", "Bonjour"],
    ["11:59", "Bonjour"],
    ["12:00", "Bonsoir"],
    ["23:30", "Bonsoir"],
    ["00:10", "Bonsoir"],
  ])("à %s : %s", (h, attendu) => expect(salutation(a(h))).toBe(attendu));
});

describe("momentConnexion", () => {
  it("distingue la toute première, la première du jour et le retour", () => {
    expect(momentConnexion(null, a("08:00"))).toBe("premiere");
    expect(momentConnexion(a("23:59", "2026-12-28"), a("00:01"))).toBe("jour");
    expect(momentConnexion(a("08:00"), a("14:00"))).toBe("retour");
  });
});

describe("motDeBienvenue", () => {
  it("salue par le nom, avec un message propre à chaque moment", () => {
    expect(motDeBienvenue("Awa Koné", "jour", a("08:00"))).toEqual({ titre: "Bonjour Awa Koné", message: "C'est un plaisir de vous retrouver. Excellente journée à vous." });
    expect(motDeBienvenue("Awa Koné", "jour", a("14:00")).message).toContain("après-midi");
    expect(motDeBienvenue("Awa Koné", "jour", a("19:00")).message).toContain("soirée");
    expect(motDeBienvenue("Awa Koné", "retour", a("14:00"))).toEqual({ titre: "Bonsoir Awa Koné", message: "Vous revoilà parmi nous. Merci d'être de retour." });
    expect(motDeBienvenue("Awa Koné", "premiere", a("08:00")).message).toContain("Bienvenue dans Maria Suite");
  });
});
