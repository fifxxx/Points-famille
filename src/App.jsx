import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db, SHARED_DOC_PATH } from "./firebase";
import * as Blocs from "./blocs";

/* ---------- Données de référence ---------- */

const FAMILY = [
  { key: "papa", name: "Papa", emoji: "🦁", color: "#C98A3E" },
  { key: "maman", name: "Maman", emoji: "🦋", color: "#B5679E" },
  { key: "ezrah", name: "Ezrah", emoji: "🐯", color: "#E0752E" },
  { key: "miro", name: "Miro", emoji: "🐨", color: "#5E8FA3" },
  { key: "olive", name: "Olive", emoji: "🐰", color: "#D983A6" },
];

const GAMES = [
  { id: "yams", name: "Yams", accent: "#D4A537", accentDark: "#96741F", icon: "🎲", tagline: "Le classique des dés" },
  { id: "skyjo", name: "Skyjo", accent: "#4A7FE0", accentDark: "#2E4E93", icon: "🃏", tagline: "Le moins de points gagne" },
  { id: "skipbo", name: "Skip-Bo", accent: "#2E9E7E", accentDark: "#1D6A54", icon: "🂡", tagline: "Vide ta pioche en premier" },
  { id: "millebornes", name: "Mille Bornes", accent: "#C4432D", accentDark: "#8C2F1F", icon: "🏁", tagline: "Premier arrivé à 1000 bornes" },
  { id: "molkky", name: "Molkky", accent: "#8B5E34", accentDark: "#5C3B1E", icon: "🪵", tagline: "Premier pile à 50 points" },
  { id: "petanque", name: "Pétanque", accent: "#9C8A6B", accentDark: "#6B5B3E", icon: "⚫", tagline: "Premier à 13 points" },
  { id: "uno", name: "Uno", accent: "#E63946", accentDark: "#9C1C2B", icon: "🔄", tagline: "À toi de choisir le score à atteindre" },
];

const YAMS_CATEGORIES = [
  { key: "as", label: "As", section: "upper" },
  { key: "deux", label: "Deux", section: "upper" },
  { key: "trois", label: "Trois", section: "upper" },
  { key: "quatre", label: "Quatre", section: "upper" },
  { key: "cinq", label: "Cinq", section: "upper" },
  { key: "six", label: "Six", section: "upper" },
  { key: "brelan", label: "Brelan", section: "lower" },
  { key: "carre", label: "Carré", section: "lower" },
  { key: "full", label: "Full", section: "lower", fixed: 25 },
  { key: "petite", label: "Petite suite", section: "lower", fixed: 30 },
  { key: "grande", label: "Grande suite", section: "lower", fixed: 40 },
  { key: "yams", label: "Yams", section: "lower", fixed: 50 },
  { key: "chance", label: "Chance", section: "lower" },
];

const ROUND_CONFIG = {
  skyjo: {
    compare: "lower",
    target: 100,
    unit: "pts",
    targetHint: "La partie s'arrête dès qu'un joueur atteint 100 pts (le plus petit total gagne).",
    endWhen: (totals) => Object.values(totals).some((v) => v >= 100),
  },
  skipbo: {
    compare: "lower",
    target: null,
    unit: "cartes",
    targetHint: null,
    endWhen: null,
  },
  millebornes: {
    compare: "higher",
    target: 1000,
    unit: "bornes",
    targetHint: "Premier joueur à atteindre 1000 bornes : victoire immédiate !",
    endWhen: (totals) => Object.values(totals).some((v) => v >= 1000),
  },
  molkky: {
    compare: "higher",
    target: 50,
    unit: "pts",
    targetHint: "Premier pile à 50 points gagne. Un score qui dépasserait 50 fait retomber le total à 25.",
    // Un lancer touchant une seule quille = son numéro (1-12). Plusieurs quilles = leur nombre.
    reduce: (acc, v) => {
      const next = acc + v;
      return next > 50 ? 25 : next;
    },
    endWhen: (totals) => Object.values(totals).some((v) => v === 50),
  },
  petanque: {
    compare: "higher",
    target: 13,
    unit: "pts",
    targetHint: "Premier à 13 points gagne. Seule l'équipe qui remporte la mène marque des points (1 à 6).",
    endWhen: (totals) => Object.values(totals).some((v) => v >= 13),
  },
  uno: {
    compare: "higher",
    target: 500,
    unit: "pts",
    presets: [100, 200, 300, 500],
    targetHint: "À chaque manche, le gagnant marque les points des cartes restantes dans la main des autres (chiffres = valeur faciale, +2/Passe-tour/Inverse = 20, Joker/+4 = 50).",
    endWhen: (totals, target) => Object.values(totals).some((v) => v >= target),
  },
};

// Jeux pour lesquels on propose de choisir/tirer au sort qui commence.
const START_PICKER_GAMES = ["yams", "uno", "skyjo", "skipbo", "millebornes"];

const THEMES = {
  night: {
    key: "night",
    bgMain: "#123328",
    bgGlow1: "rgba(255,255,255,0.05)",
    bgGlow2: "rgba(255,255,255,0.04)",
    onBg: "#FFFFFF",
    onBgSoft: "rgba(255,255,255,0.65)",
    onBgFaint: "rgba(255,255,255,0.5)",
    icon: "🌙",
    toggleBg: "#0B231A",
  },
  day: {
    key: "day",
    bgMain: "#EAF2EC",
    bgGlow1: "rgba(255,255,255,0.5)",
    bgGlow2: "rgba(255,255,255,0.35)",
    onBg: "#1B4B3A",
    onBgSoft: "rgba(27,75,58,0.7)",
    onBgFaint: "rgba(27,75,58,0.55)",
    icon: "☀️",
    toggleBg: "#FFFFFF",
  },
};

const uid = () => Math.random().toString(36).slice(2, 10);
const todayLabel = (iso) =>
  new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function avatarFor(player) {
  if (player.familyKey) {
    const f = FAMILY.find((x) => x.key === player.familyKey);
    if (f) return f;
  }
  const mystery = mysteryGuest(player.name);
  if (mystery) return { name: player.name, ...mystery };
  return { name: player.name, emoji: "🎉", color: "#8A8A8A" };
}

// Prénoms d'invités qui débloquent un avatar caché.
const MYSTERY_GUESTS = {
  "pere noel": { emoji: "🎅", color: "#C4432D" },
  "mere noel": { emoji: "🤶", color: "#C4432D" },
  pirate: { emoji: "🏴‍☠️", color: "#3B4248" },
  licorne: { emoji: "🦄", color: "#B57BD0" },
  dragon: { emoji: "🐉", color: "#3F8F4F" },
  robot: { emoji: "🤖", color: "#6A7F8C" },
  fantome: { emoji: "👻", color: "#7B7F9E" },
  sorciere: { emoji: "🧙‍♀️", color: "#6B4A9C" },
  dinosaure: { emoji: "🦖", color: "#4C8A3F" },
  ninja: { emoji: "🥷", color: "#33383D" },
  sirene: { emoji: "🧜‍♀️", color: "#2B8C9C" },
  vampire: { emoji: "🧛", color: "#7A2036" },
  papi: { emoji: "👴", color: "#7C8A5C" },
  papy: { emoji: "👴", color: "#7C8A5C" },
  mamie: { emoji: "👵", color: "#A8688A" },
};
function mysteryGuest(name) {
  const key = String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  return Object.prototype.hasOwnProperty.call(MYSTERY_GUESTS, key) ? MYSTERY_GUESTS[key] : null;
}

function pickWinnerIds(totals, compare) {
  const vals = Object.values(totals);
  if (!vals.length) return [];
  const best = compare === "higher" ? Math.max(...vals) : Math.min(...vals);
  return Object.entries(totals)
    .filter(([, v]) => v === best)
    .map(([id]) => id);
}

/* ---------- Son (synthétisé, aucun fichier audio nécessaire) et vibration ---------- */

let soundEnabled = typeof window !== "undefined" ? localStorage.getItem("sound-pref") !== "off" : true;
function setSoundEnabled(v) {
  soundEnabled = v;
  try {
    localStorage.setItem("sound-pref", v ? "on" : "off");
  } catch (e) {}
}
let audioCtx = null;
function beep(freq, duration, type, gainVal, when = 0) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = gainVal;
    osc.connect(gain).connect(audioCtx.destination);
    const t0 = audioCtx.currentTime + when;
    osc.start(t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
    osc.stop(t0 + duration + 0.03);
  } catch (e) {}
}
const playPop = () => beep(660, 0.08, "triangle", 0.06);
const playRoll = () => [0, 0.07, 0.14].forEach((d, i) => beep(280 + i * 50, 0.06, "square", 0.05, d));
const playFanfare = () => [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.18, "triangle", 0.07, i * 0.12));
const playTurn = () => beep(880, 0.1, "sine", 0.05);
const playTada = () => [659, 880, 1175].forEach((f, i) => beep(f, 0.13, "triangle", 0.06, i * 0.07));
const playSecret = () => [784, 988, 1175, 1568, 1976].forEach((f, i) => beep(f, 0.14, "sine", 0.06, i * 0.08));

function vibrate(pattern = 12) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (e) {}
}

/* ---------- Moteur d'effets : particules, annonces, secousses ---------- */

const REDUCED_MOTION = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
const pick = (list) => list[Math.floor(Math.random() * list.length)];

const fx = { parts: [], wake: null };
function addParts(list) {
  if (REDUCED_MOTION) return;
  fx.parts.push(...list);
  if (fx.parts.length > 260) fx.parts.splice(0, fx.parts.length - 260);
  if (fx.wake) fx.wake();
}

// Explosion d'emojis à partir d'un point de l'écran.
function burst(x, y, emojis, count = 14, power = 8) {
  addParts(
    Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = power * (0.4 + Math.random() * 0.8);
      return { emoji: pick(emojis), x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 4, g: 0.32, rot: 0, vrot: (Math.random() - 0.5) * 0.3, size: 16 + Math.random() * 16, life: 70 };
    })
  );
}
function burstFrom(el, emojis, count, power) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, emojis, count, power);
}
// Pluie (up = false) ou envolée (up = true) d'emojis sur tout l'écran.
function rain(emojis, count = 40, up = false) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  addParts(
    Array.from({ length: count }, () => ({
      emoji: pick(emojis),
      x: Math.random() * w,
      y: up ? h + 20 + Math.random() * h * 0.6 : -20 - Math.random() * h * 0.6,
      vx: (Math.random() - 0.5) * 2,
      vy: (up ? -1 : 1) * (3.5 + Math.random() * 3.5),
      g: 0,
      rot: 0,
      vrot: up ? 0 : (Math.random() - 0.5) * 0.12,
      sway: Math.random() * 6,
      size: 22 + Math.random() * 18,
      life: 330,
    }))
  );
}
function fireworks(count = 5) {
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      burst(window.innerWidth * (0.15 + Math.random() * 0.7), window.innerHeight * (0.12 + Math.random() * 0.4), ["✨", "⭐", "🌟", "💥"], 16, 9);
      beep(180 + Math.random() * 120, 0.18, "sawtooth", 0.03);
    }, i * 320);
  }
}
function shake() {
  if (REDUCED_MOTION) return;
  const el = document.getElementById("app-stage");
  if (!el) return;
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
  setTimeout(() => el.classList.remove("shake"), 520);
}

const emojiSprites = new Map();
function emojiSprite(emoji) {
  if (!emojiSprites.has(emoji)) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const ctx = c.getContext("2d");
    ctx.font = "72px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 48, 52);
    emojiSprites.set(emoji, c);
  }
  return emojiSprites.get(emoji);
}

function FxLayer() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let raf = null;
    function resize() {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
    }
    function tick() {
      const h = window.innerHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, h);
      fx.parts = fx.parts.filter((p) => p.life > 0 && p.y < h * 1.7 && p.y > -h);
      fx.parts.forEach((p) => {
        p.vy += p.g;
        p.x += p.vx + (p.sway ? Math.sin(p.life / 14 + p.sway) * 1.3 : 0);
        p.y += p.vy;
        p.rot += p.vrot;
        p.life -= 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.life / 22);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.drawImage(emojiSprite(p.emoji), -p.size * 0.66, -p.size * 0.66, p.size * 1.33, p.size * 1.33);
        ctx.restore();
      });
      raf = fx.parts.length ? requestAnimationFrame(tick) : null;
    }
    fx.wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    resize();
    window.addEventListener("resize", resize);
    return () => {
      fx.wake = null;
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} className="fixed inset-0 pointer-events-none" style={{ zIndex: 60, width: "100%", height: "100%" }} />;
}

/* ---------- Grandes annonces façon bande dessinée ---------- */

let pushAnnounce = null;
function announce(title, sub, emoji = "✨", color = "#D4A537") {
  if (pushAnnounce) pushAnnounce({ id: uid(), title, sub, emoji, color });
}
function Announcer() {
  const [queue, setQueue] = useState([]);
  useEffect(() => {
    pushAnnounce = (a) => setQueue((q) => [...q, a].slice(0, 3));
    return () => {
      pushAnnounce = null;
    };
  }, []);
  const current = queue[0];
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => setQueue((q) => q.slice(1)), 2300);
    return () => clearTimeout(timer);
  }, [current && current.id]);
  if (!current) return null;
  return (
    <div className="fixed left-0 right-0 flex justify-center px-6 pointer-events-none" style={{ top: "47%", zIndex: 70 }} role="status">
      <div key={current.id} className="announce text-center rounded-3xl px-6 py-4 shadow-2xl" style={{ background: current.color, border: "4px solid white", maxWidth: 340 }}>
        <div className="text-5xl mb-1 wiggle">{current.emoji}</div>
        <div className="font-display text-2xl text-white" style={{ lineHeight: 1.1 }}>
          {current.title}
        </div>
        {current.sub && <div className="text-sm font-bold text-white mt-1">{current.sub}</div>}
      </div>
    </div>
  );
}

/* ---------- Secrets à découvrir (easter eggs), mémorisés sur chaque téléphone ---------- */

const SECRETS = [
  { id: "disco", icon: "🪩", name: "Soirée disco", hint: "Le trophée de l'accueil adore qu'on le chatouille." },
  { id: "critter", icon: "🐾", name: "Chasseur de bestioles", hint: "Une petite bête traverse parfois l'accueil. Sois rapide !" },
  { id: "animal", icon: "🦁", name: "Animal déchaîné", hint: "En pleine partie, tapote très vite un avatar." },
  { id: "lamp", icon: "💡", name: "Ampoule grillée", hint: "Jour, nuit, jour, nuit, jour, nuit..." },
  { id: "guest", icon: "🦄", name: "Invité mystère", hint: "Certains invités ont un avatar caché. Essaie un pirate ou une licorne." },
  { id: "shake", icon: "🌪️", name: "Dés secoués", hint: "Pourquoi appuyer sur le bouton quand on peut secouer le téléphone ?" },
  { id: "yams", icon: "🎲", name: "Cinq sur cinq", hint: "Les cinq dés ont décidé de se ressembler." },
  { id: "answer", icon: "🌌", name: "La grande réponse", hint: "Un score répond à la question sur la vie, l'univers et le reste." },
  { id: "sixseven", icon: "🤲", name: "Six Seven", hint: "Le score que tous les enfants crient en agitant les mains." },
  { id: "triple", icon: "🎰", name: "Triplé", hint: "Un score à trois chiffres, tous les mêmes." },
  { id: "fanny", icon: "🙈", name: "Fanny", hint: "À la pétanque, perdre 13 à 0 porte un prénom." },
  { id: "splash", icon: "💦", name: "Plouf", hint: "Au Molkky, vouloir trop en faire se paie cher." },
  { id: "avalanche", icon: "🌋", name: "Avalanche", hint: "Dans Blocs en folie, quatre lignes d'un seul coup." },
];
function readFound() {
  try {
    return JSON.parse(localStorage.getItem("secrets") || "[]");
  } catch (e) {
    return [];
  }
}
function foundSecret(id) {
  const found = readFound();
  if (found.includes(id)) return;
  const next = [...found, id];
  try {
    localStorage.setItem("secrets", JSON.stringify(next));
  } catch (e) {}
  window.dispatchEvent(new Event("secret-found"));
  const s = SECRETS.find((x) => x.id === id);
  setTimeout(() => {
    playSecret();
    announce("Secret trouvé !", `${s.name} (${next.length}/${SECRETS.length})`, s.icon, "#7A4FC0");
    rain(["🥚", "✨", s.icon], 26);
    if (next.length === SECRETS.length) {
      announce("Tous les secrets !", "Tu es une légende de la famille", "👑", "#D4A537");
      fireworks(9);
    }
  }, 900);
}
function useFoundSecrets() {
  const [found, setFound] = useState(readFound);
  useEffect(() => {
    const update = () => setFound(readFound());
    window.addEventListener("secret-found", update);
    return () => window.removeEventListener("secret-found", update);
  }, []);
  return found;
}

// Compte les tapotements rapides sur un même élément.
const tapLog = {};
function quickTaps(key, needed, delay = 700) {
  const now = Date.now();
  const last = tapLog[key];
  const n = last && now - last.at < delay ? last.n + 1 : 1;
  tapLog[key] = { n: n >= needed ? 0 : n, at: now };
  return n >= needed;
}

const ANIMALS = {
  papa: { cry: "Grrr !", party: () => rain(["🦁", "👑", "🍖"], 34), shake: true, notes: [[120, 0.5, "sawtooth"], [90, 0.6, "sawtooth"]] },
  maman: { cry: "Flap flap !", party: () => rain(["🦋", "🌸", "🌷"], 40, true), notes: [[880, 0.12, "sine"], [1046, 0.12, "sine"], [1318, 0.2, "sine"]] },
  ezrah: { cry: "Rooar !", party: () => rain(["🐯", "⚡", "🔥"], 38), shake: true, notes: [[180, 0.3, "sawtooth"], [130, 0.5, "sawtooth"]] },
  miro: { cry: "Miam, eucalyptus !", party: () => rain(["🐨", "🌿", "💤"], 34), notes: [[392, 0.25, "sine"], [330, 0.35, "sine"]] },
  olive: { cry: "Boing !", party: () => rain(["🐰", "🥕", "🌼"], 40, true), notes: [[523, 0.09, "triangle"], [784, 0.09, "triangle"], [1046, 0.12, "triangle"]] },
};
function animalOf(player) {
  return ANIMALS[player.familyKey] || { cry: "Youpi !", party: () => rain([avatarFor(player).emoji, "🎉", "🎈"], 36), notes: [[660, 0.1, "triangle"], [880, 0.15, "triangle"]] };
}
function playAnimal(player) {
  animalOf(player).notes.forEach(([f, d, type], i) => beep(f, d, type, 0.06, i * 0.11));
}
function tapAvatar(player, el) {
  burstFrom(el, [avatarFor(player).emoji], 3, 5);
  if (!quickTaps(`avatar-${player.id}`, 3)) return;
  const animal = animalOf(player);
  animal.party();
  playAnimal(player);
  if (animal.shake) shake();
  vibrate([30, 40, 30, 40, 80]);
  announce(animal.cry, `${player.name} se déchaîne`, avatarFor(player).emoji, avatarFor(player).color);
  foundSecret("animal");
}

// Scores qui déclenchent une surprise. Renvoie true si une surprise a eu lieu.
function numberEgg(player, value) {
  if (value === 42) {
    announce("42 !", "La réponse à la grande question", "🌌", "#3B3F8F");
    rain(["🪐", "⭐", "🐬"], 30);
    foundSecret("answer");
    return true;
  }
  if (value === 67) {
    announce("Six Seven !", `${player.name} l'a fait`, "🤲", "#E0752E");
    rain(["6️⃣", "7️⃣"], 36);
    shake();
    foundSecret("sixseven");
    return true;
  }
  if (value >= 111 && value <= 999 && value % 111 === 0) {
    announce(`${value} !`, `Triplé pour ${player.name}`, "🎰", "#C4432D");
    rain(["🍒", "🍋", "💎"], 34);
    foundSecret("triple");
    return true;
  }
  return false;
}

/* ---------- Ambiance selon la saison ---------- */

function currentSeason(now = new Date()) {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  if ((m === 12 && d === 31) || (m === 1 && d === 1)) return { key: "nouvelan", deco: "🎆", flakes: ["✨", "🎊"], message: "Bonne année !" };
  if (m === 12 || (m === 1 && d <= 6)) return { key: "noel", deco: "🎄", flakes: ["❄️"] };
  if ((m === 10 && d >= 24) || (m === 11 && d <= 2)) return { key: "halloween", deco: "🎃", flakes: ["🦇", "👻"] };
  if (m === 3 && d >= 20) return { key: "printemps", deco: "🌷", flakes: ["🌸"] };
  if (m === 4) return { key: "paques", deco: "🐣", flakes: ["🌸", "🥚"] };
  if (m === 7 || m === 8) return { key: "ete", deco: "🌞", flakes: [] };
  if (m === 9 || m === 10 || m === 11) return { key: "automne", deco: "🍂", flakes: ["🍁", "🍂"] };
  return null;
}
function SeasonLayer({ season }) {
  const flakes = useMemo(
    () =>
      season && season.flakes.length && !REDUCED_MOTION
        ? Array.from({ length: 16 }, (_, i) => ({ emoji: season.flakes[i % season.flakes.length], left: Math.random() * 100, size: 10 + Math.random() * 14, dur: 9 + Math.random() * 10, delay: -Math.random() * 18 }))
        : [],
    [season && season.key]
  );
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none" style={{ zIndex: -1 }} aria-hidden="true">
      {flakes.map((f, i) => (
        <span key={i} className="flake" style={{ left: `${f.left}%`, fontSize: f.size, animationDuration: `${f.dur}s`, animationDelay: `${f.delay}s` }}>
          {f.emoji}
        </span>
      ))}
    </div>
  );
}

/* ---------- Mode disco ---------- */

function DiscoLayer({ onEnd }) {
  useEffect(() => {
    const tune = [392, 392, 523, 392, 587, 523, 392, 392, 523, 392, 659, 587];
    for (let bar = 0; bar < 3; bar++) tune.forEach((f, i) => beep(f, 0.13, "square", 0.025, bar * 2.6 + i * 0.21));
    for (let i = 0; i < 18; i++) beep(80, 0.12, "sine", 0.12, i * 0.42);
    const timer = setTimeout(onEnd, 8000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="fixed inset-0 overflow-hidden pointer-events-none" style={{ zIndex: 40 }} aria-hidden="true">
      <div className="disco-lights" />
      <div className="disco-ball">🪩</div>
      <div className="absolute left-0 right-0 flex justify-around" style={{ bottom: 24 }}>
        {FAMILY.map((m, i) => (
          <span key={m.key} className="text-5xl dancer" style={{ animationDelay: `${i * 0.1}s` }}>
            {m.emoji}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Petite bête qui traverse l'accueil ---------- */

const CRITTERS = ["🦔", "🐿️", "🐌", "🦆", "🐢", "🦊", "🐞"];
function Critter() {
  const [critter, setCritter] = useState(null);
  useEffect(() => {
    if (REDUCED_MOTION) return undefined;
    let timer = setTimeout(function appear() {
      setCritter({ id: uid(), emoji: pick(CRITTERS), dur: 7 + Math.random() * 5 });
      timer = setTimeout(appear, 20000 + Math.random() * 15000);
    }, 6000);
    return () => clearTimeout(timer);
  }, []);
  if (!critter) return null;
  function grab(e) {
    let n = 1;
    try {
      n = Number(localStorage.getItem("critters") || 0) + 1;
      localStorage.setItem("critters", String(n));
    } catch (err) {}
    burstFrom(e.currentTarget, [critter.emoji, "⭐", "💨"], 16, 8);
    playTada();
    vibrate(20);
    announce("Attrapé !", n > 1 ? `${n} bestioles au compteur` : "Ta première bestiole", critter.emoji, "#2E9E7E");
    foundSecret("critter");
    setCritter(null);
  }
  return (
    <button key={critter.id} onClick={grab} onAnimationEnd={(e) => e.target === e.currentTarget && setCritter(null)} className="critter" style={{ animationDuration: `${critter.dur}s` }} aria-label="Attraper la petite bête">
      <span className="hop inline-block">{critter.emoji}</span>
    </button>
  );
}

/* ---------- Carnet des secrets ---------- */

function SecretsBook({ onClose }) {
  const found = useFoundSecrets();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-5" style={{ background: "rgba(8,12,10,0.65)" }} onClick={onClose}>
      <div className="pop-in rounded-3xl px-5 py-6 shadow-2xl w-full overflow-y-auto" style={{ background: "#FAF3E4", maxWidth: 420, maxHeight: "86vh" }} onClick={(e) => e.stopPropagation()}>
        <div className="font-display text-2xl text-center" style={{ color: "#22282A" }}>
          🥚 Carnet des secrets
        </div>
        <div className="text-sm text-center mb-4" style={{ color: "#5a5348" }}>
          {found.length} sur {SECRETS.length} trouvés. Les indices t'aideront pour le reste.
        </div>
        <div className="flex flex-col gap-2 mb-5">
          {SECRETS.map((s) => {
            const ok = found.includes(s.id);
            return (
              <div key={s.id} className="flex items-center gap-3 rounded-2xl px-3 py-2" style={{ background: ok ? "#7A4FC0" : "#EFE7D4" }}>
                <span className={`text-2xl ${ok ? "wiggle" : ""}`}>{ok ? s.icon : "❔"}</span>
                <div className="text-left">
                  <div className="font-bold text-sm" style={{ color: ok ? "white" : "#22282A" }}>
                    {ok ? s.name : "???"}
                  </div>
                  <div className="text-xs" style={{ color: ok ? "rgba(255,255,255,.85)" : "#5a5348" }}>
                    {s.hint}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <button onClick={onClose} className="press w-full py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#2E9E7E" }}>
          Fermer
        </button>
      </div>
    </div>
  );
}

/* ---------- Écran « Partez ! » au lancement d'une partie ---------- */

function StartSplash({ splash, onDone }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    playTurn();
    const t1 = setTimeout(() => {
      setGo(true);
      playTada();
      vibrate([20, 30, 40]);
      burst(window.innerWidth / 2, window.innerHeight / 2, [splash.icon, "⭐", "✨"], 26, 12);
    }, 750);
    const t2 = setTimeout(onDone, 1900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);
  return (
    <div onClick={onDone} className="fixed inset-0 flex flex-col items-center justify-center text-center px-6 splash" style={{ zIndex: 55, background: splash.color }}>
      <div className={`text-8xl mb-4 ${go ? "splash-go" : "wiggle"}`}>{splash.icon}</div>
      <div key={String(go)} className="font-display text-5xl text-white pop-in">
        {go ? "Partez !" : "Prêts ?"}
      </div>
      {splash.starter && (
        <div className="text-white font-bold text-lg mt-3">
          {avatarFor(splash.starter).emoji} {splash.starter.name} commence
        </div>
      )}
    </div>
  );
}

/* ---------- Chiffre animé (compte à rebours/en avant fluide) ---------- */

function useCountUp(value, duration = 500) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);
  useEffect(() => {
    const from = prevRef.current;
    const to = value;
    if (from === to) return;
    const start = performance.now();
    let raf;
    function tick(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
      else prevRef.current = to;
    }
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return display;
}

/* ---------- Synchronisation Firebase (temps réel, partagée avec toute la famille) ---------- */

const sharedDocRef = doc(db, ...SHARED_DOC_PATH);

// Firestore refuse tout champ « undefined » et bloque alors l'enregistrement :
// l'aller-retour JSON les retire avant l'envoi.
function saveShared(partial) {
  setDoc(sharedDocRef, JSON.parse(JSON.stringify(partial)), { merge: true }).catch((e) => console.error("Erreur Firebase", e));
}

/* ---------- Composant principal ---------- */

export default function App() {
  const [ready, setReady] = useState(false);
  const [firebaseError, setFirebaseError] = useState(null);
  const [view, setView] = useState("home");
  const [pendingGameId, setPendingGameId] = useState(null);
  const [activeGames, setActiveGames] = useState([]);
  const [openGameId, setOpenGameId] = useState(null);
  const [history, setHistory] = useState([]);
  const [records, setRecords] = useState({});
  const [theme, setTheme] = useState(() => THEMES[localStorage.getItem("theme-pref") || "night"]);
  const [celebration, setCelebration] = useState(null);
  const [confirmDialog, setConfirmDialog] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const [disco, setDisco] = useState(false);
  const [splash, setSplash] = useState(null);
  const season = useMemo(() => currentSeason(), []);

  useEffect(() => {
    if (ready && season && season.key === "nouvelan") fireworks(6);
  }, [ready]);

  const MAX_ACTIVE_GAMES = 3;

  useEffect(() => {
    const unsub = onSnapshot(
      sharedDocRef,
      (snap) => {
        if (snap.metadata && snap.metadata.fromCache && !snap.exists()) {
          // Hors connexion et rien en mémoire : on attend, pour ne pas écraser les parties déjà en ligne.
          setWaiting(true);
          return;
        }
        const data = snap.data() || {};
        if (data.activeGames) {
          // Nouveau format : plusieurs parties en cours.
          setActiveGames(data.activeGames);
        } else if (data.activeGame) {
          // Ancien format (une seule partie en cours) : on migre sans rien perdre.
          const migrated = [data.activeGame];
          setActiveGames(migrated);
          saveShared({ activeGames: migrated });
        } else {
          setActiveGames([]);
        }
        setHistory(data.history ?? []);
        setRecords(data.blocs ?? {});
        setReady(true);
      },
      (err) => {
        console.error(err);
        setFirebaseError(err.message || "Impossible de se connecter à Firebase.");
        setReady(true);
      }
    );
    return () => unsub();
  }, []);

  const persistActiveGames = useCallback((games) => {
    setActiveGames(games);
    saveShared({ activeGames: games });
  }, []);

  const persistHistory = useCallback((h) => {
    setHistory(h);
    saveShared({ history: h });
  }, []);

  function toggleTheme() {
    const next = theme.key === "night" ? THEMES.day : THEMES.night;
    setTheme(next);
    localStorage.setItem("theme-pref", next.key);
    vibrate(8);
    if (quickTaps("lamp", 6, 900)) {
      announce("Pouf !", "Bravo, tu as grillé l'ampoule", "💡", "#5B5F66");
      burst(window.innerWidth - 40, 40, ["💡", "💥", "✨"], 18, 9);
      beep(90, 0.4, "sawtooth", 0.06);
      foundSecret("lamp");
    }
  }

  function startSetup(gameId) {
    if (activeGames.length >= MAX_ACTIVE_GAMES) return;
    setPendingGameId(gameId);
    setView("setup");
    window.scrollTo(0, 0);
  }

  function beginGame(players, startingPlayerId, target) {
    const gameDef = GAMES.find((g) => g.id === pendingGameId);
    const startIdx = Math.max(0, players.findIndex((p) => p.id === startingPlayerId));
    const data = pendingGameId === "yams" ? { scores: {}, currentTurn: startIdx } : { rounds: [] };
    const game = {
      id: uid(),
      gameId: pendingGameId,
      gameName: gameDef.name,
      players,
      ...(startingPlayerId ? { startingPlayerId } : {}),
      ...(target ? { target } : {}),
      data,
      startedAt: new Date().toISOString(),
    };
    persistActiveGames([...activeGames, game]);
    setOpenGameId(game.id);
    setView("game");
    setSplash({ icon: gameDef.icon, color: gameDef.accentDark, starter: players.find((p) => p.id === startingPlayerId) });
    window.scrollTo(0, 0);
    if (players.some((p) => !p.familyKey && mysteryGuest(p.name))) foundSecret("guest");
  }

  function resumeActive(id) {
    setOpenGameId(id);
    setView("game");
    window.scrollTo(0, 0);
  }

  function abandonActive(id) {
    persistActiveGames(activeGames.filter((g) => g.id !== id));
  }

  function requestAbandon(g) {
    setConfirmDialog({
      title: "Abandonner cette partie ?",
      message: `${g.gameName} : ${g.players.map((p) => p.name).join(", ")}. Cette partie sera définitivement perdue.`,
      confirmLabel: "Abandonner",
      danger: true,
      onConfirm: () => abandonActive(g.id),
    });
  }

  function updateActiveGame(updatedGame) {
    persistActiveGames(activeGames.map((g) => (g.id === updatedGame.id ? updatedGame : g)));
  }

  function requestFinish(finishedGame, winnerText, finalScores, winnerIds) {
    const entry = {
      id: finishedGame.id,
      gameId: finishedGame.gameId,
      gameName: finishedGame.gameName,
      players: finishedGame.players,
      finalScores,
      winnerText,
      startedAt: finishedGame.startedAt,
      finishedAt: new Date().toISOString(),
    };
    persistHistory([entry, ...history]);
    persistActiveGames(activeGames.filter((g) => g.id !== finishedGame.id));
    const winners = finishedGame.players.filter((p) => winnerIds.includes(p.id));
    setCelebration({ winners, winnerText, finalScores, winnerIds, players: finishedGame.players, lowerWins: ROUND_CONFIG[finishedGame.gameId]?.compare === "lower" });
    if (finishedGame.gameId === "petanque" && finalScores.some((s) => s.score >= 13) && finalScores.some((s) => s.score === 0)) {
      // Après la révélation du gagnant.
      setTimeout(() => {
        announce("FANNY !", "13 à 0, quelle leçon", "🙈", "#B0568A");
        foundSecret("fanny");
      }, 7600);
    }
  }

  function closeCelebration() {
    setCelebration(null);
    setView("home");
    window.scrollTo(0, 0);
  }

  function deleteHistoryEntry(id) {
    persistHistory(history.filter((h) => h.id !== id));
  }

  function requestDeleteHistory(h) {
    setConfirmDialog({
      title: "Supprimer cette partie de l'historique ?",
      message: `${h.gameName} du ${todayLabel(h.finishedAt)}.`,
      confirmLabel: "Supprimer",
      danger: true,
      onConfirm: () => deleteHistoryEntry(h.id),
    });
  }

  const fontImport = (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;700;800&family=Nunito:wght@400;600;700;800&display=swap');
      .font-display { font-family: 'Baloo 2', cursive; }
      .font-body { font-family: 'Nunito', sans-serif; }
      body { margin: 0; }
      @keyframes floatIn { from { opacity:0; transform: translateY(14px);} to {opacity:1; transform: none;} }
      .anim-in { animation: floatIn .4s cubic-bezier(.2,.9,.3,1.2) backwards; }
      @keyframes viewIn { from { opacity:0; transform: translateY(26px) scale(.96);} to {opacity:1; transform: none;} }
      .view-in { animation: viewIn .38s cubic-bezier(.2,.9,.3,1.15) backwards; }
      .press { transition: transform .15s cubic-bezier(.34,1.56,.64,1); }
      .press:active { transform: scale(0.92); }
      @keyframes popIn { 0% { opacity:0; transform: scale(.6); } 60% { opacity:1; transform: scale(1.07); } 100% { transform: none; } }
      .pop-in { animation: popIn .38s ease-out backwards; }
      @keyframes glowRing { 0%,100% { box-shadow: 0 0 0 0 rgba(212,165,55,0.7); } 50% { box-shadow: 0 0 0 9px rgba(212,165,55,0); } }
      .glow-ring { animation: glowRing 1.8s ease-in-out infinite; }
      input[type=number]::-webkit-inner-spin-button, input[type=number]::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
      input[type=number] { -moz-appearance: textfield; }
      html, body { overflow-x: clip; }
      :root { --haut: env(safe-area-inset-top, 0px); }

      @keyframes titleWave { 0%,12%,100% { transform: none; } 6% { transform: translateY(-10px) rotate(-5deg); } }
      .title-letter { display:inline-block; animation: titleWave 5s ease-in-out infinite; }
      @keyframes trophyMove { 0%,70%,100% { transform: rotate(0); } 75% { transform: rotate(-14deg) scale(1.1); } 80% { transform: rotate(12deg) scale(1.12); } 85% { transform: rotate(-8deg) scale(1.08); } 90% { transform: rotate(5deg); } }
      .trophy { animation: trophyMove 4s ease-in-out infinite; }
      @keyframes dropIn { 0% { opacity:0; transform: translateY(-70px) rotate(calc(var(--r) * 5)); } 60% { opacity:1; transform: translateY(8px) rotate(calc(var(--r) * -1)); } 100% { transform: rotate(var(--r)); } }
      .drop-in { animation: dropIn .6s ease-out backwards; }
      @keyframes shineMove { 0%,72% { transform: translateX(-160%) skewX(-20deg); } 100% { transform: translateX(420%) skewX(-20deg); } }
      .shine::after { content:""; position:absolute; top:0; bottom:0; left:0; width:30%; background: linear-gradient(90deg, transparent, rgba(255,255,255,.35), transparent); animation: shineMove 5s ease-in-out infinite; pointer-events:none; }
      @keyframes icRoll { 0%,60%,100% { transform: none; } 80% { transform: translateY(-12px) rotate(200deg); } 92% { transform: rotate(360deg); } 99.9% { transform: rotate(360deg); } }
      .ic-roll { animation: icRoll 4s ease-in-out infinite; }
      @keyframes icFlip { 0%,60% { transform: rotateY(0); } 85%,100% { transform: rotateY(360deg); } }
      .ic-flip { animation: icFlip 4s ease-in-out infinite; }
      @keyframes icSway { 0%,100% { transform: rotate(-9deg); } 50% { transform: rotate(9deg); } }
      .ic-sway { animation: icSway 2.4s ease-in-out infinite; }
      @keyframes icDrive { 0%,55% { transform: none; } 70% { transform: translateX(-10px) skewX(8deg); } 85% { transform: translateX(150px) skewX(-14deg); } 85.1% { transform: translateX(-70px); } 100% { transform: none; } }
      .ic-drive { animation: icDrive 5s ease-in-out infinite; }
      @keyframes icTopple { 0%,55%,100% { transform: none; } 65% { transform: rotate(-12deg); } 78%,88% { transform: rotate(82deg) translateX(6px); } }
      .ic-topple { animation: icTopple 5s ease-in-out infinite; transform-origin: 80% 90%; }
      @keyframes icBowl { 0%,50%,100% { transform: none; } 62% { transform: translate(24px,-20px) rotate(90deg); } 75% { transform: translate(56px,0) rotate(200deg); } 88% { transform: translate(30px,0) rotate(90deg); } }
      .ic-bowl { animation: icBowl 4.6s ease-in-out infinite; }
      @keyframes icSpin { 0%,55% { transform: none; } 75% { transform: rotate(-380deg) scale(1.15); } 85%,100% { transform: rotate(-360deg); } }
      .ic-spin { animation: icSpin 4s ease-in-out infinite; }

      @keyframes bob { 0%,100% { transform: none; } 50% { transform: translateY(-5px) rotate(4deg); } }
      .bob { display:inline-block; animation: bob 1.7s ease-in-out infinite; }
      @keyframes wiggle { 0%,100% { transform: rotate(-8deg); } 50% { transform: rotate(8deg) scale(1.08); } }
      .wiggle { animation: wiggle .5s ease-in-out infinite; }
      @keyframes hop { 0%,100% { transform: none; } 50% { transform: translateY(-12px); } }
      .hop { animation: hop .45s ease-in-out infinite; }
      @keyframes rumble { 0%,100% { transform: none; } 25% { transform: translate(1px,-2px) rotate(-1.5deg); } 75% { transform: translate(-1px,1px) rotate(1.5deg); } }
      .rumble { animation: rumble .28s linear infinite; }
      @keyframes puff { from { opacity:.9; transform: none; } to { opacity:0; transform: translateX(-14px) scale(1.4); } }
      .puff { animation: puff .8s ease-out infinite; }
      @keyframes flame { 0%,100% { transform: scale(1) rotate(-5deg); } 50% { transform: scale(1.25,1.4) rotate(5deg); } }
      .flame { display:inline-block; animation: flame .4s ease-in-out infinite; }
      @keyframes crownDrop { 0% { opacity:0; transform: translate(-50%,-40px) rotate(-40deg); } 60% { opacity:1; transform: translate(-50%,3px) rotate(12deg); } 100% { transform: translate(-50%,0) rotate(8deg); } }
      .crown { position:absolute; left:50%; top:-17px; transform: translate(-50%,0) rotate(8deg); animation: crownDrop .6s ease-out backwards; }
      @keyframes floatUp { 0% { opacity:0; transform: translate(-50%,16px) scale(.6); } 20% { opacity:1; transform: translate(-50%,-6px) scale(1.25); } 70% { opacity:1; transform: translate(-50%,-22px); } 100% { opacity:0; transform: translate(-50%,-44px); } }
      .float-up { position:absolute; left:50%; top:-10px; animation: floatUp 1.6s ease-out both; pointer-events:none; white-space:nowrap; }
      @keyframes speech { 0% { opacity:0; transform: translate(-50%,8px) scale(.4); } 15%,75% { opacity:1; transform: translate(-50%,0); } 100% { opacity:0; transform: translate(-50%,-8px); } }
      .speech { position:absolute; left:50%; bottom:100%; animation: speech 1.5s ease-out both; pointer-events:none; white-space:nowrap; z-index:5; }
      @keyframes jump { 0%,100% { transform: none; } 30% { transform: translateY(-16px) scale(1.12,.95) rotate(-6deg); } 60% { transform: translateY(0) scale(1.1,.86); } 80% { transform: translateY(-5px); } }
      .jump { animation: jump .5s ease-out; }
      @keyframes cardLand { from { opacity:0; transform: translateY(-60px) rotate(25deg); } }
      .card-land { animation: cardLand .4s ease-in backwards; }

      @keyframes shakeStage { 0%,100% { left:0; top:0; } 15% { left:-9px; top:4px; } 30% { left:8px; top:-5px; } 45% { left:-7px; top:-3px; } 60% { left:6px; top:4px; } 80% { left:-3px; top:-2px; } }
      .shake { position:relative; animation: shakeStage .5s linear; }
      @keyframes announceIn { 0% { opacity:0; transform: scale(.2) rotate(-14deg); } 14% { opacity:1; transform: scale(1.14) rotate(4deg); } 22%,86% { opacity:1; transform: rotate(-2deg); } 100% { opacity:0; transform: translateY(-50px) scale(.8); } }
      .announce { animation: announceIn 2.3s ease-out both; }
      @keyframes splashIn { from { clip-path: circle(0% at 50% 60%); } to { clip-path: circle(120% at 50% 60%); } }
      .splash { animation: splashIn .38s ease-out; }
      @keyframes splashGo { 0% { transform: scale(.7) rotate(-20deg); } 45% { transform: scale(1.5) rotate(12deg); } 100% { transform: none; } }
      .splash-go { animation: splashGo .5s ease-out; }

      @keyframes dieIdle { from { transform: rotateX(-20deg) rotateY(0); } to { transform: rotateX(-20deg) rotateY(360deg); } }
      .die-idle { animation: dieIdle 7s linear infinite; }
      @keyframes dieThrow { 0%,100% { transform: none; } 30% { transform: translateY(-34px) scale(1.12); } 62% { transform: translateY(6px); } 80% { transform: translateY(-9px); } }
      .die-throw { animation: dieThrow .9s ease-in-out; }

      @keyframes bulb { 0%,49% { fill:#FFF3C4; } 50%,100% { fill:#A8743A; } }
      .bulb { animation: bulb 1s linear infinite; }
      .bulb-fast { animation-duration: .5s; }
      @keyframes gallop { 0%,100% { transform: rotate(-9deg); } 50% { transform: translateY(-9px) rotate(11deg); } }
      .gallop { animation: gallop .26s ease-in-out infinite; }
      @keyframes tumble { to { transform: rotate(720deg); } }
      .tumble { animation: tumble 1s ease-out; }

      @keyframes raysTurn { from { transform: rotate(0); } to { transform: rotate(360deg); } }
      .win-rays { position:absolute; width:250vmax; height:250vmax; left:calc(50% - 125vmax); top:calc(42% - 125vmax); opacity:.5; animation: raysTurn 26s linear infinite; }
      @keyframes spotSweep { from { transform: rotate(var(--a)); } to { transform: rotate(var(--b)); } }
      .spot { position:absolute; bottom:-10%; width:46vw; max-width:260px; height:125%; background: linear-gradient(to top, rgba(255,240,190,.5), rgba(255,240,190,0)); clip-path: polygon(46% 100%, 54% 100%, 100% 0, 0 0); transform-origin: 50% 100%; animation: spotSweep .8s ease-in-out infinite alternate; }
      @keyframes winFlash { from { opacity:1; } to { opacity:0; } }
      .win-flash { position:absolute; inset:0; background:white; animation: winFlash .5s ease-out both; }
      @keyframes winBoom { 0% { transform: scale(0) rotate(-200deg); } 55% { transform: scale(1.35) rotate(14deg); } 75% { transform: scale(.9) rotate(-6deg); } 100% { transform: none; } }
      .win-boom { animation: winBoom .75s ease-out backwards; }
      @keyframes crownFall { 0% { transform: translate(-50%,-70vh) rotate(-300deg); } 65% { transform: translate(-50%,0) rotate(8deg); } 80% { transform: translate(-50%,-20px) rotate(-6deg); } 100% { transform: translate(-50%,0) rotate(8deg); } }
      .win-crown { position:absolute; left:50%; top:-46px; font-size:64px; line-height:1; z-index:2; transform: translate(-50%,0) rotate(8deg); animation: crownFall .8s .65s ease-in backwards; }
      @keyframes winName { 0% { opacity:0; transform: scale(3) rotate(-4deg); } 70% { opacity:1; transform: scale(.94) rotate(-4deg); } 100% { transform: rotate(-4deg); } }
      .win-name { line-height:1.1; padding:6px 24px; margin-top:14px; border-radius:20px; border:5px solid white; transform: rotate(-4deg); animation: winName .45s .4s ease-out backwards; }
      .win-sub { margin-top:14px; text-shadow: 0 2px 8px rgba(0,0,0,.8); animation: floatIn .4s .9s ease-out backwards; }
      @keyframes winPanel { from { transform: translateY(110vh) rotate(6deg); } 70% { transform: translateY(-14px) rotate(-1deg); } to { transform: none; } }
      .win-panel { animation: winPanel .6s ease-out backwards; }

      @keyframes podium { from { height:0; } }
      .podium-rise { animation: podium .55s cubic-bezier(.2,.9,.3,1.2) backwards; }
      @keyframes dancer { 0%,100% { transform: rotate(-12deg); } 50% { transform: translateY(-16px) rotate(12deg); } }
      .dancer { display:inline-block; animation: dancer .42s ease-in-out infinite; }

      @keyframes flakeFall { from { transform: translate(0,-8vh) rotate(0); } 50% { transform: translate(24px,50vh) rotate(160deg); } to { transform: translate(-10px,108vh) rotate(320deg); } }
      .flake { position:absolute; top:0; opacity:.6; animation: flakeFall linear infinite; }
      @keyframes cross { from { transform: translateX(-60px); } to { transform: translateX(calc(100vw + 20px)); } }
      .critter { position:fixed; left:0; bottom:10px; z-index:25; font-size:38px; padding:8px; line-height:1; animation: cross linear forwards; }
      .critter .hop { transform: scaleX(-1); animation-name: hopFlip; }
      @keyframes hopFlip { 0%,100% { transform: scaleX(-1); } 50% { transform: scaleX(-1) translateY(-10px); } }

      @keyframes discoSpin { to { transform: rotate(360deg); } }
      .disco-lights { position:absolute; width:250vmax; height:250vmax; left:calc(50% - 125vmax); top:calc(50% - 125vmax); background: conic-gradient(#ff3d7f99,#ffc93d99,#3dffb099,#3da5ff99,#b03dff99,#ff3d7f99); mix-blend-mode: hard-light; animation: discoSpin 6s linear infinite, floatIn .6s; }
      @keyframes ballDrop { from { transform: translate(-50%,-220px); } to { transform: translate(-50%,0); } }
      .disco-ball { position:absolute; left:50%; top:20px; font-size:104px; line-height:1; transform: translate(-50%,0); animation: ballDrop .9s cubic-bezier(.3,1.5,.5,1) backwards; }

      @media (prefers-reduced-motion: reduce) {
        *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; }
        .announce { animation: none !important; }
      }
    `}</style>
  );

  if (!ready) {
    return (
      <div style={{ background: THEMES.night.bgMain }} className="min-h-screen flex items-center justify-center font-body">
        {fontImport}
        <div className="text-center px-8">
          <div className="text-6xl animate-bounce">🎲</div>
          {waiting && <p className="text-white font-bold mt-4">Pas de connexion. Je réessaie dès qu'internet revient...</p>}
        </div>
      </div>
    );
  }

  if (firebaseError) {
    return (
      <div style={{ background: THEMES.night.bgMain }} className="min-h-screen flex items-center justify-center font-body p-6">
        {fontImport}
        <div className="max-w-md rounded-2xl p-6 text-center" style={{ background: "#FAF3E4" }}>
          <div className="text-4xl mb-3">⚠️</div>
          <div className="font-display text-xl mb-2" style={{ color: "#22282A" }}>
            Connexion à Firebase impossible
          </div>
          <p className="text-sm" style={{ color: "#5a5348" }}>
            Vérifie la configuration dans <code>src/firebase.js</code> et les règles Firestore.
            <br />
            Détail : {firebaseError}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ background: theme.bgMain, transition: "background .3s ease", isolation: "isolate" }} className="min-h-screen font-body relative">
      {fontImport}
      <SeasonLayer season={view === "home" || view === "setup" ? season : null} />
      <SoundToggle />
      <ThemeToggle theme={theme} onToggle={toggleTheme} />
      <div
        id="app-stage"
        style={{
          backgroundImage: `radial-gradient(circle at 20% 20%, ${theme.bgGlow1} 0, transparent 40%), radial-gradient(circle at 80% 60%, ${theme.bgGlow2} 0, transparent 45%)`,
        }}
        className="min-h-screen"
      >
        <div key={view} className="view-in">
          {view === "home" && (
            <Home
              theme={theme}
              season={season}
              onDisco={() => setDisco(true)}
              records={records}
              onArcade={() => {
                setView("blocs");
                window.scrollTo(0, 0);
              }}
              activeGames={activeGames}
              maxActiveGames={MAX_ACTIVE_GAMES}
              onPick={startSetup}
              onResume={resumeActive}
              onAbandon={requestAbandon}
              onHistory={() => setView("history")}
            />
          )}
          {view === "setup" && <Setup theme={theme} gameId={pendingGameId} onCancel={() => setView("home")} onStart={beginGame} />}
          {view === "game" && activeGames.find((g) => g.id === openGameId) && (
            <GameScreen
              theme={theme}
              game={activeGames.find((g) => g.id === openGameId)}
              onUpdate={updateActiveGame}
              onRequestFinish={(winnerText, finalScores, winnerIds) =>
                requestFinish(activeGames.find((g) => g.id === openGameId), winnerText, finalScores, winnerIds)
              }
              onQuit={() => setView("home")}
            />
          )}
          {view === "blocs" && <BlocsScreen theme={theme} records={records} onRecord={(id, score) => saveShared({ blocs: { [id]: score } })} onBack={() => setView("home")} />}
          {view === "history" && <History theme={theme} history={history} onBack={() => setView("home")} onDelete={requestDeleteHistory} />}
        </div>
      </div>

      {splash && <StartSplash splash={splash} onDone={() => setSplash(null)} />}
      {disco && <DiscoLayer onEnd={() => setDisco(false)} />}
      <FxLayer />
      <Announcer />
      {celebration && <WinCelebration celebration={celebration} onClose={closeCelebration} />}
      {confirmDialog && (
        <ConfirmDialog
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          danger={confirmDialog.danger}
          onCancel={() => setConfirmDialog(null)}
          onConfirm={() => {
            confirmDialog.onConfirm();
            setConfirmDialog(null);
          }}
        />
      )}
    </div>
  );
}

/* ---------- Boîte de confirmation (actions irréversibles) ---------- */

function ConfirmDialog({ title, message, confirmLabel = "Confirmer", danger, onConfirm, onCancel }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-6" style={{ background: "rgba(8,12,10,0.6)" }} onClick={onCancel}>
      <div
        className="pop-in rounded-3xl px-6 py-6 text-center shadow-2xl w-full"
        style={{ background: "#FAF3E4", maxWidth: 360 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="text-4xl mb-2">{danger ? "⚠️" : "🤔"}</div>
        <div className="font-display text-xl mb-2" style={{ color: "#22282A" }}>
          {title}
        </div>
        {message && (
          <p className="text-sm mb-5" style={{ color: "#5a5348" }}>
            {message}
          </p>
        )}
        <div className="flex gap-3">
          <button onClick={onCancel} className="press flex-1 py-3 rounded-2xl font-bold" style={{ background: "#EFE7D4", color: "#5a5348" }}>
            Annuler
          </button>
          <button
            onClick={onConfirm}
            className="press flex-1 py-3 rounded-2xl font-display text-white"
            style={{ background: danger ? "#C4432D" : "#2E9E7E" }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Bouton jour / nuit ---------- */

function ThemeToggle({ theme, onToggle }) {
  return (
    <button
      onClick={onToggle}
      className="press fixed right-3 z-30 w-10 h-10 rounded-full flex items-center justify-center text-xl shadow-lg"
      style={{ top: "calc(8px + var(--haut))", background: theme.toggleBg, border: `2px solid ${theme.onBgFaint}` }}
      title={theme.key === "night" ? "Passer en mode jour" : "Passer en mode nuit"}
    >
      {theme.icon}
    </button>
  );
}

function SoundToggle() {
  const [on, setOn] = useState(soundEnabled);
  function toggle() {
    const next = !on;
    setOn(next);
    setSoundEnabled(next);
    if (next) playPop();
    vibrate(8);
  }
  return (
    <button
      onClick={toggle}
      className="press fixed z-30 w-10 h-10 rounded-full flex items-center justify-center text-lg shadow-lg"
      style={{ top: "calc(8px + var(--haut))", right: 60, background: "rgba(255,255,255,0.9)", border: "2px solid rgba(0,0,0,0.08)" }}
      title={on ? "Couper le son" : "Activer le son"}
    >
      {on ? "🔊" : "🔇"}
    </button>
  );
}

/* ---------- Écran d'accueil ---------- */

function BouncyTitle({ text, color }) {
  let n = 0;
  return (
    <h1 className="font-display text-4xl" style={{ letterSpacing: "0.5px", color }} aria-label={text}>
      {text.split(" ").map((word, w) => (
        <React.Fragment key={w}>
          <span className="inline-block whitespace-nowrap" aria-hidden="true">
            {word.split("").map((ch, i) => (
              <span key={i} className="title-letter" style={{ animationDelay: `${n++ * 0.07}s` }}>
                {ch}
              </span>
            ))}
          </span>{" "}
        </React.Fragment>
      ))}
    </h1>
  );
}

const ICON_MOVES = { yams: "ic-roll", skyjo: "ic-flip", skipbo: "ic-sway", millebornes: "ic-drive", molkky: "ic-topple", petanque: "ic-bowl", uno: "ic-spin" };

function Home({ theme, season, activeGames, maxActiveGames, onPick, onResume, onAbandon, onHistory, onDisco, records, onArcade }) {
  const champion = ARCADE_PLAYERS.filter((p) => records[p.id] > 0).sort((a, b) => records[b.id] - records[a.id])[0];
  const rotations = [-3, 2, -2, 3];
  const atLimit = activeGames.length >= maxActiveGames;
  const [showSecrets, setShowSecrets] = useState(false);
  const found = useFoundSecrets();

  function pokeTrophy(e) {
    burstFrom(e.currentTarget, ["⭐", "✨", "🏆"], 7, 7);
    playPop();
    vibrate(10);
    if (quickTaps("trophy", 5)) {
      onDisco();
      foundSecret("disco");
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-5 pb-16 relative" style={{ paddingTop: "calc(4rem + var(--haut))" }}>
      <div className="text-center mb-8 relative">
        <button onClick={pokeTrophy} className="press text-6xl mb-1" aria-label="Trophée">
          <span className="inline-block trophy">🏆</span>
        </button>
        <BouncyTitle text="Marque-points de la famille" color={theme.onBg} />
        <p className="mt-2 font-bold" style={{ color: theme.onBgSoft }}>
          {season ? `${season.deco} ` : ""}
          {season && season.message ? season.message : "À quoi on joue ?"}
          {season ? ` ${season.deco}` : ""}
        </p>
      </div>

      {activeGames.length > 0 && (
        <div className="flex flex-col gap-3 mb-8 relative">
          {activeGames.map((g) => {
            const def = GAMES.find((x) => x.id === g.gameId);
            return (
              <div key={g.id} className="anim-in rounded-2xl p-4" style={{ background: "#FAF3E4", borderLeft: `8px solid ${def ? def.accent : "#96741F"}` }}>
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="font-display text-xl" style={{ color: "#22282A" }}>
                    {def && def.icon} {g.gameName}
                  </div>
                  <div className="flex">
                    {g.players.map((p, i) => (
                      <span key={p.id} className="text-2xl bob" style={{ animationDelay: `${i * 0.18}s` }}>
                        {avatarFor(p).emoji}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => onResume(g.id)} className="press flex-1 px-4 py-2 rounded-xl font-bold text-white" style={{ background: "#22795F" }}>
                    Reprendre
                  </button>
                  <button onClick={() => onAbandon(g)} className="press px-3 py-2 rounded-xl font-bold" style={{ color: "#8C2F1F" }}>
                    Abandonner
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {atLimit && (
        <div className="text-center text-sm mb-4 anim-in relative" style={{ color: theme.onBgSoft }}>
          {maxActiveGames} parties en cours maximum. Termine ou abandonne une partie ci-dessus pour en commencer une nouvelle.
        </div>
      )}

      <div className="grid grid-cols-2 gap-5 relative">
        {GAMES.map((g, i) => (
          <div
            key={g.id}
            className={`drop-in ${i === GAMES.length - 1 && GAMES.length % 2 ? "col-span-2" : ""}`}
            style={{ "--r": `${rotations[i % rotations.length]}deg`, transform: "rotate(var(--r))", animationDelay: `${i * 70}ms` }}
          >
            <button
              onClick={(e) => {
                if (atLimit) return;
                burstFrom(e.currentTarget, [g.icon, "✨"], 16, 9);
                playPop();
                vibrate(12);
                onPick(g.id);
              }}
              disabled={atLimit}
              className="press shine relative overflow-hidden w-full h-full text-left rounded-2xl p-5 shadow-xl"
              style={{ background: `linear-gradient(160deg, ${g.accent}, ${g.accentDark})`, opacity: atLimit ? 0.45 : 1, cursor: atLimit ? "not-allowed" : "pointer" }}
            >
              <div className="text-4xl mb-3">
                <span className={`inline-block ${ICON_MOVES[g.id] || "ic-sway"}`} style={{ animationDelay: `${i * 0.5}s` }}>
                  {g.icon}
                </span>
              </div>
              <div className="font-display text-2xl text-white">{g.name}</div>
              <div className="text-white text-sm mt-1">{g.tagline}</div>
            </button>
          </div>
        ))}
      </div>

      <button
        onClick={(e) => {
          burstFrom(e.currentTarget, ["🧱", "⭐", "💣"], 16, 9);
          playPop();
          vibrate(12);
          onArcade();
        }}
        className="press shine relative overflow-hidden w-full text-left rounded-2xl p-5 mt-8 shadow-xl flex items-center gap-4"
        style={{ background: "#17262F", border: "3px solid #F7D154" }}
      >
        <span className="text-5xl inline-block ic-topple">🧱</span>
        <span className="flex-1 min-w-0">
          <span className="block font-display text-2xl text-white">Blocs en folie</span>
          <span className="block text-sm text-white">{champion ? `À battre : ${champion.name} ${avatarFor(champion).emoji} ${records[champion.id]}` : "Le mini-jeu à jouer seul. Qui aura le premier record ?"}</span>
        </span>
      </button>

      <div className="flex flex-col items-center gap-3 mt-10 relative">
        <button onClick={onHistory} className="press px-5 py-3 rounded-2xl font-bold" style={{ background: "#FAF3E4", color: "#22282A" }}>
          📜 Historique des parties
        </button>
        <button onClick={() => setShowSecrets(true)} className="press px-5 py-2 rounded-2xl font-bold text-sm" style={{ color: theme.onBgSoft }}>
          <span className="inline-block wiggle">🥚</span> Secrets trouvés : {found.length}/{SECRETS.length}
        </button>
      </div>

      <Critter />
      {showSecrets && <SecretsBook onClose={() => setShowSecrets(false)} />}
    </div>
  );
}

/* ---------- Écran de préparation des joueurs ---------- */

function Setup({ theme, gameId, onCancel, onStart }) {
  const gameDef = GAMES.find((g) => g.id === gameId);
  const [selected, setSelected] = useState([]);
  const [customName, setCustomName] = useState("");
  const [startingPlayerId, setStartingPlayerId] = useState(null);
  const [showWheel, setShowWheel] = useState(false);
  const [speech, setSpeech] = useState(null);
  const roundCfg = ROUND_CONFIG[gameId];
  const presets = roundCfg && roundCfg.presets;
  const [target, setTarget] = useState(presets ? roundCfg.target : null);
  const needsStartingPlayer = START_PICKER_GAMES.includes(gameId);
  const effectiveStartingId = selected.some((p) => p.id === startingPlayerId) ? startingPlayerId : null;

  function toggleFamily(member) {
    const exists = selected.find((p) => p.familyKey === member.key);
    if (exists) {
      setSelected(selected.filter((p) => p.familyKey !== member.key));
    } else {
      if (selected.length >= 5) return;
      setSelected([...selected, { id: uid(), name: member.name, familyKey: member.key }]);
      vibrate(8);
      playAnimal({ familyKey: member.key });
      setSpeech({ key: member.key, id: uid() });
    }
  }

  function addCustom() {
    const name = customName.trim();
    if (!name || selected.length >= 5) return;
    setSelected([...selected, { id: uid(), name }]);
    setCustomName("");
    vibrate(8);
    const mystery = mysteryGuest(name);
    if (mystery) {
      announce(name, "Un invité mystère arrive !", mystery.emoji, mystery.color);
      rain([mystery.emoji, "✨"], 26);
      playSecret();
    } else {
      playTada();
    }
  }

  function removeCustom(id) {
    setSelected(selected.filter((p) => p.id !== id));
  }

  const canStart = selected.length >= 2 && selected.length <= 5;

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">
      <TopBar theme={theme} onBack={onCancel} backLabel="Retour" />
      <div className="text-center mb-6 anim-in mt-2">
        <div className="text-6xl mb-1">
          <span className="inline-block wiggle">{gameDef.icon}</span>
        </div>
        <h2 className="font-display text-3xl" style={{ color: theme.onBg }}>
          {gameDef.name}
        </h2>
        <p className="mt-1" style={{ color: theme.onBgSoft }}>
          Qui joue ce soir ? (2 à 5 joueurs)
        </p>
      </div>

      <div className="rounded-2xl p-5 anim-in" style={{ background: "#FAF3E4" }}>
        <div className="font-display text-lg mb-3" style={{ color: "#22282A" }}>
          La famille
        </div>
        <div className="flex flex-wrap gap-3 mb-5">
          {FAMILY.map((m) => {
            const active = selected.some((p) => p.familyKey === m.key);
            return (
              <button
                key={m.key}
                onClick={() => toggleFamily(m)}
                className={`press relative flex flex-col items-center gap-1 px-3 py-2 rounded-2xl ${active ? "glow-ring" : ""}`}
                style={{
                  background: active ? m.color : "#EFE7D4",
                  transform: active ? "scale(1.08)" : "scale(1)",
                  boxShadow: active ? "0 4px 0 rgba(0,0,0,0.15)" : "none",
                }}
              >
                {speech && speech.key === m.key && active && (
                  <span key={speech.id} className="speech text-xs font-bold px-2 py-1 rounded-full text-white" style={{ background: "#22282A" }}>
                    {ANIMALS[m.key].cry}
                  </span>
                )}
                <span className={`text-3xl inline-block ${active ? "jump" : ""}`}>{m.emoji}</span>
                <span className="text-xs font-bold" style={{ color: active ? "white" : "#5a5348" }}>
                  {m.name}
                </span>
              </button>
            );
          })}
        </div>

        <div className="font-display text-lg mb-2" style={{ color: "#22282A" }}>
          Ajouter un invité
        </div>
        <div className="flex gap-2 mb-2">
          <input
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addCustom()}
            placeholder="Prénom de l'invité"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl outline-none"
            style={{ border: "2px solid #D8CDB2", background: "white" }}
          />
          <button onClick={addCustom} className="press px-4 py-2 rounded-xl font-bold text-white" style={{ background: "#96741F" }}>
            Ajouter
          </button>
        </div>

        {selected.filter((p) => !p.familyKey).length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {selected
              .filter((p) => !p.familyKey)
              .map((p) => (
                <span key={p.id} className="pop-in px-3 py-1 rounded-full text-sm font-bold flex items-center gap-2" style={{ background: "#EFE7D4", color: "#5a5348" }}>
                  {avatarFor(p).emoji} {p.name}
                  <button onClick={() => removeCustom(p.id)} className="press text-red-700">
                    ✕
                  </button>
                </span>
              ))}
          </div>
        )}
      </div>

      {presets && (
        <div className="rounded-2xl p-5 anim-in mt-4" style={{ background: "#FAF3E4" }}>
          <div className="font-display text-lg mb-3" style={{ color: "#22282A" }}>
            🎯 On joue en combien ?
          </div>
          <TargetPicker presets={presets} value={target} onChange={setTarget} accent={gameDef.accentDark} />
        </div>
      )}

      {needsStartingPlayer && selected.length >= 2 && (
        <div className="rounded-2xl p-5 anim-in mt-4" style={{ background: "#FAF3E4" }}>
          <div className="font-display text-lg mb-3" style={{ color: "#22282A" }}>
            Qui commence ?
          </div>
          <div className="flex flex-wrap gap-3 mb-4">
            {selected.map((p) => {
              const a = avatarFor(p);
              const active = effectiveStartingId === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => setStartingPlayerId(p.id)}
                  className={`press flex flex-col items-center gap-1 px-3 py-2 rounded-2xl ${active ? "glow-ring" : ""}`}
                  style={{ background: active ? a.color : "#EFE7D4" }}
                >
                  <span className="text-2xl">{a.emoji}</span>
                  <span className="text-xs font-bold" style={{ color: active ? "white" : "#5a5348" }}>
                    {p.name}
                  </span>
                </button>
              );
            })}
          </div>
          <button onClick={() => setShowWheel(true)} className="press w-full py-3 rounded-2xl font-display text-white" style={{ background: "#96741F" }}>
            🎡 Tirer au sort
          </button>
          {effectiveStartingId && (
            <div className="text-center text-xs mt-2" style={{ color: "#96741F" }}>
              {selected.find((p) => p.id === effectiveStartingId)?.name} commence
            </div>
          )}
        </div>
      )}

      <button
        disabled={!canStart}
        onClick={() => onStart(selected, effectiveStartingId, target)}
        className={`press w-full mt-6 py-4 rounded-2xl font-display text-xl text-white ${canStart ? "shine relative overflow-hidden" : ""}`}
        style={{ background: canStart ? gameDef.accent : "#5a5348", opacity: canStart ? 1 : 0.5 }}
      >
        {canStart ? `C'est parti ! (${selected.length} joueurs)` : "Choisissez 2 à 5 joueurs"}
      </button>

      {showWheel && (
        <WheelPicker
          players={selected}
          onPick={(id) => {
            setStartingPlayerId(id);
            setShowWheel(false);
          }}
          onClose={() => setShowWheel(false)}
        />
      )}
    </div>
  );
}

/* ---------- Tirage au sort : roue de fête foraine ou course des avatars ---------- */

// Le gagnant est toujours tiré au hasard AVANT l'animation : chacun a exactement la même chance.
function WheelStage({ players, run, onSay, onEnd }) {
  const repeats = players.length === 2 ? 3 : 2;
  const slices = Array.from({ length: players.length * repeats }, (_, i) => players[i % players.length]);
  const seg = 360 / slices.length;
  const wheelRef = useRef(null);
  const pointerRef = useRef(null);
  const rot = useRef(0);

  useEffect(() => {
    let raf;
    let last = performance.now();
    let kick = 0;
    let peg = Math.floor(rot.current / seg);
    const timers = [];

    function draw() {
      if (wheelRef.current) wheelRef.current.setAttribute("transform", `rotate(${rot.current})`);
      kick *= 0.84;
      if (pointerRef.current) pointerRef.current.style.transform = `translateX(-50%) rotate(${-kick}deg)`;
    }
    function crossPeg(strength) {
      const now = Math.floor(rot.current / seg);
      if (now === peg) return;
      peg = now;
      kick = strength;
      beep(620 + Math.random() * 120, 0.03, "square", 0.035);
      vibrate(4);
    }

    if (!run) {
      const idle = (now) => {
        rot.current += (now - last) * 0.012;
        last = now;
        peg = Math.floor(rot.current / seg);
        draw();
        raf = requestAnimationFrame(idle);
      };
      if (!REDUCED_MOTION) raf = requestAnimationFrame(idle);
      return () => cancelAnimationFrame(raf);
    }

    const winIdx = players.findIndex((p) => p.id === run.winnerId);
    const k = winIdx + players.length * Math.floor(Math.random() * repeats);
    const trick = Math.random() < 0.6;
    const base = 360 * (Math.ceil(rot.current / 360) + 6);
    const settle = base - (k + 0.25 + Math.random() * 0.5) * seg;
    const stopAt = trick ? base - (k + 1.07) * seg : settle;
    const neighbour = slices[(k + 1) % slices.length];

    function glide(from, to, ms, ease, done) {
      const t0 = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - t0) / ms);
        rot.current = from + (to - from) * ease(t);
        crossPeg(26);
        draw();
        if (t < 1) raf = requestAnimationFrame(step);
        else done();
      };
      raf = requestAnimationFrame(step);
    }

    onSay("Tourne, tourne, tourne...");
    timers.push(setTimeout(() => onSay("Suspense..."), 3200));
    glide(rot.current, stopAt, 5200, (t) => 1 - Math.pow(1 - t, 3.4), () => {
      if (!trick) {
        onEnd();
        return;
      }
      onSay(`${avatarFor(neighbour).emoji} ${neighbour.name} ?`);
      timers.push(
        setTimeout(() => {
          onSay("Oh ! Attendez...");
          glide(stopAt, settle, 900, (t) => 1 - Math.pow(1 - t, 2) * Math.cos(t * 5), onEnd);
        }, 900)
      );
    });
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
    };
  }, [run && run.id]);

  const point = (deg, r) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];
  return (
    <div className="relative mx-auto" style={{ width: 268, height: 268 }}>
      <div ref={pointerRef} className="absolute z-10" style={{ left: "50%", top: -8, transform: "translateX(-50%)", transformOrigin: "50% 6px" }}>
        <svg width="34" height="42" viewBox="0 0 34 42" aria-hidden="true">
          <path d="M17 41 L3 13 A14 14 0 1 1 31 13 Z" fill="#C4432D" stroke="white" strokeWidth="3" />
          <circle cx="17" cy="14" r="5" fill="white" />
        </svg>
      </div>
      <svg width="268" height="268" viewBox="-134 -134 268 268" aria-hidden="true">
        <circle r="132" fill="#7A2036" />
        {Array.from({ length: 20 }, (_, i) => {
          const [x, y] = point(i * 18, 124);
          return <circle key={i} cx={x} cy={y} r="5" fill="#FFE9A8" className={`bulb ${run ? "bulb-fast" : ""}`} style={{ animationDelay: i % 2 ? "0s" : run ? "-.12s" : "-.5s" }} />;
        })}
        <g ref={wheelRef}>
          {slices.map((p, i) => {
            const [x1, y1] = point(i * seg, 114);
            const [x2, y2] = point((i + 1) * seg, 114);
            return (
              <g key={i}>
                <path d={`M0 0 L${x1} ${y1} A114 114 0 0 1 ${x2} ${y2} Z`} fill={avatarFor(p).color} stroke="#FAF3E4" strokeWidth="2.5" />
                <text transform={`rotate(${(i + 0.5) * seg}) translate(0 -80)`} textAnchor="middle" dominantBaseline="central" fontSize={slices.length > 8 ? 30 : 38}>
                  {avatarFor(p).emoji}
                </text>
              </g>
            );
          })}
          {slices.map((_, i) => {
            const [x, y] = point(i * seg, 110);
            return <circle key={i} cx={x} cy={y} r="4" fill="white" />;
          })}
        </g>
        <circle r="27" fill="#FAF3E4" stroke="#7A2036" strokeWidth="4" />
      </svg>
      <div className="absolute text-3xl pointer-events-none" style={{ left: "50%", top: "50%", transform: "translate(-50%,-52%)" }}>
        <span className={`inline-block ${run ? "wiggle" : ""}`}>{run ? "😵‍💫" : "😜"}</span>
      </div>
    </div>
  );
}

// Course dessinée sur canvas : la caméra suit la tête, chaque coureur a ses péripéties.
// Le gagnant est déjà tiré au sort ; on prépare à l'avance des trajectoires qui le font arriver premier.
const RACE_MS = 7200;
const RACE_LENGTH = 2600;
const RACE_HURDLES = [0.3, 0.55, 0.78];
const RACE_CROWD = ["🐸", "🐵", "🐷", "🐔", "🦊", "🐼", "🐻", "🐙", "🦉", "🐮"];

function planRace(players, winnerId) {
  const STEP = 20;
  const n = Math.ceil(RACE_MS / STEP);
  const rival = pick(players.filter((p) => p.id !== winnerId)).id;
  const unlucky = pick(players.filter((p) => p.id !== winnerId)).id;
  return Object.fromEntries(
    players.map((p) => {
      const wins = p.id === winnerId;
      const events = [];
      if (p.id === unlucky || (wins && Math.random() < 0.45) || Math.random() < 0.2) events.push({ type: "slip", at: 1500 + Math.random() * 2600 });
      if (wins) events.push({ type: "turbo", at: 5000 + Math.random() * 700 });
      else if (Math.random() < 0.6) events.push({ type: "turbo", at: (events[0] ? events[0].at + 1300 : 1200) + Math.random() * 1000 });
      const phase = Math.random() * 6.28;
      const waves = 1.5 + Math.random() * 2;
      const path = [0];
      for (let i = 1; i <= n; i++) {
        const t = i * STEP;
        let v = Math.min(1, t / 500) * (1 + 0.35 * Math.sin((t / RACE_MS) * waves * 6.28 + phase));
        events.forEach((e) => {
          if (t < e.at) return;
          if (e.type === "slip" && t < e.at + 900) v *= 0.06;
          if (e.type === "turbo" && t < e.at + 900) v *= 2;
        });
        path.push(path[i - 1] + v);
      }
      const goal = wins ? 1 : p.id === rival ? 0.99 : 0.9 + Math.random() * 0.08;
      const k = (goal * RACE_LENGTH) / path[n];
      const at = (t) => {
        const f = Math.max(0, t / STEP);
        const i = Math.floor(f);
        if (i >= n) return path[n] * k + (f - n) * STEP * (wins ? 0.05 : 0.22);
        return (path[i] + (path[i + 1] - path[i]) * (f - i)) * k;
      };
      events.forEach((e) => (e.x = at(e.at)));
      return [p.id, { at, events }];
    })
  );
}

function RaceStage({ players, run, onSay, onEnd }) {
  const holderRef = useRef(null);
  const canvasRef = useRef(null);
  const lane = Math.min(58, 220 / players.length);
  const SKY = 84;
  const H = Math.round(SKY + lane * players.length + 10);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let W = 300;
    const resize = () => {
      W = Math.max(200, holderRef.current.clientWidth);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
    };
    resize();
    const watcher = new ResizeObserver(resize);
    watcher.observe(holderRef.current);

    const plan = run ? planRace(players, run.winnerId) : null;
    const said = new Set();
    let dust = [];
    let clock = run ? -2100 : null; // temps de course ; négatif pendant les feux
    let ended = false;
    let endedAt = 0;
    let leader = null;
    let talkAt = 0;
    let stepAt = 0;
    let light = 0;
    let last = performance.now();
    let raf;

    const once = (key, fn) => {
      if (said.has(key)) return;
      said.add(key);
      fn();
    };
    function talk(text) {
      talkAt = clock;
      onSay(text);
    }
    function puff(x, y, color, count, power = 1) {
      for (let i = 0; i < count; i++) dust.push({ x, y, vx: (-0.5 - Math.random()) * 70 * power, vy: -Math.random() * 60 * power, r: 2 + Math.random() * 4, color, life: 1 });
    }

    function runner(p, x, y, now, { speed = 1, jump = 0, slip = 0, turbo = false, happy = false, sad = false }) {
      const size = lane * 0.66;
      const leg = lane * 0.24;
      const pace = now / (turbo ? 32 : 52) + p.id.charCodeAt(0);
      const swing = speed > 0.02 && !happy ? 1 : 0;
      const hop = happy ? Math.abs(Math.sin(now / 130)) * lane * 0.3 : jump + Math.abs(Math.sin(pace)) * 3 * swing;
      ctx.fillStyle = "rgba(0,0,0,.22)";
      ctx.beginPath();
      ctx.ellipse(x, y, size * 0.42 * (1 - hop / 80), 4, 0, 0, 7);
      ctx.fill();
      ctx.save();
      ctx.translate(x, y - hop);
      if (slip > 0) {
        ctx.translate(0, -leg - size * 0.35);
        ctx.rotate(-slip * 12.56);
        ctx.translate(0, leg + size * 0.35);
      } else if (turbo) ctx.rotate(0.16);
      ctx.strokeStyle = avatarFor(p).color;
      ctx.lineWidth = Math.max(3, lane * 0.085);
      ctx.lineCap = "round";
      [0, Math.PI].forEach((o, i) => {
        const a = Math.sin(pace + o) * 0.95 * swing + (swing ? 0 : i ? 0.2 : -0.2);
        const fx = Math.sin(a) * leg * 1.25;
        const fy = -leg + Math.cos(a) * leg;
        ctx.beginPath();
        ctx.moveTo(i ? 3 : -3, -leg - 2);
        ctx.lineTo(fx, fy);
        ctx.stroke();
        ctx.fillStyle = "#FFFFFF";
        ctx.strokeStyle = "#22282A";
        ctx.save();
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(fx + 3, fy, lane * 0.11, lane * 0.065, a * 0.4, 0, 7);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = avatarFor(p).color;
      });
      const tilt = happy ? Math.sin(now / 130) * 0.25 : Math.sin(pace) * 0.09 * swing;
      ctx.translate(0, -leg - size * 0.5);
      ctx.rotate(tilt);
      drawEmoji(ctx, avatarFor(p).emoji, 0, 0, size);
      ctx.restore();
      const top = y - hop - leg - size;
      if (slip > 0) drawEmoji(ctx, "💫", x + 2, top - 1, size * 0.45);
      if (happy) drawEmoji(ctx, "👑", x, top - 1, size * 0.55);
      if (sad && Math.floor(now / 500) % 2) drawEmoji(ctx, "💧", x + size * 0.5, top + size * 0.35, size * 0.32);
    }

    function step(now) {
      const dt = Math.min(50, now - last);
      last = now;
      let pos = players.map(() => 0);
      let finale = false;
      if (run) {
        const before = clock;
        // Ralenti juste avant l'arrivée.
        finale = clock > RACE_MS - 480 && clock < RACE_MS;
        clock += dt * (finale ? 0.28 : 1);
        if (clock < 0) {
          const lit = Math.min(3, 1 + Math.floor((clock + 2100) / 700));
          if (lit !== light) {
            light = lit;
            beep(440, 0.14, "sine", 0.07);
            vibrate(10);
            onSay(["", "À vos marques...", "Prêts...", "Attention..."][lit]);
          }
        } else {
          if (before < 0) {
            beep(880, 0.4, "sine", 0.09);
            vibrate(40);
            talk("Partez !");
          }
          pos = players.map((p) => plan[p.id].at(clock));
          players.forEach((p, i) =>
            plan[p.id].events.forEach((e, j) => {
              if (clock < e.at) return;
              once(`${p.id}${j}`, () => {
                const y = SKY + lane * (i + 0.9);
                if (e.type === "slip") {
                  beep(700, 0.12, "sine", 0.06);
                  beep(300, 0.25, "sine", 0.06, 0.1);
                  puff(pos[i], y, "#F7D154", 8);
                  talk(pick([`Oh non, ${p.name} glisse !`, `Aïe, la banane pour ${p.name} !`]));
                } else {
                  [300, 500, 800].forEach((f, k) => beep(f, 0.09, "sawtooth", 0.035, k * 0.05));
                  puff(pos[i], y, "#F2716B", 10, 1.4);
                  talk(pick([`Turbo pour ${p.name} !`, `${p.name} met le feu !`]));
                }
              });
            })
          );
          const first = players[pos.indexOf(Math.max(...pos))];
          if (clock > 900 && clock < RACE_MS - 700 && first.id !== leader && clock - talkAt > 950) {
            leader = first.id;
            talk(pick([`${first.name} passe devant !`, `Et voilà ${first.name} !`, `${first.name} prend la tête !`]));
          }
          if (finale) once("photo", () => talk("Photo-finish..."));
          if (!ended && now - stepAt > (finale ? 260 : 110)) {
            stepAt = now;
            beep(finale ? 75 : 130 + Math.random() * 60, 0.04, finale ? "sine" : "square", finale ? 0.12 : 0.025);
          }
          if (clock >= RACE_MS && !ended) {
            ended = true;
            endedAt = now;
            const i = players.findIndex((p) => p.id === run.winnerId);
            puff(RACE_LENGTH, SKY + lane * (i + 0.5), "#F7D154", 16, 1.8);
            onEnd();
          }
        }
      }

      const lead = Math.min(RACE_LENGTH, Math.max(...pos));
      const anchor = W * (0.17 + 0.5 * Math.min(1, lead / 420));
      const G = anchor - 20;
      // Devant : distance réelle. Derrière : distance compressée, pour que personne ne sorte de l'image.
      const sx = (x) => (x >= lead ? anchor + (x - lead) : anchor - G * Math.tanh((lead - x) / G));
      const scroll = lead;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const sky = ctx.createLinearGradient(0, 0, 0, SKY);
      sky.addColorStop(0, "#59B4E8");
      sky.addColorStop(1, "#CDEBF5");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, SKY);
      drawEmoji(ctx, "☀️", W - 34, 24, 26);
      for (let i = 0; i < 4; i++) drawEmoji(ctx, "☁️", ((((i * 130 - scroll * 0.06 - now * 0.004) % 520) + 520) % 520) - 60, 16 + (i % 2) * 14, 24);
      [["#8FCB84", 0.14, 44, 15], ["#6DB368", 0.3, 54, 10]].forEach(([color, speed, base, amp]) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, SKY);
        for (let x = 0; x <= W; x += 8) ctx.lineTo(x, base + Math.sin((x + scroll * speed) / 46) * amp * 0.6 + Math.sin((x + scroll * speed) / 19) * 2);
        ctx.lineTo(W, SKY);
        ctx.fill();
      });
      const wild = ended || finale;
      for (let i = Math.floor((scroll * 0.7) / 27) - 1; i * 27 - scroll * 0.7 < W + 27; i++) {
        const k = ((i % 10) + 10) % 10;
        const up = Math.abs(Math.sin(now / (wild ? 90 : 210) + i * 1.7)) * (wild ? 10 : 4);
        drawEmoji(ctx, RACE_CROWD[k], i * 27 - scroll * 0.7, 63 - up, 20);
        if (k % 5 === 2) drawEmoji(ctx, wild ? "🎉" : "🚩", i * 27 - scroll * 0.7 + 12, 50 - up, 14);
      }
      ctx.fillStyle = "#FAF3E4";
      ctx.fillRect(0, SKY - 11, W, 11);
      for (let x = -(scroll % 48); x < W; x += 48) {
        ctx.fillStyle = "#C4432D";
        ctx.fillRect(x, SKY - 11, 24, 11);
      }

      players.forEach((p, i) => {
        ctx.fillStyle = i % 2 ? "#D98A5B" : "#CF7B4C";
        ctx.fillRect(0, SKY + lane * i, W, lane);
        ctx.fillStyle = "rgba(255,255,255,.75)";
        ctx.fillRect(0, SKY + lane * (i + 1) - 1, W, 2);
      });
      ctx.fillStyle = "#6DB368";
      ctx.fillRect(0, SKY + lane * players.length, W, 10);
      const trackH = lane * players.length;
      ctx.fillStyle = "rgba(255,255,255,.16)";
      for (let x = Math.floor((lead - W) / 90) * 90; x < lead + W; x += 90) ctx.fillRect(sx(x), SKY, 3, trackH);
      ctx.fillStyle = "white";
      if (lead < 500) ctx.fillRect(sx(0) + lane * 0.38, SKY, 4, trackH);
      const fx = sx(RACE_LENGTH) + lane * 0.3;
      if (fx < W + 30) {
        const s = 7;
        for (let r = 0; r * s < trackH; r++)
          for (let c = 0; c < 3; c++) {
            ctx.fillStyle = (r + c) % 2 ? "#22282A" : "white";
            ctx.fillRect(fx + c * s, SKY + r * s, s, Math.min(s, trackH - r * s));
          }
        ctx.fillStyle = "#22282A";
        ctx.fillRect(fx + 8, 22, 4, SKY - 22);
        ctx.fillStyle = "#C4432D";
        ctx.fillRect(fx - 24, 14, 70, 18);
        ctx.fillStyle = "white";
        ctx.font = "800 12px 'Baloo 2', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("ARRIVÉE", fx + 11, 24);
      }

      players.forEach((p, i) => {
        const y = SKY + lane * (i + 0.9);
        const me = plan && plan[p.id];
        let jump = 0;
        let slip = 0;
        let turbo = false;
        if (me) {
          RACE_HURDLES.forEach((f) => {
            const x = f * RACE_LENGTH;
            const d = (pos[i] - x) / (lane * 1.1);
            if (Math.abs(d) < 1) jump = Math.max(jump, (1 - d * d) * lane * 0.42);
            const hx = sx(x);
            if (hx < -10 || hx > W + 10 || lead - x > W) return;
            ctx.strokeStyle = "white";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(hx - 4, y);
            ctx.lineTo(hx - 4, y - lane * 0.28);
            ctx.lineTo(hx + 5, y - lane * 0.34);
            ctx.lineTo(hx + 5, y - 5);
            ctx.stroke();
            ctx.strokeStyle = "#C4432D";
            ctx.beginPath();
            ctx.moveTo(hx - 4, y - lane * 0.28);
            ctx.lineTo(hx + 5, y - lane * 0.34);
            ctx.stroke();
          });
          me.events.forEach((e) => {
            const since = clock - e.at;
            if (since >= 0 && since < 900) {
              if (e.type === "slip") slip = Math.max(0.001, 1 - Math.pow(1 - since / 900, 2));
              else turbo = true;
            }
            const ex = sx(e.x);
            if (since < 120 && ex < W + 20) drawEmoji(ctx, e.type === "slip" ? "🍌" : "⚡", ex + lane * 0.25, y - 5, lane * 0.34);
          });
        }
        const x = sx(pos[i]);
        if (turbo) {
          for (let k = 0; k < 3; k++) {
            ctx.globalAlpha = 0.6 - k * 0.18;
            ctx.fillStyle = "white";
            ctx.fillRect(x - lane * (0.9 + k * 0.35) - Math.random() * 8, y - lane * (0.25 + k * 0.17), lane * 0.55, 2.5);
          }
          ctx.globalAlpha = 1;
          drawEmoji(ctx, "🔥", x - lane * 0.5, y - lane * 0.24, lane * (0.36 + Math.random() * 0.1));
        }
        const moving = run && clock > 0 && !(ended && p.id === run.winnerId);
        if (moving && !slip && !jump && Math.random() < 0.3) puff(pos[i] - 8, y, "#F3DCC8", 1, 0.5);
        const over = ended && pos[i] > RACE_LENGTH + 30;
        runner(p, over ? Math.min(W - 24, x) : x, y, now, { speed: moving ? 1 : 0, jump: slip ? 0 : jump, slip, turbo, happy: ended && p.id === run.winnerId, sad: ended && p.id !== run.winnerId });
      });

      dust = dust.filter((d) => {
        d.life -= dt / 600;
        d.x += (d.vx * dt) / 1000;
        d.y += (d.vy * dt) / 1000;
        if (d.life <= 0) return false;
        ctx.globalAlpha = d.life * 0.8;
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(sx(d.x), d.y, d.r * (1.6 - d.life * 0.6), 0, 7);
        ctx.fill();
        return true;
      });
      ctx.globalAlpha = 1;

      if (run && clock < 500) {
        const lw = 126;
        ctx.globalAlpha = clock > 0 ? 1 - clock / 500 : 1;
        ctx.fillStyle = "#22282A";
        ctx.beginPath();
        ctx.roundRect(W / 2 - lw / 2, H / 2 - 24, lw, 48, 24);
        ctx.fill();
        for (let k = 0; k < 3; k++) {
          ctx.fillStyle = clock >= 0 ? "#4ED06A" : k < light ? "#F0433A" : "#4A5256";
          ctx.beginPath();
          ctx.arc(W / 2 + (k - 1) * 38, H / 2, 14, 0, 7);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (finale) {
        ctx.fillStyle = "rgba(0,0,0,.55)";
        ctx.fillRect(0, 0, W, 12);
        ctx.fillRect(0, H - 12, W, 12);
      }
      const flash = ended ? 1 - (now - endedAt) / 350 : 0;
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.9})`;
        ctx.fillRect(0, 0, W, H);
      }
      raf = requestAnimationFrame(step);
    }
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      watcher.disconnect();
    };
  }, [run && run.id]);

  return (
    <div className="flex items-center" style={{ minHeight: 268 }}>
      <div ref={holderRef} className="w-full rounded-2xl overflow-hidden" style={{ border: "4px solid #7A2036" }}>
        <canvas ref={canvasRef} className="block" style={{ width: "100%", height: H }} aria-hidden="true" />
      </div>
    </div>
  );
}

const DRAW_MODES = [
  { id: "wheel", label: "🎡 La roue", action: "Tourner la roue", intro: "Prêts à tourner ?" },
  { id: "race", label: "🏃 La course", action: "Lancer la course", intro: "À vos marques..." },
];

function WheelPicker({ players, onPick, onClose }) {
  const [mode, setMode] = useState(() => pick(DRAW_MODES));
  const [run, setRun] = useState(null);
  const [winner, setWinner] = useState(null);
  const [message, setMessage] = useState(null);
  const running = run && !winner;

  function start() {
    if (running) return;
    const chosen = pick(players);
    setWinner(null);
    if (REDUCED_MOTION) {
      setWinner(chosen);
      return;
    }
    vibrate([10, 20, 10]);
    setRun({ id: uid(), winnerId: chosen.id });
  }
  function finish() {
    const w = players.find((p) => p.id === run.winnerId);
    setWinner(w);
    playFanfare();
    vibrate([40, 50, 40, 50, 120]);
    burst(window.innerWidth / 2, window.innerHeight * 0.38, [avatarFor(w).emoji, "🎉", "⭐"], 28, 12);
    rain([avatarFor(w).emoji, "🎊"], 26);
    setTimeout(() => playAnimal(w), 650);
  }
  function changeMode(m) {
    if (running || m.id === mode.id) return;
    setMode(m);
    setRun(null);
    setWinner(null);
    setMessage(null);
    playPop();
  }

  const Stage = mode.id === "wheel" ? WheelStage : RaceStage;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(8,12,10,0.7)" }}>
      <div className="pop-in rounded-3xl px-4 py-5 text-center shadow-2xl w-full overflow-y-auto" style={{ background: "#FAF3E4", maxWidth: 390, maxHeight: "96vh" }}>
        <div className="flex gap-2 mb-4 p-1 rounded-2xl" style={{ background: "#EFE7D4" }}>
          {DRAW_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => changeMode(m)}
              disabled={running}
              className="press flex-1 py-2 rounded-xl font-bold text-sm"
              style={{ background: m.id === mode.id ? "#7A2036" : "transparent", color: m.id === mode.id ? "white" : "#5a5348", opacity: running && m.id !== mode.id ? 0.4 : 1 }}
            >
              {m.label}
            </button>
          ))}
        </div>

        <Stage key={mode.id} players={players} run={run} onSay={setMessage} onEnd={finish} />

        <div className="flex flex-col items-center justify-center my-3" style={{ minHeight: 64 }} role="status">
          {winner ? (
            <div className="pop-in flex items-center gap-3">
              <span className="text-5xl dancer">{avatarFor(winner).emoji}</span>
              <span className="font-display text-2xl text-left" style={{ color: "#22282A", lineHeight: 1.1 }}>
                {winner.name}
                <br />
                commence !
              </span>
            </div>
          ) : (
            <div key={message || "intro"} className="pop-in font-display text-xl" style={{ color: "#22282A" }}>
              {(running && message) || mode.intro}
            </div>
          )}
        </div>

        {winner ? (
          <button onClick={() => onPick(winner.id)} className="press shine relative overflow-hidden w-full py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#22795F" }}>
            C'est bon pour {winner.name}
          </button>
        ) : (
          <button onClick={start} disabled={running} className="press w-full py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#7A2036", opacity: running ? 0.45 : 1 }}>
            {mode.action}
          </button>
        )}
        <button onClick={onClose} className="press w-full pt-3 pb-1 font-bold text-sm" style={{ color: "#5a5348" }}>
          Annuler
        </button>
      </div>
    </div>
  );
}

/* ---------- Score objectif réglable (Uno) ---------- */

function TargetPicker({ presets, value, onChange, accent }) {
  const [custom, setCustom] = useState(presets.includes(value) ? "" : String(value));
  function type(raw) {
    const text = raw.replace(/\D/g, "").slice(0, 4);
    setCustom(text);
    if (Number(text) > 0) onChange(Number(text));
  }
  return (
    <div className="flex flex-wrap gap-2 justify-center">
      {presets.map((n) => {
        const active = value === n && custom === "";
        return (
          <button
            key={n}
            onClick={() => {
              setCustom("");
              onChange(n);
              playPop();
              vibrate(8);
            }}
            className="press px-4 py-2 rounded-2xl font-display text-lg"
            style={{ background: active ? accent : "#EFE7D4", color: active ? "white" : "#5a5348" }}
          >
            {n}
          </button>
        );
      })}
      <input
        inputMode="numeric"
        value={custom}
        onChange={(e) => type(e.target.value)}
        placeholder="Autre"
        aria-label="Autre score objectif"
        className="px-3 py-2 rounded-2xl font-display text-lg text-center outline-none"
        style={{ width: 92, background: "white", border: `2px solid ${custom !== "" ? accent : "#D8CDB2"}`, color: "#22282A" }}
      />
    </div>
  );
}

function TargetDialog({ presets, current, players, totals, accent, onApply, onClose }) {
  const [value, setValue] = useState(current);
  const top = Math.max(...players.map((p) => totals[p.id]));
  const reached = players.filter((p) => totals[p.id] === top && top >= value);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-5" style={{ background: "rgba(8,12,10,0.65)" }} onClick={onClose}>
      <div className="pop-in rounded-3xl px-5 py-6 text-center shadow-2xl w-full" style={{ background: "#FAF3E4", maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
        <div className="text-5xl mb-1">
          <span className="inline-block wiggle">🎯</span>
        </div>
        <div className="font-display text-2xl mb-4" style={{ color: "#22282A" }}>
          On joue en combien ?
        </div>
        <TargetPicker presets={presets} value={value} onChange={setValue} accent={accent} />
        <p className="text-sm font-bold my-4" style={{ color: reached.length ? "#8C2F1F" : "#5a5348", minHeight: 40 }}>
          {reached.length ? `${reached.map((p) => p.name).join(" et ")} a déjà ${top} points : la partie se terminera tout de suite.` : `Le premier à ${value} points gagne.`}
        </p>
        <div className="flex gap-3">
          <button onClick={onClose} className="press flex-1 py-3 rounded-2xl font-bold" style={{ background: "#EFE7D4", color: "#5a5348" }}>
            Annuler
          </button>
          <button onClick={() => onApply(value)} className="press flex-1 py-3 rounded-2xl font-display text-white" style={{ background: reached.length ? "#C4432D" : "#22795F" }}>
            {reached.length ? "Terminer" : "Valider"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Changer l'ordre des joueurs en cours de partie ---------- */

const ORDER_ROW = 62;
function OrderDialog({ players, currentId, onApply, onClose }) {
  const [order, setOrder] = useState(() => players.map((p) => p.id));
  const [drag, setDrag] = useState(null);
  const [mixing, setMixing] = useState(false);
  const mixTimer = useRef(null);
  useEffect(() => () => clearInterval(mixTimer.current), []);
  const changed = order.some((id, i) => id !== players[i].id);

  function moveTo(id, index) {
    const to = Math.max(0, Math.min(order.length - 1, index));
    if (order.indexOf(id) === to) return;
    const next = order.filter((x) => x !== id);
    next.splice(to, 0, id);
    setOrder(next);
    beep(520 + to * 70, 0.05, "triangle", 0.05);
    vibrate(8);
  }
  function grab(e, id) {
    if (mixing || drag) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, pointer: e.pointerId, startY: e.clientY, top: order.indexOf(id) * ORDER_ROW, dy: 0 });
  }
  function slide(e) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const max = (order.length - 1) * ORDER_ROW;
    const top = Math.max(-14, Math.min(max + 14, drag.top + e.clientY - drag.startY));
    setDrag({ ...drag, dy: top - drag.top });
    moveTo(drag.id, Math.round(top / ORDER_ROW));
  }
  function drop(e) {
    if (drag && e.pointerId === drag.pointer) setDrag(null);
  }
  function mix() {
    if (mixing) return;
    const shuffled = () => {
      const list = players.map((p) => p.id);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return list;
    };
    if (REDUCED_MOTION) {
      setOrder(shuffled());
      return;
    }
    let left = 6;
    setMixing(true);
    mixTimer.current = setInterval(() => {
      setOrder(shuffled());
      beep(320 + left * 60, 0.05, "square", 0.04);
      vibrate(6);
      left -= 1;
      if (left === 0) {
        clearInterval(mixTimer.current);
        setMixing(false);
        playTada();
      }
    }, 190);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-5" style={{ background: "rgba(8,12,10,0.65)" }} onClick={onClose}>
      <div className="pop-in rounded-3xl px-5 py-6 text-center shadow-2xl w-full overflow-y-auto" style={{ background: "#FAF3E4", maxWidth: 380, maxHeight: "94vh" }} onClick={(e) => e.stopPropagation()}>
        <div className="font-display text-2xl" style={{ color: "#22282A" }}>
          Ordre des joueurs
        </div>
        <p className="text-sm mb-4" style={{ color: "#5a5348" }}>
          Fais glisser les joueurs ou utilise les flèches. Les scores ne bougent pas.
        </p>

        <div className="relative mb-3" style={{ height: order.length * ORDER_ROW - 8 }}>
          {players.map((p) => {
            const a = avatarFor(p);
            const index = order.indexOf(p.id);
            const held = drag && drag.id === p.id;
            const arrow = "press w-10 h-10 rounded-full font-bold text-lg";
            return (
              <div
                key={p.id}
                data-player={p.name}
                data-index={index}
                onPointerDown={(e) => grab(e, p.id)}
                onPointerMove={slide}
                onPointerUp={drop}
                onPointerCancel={drop}
                className="absolute left-0 right-0 flex items-center gap-2 rounded-2xl pl-3 pr-2 select-none"
                style={{
                  height: ORDER_ROW - 8,
                  top: held ? drag.top + drag.dy : index * ORDER_ROW,
                  transition: held ? "none" : "top .25s cubic-bezier(.3,1.3,.5,1)",
                  transform: held ? "scale(1.04) rotate(-1.5deg)" : "none",
                  boxShadow: held ? "0 10px 22px rgba(0,0,0,.35)" : "none",
                  zIndex: held ? 5 : 1,
                  background: "#EFE7D4",
                  borderLeft: `8px solid ${a.color}`,
                  touchAction: "none",
                  cursor: held ? "grabbing" : "grab",
                }}
              >
                <span className="font-display text-lg" style={{ color: "#5a5348", width: 16 }}>
                  {index + 1}
                </span>
                <span className={`text-3xl inline-block ${held ? "wiggle" : ""}`}>{a.emoji}</span>
                <span className="flex-1 min-w-0 text-left">
                  <span className="block font-bold truncate" style={{ color: "#22282A" }}>
                    {p.name}
                  </span>
                  {p.id === currentId && (
                    <span className="block text-xs font-bold" style={{ color: "#7A5C12" }}>
                      C'est son tour
                    </span>
                  )}
                </span>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={() => moveTo(p.id, index - 1)} disabled={index === 0 || mixing} className={arrow} style={{ background: "white", color: "#22282A", opacity: index === 0 ? 0.35 : 1 }} aria-label={`Monter ${p.name}`}>
                  ↑
                </button>
                <button onPointerDown={(e) => e.stopPropagation()} onClick={() => moveTo(p.id, index + 1)} disabled={index === order.length - 1 || mixing} className={arrow} style={{ background: "white", color: "#22282A", opacity: index === order.length - 1 ? 0.35 : 1 }} aria-label={`Descendre ${p.name}`}>
                  ↓
                </button>
              </div>
            );
          })}
        </div>

        <button onClick={mix} disabled={mixing} className="press w-full py-2 mb-4 rounded-2xl font-bold" style={{ color: "#7A2036" }}>
          🎲 Mélanger au hasard
        </button>
        <div className="flex gap-3">
          <button onClick={onClose} className="press flex-1 py-3 rounded-2xl font-bold" style={{ background: "#EFE7D4", color: "#5a5348" }}>
            Annuler
          </button>
          <button onClick={() => (changed ? onApply(order) : onClose())} disabled={mixing} className="press flex-1 py-3 rounded-2xl font-display text-white" style={{ background: "#22795F" }}>
            Valider
          </button>
        </div>
      </div>
    </div>
  );
}

// Applique le nouvel ordre à la partie telle qu'elle est maintenant (les scores sont rangés par joueur, pas par position).
function reorderGame(game, order) {
  const players = order.map((id) => game.players.find((p) => p.id === id)).filter(Boolean);
  if (players.length !== game.players.length) return game;
  const next = { ...game, players };
  if (game.gameId === "yams") {
    const current = game.players[game.data.currentTurn ?? 0] || game.players[0];
    next.data = { ...game.data, currentTurn: players.findIndex((p) => p.id === current.id) };
  }
  return next;
}
function announceOrder(game) {
  announce("Nouvel ordre !", game.players.map((p) => avatarFor(p).emoji).join(" → "), "🔀", "#7A2036");
  playTada();
}

/* ---------- Écran de jeu (routeur) ---------- */

function GameScreen({ theme, game, onUpdate, onRequestFinish, onQuit }) {
  if (game.gameId === "yams") {
    return <YamsBoard theme={theme} game={game} onUpdate={onUpdate} onRequestFinish={onRequestFinish} onQuit={onQuit} />;
  }
  return <RoundsBoard theme={theme} game={game} onUpdate={onUpdate} onRequestFinish={onRequestFinish} onQuit={onQuit} />;
}

function Header({ theme, game, onQuit }) {
  const gameDef = GAMES.find((g) => g.id === game.gameId);
  return <TopBar theme={theme} onBack={onQuit} backLabel="Accueil" title={game.gameName} icon={gameDef.icon} sticky />;
}

/* ---------- Barre supérieure réutilisable (bouton retour, toujours accessible) ---------- */

function TopBar({ theme, onBack, backLabel = "Retour", title, icon, sticky }) {
  return (
    <div
      className={sticky ? "sticky top-0 z-20" : ""}
      style={
        sticky
          ? {
              paddingTop: "var(--haut)",
              background: theme.key === "night" ? "rgba(18,51,40,0.78)" : "rgba(234,242,236,0.85)",
              backdropFilter: "blur(8px)",
              WebkitBackdropFilter: "blur(8px)",
              borderBottom: `1px solid ${theme.onBgFaint}22`,
            }
          : { paddingTop: "var(--haut)" }
      }
    >
      <div className={`max-w-4xl mx-auto px-4 flex items-center justify-between ${sticky ? "py-3" : "pt-6 pb-2"}`}>
        <button onClick={onBack} className="press font-bold" style={{ color: theme.onBgSoft }}>
          <span aria-hidden="true">←</span> {backLabel}
        </button>
        {title && (
          <div className="font-display text-lg flex items-center gap-1 whitespace-nowrap" style={{ color: theme.onBg }}>
            {icon && <span className="inline-block ic-sway">{icon}</span>} {title}
          </div>
        )}
        <div style={{ width: 92 }} />
      </div>
    </div>
  );
}

function PlayerChip({ theme, player, leader, gain, lively }) {
  const a = avatarFor(player);
  return (
    <div className="flex flex-col items-center gap-1" onClick={(e) => tapAvatar(player, e.currentTarget)}>
      <div className="relative">
        <div className={`w-11 h-11 rounded-full flex items-center justify-center text-2xl shrink-0 ${lively ? "glow-ring" : ""}`} style={{ background: a.color }}>
          <span className={leader || lively ? "bob" : ""}>{a.emoji}</span>
        </div>
        {leader && <span className="crown text-lg">👑</span>}
        {gain && (
          <span key={gain.id} className="float-up font-display text-lg px-2 rounded-full text-white" style={{ background: "#22282A" }}>
            {gain.value > 0 ? `+${gain.value}` : gain.value}
          </span>
        )}
      </div>
      <div className="text-xs font-bold truncate text-center" style={{ color: theme.onBgSoft, maxWidth: 64 }}>
        {player.name}
      </div>
    </div>
  );
}

/* ---------- Plateau Yams ---------- */

function YamsBoard({ theme, game, onUpdate, onRequestFinish, onQuit }) {
  const { players } = game;
  const scores = game.data.scores;
  const [showDice, setShowDice] = useState(false);
  const [showOrder, setShowOrder] = useState(false);
  const currentTurn = game.data.currentTurn ?? 0;
  const currentPlayer = players[currentTurn] || players[0];
  const focusEmptyRef = useRef({});
  const autoTurnAt = useRef(0);

  function setScore(playerId, catKey, value) {
    const next = {
      ...game,
      data: {
        ...game.data,
        scores: {
          ...scores,
          [playerId]: { ...(scores[playerId] || {}), [catKey]: value === "" ? undefined : Number(value) },
        },
      },
    };
    onUpdate(next);
  }

  function setTurn(idx) {
    onUpdate({ ...game, data: { ...game.data, currentTurn: idx } });
    vibrate(10);
    playTurn();
  }
  function nextTurn() {
    // Si le tour vient de passer tout seul en quittant la case, on n'avance pas deux fois.
    if (Date.now() - autoTurnAt.current < 700) return;
    setTurn((currentTurn + 1) % players.length);
  }

  // Petites réactions quand une case vient d'être remplie.
  function reactToScore(player, catKey, value, el) {
    const cat = YAMS_CATEGORIES.find((c) => c.key === catKey);
    const upper = upperSum(player.id);
    if (value === 0) {
      announce("Barré !", "Ça ira mieux au prochain tour", "🙃", "#5B5F66");
      beep(196, 0.25, "sawtooth", 0.04);
      return;
    }
    burstFrom(el, ["⭐", avatarFor(player).emoji], 9, 6);
    playTada();
    if (catKey === "yams" && value >= 50) {
      announce("YAMS !", `${player.name} est en feu`, "🤩", "#C4432D");
      rain(["🎲", "⭐", "💰"], 46);
      shake();
    } else if (cat.section === "upper" && upper >= 63 && upper - value < 63) {
      announce("Bonus !", `35 points de plus pour ${player.name}`, "🎁", "#2E9E7E");
      rain(["🎁", "⭐"], 30);
    } else if (!numberEgg(player, value)) {
      numberEgg(player, total(player.id));
    }
  }

  // Mémorise si la case était vide au moment où on la touche, pour ne faire
  // avancer le tour que lorsqu'un score est réellement rempli (pas une correction).
  function handleFocusCell(playerId, catKey) {
    focusEmptyRef.current[`${playerId}-${catKey}`] = (scores[playerId] || {})[catKey] === undefined;
  }
  function handleBlurCell(playerId, catKey, el) {
    const key = `${playerId}-${catKey}`;
    const wasEmpty = focusEmptyRef.current[key];
    const nowValue = (scores[playerId] || {})[catKey];
    delete focusEmptyRef.current[key];
    if (wasEmpty && nowValue !== undefined) reactToScore(players.find((p) => p.id === playerId), catKey, nowValue, el);
    if (wasEmpty && nowValue !== undefined && playerId === currentPlayer.id && players.length > 1) {
      setTurn((currentTurn + 1) % players.length);
      autoTurnAt.current = Date.now();
    }
  }

  function upperSum(pid) {
    return YAMS_CATEGORIES.filter((c) => c.section === "upper").reduce((s, c) => s + (Number((scores[pid] || {})[c.key]) || 0), 0);
  }
  function lowerSum(pid) {
    return YAMS_CATEGORIES.filter((c) => c.section === "lower").reduce((s, c) => s + (Number((scores[pid] || {})[c.key]) || 0), 0);
  }
  function bonus(pid) {
    return upperSum(pid) >= 63 ? 35 : 0;
  }
  function total(pid) {
    return upperSum(pid) + bonus(pid) + lowerSum(pid);
  }

  function colBg(p, idx) {
    if (p.id === currentPlayer.id) return "rgba(212,165,55,0.24)";
    return idx % 2 ? "#F3ECDA" : "transparent";
  }

  function handleFinish() {
    const totals = Object.fromEntries(players.map((p) => [p.id, total(p.id)]));
    const finalScores = players.map((p) => ({ playerId: p.id, name: p.name, score: totals[p.id] }));
    const winnerIds = pickWinnerIds(totals, "higher");
    const winnerNames = finalScores.filter((s) => winnerIds.includes(s.playerId)).map((s) => s.name);
    onRequestFinish(`${winnerNames.join(" et ")} 🏆 (${totals[winnerIds[0]]} pts)`, finalScores, winnerIds);
  }

  return (
    <div className="pb-32">
      <Header theme={theme} game={game} onQuit={onQuit} />
      <div className="max-w-4xl mx-auto px-4 mt-4">
        {players.length > 1 && (
          <div className="flex items-center justify-center gap-3 mb-4">
            <div key={currentPlayer.id} className="pop-in flex items-center gap-2 px-4 py-2 rounded-2xl shadow-lg" style={{ background: avatarFor(currentPlayer).color }}>
              <span className="text-3xl bob">{avatarFor(currentPlayer).emoji}</span>
              <span className="font-display text-white text-base">Au tour de {currentPlayer.name}</span>
            </div>
            <button onClick={nextTurn} className="press px-3 py-2 rounded-xl font-bold text-sm" style={{ background: "#EFE7D4", color: "#5a5348" }}>
              Suivant →
            </button>
          </div>
        )}

        <div className="rounded-2xl overflow-hidden anim-in" style={{ background: "#FAF3E4", border: "3px solid #D4A537" }}>
          <div className="grid" style={{ gridTemplateColumns: players.length > 3 ? `80px repeat(${players.length}, minmax(0,1fr))` : `1fr repeat(${players.length}, minmax(64px,1fr))` }}>
            <div className="flex items-center justify-center p-1">
              <button onClick={() => setShowOrder(true)} className="press px-2 py-2 rounded-xl font-bold text-xs" style={{ background: "#EFE7D4", color: "#5a5348" }} aria-label="Changer l'ordre des joueurs">
                <span className="block text-lg">🔀</span>
                Ordre
              </button>
            </div>
            {players.map((p, i) => (
              <button
                key={p.id}
                onClick={() => setTurn(i)}
                className="press min-w-0 pb-2 pt-5 flex justify-center border-b"
                style={{ borderColor: "#E6D9B8", background: p.id === currentPlayer.id ? "rgba(212,165,55,0.24)" : "transparent" }}
              >
                <PlayerChip theme={{ onBgSoft: "#5a5348" }} player={p} lively={p.id === currentPlayer.id} leader={total(p.id) > 0 && players.every((o) => o.id === p.id || total(o.id) < total(p.id))} />
              </button>
            ))}

            {YAMS_CATEGORIES.map((cat, idx) => (
              <React.Fragment key={cat.key}>
                <div className={`${players.length > 3 ? "px-2 text-xs" : "px-3 text-sm"} py-2 font-bold flex flex-wrap items-center content-center gap-x-1`} style={{ color: "#5a5348", background: idx % 2 ? "#F3ECDA" : "transparent" }}>
                  {cat.label}
                  {cat.fixed && (
                    <span className="text-xs font-normal" style={{ color: "#96741F" }}>
                      ({cat.fixed} pts)
                    </span>
                  )}
                </div>
                {players.map((p) => (
                  <div key={p.id} className="flex items-center justify-center border-l" style={{ background: colBg(p, idx), borderColor: "#E6D9B8" }}>
                    <input
                      type="number"
                      value={(scores[p.id] || {})[cat.key] ?? ""}
                      onChange={(e) => setScore(p.id, cat.key, e.target.value)}
                      onFocus={() => handleFocusCell(p.id, cat.key)}
                      onBlur={(e) => handleBlurCell(p.id, cat.key, e.target)}
                      onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
                      className="w-full min-w-0 text-center py-2.5 outline-none bg-transparent font-bold text-base"
                      style={{ color: "#22282A" }}
                      placeholder={cat.fixed ? String(cat.fixed) : "–"}
                    />
                  </div>
                ))}
                {cat.key === "six" && (
                  <>
                    <div className={`${players.length > 3 ? "px-2 text-xs" : "px-3 text-sm"} py-2 font-bold italic`} style={{ color: "#96741F" }}>
                      Sous-total
                    </div>
                    {players.map((p) => (
                      <div key={p.id} className="flex items-center justify-center font-bold" style={{ color: "#96741F" }}>
                        {upperSum(p.id)}
                      </div>
                    ))}
                    <div className={`${players.length > 3 ? "px-2 text-xs" : "px-3 text-sm"} py-2 italic`} style={{ color: "#96741F" }}>
                      Bonus si ≥ 63
                    </div>
                    {players.map((p) => (
                      <div key={p.id} className="flex items-center justify-center font-bold" style={{ color: "#96741F" }}>
                        +{bonus(p.id)}
                      </div>
                    ))}
                  </>
                )}
              </React.Fragment>
            ))}

            <div className="px-3 py-3 font-display text-lg" style={{ color: "#22282A", background: "#EADFC0" }}>
              Total
            </div>
            {players.map((p) => (
              <div key={p.id} className="flex items-center justify-center font-display text-lg" style={{ color: "#22282A", background: "#EADFC0" }}>
                <AnimatedNumber value={total(p.id)} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="fixed bottom-0 left-0 right-0 z-20 px-4 pt-3"
        style={{
          paddingBottom: "max(0.9rem, env(safe-area-inset-bottom))",
          background: theme.key === "night" ? "rgba(11,35,26,0.92)" : "rgba(234,242,236,0.94)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          borderTop: `1px solid ${theme.onBgFaint}22`,
        }}
      >
        <div className="max-w-4xl mx-auto flex gap-2">
          <button onClick={() => setShowDice(true)} className="press flex-1 py-3 rounded-2xl font-display text-lg text-white shadow-lg" style={{ background: "#96741F" }}>
            🎲 Dés
          </button>
          <button onClick={handleFinish} className="press flex-1 py-3 rounded-2xl font-display text-lg text-white shadow-lg" style={{ background: "#D4A537" }}>
            Terminer 🏆
          </button>
        </div>
      </div>

      {showOrder && (
        <OrderDialog
          players={players}
          currentId={currentPlayer.id}
          onApply={(order) => {
            const next = reorderGame(game, order);
            setShowOrder(false);
            onUpdate(next);
            announceOrder(next);
          }}
          onClose={() => setShowOrder(false)}
        />
      )}
      {showDice && <DiceRoller player={currentPlayer} onClose={() => setShowDice(false)} />}
    </div>
  );
}

function AnimatedNumber({ value }) {
  const display = useCountUp(value);
  return <>{display}</>;
}

/* ---------- Jauges animées Skyjo (avatars qui s'approchent de 100) ---------- */

function SkyjoGauges({ players, totals, theme, target }) {
  return (
    <div className="flex flex-col gap-4 mb-6 anim-in">
      {players.map((p) => {
        const a = avatarFor(p);
        const raw = Math.max(0, totals[p.id] || 0);
        const pct = Math.min(100, (raw / target) * 100);
        const avatarPct = Math.max(4, Math.min(96, pct));
        const danger = pct >= 80;
        return (
          <div key={p.id}>
            <div className="flex justify-between text-xs font-bold mb-1" style={{ color: theme.onBgSoft }}>
              <span>
                {a.emoji} {p.name}
              </span>
              <span>
                <AnimatedNumber value={raw} /> / {target}
              </span>
            </div>
            <div className="relative h-7 rounded-full" style={{ background: theme.key === "night" ? "rgba(255,255,255,0.15)" : "rgba(27,75,58,0.15)" }}>
              <div
                className="h-7 rounded-full"
                style={{
                  width: `${pct}%`,
                  background: danger ? "linear-gradient(90deg,#E0752E,#C4432D)" : a.color,
                  transition: "width .6s cubic-bezier(.34,1.1,.64,1), background .4s ease",
                }}
              />
              <div
                className="absolute top-1/2 text-2xl whitespace-nowrap"
                style={{ left: `${avatarPct}%`, transform: "translate(-50%, -50%)", transition: "left .6s cubic-bezier(.34,1.1,.64,1)" }}
              >
                <span className={danger ? "inline-block rumble" : "bob"}>{a.emoji}</span>
                {danger && <span className="flame">🔥</span>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Pistes animées : chaque jeu a son décor, les avatars avancent vers l'arrivée ---------- */

const TRACKS = {
  millebornes: { lane: "#33383D", mark: "rgba(255,255,255,.75)", finish: "🏁", car: true },
  uno: { lane: "linear-gradient(90deg,#C4432D,#C08A1E,#2E8E5E,#2F62C0)", mark: "rgba(255,255,255,.55)", finish: "🎉" },
  molkky: { lane: "#4B7F43", mark: "rgba(255,255,255,.45)", finish: "🪵" },
  petanque: { lane: "#B8925A", mark: "rgba(255,255,255,.4)", finish: "🟡" },
};

function RaceTrack({ players, totals, theme, target, look }) {
  const maxRaw = Math.max(0, ...players.map((p) => totals[p.id] || 0));
  return (
    <div className="mb-6 anim-in">
      <div className="flex flex-col gap-2">
        {players.map((p, i) => {
          const a = avatarFor(p);
          const raw = Math.max(0, totals[p.id] || 0);
          const pct = Math.min(1, raw / target);
          const leading = raw > 0 && raw === maxRaw;
          return (
            <div key={p.id} className="relative h-12 rounded-xl overflow-hidden" style={{ background: look.lane }}>
              <div className="absolute left-0 right-0" style={{ top: "50%", height: 3, marginTop: -1, background: `repeating-linear-gradient(90deg, ${look.mark} 0 14px, transparent 14px 28px)` }} />
              {[0.25, 0.5, 0.75].map((m) => (
                <span key={m} className="absolute font-bold" style={{ left: `calc(24px + (100% - 76px) * ${m})`, bottom: 1, fontSize: 9, color: "rgba(255,255,255,.85)" }}>
                  {Math.round(target * m)}
                </span>
              ))}
              <span className="absolute text-2xl" style={{ right: 6, top: 7 }}>
                {look.finish}
              </span>
              <div className="absolute top-0 bottom-0 flex items-center" style={{ left: `calc(24px + (100% - 76px) * ${pct})`, transform: "translateX(-50%)", transition: "left 1s cubic-bezier(.3,1.35,.5,1)" }}>
                <div className={leading ? "rumble" : "bob"} style={{ animationDelay: `${i * 0.2}s`, position: "relative" }}>
                  {look.car ? (
                    <>
                      <span className="text-3xl inline-block" style={{ transform: "scaleX(-1)" }}>
                        🏎️
                      </span>
                      <span className="absolute text-lg" style={{ left: 9, top: -7 }}>
                        {a.emoji}
                      </span>
                      {leading && (
                        <span className="absolute text-sm puff" style={{ left: -12, bottom: 2 }}>
                          💨
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-3xl">{a.emoji}</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-right text-xs font-bold mt-1" style={{ color: theme.onBgSoft }}>
        Arrivée à {target}
      </div>
    </div>
  );
}

/* ---------- Skip-Bo : la tour de cartes restantes grandit ---------- */

function CardTowers({ players, totals, theme }) {
  const max = Math.max(1, ...players.map((p) => totals[p.id] || 0));
  const colors = ["#4A7FE0", "#2E9E7E", "#C4432D", "#D4A537"];
  return (
    <div className="flex justify-center items-end gap-4 mb-5 anim-in" style={{ height: 92 }}>
      {players.map((p) => {
        const raw = Math.max(0, totals[p.id] || 0);
        const n = raw === 0 ? 0 : Math.max(1, Math.round((raw / max) * 10));
        return (
          <div key={p.id} className="flex flex-col items-center">
            <span className="text-2xl bob">{avatarFor(p).emoji}</span>
            <div className="flex flex-col-reverse">
              {Array.from({ length: n }, (_, i) => (
                <div key={i} className="card-land" style={{ width: 40, height: 8, marginTop: -3, borderRadius: 3, background: colors[i % 4], border: "1px solid white", transform: `rotate(${(i % 3) - 1}deg)`, animationDelay: `${i * 60}ms` }} />
              ))}
            </div>
            <div style={{ width: 48, height: 3, borderRadius: 2, background: theme.onBgFaint }} />
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Plateau à manches (Skyjo / Skip-Bo / Mille Bornes / Molkky / Pétanque / Uno) ---------- */

function RoundsBoard({ theme, game, onUpdate, onRequestFinish, onQuit }) {
  const cfg = ROUND_CONFIG[game.gameId];
  const { players } = game;
  const rounds = game.data.rounds;
  const gameDef = GAMES.find((g) => g.id === game.gameId);
  const [draft, setDraft] = useState(() => Object.fromEntries(players.map((p) => [p.id, ""])));
  const [gains, setGains] = useState(null);
  const [showTarget, setShowTarget] = useState(false);
  const [showOrder, setShowOrder] = useState(false);
  // Les parties commencées avant ce réglage gardent l'objectif habituel.
  const target = game.target || cfg.target;

  function changeTarget(value) {
    setShowTarget(false);
    if (value === target) return;
    onUpdate({ ...game, target: value });
    const totals = computeTotals(rounds);
    if (cfg.endWhen(totals, value)) {
      finishWithTotals(totals);
      return;
    }
    announce(`Objectif ${value} !`, "Les règles changent", "🎯", gameDef.accentDark);
    playTada();
  }

  // Réactions après une manche : gains qui s'envolent, changement de leader, scores surprises.
  function reactToRound(row, before, after) {
    setGains({ id: uid(), row });
    const splashed = game.gameId === "molkky" && players.find((p) => row[p.id] > 0 && before[p.id] + row[p.id] > 50);
    if (splashed) {
      announce("Plouf !", `${splashed.name} retombe à 25`, "💦", "#2F6FA8");
      rain(["💦", "💧"], 36);
      beep(300, 0.35, "sine", 0.07);
      beep(150, 0.4, "sine", 0.07, 0.15);
      foundSecret("splash");
      return;
    }
    if (players.some((p) => row[p.id] !== 0 && (numberEgg(p, row[p.id]) || numberEgg(p, after[p.id])))) return;
    const flaming = game.gameId === "skyjo" && players.find((p) => before[p.id] < 80 && after[p.id] >= 80);
    if (flaming) {
      announce("Ça chauffe !", `${flaming.name} s'approche des 100`, "🔥", "#C4432D");
      return;
    }
    const oldLead = pickWinnerIds(before, cfg.compare);
    const newLead = pickWinnerIds(after, cfg.compare);
    if (newLead.length === 1 && oldLead[0] !== newLead[0] && rounds.length > 0) {
      const boss = players.find((p) => p.id === newLead[0]);
      announce(`${boss.name} prend la tête !`, null, "👑", avatarFor(boss).color);
      playTada();
      return;
    }
    const negative = game.gameId === "skyjo" && players.find((p) => row[p.id] < 0);
    if (negative) announce("Score négatif !", `Chapeau ${negative.name}`, "🥶", "#2F6FA8");
  }

  function computeTotals(rs) {
    const t = Object.fromEntries(players.map((p) => [p.id, 0]));
    rs.forEach((r) =>
      players.forEach((p) => {
        const v = Number(r[p.id]) || 0;
        t[p.id] = cfg.reduce ? cfg.reduce(t[p.id], v) : t[p.id] + v;
      })
    );
    return t;
  }

  function finishWithTotals(totals) {
    const finalScores = players.map((p) => ({ playerId: p.id, name: p.name, score: totals[p.id] }));
    const winnerIds = pickWinnerIds(totals, cfg.compare);
    const winnerNames = finalScores.filter((s) => winnerIds.includes(s.playerId)).map((s) => s.name);
    onRequestFinish(`${winnerNames.join(" et ")} 🏆 (${totals[winnerIds[0]]} ${cfg.unit})`, finalScores, winnerIds);
  }

  function addRound() {
    const row = Object.fromEntries(players.map((p) => [p.id, Number(draft[p.id]) || 0]));
    const newRounds = [...rounds, row];
    const next = { ...game, data: { rounds: newRounds } };
    onUpdate(next);
    setDraft(Object.fromEntries(players.map((p) => [p.id, ""])));
    playPop();
    vibrate(12);

    const totals = computeTotals(newRounds);
    if (cfg.endWhen && cfg.endWhen(totals, target)) {
      finishWithTotals(totals);
    } else {
      reactToRound(row, computeTotals(rounds), totals);
    }
  }

  function removeRound(idx) {
    const next = { ...game, data: { rounds: rounds.filter((_, i) => i !== idx) } };
    onUpdate(next);
  }

  function handleManualFinish() {
    finishWithTotals(computeTotals(rounds));
  }

  function stepDraft(playerId, delta) {
    setDraft((d) => ({ ...d, [playerId]: String((Number(d[playerId]) || 0) + delta) }));
  }

  const t = computeTotals(rounds);
  const bestVal = players.length ? (cfg.compare === "higher" ? Math.max(...players.map((p) => t[p.id])) : Math.min(...players.map((p) => t[p.id]))) : 0;

  return (
    <div className="pb-32">
      <Header theme={theme} game={game} onQuit={onQuit} />
      <div className="max-w-3xl mx-auto px-4 mt-4">
        {game.startingPlayerId && rounds.length === 0 && (
          <div className="text-center text-sm font-bold mb-3 anim-in" style={{ color: theme.onBgSoft }}>
            🎬 {players.find((p) => p.id === game.startingPlayerId)?.name} commence
          </div>
        )}
        <div className="flex justify-center gap-4 mb-5 pt-8 flex-wrap anim-in">
          {players.map((p) => (
            <div key={p.id} className="flex flex-col items-center gap-1">
              <PlayerChip theme={theme} player={p} leader={rounds.length > 0 && t[p.id] === bestVal && players.some((o) => t[o.id] !== bestVal)} gain={gains && gains.row[p.id] !== 0 && { id: gains.id, value: gains.row[p.id] }} />
              <div
                className="font-display text-xl px-3 py-1 rounded-xl mt-1 transition-colors"
                style={{ background: t[p.id] === bestVal ? gameDef.accent : "#FAF3E4", color: t[p.id] === bestVal ? "white" : "#22282A" }}
              >
                <AnimatedNumber value={t[p.id]} />
              </div>
            </div>
          ))}
        </div>

        {game.gameId === "skyjo" && <SkyjoGauges players={players} totals={t} theme={theme} target={target} />}
        {TRACKS[game.gameId] && <RaceTrack players={players} totals={t} theme={theme} target={target} look={TRACKS[game.gameId]} />}
        {game.gameId === "skipbo" && rounds.length > 0 && <CardTowers players={players} totals={t} theme={theme} />}

        <div className="flex flex-wrap justify-center gap-2 mb-3">
          {cfg.presets && (
            <button onClick={() => setShowTarget(true)} className="press px-4 py-2 rounded-2xl font-bold" style={{ background: "#FAF3E4", color: "#22282A" }}>
              🎯 Objectif : {target} points <span style={{ color: gameDef.accentDark }}>· Changer</span>
            </button>
          )}
          <button onClick={() => setShowOrder(true)} className="press px-4 py-2 rounded-2xl font-bold" style={{ background: "#FAF3E4", color: "#22282A" }}>
            🔀 Ordre des joueurs
          </button>
        </div>
        {cfg.targetHint && (
          <div className="text-center text-sm mb-4" style={{ color: theme.onBgSoft }}>
            {cfg.targetHint}
          </div>
        )}

        <div className="rounded-2xl overflow-hidden anim-in" style={{ background: "#FAF3E4" }}>
          <div className="grid" style={{ gridTemplateColumns: `40px repeat(${players.length}, minmax(0,1fr))` }}>
            <div className="p-2 text-xs font-bold" style={{ color: "#96741F" }} />
            {players.map((p) => (
              <div key={p.id} className="p-2 text-center text-xs font-bold truncate" style={{ color: "#5a5348" }}>
                {p.name}
              </div>
            ))}

            {rounds.map((r, idx) => (
              <React.Fragment key={idx}>
                <div className="flex items-center justify-center text-xs font-bold gap-1" style={{ background: idx % 2 ? "#F3ECDA" : "transparent", color: "#96741F" }}>
                  {idx + 1}
                  <button onClick={() => removeRound(idx)} className="press text-red-700 opacity-60">
                    ✕
                  </button>
                </div>
                {players.map((p) => (
                  <div
                    key={p.id}
                    className="pop-in flex items-center justify-center py-2 font-bold border-l"
                    style={{ background: idx % 2 ? "#F3ECDA" : "transparent", borderColor: "#E6D9B8", color: "#22282A" }}
                  >
                    {r[p.id]}
                  </div>
                ))}
              </React.Fragment>
            ))}

            <div className="flex items-center justify-center text-xs font-bold" style={{ color: "#96741F" }}>
              +
            </div>
            {players.map((p) => (
              <div key={p.id} className={`flex items-center justify-center gap-0.5 border-l py-1.5 ${players.length > 3 ? "flex-wrap" : ""}`} style={{ borderColor: "#E6D9B8" }}>
                <button onClick={() => stepDraft(p.id, -1)} className="press w-6 h-6 rounded-full font-bold text-xs shrink-0" style={{ background: "#EFE7D4", color: "#5a5348" }}>
                  −
                </button>
                <input
                  type="number"
                  value={draft[p.id]}
                  onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && addRound()}
                  className={`${players.length > 3 ? "w-full order-first" : "w-9 min-w-0"} text-center py-1 outline-none bg-transparent font-bold text-sm`}
                  style={{ color: "#22282A" }}
                  placeholder="0"
                />
                <button onClick={() => stepDraft(p.id, 1)} className="press w-6 h-6 rounded-full font-bold text-xs shrink-0" style={{ background: "#EFE7D4", color: "#5a5348" }}>
                  +
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div
        className="fixed bottom-0 left-0 right-0 z-20 px-4 pt-3"
        style={{
          paddingBottom: "max(0.9rem, env(safe-area-inset-bottom))",
          background: theme.key === "night" ? "rgba(11,35,26,0.92)" : "rgba(234,242,236,0.94)",
          backdropFilter: "blur(8px)",
          WebkitBackdropFilter: "blur(8px)",
          borderTop: `1px solid ${theme.onBgFaint}22`,
        }}
      >
        <div className="max-w-3xl mx-auto flex gap-2">
          <button onClick={addRound} className="press flex-1 py-3 rounded-2xl font-display text-lg text-white shadow-lg" style={{ background: gameDef.accent }}>
            + Manche {rounds.length + 1}
          </button>
          <button onClick={handleManualFinish} className="press px-5 py-3 rounded-2xl font-display text-lg shadow-lg" style={{ background: "#FAF3E4", color: "#22282A" }}>
            🏆
          </button>
        </div>
      </div>
      {showOrder && (
        <OrderDialog
          players={players}
          onApply={(order) => {
            const next = reorderGame(game, order);
            setShowOrder(false);
            onUpdate(next);
            announceOrder(next);
          }}
          onClose={() => setShowOrder(false)}
        />
      )}
      {showTarget && <TargetDialog presets={cfg.presets} current={target} players={players} totals={t} accent={gameDef.accentDark} onApply={changeTarget} onClose={() => setShowTarget(false)} />}
    </div>
  );
}

/* ---------- Mini-jeu « Blocs en folie » ---------- */

const ARCADE_PLAYERS = [...FAMILY.map((m) => ({ id: m.key, name: m.name, familyKey: m.key })), { id: "invite", name: "Invité" }];

function drawBloc(ctx, x, y, s, color, { lookX = 0, lookY = 0, mood = "ok", blink = false, squash = 0, scale = 1, spin = 0, alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + s / 2, y + s);
  ctx.scale(scale * (1 + squash * 0.16), scale * (1 - squash * 0.24));
  ctx.translate(0, -s / 2);
  if (spin) ctx.rotate(spin);
  const h = s / 2 - 1;
  const r = s * 0.26;
  ctx.beginPath();
  ctx.roundRect(-h, -h, h * 2, h * 2, r);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "rgba(0,0,0,.16)";
  ctx.fillRect(-h, h - s * 0.16, h * 2, s * 0.16);
  ctx.fillStyle = "rgba(255,255,255,.28)";
  ctx.fillRect(-h, -h, h * 2, s * 0.12);
  ctx.restore();
  const ex = s * 0.18;
  const ey = -s * 0.06;
  const er = s * 0.135;
  if (mood === "ko" || blink) {
    ctx.strokeStyle = "#22282A";
    ctx.lineWidth = Math.max(1.4, s * 0.06);
    ctx.lineCap = "round";
    [-ex, ex].forEach((cx) => {
      const k = er * 0.75;
      ctx.beginPath();
      ctx.moveTo(cx - k, mood === "ko" ? ey - k : ey);
      ctx.lineTo(cx + k, mood === "ko" ? ey + k : ey);
      if (mood === "ko") {
        ctx.moveTo(cx + k, ey - k);
        ctx.lineTo(cx - k, ey + k);
      }
      ctx.stroke();
    });
  } else {
    [-ex, ex].forEach((cx) => {
      ctx.beginPath();
      ctx.arc(cx, ey, er * (mood === "peur" ? 1.25 : 1), 0, 7);
      ctx.fillStyle = "white";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + lookX * er * 0.45, ey + lookY * er * 0.45, er * 0.52, 0, 7);
      ctx.fillStyle = "#22282A";
      ctx.fill();
    });
  }
  ctx.beginPath();
  if (mood === "peur") ctx.arc(0, s * 0.22, s * 0.07, 0, 7);
  else ctx.arc(0, s * 0.13, s * 0.11, 0.25, Math.PI - 0.25);
  if (mood === "peur") {
    ctx.fillStyle = "#22282A";
    ctx.fill();
  } else if (mood !== "ko") {
    ctx.strokeStyle = "#22282A";
    ctx.lineWidth = Math.max(1.2, s * 0.05);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEmoji(ctx, emoji, cx, cy, size) {
  ctx.drawImage(emojiSprite(emoji), cx - size * 0.66, cy - size * 0.66, size * 1.33, size * 1.33);
}

function BlocsGame({ player, record, onEnd, onQuitRef }) {
  const holderRef = useRef(null);
  const canvasRef = useRef(null);
  const nextRef = useRef(null);
  const api = useRef({});
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  const [hud, setHud] = useState({ score: 0, lines: 0, level: 1 });
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const nctx = nextRef.current.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const g = Blocs.createGame();
    const held = {};
    let cell = 20;
    let raf;
    let last = performance.now();
    let fall = 0;
    let ground = 0;
    let resets = 0;
    let shownX = g.piece.x;
    let shownY = g.piece.y;
    let clearing = null;
    let isPaused = false;
    let ended = false;
    let bump = 0;
    let texts = [];
    let shards = [];
    const timers = [];

    const refreshHud = () => setHud({ score: g.score, lines: g.lines, level: g.level });
    function setPause(v) {
      if (ended) return;
      isPaused = v;
      Object.keys(held).forEach((k) => delete held[k]);
      setPaused(v);
    }
    const playing = () => !isPaused && !ended && !clearing && g.piece;

    function resize() {
      const box = holderRef.current.getBoundingClientRect();
      cell = Math.max(12, Math.floor(Math.min(box.width / Blocs.COLS, box.height / Blocs.ROWS)));
      canvas.style.width = `${cell * Blocs.COLS}px`;
      canvas.style.height = `${cell * Blocs.ROWS}px`;
      canvas.width = cell * Blocs.COLS * dpr;
      canvas.height = cell * Blocs.ROWS * dpr;
    }
    function say(text, y, color = "#FFFFFF", size = 1) {
      texts.push({ text, y: Math.max(2.5, y), color, size, life: 1 });
    }
    function shatter(x, y, color, n = 5) {
      for (let i = 0; i < n; i++) shards.push({ x: x + 0.5, y: y + 0.5, vx: (Math.random() - 0.5) * 11, vy: -3 - Math.random() * 8, color, size: 0.12 + Math.random() * 0.2, life: 1 });
    }
    function settle() {
      if (ground && resets < 12) {
        ground = 0;
        resets += 1;
      }
    }
    function shift(dx) {
      if (!playing() || !Blocs.move(g, dx, 0)) return false;
      settle();
      beep(300, 0.025, "square", 0.02);
      return true;
    }
    function turn() {
      if (!playing()) return;
      if (Blocs.rotate(g)) {
        settle();
        shownX = g.piece.x;
        beep(520, 0.05, "triangle", 0.05);
        vibrate(6);
      } else beep(140, 0.05, "square", 0.02);
    }
    function softDrop() {
      if (!playing() || !Blocs.move(g, 0, 1)) return false;
      g.score += 1;
      fall = 0;
      refreshHud();
      return true;
    }
    function hardDrop() {
      if (!playing()) return;
      const d = Blocs.dropDistance(g);
      g.piece.y += d;
      g.score += d * 2;
      shownY = g.piece.y;
      bump = 1;
      beep(110, 0.09, "sine", 0.12);
      vibrate(18);
      land();
    }
    function spawnNext() {
      Blocs.spawn(g);
      shownX = g.piece.x;
      shownY = g.piece.y - 1;
      fall = 0;
      ground = 0;
      resets = 0;
      if (g.over) finish();
    }
    function land() {
      delete held.down;
      const e = Blocs.lock(g);
      if (e.bomb) {
        e.blown.forEach((b) => shatter(b.x, b.y, b.color, 6));
        shards.push(...Array.from({ length: 14 }, () => ({ x: e.bomb.x + 0.5, y: e.bomb.y + 0.5, vx: (Math.random() - 0.5) * 18, vy: (Math.random() - 0.7) * 16, color: pick(["#F7D154", "#F2716B", "#FFFFFF"]), size: 0.3, life: 1 })));
        say("BOUM !", e.bomb.y - 1, "#F7D154", 1.4);
        bump = 2;
        beep(70, 0.4, "sawtooth", 0.1);
        vibrate([30, 30, 60]);
      } else {
        beep(170, 0.05, "sine", 0.07);
      }
      if (e.rows.length) {
        const n = e.rows.length;
        const y = e.rows[0] - 0.5;
        clearing = { rows: e.rows, t: 0 };
        say(["", `+${e.points}`, `Double ! +${e.points}`, `Triple ! +${e.points}`, `AVALANCHE ! +${e.points}`][n], y, n > 2 ? "#F7D154" : "#FFFFFF", 0.9 + n * 0.12);
        if (e.combo > 1) say(`Combo x${e.combo}`, y + 1.6, "#EE86B4", 0.95);
        for (let i = 0; i < n + 1; i++) beep(440 * Math.pow(1.26, i + Math.min(4, e.combo - 1)), 0.12, "triangle", 0.07, i * 0.07);
        vibrate(n > 2 ? [30, 30, 30, 30, 80] : 20);
        if (n > 1) burstFrom(canvas, [avatarFor(player).emoji, "⭐"], n * 6, 7 + n);
        if (n === 4) {
          bump = 2;
          rain([avatarFor(player).emoji, "⭐"], 24);
        }
        if (e.levelUp) {
          say(`Niveau ${g.level}`, y - 1.8, "#7CC36A", 1.3);
          timers.push(setTimeout(playTada, 350));
        }
      } else spawnNext();
      refreshHud();
    }
    function finish() {
      if (ended) return;
      ended = true;
      g.over = true;
      [330, 262, 208, 165].forEach((f, i) => beep(f, 0.22, "triangle", 0.07, i * 0.17));
      vibrate([80, 60, 120]);
      timers.push(setTimeout(() => onEndRef.current({ score: g.score, lines: g.lines, level: g.level, avalanche: g.best === 4 }), 1500));
    }

    function step(now) {
      const dt = Math.min(50, now - last);
      last = now;
      if (!isPaused) update(dt, now);
      render(now);
      raf = requestAnimationFrame(step);
    }
    function update(dt, now) {
      const ease = 1 - Math.pow(0.0006, dt / 160);
      if (clearing) {
        clearing.t += dt / 320;
        if (clearing.t >= 1) {
          const rows = clearing.rows;
          clearing = null;
          Blocs.collapse(g, rows);
          spawnNext();
        }
      } else if (playing()) {
        Object.keys(held).forEach((k) => {
          const hold = held[k];
          while (held[k] === hold && now >= hold.next) {
            hold.next += hold.every;
            hold.run();
          }
        });
        if (playing()) {
          if (Blocs.dropDistance(g) > 0) {
            fall += dt;
            ground = 0;
            if (fall >= Blocs.fallDelay(g.level)) {
              fall = 0;
              Blocs.move(g, 0, 1);
            }
          } else {
            ground += dt;
            if (ground > 480) land();
          }
        }
      }
      if (g.piece) {
        shownX += (g.piece.x - shownX) * ease;
        shownY += (g.piece.y - shownY) * ease;
      }
      g.board.forEach((row) =>
        row.forEach((c) => {
          if (!c) return;
          if (c.off < 0) {
            c.off = Math.min(0, c.off + dt * 0.014);
            if (c.off === 0) c.squash = 1;
          } else c.squash *= Math.pow(0.02, dt / 260);
        })
      );
      bump *= Math.pow(0.01, dt / 220);
      texts = texts.filter((t) => (t.life -= dt / 1100) > 0);
      shards = shards.filter((s) => {
        s.vy += dt * 0.03;
        s.x += (s.vx * dt) / 1000;
        s.y += (s.vy * dt) / 1000;
        return (s.life -= dt / 800) > 0;
      });
    }
    function render(now) {
      const W = cell * Blocs.COLS;
      const H = cell * Blocs.ROWS;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#17262F";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "rgba(255,255,255,.035)";
      for (let x = 0; x < Blocs.COLS; x += 2) ctx.fillRect(x * cell, 0, cell, H);
      ctx.save();
      if (!REDUCED_MOTION) ctx.translate(Math.sin(now / 18) * bump * 3, bump * 4);
      const danger = Blocs.stackHeight(g) >= 12;
      const px = shownX + (g.piece ? g.piece.cells[0].length / 2 : 0);
      g.board.forEach((row, y) => {
        const going = clearing && clearing.rows.includes(y);
        row.forEach((c, x) => {
          if (!c) return;
          const dx = px - x - 0.5;
          const dy = shownY - y;
          const len = Math.hypot(dx, dy) || 1;
          const t = going ? Math.max(0, Math.min(1, clearing.t * 1.7 - x * 0.07)) : 0;
          drawBloc(ctx, x * cell, (y + c.off) * cell, cell, c.color, {
            lookX: dx / len,
            lookY: dy / len,
            mood: ended ? "ko" : danger && y < 9 ? "peur" : "ok",
            blink: (now / 1000 + c.seed * 9) % 4.5 < 0.13,
            squash: c.squash,
            scale: going ? 1 + t * 0.25 - t * t * 1.25 : 1,
            spin: t * 2.4,
          });
          if (going && t > 0.55 && !c.broken) {
            c.broken = true;
            shatter(x, y, c.color, 4);
          }
        });
      });
      if (g.piece && !ended) {
        const p = g.piece;
        const d = Blocs.dropDistance(g);
        const each = (fn) => p.cells.forEach((row, r) => row.forEach((v, c) => v && fn(r, c)));
        if (d > 0) {
          ctx.strokeStyle = p.def.bomb ? "#F7D154" : p.def.color;
          ctx.globalAlpha = 0.75;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          each((r, c) => {
            ctx.beginPath();
            ctx.roundRect((p.x + c) * cell + 3, (p.y + d + r) * cell + 3, cell - 6, cell - 6, cell * 0.2);
            ctx.stroke();
          });
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
        }
        const sy = Math.min(shownY, p.y);
        each((r, c) => {
          if (p.def.bomb) drawEmoji(ctx, "💣", (shownX + 0.5) * cell, (sy + 0.5) * cell, cell * (0.95 + Math.sin(now / 90) * 0.07));
          else drawBloc(ctx, (shownX + c) * cell, (sy + r) * cell, cell, p.def.color, { lookY: 1, blink: (now / 1000) % 3 < 0.12 });
        });
      }
      shards.forEach((s) => {
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x * cell, s.y * cell, s.size * cell, s.size * cell);
      });
      ctx.globalAlpha = 1;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      texts.forEach((t) => {
        ctx.globalAlpha = Math.min(1, t.life * 2.5);
        const pop = 1 + Math.max(0, t.life - 0.85) * 3;
        let size = cell * 0.95 * t.size * pop;
        ctx.font = `800 ${size}px 'Baloo 2', sans-serif`;
        const w = ctx.measureText(t.text).width;
        if (w > W - 12) {
          size *= (W - 12) / w;
          ctx.font = `800 ${size}px 'Baloo 2', sans-serif`;
        }
        const y = (t.y - (1 - t.life) * 1.6) * cell;
        ctx.strokeStyle = "#17262F";
        ctx.lineWidth = 6;
        ctx.strokeText(t.text, W / 2, y);
        ctx.fillStyle = t.color;
        ctx.fillText(t.text, W / 2, y);
      });
      ctx.restore();

      const n = 48;
      nctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      nctx.clearRect(0, 0, n, n);
      const cells = g.next.cells;
      const s = Math.min(15, (n - 4) / Math.max(cells.length, cells[0].length));
      if (g.next.bomb) drawEmoji(nctx, "💣", n / 2, n / 2, 28);
      else cells.forEach((row, r) => row.forEach((v, c) => v && drawBloc(nctx, (n - cells[0].length * s) / 2 + c * s, (n - cells.length * s) / 2 + r * s, s, g.next.color)));
    }

    const actions = {
      left: { run: () => shift(-1), wait: 190, every: 60 },
      right: { run: () => shift(1), wait: 190, every: 60 },
      down: { run: softDrop, wait: 60, every: 45 },
    };
    function press(name) {
      if (name === "turn") turn();
      else if (name === "drop") hardDrop();
      else if (!held[name] && playing()) {
        const a = actions[name];
        a.run();
        held[name] = { run: a.run, every: a.every, next: performance.now() + a.wait };
      }
    }
    const release = (name) => delete held[name];

    const KEYS = { ArrowLeft: "left", ArrowRight: "right", ArrowDown: "down", ArrowUp: "turn", " ": "drop" };
    function onKeyDown(e) {
      if (e.key === "p" || e.key === "Escape") setPause(!isPaused);
      const name = KEYS[e.key];
      if (!name || isPaused) return;
      e.preventDefault();
      if (!e.repeat) press(name);
    }
    const onKeyUp = (e) => KEYS[e.key] && release(KEYS[e.key]);

    // Au doigt sur le plateau : glisser pour déplacer, toucher pour tourner, lancer vers le bas pour lâcher.
    let touch = null;
    function onDown(e) {
      if (touch) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      touch = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: performance.now(), piece: g.piece, moved: false };
    }
    function onMove(e) {
      if (!touch || e.pointerId !== touch.id || touch.piece !== g.piece) return;
      const pitch = cell * 0.9;
      while (Math.abs(e.clientX - touch.x) >= pitch) {
        const dir = Math.sign(e.clientX - touch.x);
        shift(dir);
        touch.x += dir * pitch;
        touch.moved = true;
      }
      if (performance.now() - touch.at > 220) {
        while (e.clientY - touch.y >= pitch) {
          softDrop();
          touch.y += pitch;
          touch.moved = true;
        }
      }
    }
    function onUp(e) {
      if (!touch || e.pointerId !== touch.id) return;
      const dx = Math.abs(e.clientX - touch.x0);
      const dy = e.clientY - touch.y0;
      const ms = performance.now() - touch.at;
      const same = touch.piece === g.piece;
      const moved = touch.moved;
      touch = null;
      if (e.type === "pointercancel" || !same) return;
      if (!moved && dx < 12 && Math.abs(dy) < 12 && ms < 400) turn();
      else if (dy > 45 && dy > dx * 1.5 && ms < 260) hardDrop();
    }
    const onHide = () => document.hidden && setPause(true);
    const onBlur = () => setPause(true);

    api.current = { press, release, setPause, toggle: () => setPause(!isPaused) };
    onQuitRef.current = () => (ended ? null : { score: g.score, lines: g.lines, level: g.level, avalanche: g.best === 4 });
    nextRef.current.width = nextRef.current.height = 48 * dpr;
    resize();
    const watcher = new ResizeObserver(resize);
    watcher.observe(holderRef.current);
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onHide);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      watcher.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onHide);
      onQuitRef.current = null;
    };
  }, []);

  const pad = (name, icon, label, grow = 1) => (
    <button
      onPointerDown={(e) => {
        e.preventDefault();
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch (err) {}
        api.current.press(name);
      }}
      onPointerUp={() => api.current.release(name)}
      onPointerCancel={() => api.current.release(name)}
      onLostPointerCapture={() => api.current.release(name)}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={label}
      className="press rounded-2xl font-bold text-2xl select-none"
      style={{ flex: grow, height: 60, background: name === "turn" ? "#D4A537" : "#FAF3E4", color: "#22282A", touchAction: "none", WebkitTouchCallout: "none" }}
    >
      {icon}
    </button>
  );

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full max-w-lg mx-auto px-3">
      <div className="flex items-center gap-2 my-2 rounded-2xl px-3 py-1" style={{ background: "#FAF3E4", color: "#22282A" }}>
        <span className="text-3xl bob">{avatarFor(player).emoji}</span>
        <div className="flex-1 min-w-0">
          <div className="font-display text-xl" style={{ lineHeight: 1.1 }} data-score={hud.score}>
            {hud.score}
          </div>
          <div className="text-xs font-bold truncate" style={{ color: hud.score > record && record > 0 ? "#22795F" : "#5a5348" }}>
            {record > 0 ? (hud.score > record ? "Record battu !" : `Record ${record}`) : "Premier essai"}
          </div>
        </div>
        <div className="text-center text-xs font-bold" style={{ color: "#5a5348" }}>
          <div key={hud.level} className="font-display text-xl pop-in" style={{ lineHeight: 1.1, color: "#22282A" }}>
            {hud.level}
          </div>
          niveau
        </div>
        <div className="flex flex-col items-center rounded-xl" style={{ background: "#17262F" }} aria-label="Pièce suivante">
          <canvas ref={nextRef} style={{ width: 48, height: 48 }} />
        </div>
        <button onClick={() => api.current.toggle()} className="press w-10 h-10 rounded-full text-lg" style={{ background: "#EFE7D4" }} aria-label={paused ? "Reprendre" : "Pause"}>
          {paused ? "▶️" : "⏸️"}
        </button>
      </div>

      <div ref={holderRef} className="flex-1 min-h-0 flex items-center justify-center relative">
        <canvas ref={canvasRef} className="rounded-xl" style={{ touchAction: "none", boxShadow: "0 0 0 4px #FAF3E4, 0 10px 26px rgba(0,0,0,.35)" }} />
        {paused && (
          <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(8,12,10,.55)" }}>
            <div className="pop-in rounded-3xl px-6 py-5 text-center shadow-2xl" style={{ background: "#FAF3E4", maxWidth: 300 }}>
              <div className="font-display text-2xl mb-3" style={{ color: "#22282A" }}>
                Pause
              </div>
              <button onClick={() => api.current.setPause(false)} className="press w-full px-8 py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#22795F" }}>
                Reprendre
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex gap-2 pt-3" style={{ paddingBottom: "max(12px, env(safe-area-inset-bottom))" }}>
        {pad("left", "←", "Gauche")}
        {pad("right", "→", "Droite")}
        {pad("turn", "↻", "Tourner", 1.3)}
        {pad("down", "↓", "Descendre")}
        {pad("drop", "⤓", "Lâcher")}
      </div>
    </div>
  );
}

function RecordBoard({ records, highlight }) {
  const ranked = ARCADE_PLAYERS.filter((p) => records[p.id] > 0).sort((a, b) => records[b.id] - records[a.id]);
  if (!ranked.length) return null;
  return (
    <div className="flex flex-col gap-1">
      {ranked.map((p, i) => (
        <div key={p.id} className="flex items-center gap-2 rounded-xl px-3 py-1" style={{ background: p.id === highlight ? "#F0D58F" : "#EFE7D4", color: "#22282A" }}>
          <span className="w-6 text-left">{["🥇", "🥈", "🥉"][i] || i + 1}</span>
          <span className="text-xl">{avatarFor(p).emoji}</span>
          <span className="flex-1 text-left font-bold truncate">{p.name}</span>
          <span className="font-display">{records[p.id]}</span>
        </div>
      ))}
    </div>
  );
}

function BlocsScreen({ theme, records, onRecord, onBack }) {
  const [player, setPlayer] = useState(null);
  const [round, setRound] = useState(0);
  const [result, setResult] = useState(null);
  const startRecord = useRef(0);
  const quitRef = useRef(null);

  function play(p) {
    startRecord.current = records[p.id] || 0;
    setPlayer(p);
    setResult(null);
    setRound((r) => r + 1);
    playAnimal(p);
    window.scrollTo(0, 0);
  }
  function save(r) {
    if (r.avalanche) foundSecret("avalanche");
    if (r.score > (records[player.id] || 0)) onRecord(player.id, r.score);
  }
  function end(r) {
    const isRecord = r.score > startRecord.current;
    save(r);
    setResult({ ...r, isRecord });
    if (isRecord) {
      playFanfare();
      rain([avatarFor(player).emoji, "🎉", "⭐"], 40);
      fireworks(4);
    }
  }
  function leave() {
    // Quitter en pleine partie garde quand même un éventuel record.
    const r = quitRef.current && quitRef.current();
    if (r) save(r);
    onBack();
  }

  if (player) {
    return (
      <div className="flex flex-col" style={{ height: "100dvh" }}>
        <TopBar theme={theme} onBack={leave} backLabel="Accueil" title="Blocs en folie" icon="🧱" sticky />
        <BlocsGame key={round} player={player} record={startRecord.current} onEnd={end} onQuitRef={quitRef} />
        {result && (
          <div className="fixed inset-0 z-50 flex items-center justify-center px-5" style={{ background: "rgba(8,12,10,0.65)" }}>
            <div className="pop-in rounded-3xl px-5 py-6 text-center shadow-2xl w-full overflow-y-auto" style={{ background: "#FAF3E4", maxWidth: 380, maxHeight: "92vh" }}>
              <div className={`text-6xl ${result.isRecord ? "dancer" : "bob"}`}>{avatarFor(player).emoji}</div>
              <div className="font-display text-2xl" style={{ color: "#22282A" }}>
                {result.isRecord ? "Nouveau record !" : pick(["Patatras !", "Tout s'est écroulé !", "Oh non, c'est plein !"])}
              </div>
              <div className="font-display text-5xl" style={{ color: "#7A5C12" }}>
                <AnimatedNumber value={result.score} />
              </div>
              <p className="text-sm font-bold mb-4" style={{ color: "#5a5348" }}>
                {result.lines} ligne{result.lines > 1 ? "s" : ""} · niveau {result.level}
              </p>
              <RecordBoard records={records} highlight={player.id} />
              <button onClick={() => play(player)} className="press shine relative overflow-hidden w-full mt-5 py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#22795F" }}>
                Rejouer
              </button>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={() => {
                    setPlayer(null);
                    setResult(null);
                  }}
                  className="press flex-1 py-3 rounded-2xl font-bold"
                  style={{ background: "#EFE7D4", color: "#5a5348" }}
                >
                  Changer de joueur
                </button>
                <button onClick={onBack} className="press flex-1 py-3 rounded-2xl font-bold" style={{ background: "#EFE7D4", color: "#5a5348" }}>
                  Accueil
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">
      <TopBar theme={theme} onBack={onBack} backLabel="Retour" />
      <div className="text-center mb-6 anim-in">
        <div className="text-6xl mb-1">
          <span className="inline-block wiggle">🧱</span>
        </div>
        <h2 className="font-display text-3xl" style={{ color: theme.onBg }}>
          Blocs en folie
        </h2>
        <p className="mt-1" style={{ color: theme.onBgSoft }}>
          Remplis des lignes entières pour les faire éclater.
        </p>
      </div>
      <div className="rounded-2xl p-5 anim-in" style={{ background: "#FAF3E4" }}>
        <div className="font-display text-lg mb-3" style={{ color: "#22282A" }}>
          Qui joue ?
        </div>
        <div className="grid grid-cols-3 gap-3">
          {ARCADE_PLAYERS.map((p) => (
            <button key={p.id} onClick={() => play(p)} className="press flex flex-col items-center gap-1 px-2 py-3 rounded-2xl" style={{ background: avatarFor(p).color, color: "white" }}>
              <span className="text-4xl bob">{avatarFor(p).emoji}</span>
              <span className="text-sm font-bold px-2 rounded-full" style={{ background: "rgba(0,0,0,.45)" }}>
                {p.name}
              </span>
            </button>
          ))}
        </div>
      </div>
      {Object.values(records).some((v) => v > 0) && (
        <div className="rounded-2xl p-5 anim-in mt-4" style={{ background: "#FAF3E4" }}>
          <div className="font-display text-lg mb-3" style={{ color: "#22282A" }}>
            🏆 Records de la famille
          </div>
          <RecordBoard records={records} />
        </div>
      )}
      <div className="rounded-2xl p-5 anim-in mt-4 text-sm" style={{ background: "#FAF3E4", color: "#22282A" }}>
        <div className="font-display text-lg mb-2">Comment jouer</div>
        <p className="mb-1">Utilise les boutons, ou joue directement sur le plateau :</p>
        <ul className="flex flex-col gap-1 font-bold">
          <li>👆 Touche pour tourner la pièce</li>
          <li>↔️ Glisse pour la déplacer</li>
          <li>⬇️ Lance le doigt vers le bas pour la lâcher</li>
          <li>💣 La bombe fait exploser les blocs autour d'elle</li>
        </ul>
      </div>
    </div>
  );
}

/* ---------- Historique ---------- */

function History({ theme, history, onBack, onDelete }) {
  return (
    <div className="max-w-2xl mx-auto px-5 py-10 pb-14">
      <TopBar theme={theme} onBack={onBack} backLabel="Retour" />
      <h2 className="font-display text-3xl mb-6 mt-4 text-center anim-in" style={{ color: theme.onBg }}>
        Historique des parties
      </h2>

      {history.length === 0 && <div className="text-center mt-10" style={{ color: theme.onBgFaint }}>Aucune partie terminée pour l'instant. 🎲</div>}

      <div className="flex flex-col gap-4">
        {history.map((h) => {
          const gameDef = GAMES.find((g) => g.id === h.gameId);
          return (
            <div key={h.id} className="rounded-2xl p-4 anim-in" style={{ background: "#FAF3E4", borderLeft: `6px solid ${gameDef?.accent || "#999"}` }}>
              <div className="flex items-center justify-between mb-1">
                <div className="font-display text-lg" style={{ color: "#22282A" }}>
                  {gameDef?.icon} {h.gameName}
                </div>
                <button onClick={() => onDelete(h)} className="press text-red-700 text-sm font-bold">
                  Supprimer
                </button>
              </div>
              <div className="text-xs mb-2" style={{ color: "#96741F" }}>
                {todayLabel(h.finishedAt)}
              </div>
              <div className="flex flex-wrap gap-3 mb-2">
                {h.finalScores
                  .slice()
                  .sort((a, b) => (ROUND_CONFIG[h.gameId]?.compare === "lower" ? a.score - b.score : b.score - a.score))
                  .map((s) => (
                    <div key={s.playerId} className="text-sm font-bold" style={{ color: "#5a5348" }}>
                      {s.name}: {s.score}
                    </div>
                  ))}
              </div>
              <div className="text-sm font-bold" style={{ color: "#22282A" }}>
                {h.winnerText}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Dés en 3D ---------- */

const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const FACE_POS = { 1: "rotateY(0deg)", 2: "rotateY(90deg)", 3: "rotateX(90deg)", 4: "rotateX(-90deg)", 5: "rotateY(-90deg)", 6: "rotateY(180deg)" };
const SHOW = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };

function Die3D({ rot, size = 52, kept, idle }) {
  return (
    <div style={{ width: size, height: size, perspective: 320 }}>
      <div className={idle ? "die-idle" : ""} style={{ width: size, height: size, position: "relative", transformStyle: "preserve-3d", transform: `rotateX(${rot[0]}deg) rotateY(${rot[1]}deg)`, transition: "transform .95s cubic-bezier(.2,.75,.25,1.06)" }}>
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <div
            key={f}
            className="absolute inset-0 grid grid-cols-3 p-1.5"
            style={{ transform: `${FACE_POS[f]} translateZ(${size / 2}px)`, background: kept ? "#F0C75E" : "#FFFDF7", border: `2px solid ${kept ? "#96741F" : "#D8CDB2"}`, borderRadius: 10, backfaceVisibility: "hidden" }}
          >
            {Array.from({ length: 9 }, (_, i) => (
              <span key={i} className="flex items-center justify-center">
                {PIPS[f].includes(i) && <span className="rounded-full" style={{ width: size * 0.17, height: size * 0.17, background: f === 1 ? "#C4432D" : "#22282A" }} />}
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function comboOf(dice) {
  const counts = {};
  dice.forEach((v) => (counts[v] = (counts[v] || 0) + 1));
  const c = Object.values(counts).sort((a, b) => b - a);
  const faces = Object.keys(counts).sort().join("");
  const sum = dice.reduce((a, b) => a + b, 0);
  if (c[0] === 5) return { key: "yams", label: "YAMS !", points: 50, emoji: "🤩" };
  if (faces === "12345" || faces === "23456") return { key: "grande", label: "Grande suite", points: 40, emoji: "🚀" };
  if (c[0] === 4) return { key: "carre", label: "Carré", points: sum, emoji: "🔥" };
  if (c[0] === 3 && c[1] === 2) return { key: "full", label: "Full", points: 25, emoji: "🏠" };
  if (["1234", "2345", "3456"].some((s) => s.split("").every((f) => counts[f]))) return { key: "petite", label: "Petite suite", points: 30, emoji: "🪜" };
  if (c[0] === 3) return { key: "brelan", label: "Brelan", points: sum, emoji: "👌" };
  return null;
}

/* ---------- Lanceur de dés (3 lancers, dés à conserver, secousse du téléphone) ---------- */

function DiceRoller({ player, onClose }) {
  const [dice, setDice] = useState([null, null, null, null, null]);
  const [rots, setRots] = useState(() => [0, 1, 2, 3, 4].map((i) => [-20, 25 + i * 20]));
  const [kept, setKept] = useState([false, false, false, false, false]);
  const [rollsLeft, setRollsLeft] = useState(3);
  const [rolling, setRolling] = useState(false);
  const [combo, setCombo] = useState(null);
  const rollRef = useRef(null);
  const timerRef = useRef(null);

  function rollDice() {
    if (rollsLeft <= 0 || rolling || kept.every(Boolean)) return false;
    const next = dice.map((v, i) => (kept[i] ? v : Math.floor(Math.random() * 6) + 1));
    [0, 0.09, 0.2, 0.33, 0.5, 0.7].forEach((d) => beep(220 + Math.random() * 180, 0.05, "square", 0.045, d));
    vibrate([10, 40, 10, 60, 10, 80, 20]);
    setCombo(null);
    setRolling(true);
    setDice(next);
    setRollsLeft((r) => r - 1);
    setRots((prev) =>
      prev.map((r, i) => {
        if (kept[i]) return r;
        const [tx, ty] = SHOW[next[i]];
        return [360 * (Math.ceil(r[0] / 360) + 2) + tx, 360 * (Math.ceil(r[1] / 360) + 1 + (i % 2)) + ty];
      })
    );
    timerRef.current = setTimeout(() => {
      setRolling(false);
      const c = comboOf(next);
      setCombo(c);
      if (c && c.key === "yams") {
        playFanfare();
        shake();
        announce("YAMS !", player ? `${player.name} est en feu` : "Incroyable", "🤩", "#C4432D");
        rain(["🎲", "⭐", "💰"], 46);
        fireworks(6);
        vibrate([60, 40, 60, 40, 200]);
        foundSecret("yams");
      } else if (c) {
        playTada();
        burst(window.innerWidth / 2, window.innerHeight * 0.45, [c.emoji, "✨"], 14, 9);
      }
    }, 1000);
    return true;
  }
  rollRef.current = rollDice;

  // Secouer le téléphone lance les dés (fonctionne sans autorisation sur Android).
  useEffect(() => {
    let last = null;
    let hits = 0;
    let lastHit = 0;
    let lastRoll = 0;
    function onMotion(e) {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null) return;
      const now = Date.now();
      if (last && Math.abs(a.x - last.x) + Math.abs(a.y - last.y) + Math.abs(a.z - last.z) > 22) {
        hits = now - lastHit < 500 ? hits + 1 : 1;
        lastHit = now;
        if (hits >= 3 && now - lastRoll > 1800) {
          lastRoll = now;
          hits = 0;
          if (rollRef.current()) foundSecret("shake");
        }
      }
      last = { x: a.x, y: a.y, z: a.z };
    }
    window.addEventListener("devicemotion", onMotion);
    return () => {
      window.removeEventListener("devicemotion", onMotion);
      clearTimeout(timerRef.current);
    };
  }, []);

  function toggleKeep(i) {
    if (dice[i] == null || rollsLeft === 0 || rolling) return;
    setKept((prev) => prev.map((k, idx) => (idx === i ? !k : k)));
    beep(kept[i] ? 440 : 740, 0.07, "triangle", 0.06);
    vibrate(8);
  }

  function newTurn() {
    if (rolling) return;
    setDice([null, null, null, null, null]);
    setKept([false, false, false, false, false]);
    setRollsLeft(3);
    setCombo(null);
  }

  const hasRolled = dice.some((v) => v != null);
  let help = "Appuie sur le bouton ou secoue le téléphone";
  if (rolling) help = "Ça roule...";
  else if (hasRolled && rollsLeft > 0) help = "Touche les dés que tu veux garder";
  else if (hasRolled) help = "C'est fini, note ton score sur la feuille";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4" style={{ background: "rgba(8,12,10,0.65)" }}>
      <div className="pop-in rounded-3xl px-4 py-6 text-center shadow-2xl w-full" style={{ background: "#FAF3E4", maxWidth: 420 }}>
        <div className="font-display text-2xl" style={{ color: "#22282A" }}>
          {player ? `${avatarFor(player).emoji} À ${player.name} de lancer` : "🎲 Lancer de dés"}
        </div>
        <div className="text-sm mb-4" style={{ color: "#5a5348" }}>
          {help}
        </div>

        <div className="rounded-2xl mb-3 flex justify-center items-center gap-2" style={{ background: "radial-gradient(circle at 50% 30%, #2A6B53, #17402F)", height: 118, boxShadow: "inset 0 3px 12px rgba(0,0,0,.45)" }}>
          {dice.map((v, i) => (
            <button
              key={i}
              onClick={() => toggleKeep(i)}
              disabled={v == null}
              aria-label={v == null ? "Dé pas encore lancé" : `Dé ${v}${kept[i] ? ", gardé" : ""}`}
              className={rolling && !kept[i] ? "die-throw" : ""}
              style={{ animationDelay: `${i * 45}ms`, transform: kept[i] ? "translateY(-14px)" : "none", transition: "transform .25s cubic-bezier(.34,1.56,.64,1)" }}
            >
              <Die3D rot={rots[i]} kept={kept[i]} idle={v == null} size={48} />
            </button>
          ))}
        </div>

        <div className="flex items-center justify-center mb-3" style={{ minHeight: 44 }}>
          {combo && !rolling && (
            <div key={combo.key + rollsLeft} className="pop-in px-4 py-2 rounded-2xl font-display text-lg text-white" style={{ background: combo.key === "yams" ? "#C4432D" : "#22795F" }}>
              {combo.emoji} {combo.label} : {combo.points} pts
            </div>
          )}
        </div>

        <button onClick={rollDice} disabled={rollsLeft === 0 || rolling || kept.every(Boolean)} className="press w-full py-3 rounded-2xl font-display text-lg text-white mb-2" style={{ background: "#96741F", opacity: rollsLeft === 0 || kept.every(Boolean) ? 0.4 : 1 }}>
          {hasRolled ? `Relancer (${rollsLeft} restant${rollsLeft > 1 ? "s" : ""})` : "Lancer les 5 dés"}
        </button>
        <div className="flex gap-2">
          <button onClick={newTurn} className="press flex-1 py-3 rounded-2xl font-bold" style={{ background: "#EFE7D4", color: "#5a5348" }}>
            Recommencer
          </button>
          <button onClick={onClose} className="press flex-1 py-3 rounded-2xl font-display text-white" style={{ background: "#22795F" }}>
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Podium de fin de partie ---------- */

function Podium({ finalScores, players, lowerWins }) {
  const better = (a, b) => (lowerWins ? a < b : a > b);
  const ranked = finalScores
    .map((s) => ({ ...s, rank: 1 + finalScores.filter((o) => better(o.score, s.score)).length, player: players.find((p) => p.id === s.playerId) || { name: s.name } }))
    .sort((a, b) => a.rank - b.rank);
  const top = ranked.slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean);
  const heights = { 1: 92, 2: 62, 3: 40 };
  const colors = { 1: "#D4A537", 2: "#9AA5AB", 3: "#B77B4B" };
  return (
    <div className="mb-5">
      <div className="flex items-end justify-center gap-2" style={{ minHeight: 176 }}>
        {order.map((s) => (
          <div key={s.playerId} className="flex flex-col items-center" style={{ width: 84 }}>
            <div className="pop-in" style={{ animationDelay: `${(4 - Math.min(3, s.rank)) * 0.5}s` }}>
            <div className={`relative text-4xl ${s.rank === 1 ? "dancer" : "bob"}`}>
              {avatarFor(s.player).emoji}
              {s.rank === 1 && (
                <span className="absolute text-2xl" style={{ left: "50%", top: -20, transform: "translateX(-50%) rotate(8deg)" }}>
                  👑
                </span>
              )}
            </div>
            </div>
            <div className="text-xs font-bold truncate w-full text-center" style={{ color: "#22282A" }}>
              {s.name}
            </div>
            <div className="podium-rise w-full rounded-t-xl flex flex-col items-center pt-1 text-white overflow-hidden" style={{ height: heights[s.rank] || 40, background: colors[s.rank] || colors[3], animationDelay: `${(4 - Math.min(3, s.rank)) * 0.5 - 0.25}s` }}>
              <span className="font-display text-xl" style={{ lineHeight: 1.1, color: "#22282A" }}>
                {s.score}
              </span>
            </div>
          </div>
        ))}
      </div>
      {ranked.length > 3 && (
        <div className="flex justify-center gap-4 mt-2 text-xs font-bold" style={{ color: "#5a5348" }}>
          {ranked.slice(3).map((s) => (
            <span key={s.playerId}>
              {avatarFor(s.player).emoji} {s.name} : {s.score}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function WinCelebration({ celebration, onClose }) {
  const trailRef = useRef(null);
  const skyRef = useRef(null);
  const [phase, setPhase] = useState(REDUCED_MOTION ? "podium" : "drum"); // drum, hero, podium
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const [face, setFace] = useState(0);
  const winners = celebration.winners.length ? celebration.winners : [{ id: "bravo", name: "Bravo" }];
  const color = avatarFor(winners[0]).color;
  const names = winners.map((p) => p.name).join(" et ");

  // Déroulé : roulement de tambour, révélation du gagnant, puis podium.
  useEffect(() => {
    if (phase === "drum") {
      const spin = setInterval(() => setFace((f) => f + 1), 95);
      for (let i = 0; i < 24; i++) beep(95 + (i % 2) * 18, 0.05, "triangle", 0.05 + i * 0.004, i * 0.065);
      vibrate([20, 40, 20, 40, 20, 40, 20, 40, 20, 40, 20, 40, 20]);
      const next = setTimeout(() => setPhase("hero"), 1650);
      return () => {
        clearInterval(spin);
        clearTimeout(next);
      };
    }
    if (phase === "hero") {
      [523, 523, 523, 659, 784, 659, 784, 1046].forEach((f, i) => beep(f, i === 7 ? 0.6 : 0.14, "triangle", 0.08, [0, 0.12, 0.24, 0.36, 0.52, 0.68, 0.8, 0.94][i]));
      beep(65, 0.5, "sine", 0.14);
      vibrate([80, 50, 40, 50, 160]);
      const cry = setTimeout(() => {
        playAnimal(winners[0]);
        animalOf(winners[0]).party();
      }, 1300);
      const next = setTimeout(() => setPhase("podium"), 3900);
      return () => {
        clearTimeout(cry);
        clearTimeout(next);
      };
    }
    [0.5, 1, 1.5].forEach((t, i) => beep([330, 440, 660][i], 0.16, "triangle", 0.07, t));
    return undefined;
  }, [phase]);

  useEffect(() => {
    if (REDUCED_MOTION) return undefined;
    const trail = trailRef.current.getContext("2d");
    const sky = skyRef.current.getContext("2d");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let w;
    let h;
    function resize() {
      w = window.innerWidth;
      h = window.innerHeight;
      [trailRef.current, skyRef.current].forEach((c) => {
        c.width = w * dpr;
        c.height = h * dpr;
        c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
      });
    }
    resize();

    // Une « carte » par gagnant, qui rebondit en laissant sa trace comme à la fin du solitaire.
    const S = 58;
    const cards = winners.map((p) => {
      const c = document.createElement("canvas");
      c.width = c.height = S * 2;
      const x = c.getContext("2d");
      x.scale(2, 2);
      x.beginPath();
      x.roundRect(1.5, 1.5, S - 3, S - 3, 12);
      x.fillStyle = avatarFor(p).color;
      x.fill();
      x.lineWidth = 3;
      x.strokeStyle = "white";
      x.stroke();
      drawEmoji(x, avatarFor(p).emoji, S / 2, S / 2, 36);
      return c;
    });
    const COLORS = ["#F7D154", "#F2716B", "#5AA3E8", "#7CC36A", "#B57BD9", "#FFFFFF", color];
    let flying = [];
    let launched = 0;
    let launchAt = 0;
    let fadeAt = 0;
    let rockets = [];
    let rocketAt = 0;
    let sparks = [];
    let confetti = [];
    let started = false;
    let last = performance.now();
    let raf;

    function cannon(x, dir) {
      for (let i = 0; i < 46; i++)
        confetti.push({ x, y: h + 10, vx: dir * (2 + Math.random() * 9), vy: -(h / 62) * (0.6 + Math.random() * 0.75), rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, c: pick(COLORS), s: 6 + Math.random() * 6, f: Math.random() * 6 });
    }
    function tick(now) {
      const k = Math.min(3, (now - last) / 16.7);
      last = now;
      sky.clearRect(0, 0, w, h);
      if (phaseRef.current !== "drum") {
        if (!started) {
          started = true;
          cannon(-5, 1);
          cannon(w + 5, -1);
          launchAt = now + 500;
        }
        const calm = phaseRef.current === "podium";
        if (now > launchAt && flying.length < 3) {
          const dir = launched % 2 ? -1 : 1;
          flying.push({ card: cards[launched % cards.length], x: w / 2 - S / 2, y: calm ? -S : h * 0.3, vx: dir * (1.6 + Math.random() * 3.6), vy: -Math.random() * 7 });
          launched += 1;
          launchAt = now + (calm ? 1300 : 420);
        }
        if (now > fadeAt) {
          fadeAt = now + 160;
          trail.globalCompositeOperation = "destination-out";
          trail.fillStyle = "rgba(0,0,0,.05)";
          trail.fillRect(0, 0, w, h);
          trail.globalCompositeOperation = "source-over";
        }
        flying = flying.filter((b) => {
          const parts = Math.max(1, Math.round(k * 1.5));
          for (let i = 0; i < parts; i++) {
            const d = k / parts;
            b.vy += 0.5 * d;
            b.x += b.vx * d;
            b.y += b.vy * d;
            if (b.y + S > h) {
              b.y = h - S;
              b.vy *= -0.84;
            }
            b.gap = (b.gap ?? 99) + Math.hypot(b.vx, b.vy) * d;
            if (b.gap > 15) {
              b.gap = 0;
              trail.drawImage(b.card, b.x, b.y, S, S);
            }
          }
          return b.x > -S && b.x < w;
        });
        if (now > rocketAt) {
          rocketAt = now + (calm ? 1500 : 480) + Math.random() * 300;
          rockets.push({ x: w * (0.12 + Math.random() * 0.76), y: h, to: h * (0.08 + Math.random() * 0.3), c: pick(COLORS) });
        }
      }
      rockets = rockets.filter((r) => {
        r.y -= (h / 42) * k;
        sky.fillStyle = "#FFE9A8";
        sky.fillRect(r.x - 1.5, r.y, 3, 16);
        if (r.y > r.to) return true;
        const ring = Math.random() < 0.4;
        for (let i = 0; i < 44; i++) {
          const a = (i / 44) * 6.283;
          const v = ring ? 5 : 1.5 + Math.random() * 4.5;
          sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, c: Math.random() < 0.2 ? "#FFFFFF" : r.c, life: 1 });
        }
        beep(70 + Math.random() * 50, 0.2, "sine", 0.06);
        return false;
      });
      sky.globalCompositeOperation = "lighter";
      sky.lineWidth = 2.5;
      sky.lineCap = "round";
      sparks = sparks.filter((s) => {
        s.life -= 0.017 * k;
        if (s.life <= 0) return false;
        s.vx *= Math.pow(0.97, k);
        s.vy = s.vy * Math.pow(0.97, k) + 0.05 * k;
        s.x += s.vx * k;
        s.y += s.vy * k;
        sky.globalAlpha = s.life;
        sky.strokeStyle = s.c;
        sky.beginPath();
        sky.moveTo(s.x, s.y);
        sky.lineTo(s.x - s.vx * 3, s.y - s.vy * 3);
        sky.stroke();
        return true;
      });
      sky.globalAlpha = 1;
      sky.globalCompositeOperation = "source-over";
      confetti = confetti.filter((c) => {
        c.vx *= Math.pow(0.98, k);
        c.vy = Math.min(2.6, c.vy + 0.24 * k);
        c.x += (c.vx + Math.sin(now / 300 + c.f) * 0.7) * k;
        c.y += c.vy * k;
        c.rot += c.vr * k;
        if (c.vy > 0 && c.y > h + 20) return false;
        sky.save();
        sky.translate(c.x, c.y);
        sky.rotate(c.rot);
        sky.scale(1, Math.cos(now / 130 + c.f));
        sky.fillStyle = c.c;
        sky.fillRect(-c.s / 2, -c.s * 0.8, c.s, c.s * 1.6);
        sky.restore();
        return true;
      });
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [celebration]);

  const candidate = celebration.players[face % celebration.players.length] || winners[0];
  return (
    <div className="fixed inset-0 z-50 overflow-hidden" style={{ background: "#10171F" }} onClick={() => phase !== "podium" && setPhase(phase === "drum" ? "hero" : "podium")}>
      {phase === "drum" ? (
        <>
          <div className="spot" style={{ left: "8%", "--a": "-26deg", "--b": "30deg" }} />
          <div className="spot" style={{ right: "8%", "--a": "26deg", "--b": "-30deg" }} />
        </>
      ) : (
        <div className="win-rays" style={{ background: `repeating-conic-gradient(${color} 0 12deg, transparent 12deg 24deg)` }} />
      )}
      <canvas ref={trailRef} className="absolute inset-0" style={{ width: "100%", height: "100%" }} />
      <canvas ref={skyRef} className="absolute inset-0 pointer-events-none" style={{ width: "100%", height: "100%" }} />

      {phase === "drum" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
          <div className="font-display text-3xl text-white mb-4">Et la victoire revient à...</div>
          <div className="wiggle" style={{ fontSize: 110, lineHeight: 1.2 }}>
            {avatarFor(candidate).emoji}
          </div>
          <div className="text-4xl mt-4 rumble">🥁</div>
        </div>
      )}

      {phase === "hero" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 pointer-events-none">
          <div className="win-flash" />
          <div className="flex justify-center">
            {winners.map((p) => (
              <div key={p.id} className="win-boom relative">
                <span className="win-crown">👑</span>
                <span className="dancer" style={{ fontSize: winners.length > 2 ? 76 : winners.length > 1 ? 104 : 150, lineHeight: 1.15 }}>
                  {avatarFor(p).emoji}
                </span>
              </div>
            ))}
          </div>
          <div className="win-name font-display text-white" style={{ fontSize: names.length > 14 ? 34 : 52, background: color }}>
            {names}
          </div>
          <div className="win-sub font-display text-2xl text-white">{winners.length > 1 ? "gagnent la partie !" : "gagne la partie !"}</div>
        </div>
      )}

      {phase === "podium" && (
        <div className="absolute inset-0 flex items-center justify-center px-5">
          <div className="win-panel rounded-3xl px-5 py-6 text-center shadow-2xl w-full overflow-y-auto" style={{ background: "#FAF3E4", maxWidth: 400, maxHeight: "88vh", border: `5px solid ${color}` }}>
            <div className="font-display text-3xl mb-2" style={{ color: "#22282A" }}>
              Bravo {names} !
            </div>
            <Podium finalScores={celebration.finalScores} players={celebration.players} lowerWins={celebration.lowerWins} />
            <button onClick={onClose} className="press shine relative overflow-hidden w-full px-6 py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#22795F" }}>
              Retour à l'accueil
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
