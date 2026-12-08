// =====================================================================
// Shiny's Red Wizard Hunt – Anzeige
// Läuft bei ALLEN (GM und Spielern). Zeichnet den Zustand, den der GM
// schickt, spielt die Animationen ab und meldet Klicks an den GM.
// =====================================================================
import { W, H, R, LEISTE_Y, SCHULEN, ZOMBIE_NAMEN, SUMMON_NAMEN, CHARAKTERE, AURA_RADIUS, AURA_DAUER, slotMitte }
  from './spiel.js';

// Breite der JB2A-Videos (für die Skalierung der zentrierten Effekte)
const FX_GROESSE = { 'haste': 200, 'arcane-ward': 400, 'misty-step': 400, 'animate-dead': 400,
  'foresight': 300, 'bild-zerplatzt': 400, 'herz': 400 };

// Alle Animationen – werden einmal komplett in den Speicher geladen (Blob-URLs),
// damit sie im Spiel ohne Netzwerk-Wartezeit starten
const ALLE_FX = ['animate-dead', 'arcane-ward', 'bild-zerplatzt', 'charm-kreis', 'dominate', 'energy-strands',
  'eldritch-15ft', 'eldritch-30ft', 'faust1', 'faust2', 'feuerball', 'flurry1', 'flurry2', 'feuerball-flug-15ft', 'feuerball-flug-30ft',
  'feuerstrahl-15ft', 'foresight', 'frost-15ft', 'frost-30ft', 'haste', 'herz', 'misty-step', 'rapier1', 'rapier2',
  'rapier3', 'schattenklaue', 'spott'];
// Sounds (PSFX – Peri's Sound Effects). start = ab welcher Sekunde, damit der lauteste Moment
// mit dem Treffer zusammenfällt; spaeter = so viele Sekunden verzögert abspielen
const TOENE = {
  schwert: { dateien: ['schwert1', 'schwert2', 'schwert3'], start: 0.73 },
  faust: { dateien: ['faust1', 'faust2'] },
  spott: { dateien: ['spott'], start: 1.14 },
  eldritch: { dateien: ['eldritch1', 'eldritch2', 'eldritch3'], start: 1.25 },
  frost: { dateien: ['frost'], start: 0.95 },
  feuerstrahl: { dateien: ['feuerstrahl'] },
  feuerball: { dateien: ['feuerball'] },
  feuerballFlug: { dateien: ['feuerball-flug'], start: 1.4 },
  klaue: { dateien: ['klaue1', 'klaue2'], spaeter: 0.23 },
  schattenklaue: { dateien: ['schattenklaue'], start: 0.77 },
  beschwoerung: { dateien: ['beschwoerung'] },
  aura: { dateien: ['aura'] },
  dominate: { dateien: ['dominate'] },
  flurry: { dateien: ['flurry'] },
  'misty-step': { dateien: ['misty-step'] },
  'arcane-ward': { dateien: ['arcane-ward'] },
  foresight: { dateien: ['foresight'] },
  haste: { dateien: ['haste'] },
  'animate-dead': { dateien: ['animate-dead'] },
  'bild-zerplatzt': { dateien: ['bild-zerplatzt'] },
  herz: { dateien: ['herz'] }
};
const ALLE_TOENE = [...new Set(Object.values(TOENE).flatMap(t => t.dateien))];
const tonUrls = new Map();    // name -> blob:-URL
let tonLaden = null;
function ladeAlleToene(pfad) {
  tonLaden ??= Promise.all(ALLE_TOENE.map(async (name) => {
    try { tonUrls.set(name, URL.createObjectURL(await (await fetch(pfad + 'sfx/' + name + '.ogg')).blob())); }
    catch (e) { console.warn("Shiny's Red Wizard Hunt | Sound nicht geladen:", name, e); }
  }));
  return tonLaden;
}

const blobUrls = new Map();   // name -> blob:-URL (bleibt für die ganze Sitzung)
let ladeVorgang = null;
function ladeAlleVideos(pfad, fortschritt) {
  if (!ladeVorgang) {
    let fertig = 0;
    ladeVorgang = Promise.all(ALLE_FX.map(async (name) => {
      try {
        const antwort = await fetch(pfad + 'fx/' + name + '.webm');
        blobUrls.set(name, URL.createObjectURL(await antwort.blob()));
      } catch (e) { console.warn("Shiny's Red Wizard Hunt | Animation nicht geladen:", name, e); }
      fertig++;
      ladeVorgang.fortschritt?.(fertig, ALLE_FX.length);
    }));
  }
  ladeVorgang.fortschritt = fortschritt;
  return ladeVorgang;
}

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z]));
const zeitText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Anzeige {
  /**
   * @param {HTMLElement} wurzel  Container im Fenster
   * @param {object} o  { pfad, istGM, userId, sende(typ, daten) }
   */
  constructor(wurzel, o) {
    Object.assign(this, o);
    this.wurzel = wurzel;
    wurzel.classList.add('rwh-wurzel');
    const add = [['abjuration', 'Abjurer'], ['conjuration', 'Conjurer'], ['divination', 'Diviner'], ['enchantment', 'Enchanter'],
      ['evocation', 'Evoker'], ['illusion', 'Illusionist'], ['necromancy', 'Necromancer'], ['transmutation', 'Transmuter'], ['zombie', 'Zombie']]
      .map(([s, n]) => `<button type="button" data-aktion="add" data-schule="${s}"><i class="fa-solid fa-plus"></i> ${n}</button>`).join('');
    wurzel.innerHTML = `<canvas class="rwh-canvas"></canvas><div class="rwh-overlay"></div>
      <div class="rwh-gm-leiste" hidden>
        <div class="rwh-gm-zeile">
          <span class="rwh-gm-titel"></span>
          <span class="rwh-gm-tempo">
            <button type="button" data-aktion="tempo" data-d="-0.1" title="Langsamer (−10 %)"><i class="fa-solid fa-backward"></i></button>
            <b class="rwh-tempo-wert"></b>
            <button type="button" data-aktion="tempo" data-d="0.1" title="Schneller (+10 %)"><i class="fa-solid fa-forward"></i></button>
          </span>
          <button type="button" data-aktion="lobby"><i class="fa-solid fa-door-open"></i> Zurück zur Lobby</button>
        </div>
        <div class="rwh-gm-zeile">${add}</div>
      </div>
      <div class="rwh-ton">
        <button type="button" class="rwh-ton-knopf" title="Stumm schalten"><i class="fa-solid fa-volume-high"></i></button>
        <input type="range" min="0" max="100" step="5" title="Lautstärke">
      </div>
      <div class="rwh-ping" hidden title="Verzögerung (Hin und zurück) zwischen dir und jedem Spieler"></div>`;
    this.gmLeiste = wurzel.querySelector('.rwh-gm-leiste');
    this.gmLeiste.addEventListener('click', e => this.overlayKlick(e));

    // Lautstärkeregler im Spiel (gilt nur für diesen Spieler)
    this.tonRegler = wurzel.querySelector('.rwh-ton input');
    this.tonKnopf = wurzel.querySelector('.rwh-ton-knopf');
    this.vorStumm = 50;
    this.setzeLaut(this.lautstaerke?.() ?? 50);
    this.tonRegler.addEventListener('input', () => this.setzeLaut(+this.tonRegler.value));
    this.tonRegler.addEventListener('change', () => { this.speichereLaut?.(this.laut); this.ton('eldritch'); });
    this.tonKnopf.addEventListener('click', () => {
      if (this.laut > 0) { this.vorStumm = this.laut; this.setzeLaut(0); }
      else this.setzeLaut(this.vorStumm || 50);
      this.speichereLaut?.(this.laut);
    });
    this.cv = wurzel.querySelector('canvas');
    this.ctx = this.cv.getContext('2d');
    this.overlay = wurzel.querySelector('.rwh-overlay');

    // Bilder
    const bild = (p) => { const i = new Image(); i.src = this.pfad + 'img/' + p + '.png'; return i; };
    this.schulBilder = SCHULEN.map(s => bild(s));
    this.zombieBilder = ZOMBIE_NAMEN.map(n => bild('zombies/' + n));
    this.summonBilder = SUMMON_NAMEN.map(n => bild('summons/' + n));
    this.charBilder = CHARAKTERE.map(d => bild('chars/' + d.id));
    if (this.hintergrund) { this.hgBild = new Image(); this.hgBild.src = this.hintergrund; } // aus den Modul-Einstellungen

    // Animationen vorladen, danach pro Animation zwei Video-Elemente "vorwärmen"
    this.pool = new Map();   // name -> freie, schon geladene Video-Elemente
    this.geladen = blobUrls.size >= ALLE_FX.length ? ALLE_FX.length : 0;
    this.sende('ladestand', { n: this.geladen, gesamt: ALLE_FX.length });
    ladeAlleVideos(this.pfad, (n) => {
      this.geladen = n;
      this.ladeAnzeige();
      if (n % 4 === 0) this.sende('ladestand', { n, gesamt: ALLE_FX.length }); // nicht jede Datei einzeln melden
    }).then(() => {
      if (!this.laeuft) return;
      this.geladen = ALLE_FX.length;
      this.ladeAnzeige();
      this.sende('ladestand', { n: ALLE_FX.length, gesamt: ALLE_FX.length });
      for (const name of ALLE_FX) for (let i = 0; i < 2; i++) this.gibZurueck(name, this.video(name, false));
    });

    ladeAlleToene(this.pfad);

    // Dauerschleifen
    this.charmKreis = this.video('charm-kreis', true);
    this.herz = this.video('herz', true);
    this.dominateVideo = this.video('dominate', true);

    // Farben und Schrift aus dem aktuellen Foundry-Design übernehmen (mit Rückfallwerten)
    const css = getComputedStyle(document.body);
    const fv = (name, standard) => css.getPropertyValue(name).trim() || standard;
    this.design = {
      flaeche: fv('--color-cool-5', '#0b0a13'),             // Hintergrund der Foundry-Buttons
      rand: fv('--color-warm-2', '#c9593f'),                // Rahmen der Foundry-Buttons
      hervorhebung: fv('--color-border-highlight', '#ff6400'),
      leuchten: fv('--color-shadow-highlight', '#ee9b3a'),
      text: fv('--color-text-primary', '#efe6d8'),
      text2: fv('--color-text-secondary', '#e7d1b1'),
      schrift: fv('--font-body', 'sans-serif')
    };

    // Fadenkreuz als echter Mauszeiger (SVG in der Akzentfarbe des Foundry-Designs) – folgt der Maus ohne Verzögerung
    const farbe = this.design.leuchten.replace('#', '%23');
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'><g fill='none' stroke-width='2'>`
      + `<g stroke='black' stroke-opacity='0.6' stroke-width='4'><circle cx='20' cy='20' r='12'/><path d='M20 2v9M20 29v9M2 20h9M29 20h9'/></g>`
      + `<g stroke='${farbe}'><circle cx='20' cy='20' r='12'/><path d='M20 2v9M20 29v9M2 20h9M29 20h9'/></g></g></svg>`;
    this.fadenkreuz = `url("data:image/svg+xml;utf8,${svg}") 20 20, crosshair`;

    this.z = null;                // letzter Zustand vom GM
    this.empfangen = 0;           // wann er ankam (performance.now)
    this.wiz = new Map();         // id -> angezeigter Wizard (weich interpoliert)
    this.besch = new Map();
    this.animationen = [];
    this.blitz = [0, 0, 0, 0, 0]; // rotes Aufblitzen der Charaktere bis Zeitpunkt
    this.heilung = [0, 0, 0, 0, 0]; // grünes Aufleuchten bei Regeneration
    this.overlaySchluessel = '';
    this.maus = null;

    // Eingaben
    this.cv.addEventListener('pointerdown', e => this.klick(e));
    this.cv.addEventListener('pointermove', e => { this.maus = this.logisch(e); });
    this.cv.addEventListener('pointerleave', () => { this.maus = null; });
    this.cv.addEventListener('contextmenu', e => e.preventDefault());
    this.overlay.addEventListener('click', e => this.overlayKlick(e));

    this.beobachter = new ResizeObserver(() => this.groesse());
    this.beobachter.observe(wurzel);
    this.groesse();

    this.laeuft = true;
    this.letzterFrame = performance.now();
    const schleife = (t) => { if (!this.laeuft) return; this.zeichne(t); requestAnimationFrame(schleife); };
    requestAnimationFrame(schleife);
  }

  zerstoeren() {
    this.laeuft = false;
    this.beobachter.disconnect();
    for (const v of [this.charmKreis, this.herz, this.dominateVideo, ...this.animationen.map(a => a.v)]) v.pause();
    this.pool.clear();
  }

  video(name, loop) {
    const v = document.createElement('video');
    v.src = blobUrls.get(name) ?? (this.pfad + 'fx/' + name + '.webm'); // aus dem Speicher, sonst aus dem Netz
    v.muted = true; v.playsInline = true; v.loop = loop; v.preload = 'auto';
    if (loop) v.play().catch(() => {});
    else v.load();
    return v;
  }

  // Lautstärke setzen (Regler, Stumm-Knopf oder Foundry-Einstellungen)
  setzeLaut(wert) {
    this.laut = Math.max(0, Math.min(100, Number(wert) || 0));
    this.tonRegler.value = this.laut;
    const icon = this.laut === 0 ? 'fa-volume-xmark' : this.laut < 50 ? 'fa-volume-low' : 'fa-volume-high';
    this.tonKnopf.innerHTML = `<i class="fa-solid ${icon}"></i>`;
    this.tonKnopf.title = this.laut === 0 ? 'Ton an' : 'Stumm schalten';
  }

  // Einen Sound abspielen (Lautstärke vom Regler des Spielers)
  ton(art) {
    const t = TOENE[art];
    const laut = this.laut / 100;
    if (!t || laut === 0) return;
    const name = t.dateien[Math.floor(Math.random() * t.dateien.length)];
    const abspielen = () => {
      const a = new Audio(tonUrls.get(name) ?? (this.pfad + 'sfx/' + name + '.ogg'));
      a.volume = laut;
      a.currentTime = t.start || 0;
      a.play().catch(() => {});
    };
    if (t.spaeter) setTimeout(abspielen, t.spaeter * 1000); else abspielen();
  }

  // Freies Video-Element aus dem Pool nehmen (oder ein neues erzeugen)
  nimmVideo(name) {
    const frei = this.pool.get(name);
    return frei?.length ? frei.pop() : this.video(name, false);
  }

  gibZurueck(name, v) {
    v.pause();
    if (!v.src.startsWith('blob:')) return; // nur vorgeladene wiederverwenden
    const liste = this.pool.get(name) ?? [];
    if (liste.length < 4) liste.push(v);
    this.pool.set(name, liste);
  }

  // Ping zu jedem Spieler (nur der GM sieht das): grün < 100 ms, gelb < 250 ms, rot darüber
  pingAnzeige(pg) {
    const el = this.wurzel.querySelector('.rwh-ping');
    const liste = Object.values(pg || {}).sort((a, b) => a.name.localeCompare(b.name));
    const html = liste.map(p => {
      const farbe = p.ms === null ? '#888' : p.ms < 100 ? '#5fd35f' : p.ms < 250 ? '#e8c547' : '#ff4a4a';
      return `<span><span class="rwh-farbe" style="color:${farbe};background:${farbe}"></span>${esc(p.name)} <b>${p.ms === null ? 'keine Antwort' : p.ms + ' ms'}</b></span>`;
    }).join('');
    if (html === this.pingHtml) return;
    this.pingHtml = html;
    el.innerHTML = html;
    el.hidden = !html;
  }

  // Ladefortschritt in der Lobby anzeigen
  // Spieler: nur der eigene Fortschritt, solange geladen wird. GM: Stand aller Spieler.
  ladeAnzeige() {
    const el = this.overlay.querySelector('.rwh-laden');
    if (!el) return;
    if (this.istGM && this.z?.ls) {
      const teile = Object.values(this.z.ls).map(l =>
        `${esc(l.name)} ${l.n >= l.gesamt ? '<i class="fa-solid fa-check"></i>' : `${l.n}/${l.gesamt}`}`);
      const alle = Object.values(this.z.ls).every(l => l.n >= l.gesamt);
      el.innerHTML = `${alle ? '<i class="fa-solid fa-circle-check"></i> Alle Animationen geladen' : 'Animationen werden geladen'}: ${teile.join(' · ')}`;
      return;
    }
    el.textContent = this.geladen >= ALLE_FX.length ? '' : `Animationen werden geladen … ${this.geladen}/${ALLE_FX.length}`;
  }

  // ---------------- Größe & Koordinaten ----------------
  groesse() {
    const r = this.wurzel.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.cv.width = Math.max(1, Math.round(r.width * this.dpr));
    this.cv.height = Math.max(1, Math.round(r.height * this.dpr));
    this.skala = Math.min(r.width / W, r.height / H);
    this.offX = (r.width - W * this.skala) / 2;
    this.offY = (r.height - H * this.skala) / 2;
  }

  logisch(e) {
    const r = this.cv.getBoundingClientRect();
    return { x: (e.clientX - r.left - this.offX) / this.skala, y: (e.clientY - r.top - this.offY) / this.skala };
  }

  meinIndex() {
    if (!this.z) return -1;
    return CHARAKTERE.findIndex(d => this.z.belegung[d.id]?.userId === this.userId);
  }

  klick(e) {
    if (!this.z || this.z.ph !== 'spiel' || this.meinIndex() === -1) return;
    if (e.button !== 0 && e.button !== 2) return;
    const p = this.logisch(e);
    this.sende('eingabe', { typ: e.button === 2 ? 'rechts' : 'links', x: Math.round(p.x), y: Math.round(p.y) });
  }

  // ---------------- Neuer Zustand vom GM ----------------
  aktualisiere(z) {
    const neuePhase = !this.z || this.z.ph !== z.ph;
    this.z = z;
    this.empfangen = performance.now();
    if (neuePhase && z.ph !== 'spiel') { this.wiz.clear(); this.besch.clear(); }

    const ids = new Set();
    for (const a of z.w) {
      const [id, s, x, y, spiegel, ward, hast, dom, text, farbe] = a;
      ids.add(id);
      let w = this.wiz.get(id);
      if (!w) { w = { x, y }; this.wiz.set(id, w); }
      Object.assign(w, { id, s, tx: x, ty: y, spiegel, ward, hast, dom, text, farbe });
    }
    for (const id of [...this.wiz.keys()]) if (!ids.has(id)) this.wiz.delete(id);

    const bIds = new Set();
    for (const [id, bild, x, y] of z.b) {
      bIds.add(id);
      let b = this.besch.get(id);
      if (!b) { b = { x, y }; this.besch.set(id, b); }
      Object.assign(b, { bild, tx: x, ty: y });
    }
    for (const id of [...this.besch.keys()]) if (!bIds.has(id)) this.besch.delete(id);

    z.c.forEach((c, i) => {
      if (c[7]) this.blitz[i] = performance.now() + 300;
      if (c[8]) this.heilung[i] = performance.now() + 600;
    });
    if (this.istGM) this.gmLeiste.querySelector('.rwh-tempo-wert').textContent = `Tempo ${z.tp} %`;
    if (this.istGM) this.pingAnzeige(z.pg);
    for (const e of z.e || []) this.spieleEreignis(e);
    this.overlayAktualisieren();
  }

  // ---------------- Animationen ----------------
  spiele(name, o) {
    const v = this.nimmVideo(name);
    v.currentTime = o.start || 0;
    v.playbackRate = o.tempo || 1;
    v.play().catch(() => {});
    // t0 = Startzeitpunkt: kommt das Video verspätet in Gang, springt es an die richtige Stelle
    this.animationen.push({ v, name, winkel: 0, sx: 1, sy: 1, ende: 99, start: 0, tempo: 1, ...o, t0: performance.now(), synchron: false });
  }

  spieleEreignis(e) {
    const drehung = (Math.random() - 0.5) * 0.8;
    const n = (k) => 1 + Math.floor(Math.random() * k);
    // passender Sound zum Ereignis
    if (e.a === 'ton') this.ton(e.n);
    else if (e.a === 'fx') this.ton(e.n);
    else if (e.a === 'klaue') this.ton(e.schatten ? 'schattenklaue' : 'klaue');
    else this.ton(e.a);
    switch (e.a) {
      case 'schwert': {
        const nr = n(3);
        this.spiele('rapier' + nr, { x: e.x, y: e.y, ziel: e.ziel, ax: 470, ay: 330, sx: 0.75, sy: 0.75, winkel: drehung,
          start: 0.6, ende: nr === 3 ? 1.55 : 1.45, tempo: 1.6 });
        break;
      }
      case 'faust':
        if (e.fl) {   // während Flurry of Blows: Schlaghagel-Animation
          const nr = n(2);
          this.spiele('flurry' + nr, { x: e.x, y: e.y, ziel: e.ziel, ax: 500, ay: 300, sx: 0.85, sy: 0.85, winkel: drehung,
            start: 0.5, ende: nr === 1 ? 1.15 : 1.6 });
        } else {
          this.spiele('faust' + n(2), { x: e.x, y: e.y, ziel: e.ziel, ax: 520, ay: 300, sx: 0.9, sy: 0.9, winkel: drehung, start: 0.3, tempo: 1.4 });
        }
        break;
      case 'spott':
        this.spiele('spott', { x: e.x, y: e.y, ziel: e.ziel, ax: 300, ay: 300, sx: 0.5, sy: 0.5, ende: 1.6, tempo: 1.3 });
        break;
      case 'feuerballFlug': {                     // Feuerball fliegt vom Charakter zum Ziel
        const s = slotMitte(e.von), ox = s.x, oy = s.y - 40;
        const lang = Math.hypot(e.x - ox, e.y - oy) > 800;
        this.spiele('feuerball-flug' + (lang ? '-30ft' : '-15ft'), { x: ox, y: oy, zx: e.x, zy: e.y, strahl: true,
          ax: 200, ay: 200, sy: 0.6, strecke: lang ? 1200 : 600, start: 1.4, ende: 2.3 });
        break;
      }
      case 'eldritch':
      case 'frost': {
        const s = slotMitte(e.von), ox = s.x, oy = s.y - 40;
        const lang = Math.hypot(e.x - ox, e.y - oy) > 800;
        const a = { x: ox, y: oy, zx: e.x, zy: e.y, ziel: e.ziel, strahl: true, ax: 200, ay: 200, sy: 0.5, strecke: lang ? 1200 : 600 };
        if (e.a === 'eldritch') Object.assign(a, { start: 1.1, ende: 2.4 });
        else Object.assign(a, { start: 0.1, ende: 1.8, tempo: 1.3 });
        this.spiele(e.a + (lang ? '-30ft' : '-15ft'), a);
        break;
      }
      case 'feuerstrahl': {
        const q = this.wiz.get(e.vonId);
        this.spiele('feuerstrahl-15ft', { x: q ? q.x : e.zx, y: q ? q.y : e.zy, quelle: e.vonId, zx: e.zx, zy: e.zy, ziel: e.ziel || 0,
          strahl: true, ax: 200, ay: 200, sy: 0.5, strecke: 600, ende: 1.3 });
        break;
      }
      case 'klaue':
        this.spiele('schattenklaue', { x: e.x, y: e.y, ziel: e.ziel, ax: 190, ay: 230, sx: 0.5, sy: 0.5, ende: 1.3, tempo: 1.3,
          filter: e.schatten ? 'brightness(0.15) drop-shadow(0 0 10px #9b6bff)' : null });
        break;
      case 'beschwoerung':
        this.spiele('energy-strands', { x: e.x, y: e.y, ax: 300, ay: 270, sx: 0.45, sy: 0.45 });
        break;
      case 'feuerball':
        this.spiele('feuerball', { x: e.x, y: e.y, ax: 400, ay: 400, sx: 0.7, sy: 0.7 });
        break;
      case 'text':                                // großer Hinweis in der Mitte
        this.grosserText = { text: e.text, bis: performance.now() + 2500 };
        break;
      case 'fx': {
        const b = FX_GROESSE[e.n], k = e.g / b;
        this.spiele(e.n, { x: e.x, y: e.y, ziel: e.ziel, ax: b / 2, ay: b / 2, sx: k, sy: k, ende: e.e });
        break;
      }
    }
  }

  // ---------------- Zeichnen ----------------
  zeichne(t) {
    const dt = Math.min(0.1, (t - this.letzterFrame) / 1000);
    this.letzterFrame = t;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(this.dpr * this.skala, 0, 0, this.dpr * this.skala, this.dpr * this.offX, this.dpr * this.offY);

    // Hintergrund: eingestelltes Bild (füllt das Feld, ragt ggf. oben/unten oder seitlich über), sonst Farbverlauf
    const hg = this.hgBild;
    if (hg?.complete && hg.naturalWidth) {
      const faktor = Math.max(W / hg.naturalWidth, H / hg.naturalHeight);
      const bw = hg.naturalWidth * faktor, bh = hg.naturalHeight * faktor;
      ctx.drawImage(hg, (W - bw) / 2, (H - bh) / 2, bw, bh);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#1a0507'); g.addColorStop(0.7, '#3d0a0e'); g.addColorStop(1, '#5a1410');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    const z = this.z;
    if (!z) return;
    const seit = (performance.now() - this.empfangen) / 1000; // Sekunden seit dem letzten Zustand
    const k = Math.min(1, dt * 12);                             // weiches Nachziehen

    for (const w of this.wiz.values()) { w.x += (w.tx - w.x) * k; w.y += (w.ty - w.y) * k; }
    for (const b of this.besch.values()) { b.x += (b.tx - b.x) * k; b.y += (b.ty - b.y) * k; }

    // Charming Aura (unter den Wizards)
    let aura = null;
    if (z.au) {
      const alter = z.au[2] + seit;
      if (alter < AURA_DAUER) {
        aura = { x: z.au[0], y: z.au[1] };
        ctx.globalAlpha = 0.7 * Math.max(0, Math.min(1, alter / 0.3, (AURA_DAUER - alter) / 0.5));
        const gr = AURA_RADIUS * 2.05;
        ctx.drawImage(this.charmKreis, aura.x - gr / 2, aura.y - gr / 2, gr, gr);
        ctx.globalAlpha = 1;
      }
    }

    // Wizards
    const jetzt = performance.now() / 1000;
    for (const w of this.wiz.values()) {
      const img = w.s >= 100 ? this.zombieBilder[w.s - 100] : this.schulBilder[w.s];
      if (w.spiegel) {
        ctx.globalAlpha = 0.4;
        for (let i = 0; i < w.spiegel; i++) {
          const wk = jetzt * 2.4 + i * (Math.PI * 2 / w.spiegel);
          ctx.drawImage(img, w.x + Math.cos(wk) * 30 - R, w.y + Math.sin(wk) * 18 - R, R * 2, R * 2);
        }
        ctx.globalAlpha = 1;
      }
      if (w.dom) { ctx.shadowColor = '#b46bff'; ctx.shadowBlur = 30; }
      else if (w.text) { ctx.shadowColor = w.farbe; ctx.shadowBlur = 35; }
      else if (w.hast) { ctx.shadowColor = '#ffd36a'; ctx.shadowBlur = 18; }
      ctx.drawImage(img, w.x - R, w.y - R, R * 2, R * 2);
      ctx.shadowBlur = 0;
      if (w.ward) {
        ctx.strokeStyle = 'rgba(140, 200, 255, 0.7)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(w.x, w.y, R + 5, 0, Math.PI * 2); ctx.stroke();
      }
      if (w.dom) ctx.drawImage(this.dominateVideo, w.x - R * 2, w.y - R * 2, R * 4, R * 4);
      if (aura && !w.dom && Math.hypot(w.x - aura.x, w.y - aura.y) < AURA_RADIUS) {
        ctx.drawImage(this.herz, w.x - 32, w.y - R - 44, 64, 64);
      }
    }
    // Fähigkeitsnamen
    ctx.font = 'bold 16px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 4;
    for (const w of this.wiz.values()) {
      if (!w.text) continue;
      ctx.strokeStyle = 'rgba(20, 5, 8, 0.9)'; ctx.strokeText(w.text, w.x, w.y - R - 12);
      ctx.fillStyle = w.farbe; ctx.fillText(w.text, w.x, w.y - R - 12);
    }

    // Beschwörungen
    for (const b of this.besch.values()) {
      ctx.shadowColor = '#9b6bff'; ctx.shadowBlur = 25;
      ctx.drawImage(this.summonBilder[b.bild], b.x - R * 1.2, b.y - R * 1.2, R * 2.4, R * 2.4);
      ctx.shadowBlur = 0;
    }

    this.zeichneAnimationen();
    this.zeichneLeiste(z, seit);

    // Großer Hinweistext (z. B. Dominate Person auf einen Zombie), blendet am Ende aus
    if (this.grosserText && performance.now() < this.grosserText.bis) {
      ctx.globalAlpha = Math.min(1, (this.grosserText.bis - performance.now()) / 500);
      ctx.font = 'bold 52px sans-serif'; ctx.textAlign = 'center'; ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(20, 5, 8, 0.95)'; ctx.strokeText(this.grosserText.text, W / 2, H / 2 - 60);
      ctx.fillStyle = '#c07bff'; ctx.fillText(this.grosserText.text, W / 2, H / 2 - 60);
      ctx.globalAlpha = 1;
    }

    // Anzeige oben
    if (z.ph === 'spiel' && z.tr) {
      // Training: keine Zeit, nur Hinweis
    } else if (z.ph !== 'lobby') {
      const spielzeit = z.ph === 'spiel' ? z.zeit + seit : z.zeit;
      ctx.font = `bold 24px ${this.design.schrift}`; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(20, 5, 8, 0.9)';
      ctx.textAlign = 'left';  ctx.strokeText('Zeit ' + zeitText(spielzeit), 20, 38); ctx.fillStyle = this.design.text; ctx.fillText('Zeit ' + zeitText(spielzeit), 20, 38);
      ctx.textAlign = 'right'; ctx.strokeText('Besiegt: ' + z.besiegt, W - 20, 38);   ctx.fillText('Besiegt: ' + z.besiegt, W - 20, 38);
    }

    // Mauszeiger: während der Runde (mit eigenem Charakter, über dem Spielfeld) das Fadenkreuz, sonst normal
    const zielen = z.ph === 'spiel' && this.maus && this.meinIndex() !== -1 && this.maus.y < LEISTE_Y;
    const zeiger = zielen ? this.fadenkreuz : 'default';
    if (this.cv.style.cursor !== zeiger) this.cv.style.cursor = zeiger;
  }

  zeichneAnimationen() {
    const ctx = this.ctx;
    for (let i = this.animationen.length - 1; i >= 0; i--) {
      const a = this.animationen[i];
      // Strahlen folgen Quelle und Ziel, andere Animationen ihrem Ziel
      const ziel = a.ziel ? this.wiz.get(a.ziel) : null;
      if (a.strahl) {
        const q = a.quelle ? this.wiz.get(a.quelle) : null;
        if (q) { a.x = q.x; a.y = q.y; }
        if (ziel) { a.zx = ziel.x; a.zy = ziel.y; }
        a.sx = Math.hypot(a.zx - a.x, a.zy - a.y) / a.strecke;
        a.winkel = Math.atan2(a.zy - a.y, a.zx - a.x);
      } else if (ziel) { a.x = ziel.x; a.y = ziel.y; }

      const sollZeit = a.start + (performance.now() - a.t0) / 1000 * a.tempo; // wo das Video jetzt sein müsste
      if (a.v.ended || a.v.currentTime >= a.ende || sollZeit >= a.ende + 0.5) {
        this.gibZurueck(a.name, a.v);
        this.animationen.splice(i, 1);
        continue;
      }
      if (a.v.readyState < 2) continue;
      if (!a.synchron) {                           // einmalig: verspäteten Start aufholen
        a.synchron = true;
        if (sollZeit - a.v.currentTime > 0.08) a.v.currentTime = sollZeit;
      }
      ctx.save();
      ctx.translate(a.x, a.y); ctx.rotate(a.winkel); ctx.scale(a.sx, a.sy);
      if (a.filter) ctx.filter = a.filter;
      ctx.drawImage(a.v, -a.ax, -a.ay);
      ctx.restore();
    }
  }

  zeichneLeiste(z, seit) {
    const ctx = this.ctx, mein = this.meinIndex(), jetzt = performance.now(), f = this.design;
    CHARAKTERE.forEach((d, i) => {
      const c = z.c[i], belegt = z.belegung[d.id];
      const { x: cx } = slotMitte(i), x0 = cx - 56, y0 = LEISTE_Y + 2, bw = 112, bh = 114;
      const rest = (v) => Math.max(0, v - (z.ph === 'spiel' ? seit : 0));
      const betaeubt = rest(c[1]) > 0, flurry = rest(c[4]) > 0;

      ctx.globalAlpha = belegt || z.ph === 'lobby' ? 1 : 0.35;
      // Rahmen im Foundry-Button-Stil: dunkle Fläche, 1px Rand, 4px Ecken; eigener Charakter hervorgehoben
      ctx.fillStyle = f.flaeche;
      if (i === mein) { ctx.shadowColor = f.leuchten; ctx.shadowBlur = 10; }
      if (flurry) { ctx.shadowColor = '#5ad1ff'; ctx.shadowBlur = 18; }
      if (this.heilung[i] > jetzt) { ctx.shadowColor = '#5dff8a'; ctx.shadowBlur = 22; }
      if (this.blitz[i] > jetzt) { ctx.shadowColor = '#ff6a2a'; ctx.shadowBlur = 22; }
      ctx.beginPath(); ctx.roundRect(x0, y0, bw, bh, 4); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = flurry ? '#5ad1ff' : i === mein ? f.hervorhebung : f.rand;
      ctx.lineWidth = i === mein ? 2 : 1;
      ctx.stroke();

      // Portrait, Name, Spieler
      ctx.drawImage(this.charBilder[i], cx - 28, y0 + 6, 56, 56);
      ctx.textAlign = 'center';
      ctx.font = `bold 15px ${f.schrift}`; ctx.fillStyle = f.text;
      ctx.fillText(d.name, cx, y0 + 77);
      ctx.font = `11px ${f.schrift}`; ctx.fillStyle = f.text2; ctx.globalAlpha *= belegt ? 1 : 0.6;
      ctx.fillText(belegt ? belegt.name : 'frei', cx, y0 + 91);
      ctx.globalAlpha = belegt || z.ph === 'lobby' ? 1 : 0.35;

      // Leben / betäubt
      ctx.font = `13px ${f.schrift}`; ctx.fillStyle = '#ff4a4a';
      ctx.fillText(betaeubt ? `Unconscious ${Math.ceil(rest(c[1]))} s` : '♥'.repeat(c[0]) + '♡'.repeat(3 - c[0]), cx, y0 + 106);

      // Ladungen (Enobaria)
      if (d.maxLadungen > 1) {
        const anz = c[3];   // aktuelle Ladungen
        ctx.font = `11px ${f.schrift}`; ctx.fillStyle = d.id === 'aurelius' ? '#9fd8ff' : '#c07bff'; ctx.textAlign = 'right';
        ctx.fillText('●'.repeat(anz) + '○'.repeat(d.maxLadungen - anz), x0 + bw - 6, y0 + 16);
      }

      // Abklingzeit-Balken: unten Angriff, oben Spezial
      const anteil = Math.min(1, rest(c[2]) / d.abklingzeit);
      const anteil2 = Math.min(1, rest(c[5]) / d.spezial.abklingzeit);
      ctx.fillStyle = f.leuchten; ctx.fillRect(x0 + 3, y0 + bh - 5, (bw - 6) * anteil, 3);
      ctx.fillStyle = f.hervorhebung; ctx.fillRect(x0 + 3, y0 + 2, (bw - 6) * anteil2, 3);

      if (betaeubt) { ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'; ctx.beginPath(); ctx.roundRect(x0, y0, bw, bh, 4); ctx.fill(); }
      ctx.globalAlpha = 1;
    });
  }

  // ---------------- Lobby / Endbildschirm (HTML über dem Canvas) ----------------
  overlayAktualisieren() {
    const z = this.z;
    const schluessel = z.ph + z.tr + JSON.stringify(z.belegung) + (z.ph === 'ende' ? JSON.stringify(z.rl) : '')
      + (this.istGM && z.ph === 'lobby' ? JSON.stringify(z.ls || {}) : '');
    if (schluessel === this.overlaySchluessel) return;
    this.overlaySchluessel = schluessel;

    this.gmLeiste.hidden = !(this.istGM && z.ph === 'spiel');
    this.gmLeiste.querySelector('.rwh-gm-titel').textContent = z.tr ? 'Trainingsmodus' : '';
    this.gmLeiste.querySelector('.rwh-gm-tempo').hidden = !!z.tr;
    if (z.ph === 'spiel') { this.overlay.innerHTML = ''; this.overlay.hidden = true; return; }
    this.overlay.hidden = false;

    if (z.ph === 'lobby') {
      const karten = CHARAKTERE.map(d => {
        const b = z.belegung[d.id];
        const meins = b?.userId === this.userId;
        const klasse = meins ? 'meins' : b ? 'belegt' : 'frei';
        return `<button type="button" class="rwh-karte ${klasse}${meins ? ' active' : ''}" data-char="${d.id}" aria-pressed="${meins}" ${b && !meins ? 'disabled' : ''}>
          <img src="${this.pfad}img/chars/${d.id}.png" alt="">
          <b>${esc(d.name)}</b>
          <small>Links: ${esc(d.angriffName)}<br>Rechts: ${esc(d.spezial.name)}</small>
          <em>${b ? `<i class="rwh-farbe" style="background:${esc(b.farbe)}"></i>${esc(b.name)}` : 'frei'}</em>
        </button>`;
      }).join('');
      const anzahl = Object.keys(z.belegung).length;
      const aktionen = this.istGM
        ? `<button type="button" data-aktion="start" ${anzahl ? '' : 'disabled'}><i class="fa-solid fa-play"></i> Runde starten (${anzahl} Spieler)</button>
           <button type="button" data-aktion="training" ${anzahl ? '' : 'disabled'}><i class="fa-solid fa-bullseye"></i> Trainingsmodus</button>
           <button type="button" data-aktion="schliessen"><i class="fa-solid fa-xmark"></i> Spiel beenden</button>`
        : `<p class="rwh-hinweis">Wähle einen Charakter.</p>`;
      this.overlay.innerHTML = `<div class="rwh-panel">
        <h2>Shiny's Red Wizard Hunt</h2>
        <div class="rwh-karten">${karten}</div>
        <div class="rwh-aktionen">${aktionen}</div>
        <p class="rwh-laden"></p>
      </div>`;
      this.ladeAnzeige();
    } else if (z.ph === 'ende') {
      const rl = z.rl || { wizards: 0, zombies: 0, spieler: [] };
      const zeilen = rl.spieler.map((r, i) => `<tr>
          <td>${i + 1}.</td>
          <td><img src="${this.pfad}img/chars/${r.id}.png" alt=""> <b>${esc(r.charakter)}</b><br><small>${esc(r.spieler)}</small></td>
          <td class="rwh-zahl">${r.kills}</td>
          <td>${r.statistik.map(([name, wert]) => `${esc(name)}: <b>${wert}</b>`).join('<br>')}</td>
        </tr>`).join('');
      const aktionen = this.istGM
        ? `<button type="button" data-aktion="lobby"><i class="fa-solid fa-rotate-left"></i> Neue Runde</button>
           <button type="button" data-aktion="schliessen"><i class="fa-solid fa-xmark"></i> Spiel beenden</button>`
        : '';
      this.overlay.innerHTML = `<div class="rwh-panel">
        <h2 class="rot">Verloren!</h2>
        <p>Überlebt: ${zeitText(z.zeit)}</p>
        <div class="rwh-summen">
          <div><span>${rl.wizards}</span>Red Wizards besiegt</div>
          <div><span>${rl.zombies}</span>Zombies besiegt</div>
        </div>
        <table class="rwh-rangliste"><thead><tr><th></th><th>Charakter</th><th>Besiegt</th><th>Spezial</th></tr></thead><tbody>${zeilen}</tbody></table>
        <div class="rwh-aktionen">${aktionen}</div>
      </div>`;
    }
  }

  overlayKlick(e) {
    const karte = e.target.closest('[data-char]');
    if (karte && !karte.disabled) { this.sende('waehle', { charId: karte.dataset.char }); return; }
    const knopf = e.target.closest('[data-aktion]');
    if (knopf && !knopf.disabled) this.sende(knopf.dataset.aktion, { ...knopf.dataset });
  }
}
