import { useState, useRef, useCallback, useEffect, useMemo } from 'react';

/* ═══════════════════════════════════════════════════════════════════
   1. BLOCK-LEVEL PARSING — split markdown into typed blocks
   ═══════════════════════════════════════════════════════════════════ */

interface Block {
  type: string;   // "h1" | "h2" | "h3" | "paragraph" | "list"
  raw: string;
}

function parseBlocks(md: string): Block[] {
  const lines = md.split('\n');
  const blocks: Block[] = [];
  let buf: string[] = [];
  let inList = false;

  const flush = () => {
    if (buf.length === 0) return;
    const text = buf.join('\n').trim();
    if (text) blocks.push({ type: 'paragraph', raw: text });
    buf = [];
  };

  for (const line of lines) {
    if (/^#{1,3}\s/.test(line)) {
      flush();
      const level = line.match(/^(#+)/)![1].length;
      blocks.push({ type: `h${level}`, raw: line.replace(/^#+\s*/, '') });
    } else if (/^- /.test(line)) {
      if (!inList) flush();
      inList = true;
      buf.push(line);
    } else if (line.trim() === '') {
      if (inList) {
        blocks.push({ type: 'list', raw: buf.join('\n') });
        buf = [];
        inList = false;
      } else {
        flush();
      }
    } else {
      if (inList) {
        blocks.push({ type: 'list', raw: buf.join('\n') });
        buf = [];
        inList = false;
      }
      buf.push(line);
    }
  }
  if (inList) blocks.push({ type: 'list', raw: buf.join('\n') });
  else flush();
  return blocks;
}

/* ═══════════════════════════════════════════════════════════════════
   2. BLOCK-LEVEL DIFF — match blocks, then word-diff modified ones
   ═══════════════════════════════════════════════════════════════════ */

interface WordDiffToken {
  type: 'eq' | 'ins' | 'del';
  value: string;
}

interface DiffOp {
  status: 'equal' | 'added' | 'removed' | 'modified';
  block: Block;
  oldBlock?: Block;
  wordDiff?: WordDiffToken[];
  blockIdx: number;
}

function diffBlocks(oldBlocks: Block[], newBlocks: Block[]): DiffOp[] {
  return lcsBlocks(oldBlocks, newBlocks);
}

function lcsBlocks(a: Block[], b: Block[]): DiffOp[] {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1].raw === b[j - 1].raw
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);

  let i = m, j = n;
  const stack: DiffOp[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1].raw === b[j - 1].raw) {
      stack.push({ status: 'equal', block: b[j - 1], blockIdx: -1 });
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      if (i > 0 && a[i - 1].type === b[j - 1].type && similarity(a[i - 1].raw, b[j - 1].raw) > 0.3) {
        stack.push({
          status: 'modified',
          block: b[j - 1],
          oldBlock: a[i - 1],
          wordDiff: wordDiff(a[i - 1].raw, b[j - 1].raw),
          blockIdx: -1,
        });
        i--; j--;
      } else {
        stack.push({ status: 'added', block: b[j - 1], blockIdx: -1 });
        j--;
      }
    } else {
      stack.push({ status: 'removed', block: a[i - 1], blockIdx: -1 });
      i--;
    }
  }
  const result: DiffOp[] = [];
  while (stack.length) {
    const item = stack.pop()!;
    item.blockIdx = result.length;
    result.push(item);
  }
  return result;
}

function similarity(a: string, b: string): number {
  const sa = new Set(a.toLowerCase().split(/\s+/));
  const sb = new Set(b.toLowerCase().split(/\s+/));
  let common = 0;
  for (const w of sa) if (sb.has(w)) common++;
  return common / Math.max(sa.size, sb.size);
}

/* ═══════════════════════════════════════════════════════════════════
   3. WORD-LEVEL DIFF — for modified blocks only
   ═══════════════════════════════════════════════════════════════════ */
function wordDiff(oldStr: string, newStr: string): WordDiffToken[] {
  const a = oldStr.split(/(\s+)/);
  const b = newStr.split(/(\s+)/);
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);

  let i = m, j = n;
  const stack: WordDiffToken[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      stack.push({ type: 'eq', value: a[i - 1] });
      i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      stack.push({ type: 'ins', value: b[j - 1] });
      j--;
    } else {
      stack.push({ type: 'del', value: a[i - 1] });
      i--;
    }
  }
  const result: WordDiffToken[] = [];
  while (stack.length) result.push(stack.pop()!);
  return result;
}

/* ═══════════════════════════════════════════════════════════════════
   4. RENDER HELPERS
   ═══════════════════════════════════════════════════════════════════ */
function inlineMd(text: string): string {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code class="bg-gray-100 px-1 py-0.5 rounded text-xs font-mono text-rose-700">$1</code>');
}

function WordDiffSpan({ diff }: { diff: WordDiffToken[] }) {
  return (
    <>
      {diff.map((d, i) => {
        const html = inlineMd(d.value);
        if (d.type === 'del') return <span key={i} className="bg-red-100 text-red-700 line-through rounded-sm px-px" dangerouslySetInnerHTML={{ __html: html }} />;
        if (d.type === 'ins') return <span key={i} className="bg-green-100 text-green-700 rounded-sm px-px" dangerouslySetInnerHTML={{ __html: html }} />;
        return <span key={i} dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </>
  );
}

function BlockContent({ block }: { block: Block }) {
  if (block.type === 'list') {
    const items = block.raw.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2));
    return (
      <ul className="list-disc pl-5 my-1">
        {items.map((item, i) => (
          <li key={i} className="my-0.5" dangerouslySetInnerHTML={{ __html: inlineMd(item) }} />
        ))}
      </ul>
    );
  }
  if (block.type === 'h1') return <h1 className="text-2xl font-bold my-1 tracking-tight" dangerouslySetInnerHTML={{ __html: inlineMd(block.raw) }} />;
  if (block.type === 'h2') return <h2 className="text-xl font-bold my-1 tracking-tight" dangerouslySetInnerHTML={{ __html: inlineMd(block.raw) }} />;
  if (block.type === 'h3') return <h3 className="text-base font-semibold my-0.5" dangerouslySetInnerHTML={{ __html: inlineMd(block.raw) }} />;
  return <p className="my-0.5" dangerouslySetInnerHTML={{ __html: inlineMd(block.raw) }} />;
}

interface ItemDiff {
  status: 'equal' | 'added' | 'removed' | 'modified';
  value?: string;
  wordDiff?: WordDiffToken[];
}

function lcsItems(a: string[], b: string[]): ItemDiff[] {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  let i = m, j = n;
  const stack: ItemDiff[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      stack.push({ status: 'equal', value: a[i - 1] }); i--; j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      if (i > 0 && similarity(a[i - 1], b[j - 1]) > 0.3) {
        stack.push({ status: 'modified', wordDiff: wordDiff(a[i - 1], b[j - 1]) }); i--; j--;
      } else {
        stack.push({ status: 'added', value: b[j - 1] }); j--;
      }
    } else {
      stack.push({ status: 'removed', value: a[i - 1] }); i--;
    }
  }
  const result: ItemDiff[] = [];
  while (stack.length) result.push(stack.pop()!);
  return result;
}

function ModifiedBlock({ op }: { op: DiffOp }) {
  if (op.block.type === 'list' && op.oldBlock) {
    const oldItems = op.oldBlock.raw.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2));
    const newItems = op.block.raw.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2));
    const itemDiffs = lcsItems(oldItems, newItems);
    return (
      <ul className="list-disc pl-5 my-1">
        {itemDiffs.map((d, i) => {
          if (d.status === 'equal') return <li key={i} className="my-0.5" dangerouslySetInnerHTML={{ __html: inlineMd(d.value!) }} />;
          if (d.status === 'added') return <li key={i} className="my-0.5 bg-green-50 rounded px-1" dangerouslySetInnerHTML={{ __html: inlineMd(d.value!) }} />;
          if (d.status === 'removed') return <li key={i} className="my-0.5 bg-red-50 line-through text-gray-400 rounded px-1" dangerouslySetInnerHTML={{ __html: inlineMd(d.value!) }} />;
          if (d.status === 'modified') return <li key={i} className="my-0.5"><WordDiffSpan diff={d.wordDiff!} /></li>;
          return null;
        })}
      </ul>
    );
  }
  if (!op.wordDiff) return <BlockContent block={op.block} />;
  if (op.block.type === 'h1') return <h1 className="text-2xl font-bold my-1 tracking-tight"><WordDiffSpan diff={op.wordDiff} /></h1>;
  if (op.block.type === 'h2') return <h2 className="text-xl font-bold my-1 tracking-tight"><WordDiffSpan diff={op.wordDiff} /></h2>;
  if (op.block.type === 'h3') return <h3 className="text-base font-semibold my-0.5"><WordDiffSpan diff={op.wordDiff} /></h3>;
  return <p className="my-0.5"><WordDiffSpan diff={op.wordDiff} /></p>;
}

/* ═══════════════════════════════════════════════════════════════════
   5. COMMENT TYPES
   ═══════════════════════════════════════════════════════════════════ */
interface BlockComment {
  id: number;
  blockIdx: number;
  body: string;
  time: string;
  resolved: boolean;
}

/* ═══════════════════════════════════════════════════════════════════
   6. MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */
interface Props {
  oldContent: string;
  newContent: string;
}

export default function MarkdownDiffPreview({ oldContent, newContent }: Props) {
  const [comments, setComments] = useState<BlockComment[]>([]);
  const [pendingBlock, setPendingBlock] = useState<number | null>(null);
  const [commentText, setCommentText] = useState('');
  const [hoveredComment, setHoveredComment] = useState<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const oldBlocks = useMemo(() => parseBlocks(oldContent), [oldContent]);
  const newBlocks = useMemo(() => parseBlocks(newContent), [newContent]);
  const ops = useMemo(() => diffBlocks(oldBlocks, newBlocks), [oldBlocks, newBlocks]);

  useEffect(() => {
    if (pendingBlock !== null && inputRef.current) inputRef.current.focus();
  }, [pendingBlock]);

  const submitComment = useCallback(() => {
    if (pendingBlock === null || !commentText.trim()) return;
    setComments(prev => [...prev, {
      id: Date.now(),
      blockIdx: pendingBlock,
      body: commentText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      resolved: false,
    }]);
    setPendingBlock(null);
    setCommentText('');
  }, [pendingBlock, commentText]);

  const resolveComment = (id: number) => setComments(p => p.map(c => c.id === id ? { ...c, resolved: !c.resolved } : c));
  const deleteComment = (id: number) => setComments(p => p.filter(c => c.id !== id));

  const commentsByBlock = useMemo(() => {
    const map: Record<number, BlockComment[]> = {};
    for (const c of comments) {
      if (!map[c.blockIdx]) map[c.blockIdx] = [];
      map[c.blockIdx].push(c);
    }
    return map;
  }, [comments]);

  const unresolvedCount = comments.filter(c => !c.resolved).length;

  // Summary counts
  const addedCount = ops.filter(op => op.status === 'added').length;
  const removedCount = ops.filter(op => op.status === 'removed').length;
  const modifiedCount = ops.filter(op => op.status === 'modified').length;

  return (
    <div className="flex flex-col h-full text-sm text-gray-800">
      {/* Summary bar */}
      {(addedCount > 0 || removedCount > 0 || modifiedCount > 0) && (
        <div className="flex items-center gap-4 px-4 py-2 border-b border-gray-200 bg-gray-50 text-xs text-gray-500 shrink-0">
          {addedCount > 0 && <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-green-200 border border-green-300" />{addedCount} added</span>}
          {removedCount > 0 && <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-red-200 border border-red-300" />{removedCount} removed</span>}
          {modifiedCount > 0 && <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-purple-200 border border-purple-300" />{modifiedCount} modified</span>}
          {unresolvedCount > 0 && (
            <span className="ml-auto bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full text-xs font-medium">
              {unresolvedCount} open
            </span>
          )}
        </div>
      )}

      {/* Diff blocks */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto py-4 px-3">
          {ops.map((op, i) => {
            const blockComments = commentsByBlock[i] || [];
            const hasUnresolved = blockComments.some(c => !c.resolved);
            const isHovered = hoveredComment !== null && blockComments.some(c => c.id === hoveredComment);
            const isPending = pendingBlock === i;

            return (
              <div key={i} className="grid gap-0 mb-0.5" style={{ gridTemplateColumns: '24px 1fr 220px' }}>
                {/* Gutter */}
                <div className="flex flex-col items-center pt-1.5 gap-1 select-none">
                  {op.status === 'added' && (
                    <span className="w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold bg-green-100 text-green-700">+</span>
                  )}
                  {op.status === 'removed' && (
                    <span className="w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold bg-red-100 text-red-700">−</span>
                  )}
                  {op.status === 'modified' && (
                    <span className="w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold bg-purple-100 text-purple-600">~</span>
                  )}
                  {hasUnresolved && <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />}
                </div>

                {/* Content */}
                <div
                  className={[
                    'px-3 py-1 rounded border-[1.5px] border-transparent cursor-pointer transition-all duration-100 leading-relaxed',
                    op.status === 'added' && 'bg-green-50/60 border-green-200/50',
                    op.status === 'removed' && 'bg-red-50/60 border-red-200/50 line-through text-gray-400',
                    op.status === 'modified' && 'bg-purple-50/30 border-purple-200/30',
                    isHovered && '!border-amber-400 !bg-amber-50/30',
                    isPending && '!border-gray-700 shadow-[0_0_0_2px_rgba(0,0,0,0.06)]',
                  ].filter(Boolean).join(' ')}
                  onClick={() => {
                    if (pendingBlock === i) { setPendingBlock(null); setCommentText(''); }
                    else { setPendingBlock(i); setCommentText(''); }
                  }}
                >
                  {op.status === 'modified'
                    ? <ModifiedBlock op={op} />
                    : <BlockContent block={op.block} />}
                </div>

                {/* Comment lane */}
                <div className="flex flex-col gap-1 pl-2 py-0.5">
                  {blockComments.map(c => (
                    <div
                      key={c.id}
                      className={`bg-white border border-gray-200 rounded-lg px-2.5 py-2 text-xs transition-all ${c.resolved ? 'opacity-40 border-dashed' : ''}`}
                      onMouseEnter={() => setHoveredComment(c.id)}
                      onMouseLeave={() => setHoveredComment(null)}
                    >
                      <div className="leading-snug text-gray-700 mb-1">{c.body}</div>
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-gray-400 flex-1">{c.time}</span>
                        <button
                          className="w-5 h-5 rounded border border-gray-200 flex items-center justify-center text-[10px] text-gray-500 hover:bg-gray-100"
                          onClick={e => { e.stopPropagation(); resolveComment(c.id); }}
                        >
                          {c.resolved ? '↩' : '✓'}
                        </button>
                        <button
                          className="w-5 h-5 rounded border border-gray-200 flex items-center justify-center text-[10px] text-gray-500 hover:bg-red-50 hover:text-red-500"
                          onClick={e => { e.stopPropagation(); deleteComment(c.id); }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                  {isPending && (
                    <div className="bg-white border border-gray-700 rounded-lg px-2.5 py-2 shadow-sm">
                      <textarea
                        ref={inputRef}
                        className="w-full border border-gray-200 rounded px-2 py-1.5 text-xs leading-snug resize-none outline-none focus:border-gray-700"
                        rows={2}
                        placeholder="Add comment..."
                        value={commentText}
                        onChange={e => setCommentText(e.target.value)}
                        onClick={e => e.stopPropagation()}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitComment();
                          if (e.key === 'Escape') { setPendingBlock(null); setCommentText(''); }
                        }}
                      />
                      <div className="flex justify-end gap-1 mt-1.5">
                        <button
                          className="px-2 py-1 text-[10px] text-gray-500 border border-gray-200 rounded hover:bg-gray-50"
                          onClick={e => { e.stopPropagation(); setPendingBlock(null); }}
                        >
                          Cancel
                        </button>
                        <button
                          className="px-2 py-1 text-[10px] font-semibold text-white bg-gray-800 rounded flex items-center gap-1"
                          style={{ opacity: commentText.trim() ? 1 : 0.4 }}
                          onClick={e => { e.stopPropagation(); submitComment(); }}
                        >
                          Comment <span className="text-[8px] opacity-50">⌘↵</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer legend */}
      <div className="flex items-center justify-center gap-5 px-4 py-1.5 border-t border-gray-200 bg-white shrink-0">
        <span className="flex items-center gap-1.5 text-[11px] text-gray-500"><span className="w-3 h-3 rounded-sm bg-red-100 border border-red-200" />Removed</span>
        <span className="flex items-center gap-1.5 text-[11px] text-gray-500"><span className="w-3 h-3 rounded-sm bg-green-100 border border-green-200" />Added</span>
        <span className="flex items-center gap-1.5 text-[11px] text-gray-500"><span className="w-3 h-3 rounded-sm bg-purple-100 border border-purple-200" />Modified</span>
        <span className="text-[11px] text-gray-400 ml-2">Click any block to comment</span>
      </div>
    </div>
  );
}
