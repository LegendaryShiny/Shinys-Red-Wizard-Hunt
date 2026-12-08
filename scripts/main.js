// =====================================================================
// Shiny's Red Wizard Hunt – Foundry-Anbindung
// - Button in der Token-Werkzeugleiste öffnet das Spiel
// - socketlib verbindet GM (rechnet) und Spieler (zeichnen, klicken)
// - Einstellungen für die Wellen, Rangliste im Chat
// =====================================================================
import { Spiel, STANDARD_WERTE } from './spiel.js';
import { Anzeige } from './anzeige.js';

const ID = 'shinys-red-wizard-hunt';
const TITEL = "Shiny's Red Wizard Hunt";
const PFAD = `modules/${ID}/assets/`;
const TAKT_MS = 33;          // GM rechnet ~30-mal pro Sekunde
const SENDEN_JEDER = 3;      // … und schickt jeden 3. Schritt an die Spieler (~10-mal pro Sekunde)

let socket = null;
let spiel = null;            // nur beim GM
let takt = null;
let fenster = null;
let letzterZustand = null;   // bei Spielern: zuletzt empfangener Zustand
let schliessenDurchNetz = false;
let pings = {};             // nur beim GM: userId -> { name, ms } (ms = null: keine Antwort)
let pingTakt = null;
let ladestaende = {};        // nur beim GM: userId -> { name, n, gesamt }

// ---------------- Fenster ----------------
class RedWizardHuntFenster extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: ID,
    window: { title: TITEL, icon: 'fa-solid fa-hat-wizard', resizable: true },
    position: { width: 1200, height: 720 }
  };

  async _renderHTML() {
    const div = document.createElement('div');
    div.style.cssText = 'width: 100%; height: 100%;';
    return div;
  }

  _replaceHTML(result, content) {
    if (!content.firstElementChild) content.replaceChildren(result);
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    if (this.anzeige) return;
    this.anzeige = new Anzeige(this.element.querySelector('.window-content > div'), {
      pfad: PFAD,
      hintergrund: game.settings.get(ID, 'hintergrund'),
      lautstaerke: () => game.settings.get(ID, 'lautstaerke'),
      speichereLaut: (wert) => game.settings.set(ID, 'lautstaerke', wert),
      istGM: game.user.isGM,
      userId: game.user.id,
      sende: (typ, daten) => anGM(typ, daten)
    });
    if (letzterZustand) this.anzeige.aktualisiere(letzterZustand);
  }

  _onClose(options) {
    super._onClose?.(options);
    this.anzeige?.zerstoeren();
    this.anzeige = null;
    fenster = null;
    if (schliessenDurchNetz) { schliessenDurchNetz = false; return; }
    if (spiel) beenden();                            // GM schließt → Spiel endet für alle
    else anGM('verlassen', {});                      // Spieler schließt → Platz in der Lobby freigeben
  }
}

function oeffneFenster() {
  if (!fenster) fenster = new RedWizardHuntFenster();
  fenster.render({ force: true });
}

// ---------------- Nachrichten ----------------
// Spieler → GM (beim GM selbst direkt ausführen)
function anGM(typ, daten) {
  if (game.user.isGM && spiel) return gmEmpfang(typ, daten, game.user.id);
  return socket.executeAsGM('anGM', typ, daten, game.user.id);
}

// Wird nur beim GM ausgeführt
let sofortSenden = false;
function gmEmpfang(typ, daten, userId) {
  if (!spiel) return false;
  const user = game.users.get(userId);
  if (!user) return false;
  switch (typ) {
    case 'hallo':                                    // Spieler möchte (wieder) mitspielen
      socket.executeForUsers('oeffnen', [userId]);
      sofortSenden = true;
      return true;
    case 'waehle':
      spiel.waehle(daten.charId, { id: user.id, name: user.name, farbe: user.color?.css ?? String(user.color) });
      sofortSenden = true;
      return true;
    case 'ladestand':
      ladestaende[userId] = { name: user.name, n: daten.n, gesamt: daten.gesamt };
      return true;
    case 'tempo':
      if (user.isGM) spiel.tempoAendern(Number(daten.d) || 0);
      return true;
    case 'add':
      if (user.isGM) spiel.hinzufuegen(daten.schule);
      return true;
    case 'verlassen':
      delete ladestaende[userId];
      spiel.gibFrei(userId);
      sofortSenden = true;
      return true;
    case 'eingabe':
      spiel.eingabe(userId, daten.typ, daten.x, daten.y);
      return true;
    case 'start':
      if (user.isGM) spiel.starten();
      sofortSenden = true;
      return true;
    case 'training':
      if (user.isGM) spiel.starten(true);
      sofortSenden = true;
      return true;
    case 'lobby':
      if (user.isGM) spiel.zurLobby();
      sofortSenden = true;
      return true;
    case 'schliessen':
      if (user.isGM) beenden();
      return true;
  }
  return false;
}

// ---------------- GM: Spiel starten, rechnen, verteilen ----------------
function werte() {
  const w = {};
  for (const k of Object.keys(STANDARD_WERTE)) w[k] = game.settings.get(ID, k);
  return w;
}

function spielOeffnen() {
  if (!spiel) {
    spiel = new Spiel(werte());
    starteTakt();
    pingTakt = setInterval(pingeAlle, 2000);
    pingeAlle();
  }
  oeffneFenster();
  socket.executeForOthers('oeffnen');
  sofortSenden = true;
}

function starteTakt() {
  let letzte = performance.now(), schritt = 0, letztePhase = spiel.phase, puffer = [];
  takt = setInterval(() => {
    if (!spiel) return;
    const jetzt = performance.now();
    spiel.tick((jetzt - letzte) / 1000);
    letzte = jetzt;

    const z = spiel.zustand();
    puffer.push(...z.e);
    fenster?.anzeige?.aktualisiere({ ...z, ls: ladestaende, pg: pings }); // Ladestände und Pings sieht nur der GM

    const phaseGewechselt = z.ph !== letztePhase;
    if (phaseGewechselt && z.ph === 'ende') ranglisteImChat();
    letztePhase = z.ph;

    schritt++;
    const regelmaessig = z.ph === 'spiel' ? schritt % SENDEN_JEDER === 0 : schritt % 15 === 0;
    if (regelmaessig || phaseGewechselt || sofortSenden) {
      socket.executeForOthers('zustand', { ...z, e: puffer });
      puffer = [];
      sofortSenden = false;
    }
  }, TAKT_MS);
}

// Verzögerung zu jedem Spieler messen: GM → Server → Spieler → Server → GM
function pingeAlle() {
  const online = game.users.filter(u => u.active && u.id !== game.user.id);
  for (const id of Object.keys(pings)) if (!online.some(u => u.id === id)) delete pings[id];
  for (const u of online) {
    const t0 = performance.now();
    const zeitlimit = new Promise((_, nein) => setTimeout(nein, 5000));
    Promise.race([socket.executeAsUser('ping', u.id), zeitlimit])
      .then(() => { pings[u.id] = { name: u.name, ms: Math.round(performance.now() - t0) }; })
      .catch(() => { pings[u.id] = { name: u.name, ms: null }; });
  }
}

function beenden() {
  ladestaende = {};
  pings = {};
  clearInterval(pingTakt);
  pingTakt = null;
  clearInterval(takt);
  takt = null;
  spiel = null;
  socket.executeForOthers('schliessen');
  if (fenster) { schliessenDurchNetz = true; fenster.close(); }
}

async function ranglisteImChat() {
  if (!game.settings.get(ID, 'chatRangliste')) return;
  const minuten = Math.floor(spiel.zeit / 60), sekunden = String(Math.floor(spiel.zeit % 60)).padStart(2, '0');
  const esc = foundry.utils.escapeHTML ?? (t => t);
  const rl = spiel.rangliste();
  const zeilen = rl.spieler.map((r, i) =>
    `<tr><td>${i + 1}.</td><td><b>${esc(r.charakter)}</b> (${esc(r.spieler)})<br>
      <small>${r.statistik.map(([name, wert]) => `${esc(name)}: ${wert}`).join(' · ')}</small></td>
      <td style="text-align:right"><b>${r.kills}</b></td></tr>`).join('');
  await ChatMessage.create({
    speaker: { alias: TITEL },
    content: `<h3>${TITEL} – Rangliste</h3>
      <p>Überlebt: ${minuten}:${sekunden}</p>
      <p style="font-size:1.4em"><b>${rl.wizards}</b> Red Wizards · <b>${rl.zombies}</b> Zombies besiegt</p>
      <table><thead><tr><th></th><th>Charakter</th><th style="text-align:right">Besiegt</th></tr></thead>
      <tbody>${zeilen}</tbody></table>`
  });
}

// ---------------- Button gedrückt ----------------
async function knopf() {
  if (game.user.isGM) { spielOeffnen(); return; }
  try {
    const laeuft = await socket.executeAsGM('anGM', 'hallo', {}, game.user.id);
    if (!laeuft) ui.notifications.info(`${TITEL}: Der Spielleiter hat noch kein Spiel geöffnet.`);
  } catch (e) {
    ui.notifications.warn(`${TITEL}: Es ist kein Spielleiter online.`);
  }
}

// ---------------- Foundry-Hooks ----------------
Hooks.once('init', () => {
  const zahl = (key, name, hint) => game.settings.register(ID, key, {
    name, hint, scope: 'world', config: true, type: Number, default: STANDARD_WERTE[key]
  });
  zahl('spawnStart', 'Abstand am Anfang (ms)', 'So viele Millisekunden liegen zu Spielbeginn zwischen zwei Wizards.');
  zahl('spawnMinimum', 'Kleinster Abstand (ms)', 'Schneller als das kommen nie neue Wizards.');
  zahl('spawnMaximumNach', 'Maximum erreicht nach (s)', 'Nach so vielen Sekunden ist der kleinste Abstand erreicht.');
  zahl('wizardTempo', 'Tempo der Wizards (Pixel/s)', 'Wie schnell die Red Wizards auf die Charaktere zufliegen.');
  zahl('zombieAnteil', 'Zombie-Anteil (%)', 'So viel Prozent der neu auftauchenden Gegner sind Zombies (0–100).');
  zahl('gruppeAlle', 'Gruppen wachsen alle (s)', 'Alle so viele Sekunden kommt pro Spawn ein Gegner mehr auf einmal – ohne Obergrenze.');
  game.settings.register(ID, 'hintergrund', {
    name: 'Hintergrundbild', hint: 'Bild für das Spielfeld (z. B. eine Battlemap). Leer = dunkler Farbverlauf.',
    scope: 'world', config: true, type: String, default: '', filePicker: 'image'
  });
  game.settings.register(ID, 'lautstaerke', {
    name: 'Lautstärke der Effekte', hint: 'Gilt nur für dich (0 = stumm).',
    scope: 'client', config: true, type: Number, default: 50, range: { min: 0, max: 100, step: 5 },
    onChange: (wert) => { if (fenster?.anzeige && fenster.anzeige.laut !== wert) fenster.anzeige.setzeLaut(wert); }
  });
  game.settings.register(ID, 'chatRangliste', {
    name: 'Rangliste im Chat', hint: 'Am Ende jeder Runde die Rangliste in den Chat posten.',
    scope: 'world', config: true, type: Boolean, default: true
  });
});

Hooks.once('socketlib.ready', () => {
  socket = socketlib.registerModule(ID);
  socket.register('anGM', gmEmpfang);
  socket.register('oeffnen', () => oeffneFenster());
  socket.register('ping', () => true);
  socket.register('zustand', (z) => {
    letzterZustand = { ...z, e: [] };
    fenster?.anzeige?.aktualisiere(z);
  });
  socket.register('schliessen', () => {
    letzterZustand = null;
    if (fenster) { schliessenDurchNetz = true; fenster.close(); }
  });
});

Hooks.on('getSceneControlButtons', (controls) => {
  const werkzeug = {
    name: ID, title: TITEL, icon: 'fa-solid fa-hat-wizard', order: 99,
    button: true, visible: true, onChange: () => knopf()
  };
  if (Array.isArray(controls)) {                     // ältere Foundry-Versionen
    controls.find(c => c.name === 'token')?.tools.push({ ...werkzeug, onClick: () => knopf() });
  } else if (controls.tokens) {                      // Foundry v13+
    controls.tokens.tools[ID] = werkzeug;
  }
});

Hooks.once('ready', () => {
  // z. B. für ein Makro: game.modules.get('shinys-red-wizard-hunt').api.oeffnen()
  // spiel/anzeige sind zum Nachsehen bei der Fehlersuche (Konsole)
  game.modules.get(ID).api = { oeffnen: knopf, get spiel() { return spiel; }, get anzeige() { return fenster?.anzeige; } };
});
