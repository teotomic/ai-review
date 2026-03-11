import { useRef, useState, useCallback, useEffect } from 'react';

interface Props {
  left: React.ReactNode;
  right: React.ReactNode;
  initialRatio: number;
  onRatioChange?: (ratio: number) => void;
  minPanePx?: number;
}

export default function ResizableSplit({
  left,
  right,
  initialRatio,
  onRatioChange,
  minPanePx = 200,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(initialRatio);
  const ratioRef = useRef(ratio);
  const dragging = useRef(false);
  const onRatioChangeRef = useRef(onRatioChange);
  onRatioChangeRef.current = onRatioChange;

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    dragging.current = true;
  }, []);

  useEffect(() => {
    function handleMouseMove(e: MouseEvent) {
      if (!dragging.current || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const minRatio = minPanePx / rect.width;
      const maxRatio = 1 - minRatio;
      const newRatio = Math.min(maxRatio, Math.max(minRatio, x / rect.width));
      ratioRef.current = newRatio;
      setRatio(newRatio);
    }

    function handleMouseUp() {
      if (dragging.current) {
        dragging.current = false;
        onRatioChangeRef.current?.(ratioRef.current);
      }
    }

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [minPanePx]);

  return (
    <div ref={containerRef} className="flex flex-1 overflow-hidden min-h-0">
      <div className="overflow-y-auto min-w-0" style={{ width: `${ratio * 100}%` }}>
        {left}
      </div>
      <div
        className="w-1 shrink-0 bg-gray-200 hover:bg-blue-400 cursor-col-resize transition-colors relative group"
        onMouseDown={handleMouseDown}
      >
        <div className="absolute inset-y-0 -left-1 -right-1" />
      </div>
      <div className="overflow-y-auto min-w-0 flex-1">
        {right}
      </div>
    </div>
  );
}
