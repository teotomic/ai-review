# AI Review Tool Enhancements — Implementation Plan

> **For agentic workers:** REQUIRED: Use superpowers:subagent-driven-development (if subagents available) or superpowers:executing-plans to implement this plan. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add resizable markdown split pane, preview-pane commenting, and structured review file export for Claude Code integration.

**Architecture:** Three independent features built in sequence (split pane → preview comments → review export). All frontend changes are in the existing React/Vite app. Backend changes are limited to two new endpoints in `backend/main.py`. No new dependencies needed.

**Tech Stack:** React 18, TypeScript, Tailwind CSS, FastAPI (Python), Vite

**Spec:** `docs/superpowers/specs/2026-03-11-review-tool-enhancements-design.md`

---

## File Map

**New files:**
- `frontend/src/components/ResizableSplit.tsx` — generic draggable split pane wrapper

**Modified files:**
- `frontend/src/components/FileViewer.tsx` — view mode segmented control, resizable split, pass props to MarkdownPreview
- `frontend/src/components/MarkdownPreview.tsx` — interactive tooltip, comment form, comment markers
- `frontend/src/components/ExportModal.tsx` — save review button, review list with staleness
- `frontend/src/App.tsx` — pass base/target/info props to ExportModal
- `backend/main.py` — POST /api/review, GET /api/reviews endpoints
- `docker-compose.yml` — remove :ro from volume mount
- `README.md` — document CLAUDE.md integration instructions

---

## Chunk 1: Resizable Split Pane + View Modes (Feature 3)

### Task 1: Create ResizableSplit component

**Files:**
- Create: `frontend/src/components/ResizableSplit.tsx`

- [ ] **Step 1: Create ResizableSplit.tsx**

```tsx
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
  }, [minPanePx]); // stable deps only — refs handle the rest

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
```

- [ ] **Step 2: Verify it renders**

Run the dev server (`cd frontend && npm run dev`), temporarily import ResizableSplit in FileViewer to confirm it renders two panes with a draggable divider. Revert the temporary import after confirming.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/ResizableSplit.tsx
git commit -m "feat: add ResizableSplit component with draggable divider"
```

### Task 2: Replace showPreview with viewMode and segmented control

**Files:**
- Modify: `frontend/src/components/FileViewer.tsx`

- [ ] **Step 1: Add viewMode state and localStorage persistence**

In `FileViewer.tsx`, delete the `showPreview` state declaration (line 49):
```tsx
// DELETE: const [showPreview, setShowPreview] = useState(false);
```

Replace it with:
```tsx
type ViewMode = 'source' | 'split' | 'preview';

const storedMode = localStorage.getItem('ai-review:md-view-mode') as ViewMode | null;
const [viewMode, setViewMode] = useState<ViewMode>(
  isMarkdown && storedMode && ['source', 'split', 'preview'].includes(storedMode)
    ? storedMode
    : 'source'
);

function changeViewMode(mode: ViewMode) {
  setViewMode(mode);
  localStorage.setItem('ai-review:md-view-mode', mode);
}
```

Note: `isMarkdown` is already computed on line 52 of FileViewer.tsx. The `storedMode` is clamped to `'source'` for non-markdown files.

- [ ] **Step 2: Replace the Preview toggle button with a segmented control**

Replace the entire `{isMarkdown && (...)}` block in `fileHeader` (lines 104-116 of FileViewer.tsx, including the closing `)}`) with:

```tsx
{isMarkdown && (
  <div className="ml-3 shrink-0 flex rounded overflow-hidden border border-gray-300 text-xs">
    {(['source', 'split', 'preview'] as ViewMode[]).map(mode => (
      <button
        key={mode}
        onClick={() => changeViewMode(mode)}
        className={`px-2 py-1 capitalize transition-colors ${
          viewMode === mode
            ? 'bg-blue-100 text-blue-700'
            : 'bg-white text-gray-600 hover:bg-gray-100'
        }`}
      >
        {mode}
      </button>
    ))}
  </div>
)}
```

- [ ] **Step 3: Update the render logic to use viewMode**

Replace the `if (showPreview && isMarkdown)` block (lines 232-251 of FileViewer.tsx) and the default return (lines 254-259) with:

```tsx
if (isMarkdown && viewMode === 'preview') {
  return (
    <div className="flex flex-col flex-1 overflow-hidden min-h-0">
      {fileHeader}
      <div className="flex-1 overflow-y-auto bg-white">
        <MarkdownPreview
          content={content}
          onSourceSelection={(s, e) => {
            setSelStart(s);
            setSelEnd(e);
            setShowForm(false);
            setNewBody('');
          }}
        />
      </div>
    </div>
  );
}

if (isMarkdown && viewMode === 'split') {
  const storedRatio = parseFloat(localStorage.getItem('ai-review:md-split-ratio') ?? '0.5');
  return (
    <div className="flex flex-col flex-1 overflow-hidden min-h-0">
      {fileHeader}
      <ResizableSplit
        left={<div className="flex flex-col min-h-0">{sourceContent}</div>}
        right={
          <div className="bg-white">
            <MarkdownPreview
              content={content}
              onSourceSelection={(s, e) => {
                setSelStart(s);
                setSelEnd(e);
                setShowForm(false);
                setNewBody('');
              }}
            />
          </div>
        }
        initialRatio={storedRatio}
        onRatioChange={(r) => localStorage.setItem('ai-review:md-split-ratio', String(r))}
      />
    </div>
  );
}

return (
  <div className="flex flex-col flex-1 overflow-y-auto">
    {fileHeader}
    {sourceContent}
  </div>
);
```

Add import at top of file:
```tsx
import ResizableSplit from './ResizableSplit';
```

- [ ] **Step 4: Test manually**

Open the app, navigate to Files tab, select a .md file. Verify:
1. Segmented control shows Source | Split | Preview
2. Split mode shows draggable divider between source and preview
3. Dragging the divider resizes panes
4. Preview mode shows only rendered markdown
5. Switching back to Source shows only source
6. Reload page — view mode and split ratio persist

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/FileViewer.tsx
git commit -m "feat: resizable split pane with source/split/preview view modes"
```

---

## Chunk 2: Markdown Preview Commenting (Feature 1)

### Task 3: Interactive tooltip, Props update, and comment form in MarkdownPreview

This task combines the Props update, interactive tooltip, and comment form into a single task to avoid compile-breaking intermediate states. All changes are in MarkdownPreview.tsx.

**Files:**
- Modify: `frontend/src/components/MarkdownPreview.tsx`

- [ ] **Step 1: Update Props interface and add imports**

Replace the existing Props interface (lines 103-106) with:

```tsx
interface Props {
  path: string;
  content: string;
  comments?: FileComment[];
  onSourceSelection?: (startLine: number, endLine: number) => void;
  onAddComment?: (c: Omit<FileComment, 'id'>) => void;
}
```

Add import at top:
```tsx
import { FileComment } from '../types';
```

Update the destructure:
```tsx
export default function MarkdownPreview({ path, content, comments, onSourceSelection, onAddComment }: Props) {
```

Note: `path` and `comments` are optional-ish — `path` has no default but won't break existing callers because all callers are updated in Task 6 and the props are used only in the comment submit handler which guards on `onAddComment`. `comments` is already optional (`?`). `onAddComment` is already optional (`?`).

- [ ] **Step 2: Add pendingRange, commentFormOpen state, and comment handlers**

At the top of the component, add:

```tsx
const [pendingRange, setPendingRange] = useState<{ startLine: number; endLine: number } | null>(null);
const [commentFormOpen, setCommentFormOpen] = useState(false);
```

- [ ] **Step 3: Update the selectionchange handler**

Replace the existing `useEffect` for selectionchange (lines 120-127) with:

```tsx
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
```

- [ ] **Step 4: Update handleMouseUp to persist pendingRange**

In `handleMouseUp` (line 129), after computing `s` and `e` and before setting the tooltip, add:

```tsx
setPendingRange({ startLine: s, endLine: e });
```

- [ ] **Step 5: Make the tooltip interactive**

Replace the tooltip div (lines 159-175) — remove `pointer-events-none` and add the "+ Comment" button:

```tsx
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
```

- [ ] **Step 6: Add comment form state and handlers**

After the existing state declarations, add:

```tsx
const [newBody, setNewBody] = useState('');
const formRef = useRef<HTMLDivElement>(null);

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
```

- [ ] **Step 3: Render the comment form**

Add this just after the tooltip JSX block, before the markdown container div:

```tsx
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
```

- [ ] **Step 10: Commit**

```bash
git add frontend/src/components/MarkdownPreview.tsx
git commit -m "feat: interactive tooltip and comment form in markdown preview"
```

### Task 4: Add comment markers in MarkdownPreview

**Files:**
- Modify: `frontend/src/components/MarkdownPreview.tsx`

- [ ] **Step 1: Add useEffect to render comment markers**

After the existing `useEffect` hooks, add a new one that positions markers based on comments:

```tsx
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
```

- [ ] **Step 2: Test manually**

Open a .md file in split or preview mode. Add a comment from the preview (or add one from source). Verify a small blue bar appears next to the corresponding rendered block in the preview.

- [ ] **Step 3: Commit**

```bash
git add frontend/src/components/MarkdownPreview.tsx
git commit -m "feat: comment markers in markdown preview pane"
```

### Task 5: Wire up MarkdownPreview props in FileViewer

**Files:**
- Modify: `frontend/src/components/FileViewer.tsx`

- [ ] **Step 1: Update all MarkdownPreview usages to pass new props**

Find every `<MarkdownPreview` in FileViewer.tsx and add the `path`, `comments`, and `onAddComment` props:

```tsx
<MarkdownPreview
  path={path}
  content={content}
  comments={comments}
  onSourceSelection={(s, e) => {
    setSelStart(s);
    setSelEnd(e);
    setShowForm(false);
    setNewBody('');
  }}
  onAddComment={onAddComment}
/>
```

Note: `comments` here is the `FileComment[]` prop that FileViewer already receives (already filtered for the current file by App.tsx). Update all render locations (preview-only mode and split mode).

- [ ] **Step 2: In preview-only mode, render comment cards below MarkdownPreview**

In the `viewMode === 'preview'` branch, after `MarkdownPreview`, add comment cards:

```tsx
if (isMarkdown && viewMode === 'preview') {
  return (
    <div className="flex flex-col flex-1 overflow-hidden min-h-0">
      {fileHeader}
      <div className="flex-1 overflow-y-auto bg-white">
        <MarkdownPreview
          path={path}
          content={content}
          comments={comments}
          onSourceSelection={(s, e) => {
            setSelStart(s);
            setSelEnd(e);
            setShowForm(false);
            setNewBody('');
          }}
          onAddComment={onAddComment}
        />
        {/* Comment cards in preview-only mode */}
        {comments.length > 0 && (
          <div className="border-t border-gray-200 p-4 space-y-2">
            <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Comments</h3>
            {comments.map(c => (
              <div key={c.id} className="border border-gray-200 rounded bg-white shadow-sm p-3">
                <div className="text-xs text-gray-400 mb-1">
                  {c.startLine === c.endLine ? `Line ${c.startLine}` : `Lines ${c.startLine}–${c.endLine}`}
                </div>
                <p className="text-sm text-gray-800 whitespace-pre-wrap">{c.body}</p>
                <div className="flex gap-3 mt-2">
                  <button onClick={() => { setEditingId(c.id); setEditBody(c.body); }} className="text-xs text-blue-600 hover:underline">Edit</button>
                  <button onClick={() => onDeleteComment(c.id)} className="text-xs text-red-600 hover:underline">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Test manually**

1. Open a .md file, switch to Split mode, select text in the preview → click "+ Comment" → fill in comment → Save
2. Verify comment appears in the source pane (left) at the correct lines
3. Verify a blue marker appears in the preview pane
4. Switch to Preview-only mode → verify comment cards appear below the preview
5. Switch to Source mode → verify comments show inline on source lines

- [ ] **Step 4: Commit**

```bash
git add frontend/src/components/FileViewer.tsx
git commit -m "feat: wire markdown preview commenting into FileViewer"
```

---

## Chunk 3: Review File Export + Claude Code Integration (Feature 2)

### Task 6: Change Docker volume mount to read-write

**Files:**
- Modify: `docker-compose.yml`

- [ ] **Step 1: Remove :ro from volume mount**

Change:
```yaml
    volumes:
      - ${REPO_PATH:-/tmp}:/repo:ro
```

To:
```yaml
    volumes:
      - ${REPO_PATH:-/tmp}:/repo
```

- [ ] **Step 2: Commit**

```bash
git add docker-compose.yml
git commit -m "feat: mount repo read-write for review file export"
```

### Task 7: Add POST /api/review endpoint

**Files:**
- Modify: `backend/main.py`

- [ ] **Step 1: Add the POST /api/review endpoint**

Add after the `get_file` endpoint, before the static mount:

```python
from pydantic import BaseModel
import re
from datetime import date as date_module


class ReviewPayload(BaseModel):
    hash: str
    shortHash: str
    date: str
    base: str
    target: str
    body: str


@app.post("/api/review")
def save_review(payload: ReviewPayload):
    # Validate shortHash is alphanumeric (no path traversal)
    if not re.match(r'^[a-f0-9]+$', payload.shortHash):
        raise HTTPException(status_code=400, detail="Invalid shortHash")

    review_dir = Path(REPO_PATH) / ".ai-review"
    review_dir.mkdir(exist_ok=True)

    # Construct filename server-side from date and shortHash
    try:
        date_str = payload.date[:10]  # YYYY-MM-DD from ISO string
    except Exception:
        date_str = str(date_module.today())

    filename = f"{date_str}-{payload.shortHash}.md"
    filepath = review_dir / filename

    frontmatter = f"---\nhash: {payload.hash}\ndate: {payload.date}\nbase: {payload.base}\ntarget: {payload.target}\n---\n\n"
    filepath.write_text(frontmatter + payload.body)

    return {"path": f".ai-review/{filename}"}
```

Add the `BaseModel` import at the top of the file alongside existing imports. Move `import re` and `from datetime import date as date_module` to the top as well.

- [ ] **Step 2: Test with curl**

Start the backend with a test repo:
```bash
cd backend && REPO_PATH=/tmp/test-repo uvicorn main:app --reload --port 8080
```

```bash
mkdir -p /tmp/test-repo && cd /tmp/test-repo && git init && touch README.md && git add . && git commit -m "init"
```

```bash
curl -X POST http://localhost:8080/api/review \
  -H 'Content-Type: application/json' \
  -d '{"hash":"abc1234","shortHash":"abc1234","date":"2026-03-11T14:00:00Z","base":"abc1234","target":"working","body":"### test.ts\n\n> Fix this"}'
```

Verify: file created at `/tmp/test-repo/.ai-review/2026-03-11-abc1234.md` with correct frontmatter.

- [ ] **Step 3: Commit**

```bash
git add backend/main.py
git commit -m "feat: add POST /api/review endpoint for writing review files"
```

### Task 8: Add GET /api/reviews endpoint

**Files:**
- Modify: `backend/main.py`

- [ ] **Step 1: Add the GET /api/reviews endpoint**

Add after the `save_review` endpoint:

```python
@app.get("/api/reviews")
def list_reviews():
    review_dir = Path(REPO_PATH) / ".ai-review"
    if not review_dir.is_dir():
        return []

    results = []
    for md_file in sorted(review_dir.glob("*.md")):
        text = md_file.read_text(errors="replace")

        # Parse YAML frontmatter
        meta = {}
        if text.startswith("---"):
            end = text.find("---", 3)
            if end != -1:
                for line in text[3:end].strip().splitlines():
                    if ": " in line:
                        k, v = line.split(": ", 1)
                        meta[k.strip()] = v.strip()

        review_hash = meta.get("hash", "")

        # Extract file paths from section headers
        file_paths = re.findall(
            r'^### (.+?)(?:\s+\(lines? .+?\))?\s*$',
            text, re.MULTILINE,
        )

        # Batch staleness check
        stale_files = set()
        if review_hash and file_paths:
            try:
                diff_output = subprocess.check_output(
                    ["git", "diff", "--name-only", review_hash, "--"] + file_paths,
                    cwd=REPO_PATH, text=True, stderr=subprocess.PIPE,
                ).strip()
                stale_files = set(diff_output.splitlines()) if diff_output else set()
            except subprocess.CalledProcessError:
                # If hash is invalid or files don't exist, mark all as stale
                stale_files = set(file_paths)

        results.append({
            "filename": md_file.name,
            "hash": review_hash,
            "date": meta.get("date", ""),
            "base": meta.get("base", ""),
            "target": meta.get("target", ""),
            "files": [
                {"path": fp, "stale": fp in stale_files}
                for fp in file_paths
            ],
        })

    return results
```

- [ ] **Step 2: Test with curl**

```bash
curl http://localhost:8080/api/reviews | python3 -m json.tool
```

Verify: returns the review file created in Task 7's test, with files and stale status.

- [ ] **Step 3: Commit**

```bash
git add backend/main.py
git commit -m "feat: add GET /api/reviews endpoint with staleness checking"
```

### Task 9: Update ExportModal with Save Review button

**Files:**
- Modify: `frontend/src/components/ExportModal.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Add new props to ExportModal and Save Review button**

Update the Props interface in ExportModal.tsx:

```tsx
interface Props {
  comments: Comment[];
  files: DiffFile[];
  fileComments: Record<string, FileComment[]>;
  base: string;
  target: string;
  info: ReviewInfo;
  onClose: () => void;
}
```

Add import:
```tsx
import { Comment, DiffFile, FileComment, ReviewInfo } from '../types';
```

Update the destructure:
```tsx
export default function ExportModal({ comments, files, fileComments, base, target, info, onClose }: Props) {
```

Add state for save status:
```tsx
const [saving, setSaving] = useState(false);
const [savedPath, setSavedPath] = useState<string | null>(null);
const [saveError, setSaveError] = useState<string | null>(null);
```

Add the save handler:
```tsx
async function handleSave() {
  setSaving(true);
  setSaveError(null);
  try {
    const res = await fetch('/api/review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hash: info.headHash,
        shortHash: info.headHash.slice(0, 7),
        date: new Date().toISOString(),
        base,
        target,
        body: text,
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.detail ?? `Save failed (${res.status})`);
    }
    const result = await res.json();
    setSavedPath(result.path);
  } catch (err) {
    setSaveError((err as Error).message);
  } finally {
    setSaving(false);
  }
}
```

- [ ] **Step 2: Update the button area in ExportModal**

Replace the existing Copy button section with:

```tsx
{text.length > 0 && (
  <>
    {savedPath ? (
      <span className="text-green-700 text-sm">Saved to {savedPath}</span>
    ) : saveError ? (
      <span className="text-red-600 text-sm">{saveError}</span>
    ) : null}
    <button
      onClick={handleSave}
      disabled={saving || !!savedPath}
      className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
        savedPath
          ? 'bg-green-100 text-green-700'
          : saving
          ? 'bg-gray-100 text-gray-400'
          : 'bg-blue-600 hover:bg-blue-700 text-white'
      }`}
    >
      {savedPath ? 'Saved' : saving ? 'Saving…' : 'Save Review'}
    </button>
    <button
      onClick={handleCopy}
      className={`px-3 py-1.5 rounded text-sm font-medium transition-colors ${
        copied
          ? 'bg-green-100 text-green-700'
          : 'bg-gray-100 hover:bg-gray-200 text-gray-700'
      }`}
    >
      {copied ? 'Copied!' : 'Copy'}
    </button>
  </>
)}
```

- [ ] **Step 3: Update App.tsx to pass new props to ExportModal**

In App.tsx, update the ExportModal usage (around line 366):

```tsx
{showExport && info && (
  <ExportModal
    comments={comments}
    files={files}
    fileComments={fileComments}
    base={base}
    target={target}
    info={info}
    onClose={() => setShowExport(false)}
  />
)}
```

- [ ] **Step 4: Test manually**

1. Add some comments in the diff or files tab
2. Click Export
3. Click "Save Review" → verify file is written (check the repo's `.ai-review/` directory)
4. Click "Copy" → verify clipboard still works
5. Verify the saved file has correct YAML frontmatter and formatted comments

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/ExportModal.tsx frontend/src/App.tsx
git commit -m "feat: Save Review button writes review files to .ai-review/"
```

### Task 10: Show existing reviews in ExportModal

**Files:**
- Modify: `frontend/src/components/ExportModal.tsx`

- [ ] **Step 1: Fetch and display existing reviews**

Add at the top of the ExportModal component:

```tsx
interface ReviewFile {
  filename: string;
  hash: string;
  date: string;
  base: string;
  target: string;
  files: { path: string; stale: boolean }[];
}

const [reviews, setReviews] = useState<ReviewFile[]>([]);

useEffect(() => {
  fetch('/api/reviews')
    .then(r => r.ok ? r.json() : [])
    .then(setReviews)
    .catch(() => {});
}, [savedPath]); // Refetch after saving a new review
```

Note: `useEffect` import is already available from React.

- [ ] **Step 2: Render reviews list below the export textarea**

Add after the textarea (or the "No comments" message), before the closing `</div>` of the modal content:

```tsx
{reviews.length > 0 && (
  <div className="mt-3 border-t border-gray-200 pt-3 shrink-0">
    <h3 className="text-sm font-semibold text-gray-700 mb-2">Existing Reviews</h3>
    <div className="space-y-2 max-h-40 overflow-y-auto">
      {reviews.map(r => (
        <div key={r.filename} className="text-xs border border-gray-100 rounded p-2 bg-gray-50">
          <div className="flex justify-between items-center">
            <span className="font-mono text-gray-700">{r.filename}</span>
            <span className="text-gray-400">{r.date.slice(0, 10)}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {r.files.map(f => (
              <span
                key={f.path}
                className={`px-1.5 py-0.5 rounded text-xs ${
                  f.stale
                    ? 'bg-yellow-100 text-yellow-700'
                    : 'bg-green-100 text-green-700'
                }`}
              >
                {f.path} {f.stale ? '(changed)' : '(current)'}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
)}
```

- [ ] **Step 3: Add useEffect import if not already present**

The existing ExportModal imports `useState` from React. Add `useEffect`:
```tsx
import { useState, useEffect } from 'react';
```

- [ ] **Step 4: Test manually**

1. Save a review (from Task 9)
2. Close and reopen the Export modal → verify the review appears in the "Existing Reviews" section
3. Modify a file that was commented on, then reopen → verify it shows "(changed)" in yellow

- [ ] **Step 5: Commit**

```bash
git add frontend/src/components/ExportModal.tsx
git commit -m "feat: show existing review files with staleness in export modal"
```

### Task 11: Update README with CLAUDE.md integration instructions

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update stale read-only claims**

In README.md, update line 24 from:
```
The repo is mounted read-only; the tool never writes to it.
```
To:
```
The repo is mounted read-write. The tool writes review files to `.ai-review/` but never modifies source files.
```

Also update line 113 from:
```
No data is written to the repo.
```
To:
```
Review files are written to `.ai-review/` inside the repo.
```

- [ ] **Step 2: Add a section about Claude Code integration**

Add before the `## Architecture` section:

```markdown
### Review Files

Click **Save Review** in the Export modal to write comments to `.ai-review/YYYY-MM-DD-<hash>.md` in the repo. The file includes YAML frontmatter with the target git hash.

To integrate with Claude Code, add this to your project's `CLAUDE.md`:

```
When starting work, check .ai-review/ for pending review feedback.
Each review file targets a specific git hash (in the frontmatter).
Address open comments, then delete the review file when done.
```

The Export modal also shows existing review files and indicates whether commented files have changed since the review was written.
```

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: add review file export and CLAUDE.md integration instructions"
```
