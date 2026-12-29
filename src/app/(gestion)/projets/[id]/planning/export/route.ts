import { tracer } from "@/lib/audit";
import { aujourdhuiDe, planningDe } from "@/modules/projets/planificateur";
import { accesPlanificateur } from "@/modules/projets/planificateur-acces";
import { ecrireMspdi } from "@/modules/projets/planificateur-mspdi";
import { ajouterJours } from "@/modules/taches/vues";

/** Le planning au format XML de MS Project, pour qui peut le voir à l'écran. */
export async function GET(_requete: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const acces = await accesPlanificateur(id);
  if (!acces || !acces.voir) return new Response("Projet introuvable.", { status: 404 });
  const org = acces.session.organizationId;
  const planning = await planningDe(org, id, await aujourdhuiDe(org));
  if (!planning || planning.calcul.lignes.length === 0) return new Response("Ce projet n'a pas de planning à exporter.", { status: 404 });

  // Les fériés de la période du projet, avec de la marge pour les retards.
  const dernier = ajouterJours(planning.calcul.fin!, 366);
  const xml = ecrireMspdi({
    nom: `${acces.projet.code} ${acces.projet.nom}`,
    planning: planning.calcul,
    liens: planning.liens,
    affectations: planning.affectations,
    notes: new Map(planning.calcul.lignes.filter((l) => l.ligne.notes).map((l) => [l.ligne.id, l.ligne.notes!])),
    debut: planning.calendrier.jour(0) < planning.calcul.debut! ? planning.calendrier.jour(0) : planning.calcul.debut!,
    joursOuvres: planning.joursOuvres,
    feries: new Map([...planning.feries].filter(([j]) => j >= planning.debut && j <= dernier)),
  });
  await tracer({ action: "planning_projet.exporter", entite: "planning_projet", entiteId: id, apres: { projetId: id, lignes: planning.calcul.lignes.length } });

  const nom = acces.projet.code.replace(/[^\w-]+/g, "-");
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="planning-${nom}.xml"`, "Cache-Control": "private, no-store" },
  });
}
