# Assistant IA (bulle de discussion)

Deux morceaux :

1. **La bulle sur la boutique** (section « Assistant IA », dans le pied de page du thème). Elle marche tout de suite : sans serveur, elle répond avec les blocs « Réponse » (mots-clés → réponse).
2. **Le serveur IA** (dossier `chat-assistant/`). Une fois en ligne, la bulle lui envoie les questions et l'IA (Claude) répond à tout, en s'appuyant sur `chat-assistant/src/knowledge.js`. Si le serveur ne répond pas, la bulle repasse sur les réponses toutes faites.

## Mettre le serveur en ligne (Render, gratuit pour démarrer)

1. Crée une clé API sur https://platform.claude.com (Settings → API keys) et ajoute un moyen de paiement. Garde la clé secrète : elle ne va **jamais** dans le thème.
2. Sur https://render.com : *New → Web Service* → choisis le dépôt GitHub.
   - Root Directory : `chat-assistant`
   - Build Command : `npm install`
   - Start Command : `npm start`
3. Dans *Environment*, ajoute :
   - `ANTHROPIC_API_KEY` = ta clé
   - `ALLOWED_ORIGINS` = les adresses de ta boutique, séparées par des virgules, ex. `https://fvmz0j-wy.myshopify.com,https://www.ton-domaine.com`
   - (optionnel) `CHAT_MODEL` : modèle utilisé, `claude-opus-5-5` par défaut
4. Quand c'est déployé, ouvre `https://ton-service.onrender.com/health` : tu dois voir `{"ok":true}`.
5. Shopify → *Personnaliser* → section **Assistant IA** → « Adresse du serveur IA » : `https://ton-service.onrender.com/chat` → Enregistrer.

Sur l'offre gratuite de Render, le serveur s'endort après un moment sans visite : la première réponse peut alors prendre ~30 secondes (la bulle répond avec les réponses toutes faites si ça dépasse 30 s).

## Modifier ce que l'assistant sait

- **IA** : `chat-assistant/src/knowledge.js` (packs, prix, paiement, accès, remboursement). Après modification, Render redéploie tout seul depuis GitHub.
- **Réponses toutes faites** : Personnaliser → Assistant IA → blocs « Réponse ».
- Texte d'accueil, questions rapides, nom, bulle d'invitation : réglages de la section.

## Sécurité et règles

- La clé API reste sur le serveur. Le serveur n'accepte que les sites listés dans `ALLOWED_ORIGINS` et limite chaque visiteur à 20 messages par 10 minutes.
- L'assistant ne promet pas de gains, ne donne ni le lien du groupe ni les contacts fournisseurs, et refuse d'aider à tromper une marque, une plateforme ou un acheteur.
- Les questions des visiteurs sont envoyées à Anthropic (fournisseur de l'IA) pour générer la réponse. Ajoute-le à ta politique de confidentialité, par exemple : « Les messages envoyés à l'assistant du site sont transmis à Anthropic, notre prestataire d'intelligence artificielle, uniquement pour générer la réponse. N'y indiquez pas de données bancaires. »

## Coût

Facturé par Anthropic à l'usage (prix par million de tokens sur leur site). Une conversation courte coûte en général moins d'un centime avec le modèle par défaut. Mets une limite de dépense dans la console Anthropic (*Settings → Limits*).

## Tests

```bash
cd chat-assistant && npm install && npm test
```
