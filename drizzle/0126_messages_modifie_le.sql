-- Messagerie : l'auteur corrige le texte de son message ; la date de la
-- dernière correction affiche « modifié » dans la bulle.
ALTER TABLE "messages" ADD COLUMN "modifie_le" timestamp with time zone;