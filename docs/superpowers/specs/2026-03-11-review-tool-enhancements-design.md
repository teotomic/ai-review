# AI Review Tool Enhancements

Three features to improve the review workflow: better markdown preview UX, commenting from the preview pane, and structured review file export for Claude Code integration.

## Build Order

3 → 1 → 2. The split-pane UX is the foundation, preview commenting builds on it, and review file export is independent but benefits from commenting improvements being in place.

---

## Feature 3: Markdown Preview UX Improvements

### Current State

When a markdown file is open in the Files tab with Preview active, `FileViewer.tsx` renders a 50/50 `flex-1` split — source on the left, rendered preview on the right. There is no resize handle and no way to view preview-only or source-only while in preview mode (the toggle is binary: split or source-only).

### Design

**Resizable split pane.** Replace the fixed `flex-1 / flex-1` layout with a draggable divider. Store the split ratio in `localStorage` so it persists across sessions. The divider is a thin vertical bar (~4px) with a visible grab affordance on hover.

**Three view modes.** Replace the single "Preview" toggle button in the file header with a segmented control offering three modes:
- **Source** — source pane only (current non-preview state)
- **Split** — resizable side-by-side (default when preview is activated)
- **Preview** — rendered preview only

The segmented control only appears for markdown files. View mode is persisted to `localStorage`.

### Components

- **New: `ResizableSplit.tsx`** — a generic wrapper that takes two children, renders them with a draggable divider, and manages the split ratio. Props: `left`, `right`, `initialRatio`, `onRatioChange`, `minPanePx` (minimum pane width, default ~200px).
- **Modified: `FileViewer.tsx`** — replace the `showPreview` boolean with a `viewMode: 'source' | 'split' | 'preview'` state. Use `ResizableSplit` for the split layout. Update the header bar to show the segmented control. When initializing `viewMode` from `localStorage`, clamp to `'source'` for non-markdown files regardless of the stored value.

### Storage

New `localStorage` keys:
- `ai-review:md-view-mode` — `'source' | 'split' | 'preview'`
- `ai-review:md-split-ratio` — number between 0 and 1 (default 0.5)

---

## Feature 1: Markdown Preview Commenting

### Current State

`MarkdownPreview.tsx` uses a remark plugin (`remarkSourceLines`) to annotate rendered DOM nodes with `data-sl` / `data-el` attributes mapping them back to source lines. Text selection in the preview shows a tooltip with the source line range and calls `onSourceSelection` to highlight those lines in the source pane. But there is no way to add a comment from the preview — you must click lines in the source pane.

### Design

**Comment form in the preview pane.** After selecting text in the rendered preview:
1. The existing tooltip appears showing the source line range.
2. A small "+ Comment" button appears in or next to the tooltip (replacing the current pointer-events-none tooltip with an interactive one).
3. Clicking it opens a comment form anchored near the selection in the preview pane.
4. On submit, a `FileComment` is created anchored to the mapped source lines (same type as source-pane comments).

**Comment markers in the preview pane.** Existing comments are shown as small indicators in the preview, positioned at the DOM nodes matching the comment's source line range. Clicking a marker scrolls to / highlights the comment in the source pane (or expands it inline in preview-only mode).

**Source pane remains the anchor of truth.** All comments are `FileComment` objects keyed by source line range. The preview pane is a secondary view into the same data.

### Tooltip Interaction

The current tooltip has `pointer-events-none` and disappears on `selectionchange` when the selection collapses. Making it interactive creates a race condition: clicking "+ Comment" collapses the selection before the click fires.

**Solution:** Add two state variables: `pendingRange: { startLine, endLine } | null` and `commentFormOpen: boolean`. When `handleMouseUp` resolves a valid line range, persist it to `pendingRange`. The tooltip and comment form read from `pendingRange`, not from the live selection. The `selectionchange` handler becomes: `if (!sel || (sel.isCollapsed && !commentFormOpen)) { setTooltip(null); setPendingRange(null); }`. This ensures clicking inside the comment form textarea (which fires `selectionchange` with a non-collapsed selection in the textarea, outside `containerRef`) does not dismiss the form. The comment form textarea should be rendered outside `containerRef` (or the `selectionchange` handler should check that the active element is not inside the form).

### Components

- **Modified: `MarkdownPreview.tsx`** — make the tooltip interactive (remove `pointer-events-none`, add the "+ Comment" button). Add a comment form component that appears on demand. Accept `comments` and `content` props. New props: `comments: FileComment[]`, `content: string` (already received), `onAddComment: (c: Omit<FileComment, 'id'>) => void`. The component constructs the full `FileComment` shape (including `file` from a new `path` prop and `contentLines` extracted from `content.split('\n').slice(startLine - 1, endLine)`) before calling the callback — matching the existing `onAddComment` signature in `FileViewer`.
- **Modified: `FileViewer.tsx`** — pass `comments`, `path`, and the add handler down to `MarkdownPreview`. In preview-only mode, `FileViewer` renders comment cards below the `MarkdownPreview` component (not inside it) — `MarkdownPreview` always just shows markers, and `FileViewer` owns the full comment card rendering regardless of mode.

### Comment Placement in Preview

Comments are positioned by finding DOM elements whose `data-sl`/`data-el` range overlaps the comment's line range. A small colored marker (dot or bar) is rendered adjacent to the matching element. This reuses the existing source-line annotation infrastructure — no new mapping logic needed.

---

## Feature 2: Review File Export + Claude Code Integration

### Current State

The Export modal (`ExportModal.tsx`) formats all comments as markdown and shows them in a textarea for manual copy-paste. Comments live in `localStorage` only. The repo is mounted read-only in Docker.

### Design

**Read-write repo mount.** Change `docker-compose.yml` to mount the repo without `:ro`. The tool only writes to `.ai-review/` — never touches source files.

**Backend endpoint.** New `POST /api/review` endpoint that:
- Accepts JSON: `{ hash, shortHash, date, base, target, body }` where `body` is the pre-formatted markdown (the frontend calls `formatExport()` and sends the result as a string). `hash` comes from `info.headHash`, `shortHash` is derived client-side as `info.headHash.slice(0, 7)` (no changes to `ReviewInfo` type needed)
- Writes to `REPO_PATH/.ai-review/YYYY-MM-DD-<shortHash>.md` with YAML frontmatter (hash, date, base, target) followed by the body
- Creates the `.ai-review/` directory if it doesn't exist
- **Path validation:** the endpoint hardcodes the write directory to `REPO_PATH/.ai-review/` and constructs the filename server-side from `date` and `shortHash`. No client-supplied path component reaches the filesystem — same defense-in-depth as the existing `get_file` path check.
- Returns the written file path
- **Filename collision:** if a file with the same name already exists (same day, same commit), it is overwritten. This is intentional — re-exporting on the same commit replaces the previous review.

**Frontend changes.** Add new props to `ExportModal`: `base: string`, `target: string`, `info: ReviewInfo`. Replace the Export modal's "Copy" button with two options:
- **Copy** — existing clipboard behavior (kept as fallback)
- **Save Review** — calls `formatExport()` to produce the markdown string, then calls `POST /api/review` with `{ hash: info.headHash, shortHash: info.headHash.slice(0,7), date: new Date().toISOString(), base, target, body }`. Shows confirmation with the file path.

**Review file format:**

```markdown
---
hash: abc1234def5678
date: 2026-03-11T14:30:00Z
base: abc1234
target: working
---

### src/lib/storage.ts (lines 12-18)

\```
const raw = localStorage.getItem(getKey(base, target));
\```

> This should handle the case where localStorage is disabled

---

### docs/architecture.md (lines 5-10)

> Rewrite this section to reflect the new API structure
```

**CLAUDE.md integration.** The tool does not generate CLAUDE.md — that's the user's responsibility. The README documents the recommended instruction:

```
When starting work, check .ai-review/ for pending review feedback.
Each review file targets a specific git hash (in the frontmatter).
Address open comments, then delete the review file when done.
```

**Staleness indicator.** The backend gets a `GET /api/reviews` endpoint that:
- Lists `.md` files in `REPO_PATH/.ai-review/`
- For each file, parses the YAML frontmatter to extract `hash`, `date`, `base`, `target`
- Extracts commented file paths from markdown section headers matching the pattern `### <filepath> (lines ...)` or `### <filepath>` using a simple regex
- Batches staleness checks: runs a single `git diff <hash> -- path1 path2 ...` per review file to check which files have changed (one subprocess call per review, not per file)
- Returns an array of `{ filename, hash, date, base, target, files: [{ path, stale: boolean }] }`

The frontend shows existing reviews in the Export/Review modal so the user can see what's pending.

### Components

- **Modified: `backend/main.py`** — add `POST /api/review` and `GET /api/reviews` endpoints
- **Modified: `ExportModal.tsx`** — add "Save Review" button, show existing reviews list with staleness
- **Modified: `docker-compose.yml`** — remove `:ro` from repo volume mount
- **New: `.ai-review/.gitkeep`** — not created by the tool, but documented as convention

---

## What's Not Included

- MCP server integration — too heavy for the current need, can be added later
- Automatic commit of review files — user manages their own git workflow
- Multi-user / collaborative review — single-user tool
- Review file editing from the UI — files are write-once from the tool, editable in any text editor
