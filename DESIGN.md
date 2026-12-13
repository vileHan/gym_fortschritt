# Design-Regeln

Abgeleitet aus Apples [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/) (Layout, Color, Dark Mode, Typography, Accessibility, Motion; Stand Dez. 2026). Umgesetzt in `style.css`, alle Werte als CSS-Variablen in `:root`.

## Grundsätze
- **Inhalt zuerst, Übungsseite ruhig.** Pro Karte nur: Name, Sätze, „+ Satz“, Pause. Seltene Aktionen (Verschieben, Entfernen) liegen hinter „•••“ (HIG: progressive disclosure).
- **Eine Akzentfarbe** (Orange) nur für Interaktives: Buttons, Links, aktiver Tab, Trainingstage. Nicht für reinen Text.
- **Bedienbar mit einer Hand im Gym:** große Tippflächen, Eingaben gut lesbar.

## Tippflächen und Abstände
- Mindest-Tippfläche **44 × 44 pt** (`--tap`). Kleinere Pausen-/Einstellungsfelder: min. 36 pt (HIG-Minimum 28 pt).
- Abstände im **4er-Raster**: 4 / 8 / 12 / 16 / 20 / 24 / 32 px. Seitenrand 16 px plus Safe Area.
- Zwischen Elementen mit Hintergrund ca. 8–12 px, damit nichts Falsches getippt wird.
- Breite Haupt-Buttons 50 pt hoch.

## Typografie
- Systemschrift (SF Pro über `-apple-system`), Zahlen mit festen Breiten (`tabular-nums`).
- `html { font: -apple-system-body }` übernimmt die **iOS-Textgröße (Dynamic Type)**; alle Größen in `rem` skalieren mit. 1 rem = Body 17 pt.
- Stufen (iOS „Large“): Large Title 34 · Title 2 22 · Body/Headline 17 · Subheadline 15 · Footnote 13 · Caption 12. Nie kleiner als 11 pt (Ausnahme: Tab-Beschriftung 10 pt wie bei iOS).
- Eingabefelder ≥ 16 px, sonst zoomt iOS beim Antippen.

## Farben (Dark Mode)
iOS-Systemfarben statt eigener Grautöne:

| Rolle | Wert | iOS-Name |
|---|---|---|
| Hintergrund | `#000000` | systemGroupedBackground |
| Karte / Liste | `#1c1c1e` | secondarySystemGroupedBackground |
| Chip / erhöht | `#2c2c2e` | tertiarySystemGroupedBackground |
| Eingabe / grauer Button | `rgba(118,118,128,.24)` | tertiarySystemFill |
| Trennlinie | `rgba(84,84,88,.65)` | separator |
| Text | `#ffffff` | label |
| Nebentext | `rgba(235,235,245,.6)` | secondaryLabel |
| Platzhalter (letzte Werte) | `rgba(235,235,245,.38)` | etwas kräftiger als tertiaryLabel, damit die grauen Hinweise im Gym lesbar sind |
| Akzent | `#ff9230` | systemOrange |
| Löschen | `#ff4245` | systemRed |

- Kontrast Text ≥ 4,5 : 1 (HIG/WCAG AA). Bei „Kontrast erhöhen“ (`prefers-contrast: more`) werden Nebentext, Platzhalter und Linien kräftiger.
- **Nur Dark Mode:** HIG erlaubt das in Ausnahmen. Grund hier: Gym-Umgebung, und die iOS-Statusleiste einer Home-Screen-Web-App hat bei `black-translucent` immer weiße Schrift. Light Mode wäre über die Variablen nachrüstbar.

## Komponenten
- **Karten:** Radius 12, Innenabstand 12/16. Fußzeile mit Haarlinie (0,5 px) abgetrennt.
- **Buttons:** gefüllt (Akzent, dunkle Schrift) für die Hauptaktion pro Seite; sonst grau gefüllt mit Akzentschrift. Destruktiv: rote Schrift. Keine Rahmen-Buttons.
- **Eingaben:** grau gefüllt, ohne Rahmen, Radius 10; Fokus = 2 px Akzent-Ring.
- **Listen:** iOS „inset grouped“ – eine Fläche, Zeilen mit eingerückter Haarlinie, Pfeil › bei Navigationszeilen.
- **Tab-Leiste:** Icon + Beschriftung, 49 pt hoch, durchscheinend mit Unschärfe (Material), Safe Area unten.
- **Kalender:** runde Tage, Trainingstag = Akzentkreis, heute = Akzentschrift (bzw. Ring, wenn trainiert).
- **Übungssuche:** sucht beim Tippen in der eigenen Bibliothek; Treffer sortiert nach „beginnt mit“ › „Wort beginnt mit“ › „enthält“, Treffer-Teil fett/orange. Suchfeld springt nach oben, damit die Vorschläge nicht unter der Tastatur liegen.

## Bewegung und Feedback
- Kurz und zweckmäßig: Tippen 120 ms (leicht kleiner + transparenter), Seitenwechsel 220 ms Einblenden, Hinweise (HUD) blenden ein.
- **Keine Animation bei häufigen Aktionen** (Satz eintragen, Satz hinzufügen) – HIG: „avoid adding motion to UI interactions that occur frequently“.
- Animationen blockieren nie die Bedienung.
- „Bewegung reduzieren“ (`prefers-reduced-motion`) schaltet alle Animationen ab.
- Haptik: iOS-Safari bietet Web-Apps keine Vibrations-API; daher kein haptisches Feedback.

## Checkliste für neue UI
1. Tippfläche ≥ 44 pt?
2. Größen in `rem` / Variablen, keine festen Farben außerhalb `:root`?
3. Akzentfarbe nur für Interaktives?
4. Übungsseite bleibt ruhig – neue Optionen hinter „•••“ oder auf eigene Seite?
5. Funktioniert mit größerer Textgröße und „Bewegung reduzieren“?
6. `CACHE` in `sw.js` hochzählen.
