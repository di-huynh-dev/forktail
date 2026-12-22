import { useLayoutEffect, useRef, useState } from "react";

export type StageConnector = { d: string; x1: number; y1: number; x2: number; y2: number; status: string };

export function useStageConnectors(stageSignature: string) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [connectors, setConnectors] = useState<StageConnector[]>([]);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => {
      const cols = [...canvas.querySelectorAll<HTMLElement>(".pipeline-stage")];
      const base = canvas.getBoundingClientRect();
      const next: StageConnector[] = [];
      for (let i = 0; i < cols.length - 1; i++) {
        const leftCards = [...cols[i].querySelectorAll<HTMLElement>(".pipeline-job")];
        const rightCards = [...cols[i + 1].querySelectorAll<HTMLElement>(".pipeline-job")];
        const count = Math.max(leftCards.length, rightCards.length);
        for (let j = 0; j < count; j++) {
          const src = leftCards[Math.min(j, leftCards.length - 1)];
          const dst = rightCards[Math.min(j, rightCards.length - 1)];
          if (!src || !dst) continue;
          const sr = src.getBoundingClientRect();
          const dr = dst.getBoundingClientRect();
          const x1 = sr.right - base.left + canvas.scrollLeft;
          const y1 = sr.top + sr.height / 2 - base.top;
          const x2 = dr.left - base.left + canvas.scrollLeft;
          const y2 = dr.top + dr.height / 2 - base.top;
          const mx = (x1 + x2) / 2;
          next.push({
            d: `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`,
            x1,
            y1,
            x2,
            y2,
            status: src.dataset.status ?? "",
          });
        }
      }
      setSvgSize({ w: canvas.scrollWidth, h: canvas.scrollHeight });
      setConnectors(next);
    };
    measure();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(canvas);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [stageSignature]);

  return { canvasRef, connectors, svgSize };
}
