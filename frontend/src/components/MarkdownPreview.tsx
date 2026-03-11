import { useEffect, useRef, useState } from 'react';
import { FileComment } from '../types';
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
  path: string;
  content: string;
  comments?: FileComment[];
  onSourceSelection?: (startLine: number, endLine: number) => void;
  onAddComment?: (c: Omit<FileComment, 'id'>) => void;
}

interface Tooltip {
  x: number;
  y: number;
  start: number;
  end: number;
}

export default function MarkdownPreview({ path, content, comments, onSourceSelection, onAddComment }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<Tooltip | null>(null);
  const [pendingRange, setPendingRange] = useState<{ startLine: number; endLine: number } | null>(null);
  const [commentFormOpen, setCommentFormOpen] = useState(false);
  const [newBody, setNewBody] = useState('');
  const formRef = useRef<HTMLDivElement>(null);

  // Clear tooltip whenever the browser selection collapses (click away, Escape, etc.)
  useEffect(() => {
    const handler = () => {
      const sel = window.getSelection();
      if (!sel || (sel.isCollapsed && !commentFormOpen)) {
        setTooltip(null);
        setPendingRange(null);
      }
    };
    document.addEventListener('selectionchange', handler);
    return () => document.removeEventListener('selectionchange', handler);
  }, [commentFormOpen]);

  useEffect(() => {
    if (!comments?.length || !containerRef.current) return;

    // Remove old markers
    containerRef.current.querySelectorAll('.comment-marker').forEach(el => el.remove());

    for (const comment of comments) {
      // Find the first DOM element whose data-sl/data-el range overlaps the comment
      const els = containerRef.current.querySelectorAll('[data-sl]');
      for (const el of els) {
        const sl = parseInt(el.getAttribute('data-sl') ?? '0', 10);
        const elEnd = parseInt(el.getAttribute('data-el') ?? '0', 10);
        if (sl <= comment.endLine && elEnd >= comment.startLine) {
          const marker = document.createElement('div');
          marker.className = 'comment-marker';
          marker.style.cssText =
            'position:absolute;left:-4px;width:4px;background:#3b82f6;border-radius:2px;cursor:pointer;';
          marker.title = `Comment on lines ${comment.startLine}–${comment.endLine}`;

          // Position relative to the found element
          const parent = el as HTMLElement;
          if (getComputedStyle(parent).position === 'static') {
            parent.style.position = 'relative';
          }
          marker.style.top = '0';
          marker.style.height = `${parent.offsetHeight}px`;
          parent.appendChild(marker);
          break; // one marker per comment
        }
      }
    }
  }, [comments]);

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

    setPendingRange({ startLine: s, endLine: e });

    // Position tooltip just above the selection
    const rect = range.getBoundingClientRect();
    setTooltip({ x: rect.left + rect.width / 2, y: rect.top, start: s, end: e });

    onSourceSelection?.(s, e);
  }

  function handleCommentSubmit() {
    if (!newBody.trim() || !pendingRange || !onAddComment) return;
    const { startLine, endLine } = pendingRange;
    const contentLines = content.split('\n').slice(startLine - 1, endLine);
    onAddComment({
      file: path,
      startLine,
      endLine,
      contentLines,
      body: newBody.trim(),
    });
    setNewBody('');
    setCommentFormOpen(false);
    setPendingRange(null);
    setTooltip(null);
  }

  function handleCommentCancel() {
    setNewBody('');
    setCommentFormOpen(false);
    setPendingRange(null);
    setTooltip(null);
  }

  return (
    <>
      {tooltip && !commentFormOpen && (
        <div
          className="fixed z-50"
          style={{ left: tooltip.x, top: tooltip.y - 40, transform: 'translateX(-50%)' }}
        >
          <div className="bg-gray-900 text-white text-xs px-2 py-1 rounded shadow-lg whitespace-nowrap flex items-center gap-2">
            <span>
              {tooltip.start === tooltip.end
                ? `line ${tooltip.start}`
                : `lines ${tooltip.start}–${tooltip.end}`}
            </span>
            {onAddComment && (
              <button
                onClick={() => setCommentFormOpen(true)}
                className="text-blue-300 hover:text-blue-100 font-medium"
              >
                + Comment
              </button>
            )}
          </div>
          <div className="flex justify-center">
            <div className="w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-gray-900" />
          </div>
        </div>
      )}

      {commentFormOpen && pendingRange && (
        <div
          ref={formRef}
          className="fixed z-50 w-80 bg-white border border-gray-200 rounded-lg shadow-xl p-3"
          style={{
            left: tooltip?.x ?? 200,
            top: (tooltip?.y ?? 200) + 8,
            transform: 'translateX(-50%)',
          }}
        >
          <div className="text-xs text-gray-500 mb-2">
            {pendingRange.startLine === pendingRange.endLine
              ? `Line ${pendingRange.startLine}`
              : `Lines ${pendingRange.startLine}–${pendingRange.endLine}`}
          </div>
          <textarea
            autoFocus
            className="w-full p-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
            rows={3}
            value={newBody}
            onChange={e => setNewBody(e.target.value)}
            placeholder="Write a comment..."
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleCommentSubmit();
              if (e.key === 'Escape') handleCommentCancel();
            }}
          />
          <div className="flex gap-2 mt-2">
            <button onClick={handleCommentSubmit} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm">Save</button>
            <button onClick={handleCommentCancel} className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm">Cancel</button>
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
