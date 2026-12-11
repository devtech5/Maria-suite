/**
 * Écran d'attente d'une page de gestion (`loading.tsx`).
 *
 * Sans lui, un clic dans le menu ne changeait rien à l'écran tant que le
 * serveur n'avait pas tout rendu : sur une connexion lente, on recliquait.
 * Avec lui, la coque reste, la page demandée prend sa place à l'instant sous
 * cette forme, et Next précharge cette ébauche avec les liens visibles.
 */
export function SqueletteEcran() {
  return (
    <div aria-busy="true" className="animate-pulse">
      <span role="status" className="sr-only">
        Chargement de la page…
      </span>
      <div aria-hidden>
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-2">
            <div className="h-6 w-56 rounded-md bg-[var(--surface-creuse)]" />
            <div className="h-4 w-80 max-w-full rounded-md bg-[var(--surface-creuse)]" />
          </div>
          <div className="h-10 w-36 rounded-lg bg-[var(--surface-creuse)]" />
        </div>
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-2xl border border-[var(--filet)] bg-[var(--surface)]" />
          ))}
        </div>
        <div className="overflow-hidden rounded-2xl border border-[var(--filet)] bg-[var(--surface)]">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex items-center gap-4 border-b border-[var(--filet)] px-4 py-3 last:border-b-0">
              <div className="h-4 w-1/4 rounded bg-[var(--surface-creuse)]" />
              <div className="h-4 w-1/3 rounded bg-[var(--surface-creuse)]" />
              <div className="ml-auto h-4 w-20 rounded bg-[var(--surface-creuse)]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
