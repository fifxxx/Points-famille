import React, { useState, useEffect, useCallback, useRef } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db, SHARED_DOC_PATH } from "./firebase";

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
  { id: "uno", name: "Uno", accent: "#E63946", accentDark: "#9C1C2B", icon: "🔄", tagline: "Premier à 500 points" },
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
    targetHint: "Premier à 500 points gagne. À chaque manche, le gagnant marque les points des cartes restantes dans la main des autres (chiffres = valeur faciale, +2/Passe-tour/Inverse = 20, Joker/+4 = 50).",
    endWhen: (totals) => Object.values(totals).some((v) => v >= 500),
  },
};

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
  return { name: player.name, emoji: "🎉", color: "#8A8A8A" };
}

function pickWinnerIds(totals, compare) {
  const vals = Object.values(totals);
  if (!vals.length) return [];
  const best = compare === "higher" ? Math.max(...vals) : Math.min(...vals);
  return Object.entries(totals)
    .filter(([, v]) => v === best)
    .map(([id]) => id);
}

/* ---------- Synchronisation Firebase (temps réel, partagée avec toute la famille) ---------- */

const sharedDocRef = doc(db, ...SHARED_DOC_PATH);

function saveShared(partial) {
  setDoc(sharedDocRef, partial, { merge: true }).catch((e) => console.error("Erreur Firebase", e));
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
  const [theme, setTheme] = useState(() => THEMES[localStorage.getItem("theme-pref") || "night"]);
  const [celebration, setCelebration] = useState(null);

  const MAX_ACTIVE_GAMES = 3;

  useEffect(() => {
    const unsub = onSnapshot(
      sharedDocRef,
      (snap) => {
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
  }

  function startSetup(gameId) {
    if (activeGames.length >= MAX_ACTIVE_GAMES) return;
    setPendingGameId(gameId);
    setView("setup");
  }

  function beginGame(players) {
    const gameDef = GAMES.find((g) => g.id === pendingGameId);
    const data = pendingGameId === "yams" ? { scores: {} } : { rounds: [] };
    const game = {
      id: uid(),
      gameId: pendingGameId,
      gameName: gameDef.name,
      players,
      data,
      startedAt: new Date().toISOString(),
    };
    persistActiveGames([...activeGames, game]);
    setOpenGameId(game.id);
    setView("game");
  }

  function resumeActive(id) {
    setOpenGameId(id);
    setView("game");
  }

  function abandonActive(id) {
    persistActiveGames(activeGames.filter((g) => g.id !== id));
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
    setCelebration({ winners, winnerText, finalScores, winnerIds });
  }

  function closeCelebration() {
    setCelebration(null);
    setView("home");
  }

  function deleteHistoryEntry(id) {
    persistHistory(history.filter((h) => h.id !== id));
  }

  const fontImport = (
    <style>{`
      @import url('https://fonts.googleapis.com/css2?family=Baloo+2:wght@500;700;800&family=Nunito:wght@400;600;700;800&display=swap');
      .font-display { font-family: 'Baloo 2', cursive; }
      .font-body { font-family: 'Nunito', sans-serif; }
      body { margin: 0; }
      @keyframes floatIn { from { opacity:0; transform: translateY(10px);} to {opacity:1; transform: translateY(0);} }
      .anim-in { animation: floatIn .35s ease-out both; }
    `}</style>
  );

  if (!ready) {
    return (
      <div style={{ background: THEMES.night.bgMain }} className="min-h-screen flex items-center justify-center font-body">
        {fontImport}
        <div className="text-4xl animate-bounce">🎲</div>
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
    <div style={{ background: theme.bgMain, transition: "background .3s ease" }} className="min-h-screen font-body relative">
      {fontImport}
      <ThemeToggle theme={theme} onToggle={toggleTheme} />
      <div
        style={{
          backgroundImage: `radial-gradient(circle at 20% 20%, ${theme.bgGlow1} 0, transparent 40%), radial-gradient(circle at 80% 60%, ${theme.bgGlow2} 0, transparent 45%)`,
        }}
        className="min-h-screen"
      >
        {view === "home" && (
          <Home
            theme={theme}
            activeGames={activeGames}
            maxActiveGames={MAX_ACTIVE_GAMES}
            onPick={startSetup}
            onResume={resumeActive}
            onAbandon={abandonActive}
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
        {view === "history" && <History theme={theme} history={history} onBack={() => setView("home")} onDelete={deleteHistoryEntry} />}
      </div>

      {celebration && <WinCelebration celebration={celebration} onClose={closeCelebration} />}
    </div>
  );
}

/* ---------- Bouton jour / nuit ---------- */

function ThemeToggle({ theme, onToggle }) {
  return (
    <button
      onClick={onToggle}
      className="fixed top-4 right-4 z-30 w-12 h-12 rounded-full flex items-center justify-center text-2xl shadow-xl transition-transform hover:scale-110"
      style={{ background: theme.toggleBg, border: `2px solid ${theme.onBgFaint}` }}
      title={theme.key === "night" ? "Passer en mode jour" : "Passer en mode nuit"}
    >
      {theme.icon}
    </button>
  );
}

/* ---------- Écran d'accueil ---------- */

function Home({ theme, activeGames, maxActiveGames, onPick, onResume, onAbandon, onHistory }) {
  const rotations = [-3, 2, -2, 3];
  const atLimit = activeGames.length >= maxActiveGames;
  return (
    <div className="max-w-3xl mx-auto px-5 py-10">
      <div className="text-center mb-8 anim-in">
        <div className="text-5xl mb-2">🏆</div>
        <h1 className="font-display text-4xl" style={{ letterSpacing: "0.5px", color: theme.onBg }}>
          Marque-points de la famille
        </h1>
        <p className="mt-2" style={{ color: theme.onBgSoft }}>
          Choisissez un jeu pour lancer une partie
        </p>
      </div>

      {activeGames.length > 0 && (
        <div className="flex flex-col gap-3 mb-8">
          {activeGames.map((g) => (
            <div key={g.id} className="anim-in rounded-2xl p-5 flex items-center justify-between gap-4" style={{ background: "#FAF3E4", border: "3px dashed #96741F" }}>
              <div>
                <div className="font-display text-xl" style={{ color: "#22282A" }}>
                  {g.gameName}
                </div>
                <div className="text-sm" style={{ color: "#5a5348" }}>
                  {g.players.map((p) => avatarFor(p).emoji).join(" ")} — {g.players.map((p) => p.name).join(", ")}
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => onResume(g.id)} className="px-4 py-2 rounded-xl font-bold text-white" style={{ background: "#2E9E7E" }}>
                  Reprendre
                </button>
                <button onClick={() => onAbandon(g.id)} className="px-3 py-2 rounded-xl font-bold" style={{ background: "transparent", color: "#8C2F1F" }}>
                  Abandonner
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {atLimit && (
        <div className="text-center text-sm mb-4 anim-in" style={{ color: theme.onBgFaint }}>
          {maxActiveGames} parties en cours maximum — termine ou abandonne une partie ci-dessus pour en commencer une nouvelle.
        </div>
      )}

      <div className="grid grid-cols-2 gap-5">
        {GAMES.map((g, i) => (
          <button
            key={g.id}
            onClick={() => !atLimit && onPick(g.id)}
            disabled={atLimit}
            className="anim-in text-left rounded-2xl p-5 shadow-xl transition-transform hover:scale-105 hover:rotate-0"
            style={{
              background: `linear-gradient(160deg, ${g.accent}, ${g.accentDark})`,
              transform: `rotate(${rotations[i % rotations.length]}deg)`,
              animationDelay: `${i * 60}ms`,
              opacity: atLimit ? 0.45 : 1,
              cursor: atLimit ? "not-allowed" : "pointer",
            }}
          >
            <div className="text-4xl mb-3">{g.icon}</div>
            <div className="font-display text-2xl text-white">{g.name}</div>
            <div className="text-white/80 text-sm mt-1">{g.tagline}</div>
          </button>
        ))}
      </div>

      <div className="text-center mt-10">
        <button onClick={onHistory} className="underline font-bold" style={{ color: theme.onBgSoft }}>
          📜 Voir l'historique des parties
        </button>
      </div>
    </div>
  );
}

/* ---------- Écran de préparation des joueurs ---------- */

function Setup({ theme, gameId, onCancel, onStart }) {
  const gameDef = GAMES.find((g) => g.id === gameId);
  const [selected, setSelected] = useState([]);
  const [customName, setCustomName] = useState("");

  function toggleFamily(member) {
    const exists = selected.find((p) => p.familyKey === member.key);
    if (exists) {
      setSelected(selected.filter((p) => p.familyKey !== member.key));
    } else {
      if (selected.length >= 5) return;
      setSelected([...selected, { id: uid(), name: member.name, familyKey: member.key }]);
    }
  }

  function addCustom() {
    const name = customName.trim();
    if (!name || selected.length >= 5) return;
    setSelected([...selected, { id: uid(), name }]);
    setCustomName("");
  }

  function removeCustom(id) {
    setSelected(selected.filter((p) => p.id !== id));
  }

  const canStart = selected.length >= 2 && selected.length <= 5;

  return (
    <div className="max-w-2xl mx-auto px-5 py-10">
      <button onClick={onCancel} className="mb-4 font-bold" style={{ color: theme.onBgSoft }}>
        ← Retour
      </button>
      <div className="text-center mb-6 anim-in">
        <div className="text-4xl mb-1">{gameDef.icon}</div>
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
                className="flex flex-col items-center gap-1 px-3 py-2 rounded-2xl transition-transform"
                style={{
                  background: active ? m.color : "#EFE7D4",
                  transform: active ? "scale(1.08)" : "scale(1)",
                  boxShadow: active ? "0 4px 0 rgba(0,0,0,0.15)" : "none",
                }}
              >
                <span className="text-3xl">{m.emoji}</span>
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
            className="flex-1 px-3 py-2 rounded-xl outline-none"
            style={{ border: "2px solid #D8CDB2", background: "white" }}
          />
          <button onClick={addCustom} className="px-4 py-2 rounded-xl font-bold text-white" style={{ background: "#96741F" }}>
            Ajouter
          </button>
        </div>

        {selected.filter((p) => !p.familyKey).length > 0 && (
          <div className="flex flex-wrap gap-2 mt-2">
            {selected
              .filter((p) => !p.familyKey)
              .map((p) => (
                <span key={p.id} className="px-3 py-1 rounded-full text-sm font-bold flex items-center gap-2" style={{ background: "#EFE7D4", color: "#5a5348" }}>
                  🎉 {p.name}
                  <button onClick={() => removeCustom(p.id)} className="text-red-700">
                    ✕
                  </button>
                </span>
              ))}
          </div>
        )}
      </div>

      <button
        disabled={!canStart}
        onClick={() => onStart(selected)}
        className="w-full mt-6 py-4 rounded-2xl font-display text-xl text-white transition-opacity"
        style={{ background: canStart ? gameDef.accent : "#5a5348", opacity: canStart ? 1 : 0.5 }}
      >
        {canStart ? `C'est parti ! (${selected.length} joueurs)` : "Choisissez 2 à 5 joueurs"}
      </button>
    </div>
  );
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
  return (
    <div className="max-w-4xl mx-auto px-4 pt-6 flex items-center justify-between">
      <button onClick={onQuit} className="font-bold" style={{ color: theme.onBgSoft }}>
        ← Accueil
      </button>
      <div className="font-display text-2xl flex items-center gap-2" style={{ color: theme.onBg }}>
        <span>{gameDef.icon}</span> {game.gameName}
      </div>
      <div style={{ width: 70 }} />
    </div>
  );
}

function PlayerChip({ theme, player }) {
  const a = avatarFor(player);
  return (
    <div className="flex flex-col items-center gap-1">
      <div className="w-10 h-10 rounded-full flex items-center justify-center text-xl shrink-0" style={{ background: a.color, boxShadow: "0 2px 0 rgba(0,0,0,0.2)" }}>
        {a.emoji}
      </div>
      <div className="text-[11px] font-bold truncate max-w-[64px] text-center" style={{ color: theme.onBgSoft }}>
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

  function setScore(playerId, catKey, value) {
    const next = {
      ...game,
      data: {
        scores: {
          ...scores,
          [playerId]: { ...(scores[playerId] || {}), [catKey]: value === "" ? undefined : Number(value) },
        },
      },
    };
    onUpdate(next);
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

  function handleFinish() {
    const totals = Object.fromEntries(players.map((p) => [p.id, total(p.id)]));
    const finalScores = players.map((p) => ({ playerId: p.id, name: p.name, score: totals[p.id] }));
    const winnerIds = pickWinnerIds(totals, "higher");
    const winnerNames = finalScores.filter((s) => winnerIds.includes(s.playerId)).map((s) => s.name);
    onRequestFinish(`${winnerNames.join(" et ")} 🏆 (${totals[winnerIds[0]]} pts)`, finalScores, winnerIds);
  }

  return (
    <div className="pb-14">
      <Header theme={theme} game={game} onQuit={onQuit} />
      <div className="max-w-4xl mx-auto px-4 mt-5">
        <div className="flex justify-center mb-4 anim-in">
          <button
            onClick={() => setShowDice(true)}
            className="px-5 py-2 rounded-2xl font-display text-lg text-white shadow-lg"
            style={{ background: "#96741F" }}
          >
            🎲 Lancer les dés
          </button>
        </div>
        <div className="rounded-2xl overflow-hidden anim-in" style={{ background: "#FAF3E4", border: "3px solid #D4A537" }}>
          <div className="grid" style={{ gridTemplateColumns: `1fr repeat(${players.length}, minmax(64px,1fr))` }}>
            <div className="p-2" />
            {players.map((p) => (
              <div key={p.id} className="p-2 flex justify-center border-b" style={{ borderColor: "#E6D9B8" }}>
                <PlayerChip theme={{ onBgSoft: "#5a5348" }} player={p} />
              </div>
            ))}

            {YAMS_CATEGORIES.map((cat, idx) => (
              <React.Fragment key={cat.key}>
                <div className="px-3 py-2 text-sm font-bold flex items-center gap-1" style={{ color: "#5a5348", background: idx % 2 ? "#F3ECDA" : "transparent" }}>
                  {cat.label}
                  {cat.fixed && (
                    <span className="text-xs font-normal" style={{ color: "#96741F" }}>
                      ({cat.fixed} pts)
                    </span>
                  )}
                </div>
                {players.map((p) => (
                  <div key={p.id} className="flex items-center justify-center border-l" style={{ background: idx % 2 ? "#F3ECDA" : "transparent", borderColor: "#E6D9B8" }}>
                    <input
                      type="number"
                      value={(scores[p.id] || {})[cat.key] ?? ""}
                      onChange={(e) => setScore(p.id, cat.key, e.target.value)}
                      className="w-14 text-center py-2 outline-none bg-transparent font-bold"
                      style={{ color: "#22282A" }}
                      placeholder={cat.fixed ? String(cat.fixed) : "–"}
                    />
                  </div>
                ))}
                {cat.key === "six" && (
                  <>
                    <div className="px-3 py-2 text-sm font-bold italic" style={{ color: "#96741F" }}>
                      Sous-total
                    </div>
                    {players.map((p) => (
                      <div key={p.id} className="flex items-center justify-center font-bold" style={{ color: "#96741F" }}>
                        {upperSum(p.id)}
                      </div>
                    ))}
                    <div className="px-3 py-2 text-sm italic" style={{ color: "#96741F" }}>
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
                {total(p.id)}
              </div>
            ))}
          </div>
        </div>

        <button onClick={handleFinish} className="w-full mt-6 py-4 rounded-2xl font-display text-xl text-white" style={{ background: "#D4A537" }}>
          Terminer la partie 🏆
        </button>
      </div>
      {showDice && <DiceRoller onClose={() => setShowDice(false)} />}
    </div>
  );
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
                {raw} / {target}
              </span>
            </div>
            <div className="relative h-7 rounded-full" style={{ background: "rgba(255,255,255,0.15)" }}>
              <div
                className="h-7 rounded-full"
                style={{
                  width: `${pct}%`,
                  background: danger ? "linear-gradient(90deg,#E0752E,#C4432D)" : a.color,
                  transition: "width .6s ease-out, background .4s ease",
                }}
              />
              <div
                className="absolute top-1/2 text-2xl"
                style={{ left: `${avatarPct}%`, transform: "translate(-50%, -50%)", transition: "left .6s ease-out" }}
              >
                {a.emoji}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Mini plateau Mille Bornes (avatars qui avancent vers 1000) ---------- */

function MilleBornesTrack({ players, totals, theme, target }) {
  return (
    <div className="mb-6 anim-in rounded-2xl p-4" style={{ background: "rgba(255,255,255,0.08)" }}>
      <div className="flex flex-col gap-4">
        {players.map((p) => {
          const a = avatarFor(p);
          const raw = Math.max(0, totals[p.id] || 0);
          const pct = Math.max(3, Math.min(97, (raw / target) * 100));
          return (
            <div key={p.id} className="flex items-center gap-2">
              <span className="text-[11px] font-bold w-16 truncate" style={{ color: theme.onBgSoft }}>
                {p.name}
              </span>
              <div className="relative flex-1 h-8">
                <div
                  className="absolute left-0 right-0 rounded-full"
                  style={{ top: "50%", height: 3, transform: "translateY(-50%)", background: "repeating-linear-gradient(90deg, rgba(255,255,255,0.4) 0 12px, transparent 12px 24px)" }}
                />
                <div
                  className="absolute top-1/2 text-2xl"
                  style={{ left: `${pct}%`, transform: "translate(-50%, -50%)", transition: "left .6s ease-out" }}
                >
                  {a.emoji}
                </div>
              </div>
              <span className="text-[11px] font-bold" style={{ color: theme.onBgFaint }}>
                {raw}
              </span>
            </div>
          );
        })}
      </div>
      <div className="text-center text-xs mt-2" style={{ color: theme.onBgFaint }}>
        0 ─────────────────────── 🏁 {target}
      </div>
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

    if (cfg.endWhen) {
      const totals = computeTotals(newRounds);
      if (cfg.endWhen(totals)) {
        finishWithTotals(totals);
      }
    }
  }

  function removeRound(idx) {
    const next = { ...game, data: { rounds: rounds.filter((_, i) => i !== idx) } };
    onUpdate(next);
  }

  function handleManualFinish() {
    finishWithTotals(computeTotals(rounds));
  }

  const t = computeTotals(rounds);
  const bestVal = players.length ? (cfg.compare === "higher" ? Math.max(...players.map((p) => t[p.id])) : Math.min(...players.map((p) => t[p.id]))) : 0;

  return (
    <div className="pb-14">
      <Header theme={theme} game={game} onQuit={onQuit} />
      <div className="max-w-3xl mx-auto px-4 mt-5">
        <div className="flex justify-center gap-4 mb-5 flex-wrap anim-in">
          {players.map((p) => (
            <div key={p.id} className="flex flex-col items-center gap-1">
              <PlayerChip theme={theme} player={p} />
              <div
                className="font-display text-xl px-3 py-1 rounded-xl mt-1"
                style={{ background: t[p.id] === bestVal ? gameDef.accent : "#FAF3E4", color: t[p.id] === bestVal ? "white" : "#22282A" }}
              >
                {t[p.id]}
              </div>
            </div>
          ))}
        </div>

        {game.gameId === "skyjo" && <SkyjoGauges players={players} totals={t} theme={theme} target={cfg.target} />}
        {game.gameId === "millebornes" && <MilleBornesTrack players={players} totals={t} theme={theme} target={cfg.target} />}

        {cfg.targetHint && (
          <div className="text-center text-sm mb-4" style={{ color: theme.onBgFaint }}>
            {cfg.targetHint}
          </div>
        )}

        <div className="rounded-2xl overflow-hidden anim-in" style={{ background: "#FAF3E4" }}>
          <div className="grid" style={{ gridTemplateColumns: `50px repeat(${players.length}, 1fr)` }}>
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
                  <button onClick={() => removeRound(idx)} className="text-red-700 opacity-60">
                    ✕
                  </button>
                </div>
                {players.map((p) => (
                  <div key={p.id} className="flex items-center justify-center py-2 font-bold border-l" style={{ background: idx % 2 ? "#F3ECDA" : "transparent", borderColor: "#E6D9B8", color: "#22282A" }}>
                    {r[p.id]}
                  </div>
                ))}
              </React.Fragment>
            ))}

            <div className="flex items-center justify-center text-xs font-bold" style={{ color: "#96741F" }}>
              +
            </div>
            {players.map((p) => (
              <div key={p.id} className="flex items-center justify-center border-l" style={{ borderColor: "#E6D9B8" }}>
                <input
                  type="number"
                  value={draft[p.id]}
                  onChange={(e) => setDraft({ ...draft, [p.id]: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && addRound()}
                  className="w-14 text-center py-2 outline-none bg-transparent font-bold"
                  style={{ color: "#22282A" }}
                  placeholder="0"
                />
              </div>
            ))}
          </div>
        </div>

        <button onClick={addRound} className="w-full mt-4 py-3 rounded-2xl font-display text-lg text-white" style={{ background: gameDef.accent }}>
          Ajouter la manche {rounds.length + 1}
        </button>

        <button onClick={handleManualFinish} className="w-full mt-3 py-4 rounded-2xl font-display text-xl" style={{ background: "#FAF3E4", color: "#22282A" }}>
          Terminer la partie 🏆
        </button>
      </div>
    </div>
  );
}

/* ---------- Historique ---------- */

function History({ theme, history, onBack, onDelete }) {
  return (
    <div className="max-w-2xl mx-auto px-5 py-10 pb-14">
      <button onClick={onBack} className="mb-4 font-bold" style={{ color: theme.onBgSoft }}>
        ← Retour
      </button>
      <h2 className="font-display text-3xl mb-6 text-center" style={{ color: theme.onBg }}>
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
                <button onClick={() => onDelete(h.id)} className="text-red-700 text-sm font-bold">
                  Supprimer
                </button>
              </div>
              <div className="text-xs mb-2" style={{ color: "#96741F" }}>
                {todayLabel(h.finishedAt)}
              </div>
              <div className="flex flex-wrap gap-3 mb-2">
                {h.finalScores
                  .slice()
                  .sort((a, b) => b.score - a.score)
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

/* ---------- Lanceur de dés (3 lancers, dés à conserver) ---------- */

const DICE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

function DiceRoller({ onClose }) {
  const [dice, setDice] = useState([null, null, null, null, null]);
  const [kept, setKept] = useState([false, false, false, false, false]);
  const [rollsLeft, setRollsLeft] = useState(3);

  function rollDice() {
    if (rollsLeft <= 0) return;
    setDice((prev) => prev.map((v, i) => (kept[i] ? v : Math.floor(Math.random() * 6) + 1)));
    setRollsLeft((r) => r - 1);
  }

  function toggleKeep(i) {
    if (dice[i] == null || rollsLeft === 0) return;
    setKept((prev) => prev.map((k, idx) => (idx === i ? !k : k)));
  }

  function newTurn() {
    setDice([null, null, null, null, null]);
    setKept([false, false, false, false, false]);
    setRollsLeft(3);
  }

  const hasRolled = dice.some((v) => v != null);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-6" style={{ background: "rgba(8,12,10,0.6)" }}>
      <div className="anim-in rounded-3xl px-6 py-7 text-center shadow-2xl w-full" style={{ background: "#FAF3E4", maxWidth: 420 }}>
        <div className="font-display text-2xl mb-1" style={{ color: "#22282A" }}>
          🎲 Lancer de dés
        </div>
        <div className="text-sm mb-5" style={{ color: "#5a5348" }}>
          {rollsLeft > 0
            ? `${3 - rollsLeft === 0 ? "1er" : rollsLeft === 2 ? "2e" : "3e"} lancer disponible — touche un dé pour le conserver`
            : "Lancers terminés — note ton score sur la feuille"}
        </div>

        <div className="flex justify-center gap-2 mb-6 flex-wrap">
          {dice.map((v, i) => (
            <button
              key={i}
              onClick={() => toggleKeep(i)}
              disabled={v == null}
              className="w-16 h-16 rounded-2xl flex items-center justify-center text-4xl transition-transform"
              style={{
                background: kept[i] ? "#D4A537" : "white",
                border: `3px solid ${kept[i] ? "#96741F" : "#D8CDB2"}`,
                transform: kept[i] ? "scale(1.05)" : "scale(1)",
                color: "#22282A",
              }}
            >
              {v == null ? "?" : DICE_FACES[v]}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2">
          <button
            onClick={rollDice}
            disabled={rollsLeft === 0}
            className="w-full py-3 rounded-2xl font-display text-lg text-white transition-opacity"
            style={{ background: "#96741F", opacity: rollsLeft === 0 ? 0.4 : 1 }}
          >
            {hasRolled ? `Relancer les dés non gardés (${rollsLeft} restant${rollsLeft > 1 ? "s" : ""})` : "Lancer les 5 dés"}
          </button>
          <div className="flex gap-2">
            <button onClick={newTurn} className="flex-1 py-3 rounded-2xl font-bold" style={{ background: "#EFE7D4", color: "#5a5348" }}>
              Nouveau tour
            </button>
            <button onClick={onClose} className="flex-1 py-3 rounded-2xl font-display text-white" style={{ background: "#2E9E7E" }}>
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WinCelebration({ celebration, onClose }) {
  const canvasRef = useRef(null);
  const [showPanel, setShowPanel] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);

    const winners = celebration.winners.length ? celebration.winners : [{ name: "Bravo", emoji: "🎉", color: "#D4A537" }];
    const sprites = winners.map((p) => avatarFor(p));

    const balls = [];
    let spawnCount = 0;
    const maxBalls = 16;
    let spawnTimer = 0;
    let raf;
    let running = true;

    function spawnBall() {
      const sprite = sprites[spawnCount % sprites.length];
      balls.push({
        x: 40 + Math.random() * 60,
        y: h - 20,
        vx: 4 + Math.random() * 4,
        vy: -(14 + Math.random() * 6),
        emoji: sprite.emoji,
        color: sprite.color,
        r: 22,
      });
      spawnCount++;
    }

    function tick() {
      if (!running) return;
      ctx.fillStyle = "rgba(10, 15, 12, 0.14)";
      ctx.fillRect(0, 0, w, h);

      spawnTimer++;
      if (spawnTimer % 10 === 0 && spawnCount < maxBalls) spawnBall();

      balls.forEach((b) => {
        b.vy += 0.55;
        b.x += b.vx;
        b.y += b.vy;

        if (b.x - b.r < 0) {
          b.x = b.r;
          b.vx *= -0.92;
        }
        if (b.x + b.r > w) {
          b.x = w - b.r;
          b.vx *= -0.92;
        }
        if (b.y + b.r > h) {
          b.y = h - b.r;
          b.vy *= -0.82;
        }

        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = b.color;
        ctx.shadowColor = "rgba(0,0,0,0.3)";
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.font = "26px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(b.emoji, b.x, b.y + 1);
      });

      raf = requestAnimationFrame(tick);
    }

    raf = requestAnimationFrame(tick);
    const panelTimer = setTimeout(() => setShowPanel(true), 900);

    function onResize() {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    }
    window.addEventListener("resize", onResize);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      clearTimeout(panelTimer);
      window.removeEventListener("resize", onResize);
    };
  }, [celebration]);

  return (
    <div className="fixed inset-0 z-50" style={{ background: "rgba(8,12,10,0.55)" }}>
      <canvas ref={canvasRef} className="absolute inset-0" />
      {showPanel && (
        <div className="absolute inset-0 flex items-center justify-center px-6">
          <div className="anim-in rounded-3xl px-8 py-7 text-center shadow-2xl" style={{ background: "#FAF3E4", maxWidth: 420 }}>
            <div className="text-5xl mb-2">🏆</div>
            <div className="font-display text-2xl mb-1" style={{ color: "#22282A" }}>
              Victoire !
            </div>
            <div className="font-body font-bold mb-3" style={{ color: "#5a5348" }}>
              {celebration.winnerText}
            </div>
            {celebration.finalScores && (
              <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 mb-6">
                {celebration.finalScores
                  .slice()
                  .sort((a, b) => b.score - a.score)
                  .map((s) => {
                    const isWinner = celebration.winnerIds?.includes(s.playerId);
                    return (
                      <span
                        key={s.playerId}
                        className={isWinner ? "text-sm font-bold" : "text-xs"}
                        style={{ color: isWinner ? "#96741F" : "#9a9080" }}
                      >
                        {s.name} : {s.score}
                      </span>
                    );
                  })}
              </div>
            )}
            <button onClick={onClose} className="px-6 py-3 rounded-2xl font-display text-lg text-white" style={{ background: "#2E9E7E" }}>
              Retour à l'accueil
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
