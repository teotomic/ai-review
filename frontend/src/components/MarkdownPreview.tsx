import { useEffect, useRef, useState, memo, useCallback } from 'react';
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
        <pre className="overflow-x-auto rounded border border-gray-200 bg-gray-50 p-4 text-sm my-4 select-text">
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
// Floating comment form — isolated component so typing doesn't re-render
// the entire markdown tree.
// ---------------------------------------------------------------------------

interface CommentFormProps {
  x: number;
  y: number;
  startLine: number;
  endLine: number;
  onSubmit: (body: string) => void;
  onCancel: () => void;
}

function CommentForm({ x, y, startLine, endLine, onSubmit, onCancel }: CommentFormProps) {
  const [body, setBody] = useState('');

  function handleSubmit() {
    if (!body.trim()) return;
    onSubmit(body.trim());
  }

  return (
    <div
      className="fixed z-50 w-80 bg-white border border-gray-200 rounded-lg shadow-xl p-3"
      style={{ left: x, top: y + 8, transform: 'translateX(-50%)' }}
      onMouseDown={e => e.stopPropagation()}
    >
      <div className="text-xs text-gray-500 mb-2">
        {startLine === endLine ? `Line ${startLine}` : `Lines ${startLine}–${endLine}`}
      </div>
      <textarea
        autoFocus
        className="w-full p-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
        rows={3}
        value={body}
        onChange={e => setBody(e.target.value)}
        placeholder="Write a comment..."
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit();
          if (e.key === 'Escape') onCancel();
        }}
      />
      <div className="flex gap-2 mt-2">
        <button onClick={handleSubmit} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm">Save</button>
        <button onClick={onCancel} className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm">Cancel</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Comment marker overlay — shows comment content on click
// ---------------------------------------------------------------------------

function CommentMarkerOverlay({ comments, containerRef }: { comments: FileComment[]; containerRef: React.RefObject<HTMLDivElement> }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [markers, setMarkers] = useState<{ id: string; top: number; height: number; comment: FileComment }[]>([]);

  useEffect(() => {
    if (!comments.length || !containerRef.current) {
      setMarkers([]);
      return;
    }

    const container = containerRef.current;
    const containerRect = container.getBoundingClientRect();
    const scrollTop = container.scrollTop;
    const newMarkers: typeof markers = [];

    for (const comment of comments) {
      const els = container.querySelectorAll('[data-sl]');
      for (const el of els) {
        const sl = parseInt(el.getAttribute('data-sl') ?? '0', 10);
        const elEnd = parseInt(el.getAttribute('data-el') ?? '0', 10);
        if (sl <= comment.endLine && elEnd >= comment.startLine) {
          const elRect = (el as HTMLElement).getBoundingClientRect();
          newMarkers.push({
            id: comment.id,
            top: elRect.top - containerRect.top + scrollTop,
            height: elRect.height,
            comment,
          });
          break;
        }
      }
    }

    setMarkers(newMarkers);
  }, [comments, containerRef]);

  if (!markers.length) return null;

  return (
    <>
      {markers.map(m => (
        <div key={m.id}>
          {/* Blue bar marker */}
          <div
            className="absolute left-0 w-1 bg-blue-500 rounded-r cursor-pointer hover:bg-blue-600 transition-colors"
            style={{ top: m.top, height: Math.max(m.height, 8) }}
            onClick={() => setExpanded(expanded === m.id ? null : m.id)}
            title={`${m.comment.startLine === m.comment.endLine ? `Line ${m.comment.startLine}` : `Lines ${m.comment.startLine}–${m.comment.endLine}`}: ${m.comment.body}`}
          />
          {/* Expanded comment card */}
          {expanded === m.id && (
            <div
              className="absolute left-3 z-40 w-72 bg-white border border-gray-200 rounded-lg shadow-lg p-3"
              style={{ top: m.top }}
            >
              <div className="text-xs text-gray-400 mb-1">
                {m.comment.startLine === m.comment.endLine
                  ? `Line ${m.comment.startLine}`
                  : `Lines ${m.comment.startLine}–${m.comment.endLine}`}
              </div>
              <p className="text-sm text-gray-800 whitespace-pre-wrap">{m.comment.body}</p>
              <button
                onClick={() => setExpanded(null)}
                className="mt-2 text-xs text-gray-400 hover:text-gray-600"
              >
                Close
              </button>
            </div>
          )}
        </div>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Memoized markdown renderer — only re-renders when content changes
// ---------------------------------------------------------------------------

const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  onMouseUp,
  containerRef,
}: {
  content: string;
  onMouseUp: () => void;
  containerRef: React.RefObject<HTMLDivElement>;
}) {
  return (
    <div
      ref={containerRef}
      className="prose prose-sm max-w-none p-6 prose-pre:p-0 prose-pre:bg-transparent prose-pre:border-none"
      onMouseUp={onMouseUp}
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
          // Always wrap in a div with data attributes so code blocks are
          // selectable and the source-line walk-up finds them.
          pre({ children, ...rest }) {
            const dataAttrs: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(rest)) {
              if (k.startsWith('data-')) dataAttrs[k] = v;
            }
            return <div {...dataAttrs}>{children}</div>;
          },
        }}
      >
        {content}
      </Markdown>
    </div>
  );
});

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

  const handleMouseUp = useCallback(() => {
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
  }, [onSourceSelection]);

  function handleCommentSubmit(body: string) {
    if (!pendingRange || !onAddComment) return;
    const { startLine, endLine } = pendingRange;
    const contentLines = content.split('\n').slice(startLine - 1, endLine);
    onAddComment({
      file: path,
      startLine,
      endLine,
      contentLines,
      body,
    });
    setCommentFormOpen(false);
    setPendingRange(null);
    setTooltip(null);
  }

  function handleCommentCancel() {
    setCommentFormOpen(false);
    setPendingRange(null);
    setTooltip(null);
  }

  return (
    <div className="relative">
      {/* Tooltip */}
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

      {/* Comment form — isolated component, typing here won't re-render markdown */}
      {commentFormOpen && pendingRange && (
        <CommentForm
          x={tooltip?.x ?? 200}
          y={tooltip?.y ?? 200}
          startLine={pendingRange.startLine}
          endLine={pendingRange.endLine}
          onSubmit={handleCommentSubmit}
          onCancel={handleCommentCancel}
        />
      )}

      {/* Comment markers */}
      {comments && comments.length > 0 && (
        <CommentMarkerOverlay comments={comments} containerRef={containerRef} />
      )}

      {/* Markdown content — memoized, only re-renders when content changes */}
      <MarkdownRenderer
        content={content}
        onMouseUp={handleMouseUp}
        containerRef={containerRef}
      />
    </div>
  );
}
