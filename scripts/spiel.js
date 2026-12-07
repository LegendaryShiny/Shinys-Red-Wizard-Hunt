// =====================================================================
// Shiny's Red Wizard Hunt – Spiellogik
// Läuft NUR beim Spielleiter (GM). Die Spieler schicken nur ihre Klicks,
// der GM rechnet alles und verteilt den Zustand an alle.
// Zeit wird in Sekunden gerechnet (this.zeit), Wege in Pixeln pro Sekunde.
// =====================================================================

// ---------- Spielfeld (feste Größe, wird bei jedem passend skaliert) ----------
export const W = 1600;
export const H = 900;
export const R = 44;            // Radius eines Wizards
export const LEISTE_Y = 780;    // Oberkante der Charakter-Leiste

// ---------- Daten ----------
export const SCHULEN = ['necromancy', 'transmutation', 'abjuration', 'conjuration',
  'divination', 'enchantment', 'evocation', 'illusion'];
export const ZOMBIE_NAMEN = ['fruehling', 'herbst', 'sommer', 'winter'];
export const SUMMON_NAMEN = ['konstrukt', 'schattenbrut', 'schatten', 'fee', 'drache'];

export const CHARAKTERE = [
  { id: 'aden', name: 'Aden', abklingzeit: 1, maxLadungen: 1, animation: 'schwert',
    angriffName: 'Weapon Attack', spezial: { art: 'feuerball', name: 'Fireball', abklingzeit: 8 } },
  { id: 'aurelius', name: 'Aurelius', abklingzeit: 2, maxLadungen: 3, animation: 'frost',
    angriffName: "Aegir's Breath", spezial: { art: 'summon', name: 'Summon', abklingzeit: 8, wirkdauer: 5 } },
  { id: 'enobaria', name: 'Enobaria', abklingzeit: 2, maxLadungen: 3, animation: 'eldritch',
    angriffName: 'Eldritch Blast', spezial: { art: 'dominate', name: 'Dominate Person', abklingzeit: 10, wirkdauer: 4.5 } },
  { id: 'stratos', name: 'Stratos', abklingzeit: 1, maxLadungen: 1, animation: 'spott',
    angriffName: 'Vicious Mockery', spezial: { art: 'aura', name: 'Beguiling Magic', abklingzeit: 8 } },
  { id: 'yazzi', name: 'Yazzi', abklingzeit: 1, maxLadungen: 1, animation: 'faust',
    angriffName: 'Unarmed Strike', spezial: { art: 'flurry', name: 'Flurry of Blows', abklingzeit: 6, wirkdauer: 3 } }
];

// Einstellbare Werte (werden später aus den Modul-Einstellungen befüllt)
export const STANDARD_WERTE = {
  spawnStart: 1600,       // ms zwischen Gegnern am Anfang
  spawnMinimum: 250,      // ms – schneller wird es nie
  spawnMaximumNach: 300,  // s – dann ist das Minimum erreicht
  wizardTempo: 130,       // Pixel pro Sekunde
  zombieAnteil: 50,       // % der neuen Gegner, die Zombies sind
  gruppeAlle: 120         // s – alle so viele Sekunden kommt pro Spawn ein Gegner mehr (ohne Obergrenze)
};

// ---------- Balancing ----------
export const AURA_RADIUS = 340;
export const AURA_DAUER = 4;           // s
const FEUERBALL_RADIUS = 200;
const ZOMBIE_TEMPO = 70;               // px/s – sehr langsam
const SUMMON_TEMPO = 350;              // px/s
const SUMMON_REICHWEITE = 480;
const SUMMON_TAKT = 0.8;               // s
const DOMINATE_REICHWEITE = 400;
const DOMINATE_TAKT = 1.5;             // s – bei 4,5 s Wirkung höchstens 3 Schüsse
const LEBEN = 3;
const BETAEUBT = 5;                    // s
const REGENERATION = 10;               // s ohne Schaden → +1 Leben

// Zeit vom Start der Animation bis zum Treffer (ms) – passend zu den JB2A-Videos
const FEUERBALL_FLUG_MS = 800;   // so lange fliegt der Feuerball vom Charakter zum Ziel
const TREFFER_MS = { schwert: 370, faust: 320, spott: 460, eldritch: 150, frost: 310,
  feuerstrahl: 600, klaue: 380, feuerball: 250 };

// ---------- Hilfen ----------
const zufall = (liste) => liste[Math.floor(Math.random() * liste.length)];
const abstand = (a, b) => Math.hypot(a.x - b.x, (a.cy ?? a.y) - (b.cy ?? b.y));
const begrenze = (v, min, max) => Math.max(min, Math.min(max, v));

// Mitte des Charakter-Buttons i in der Leiste
export function slotMitte(i) {
  return { x: W / 2 + (i - 2) * 124, y: LEISTE_Y + 56 };
}
// Punkt knapp über dem Button – hier "erreichen" die Wizards den Charakter
export function zielPunkt(i) {
  return { x: slotMitte(i).x, y: LEISTE_Y - R * 0.6 };
}

// =====================================================================
export class Spiel {
  constructor(werte = {}) {
    this.werte = { ...STANDARD_WERTE, ...werte };
    this.phase = 'lobby';      // 'lobby' | 'spiel' | 'ende'
    this.belegung = {};        // charId -> { userId, name, farbe }
    this.zuruecksetzen();
  }

  zuruecksetzen() {
    this.training = false;
    this.wizards = [];
    this.beschwoerungen = [];
    this.aura = null;
    this.verzoegert = [];
    this.ereignisse = [];
    this.naechsteId = 1;
    this.besiegt = 0;
    this.besiegtWizards = 0;
    this.besiegtZombies = 0;
    this.zeit = 0;
    this.naechsterSpawn = 0.5;
    this.rampe = 0;           // Fortschritt der Beschleunigung in Sekunden (der GM kann ihn verschieben)
    this.chars = CHARAKTERE.map((d, i) => ({
      d, i, leben: LEBEN, gelaehmt: 0, bereit: 0, ladungen: d.maxLadungen,
      flurry: 0, spBereit: 0, kills: 0, getroffenUm: -9, geheiltUm: 0,
      flurryNr: 0, flurryKills: {},
      stat: { verbrannt: 0, groessterFeuerball: 0, besterSummon: 0, monsterKills: 0, dominiert: 0, bestePuppe: 0,
        bezaubert: 0, gekontert: 0, besterFlurry: 0, flurryKills: 0 }
    }));
  }

  // ---------------- Lobby ----------------
  waehle(charId, user) {
    if (this.phase !== 'lobby' || !CHARAKTERE.some(d => d.id === charId)) return;
    const aktuell = this.belegung[charId];
    if (aktuell?.userId === user.id) { delete this.belegung[charId]; return; } // abwählen
    if (aktuell) return;                                                     // schon vergeben
    for (const id of Object.keys(this.belegung)) {                          // nur ein Charakter pro Spieler
      if (this.belegung[id].userId === user.id) delete this.belegung[id];
    }
    this.belegung[charId] = { userId: user.id, name: user.name, farbe: user.farbe };
  }

  // Spieler hat das Spiel verlassen: seinen Platz freigeben (nur in der Lobby)
  gibFrei(userId) {
    if (this.phase !== 'lobby') return;
    for (const id of Object.keys(this.belegung)) {
      if (this.belegung[id].userId === userId) delete this.belegung[id];
    }
  }

  // training = true: Schießstand mit stillstehenden Zielen, ohne Schaden für die Charaktere
  starten(training = false) {
    if (Object.keys(this.belegung).length === 0) return false;
    this.zuruecksetzen();
    this.phase = 'spiel';
    this.training = training;
    if (training) {
      SCHULEN.forEach((s, i) => this.trainingsZiel({ x: 190 + i * 174, y: 220, s }));
      [430, 680, 930, 1180].forEach(x => this.trainingsZiel({ x, y: 470, s: 'zombie' }));
    }
    return true;
  }

  // Ein Ziel im Trainingsmodus: steht still und erscheint nach dem Tod wieder an seinem Platz
  trainingsZiel(platz) {
    const w = this.neuerWizard(platz.x, platz.y, platz.s);
    if (w) w.platz = platz;
  }

  zurLobby() {
    this.zuruecksetzen();
    this.phase = 'lobby';
  }

  teilnehmer() {
    return this.chars.filter(c => this.belegung[c.d.id]);
  }

  // ---------------- Eingaben der Spieler ----------------
  eingabe(userId, typ, x, y) {
    if (this.phase !== 'spiel') return;
    const c = this.chars.find(c => this.belegung[c.d.id]?.userId === userId);
    if (!c || this.zeit < c.gelaehmt) return;
    x = begrenze(+x || 0, 0, W);
    y = begrenze(+y || 0, 0, H);

    if (typ === 'links') {
      const flurry = this.zeit < c.flurry;
      if (!flurry) {
        if (c.ladungen <= 0) return;              // leer – warten, bis wieder aufgefüllt
        c.ladungen--;
        c.bereit = this.zeit + c.d.abklingzeit;   // Countdown startet bei jedem Schuss neu
      }
      this.einzel(c, x, y);
    } else if (typ === 'rechts') {
      const sp = c.d.spezial;
      if (this.zeit < c.spBereit) return;
      if (this.spezial(c, x, y) === false) return; // daneben → keine Abklingzeit
      c.spBereit = this.zeit + (sp.wirkdauer || 0) + sp.abklingzeit;
    }
  }

  einzel(c, x, y) {
    const ziel = this.wizardBei(x, y);
    const flurryNr = this.zeit < c.flurry ? c.flurryNr : 0;  // welcher Flurry gerade läuft (für Yazzis Statistik)
    this.ereignis({ a: c.d.animation, x, y, ziel: ziel?.id ?? 0, von: c.i, fl: flurryNr ? 1 : 0 });
    const psychisch = c.d.animation === 'spott';   // Vicious Mockery: lässt sich nicht täuschen
    this.spaeter(TREFFER_MS[c.d.animation], () => { if (ziel) this.treffe(ziel, c, { flurryNr, psychisch }); });
  }

  spezial(c, x, y) {
    const sp = c.d.spezial;
    if (sp.art === 'feuerball') {
      // erst fliegt der Feuerball vom Charakter zum Ziel, dann explodiert er
      this.ereignis({ a: 'feuerballFlug', x, y, von: c.i });
      this.spaeter(FEUERBALL_FLUG_MS, () => {
        this.ereignis({ a: 'feuerball', x, y });
        this.spaeter(TREFFER_MS.feuerball, () => {
          const imRadius = this.wizards.filter(w => !w.dom && Math.hypot(w.x - x, w.cy - y) < FEUERBALL_RADIUS + R * 0.5);
          const vorher = c.kills;
          for (const w of imRadius) this.treffe(w, c, { flaeche: true, art: 'fireball' }); // Flächenschaden
          c.stat.groessterFeuerball = Math.max(c.stat.groessterFeuerball, c.kills - vorher);
        });
      });
    } else if (sp.art === 'aura') {
      this.aura = { id: this.naechsteId++, x, y, start: this.zeit, von: c };
      this.ereignis({ a: 'ton', n: 'aura' });
    } else if (sp.art === 'flurry') {
      c.flurry = this.zeit + sp.wirkdauer;
      c.flurryNr++;
      this.ereignis({ a: 'ton', n: 'flurry' });
    } else if (sp.art === 'dominate') {
      const w = this.wizardBei(x, y);
      if (!w) return false;
      if (w.s === 'zombie') {                   // Untote lassen sich nicht beherrschen
        this.ansage(w, 'Laura... das ist kein Humanoid', '#c07bff', 2.5);
        return false;                           // keine Abklingzeit
      }
      w.dom = { bis: this.zeit + sp.wirkdauer, naechster: this.zeit + 0.4, von: c, kills: 0 };
      c.stat.dominiert++;
      this.ereignis({ a: 'ton', n: 'dominate' });
    } else if (sp.art === 'summon') {
      this.beschwoerungen.push({ id: this.naechsteId++, x, y, phase: 0, bild: Math.floor(Math.random() * SUMMON_NAMEN.length),
        bis: this.zeit + sp.wirkdauer, naechster: this.zeit + 0.5, von: c, kills: 0 });
      this.ereignis({ a: 'beschwoerung', x, y });
    }
    return true;
  }

  // ---------------- Hilfen ----------------
  ereignis(e) { this.ereignisse.push(e); }
  spaeter(ms, fn) { this.verzoegert.push({ t: this.zeit + ms / 1000, fn }); }
  fx(name, x, y, groesse, zielId = 0, ende = 99) { this.ereignis({ a: 'fx', n: name, x, y, g: groesse, ziel: zielId, e: ende }); }
  ansage(w, text, farbe, dauer = 1.4) { w.ansage = { text, farbe, bis: this.zeit + dauer }; }
  lebt(w) { return this.wizards.includes(w); }
  // Steht der Wizard gerade in Stratos' Beguiling Magic?
  bezaubert(w) { return !w.dom && !!this.aura && Math.hypot(w.x - this.aura.x, w.y - this.aura.y) < AURA_RADIUS; }
  entferne(w) { const i = this.wizards.indexOf(w); if (i !== -1) this.wizards.splice(i, 1); }

  wizardBei(x, y) {
    let bester = null, d0 = R;
    for (const w of this.wizards) {
      if (w.dom) continue;
      const d = Math.hypot(w.x - x, w.cy - y);
      if (d < d0) { d0 = d; bester = w; }
    }
    return bester;
  }

  naechsterWizard(von, reichweite) {
    let bester = null, d0 = reichweite;
    for (const w of this.wizards) {
      if (w === von || w.dom) continue;
      const d = abstand(w, von);
      if (d < d0) { d0 = d; bester = w; }
    }
    return bester;
  }

  neuerWizard(x, y, schule) {
    const teilnehmer = this.teilnehmer();
    if (!teilnehmer.length) return null;
    const w = { id: this.naechsteId++, s: schule, x, y, cy: y, phase: Math.random() * Math.PI * 2,
      tempo: schule === 'zombie' ? ZOMBIE_TEMPO : this.werte.wizardTempo,
      ziel: zufall(teilnehmer) };
    if (schule === 'zombie')        w.bild = Math.floor(Math.random() * ZOMBIE_NAMEN.length);
    if (schule === 'abjuration')    w.ward = true;
    if (schule === 'conjuration')   w.naechsterSprung = this.zeit + 3;
    if (schule === 'evocation')     w.naechsterBolt = this.zeit + 2 + Math.random() * 4;
    if (schule === 'illusion')      w.spiegel = 1 + Math.floor(Math.random() * 3);
    if (schule === 'transmutation') w.hasteBei = this.zeit + 1 + Math.random() * 1.5;
    this.wizards.push(w);
    return w;
  }

  spawnen(schule = Math.random() * 100 < this.werte.zombieAnteil ? 'zombie' : zufall(SCHULEN)) {
    const seite = zufall(['links', 'oben', 'rechts']);
    const hoehe = R + Math.random() * (LEISTE_Y * 0.6);
    if (seite === 'links')  this.neuerWizard(-R, hoehe, schule);
    if (seite === 'oben')   this.neuerWizard(R + Math.random() * (W - 2 * R), -R, schule);
    if (seite === 'rechts') this.neuerWizard(W + R, hoehe, schule);
  }

  spawnAbstand() {
    const { spawnStart, spawnMinimum, spawnMaximumNach } = this.werte;
    const faktor = Math.pow(spawnMinimum / spawnStart, 1 / Math.max(1, spawnMaximumNach));
    return Math.max(spawnMinimum, spawnStart * Math.pow(faktor, this.rampe)) / 1000;
  }

  // Wie weit die Beschleunigung ist: 0 % = Start, 100 % = Maximum
  tempoProzent() {
    return Math.round(Math.min(1, this.rampe / Math.max(1, this.werte.spawnMaximumNach)) * 100);
  }

  // GM: Tempo um einen Anteil (z. B. +0.1 = 10 %) verschieben
  tempoAendern(anteil) {
    const max = Math.max(1, this.werte.spawnMaximumNach);
    this.rampe = begrenze(this.rampe + anteil * max, 0, max);
    this.naechsterSpawn = Math.min(this.naechsterSpawn, this.zeit + this.spawnAbstand());
  }

  // GM: einen Wizard einer bestimmten Schule (oder einen Zombie) hinzufügen
  hinzufuegen(schule) {
    if (this.phase !== 'spiel' || !(SCHULEN.includes(schule) || schule === 'zombie')) return;
    if (this.training) {   // im Training: stillstehend irgendwo im oberen Bereich
      this.neuerWizard(R + Math.random() * (W - 2 * R), R + Math.random() * (LEISTE_Y * 0.6), schule);
    } else {
      this.spawnen(schule);
    }
  }

  // ---------------- ALLE Treffer auf Wizards ----------------
  // optionen.umgeleitet: Treffer kommt von Instinctive Charm (nicht nochmal umleiten)
  // optionen.flaeche: Flächenschaden (Fireball) – ignoriert Mirror Image und Instinctive Charm
  treffe(w, quelle, optionen = {}) {
    if (!this.lebt(w) || w.dom) return;
    const { umgeleitet = false, flaeche = false, psychisch = false } = optionen;
    const durchschaut = flaeche || psychisch; // Fireball & Vicious Mockery: kein Mirror Image, kein Instinctive Charm

    // Steht er in Stratos' Beguiling Magic, sind seine Fähigkeiten unterdrückt.
    // Jede Fähigkeit, die dadurch NICHT greift, zählt für Stratos als "Ability Countered".
    const gebannt = this.bezaubert(w);
    const kontere = () => { if (this.aura) this.aura.von.stat.gekontert++; };

    // Illusion – Mirror Image
    if (!durchschaut && w.spiegel > 0 && Math.random() < w.spiegel / (w.spiegel + 1)) {
      if (gebannt) kontere();
      else {
        w.spiegel--;
        this.ansage(w, 'Mirror Image', '#9fd8ff');
        this.fx('bild-zerplatzt', w.x, w.cy, R * 3, w.id);
        return;
      }
    }
    // Divination – Foresight
    if (w.s === 'divination' && Math.random() < 0.5) {
      if (gebannt) kontere();
      else {
        this.ansage(w, 'Foresight', '#7dff9a');
        this.fx('foresight', w.x, w.cy, R * 3, w.id, 1.6);
        w.y = begrenze(w.y + (Math.random() < 0.5 ? -80 : 80), R, LEISTE_Y - R);
        return;
      }
    }
    // Enchantment – Instinctive Charm
    if (w.s === 'enchantment' && !umgeleitet && !durchschaut && Math.random() < 0.5) {
      const anderer = this.naechsterWizard(w, 340);
      if (anderer && gebannt) kontere();
      else if (anderer) {
        this.ansage(w, 'Instinctive Charm', '#ff8cdc');
        this.fx('herz', anderer.x, anderer.cy, R * 2.5, anderer.id, 1.5);
        this.treffe(anderer, quelle, { ...optionen, umgeleitet: true });
        return;
      }
    }
    // Abjuration – Arcane Ward (rettet einen anderen, einmal)
    const waechterAlle = this.wizards.filter(a => a.ward && a !== w && !a.dom && abstand(a, w) < 340);
    const waechter = waechterAlle.find(a => !this.bezaubert(a));
    if (waechter) {
      waechter.ward = false;
      this.ansage(waechter, 'Arcane Ward', '#8fd0ff');
      this.fx('arcane-ward', w.x, w.cy, R * 3, w.id, 1.6);
      return;
    }
    if (waechterAlle.length) kontere();   // nur bezauberte Bannmagier in der Nähe

    // Der Wizard stirbt
    this.entferne(w);
    this.besiegt++;
    if (w.s === 'zombie') this.besiegtZombies++; else this.besiegtWizards++;
    if (quelle) {
      quelle.kills++;
      const st = quelle.stat;
      if (optionen.art === 'fireball') st.verbrannt++;
      if (optionen.art === 'summon') st.monsterKills++;
      if (optionen.beschwoerung) st.besterSummon = Math.max(st.besterSummon, ++optionen.beschwoerung.kills);
      if (optionen.puppe) st.bestePuppe = Math.max(st.bestePuppe, ++optionen.puppe.kills);
      if (optionen.flurryNr) {               // Kills pro Flurry zählen, den besten merken
        st.flurryKills++;
        quelle.flurryKills[optionen.flurryNr] = (quelle.flurryKills[optionen.flurryNr] || 0) + 1;
        st.besterFlurry = Math.max(st.besterFlurry, quelle.flurryKills[optionen.flurryNr]);
      }
    }
    if (w.platz) this.spaeter(2000, () => this.trainingsZiel(w.platz)); // Training: kommt wieder

    // Necromancy – Animate Dead
    if (w.s !== 'zombie') {
      const nekromanten = this.wizards.filter(n => n.s === 'necromancy' && !n.dom && abstand(n, w) < 400);
      const nekromant = nekromanten.find(n => !this.bezaubert(n));
      if (nekromant) {
        this.ansage(nekromant, 'Animate Dead', '#9dff6b');
        this.fx('animate-dead', w.x, w.cy, R * 3.5);
        this.spaeter(700, () => this.neuerWizard(w.x, w.y, 'zombie'));
      } else if (nekromanten.length) kontere();
    }
  }

  // ---------------- Charakter verliert ein Leben ----------------
  verliereLeben(c) {
    if (this.phase !== 'spiel' || this.zeit < c.gelaehmt || !this.belegung[c.d.id]) return;
    c.leben--;
    c.getroffenUm = this.zeit;
    if (c.leben <= 0) {
      c.leben = LEBEN;
      c.gelaehmt = this.zeit + BETAEUBT;
      if (this.teilnehmer().every(k => this.zeit < k.gelaehmt)) this.phase = 'ende';
    }
  }

  // ---------------- Fähigkeiten der Wizards ----------------
  faehigkeiten(w, dt) {
    if (w.s === 'zombie') { this.zombie(w, dt); return; }
    if (!(w.x > R && w.x < W - R && w.y > 0)) return; // nur auf dem Spielfeld

    if (w.naechsterSprung && this.zeit >= w.naechsterSprung) {           // Conjuration – Misty Step
      w.naechsterSprung = this.zeit + 3;
      this.fx('misty-step', w.x, w.cy, R * 3, 0, 1.6);
      w.x = begrenze(w.x + (Math.random() - 0.5) * 540, R, W - R);
      w.y = begrenze(w.y + (Math.random() - 0.5) * 400, R, LEISTE_Y - R);
      w.cy = w.y;
      this.fx('misty-step', w.x, w.cy, R * 3, w.id, 1.6);
      this.ansage(w, 'Misty Step', '#8fd0ff');
    }
    if (w.naechsterBolt && this.zeit >= w.naechsterBolt) {              // Evocation – Firebolt
      w.naechsterBolt = this.zeit + 6;
      const c = zufall(this.teilnehmer());
      const s = slotMitte(c.i);
      this.ansage(w, 'Firebolt', '#ff8a2a');
      this.ereignis({ a: 'feuerstrahl', vonId: w.id, zx: s.x, zy: s.y });
      this.spaeter(TREFFER_MS.feuerstrahl, () => this.verliereLeben(c));
    }
    if (w.hasteBei && this.zeit >= w.hasteBei) {                         // Transmutation – Haste
      w.hasteBei = null;
      const ziel = this.naechsterWizard(w, 540) || w;
      if (!ziel.hast) { ziel.hast = true; ziel.tempo *= 2; }
      this.ansage(w, 'Haste', '#ffd36a');
      this.fx('haste', ziel.x, ziel.cy, R * 3, ziel.id, 2.2);
    }
  }

  // In der Aura fällige Fähigkeiten verfallen (Misty Step, Firebolt, Haste) – zählt als "Countered"
  verbrauchteFaehigkeiten(w) {
    let n = 0;
    if (w.naechsterSprung && this.zeit >= w.naechsterSprung) { w.naechsterSprung = this.zeit + 3; n++; }
    if (w.naechsterBolt && this.zeit >= w.naechsterBolt) { w.naechsterBolt = this.zeit + 6; n++; }
    if (w.hasteBei && this.zeit >= w.hasteBei) { w.hasteBei = null; n++; }
    if (n && this.aura) this.aura.von.stat.gekontert += n;
  }

  zombie(w, dt) {
    if (w.greiftAn) return;
    const z = zielPunkt(w.ziel.i);
    const d = Math.hypot(z.x - w.x, z.y - w.y);
    if (d > 8) {
      const schritt = Math.min(w.tempo * dt, d);
      w.x += (z.x - w.x) / d * schritt;
      w.y += (z.y - w.y) / d * schritt;
      return;
    }
    w.greiftAn = true;
    const opfer = w.ziel, s = slotMitte(opfer.i);
    this.ansage(w, 'Zombie-Angriff', '#9dff6b');
    this.ereignis({ a: 'klaue', x: s.x, y: s.y, ziel: 0 });
    this.spaeter(TREFFER_MS.klaue, () => {
      this.verliereLeben(opfer);
      if (this.lebt(w)) { this.entferne(w); this.fx('animate-dead', w.x, w.cy, R * 3); }
    });
  }

  bewegeZumSpieler(w, dt) {
    const z = zielPunkt(w.ziel.i);
    const d = Math.hypot(z.x - w.x, z.y - w.y);
    const schritt = w.tempo * dt;
    if (d <= schritt) {
      this.entferne(w);
      this.fx('bild-zerplatzt', z.x, z.y, R * 3);
      this.verliereLeben(w.ziel);
      return;
    }
    w.x += (z.x - w.x) / d * schritt;
    w.y += (z.y - w.y) / d * schritt;
  }

  dominierterAngriff(w) {
    let ziel = null, d0 = DOMINATE_REICHWEITE;
    for (const a of this.wizards) {
      if (a === w || a.dom) continue;
      const d = abstand(a, w);
      if (d < d0) { d0 = d; ziel = a; }
    }
    if (!ziel) return;
    const quelle = w.dom.von;
    this.ereignis({ a: 'feuerstrahl', vonId: w.id, ziel: ziel.id, zx: ziel.x, zy: ziel.cy });
    const puppe = w.dom;
    this.spaeter(TREFFER_MS.feuerstrahl, () => this.treffe(ziel, quelle, { puppe }));
  }

  beschwoerung(b, dt) {
    let ziel = null, d0 = SUMMON_REICHWEITE;
    for (const w of this.wizards) {
      if (w.dom) continue;
      const d = Math.hypot(w.x - b.x, w.cy - b.y);
      if (d < d0) { d0 = d; ziel = w; }
    }
    if (!ziel) return;
    if (d0 > 80) {
      b.x += (ziel.x - b.x) / d0 * SUMMON_TEMPO * dt;
      b.y += (ziel.cy - b.y) / d0 * SUMMON_TEMPO * dt;
    }
    if (d0 < 120 && this.zeit >= b.naechster) {
      b.naechster = this.zeit + SUMMON_TAKT;
      this.ereignis({ a: 'klaue', x: ziel.x, y: ziel.cy, ziel: ziel.id, schatten: 1 });
      this.spaeter(TREFFER_MS.klaue, () => this.treffe(ziel, b.von, { art: 'summon', beschwoerung: b }));
    }
  }

  // ---------------- Ein Spielschritt (dt in Sekunden) ----------------
  tick(dt) {
    if (this.phase !== 'spiel') return;
    dt = Math.min(dt, 0.1);
    this.zeit += dt;
    if (!this.training) this.rampe += dt;

    if (!this.training && this.zeit >= this.naechsterSpawn) {
      // mit der Zeit kommen pro Spawn immer mehr Gegner auf einmal
      const anzahl = 1 + Math.floor(this.zeit / Math.max(10, this.werte.gruppeAlle));
      for (let i = 0; i < anzahl; i++) this.spawnen();
      this.naechsterSpawn = this.zeit + this.spawnAbstand();
    }

    // verzögerte Treffer ausführen
    const faellig = this.verzoegert.filter(v => v.t <= this.zeit);
    this.verzoegert = this.verzoegert.filter(v => v.t > this.zeit);
    for (const v of faellig) v.fn();
    if (this.phase !== 'spiel') return;

    if (this.aura && this.zeit - this.aura.start > AURA_DAUER) this.aura = null;

    // Ladungen: ist der Countdown seit dem letzten Schuss abgelaufen, sind alle wieder voll
    for (const c of this.chars) {
      if (c.ladungen < c.d.maxLadungen && this.zeit >= c.bereit) c.ladungen = c.d.maxLadungen;
    }

    // Regeneration: 10 s ohne Schaden (und seit der letzten Heilung) → ein Leben zurück
    for (const c of this.teilnehmer()) {
      if (c.leben >= LEBEN || this.zeit < c.gelaehmt) continue;
      if (this.zeit - Math.max(c.getroffenUm, c.geheiltUm) >= REGENERATION) {
        c.leben++;
        c.geheiltUm = this.zeit;
      }
    }

    for (const w of [...this.wizards]) {
      if (!this.lebt(w)) continue;
      if (w.dom && this.zeit > w.dom.bis) w.dom = null;
      // im Training und unter Beguiling Magic wirken sie nichts von selbst
      if (!w.dom && !this.training) {
        if (this.bezaubert(w)) this.verbrauchteFaehigkeiten(w);
        else this.faehigkeiten(w, dt);
      }
      if (!this.lebt(w)) continue;

      const angelockt = !w.dom && this.aura && Math.hypot(w.x - this.aura.x, w.y - this.aura.y) < AURA_RADIUS;
      if (angelockt && w.bezaubert !== this.aura.id) {   // jeden Gegner pro Aura nur einmal zählen
        w.bezaubert = this.aura.id;
        this.aura.von.stat.bezaubert++;
      }
      if (w.dom) {
        if (this.zeit >= w.dom.naechster) {
          w.dom.naechster = this.zeit + DOMINATE_TAKT;
          this.dominierterAngriff(w);
        }
      } else if (angelockt) {
        const k = 1 - Math.pow(0.97, dt * 60); // 3 % des Abstands pro 1/60 s
        w.x += (this.aura.x - w.x) * k;
        w.y += (this.aura.y - w.y) * k;
      } else if (w.s !== 'zombie' && !this.training) {
        this.bewegeZumSpieler(w, dt);
        if (!this.lebt(w)) continue;
      }
      w.y = Math.min(w.y, LEISTE_Y - R * 0.6); // nie hinter die Leiste
      w.phase += 3 * dt;
      w.cy = w.y + Math.sin(w.phase) * 15;
    }

    for (const b of [...this.beschwoerungen]) {
      if (this.zeit > b.bis) {
        this.ereignis({ a: 'beschwoerung', x: b.x, y: b.y });
        this.beschwoerungen.splice(this.beschwoerungen.indexOf(b), 1);
        continue;
      }
      this.beschwoerung(b, dt);
      b.phase += 5 * dt;
    }
  }

  // ---------------- Zustand für alle (kompakt) ----------------
  // w: [id, schule (0–7, Zombie = 100 + Bild), x, y, Spiegelbilder, Ward, Haste, dominiert, Ansage, Farbe]
  // c: [Leben, betäubt noch, Abklingzeit noch, Ladungen, Flurry noch, Spezial noch, Kills, gerade getroffen]
  zustand() {
    const z = this.zeit, r = (v) => Math.round(v);
    const zustand = {
      ph: this.phase, tr: this.training ? 1 : 0, tp: this.tempoProzent(), zeit: z, besiegt: this.besiegt, belegung: this.belegung,
      w: this.wizards.map(w => [w.id, w.s === 'zombie' ? 100 + w.bild : SCHULEN.indexOf(w.s), r(w.x), r(w.cy),
        w.spiegel || 0, w.ward ? 1 : 0, w.hast ? 1 : 0, w.dom ? 1 : 0,
        w.ansage && w.ansage.bis > z ? w.ansage.text : 0, w.ansage && w.ansage.bis > z ? w.ansage.farbe : 0]),
      b: this.beschwoerungen.map(b => [b.id, b.bild, r(b.x), r(b.y + Math.sin(b.phase) * 8)]),
      au: this.aura ? [r(this.aura.x), r(this.aura.y), z - this.aura.start] : 0,
      c: this.chars.map(c => [c.leben, Math.max(0, c.gelaehmt - z), Math.max(0, c.bereit - z), c.ladungen,
        Math.max(0, c.flurry - z), Math.max(0, c.spBereit - z), c.kills, z - c.getroffenUm < 0.3 ? 1 : 0, z - c.geheiltUm < 0.3 ? 1 : 0]),
      rl: this.phase === 'ende' ? this.rangliste() : 0,
      e: this.ereignisse
    };
    this.ereignisse = [];
    return zustand;
  }

  // Rangliste für den Endbildschirm und den Chat
  rangliste() {
    const statistik = (c) => ({
      aden: [['Enemies Incinerated', c.stat.verbrannt], ['Biggest Fireball', c.stat.groessterFeuerball]],
      aurelius: [['Best Summon', c.stat.besterSummon], ['Monster Kills', c.stat.monsterKills]],
      enobaria: [['Wizards Dominated', c.stat.dominiert], ['Best Puppet', c.stat.bestePuppe]],
      stratos: [['Enemies Charmed', c.stat.bezaubert], ['Abilities Countered', c.stat.gekontert]],
      yazzi: [['Flurry Kills', c.stat.flurryKills], ['Best Flurry', c.stat.besterFlurry]]
    }[c.d.id] || []);
    return {
      wizards: this.besiegtWizards,
      zombies: this.besiegtZombies,
      spieler: this.teilnehmer()
        .map(c => ({ id: c.d.id, charakter: c.d.name, spieler: this.belegung[c.d.id].name, kills: c.kills, statistik: statistik(c) }))
        .sort((a, b) => b.kills - a.kills)
    };
  }
}
