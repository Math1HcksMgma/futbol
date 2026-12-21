import { useEffect, useRef, useState } from 'react';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { X, Download, FileCode2, Play, Pause, Sparkles } from 'lucide-react';
import {
  ARGENTINA_SQUAD,
  FRANCE_SQUAD,
  ANIMATION_NAMES,
  PlayerSpec,
} from '../data/squads';
import { CPP_POSES, FRAMES_PER_CLIP, FLOATS_PER_FRAME } from '../data/cppPoses';
import {
  createPlayerRig,
  createMundialBall,
  applyPoseFrame,
} from '../models/characterFactory.js';

interface SquadModalProps {
  open: boolean;
  onClose: () => void;
  onExportPlayer: (spec: PlayerSpec) => Promise<Blob>;
}

export function SquadModal({ open, onClose, onExportPlayer }: SquadModalProps) {
  const canvasHost = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<PlayerSpec>(ARGENTINA_SQUAD[8]); // #10 Messi
  const [animIdx, setAnimIdx] = useState<number>(1); // Correr
  const [playing, setPlaying] = useState<boolean>(true);
  const [exporting, setExporting] = useState<boolean>(false);

  const animRef = useRef({ idx: animIdx, playing });
  animRef.current = { idx: animIdx, playing };

  useEffect(() => {
    if (!open || !canvasHost.current) return;
    const host = canvasHost.current;

    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(30, 1, 0.1, 40);
    camera.position.set(-1.6, 1.25, 3.3);

    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.92, 0.08);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minDistance = 1.8;
    controls.maxDistance = 6.5;
    controls.update();

    scene.add(new T.HemisphereLight(0xffffff, 0x1e3a5f, 1.65));
    const dirLight = new T.DirectionalLight(0xfff7ed, 2.0);
    dirLight.position.set(-3, 5, 4);
    scene.add(dirLight);

    const disc = new T.Mesh(
      new T.CircleGeometry(1.35, 48),
      new T.MeshStandardMaterial({ color: 0x1c5d32, roughness: 0.85 })
    );
    disc.rotation.x = -Math.PI / 2;
    scene.add(disc);

    const ring = new T.Mesh(
      new T.RingGeometry(1.3, 1.36, 48),
      new T.MeshBasicMaterial({ color: 0xf8fafc, side: T.DoubleSide })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.003;
    scene.add(ring);

    const rig = createPlayerRig(selected, 'high');
    scene.add(rig.root);

    const ball = createMundialBall(20);
    ball.position.set(0.24, 0.11, 0.56);
    scene.add(ball);

    const ro = new ResizeObserver(() => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(host);

    let raf = 0;
    let tNorm = 0;
    let last = performance.now();

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (animRef.current.playing) {
        tNorm = (tNorm + dt * 0.82) % 1;
      }
      const fIdx = Math.min(
        FRAMES_PER_CLIP - 1,
        Math.floor(tNorm * (FRAMES_PER_CLIP - 1))
      );
      const offset = (animRef.current.idx * FRAMES_PER_CLIP + fIdx) * FLOATS_PER_FRAME;
      const frame = CPP_POSES.subarray(offset, offset + FLOATS_PER_FRAME);
      applyPoseFrame(rig.boneMap, frame, 0.5, false);

      ball.position.set(frame[7] / 100, Math.max(0.11, frame[8] / 100), frame[9] / 100);
      ball.rotation.x = (frame[10] * Math.PI) / 180;

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [open, selected]);

  if (!open) return null;

  async function handleDownloadSinglePlayer() {
    setExporting(true);
    try {
      const blob = await onExportPlayer(selected);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${selected.team}-${selected.number}-${selected.name.replace(/\s+/g, '')}.glb`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="squad-modal" onClick={(e) => e.stopPropagation()}>
        <div className="squad-modal-header">
          <div>
            <h2>Plantillas 3D Oficiales · Argentina &amp; Francia (22 Modelos + Balón 2026)</h2>
            <p>Esqueleto de 15 huesos, dorsales 3D y 29 animaciones C++ (incluidos los 20 regates)</p>
          </div>
          <button className="icon-btn" onClick={onClose} title="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="squad-modal-body">
          {/* Left: Both 11-man rosters */}
          <div className="roster-columns">
            <div className="roster-col">
              <div className="roster-title arg">
                <span className="mini-flag arg">☀</span> Selección Argentina (11)
              </div>
              <div className="roster-list">
                {ARGENTINA_SQUAD.map((p) => (
                  <button
                    key={p.id}
                    className={`roster-item ${selected.id === p.id ? 'active arg' : ''}`}
                    onClick={() => setSelected(p)}
                  >
                    <span className="num">#{p.number}</span>
                    <span className="pname">{p.name}</span>
                    <span className="prole">{p.role}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="roster-col">
              <div className="roster-title fra">
                <span className="mini-flag fra" /> Selección de Francia (11)
              </div>
              <div className="roster-list">
                {FRANCE_SQUAD.map((p) => (
                  <button
                    key={p.id}
                    className={`roster-item ${selected.id === p.id ? 'active fra' : ''}`}
                    onClick={() => setSelected(p)}
                  >
                    <span className="num">#{p.number}</span>
                    <span className="pname">{p.name}</span>
                    <span className="prole">{p.role}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live 3D Turntable + Animation Picker + GLB Downloads */}
          <div className="preview-pane">
            <div className="preview-canvas-wrap" ref={canvasHost}>
              <div className="preview-badge">
                <strong>
                  #{selected.number} {selected.fullName}
                </strong>
                <span>
                  {selected.team === 'ARG' ? 'Argentina' : 'Francia'} • {selected.role} • RIT{' '}
                  {selected.stats.pace} / TIR {selected.stats.shot} / REG {selected.stats.dribble}
                </span>
              </div>
              <button
                className="preview-play-btn"
                onClick={() => setPlaying(!playing)}
                title={playing ? 'Pausar animación' : 'Reproducir animación'}
              >
                {playing ? <Pause size={16} /> : <Play size={16} />}
              </button>
            </div>

            <div className="anim-selector-row">
              <label>
                <Sparkles size={14} /> Animación C++ (29):
              </label>
              <select
                value={animIdx}
                onChange={(e) => setAnimIdx(Number(e.target.value))}
              >
                {ANIMATION_NAMES.map((name, idx) => (
                  <option key={name} value={idx}>
                    {idx >= 9 ? `Regate ${idx - 8}: ${name}` : name}
                  </option>
                ))}
              </select>
            </div>

            <div className="glb-download-grid">
              <button
                className="glb-btn primary"
                disabled={exporting}
                onClick={handleDownloadSinglePlayer}
              >
                <Download size={15} />
                {exporting
                  ? 'Exportando .GLB...'
                  : `Descargar #${selected.number} ${selected.name} (.glb)`}
              </button>
              <a className="glb-btn" download href="/Argentina-XI.glb">
                <Download size={15} /> Selección Argentina XI (.glb)
              </a>
              <a className="glb-btn" download href="/Francia-XI.glb">
                <Download size={15} /> Selección Francia XI (.glb)
              </a>
              <a className="glb-btn" download href="/Mundial-2026.glb">
                <Download size={15} /> Pelota Mundial 2026 (.glb)
              </a>
              <a className="glb-btn" download href="/motion.cpp">
                <FileCode2 size={15} /> Código C++ (motion.cpp)
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
