import { PapierEnTete, PiedDocument, TitreDocument } from "@/components/impression/entete-document";
import { FeuilleA4 } from "@/components/impression/feuille-a4";
import { fmt, fmtDateIso, fmtEntier } from "@/lib/format";
import type { IdentiteEntreprise } from "@/lib/identite";
import type { BilanGeneral } from "@/modules/bilan/bilan";
import { bulletin, definition, enClair, LIBELLE_TENDANCE, ORDRE_SECTEURS, plusFortes, SECTEURS, type Comparaison } from "@/modules/bilan/regles";
import { ecartBilan, evolution, valeurBilan } from "@/modules/bilan/texte";
import { symboleDevise } from "@/lib/reglages";

const CELLULE = "border border-black/30 px-[1.4mm] py-[0.9mm] align-top";
const CHIFFRE = `${CELLULE} text-right tabular-nums whitespace-nowrap`;
const TITRE = "mb-[1.5mm] mt-[5mm] text-[10pt] font-bold uppercase tracking-wide [break-after:avoid]";

/** En noir et blanc, la flèche ne dit pas si c'est bon : le mot le dit. */
const JUGEMENT: Record<string, string> = { mieux: " (mieux)", moins_bien: " (moins bien)" };
const lue = (c: Comparaison) => `${evolution(c)}${c.sens ? (JUGEMENT[c.sens] ?? "") : ""}`;

function EnTete({ colonnes }: { colonnes: readonly string[] }) {
  return (
    <thead>
      <tr className="bg-black/[0.05]">
        {colonnes.map((c, i) => (
          <th key={c} className={`${CELLULE} ${i === 0 ? "text-left" : "text-right"} font-semibold`}>
            {c}
          </th>
        ))}
      </tr>
    </thead>
  );
}

/** Le bilan général, montants au franc près, à remettre aux associés. */
export function DocumentBilan({ identite, bilan: b, etabliLe }: { identite: IdentiteEntreprise; bilan: BilanGeneral; etabliLe: string }) {
  const couleur = { color: identite.couleur };
  const t = b.tendance;
  const saisi = b.chiffres.some((c) => c.saisi);
  const phrases = (sens: "mieux" | "moins_bien") => plusFortes(b.chiffres, sens).map((c) => `${definition(c.cle).libelle} : de ${valeurBilan(c.cle, c.avant)} à ${valeurBilan(c.cle, c.valeur)}`);
  const [mieux, moins] = [phrases("mieux"), phrases("moins_bien")];
  return (
    <FeuilleA4 entete={<PapierEnTete identite={identite} />} pied={<PiedDocument identite={identite} />}>
      <TitreDocument identite={identite}>
        <p className="text-[14pt] font-bold uppercase tracking-wide">Bilan général de l&apos;entreprise</p>
        <p className="text-[10pt] font-semibold">
          {b.periode.libelle}, {enClair(b.periode)}
        </p>
        <p className="text-[9pt]">
          Comparé à la période {enClair(b.precedent)}. Établi le {fmtDateIso(etabliLe)}.
        </p>
      </TitreDocument>

      <p className="mt-[4mm] text-[10pt]">
        <strong>Tendance générale : {LIBELLE_TENDANCE[t.tendance].toLowerCase()}.</strong>{" "}
        {t.tendance === "inconnue" ? "Trop peu de chiffres se comparent au point précédent." : `${t.mieux} en amélioration, ${t.stable} stable${t.stable > 1 ? "s" : ""}, ${t.moins} en recul.`}
      </p>
      {(b.incomplete || b.couverture !== "complete") && <p className="mt-[1mm] text-[8pt] italic text-black/70">Les données de l&apos;application commencent le {fmtDateIso(b.debutDonnees)}.</p>}
      {mieux.length > 0 && <p className="mt-[1.5mm] text-[9pt]"><strong>S&apos;améliore :</strong> {mieux.join(" ; ")}.</p>}
      {moins.length > 0 && <p className="mt-[1mm] text-[9pt]"><strong>Recule :</strong> {moins.join(" ; ")}.</p>}

      {ORDRE_SECTEURS.map((s) => {
        const lignes = b.chiffres.filter((c) => definition(c.cle).secteur === s);
        return (
          <section key={s} className="[break-inside:avoid]">
            <p className={TITRE} style={couleur}>
              {SECTEURS[s]} <span className="font-medium normal-case tracking-normal text-black/70">({LIBELLE_TENDANCE[bulletin(lignes).tendance].toLowerCase()})</span>
            </p>
            {b.pannes.includes(s) ? (
              <p className="text-[9pt]">Ce secteur n&apos;a pas pu être lu.</p>
            ) : (
              <table className="w-full border-collapse text-[8pt]">
                <EnTete colonnes={["Indicateur", b.periode.court, b.precedent.court, "Écart", "Évolution"]} />
                <tbody>
                  {lignes.map((c) => (
                    <tr key={c.cle}>
                      <td className={CELLULE}>{definition(c.cle).libelle}{definition(c.cle).unite === "montant" ? ` (${symboleDevise()})` : ""}</td>
                      <td className={`${CHIFFRE} font-bold`}>{valeurBilan(c.cle, c.valeur, true)}</td>
                      <td className={CHIFFRE}>{valeurBilan(c.cle, c.avant, true)}{c.saisi ? " *" : ""}</td>
                      <td className={CHIFFRE}>{ecartBilan(c, true)}</td>
                      <td className={CHIFFRE}>{lue(c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
      {saisi && <p className="mt-[1mm] text-[7.5pt] italic text-black/70">* Chiffre {b.precedent.exercice} saisi par la direction, sur l&apos;année entière{b.saisies?.source ? ` (${b.saisies.source})` : ""}.</p>}

      {b.poles.length > 0 && (
        <section>
          <p className={TITRE} style={couleur}>Pôles et services</p>
          <table className="w-full border-collapse text-[8pt]">
            <EnTete colonnes={["Service", "Effectif", "Tâches terminées", "Avant", `Dépensé (${symboleDevise()})`, `Avant (${symboleDevise()})`, `Budget ${b.periode.exercice}`]} />
            <tbody>
              {b.poles.map((l) => (
                <tr key={l.id} className="[break-inside:avoid]">
                  <td className={CELLULE}>{l.service}</td>
                  <td className={CHIFFRE}>{fmtEntier(l.effectif)}</td>
                  <td className={CHIFFRE}>{fmtEntier(l.taches)}</td>
                  <td className={CHIFFRE}>{l.tachesAvant === null ? "—" : fmtEntier(l.tachesAvant)}</td>
                  <td className={CHIFFRE}>{fmt(l.depense)}</td>
                  <td className={CHIFFRE}>{l.depenseAvant === null ? "—" : fmt(l.depenseAvant)}</td>
                  <td className={CHIFFRE}>{l.consomme === null ? "—" : `${l.consomme} % dépensé`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {b.enCours.length > 0 && (
        <section>
          <p className={TITRE} style={couleur}>Projets en cours</p>
          <table className="w-full border-collapse text-[8pt]">
            <EnTete colonnes={["Projet", "Client", "Fin prévue", "Avancement"]} />
            <tbody>
              {b.enCours.map((p) => (
                <tr key={p.id} className="[break-inside:avoid]">
                  <td className={CELLULE}>{p.nom}</td>
                  <td className={`${CELLULE} text-right`}>{p.client ?? "—"}</td>
                  <td className={CHIFFRE}>{p.fin ? `${fmtDateIso(p.fin)}${p.enRetard ? " (dépassée)" : ""}` : "—"}</td>
                  <td className={CHIFFRE}>{p.avancement === null ? "Non renseigné" : `${p.avancement} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {b.livres.length > 0 && (
        <section>
          <p className={TITRE} style={couleur}>Projets livrés</p>
          <p className="text-[9pt]">{b.livres.map((p) => `${p.nom} (${fmtDateIso(p.le)})`).join(", ")}.</p>
        </section>
      )}

      {b.meilleursClients.length > 0 && (
        <section className="[break-inside:avoid]">
          <p className={TITRE} style={couleur}>Meilleurs clients</p>
          <table className="w-full border-collapse text-[8pt]">
            <EnTete colonnes={["Client", `Chiffre d'affaires HT (${symboleDevise()})`, `Avant (${symboleDevise()})`]} />
            <tbody>
              {b.meilleursClients.map((c) => (
                <tr key={c.id}>
                  <td className={CELLULE}>{c.nom}</td>
                  <td className={`${CHIFFRE} font-bold`}>{fmt(c.montant)}</td>
                  <td className={CHIFFRE}>{c.avant === null ? "—" : fmt(c.avant)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </FeuilleA4>
  );
}
