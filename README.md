# Budget

Eine Budget-App für den Browser nach dem Prinzip „jeder Euro bekommt eine Aufgabe“.

- **Budget** pro Monat: Kategorien in Gruppen, Zugewiesen, Ausgegeben, Verfügbar und oben „Zu verteilen“. Geld lässt sich zwischen Kategorien verschieben; überzogene Kategorien tragen ihr Minus in den nächsten Monat.
- **Konten** mit Buchungen, Umbuchungen und Kontoabgleich von Hand. Keine Bankanbindung.
- **Schnell eintragen**: „+“ → Betrag → Empfänger (die zuletzt benutzte Kategorie kommt von selbst) → Speichern.
- **Offline** nutzbar und als App installierbar.
- **Synchronisation** zwischen Geräten über ein eigenes privates GitHub-Repository. Der Zugangsschlüssel bleibt im Browser des jeweiligen Geräts.

Alle Zahlen liegen lokal im Browser und im eigenen privaten Repository. Diese Seite speichert und sieht nichts davon.

## Entwicklung

```
npm install
npm run dev      # lokal starten
npm test         # Tests
npm run build    # Produktionsstand in dist/
```

Gebaut mit React, TypeScript und Vite.
