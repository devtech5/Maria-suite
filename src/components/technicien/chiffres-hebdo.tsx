import { CarteIndicateur, Tableau, Td, Th } from "@/components/ui/primitives";
import { fmtDateIso } from "@/lib/format";
import { avancementTravaux } from "@/modules/projets/journal-fiche";
import { afficherQuantite } from "@/modules/projets/journal-regles";
import type { ChiffresHebdo } from "@/modules/technicien/regles";

/** Ce que les fiches de la semaine disent, sans rien ressaisir. */
export function ChiffresSemaine({ c }: { c: ChiffresHebdo }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CarteIndicateur libelle="Jours tenus" valeur={String(c.joursTenus)} precision={c.joursIntemperies ? `Dont ${c.joursIntemperies} d'intempéries` : undefined} />
        <CarteIndicateur libelle="Journées d'ouvrier" valeur={String(c.journeesHomme)} precision={`${c.effectifMax} personnes au plus`} />
        <CarteIndicateur libelle="Avancement" valeur={c.avancement === null ? "—" : String(c.avancement)} unite={c.avancement === null ? undefined : "%"} precision="Dernière fiche de la semaine" />
        <CarteIndicateur libelle="Réserves ouvertes" valeur={String(c.reservesOuvertes)} ton={c.reservesOuvertes ? "danger" : "neutre"} precision={`${c.controles} contrôle${c.controles > 1 ? "s" : ""}, ${c.reservesLevees} levée${c.reservesLevees > 1 ? "s" : ""}`} />
      </div>
      {c.joursSansFiche.length > 0 && <p className="text-sm text-alerte-600">Sans fiche journalière : {c.joursSansFiche.map((j) => fmtDateIso(j)).join(", ")}.</p>}
      {c.travaux.length > 0 && (
        <Tableau>
          <thead>
            <tr>
              <Th>Travaux exécutés</Th>
              <Th>Unité</Th>
              <Th aligne="droite">Prévu</Th>
              <Th aligne="droite">Semaine</Th>
              <Th aligne="droite">Cumul</Th>
              <Th aligne="droite">Avancement</Th>
            </tr>
          </thead>
          <tbody>
            {c.travaux.map((t) => {
              const av = avancementTravaux(t.cumul, t.prevue);
              return (
                <tr key={`${t.designation}|${t.unite}`}>
                  <Td>{t.designation}</Td>
                  <Td>{t.unite}</Td>
                  <Td aligne="droite" chiffres>{t.prevue === null ? "—" : afficherQuantite(t.prevue)}</Td>
                  <Td aligne="droite" chiffres>{afficherQuantite(t.semaine)}</Td>
                  <Td aligne="droite" chiffres>{afficherQuantite(t.cumul)}</Td>
                  <Td aligne="droite" chiffres>{av === null ? "—" : `${av} %`}</Td>
                </tr>
              );
            })}
          </tbody>
        </Tableau>
      )}
      {(c.approvisionnements.length > 0 || c.incidents.length > 0) && (
        <div className="grid gap-4 text-sm lg:grid-cols-2">
          {c.approvisionnements.length > 0 && (
            <section>
              <h3 className="mb-1 font-semibold">Livraisons</h3>
              <ul>
                {c.approvisionnements.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </section>
          )}
          {c.incidents.length > 0 && (
            <section>
              <h3 className="mb-1 font-semibold">Incidents</h3>
              <ul>
                {c.incidents.map((i, n) => (
                  <li key={n}>
                    {fmtDateIso(i.jour)} : {i.texte}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
