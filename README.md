# Whos Here

Whos Here est une application web progressive pour organiser les repas, les invités et la liste de courses d’un ménage. L’interface est en français et les données sont stockées dans Supabase avec des règles RLS par ménage.

## Fonctionnalités

- Création d’un ménage et code d’invitation au format M618-726.
- Rejoindre un ménage avec un prénom et son code.
- Session anonyme Supabase persistante sur l’appareil.
- Présence individuelle à midi et le soir : présent, absent ou sans réponse.
- Vues planning à la semaine et au mois, détail par repas et invités multiples.
- Liste de courses partagée avec quantité, catégories, édition et statut acheté.
- Synchronisation Supabase Realtime, état de connexion et erreurs visibles.
- Interface responsive et installable comme PWA.
- RLS : les membres ne voient que les données de leur ménage et ne peuvent modifier que leurs propres présences.

## Prérequis

- Node.js 20 ou plus récent.
- Un projet Supabase.
- Un compte Vercel si vous souhaitez publier l’application.

## Développement local

1. Installez les dépendances avec npm install.
2. Copiez .env.example vers .env.
3. Dans Supabase, ouvrez Project Settings → API et copiez l’URL du projet et sa clé publique anon (ou publishable) dans les variables VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY.
4. Exécutez le fichier supabase/migrations/202611060001_initial_schema.sql dans le SQL Editor de Supabase. Avec la CLI Supabase, initialisez et liez d’abord le projet, puis appliquez les migrations.
5. Dans Authentication → Sign In / Providers, activez Anonymous sign-ins. Les sessions anonymes sont liées à l’appareil et ne constituent pas une récupération de compte.
6. Lancez npm run dev.

La clé utilisée par le navigateur est une clé publique Supabase. Ne placez jamais une clé service_role dans une variable VITE_* ou dans le code client.

## Sécurité et comptes

- Les opérations de création et de jonction utilisent des fonctions PostgreSQL security definer qui lient le membre à auth.uid().
- Le code d’invitation ne peut pas prendre le contrôle d’un autre membre : il crée une nouvelle identité de membre pour la session courante.
- RLS contrôle l’accès ménage par ménage. Les présences ne peuvent être écrites ou effacées que par leur propriétaire. Les membres partagent la gestion des invités et des courses.
- Cinq codes erronés par session sur une fenêtre de quinze minutes déclenchent une limite temporaire. Gardez également les limites de débit Supabase activées; pour une ouverture publique, configurez un CAPTCHA et un processus de récupération de compte avant de diffuser largement les codes.
- Une session anonyme ne se récupère pas si les données du navigateur sont effacées ou si l’appareil est perdu. Lier plus tard une adresse e-mail ou un fournisseur OAuth est une amélioration nécessaire pour les comptes à long terme.
- Quand le propriétaire quitte le ménage, la propriété passe au membre présent le plus ancien. Si le ménage est vide, il est supprimé avec ses données.

## Mode hors ligne

Le service worker met en cache l’application pour permettre son ouverture après une première visite. Les requêtes Supabase ne sont pas mises en cache et les changements ne sont pas mis en file d’attente hors ligne : l’interface affiche explicitement que rien n’a été enregistré. La synchronisation reprend après reconnexion et recharge les données du serveur.

## Déploiement Vercel

1. Importez ce dépôt ou ce dossier dans Vercel.
2. Ajoutez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans les variables d’environnement de l’environnement de déploiement.
3. Utilisez la commande de build npm run build et le dossier de sortie dist.
4. Redéployez après avoir modifié les variables.

Le fichier vercel.json ajoute le repli des routes vers index.html, nécessaire pour les routes côté client si elles sont ajoutées par la suite.

## Qualité

- npm run typecheck vérifie les types TypeScript.
- npm run build vérifie les types puis produit la PWA dans dist.

## État et limites

Le code de l’application, le schéma SQL, les politiques RLS, le mode PWA et la documentation sont préparés. L’application a besoin de l’URL et de la clé publique d’un projet Supabase, puis de l’application de la migration et de l’activation de l’authentification anonyme. Aucune donnée locale de démonstration ne se fait passer pour des données synchronisées.
