# MatheVisu – Hinweise für Claude

Web-App (PWA) der Schülerfirma **Dispektrum** am Robert-Bosch-Gymnasium Langenau: digitales Geodreieck für Konstruktionen im Matheunterricht am Beamer. Live unter https://mathe.infra-max.de (GitHub Pages, Deploy über `.github/workflows/pages.yml` bei jedem Push auf `main`).

## Aufbau
- `index.html`, `style.css` – Oberfläche
- `app.js` – gesamte Logik: Weltkoordinaten in **Millimetern**, Ansicht `S.view` (Bildschirm = Welt · k + o), Geodreieck `S.geo` (16 cm, Nullpunkt in der Mitte der Hypotenuse), Konstruktion `S.objs` mit den Typen `seg`, `path`, `pt`, `circ`, `arc`, `ang`
- `pdf.js` – eigener kleiner PDF-Schreiber (eine Seite mit JPEG), keine Bibliothek
- `sw.js` – Offline-Cache, `manifest.webmanifest`, `impressum.html`, `logo.png`, `icons/`, `CNAME`
- Gespeicherte Konstruktionen (`.mathevisu`) sind JSON – neue Felder abwärtskompatibel ergänzen

## Regeln
- Oberfläche, Texte, Kommentare und Commit-Nachrichten auf **Deutsch**; Längen in cm mit Komma („5,0 cm“), Winkel in Grad
- Keine Frameworks, keine npm-Pakete, kein Build – die App muss als statische Dateien laufen
- Dispektrum-Stil beibehalten: Gelb `#F8B933`, Blau `#3786D4`, dunkle Leisten, Logo
- Bedienung muss am iPad (Touch, zwei Finger) **und** mit Maus nach CAD-Konvention funktionieren (Mausrad zoomt, Mausrad/rechte Taste halten verschiebt)
- Neue Werkzeuge: Knopf in der Werkzeugleiste, Tastenkürzel, Hinweistext in `toolHints` und Hilfe im Menü ergänzen; Rückgängig über `record()` unterstützen
- Wenn Dateien geändert werden: in `sw.js` die Versionsnummer von `CACHE` erhöhen und die Versionsangabe im Menü (`index.html`) anpassen
- Keine Daten an Server senden; alles bleibt lokal im Browser
- `impressum.html` und `CNAME` nur ändern, wenn das Issue es ausdrücklich verlangt
- In Commits, Pull Requests und Code **keine Namen von Personen** (z. B. Lehrkräfte) nennen – neutral formulieren, z. B. „auf Feedback“
- Größere Änderungen als Pull Request vorschlagen und kurz beschreiben, was sich für Nutzer ändert

## Issues aufteilen (Sub-Issues)
- Wenn ein Issue aufgeteilt werden soll: für jede Teilaufgabe mit `gh issue create` ein eigenes Issue anlegen (klarer Titel, kurze Beschreibung, passende vorhandene Labels)
- Jedes neue Issue als **echtes Sub-Issue** verknüpfen: `gh issue edit <neu> --parent <eltern>` – nicht nur „Teil von #…“ in den Text schreiben
- Falls `--parent` nicht verfügbar ist: `gh api repos/{owner}/{repo}/issues/<eltern>/sub_issues -X POST -F sub_issue_id=$(gh api repos/{owner}/{repo}/issues/<neu> --jq .id)`
- Danach im Eltern-Issue kurz kommentieren, welche Sub-Issues angelegt wurden; keine Teilaufgaben gleich mit umsetzen, außer es wird verlangt
