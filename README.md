# Liberfond

Liberfond retire un fond par comparaison de couleurs dans le navigateur. Aucun modèle d’IA, compte, serveur de traitement ou téléchargement de bibliothèque n’est nécessaire. Les images restent sur l’appareil.

## Utilisation

1. Choisissez une image JPG, PNG ou WEBP, jusqu’à 20 Mo, 24 mégapixels et 8192 pixels par côté.
2. La couleur du fond est estimée à partir des bords. Ajustez la tolérance ou prélevez une autre couleur dans l’aperçu.
3. Le fond de couleur similaire est retiré à l’extérieur et à l’intérieur du sujet par défaut. Décochez l’option correspondante pour limiter le retrait aux zones reliées aux bords.
4. Les contours adoucis créent une transition transparente. La réduction des halos retire une partie de la couleur du fond des contours. Vous pouvez désactiver chaque option si elle altère le sujet.
5. Utilisez les pinceaux Effacer et Restaurer pour corriger le résultat. Annuler revient sur les dernières modifications du masque.
6. Téléchargez le PNG transparent. L’export utilise les couleurs de l’image originale pour affiner les contours du masque.

La méthode convient surtout aux fonds unis ou peu variés. Les fonds complexes et les sujets de couleur proche peuvent nécessiter des corrections manuelles. Le masque est calculé avec un côté maximal de 2200 pixels puis adapté aux dimensions originales lors de l’export. Les détails fins peuvent donc être moins précis. L’export haute résolution peut prendre quelques secondes.

## Lancer le site

Ouvrez index.html dans un navigateur récent en conservant les autres fichiers à côté. Une fois les fichiers présents, le traitement fonctionne hors ligne.

## Publier sur GitHub Pages

1. Ajoutez à la racine du dépôt index.html, style.css, app.js, logo.png, studio.png et .nojekyll.
2. Dans Settings → Pages, choisissez Deploy from a branch.
3. Sélectionnez la branche contenant les fichiers et /(root), puis Save.
4. Le lien du site apparaît dans Settings → Pages après publication.

Cette version utilise uniquement les fonctionnalités intégrées au navigateur. Les anciens fichiers du modèle et du moteur d’IA ne sont pas nécessaires.
