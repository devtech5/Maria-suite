import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

import { fuseauEntreprise, fuseauValide } from "./reglages";

/**
 * Fuseau de l'entreprise dans une requête : `at time zone ${FUSEAU_SQL}`.
 *
 * Écrit en toutes lettres et non en paramètre : PostgreSQL refuse de
 * rapprocher un `group by` d'une colonne dont l'expression porte un paramètre.
 * La valeur est contrôlée juste avant (`fuseauValide`), et lue au moment où la
 * requête se construit, même quand le fragment est une constante de module.
 */
export const FUSEAU_SQL: SQLWrapper = {
  getSQL(): SQL {
    const fuseau = fuseauEntreprise();
    return sql.raw(`'${fuseauValide(fuseau) ? fuseau : "UTC"}'`);
  },
};
