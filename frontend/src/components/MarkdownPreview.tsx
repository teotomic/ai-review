import { useEffect, useRef, useState, memo, useCallback } from 'react';
import { FileComment, DiffHighlights } from '../types';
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
// Draggable comment form — full-width, positioned below selection.
// Isolated component so typing doesn't re-render the entire markdown tree.
// ---------------------------------------------------------------------------

interface CommentFormProps {
  anchorRect: { left: number; top: number; width: number; bottom: number };
  startLine: number;
  endLine: number;
  onSubmit: (body: string) => void;
  onCancel: () => void;
}

function CommentForm({ anchorRect, startLine, endLine, onSubmit, onCancel }: CommentFormProps) {
  const [body, setBody] = useState('');
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const [position, setPosition] = useState({ left: anchorRect.left, top: anchorRect.bottom + 8 });
  const dragStartRef = useRef<{ mx: number; my: number; ox: number; oy: number } | null>(null);

  function handleSubmit() {
    if (!body.trim()) return;
    onSubmit(body.trim());
  }

  function handleDragStart(e: React.MouseEvent) {
    e.preventDefault();
    dragStartRef.current = { mx: e.clientX, my: e.clientY, ox: position.left + (dragOffset?.x ?? 0), oy: position.top + (dragOffset?.y ?? 0) };
    const handleMove = (ev: MouseEvent) => {
      if (!dragStartRef.current) return;
      setDragOffset({
        x: ev.clientX - dragStartRef.current.mx + dragStartRef.current.ox - position.left,
        y: ev.clientY - dragStartRef.current.my + dragStartRef.current.oy - position.top,
      });
    };
    const handleUp = () => {
      dragStartRef.current = null;
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleUp);
    };
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleUp);
  }

  const left = position.left + (dragOffset?.x ?? 0);
  const top = position.top + (dragOffset?.y ?? 0);

  return (
    <div
      className="fixed z-50 bg-white border border-gray-200 rounded-lg shadow-xl"
      style={{ left: Math.max(8, left), top, width: Math.max(400, anchorRect.width) }}
      onMouseDown={e => e.stopPropagation()}
    >
      {/* Drag handle */}
      <div
        className="flex items-center justify-between px-4 py-2 bg-gray-50 rounded-t-lg cursor-move border-b border-gray-100 select-none"
        onMouseDown={handleDragStart}
      >
        <span className="text-xs text-gray-500 font-medium">
          {startLine === endLine ? `Line ${startLine}` : `Lines ${startLine}–${endLine}`}
        </span>
        <span className="text-xs text-gray-400">drag to move</span>
      </div>
      <div className="p-4">
        <textarea
          autoFocus
          className="w-full p-3 border border-gray-300 rounded text-sm resize-vertical focus:outline-none focus:ring-2 focus:ring-blue-400"
          rows={6}
          value={body}
          onChange={e => setBody(e.target.value)}
          placeholder="Write a comment..."
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit();
            if (e.key === 'Escape') onCancel();
          }}
        />
        <div className="flex gap-2 mt-3">
          <button onClick={handleSubmit} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm font-medium">Save Comment</button>
          <button onClick={onCancel} className="px-4 py-2 text-gray-600 hover:text-gray-800 text-sm">Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Comment marker overlay — click to toggle, light background on paragraphs
// ---------------------------------------------------------------------------

interface CommentMarkerProps {
  comments: FileComment[];
  containerRef: React.RefObject<HTMLDivElement>;
  onEditComment?: (id: string, body: string) => void;
  onDeleteComment?: (id: string) => void;
}

function CommentMarkerOverlay({ comments, containerRef, onEditComment, onDeleteComment }: CommentMarkerProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [markers, setMarkers] = useState<{ id: string; top: number; height: number; comment: FileComment }[]>([]);

  // Apply light background to commented DOM elements
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;

    // Clear all previous highlights
    container.querySelectorAll('.comment-highlight-bg').forEach(el => {
      el.classList.remove('comment-highlight-bg');
    });

    // Add highlight to elements that overlap with any comment range
    for (const comment of comments) {
      const els = container.querySelectorAll('[data-sl]');
      for (const el of els) {
        const sl = parseInt(el.getAttribute('data-sl') ?? '0', 10);
        const elEnd = parseInt(el.getAttribute('data-el') ?? '0', 10);
        if (sl <= comment.endLine && elEnd >= comment.startLine) {
          el.classList.add('comment-highlight-bg');
        }
      }
    }

    return () => {
      container.querySelectorAll('.comment-highlight-bg').forEach(el => {
        el.classList.remove('comment-highlight-bg');
      });
    };
  }, [comments, containerRef]);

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
          {/* Clickable left border marker + badge */}
          <div
            className="absolute left-0 w-2 bg-blue-500 rounded-r cursor-pointer hover:bg-blue-600 transition-colors"
            style={{ top: m.top, height: Math.max(m.height, 20) }}
            onClick={() => setExpandedId(prev => prev === m.id ? null : m.id)}
          />
          <div
            className="absolute right-2 flex items-center gap-1 bg-blue-500 text-white text-xs font-medium px-1.5 py-0.5 rounded cursor-pointer hover:bg-blue-600 transition-colors"
            style={{ top: m.top + 2 }}
            onClick={() => setExpandedId(prev => prev === m.id ? null : m.id)}
          >
            {m.comment.startLine === m.comment.endLine
              ? `L${m.comment.startLine}`
              : `L${m.comment.startLine}–${m.comment.endLine}`}
          </div>
          {/* Comment card — shown on click toggle */}
          {(expandedId === m.id || editingId === m.id) && (
            <div
              className="absolute left-4 right-4 z-40 bg-white border border-gray-200 rounded-lg shadow-lg p-3"
              style={{ top: m.top + Math.max(m.height, 20) + 4 }}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="text-xs text-gray-400">
                  {m.comment.startLine === m.comment.endLine
                    ? `Line ${m.comment.startLine}`
                    : `Lines ${m.comment.startLine}–${m.comment.endLine}`}
                </div>
                <button
                  onClick={() => { setExpandedId(null); setEditingId(null); }}
                  className="text-gray-400 hover:text-gray-700 text-sm leading-none"
                >
                  ×
                </button>
              </div>
              {editingId === m.id ? (
                <>
                  <textarea
                    autoFocus
                    className="w-full p-2 border border-gray-300 rounded text-sm resize-vertical focus:outline-none focus:ring-1 focus:ring-blue-400"
                    rows={4}
                    value={editBody}
                    onChange={e => setEditBody(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                        onEditComment?.(m.id, editBody.trim());
                        setEditingId(null);
                      }
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                  />
                  <div className="flex gap-2 mt-2">
                    <button
                      onClick={() => { onEditComment?.(m.id, editBody.trim()); setEditingId(null); }}
                      className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm"
                    >Save</button>
                    <button
                      onClick={() => setEditingId(null)}
                      className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm"
                    >Cancel</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm text-gray-800 whitespace-pre-wrap">{m.comment.body}</p>
                  <div className="flex gap-3 mt-2">
                    {onEditComment && (
                      <button
                        onClick={() => { setEditingId(m.id); setEditBody(m.comment.body); }}
                        className="text-xs text-blue-600 hover:underline"
                      >Edit</button>
                    )}
                    {onDeleteComment && (
                      <button
                        onClick={() => onDeleteComment(m.id)}
                        className="text-xs text-red-600 hover:underline"
                      >Delete</button>
                    )}
                  </div>
                </>
              )}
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
      <style>{`
        .comment-highlight-bg {
          background-color: rgba(219, 234, 254, 0.4);
          border-left: 3px solid rgb(147, 197, 253);
          padding-left: 8px;
          margin-left: -11px;
          border-radius: 2px;
        }
        .diff-added-bg {
          background-color: rgba(187, 247, 208, 0.5);
          border-left: 3px solid rgb(74, 222, 128);
          padding-left: 8px;
          margin-left: -11px;
          border-radius: 2px;
        }
        .diff-removed-block {
          margin: 4px 0;
          padding: 8px 12px;
          border: 1px solid rgb(252, 165, 165);
          border-radius: 4px;
          background-color: rgb(254, 242, 242);
          font-size: 0.875rem;
          color: rgb(153, 27, 27);
          overflow-x: auto;
        }
      `}</style>
      <Markdown
        remarkPlugins={[remarkGfm, remarkSourceLines]}
        components={{
          code({ children, className, ...rest }) {
            const match = /language-(\w+)/.exec(className ?? '');
            const code = String(children);
            if (match || code.includes('\n')) {
              // Forward data-sl/data-el so readLineAttr walk-up finds code blocks
              const dataAttrs: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(rest)) {
                if (typeof k === 'string' && k.startsWith('data-')) dataAttrs[k] = v;
              }
              return <div {...dataAttrs}><CodeBlock lang={match?.[1] ?? 'text'} code={code.trimEnd()} /></div>;
            }
            return (
              <code className="bg-gray-100 px-1.5 py-0.5 rounded text-sm font-mono text-rose-700">
                {children}
              </code>
            );
          },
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
  diffHighlights?: DiffHighlights;
  onSourceSelection?: (startLine: number, endLine: number) => void;
  onAddComment?: (c: Omit<FileComment, 'id'>) => void;
  onEditComment?: (id: string, body: string) => void;
  onDeleteComment?: (id: string) => void;
}

interface SelectionInfo {
  startLine: number;
  endLine: number;
  rect: { left: number; top: number; width: number; bottom: number };
}

export default function MarkdownPreview({ path, content, comments, diffHighlights, onSourceSelection, onAddComment, onEditComment, onDeleteComment }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [commentFormOpen, setCommentFormOpen] = useState(false);

  // Store callback in ref so the memoized handleMouseUp never goes stale
  const onSourceSelectionRef = useRef(onSourceSelection);
  onSourceSelectionRef.current = onSourceSelection;

  // Clear selection whenever the browser selection collapses (click away, Escape, etc.)
  useEffect(() => {
    const handler = () => {
      const sel = window.getSelection();
      if (!sel || (sel.isCollapsed && !commentFormOpen)) {
        setSelection(null);
      }
    };
    document.addEventListener('selectionchange', handler);
    return () => document.removeEventListener('selectionchange', handler);
  }, [commentFormOpen]);

  // Apply green CSS classes for added lines
  useEffect(() => {
    if (!diffHighlights || !containerRef.current) return;

    const timer = setTimeout(() => {
      if (!containerRef.current) return;
      const { addedLines } = diffHighlights;
      const els = containerRef.current.querySelectorAll('[data-sl]');

      for (const el of els) {
        const sl = parseInt(el.getAttribute('data-sl') ?? '0', 10);
        const elEnd = parseInt(el.getAttribute('data-el') ?? '0', 10);
        let hasAdded = false;
        for (let ln = sl; ln <= elEnd; ln++) {
          if (addedLines.has(ln)) { hasAdded = true; break; }
        }
        if (hasAdded) {
          el.classList.add('diff-added-bg');
        }
      }
    }, 100);

    return () => {
      clearTimeout(timer);
      if (!containerRef.current) return;
      containerRef.current.querySelectorAll('.diff-added-bg').forEach(el => el.classList.remove('diff-added-bg'));
    };
  }, [diffHighlights, containerRef, content]);

  // Insert removed-text blocks into the DOM (between top-level prose children)
  useEffect(() => {
    if (!diffHighlights || !containerRef.current) return;

    const timer = setTimeout(() => {
      if (!containerRef.current) return;
      const container = containerRef.current;
      const { removedAfter } = diffHighlights;
      const els = Array.from(container.querySelectorAll('[data-sl]'));

      for (const [afterLine, lines] of removedAfter) {
        // Find closest element: exact range match or closest preceding
        let bestEl: Element | null = null;
        let bestElEnd = -1;

        for (const el of els) {
          const sl = parseInt(el.getAttribute('data-sl') ?? '0', 10);
          const elEnd = parseInt(el.getAttribute('data-el') ?? '0', 10);

          if (sl <= afterLine && elEnd >= afterLine) {
            bestEl = el;
            break;
          }
          if (elEnd <= afterLine && elEnd > bestElEnd) {
            bestEl = el;
            bestElEnd = elEnd;
          }
        }

        if (!bestEl && els.length > 0) {
          bestEl = afterLine === 0 ? els[0] : els[els.length - 1];
        }

        if (bestEl) {
          // Walk up to find a direct child of the prose container
          let insertAfter: Element = bestEl as Element;
          while (insertAfter.parentElement && insertAfter.parentElement !== container) {
            insertAfter = insertAfter.parentElement;
          }

          const block = document.createElement('div');
          block.className = 'diff-removed-block';
          block.innerHTML = lines.map(l =>
            `<div style="white-space:pre-wrap"><span style="color:rgb(248,113,113);user-select:none;margin-right:4px">−</span>${l.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>`
          ).join('');
          insertAfter.insertAdjacentElement('afterend', block);
        }
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      if (!containerRef.current) return;
      containerRef.current.querySelectorAll('.diff-removed-block').forEach(el => el.remove());
    };
  }, [diffHighlights, containerRef, content]);

  // useCallback with empty deps — stable reference so memo on MarkdownRenderer
  // prevents re-renders during selection (which would destroy DOM and clear selection).
  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount || !containerRef.current) {
      setSelection(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const container = containerRef.current;

    const startLine = readLineAttr(range.startContainer, 'data-sl', container);
    const endLine   = readLineAttr(range.endContainer,   'data-el', container);

    if (startLine === null) {
      setSelection(null);
      return;
    }

    const s = Math.min(startLine, endLine ?? startLine);
    const e = Math.max(startLine, endLine ?? startLine);

    // Get the bounding rect of the selection range for positioning
    const rangeRect = range.getBoundingClientRect();
    // Also get container rect for relative width
    const containerRect = container.getBoundingClientRect();

    setSelection({
      startLine: s,
      endLine: e,
      rect: {
        left: containerRect.left,
        top: rangeRect.top,
        width: containerRect.width,
        bottom: rangeRect.bottom,
      },
    });

    onSourceSelectionRef.current?.(s, e);
  }, []);

  function handleCommentSubmit(body: string) {
    if (!selection || !onAddComment) return;
    const { startLine, endLine } = selection;
    const contentLines = content.split('\n').slice(startLine - 1, endLine);
    onAddComment({
      file: path,
      startLine,
      endLine,
      contentLines,
      body,
    });
    setCommentFormOpen(false);
    setSelection(null);
  }

  function handleCommentCancel() {
    setCommentFormOpen(false);
    setSelection(null);
  }

  return (
    <div className="relative" ref={wrapperRef}>
      {/* "Add Comment" button — below the selection, prominent */}
      {selection && !commentFormOpen && onAddComment && (
        <div
          className="fixed z-50"
          style={{ left: selection.rect.left + selection.rect.width / 2, top: selection.rect.bottom + 4, transform: 'translateX(-50%)' }}
        >
          <button
            onClick={() => setCommentFormOpen(true)}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-lg text-sm font-medium transition-colors flex items-center gap-1.5"
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            Add Comment
            <span className="text-blue-200 text-xs ml-1">
              {selection.startLine === selection.endLine
                ? `L${selection.startLine}`
                : `L${selection.startLine}–${selection.endLine}`}
            </span>
          </button>
        </div>
      )}

      {/* Comment form — full width, below selection, draggable */}
      {commentFormOpen && selection && (
        <CommentForm
          anchorRect={selection.rect}
          startLine={selection.startLine}
          endLine={selection.endLine}
          onSubmit={handleCommentSubmit}
          onCancel={handleCommentCancel}
        />
      )}

      {/* Comment markers */}
      {comments && comments.length > 0 && (
        <CommentMarkerOverlay
          comments={comments}
          containerRef={containerRef}
          onEditComment={onEditComment}
          onDeleteComment={onDeleteComment}
        />
      )}

      {/* Removed-text blocks — absolutely positioned, rendered via React */}
      {removedBlocks.map((block, i) => (
        <div
          key={`rm-${i}`}
          className="absolute left-0 right-0 z-10"
          style={{ top: block.top }}
        >
          <div className="diff-removed-block">
            {block.lines.map((line, j) => (
              <div key={j} className="whitespace-pre-wrap">
                <span className="text-red-400 select-none mr-1">−</span>{line}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Markdown content — memoized, only re-renders when content changes */}
      <MarkdownRenderer
        content={content}
        onMouseUp={handleMouseUp}
        containerRef={containerRef}
      />
    </div>
  );
}
