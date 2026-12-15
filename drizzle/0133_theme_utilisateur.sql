-- Thème d'affichage retenu sur le compte (demande du 15 décembre 2026) :
-- 'light', 'dark' ou 'auto'. Nul tant que la personne n'a rien choisi ; le
-- choix déjà fait dans son navigateur remonte alors au compte.
ALTER TABLE "users" ADD COLUMN "theme" text;
