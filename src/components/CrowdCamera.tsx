import { useEffect, useRef, useState } from 'react';
import { Camera, Pause, Play, MoveVertical, Gauge, Sun, Activity, Video } from 'lucide-react';
import { Card, Badge } from '@/components/ui';
import { detectBlobs, ema } from '@/lib/ml/vision';

export type CameraAngle = 'entrance' | 'seating' | 'counters';

export const CAMERA_LABELS: Record<CameraAngle, string> = {
  entrance: 'Entrance / walkway',
  seating: 'Seating area',
  counters: 'Counter lanes',
};

interface Props {
  /** real occupancy from live tokens — drives the scene */
  occupancy: number;
  capacity: number;
  /** called ~every second with the active camera's detected count */
  onEstimate?: (count: number) => void;
}

interface Person {
  x: number; y: number; vx: number; vy: number; size: number; shade: number;
}

const W = 480, H = 270;

/** Scene layout per angle: how many people this camera realistically sees. */
function visibleCount(angle: CameraAngle, total: number): number {
  if (angle === 'seating') return Math.round(total * 0.6);
  if (angle === 'entrance') return Math.round(total * 0.3);
  return Math.round(total * 0.7); // counters see the serving + waiting lanes
}

export default function CrowdCamera({ occupancy, capacity, onEstimate }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const peopleRef = useRef<Person[]>([]);
  const [angle, setAngle] = useState<CameraAngle>('seating');
  const [running, setRunning] = useState(true);
  const [fps, setFps] = useState(8);
  const [sensitivity, setSensitivity] = useState(45);
  const [minArea, setMinArea] = useState(60);
  const [overlay, setOverlay] = useState(true);
  const [estimate, setEstimate] = useState(0);
  const [procMs, setProcMs] = useState(0);
  const angleRef = useRef(angle);
  angleRef.current = angle;
  const onEstimateRef = useRef(onEstimate);
  onEstimateRef.current = onEstimate;

  // keep population in sync with real occupancy (global pool, resized per view)
  useEffect(() => {
    const target = Math.min(visibleCount(angleRef.current, occupancy), 22);
    const ppl = peopleRef.current;
    while (ppl.length < target) {
      ppl.push({
        x: Math.random() * (W - 40) + 20,
        y: Math.random() * (H - 60) + 40,
        vx: (Math.random() - 0.5) * 0.6,
        vy: (Math.random() - 0.5) * 0.4,
        size: 7 + Math.random() * 3,
        shade: 15 + Math.random() * 50,
      });
    }
    if (ppl.length > target) ppl.length = target;
  }, [occupancy, angle]);

  useEffect(() => {
    if (!running) return;
    const iv = setInterval(tick, 1000 / fps);
    let alive = true;
    return () => { alive = false; clearInterval(iv); };

    function drawScene(ctx: CanvasRenderingContext2D) {
      const a = angleRef.current;
      // light floor everywhere
      ctx.fillStyle = '#e8ecef';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#cfd8dc';
      if (a === 'seating') {
        for (let bx = 20; bx < W - 60; bx += 90) ctx.fillRect(bx, H - 34, 70, 8);
      } else if (a === 'entrance') {
        // walkway: vertical glass doors on the left, mat
        ctx.fillStyle = '#b8c4cc';
        ctx.fillRect(0, 20, 14, H - 40);
        ctx.fillStyle = '#dde5ea';
        ctx.fillRect(W / 2 - 50, H - 60, 100, 34);
      } else {
        // counters: service desks across the top
        for (let bx = 16; bx < W - 80; bx += 110) ctx.fillRect(bx, 28, 84, 10);
        ctx.fillStyle = '#b8c4cc';
        for (let bx = 16; bx < W - 80; bx += 110) {
          ctx.fillRect(bx + 84, 28, 4, H - 60);
        }
      }
    }

    function tick() {
      const canvas = canvasRef.current;
      if (!canvas || !alive) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      for (const p of peopleRef.current) {
        p.x += p.vx; p.y += p.vy;
        if (p.x < 12 || p.x > W - 12) p.vx *= -1;
        if (p.y < 30 || p.y > H - 16) p.vy *= -1;
      }

      drawScene(ctx);

      ctx.fillStyle = 'rgba(0,0,0,0.06)';
      for (const p of peopleRef.current) {
        ctx.beginPath();
        ctx.ellipse(p.x + 2, p.y + p.size * 0.9, p.size * 0.8, p.size * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const p of peopleRef.current) {
        ctx.fillStyle = `rgb(${p.shade},${p.shade},${p.shade + 8})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y - p.size * 0.5, p.size * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(p.x - p.size * 0.38, p.y - p.size * 0.2, p.size * 0.76, p.size * 0.9);
      }
      ctx.fillStyle = '#90a4ae';
      ctx.font = '10px monospace';
      ctx.fillText(`CAM-${angleRef.current.slice(0, 3).toUpperCase()}  ${new Date().toLocaleTimeString()}`, 10, 14);

      const frame = ctx.getImageData(0, 0, W, H);
      const result = detectBlobs(frame, sensitivity, minArea);
      setEstimate((prev) => ema(prev, result.blobs.length, 0.35));
      setProcMs((prev) => Math.round(ema(prev, result.processingMs, 0.3) * 10) / 10);
      onEstimateRef.current?.(result.blobs.length);

      if (overlay) {
        ctx.strokeStyle = 'rgba(13,148,136,0.9)';
        ctx.lineWidth = 1.5;
        ctx.font = '9px monospace';
        ctx.fillStyle = 'rgba(13,148,136,0.9)';
        for (const b of result.blobs) {
          const r = Math.sqrt(b.area / Math.PI) + 3;
          ctx.strokeRect(b.x - r, b.y - r, r * 2, r * 2);
          ctx.fillText(`${Math.round(b.area)}px`, b.x - r, b.y - r - 3);
        }
        ctx.fillStyle = '#0f766e';
        ctx.fillText(`detected: ${result.blobs.length} · ${result.processingMs.toFixed(1)}ms`, 10, H - 8);
      }
    }
  }, [running, fps, sensitivity, minArea, overlay, angle]);

  const utilization = Math.min(100, Math.round((occupancy / Math.max(1, capacity)) * 100));

  return (
    <Card className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
            <Camera className="h-4 w-4 text-sky-500" /> Crowd cameras — waiting area
          </h2>
          <p className="text-xs text-slate-500">
            Simulated multi-angle feeds; blob detection runs on the actual rendered pixels each frame.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge kind="info">3 cameras</Badge>
          <button
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Pause feed' : 'Resume feed'}
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Camera angle">
        {(Object.keys(CAMERA_LABELS) as CameraAngle[]).map((a) => (
          <button
            key={a}
            role="tab"
            aria-selected={angle === a}
            onClick={() => setAngle(a)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              angle === a
                ? 'bg-teal-600 text-white shadow-sm'
                : 'border border-slate-300 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <Video className="h-3.5 w-3.5" /> {CAMERA_LABELS[a]}
          </button>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          <canvas ref={canvasRef} width={W} height={H} className="h-auto w-full" />
          {!running && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs text-slate-300">
              Feed paused — detection halted
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-teal-50 p-4 text-center dark:bg-teal-950/40">
              <p className="text-3xl font-semibold text-teal-600 dark:text-teal-400">{estimate}</p>
              <p className="text-xs text-slate-500">people detected (EMA)</p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-center dark:bg-slate-800">
              <p className="text-3xl font-semibold text-slate-900 dark:text-white">{procMs}</p>
              <p className="text-xs text-slate-500">ms per frame</p>
            </div>
          </div>

          <Slider icon={<Gauge className="h-3.5 w-3.5" />} label="Frame rate" value={fps} min={2} max={30} step={1} suffix=" fps" onChange={setFps} />
          <Slider icon={<Sun className="h-3.5 w-3.5" />} label="Detection sensitivity" value={sensitivity} min={10} max={90} step={5} suffix="%" onChange={setSensitivity} />
          <Slider icon={<MoveVertical className="h-3.5 w-3.5" />} label="Min blob size" value={minArea} min={20} max={200} step={10} suffix=" px" onChange={setMinArea} />

          <label className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <span className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <Activity className="h-3.5 w-3.5" /> Detection overlay
            </span>
            <input type="checkbox" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} className="accent-teal-600" />
          </label>

          <p className="text-[11px] leading-relaxed text-slate-400">
            Ground truth from live tokens: {occupancy} of {capacity} capacity ({utilization}%).
            Each angle shows a different share of the building; the detector re-measures
            from pixels whenever you switch cameras.
          </p>
        </div>
      </div>
    </Card>
  );
}

function Slider({
  icon, label, value, min, max, step, suffix, onChange,
}: {
  icon: React.ReactNode; label: string; value: number;
  min: number; max: number; step: number; suffix: string; onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
        {icon} {label} — {value}{suffix}
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-teal-600"
      />
    </label>
  );
}
