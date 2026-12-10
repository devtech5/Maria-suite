import { describe, expect, it } from "vitest";

import { droitConnu, presetRole, PRESETS_ROLES } from "@/lib/droits/catalogue";

const NOUVEAUX = ["responsable_rh", "chef_projet", "logistique", "accueil_securite", "collaborateur"];
const SOCLE = ["messagerie.utiliser", "meeting.participer", "contacts.consulter", "taches.consulter", "planning.utiliser", "conges.demander", "archives.consulter"];

describe("rôles préréglés par défaut", () => {
  it("existent, avec des clés uniques et des droits connus, sans doublon", () => {
    expect(new Set(PRESETS_ROLES.map((p) => p.cle)).size).toBe(PRESETS_ROLES.length);
    for (const cle of NOUVEAUX) {
      const preset = presetRole(cle);
      expect(preset, cle).toBeDefined();
      for (const d of preset!.droits) expect(droitConnu(d), `${cle} : ${d}`).toBe(true);
      expect(new Set(preset!.droits).size, cle).toBe(preset!.droits.length);
    }
  });

  it("donnent le socle commun à chacun", () => {
    for (const cle of NOUVEAUX) {
      for (const d of SOCLE) expect(presetRole(cle)!.droits, `${cle} : ${d}`).toContain(d);
    }
  });

  it("ne donnent ni l'administration, ni l'approbation de l'argent, ni la gestion de l'entreprise", () => {
    for (const cle of NOUVEAUX) {
      for (const d of presetRole(cle)!.droits) {
        expect(d, cle).not.toMatch(/\.administrer$|^organisation\.|tresorerie\.bon\.approuver|depense\.approuver|paie\.valider|paie\.payer/);
      }
    }
  });

  it("répartissent les métiers comme validé", () => {
    expect(presetRole("responsable_rh")!.droits).toEqual(expect.arrayContaining(["conges.valider", "personnes.paie.preparer", "planning.equipe.consulter"]));
    expect(presetRole("chef_projet")!.droits).toEqual(expect.arrayContaining(["projet.gerer", "calculs.utiliser", "depense.demander", "taches.attribuer"]));
    expect(presetRole("logistique")!.droits).toEqual(expect.arrayContaining(["parc_auto.consulter", "parc_informatique.consulter", "moyens_generaux.gerer"]));
    expect(presetRole("accueil_securite")!.droits).toEqual(expect.arrayContaining(["visiteurs.accueillir", "securite.consulter", "courrier.enregistrer"]));
    expect(presetRole("collaborateur")!.droits).toEqual(expect.arrayContaining(["missions.consulter", "tresorerie.bon.demander"]));
  });
});
