import { useState, useEffect } from 'react';
import { Comment, CommitInfo, DiffFile, FileComment, ReviewInfo } from './types';
import { parseDiff } from './lib/parseDiff';
import { loadComments, saveComments, loadFileComments, saveFileComments } from './lib/storage';
import FileList from './components/FileList';
import DiffView from './components/DiffView';
import CommentsView from './components/CommentsView';
import FileTree from './components/FileTree';
import FileViewer from './components/FileViewer';
import ExportModal from './components/ExportModal';

const genId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

function getFileName(file: DiffFile): string {
  return file.newPath || file.oldPath;
}

function commitLabel(c: CommitInfo): string {
  const msg = c.message.length > 60 ? c.message.slice(0, 60) + '…' : c.message;
  return `${c.shortHash} ${c.date} ${msg}`;
}

export default function App() {
  const [info, setInfo] = useState<ReviewInfo | null>(null);
  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [base, setBase] = useState<string>('');
  const [target, setTarget] = useState<string>('working');

  // Diff tab state
  const [files, setFiles] = useState<DiffFile[]>([]);
  const [diffLoading, setDiffLoading] = useState(false);
  const [selectedDiffFile, setSelectedDiffFile] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);

  // Files tab state
  const [filePaths, setFilePaths] = useState<string[]>([]);
  const [selectedFilePath, setSelectedFilePath] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileComments, setFileComments] = useState<Record<string, FileComment[]>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'diff' | 'comments' | 'files'>('diff');
  const [showExport, setShowExport] = useState(false);

  async function fetchDiff(newBase: string, newTarget: string) {
    setDiffLoading(true);
    try {
      const url = `/api/diff?base=${encodeURIComponent(newBase)}&target=${encodeURIComponent(newTarget)}`;
      const res = await fetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(`Failed to fetch diff (${res.status}): ${body.detail ?? ''}`);
      }
      const text = await res.text();
      const parsed = parseDiff(text);
      setFiles(parsed);
      setSelectedDiffFile(parsed.length > 0 ? getFileName(parsed[0]) : null);
    } finally {
      setDiffLoading(false);
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const [infoRes, commitsRes, treeRes] = await Promise.all([
          fetch('/api/info'),
          fetch('/api/commits'),
          fetch('/api/tree'),
        ]);
        if (!infoRes.ok) {
          const b = await infoRes.json().catch(() => ({}));
          throw new Error(`Failed to fetch info (${infoRes.status}): ${b.detail ?? ''}`);
        }
        if (!commitsRes.ok) {
          const b = await commitsRes.json().catch(() => ({}));
          throw new Error(`Failed to fetch commits (${commitsRes.status}): ${b.detail ?? ''}`);
        }
        const infoData: ReviewInfo = await infoRes.json();
        const commitsData: CommitInfo[] = await commitsRes.json();
        const treeData: { files: string[] } = treeRes.ok ? await treeRes.json() : { files: [] };

        setInfo(infoData);
        setCommits(commitsData);
        setFilePaths(treeData.files);
        setFileComments(loadFileComments(infoData.headHash));

        const defaultBase = commitsData[0]?.hash ?? 'HEAD';
        setBase(defaultBase);
        setComments(loadComments(defaultBase, 'working'));
        await fetchDiff(defaultBase, 'working');
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Diff comment helpers
  function updateComments(next: Comment[]) {
    setComments(next);
    saveComments(base, target, next);
  }
  function addComment(c: Omit<Comment, 'id'>) {
    updateComments([...comments, { ...c, id: genId() }]);
  }
  function editComment(id: string, body: string) {
    updateComments(comments.map(c => (c.id === id ? { ...c, body } : c)));
  }
  function deleteComment(id: string) {
    updateComments(comments.filter(c => c.id !== id));
  }

  // File comment helpers
  function updateFileComments(next: Record<string, FileComment[]>) {
    setFileComments(next);
    if (info) saveFileComments(info.headHash, next);
  }
  function addFileComment(c: Omit<FileComment, 'id'>) {
    const next = { ...fileComments };
    if (!next[c.file]) next[c.file] = [];
    next[c.file] = [...next[c.file], { ...c, id: genId() }];
    updateFileComments(next);
  }
  function editFileComment(id: string, body: string) {
    const next: Record<string, FileComment[]> = {};
    for (const [path, cs] of Object.entries(fileComments)) {
      next[path] = cs.map(c => (c.id === id ? { ...c, body } : c));
    }
    updateFileComments(next);
  }
  function deleteFileComment(id: string) {
    const next: Record<string, FileComment[]> = {};
    for (const [path, cs] of Object.entries(fileComments)) {
      next[path] = cs.filter(c => c.id !== id);
    }
    updateFileComments(next);
  }

  async function handleBaseChange(newBase: string) {
    setBase(newBase);
    setComments(loadComments(newBase, target));
    setActiveTab('diff');
    await fetchDiff(newBase, target);
  }

  async function handleTargetChange(newTarget: string) {
    setTarget(newTarget);
    setComments(loadComments(base, newTarget));
    setActiveTab('diff');
    await fetchDiff(base, newTarget);
  }

  async function handleSelectFile(path: string) {
    setSelectedFilePath(path);
    setFileContent(null);
    setFileLoading(true);
    try {
      const res = await fetch(`/api/file?path=${encodeURIComponent(path)}`);
      if (res.ok) {
        setFileContent(await res.text());
      } else {
        setFileContent('(Failed to load file)');
      }
    } finally {
      setFileLoading(false);
    }
  }

  const currentDiffFile = files.find(f => getFileName(f) === selectedDiffFile) ?? null;

  const totalFileCommentCount = Object.values(fileComments).reduce(
    (sum, cs) => sum + cs.length,
    0
  );

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="text-gray-500 text-lg">Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-screen items-center justify-center bg-gray-50">
        <div className="text-red-500 text-lg">Error: {error}</div>
      </div>
    );
  }

  const selectClass =
    'bg-gray-800 text-white text-xs border border-gray-600 rounded px-2 py-1 max-w-[200px] focus:outline-none focus:border-blue-400';

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-gray-900 text-white px-4 py-2 flex items-center gap-3 shrink-0 min-w-0">
        <h1 className="font-semibold text-base shrink-0">AI Review</h1>
        {info && (
          <span className="bg-gray-700 px-2 py-0.5 rounded text-xs font-mono shrink-0">
            {info.branch}
          </span>
        )}
        {commits.length > 0 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={base}
              onChange={e => handleBaseChange(e.target.value)}
              className={selectClass}
              disabled={diffLoading}
              title="Base commit"
            >
              {commits.map(c => (
                <option key={c.hash} value={c.hash}>{commitLabel(c)}</option>
              ))}
            </select>
            <span className="text-gray-400 text-xs">→</span>
            <select
              value={target}
              onChange={e => handleTargetChange(e.target.value)}
              className={selectClass}
              disabled={diffLoading}
              title="Target"
            >
              <option value="working">Working Directory</option>
              {commits.map(c => (
                <option key={c.hash} value={c.hash}>{commitLabel(c)}</option>
              ))}
            </select>
            {diffLoading && (
              <span className="text-gray-400 text-xs animate-pulse">loading…</span>
            )}
          </div>
        )}
        <div className="ml-auto shrink-0">
          <button
            onClick={() => setShowExport(true)}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded text-sm font-medium transition-colors"
          >
            Export
          </button>
        </div>
      </header>

      {/* Tab bar */}
      <div className="flex border-b border-gray-200 bg-white shrink-0 px-4">
        {(
          [
            { id: 'diff', label: 'Diff' },
            {
              id: 'comments',
              label: 'Comments',
              count: comments.length,
            },
            {
              id: 'files',
              label: 'Files',
              count: totalFileCommentCount || undefined,
            },
          ] as { id: string; label: string; count?: number }[]
        ).map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`px-4 py-2 text-sm border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-blue-500 text-blue-600 font-medium'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab.label}
            {tab.count != null && tab.count > 0 && (
              <span className="ml-1.5 bg-blue-100 text-blue-700 text-xs px-1.5 py-0.5 rounded-full">
                {tab.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Body */}
      {activeTab === 'diff' && (
        <div className="flex flex-1 overflow-hidden min-h-0">
          <aside className="w-56 shrink-0 border-r border-gray-200 bg-white overflow-y-auto">
            <FileList
              files={files}
              selectedFile={selectedDiffFile}
              comments={comments}
              onSelect={setSelectedDiffFile}
            />
          </aside>
          <main className="flex-1 overflow-y-auto">
            {diffLoading ? (
              <div className="flex h-full items-center justify-center text-gray-400">
                Loading diff…
              </div>
            ) : files.length === 0 ? (
              <div className="flex h-full items-center justify-center text-gray-400">
                No changes between these two refs.
              </div>
            ) : currentDiffFile ? (
              <DiffView
                file={currentDiffFile}
                base={base}
                target={target}
                comments={comments.filter(c => c.file === selectedDiffFile)}
                onAddComment={addComment}
                onEditComment={editComment}
                onDeleteComment={deleteComment}
              />
            ) : (
              <div className="flex h-full items-center justify-center text-gray-400">
                Select a file to review.
              </div>
            )}
          </main>
        </div>
      )}

      {activeTab === 'comments' && (
        <div className="flex-1 overflow-y-auto">
          <CommentsView
            comments={comments}
            files={files}
            onEdit={editComment}
            onDelete={deleteComment}
          />
        </div>
      )}

      {activeTab === 'files' && (
        <div className="flex flex-1 overflow-hidden min-h-0">
          <aside className="w-56 shrink-0 border-r border-gray-200 bg-white overflow-y-auto">
            <FileTree
              filePaths={filePaths}
              selectedFile={selectedFilePath}
              fileComments={fileComments}
              onSelectFile={handleSelectFile}
            />
          </aside>
          <div className="flex-1 flex overflow-hidden min-h-0">
            {!selectedFilePath ? (
              <div className="flex-1 flex items-center justify-center text-gray-400">
                Select a file from the tree.
              </div>
            ) : fileLoading ? (
              <div className="flex-1 flex items-center justify-center text-gray-400">
                Loading…
              </div>
            ) : fileContent !== null ? (
              <FileViewer
                path={selectedFilePath}
                content={fileContent}
                comments={fileComments[selectedFilePath] ?? []}
                onAddComment={addFileComment}
                onEditComment={editFileComment}
                onDeleteComment={deleteFileComment}
              />
            ) : null}
          </div>
        </div>
      )}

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
    </div>
  );
}
