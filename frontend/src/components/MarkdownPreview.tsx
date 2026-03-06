import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Highlight, themes } from 'prism-react-renderer';
import mermaid from 'mermaid';

mermaid.initialize({ startOnLoad: false, theme: 'default' });

let mermaidId = 0;

// ---------------------------------------------------------------------------
// Remark plugin: annotate every block node with its source line range
// via hProperties so react-markdown forwards them to the DOM as data-* attrs.
// ---------------------------------------------------------------------------
function remarkSourceLines() {
  return (tree: any) => {
    function walk(node: any) {
      if (
        node.position &&
        node.type !== 'root' &&
        node.type !== 'text' &&
        node.type !== 'inlineCode' &&
        node.type !== 'html'
      ) {
        node.data = node.data ?? {};
        node.data.hProperties = {
          ...(node.data.hProperties ?? {}),
          'data-sl': String(node.position.start.line),
          'data-el': String(node.position.end.line),
        };
      }
      node.children?.forEach(walk);
    }
    walk(tree);
  };
}

// Walk up the DOM looking for a data attribute, stopping at the container.
function readLineAttr(node: Node | null, attr: string, container: Element): number | null {
  let el: Element | null = node instanceof Element ? node : node?.parentElement ?? null;
  while (el && el !== container) {
    const v = el.getAttribute(attr);
    if (v) return parseInt(v, 10);
    el = el.parentElement;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function MermaidDiagram({ code }: { code: string }) {
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const id = useRef(`mermaid-${++mermaidId}`);

  useEffect(() => {
    setSvg('');
    setError('');
    mermaid
      .render(id.current, code)
      .then(result => setSvg(result.svg))
      .catch(err => setError(String(err?.message ?? err)));
  }, [code]);

  if (error) {
    return (
      <div className="my-2 p-3 border border-red-200 rounded bg-red-50 text-red-700 text-sm font-mono">
        Mermaid error: {error}
      </div>
    );
  }
  if (!svg) return <div className="my-2 text-gray-400 text-sm">Rendering diagram…</div>;
  return (
    <div className="my-4 flex justify-center" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  if (lang === 'mermaid') return <MermaidDiagram code={code} />;
  return (
    <Highlight code={code} language={lang || 'text'} theme={themes.github}>
      {({ tokens, getLineProps, getTokenProps }) => (
        <pre className="overflow-x-auto rounded border border-gray-200 bg-gray-50 p-4 text-sm my-4">
          {tokens.map((line, i) => (
            <div key={i} {...getLineProps({ line })}>
              {line.map((token, key) => (
                <span key={key} {...getTokenProps({ token })} />
              ))}
            </div>
          ))}
        </pre>
      )}
    </Highlight>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface Props {
  content: string;
  onSourceSelection?: (startLine: number, endLine: number) => void;
}

interface Tooltip {
  x: number;
  y: number;
  start: number;
  end: number;
}

export default function MarkdownPreview({ content, onSourceSelection }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);

  // Clear tooltip whenever the browser selection collapses (click away, Escape, etc.)
  useEffect(() => {
    const handler = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setTooltip(null);
    };
    document.addEventListener('selectionchange', handler);
    return () => document.removeEventListener('selectionchange', handler);
  }, []);

  function handleMouseUp() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !containerRef.current) {
      setTooltip(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const container = containerRef.current;

    const startLine = readLineAttr(range.startContainer, 'data-sl', container);
    const endLine   = readLineAttr(range.endContainer,   'data-el', container);

    if (startLine === null) {
      setTooltip(null);
      return;
    }

    const s = Math.min(startLine, endLine ?? startLine);
    const e = Math.max(startLine, endLine ?? startLine);

    // Position tooltip just above the selection
    const rect = range.getBoundingClientRect();
    setTooltip({ x: rect.left + rect.width / 2, y: rect.top, start: s, end: e });

    onSourceSelection?.(s, e);
  }

  return (
    <>
      {tooltip && (
        <div
          className="fixed z-50 pointer-events-none"
          style={{ left: tooltip.x, top: tooltip.y - 32, transform: 'translateX(-50%)' }}
        >
          <div className="bg-gray-900 text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap">
            {tooltip.start === tooltip.end
              ? `line ${tooltip.start}`
              : `lines ${tooltip.start}–${tooltip.end}`}
            {' '}in source
          </div>
          {/* small triangle */}
          <div className="flex justify-center">
            <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-gray-900" />
          </div>
        </div>
      )}

      <div
        ref={containerRef}
        className="prose prose-sm max-w-none p-6 prose-pre:p-0 prose-pre:bg-transparent prose-pre:border-none"
        onMouseUp={handleMouseUp}
      >
        <Markdown
          remarkPlugins={[remarkGfm, remarkSourceLines]}
          components={{
            code({ children, className }) {
              const match = /language-(\w+)/.exec(className ?? '');
              const code = String(children);
              if (match || code.includes('\n')) {
                return <CodeBlock lang={match?.[1] ?? 'text'} code={code.trimEnd()} />;
              }
              return (
                <code className="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono text-rose-700">
                  {children}
                </code>
              );
            },
            // Strip the default <pre> wrapper but preserve data-sl/data-el so
            // the source-line walk-up still finds them inside code blocks.
            pre({ children, ...rest }) {
              const dataAttrs: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(rest)) {
                if (k.startsWith('data-')) dataAttrs[k] = v;
              }
              return Object.keys(dataAttrs).length > 0
                ? <div {...dataAttrs}>{children}</div>
                : <>{children}</>;
            },
          }}
        >
          {content}
        </Markdown>
      </div>
    </>
  );
}
