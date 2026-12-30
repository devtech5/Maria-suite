import { describe, expect, it } from "vitest";

import { avecDroitsDeTous, droitConnu, DROITS_CAMERAS, DROITS_DISCIPLINE, DROITS_DE_TOUS, droitsHorsPortee, presetRole, PRESETS_ROLES, TOUS_LES_DROITS } from "@/lib/droits/catalogue";

const NOUVEAUX = ["gerant_adjoint", "responsable_rh", "chef_projet", "logistique", "accueil_securite", "collaborateur"];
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

  it("tiennent le gérant adjoint loin de l'argent et des décisions de la gérance", () => {
    const droits = presetRole("gerant_adjoint")!.droits;
    for (const d of droits) {
      expect(d).not.toMatch(
        /^(tresorerie|comptabilite|achats|depense|perdiem)\.|^personnes\.|^commercial\.(piece|devis|avoir|facture|reglement|commission)|payer$|conges\.valider|pv\.valider|situations/,
      );
    }
    expect(droits).toEqual(expect.arrayContaining(["projet.gerer", "planning.gerer", "courrier.imputer", "taches.attribuer"]));
  });

  it("répartissent les métiers comme validé", () => {
    expect(presetRole("responsable_rh")!.droits).toEqual(expect.arrayContaining(["conges.valider", "personnes.paie.preparer", "planning.equipe.consulter"]));
    expect(presetRole("chef_projet")!.droits).toEqual(expect.arrayContaining(["projet.gerer", "calculs.utiliser", "depense.demander", "taches.attribuer"]));
    expect(presetRole("logistique")!.droits).toEqual(expect.arrayContaining(["parc_auto.consulter", "parc_informatique.consulter", "moyens_generaux.gerer"]));
    expect(presetRole("accueil_securite")!.droits).toEqual(expect.arrayContaining(["visiteurs.accueillir", "courrier.enregistrer"]));
    expect(presetRole("accueil_securite")!.droits).not.toContain("securite.consulter");
    expect(presetRole("collaborateur")!.droits).toEqual(expect.arrayContaining(["missions.consulter", "tresorerie.bon.demander"]));
  });
});

describe("responsable informatique", () => {
  it("détient tous les droits, comme le propriétaire, pour le support", () => {
    expect([...presetRole("responsable_informatique")!.droits].sort()).toEqual([...TOUS_LES_DROITS].sort());
  });

  it("ne s'attribue que par qui détient tous ses droits", () => {
    const droits = presetRole("responsable_informatique")!.droits;
    const gerant = avecDroitsDeTous(new Set(presetRole("gerant")!.droits));
    expect(droitsHorsPortee(gerant, droits).sort()).toEqual(["bilan.consulter", "budgets.direction.valider", "missions.ordre.regler", "missions.ordre.reviser", "missions.ordre.valider", "organisation.parametres.gerer", "planning.direction.gerer", ...DROITS_CAMERAS, ...DROITS_DISCIPLINE].sort());
    expect(droitsHorsPortee(avecDroitsDeTous(new Set(TOUS_LES_DROITS)), droits)).toEqual([]);
    expect(droitsHorsPortee(avecDroitsDeTous(new Set(droits)), droits)).toEqual([]);
    expect(droitsHorsPortee(gerant, presetRole("magasinier")!.droits)).toEqual([]);
    // Les droits de tous ne se détiennent pas : ils ne bloquent rien.
    expect(droitsHorsPortee(new Set(), DROITS_DE_TOUS)).toEqual([]);
  });
});
