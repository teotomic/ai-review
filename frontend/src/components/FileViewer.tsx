import { useState } from 'react';
import { Highlight, themes } from 'prism-react-renderer';
import { FileComment } from '../types';
import MarkdownPreview from './MarkdownPreview';
import ResizableSplit from './ResizableSplit';

const EXT_LANG: Record<string, string> = {
  ts: 'typescript', tsx: 'tsx', js: 'javascript', jsx: 'jsx',
  py: 'python', rs: 'rust', go: 'go', rb: 'ruby', java: 'java',
  c: 'c', cpp: 'cpp', h: 'cpp', cs: 'csharp', php: 'php',
  swift: 'swift', kt: 'kotlin', sh: 'bash', bash: 'bash', zsh: 'bash',
  yaml: 'yaml', yml: 'yaml', json: 'json', toml: 'toml',
  xml: 'xml', html: 'html', css: 'css', scss: 'scss', sass: 'sass',
  less: 'less', sql: 'sql', md: 'markdown', mdx: 'markdown',
  graphql: 'graphql', gql: 'graphql',
};

function detectLanguage(path: string): string {
  const filename = path.split('/').pop() ?? path;
  if (/^dockerfile$/i.test(filename)) return 'docker';
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  return EXT_LANG[ext] ?? 'text';
}

// Remove the theme's background so our selection/hover classes take effect
const hlTheme = {
  ...themes.github,
  plain: { ...themes.github.plain, backgroundColor: 'transparent' },
};

interface Props {
  path: string;
  content: string;
  comments: FileComment[];
  onAddComment: (c: Omit<FileComment, 'id'>) => void;
  onEditComment: (id: string, body: string) => void;
  onDeleteComment: (id: string) => void;
}

export default function FileViewer({
  path, content, comments,
  onAddComment, onEditComment, onDeleteComment,
}: Props) {
  const [selStart, setSelStart] = useState<number | null>(null);
  const [selEnd, setSelEnd] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [newBody, setNewBody] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const isMarkdown = ext === 'md' || ext === 'mdx';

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
  const language = detectLanguage(path);

  const selMin = selStart !== null && selEnd !== null ? Math.min(selStart, selEnd) : null;
  const selMax = selStart !== null && selEnd !== null ? Math.max(selStart, selEnd) : null;
  const hasSelection = selMin !== null && selMax !== null;

  const commentsByEnd: Record<number, FileComment[]> = {};
  for (const c of comments) {
    if (!commentsByEnd[c.endLine]) commentsByEnd[c.endLine] = [];
    commentsByEnd[c.endLine].push(c);
  }

  function isSelected(n: number) {
    return selMin !== null && selMax !== null && n >= selMin && n <= selMax;
  }

  function handleLineClick(lineNumber: number, shiftKey: boolean) {
    if (!shiftKey || selStart === null) {
      setSelStart(lineNumber);
      setSelEnd(lineNumber);
      setShowForm(false);
      setNewBody('');
    } else {
      setSelEnd(lineNumber);
    }
  }

  function getContentLines(): string[] {
    if (selMin === null || selMax === null) return [];
    return content.split('\n').slice(selMin - 1, selMax);
  }

  function handleSubmit() {
    if (!newBody.trim() || selMin === null || selMax === null) return;
    onAddComment({ file: path, startLine: selMin, endLine: selMax, contentLines: getContentLines(), body: newBody.trim() });
    setNewBody('');
    setShowForm(false);
    setSelStart(null);
    setSelEnd(null);
  }

  function handleCancel() {
    setShowForm(false);
    setNewBody('');
    setSelStart(null);
    setSelEnd(null);
  }

  const fileHeader = (
    <div className="sticky top-0 bg-gray-100 border-b border-gray-200 px-4 py-2 font-mono text-sm text-gray-700 font-medium z-10 flex items-center justify-between">
      <span className="truncate min-w-0">{path}</span>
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
    </div>
  );

  const sourceContent = (
    <Highlight code={content} language={language} theme={hlTheme}>
      {({ tokens, getTokenProps }) => {
        // prism-react-renderer appends an empty trailing line — drop it
        const rows =
          tokens.length > 1 && tokens[tokens.length - 1].every(t => t.content === '')
            ? tokens.slice(0, -1)
            : tokens;

        return (
          <div>
            {rows.map((lineTokens, idx) => {
              const lineNumber = idx + 1;
              const selected = isSelected(lineNumber);
              const isSelEnd = hasSelection && selMax === lineNumber;
              const lineComments = commentsByEnd[lineNumber] ?? [];

              return (
                <div key={lineNumber}>
                  {/* Line */}
                  <div
                    className={`flex font-mono text-sm cursor-pointer ${
                      selected ? 'bg-yellow-100' : 'hover:bg-gray-50'
                    }`}
                    onClick={e => handleLineClick(lineNumber, e.shiftKey)}
                  >
                    <span className="w-12 shrink-0 text-right pr-3 text-gray-400 text-xs leading-5 pt-0.5 select-none">
                      {lineNumber}
                    </span>
                    <span className="flex-1 px-2 leading-5 whitespace-pre">
                      {lineTokens.map((token, key) => (
                        <span key={key} {...getTokenProps({ token })} />
                      ))}
                    </span>
                  </div>

                  {/* Add comment button */}
                  {isSelEnd && !showForm && (
                    <div className="flex justify-start px-4 py-1 bg-yellow-50 border-t border-yellow-100">
                      <button
                        onClick={() => setShowForm(true)}
                        className="text-sm text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        + Add comment
                      </button>
                    </div>
                  )}

                  {/* Add comment form */}
                  {isSelEnd && showForm && (
                    <div className="mx-4 my-2 p-3 bg-yellow-50 border border-yellow-200 rounded">
                      <textarea
                        autoFocus
                        className="w-full p-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
                        rows={3}
                        value={newBody}
                        onChange={e => setNewBody(e.target.value)}
                        placeholder="Write a comment..."
                        onKeyDown={e => {
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) handleSubmit();
                          if (e.key === 'Escape') handleCancel();
                        }}
                      />
                      <div className="flex gap-2 mt-2">
                        <button onClick={handleSubmit} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm">Save</button>
                        <button onClick={handleCancel} className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm">Cancel</button>
                      </div>
                    </div>
                  )}

                  {/* Inline comments */}
                  {lineComments.map(c => (
                    <div key={c.id} className="mx-4 my-1 border border-gray-200 rounded bg-white shadow-sm">
                      <div className="p-3">
                        {editingId === c.id ? (
                          <>
                            <textarea
                              autoFocus
                              className="w-full p-2 border border-gray-300 rounded text-sm resize-none focus:outline-none focus:ring-1 focus:ring-blue-400"
                              rows={3}
                              value={editBody}
                              onChange={e => setEditBody(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { onEditComment(c.id, editBody.trim()); setEditingId(null); }
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <div className="flex gap-2 mt-2">
                              <button onClick={() => { onEditComment(c.id, editBody.trim()); setEditingId(null); }} className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm">Save</button>
                              <button onClick={() => setEditingId(null)} className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm">Cancel</button>
                            </div>
                          </>
                        ) : (
                          <>
                            <p className="text-sm text-gray-800 whitespace-pre-wrap">{c.body}</p>
                            <div className="flex gap-3 mt-2">
                              <button onClick={() => { setEditingId(c.id); setEditBody(c.body); }} className="text-xs text-blue-600 hover:underline">Edit</button>
                              <button onClick={() => onDeleteComment(c.id)} className="text-xs text-red-600 hover:underline">Delete</button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        );
      }}
    </Highlight>
  );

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
            onEditComment={onEditComment}
            onDeleteComment={onDeleteComment}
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
                onEditComment={onEditComment}
                onDeleteComment={onDeleteComment}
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
}
