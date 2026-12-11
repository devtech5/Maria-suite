import type { RoleAttribuable } from "@/lib/auth/membres";

/**
 * Les options d'une liste de rôles, rangées en trois groupes : les rôles
 * fournis, les postes du référentiel, puis les rôles composés à la main.
 * Un seul groupe, et la liste reste plate.
 */
export function OptionsRoles({ roles }: { roles: RoleAttribuable[] }) {
  const parNom = (a: RoleAttribuable, b: RoleAttribuable) => a.nom.localeCompare(b.nom, "fr");
  const groupes = [
    { titre: "Rôles", roles: roles.filter((r) => r.systeme).sort(parNom) },
    { titre: "Postes", roles: roles.filter((r) => !r.systeme && r.poste).sort(parNom) },
    { titre: "Rôles composés", roles: roles.filter((r) => !r.systeme && !r.poste).sort(parNom) },
  ].filter((g) => g.roles.length > 0);

  const options = (liste: RoleAttribuable[]) =>
    liste.map((role) => (
      <option key={role.id} value={role.id}>
        {role.nom}
      </option>
    ));

  if (groupes.length <= 1) return <>{options(groupes[0]?.roles ?? [])}</>;
  return (
    <>
      {groupes.map((g) => (
        <optgroup key={g.titre} label={g.titre}>
          {options(g.roles)}
        </optgroup>
      ))}
    </>
  );
}
