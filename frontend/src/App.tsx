import { useState, useEffect } from 'react';
import { Comment, DiffFile, ReviewInfo } from './types';
import { parseDiff } from './lib/parseDiff';
import { loadComments, saveComments } from './lib/storage';
import FileList from './components/FileList';
import DiffView from './components/DiffView';
import ExportModal from './components/ExportModal';

function getFileName(file: DiffFile): string {
  return file.newPath || file.oldPath;
}

export default function App() {
  const [info, setInfo] = useState<ReviewInfo | null>(null);
  const [files, setFiles] = useState<DiffFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [showExport, setShowExport] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const [infoRes, diffRes] = await Promise.all([
          fetch('/api/info'),
          fetch('/api/diff'),
        ]);
        if (!infoRes.ok) {
          const body = await infoRes.json().catch(() => ({}));
          throw new Error(`Failed to fetch info (${infoRes.status}): ${body.detail ?? ''}`);
        }
        if (!diffRes.ok) {
          const body = await diffRes.json().catch(() => ({}));
          throw new Error(`Failed to fetch diff (${diffRes.status}): ${body.detail ?? ''}`);
        }

        const infoData: ReviewInfo = await infoRes.json();
        const diffText: string = await diffRes.text();

        setInfo(infoData);
        const parsed = parseDiff(diffText);
        setFiles(parsed);
        if (parsed.length > 0) setSelectedFile(getFileName(parsed[0]));
        setComments(loadComments(infoData.headHash));
      } catch (err) {
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  function updateComments(next: Comment[]) {
    setComments(next);
    if (info) saveComments(info.headHash, next);
  }

  function addComment(c: Omit<Comment, 'id'>) {
    updateComments([...comments, { ...c, id: crypto.randomUUID() }]);
  }

  function editComment(id: string, body: string) {
    updateComments(comments.map(c => (c.id === id ? { ...c, body } : c)));
  }

  function deleteComment(id: string) {
    updateComments(comments.filter(c => c.id !== id));
  }

  const currentFile = files.find(f => getFileName(f) === selectedFile) ?? null;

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

  return (
    <div className="flex flex-col h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-gray-900 text-white px-4 py-3 flex items-center gap-3 shrink-0 min-w-0">
        <h1 className="font-semibold text-base shrink-0">AI Review</h1>
        {info && (
          <>
            <span className="text-gray-400 text-sm truncate hidden sm:block">{info.repoPath}</span>
            <span className="bg-gray-700 px-2 py-0.5 rounded text-xs font-mono shrink-0">
              {info.branch}
            </span>
            <span className="text-gray-300 text-xs font-mono shrink-0">
              {info.headHash.slice(0, 8)}
            </span>
            <span className="text-gray-400 text-sm truncate min-w-0">{info.headMessage}</span>
          </>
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

      {/* Body */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Sidebar */}
        <aside className="w-56 shrink-0 border-r border-gray-200 bg-white overflow-y-auto">
          <FileList
            files={files}
            selectedFile={selectedFile}
            comments={comments}
            onSelect={setSelectedFile}
          />
        </aside>

        {/* Main */}
        <main className="flex-1 overflow-y-auto">
          {files.length === 0 ? (
            <div className="flex h-full items-center justify-center text-gray-400">
              No changes detected.
            </div>
          ) : currentFile ? (
            <DiffView
              file={currentFile}
              comments={comments.filter(c => c.file === selectedFile)}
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

      {showExport && (
        <ExportModal
          comments={comments}
          files={files}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  );
}
