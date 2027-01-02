import React, { useEffect, useRef, useState } from 'react';
import { Trash2, Send } from 'lucide-react';
import GlassSheet from '../layout/GlassSheet';
import type { PreparedUpload } from '../../lib/fileUpload';

const COLORS = ['#ffffff', '#12131c', '#06b6d4', '#8b5cf6', '#f43f5e', '#f59e0b', '#10b981'];

interface Props {
  open: boolean;
  onClose: () => void;
  onSend: (upload: PreparedUpload) => void;
}

export default function DoodlePadModal({ open, onClose, onSend }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const [color, setColor] = useState('#06b6d4');
  const [size, setSize] = useState(5);

  useEffect(() => {
    if (!open) return;
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#11131f';
    ctx.fillRect(0, 0, c.width, c.height);
  }, [open]);

  function getPos(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    drawingRef.current = true;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getPos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const p = getPos(e);
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  function end() {
    drawingRef.current = false;
  }

  function clearCanvas() {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#11131f';
    ctx.fillRect(0, 0, c.width, c.height);
  }

  function sendDrawing() {
    const c = canvasRef.current;
    if (!c) return;
    const dataUrl = c.toDataURL('image/png');
    onSend({
      file: dataUrl,
      fileName: `doodle-${Date.now()}.png`,
      fileType: 'image/png',
      isImage: true,
      sizeBytes: Math.round(dataUrl.length * 0.75),
    });
    onClose();
  }

  return (
    <GlassSheet open={open} onClose={onClose} title="Doodle Pad" subtitle="Sketch and send directly into chat">
      <div className="p-4 space-y-3">
        <canvas
          ref={canvasRef}
          width={560}
          height={400}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          className="w-full rounded-2xl border border-white/15 touch-none cursor-crosshair bg-[#11131f]"
        />
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            {COLORS.map((col) => (
              <button
                key={col}
                type="button"
                onClick={() => setColor(col)}
                className={`w-7 h-7 rounded-full border-2 transition-transform ${
                  color === col ? 'scale-110 border-white' : 'border-white/25'
                }`}
                style={{ backgroundColor: col }}
              />
            ))}
          </div>
          <input
            type="range"
            min={2}
            max={18}
            value={size}
            onChange={(e) => setSize(Number(e.target.value))}
            className="w-24 accent-violet-500"
          />
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={clearCanvas}
            className="px-4 py-2.5 rounded-full bg-white/10 text-white/80 text-xs font-semibold flex items-center gap-1.5"
          >
            <Trash2 size={14} /> Clear
          </button>
          <button
            type="button"
            onClick={sendDrawing}
            className="flex-1 btn-primary text-xs py-2.5 flex items-center justify-center gap-1.5"
          >
            <Send size={14} /> Send Doodle
          </button>
        </div>
      </div>
    </GlassSheet>
  );
}
