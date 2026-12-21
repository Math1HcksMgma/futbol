import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Box,
  Trophy,
  RotateCcw,
  Sparkles,
  ChevronRight,
  Flag,
  Shield,
  CircleDot,
} from 'lucide-react';
import { BannerIcon, createMatchEngine, HudSnapshot } from './game/matchEngine';
import { DRIBBLE_NAMES } from './data/squads';
import { SquadModal } from './components/SquadModal';
import { sound } from './game/sound';

const INITIAL_HUD: HudSnapshot = {
  phase: 'PREMATCH',
  userTeam: 'ARG',
  scoreArg: 0,
  scoreFra: 0,
  penArg: 0,
  penFra: 0,
  penRound: 1,
  penUserTurn: true,
  clockMinutes: 0,
  clockSeconds: 0,
  addedMinutes: 2,
  half: 1,
  paused: false,
  activePlayerName: 'L. Messi',
  activePlayerNumber: 10,
  activePlayerRole: 'ED',
  activeTeam: 'ARG',
  stamina: 1,
  shotPower: 0,
  currentDribbleIndex: 9,
  currentDribbleName: 'Sombrero',
  skillToast: '',
  banner: null,
  redCardsArg: 0,
  redCardsFra: 0,
  possessionArg: 50,
  shotsArg: 0,
  shotsFra: 0,
  foulsArg: 0,
  foulsFra: 0,
  cornersArg: 0,
  cornersFra: 0,
  events: [],
  radarPlayers: [],
  radarBall: { x: 0, z: 0 },
};

function pad2(n: number) {
  return n < 10 ? `0${n}` : `${n}`;
}

function BannerGraphic({ icon }: { icon: BannerIcon }) {
  if (icon === 'card-yellow') return <span className="card-chip yellow" />;
  if (icon === 'card-red') return <span className="card-chip red" />;
  if (icon === 'flag') return <Flag size={20} className="text-amber-400" />;
  if (icon === 'trophy') return <Trophy size={21} className="text-amber-400" />;
  if (icon === 'glove') return <Shield size={20} className="text-emerald-400" />;
  return <CircleDot size={21} className="text-sky-400" />;
}

export default function App() {
  const stageRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ReturnType<typeof createMatchEngine> | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState(false);
  const [squadOpen, setSquadOpen] = useState(false);

  useEffect(() => {
    if (!stageRef.current) return;
    const engine = createMatchEngine(stageRef.current, setHud);
    engineRef.current = engine;
    return () => engine.dispose();
  }, []);

  function toggleMute() {
    const next = !muted;
    sound.setMuted(next);
    setMuted(next);
  }

  function openSquadDrawer() {
    if (hud.phase !== 'PREMATCH' && hud.phase !== 'FULLTIME') {
      engineRef.current?.setPaused(true);
    }
    setSquadOpen(true);
  }

  const showAdded =
    (hud.half === 1 && hud.clockMinutes >= 45) ||
    (hud.half === 2 && hud.clockMinutes >= 90);

  const winnerLabel =
    hud.scoreArg > hud.scoreFra || (hud.scoreArg === hud.scoreFra && hud.penArg > hud.penFra)
      ? '¡ARGENTINA CAMPEÓN!'
      : '¡FRANCIA CAMPEÓN!';

  return (
    <div className="match-viewport">
      {/* 3D WebGL Stadium Canvas */}
      <div ref={stageRef} className="stadium-canvas" />

      {/* TOP-LEFT BROADCAST SCOREBUG */}
      <header className="broadcast-top">
        <div className="scorebug">
          <div className="sb-comp">MUNDIAL 2026</div>
          <div className="sb-team arg">
            <span className="flag-pill arg">☀</span>
            <span className="code">ARG</span>
            {hud.redCardsArg > 0 && (
              <span className="red-cards">
                {Array.from({ length: hud.redCardsArg }).map((_, i) => (
                  <i key={i} />
                ))}
              </span>
            )}
          </div>
          <div className="sb-score">
            <span>{hud.scoreArg}</span>
            <small>-</small>
            <span>{hud.scoreFra}</span>
          </div>
          <div className="sb-team fra">
            {hud.redCardsFra > 0 && (
              <span className="red-cards">
                {Array.from({ length: hud.redCardsFra }).map((_, i) => (
                  <i key={i} />
                ))}
              </span>
            )}
            <span className="code">FRA</span>
            <span className="flag-pill fra" />
          </div>
          <div className="sb-clock">
            <span className="half-tag">{hud.phase === 'SHOOTOUT' ? 'PEN' : `${hud.half}T`}</span>
            <span className="digits">
              {pad2(hud.clockMinutes)}:{pad2(hud.clockSeconds)}
            </span>
            {showAdded && <span className="added">+{hud.addedMinutes}&apos;</span>}
          </div>
          {hud.phase === 'SHOOTOUT' && (
            <div className="sb-pens">
              Penales: ARG {hud.penArg} - {hud.penFra} FRA (Ronda {hud.penRound})
            </div>
          )}
        </div>

        {/* TOP-RIGHT UTILITY PILL */}
        <div className="top-utilities">
          <button className="util-btn" onClick={openSquadDrawer} title="Ver los 22 modelos 3D y descargar archivos .GLB y C++">
            <Box size={16} />
            <span>Plantillas 3D · GLB (22)</span>
          </button>
          <button className="util-icon" onClick={toggleMute} title={muted ? 'Activar sonido' : 'Silenciar'}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </button>
          {hud.phase !== 'PREMATCH' && hud.phase !== 'FULLTIME' && (
            <button
              className="util-icon"
              onClick={() => engineRef.current?.setPaused(!hud.paused)}
              title="Pausar partido (P / Esc)"
            >
              {hud.paused ? <Play size={17} /> : <Pause size={17} />}
            </button>
          )}
        </div>
      </header>

      {/* DYNAMIC BROADCAST BANNER (GOALS, FOULS, OFFSIDE, CORNERS, PENALTIES) */}
      {hud.banner && (
        <div className={`event-banner ${hud.banner.accent}`}>
          <div className="eb-title">
            <BannerGraphic icon={hud.banner.icon} />
            <span>{hud.banner.title}</span>
          </div>
          <div className="eb-sub">{hud.banner.subtitle}</div>
        </div>
      )}

      {/* FLOATING SKILL MOVE TOAST */}
      {hud.skillToast && <div className="skill-toast">{hud.skillToast}</div>}

      {/* PENALTY CONTEXT HINT */}
      {(hud.phase === 'PENALTY' || hud.phase === 'SHOOTOUT') && !hud.paused && (
        <div className="penalty-prompt">
          {hud.penUserTurn
            ? 'Apunta con A / D (o ← / →) y mantén F para patear el penal'
            : '¡Ataja con tu arquero! Pulsa A (←) o D (→) para volar al palo'}
        </div>
      )}

      {/* LIVE BOTTOM HUD: PLAYER NAMEPLATE + 2D RADAR + CONTROLS */}
      {hud.phase !== 'PREMATCH' && (
        <footer className="broadcast-bottom">
          {/* Active Player Nameplate */}
          <div className={`player-plate ${hud.userTeam === 'ARG' ? 'arg' : 'fra'}`}>
            <div className="pp-top">
              <span className="pp-num">#{hud.activePlayerNumber}</span>
              <span className="pp-name">{hud.activePlayerName}</span>
              <span className="pp-role">{hud.activePlayerRole}</span>
            </div>
            <div className="bars-stack">
              <div className="bar-track" title="Energía / Sprint">
                <div
                  className="bar-fill stamina"
                  style={{ width: `${Math.round(hud.stamina * 100)}%` }}
                />
              </div>
              <div className="bar-track shot" title="Potencia de tiro">
                <div
                  className="bar-fill power"
                  style={{ width: `${Math.round(hud.shotPower * 100)}%` }}
                />
              </div>
            </div>
            <div className="dribble-selector">
              <Sparkles size={13} />
              <span>Regate (E):</span>
              <select
                value={hud.currentDribbleIndex - 9}
                onChange={(e) => {
                  engineRef.current?.setDribbleSkill(Number(e.target.value));
                  (e.target as HTMLSelectElement).blur();
                }}
              >
                {DRIBBLE_NAMES.map((dName, i) => (
                  <option key={dName} value={i}>
                    {i + 1}. {dName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 2D FIFA Tactical Radar Minimap */}
          <div className="radar-box" aria-label="Radar táctico">
            <svg viewBox="-106 -68 212 136" className="radar-svg">
              <rect x="-100" y="-64" width="200" height="128" rx="4" fill="rgba(16,58,31,0.82)" stroke="rgba(255,255,255,0.55)" strokeWidth="1.8" />
              <line x1="0" y1="-64" x2="0" y2="64" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" />
              <circle cx="0" cy="0" r="18" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.4" />
              <rect x="-100" y="-36" width="31" height="72" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.3" />
              <rect x="69" y="-36" width="31" height="72" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.3" />
              {hud.radarPlayers.map((d, idx) =>
                d.sentOff ? null : (
                  <g key={idx} transform={`translate(${d.x * 96}, ${d.z * 60})`}>
                    {d.active && (
                      <circle r="7.2" fill="none" stroke="#fde047" strokeWidth="2" />
                    )}
                    <circle
                      r={d.gk ? 4.3 : 4.0}
                      fill={
                        d.team === 'ARG'
                          ? d.gk
                            ? '#22c55e'
                            : '#75c5f0'
                          : d.gk
                            ? '#fb923c'
                            : '#2563eb'
                      }
                      stroke="#ffffff"
                      strokeWidth="1.2"
                    />
                  </g>
                )
              )}
              <circle
                cx={hud.radarBall.x * 96}
                cy={hud.radarBall.z * 60}
                r="3.4"
                fill="#ffffff"
                stroke="#0f172a"
                strokeWidth="1.2"
              />
            </svg>
          </div>

          {/* Right Controls Cheat-Sheet + Touch Action Pad */}
          <div className="controls-guide">
            <div className="key-row">
              <kbd>WASD</kbd> / <kbd>↑↓←→</kbd> Mover · <kbd>Shift</kbd> Sprint
            </div>
            <div className="key-row">
              <kbd>Espacio</kbd> Pase · <kbd>C</kbd> Centro/Barrida
            </div>
            <div className="key-row">
              <kbd>F</kbd> Tiro/Quite · <kbd>E</kbd> Regate · <kbd>Q</kbd> Cambiar
            </div>
          </div>

          {/* Touch Controls for Mobile / Tablet */}
          <div className="touch-controls">
            <div className="dpad">
              <button
                onPointerDown={() => engineRef.current?.triggerVirtualMove(0, 1, true)}
                onPointerUp={() => engineRef.current?.triggerVirtualMove(0, 0, false)}
              >
                ▲
              </button>
              <div className="dpad-mid">
                <button
                  onPointerDown={() => engineRef.current?.triggerVirtualMove(-1, 0, true)}
                  onPointerUp={() => engineRef.current?.triggerVirtualMove(0, 0, false)}
                >
                  ◀
                </button>
                <button
                  onPointerDown={() => engineRef.current?.triggerVirtualMove(1, 0, true)}
                  onPointerUp={() => engineRef.current?.triggerVirtualMove(0, 0, false)}
                >
                  ▶
                </button>
              </div>
              <button
                onPointerDown={() => engineRef.current?.triggerVirtualMove(0, -1, true)}
                onPointerUp={() => engineRef.current?.triggerVirtualMove(0, 0, false)}
              >
                ▼
              </button>
            </div>
            <div className="touch-actions">
              <button onClick={() => engineRef.current?.triggerAction('pass')}>PASE</button>
              <button
                className="shoot"
                onPointerDown={() => engineRef.current?.triggerAction('shootDown')}
                onPointerUp={() => engineRef.current?.triggerAction('shootUp')}
              >
                TIRO
              </button>
              <button onClick={() => engineRef.current?.triggerAction('lob')}>CENTRO</button>
              <button className="skill" onClick={() => engineRef.current?.triggerAction('skill')}>
                REGATE
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* PRE-MATCH SINGLE UNIFIED LAUNCH CARD ("solo una opción") */}
      {hud.phase === 'PREMATCH' && !squadOpen && (
        <div className="center-overlay">
          <div className="match-card">
            <div className="mc-eyebrow">COPA DEL MUNDO 2026 • PARTIDO OFICIAL 3D</div>
            <h1>ARGENTINA vs FRANCIA</h1>
            <p className="mc-desc">
              22 futbolistas 3D articulados con esqueleto C++, balón Mundial 2026, 20 regates y
              reglas completas FIFA (fueras de juego, faltas, tarjetas, tiros libres, córners,
              saques laterales y penales).
            </p>

            <div className="crest-matchup">
              <div className="team-crest-card chosen arg">
                <div className="big-flag arg">☀</div>
                <strong>ARGENTINA</strong>
                <span>4-3-3 • Messi #10, Dibu #23, Julián #9</span>
              </div>

              <div className="vs-circle">VS</div>

              <div className="team-crest-card">
                <div className="big-flag fra" />
                <strong>FRANCIA</strong>
                <span>4-3-3 • Mbappé #10, Griezmann #7, Maignan #16</span>
              </div>
            </div>

            <div className="mc-controls-strip">
              <span><kbd>WASD</kbd>/<kbd>Flechas</kbd> Mover</span>
              <span><kbd>Shift</kbd> Correr</span>
              <span><kbd>Espacio</kbd> Pase</span>
              <span><kbd>F</kbd> Tirar / Entrada</span>
              <span><kbd>C</kbd> Centro / Barrida</span>
              <span><kbd>E</kbd> 20 Regates</span>
            </div>

            <button
              className="kickoff-cta"
              onClick={() => engineRef.current?.startMatch('ARG')}
            >
              <Play size={20} fill="currentColor" />
              JUGAR PARTIDO
              <ChevronRight size={20} />
            </button>
          </div>
        </div>
      )}

      {/* HALF-TIME / PAUSE / FULL-TIME STATS OVERLAY */}
      {(hud.paused || hud.phase === 'HALFTIME' || hud.phase === 'FULLTIME') && !squadOpen && (
        <div className="center-overlay">
          <div className="match-card stats-card">
            <div className="mc-eyebrow">
              {hud.phase === 'HALFTIME'
                ? 'ENTRETIEMPO (45 MINUTOS)'
                : hud.phase === 'FULLTIME'
                  ? 'FINAL DEL PARTIDO'
                  : 'PARTIDO EN PAUSA'}
            </div>
            <h2>
              {hud.phase === 'FULLTIME' ? (
                <span className="champ-line">
                  <Trophy size={24} /> {winnerLabel}
                </span>
              ) : (
                `ARGENTINA ${hud.scoreArg} - ${hud.scoreFra} FRANCIA`
              )}
            </h2>
            {hud.phase === 'FULLTIME' && (
              <div className="final-score-sub">
                Marcador Final: ARG {hud.scoreArg} - {hud.scoreFra} FRA
                {hud.scoreArg === hud.scoreFra &&
                  ` (Penales: ${hud.penArg} - ${hud.penFra})`}
              </div>
            )}

            <div className="stats-table">
              <div className="stat-row">
                <strong>{hud.possessionArg}%</strong>
                <span>Posesión</span>
                <strong>{100 - hud.possessionArg}%</strong>
              </div>
              <div className="stat-row">
                <strong>{hud.shotsArg}</strong>
                <span>Tiros al arco</span>
                <strong>{hud.shotsFra}</strong>
              </div>
              <div className="stat-row">
                <strong>{hud.cornersArg}</strong>
                <span>Tiros de esquina</span>
                <strong>{hud.cornersFra}</strong>
              </div>
              <div className="stat-row">
                <strong>{hud.foulsArg}</strong>
                <span>Faltas cometidas</span>
                <strong>{hud.foulsFra}</strong>
              </div>
            </div>

            {hud.events.length > 0 && (
              <div className="events-feed">
                {hud.events.slice(-5).map((ev, i) => (
                  <div key={i} className="ev-pill">
                    <span>{ev.minute}&apos;</span>
                    {ev.type === 'goal' ? (
                      <CircleDot size={13} className="text-sky-400" />
                    ) : (
                      <span className={`card-chip ${ev.type === 'red' ? 'red' : 'yellow'}`} />
                    )}
                    <strong>{ev.player}</strong>
                    <small>({ev.team})</small>
                  </div>
                ))}
              </div>
            )}

            <div className="pause-actions">
              {hud.phase === 'HALFTIME' ? (
                <button
                  className="kickoff-cta"
                  onClick={() => engineRef.current?.startSecondHalf()}
                >
                  <Play size={19} fill="currentColor" /> JUGAR 2º TIEMPO
                </button>
              ) : hud.phase === 'FULLTIME' ? (
                <button
                  className="kickoff-cta"
                  onClick={() => engineRef.current?.startMatch(hud.userTeam)}
                >
                  <RotateCcw size={19} /> JUGAR NUEVO PARTIDO
                </button>
              ) : (
                <button
                  className="kickoff-cta"
                  onClick={() => engineRef.current?.setPaused(false)}
                >
                  <Play size={19} fill="currentColor" /> CONTINUAR PARTIDO
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 22-PLAYER 3D SQUAD & GLB DOWNLOAD MODAL */}
      <SquadModal
        open={squadOpen}
        onClose={() => {
          setSquadOpen(false);
          if (hud.phase !== 'PREMATCH' && hud.phase !== 'FULLTIME') {
            engineRef.current?.setPaused(false);
          }
        }}
        onExportPlayer={(spec) => engineRef.current!.exportPlayerGlb(spec)}
      />
    </div>
  );
}
