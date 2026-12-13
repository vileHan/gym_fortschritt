# Gym Fortschritt

Persönliche Web-App (PWA) zum Festhalten von Trainings auf dem iPhone. Kein Server, kein Login: alle Daten liegen lokal im Browser-Speicher (IndexedDB) des Geräts.

## Funktionen (v1)

- Startet immer auf der Seite für **heute** (Tageswechsel um 04:00).
- Übungen mit Sätzen: jede Zeile ist ein Satz (Gewicht × Wiederholungen), „+ Satz“ fügt den nächsten hinzu.
- Kategorien: **Kraft** (kg × Wdh) und **Cardio** (min, km, km/h). Weitere Kategorien lassen sich in `CATS` in `app.js` ergänzen.
- Übungsbibliothek wächst automatisch, wenn ein neuer Name eingegeben wird.
- Grau hinterlegt: Werte vom letzten Mal, darüber die Zeile „Letztes Mal … — N Sätze“.
- Pause pro Übung (nur gespeichert, kein Timer); wird beim nächsten Mal vorausgefüllt.
- Übungen hinzufügen, entfernen (Rückfrage nur bei vorhandenen Sätzen), mit ↑/↓ umsortieren.
- Presets (z. B. Legday): Übungen + Pausen. Ändern sich nur, wenn du sie selbst bearbeitest. Jedes Training (heute oder aus dem Kalender) lässt sich als Preset speichern.
- Zeiten automatisch: Start = erster Satz, Ende = letzter Satz (nach 30 min ohne Eintrag gilt das Training als beendet). Dauer pro Übung vom ersten bis letzten Satz. Nachträge an anderen Tagen bekommen keine Zeitstempel.
- Kalender mit Trainingstagen; Tippen öffnet den Tag zum Ansehen und Bearbeiten.
- Backup als JSON-Datei (Teilen-Menü → „In Dateien sichern“), Import, Erinnerung alle X Tage.

## Installation auf dem iPhone

1. Seite in **Safari** öffnen: https://vilehan.github.io/gym_fortschritt/
2. Teilen-Symbol → „Zum Home-Bildschirm“.
3. Ab dann über das Icon starten (funktioniert auch offline).

Wichtig: Die Daten gehören zur Home-Bildschirm-App. Wird sie gelöscht, sind die Daten weg; deshalb regelmäßig ein Backup machen.

## Entwicklung

Reines HTML/CSS/JS ohne Build-Schritt. Lokal testen:

```sh
python3 -m http.server 8000
```

Updates: Service Worker arbeitet network-first. Online lädt die App beim Öffnen immer die neueste Version (GitHub Pages braucht nach einem Push ca. 1 min); offline kommt die Version aus dem Cache.
