"use client";

import { useRef, useState } from "react";
import { Eraser } from "lucide-react";

export default function SignatureCanvas({ onChange }: { onChange: (dataUrl: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  function pos(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  }
  function begin(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    canvas.setPointerCapture(event.pointerId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const point = pos(event);
    ctx.beginPath(); ctx.moveTo(point.x, point.y);
    ctx.strokeStyle = "#111827"; ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round";
    drawing.current = true;
  }
  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    const point = pos(event);
    ctx.lineTo(point.x, point.y); ctx.stroke();
    setHasInk(true);
    onChange(event.currentTarget.toDataURL("image/png"));
  }
  function end() { drawing.current = false; }
  function clear() {
    const canvas = canvasRef.current;
    canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
    setHasInk(false); onChange("");
  }
  return <div><div className="mb-2 flex items-center justify-between"><span className="text-sm text-zinc-300">Draw your signature</span><button type="button" onClick={clear} className="button-secondary text-xs"><Eraser size={14}/> Clear</button></div><canvas ref={canvasRef} width={600} height={180} className="w-full touch-none cursor-crosshair rounded-lg border border-white/15 bg-white" onPointerDown={begin} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label="Signature drawing area"/><p className="mt-2 text-xs text-zinc-500">{hasInk ? "Signature captured" : "Use your mouse, stylus, or finger to sign."}</p></div>;
}
