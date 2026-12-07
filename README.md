# Shiny's Red Wizard Hunt

Ein Mehrspieler-Minispiel für Foundry VTT (v13/v14): Die Gruppe verteidigt sich gemeinsam gegen anfliegende Red Wizards aus Thay.

## Installation

In Foundry unter **Add-on Modules → Install Module** diese Manifest-URL eintragen:

```
https://raw.githubusercontent.com/LegendaryShiny/Shinys-Red-Wizard-Hunt/refs/heads/main/module.json
```

Benötigt **socketlib**.

## Ablauf

1. Der GM klickt in der Token-Werkzeugleiste auf den Zauberhut („Shiny's Red Wizard Hunt“). Bei allen Spielern öffnet sich die Lobby.
2. Jeder klickt einen Charakter an (nochmal klicken gibt ihn frei).
3. Der GM klickt **Runde starten**.
4. Linksklick = Angriff, Rechtsklick = Spezialfähigkeit.
5. Sind alle Charaktere gleichzeitig Unconscious, ist die Runde verloren. Die Rangliste erscheint im Spiel und im Chat.

Spieler, die ihr Fenster geschlossen haben, kommen über denselben Button wieder ins laufende Spiel.

## Einstellungen (Modul-Einstellungen, nur GM)

- Abstand am Anfang (ms), kleinster Abstand (ms), Maximum erreicht nach (s) – steuern, wie schnell neue Wizards kommen
- Tempo der Wizards
- Gruppen wachsen alle (s) – ab dann kommen pro Spawn immer mehr Gegner auf einmal
- Zombie-Anteil (%) – wie viele der neuen Gegner Zombies sind
- Hintergrundbild – z. B. eine Battlemap aus euren eigenen Dateien
- Rangliste im Chat an/aus
- Lautstärke der Effekte (pro Spieler)

## Technik

- `scripts/spiel.js` – Spiellogik, läuft nur beim GM
- `scripts/anzeige.js` – Zeichnen, Lobby, Endbildschirm, läuft bei allen
- `scripts/main.js` – Foundry-Fenster (ApplicationV2), socketlib, Einstellungen, Chat

Zur Fehlersuche in der Konsole: `game.modules.get('shinys-red-wizard-hunt').api.spiel` (beim GM) und `.api.anzeige`.

## Lizenz der Animationen

Die Animationen stammen aus der kostenlosen Version von **JB2A – Jules & Ben's Animated Assets** und stehen unter **CC BY-NC-SA 4.0** (siehe `assets/fx/JB2A-LIZENZ.txt`).

## Sounds

Die Soundeffekte stammen aus **PSFX – Peri's Sound Effects** von Peri Eskell (https://github.com/JimHPerry/psfx) und stehen unter der PSFX Non-Commercial Audio Library License (siehe `assets/sfx/PSFX-HINWEIS.txt`). Danke, Peri!
