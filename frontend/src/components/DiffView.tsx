import { useState, useEffect, useMemo } from 'react';
import { DiffFile, DiffLine, Comment, FileComment } from '../types';
import CommentThread from './CommentThread';
import MarkdownPreview from './MarkdownPreview';
import MarkdownDiffPreview from './MarkdownDiffPreview';
import ResizableSplit from './ResizableSplit';
import { extractDiffHighlights } from '../lib/parseDiff';

interface Props {
  file: DiffFile;
  base: string;
  target: string;
  comments: Comment[];
  onAddComment: (comment: Omit<Comment, 'id'>) => void;
  onEditComment: (id: string, body: string) => void;
  onDeleteComment: (id: string) => void;
}

function lineBackground(line: DiffLine, selected: boolean): string {
  if (selected) return 'bg-yellow-100';
  if (line.type === 'add') return 'bg-green-50';
  if (line.type === 'remove') return 'bg-red-50';
  return 'bg-white';
}

function lineTextColor(line: DiffLine): string {
  if (line.type === 'add') return 'text-green-800';
  if (line.type === 'remove') return 'text-red-800';
  return 'text-gray-700';
}

function isMarkdownFile(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return ext === 'md' || ext === 'mdx';
}

export default function DiffView({
  file,
  base,
  target,
  comments,
  onAddComment,
  onEditComment,
  onDeleteComment,
}: Props) {
  const [selStart, setSelStart] = useState<number | null>(null);
  const [selEnd, setSelEnd] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [newBody, setNewBody] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [fileContent, setFileContent] = useState<string | null>(null);
  const [oldFileContent, setOldFileContent] = useState<string | null>(null);
  const [fileComments, setFileComments] = useState<FileComment[]>([]);

  const fileName = file.newPath || file.oldPath;
  const isMd = isMarkdownFile(fileName);
  const diffHighlights = useMemo(() => extractDiffHighlights(file), [file]);

  // Fetch old + new file content when preview is toggled on
  useEffect(() => {
    if (!showPreview || !isMd || !file.newPath) {
      setFileContent(null);
      setOldFileContent(null);
      return;
    }
    // Fetch new content (working tree or target ref)
    const newUrl = target === 'working'
      ? `/api/file?path=${encodeURIComponent(file.newPath)}`
      : `/api/file?path=${encodeURIComponent(file.newPath)}&ref=${encodeURIComponent(target)}`;
    fetch(newUrl)
      .then(r => r.ok ? r.text() : '')
      .then(setFileContent)
      .catch(() => setFileContent(null));
    // Fetch old content (base ref)
    const oldPath = file.oldPath || file.newPath;
    fetch(`/api/file?path=${encodeURIComponent(oldPath)}&ref=${encodeURIComponent(base)}`)
      .then(r => r.ok ? r.text() : '')
      .then(setOldFileContent)
      .catch(() => setOldFileContent(null));
  }, [showPreview, file.newPath, file.oldPath, isMd, base, target]);

  const selMin = selStart !== null && selEnd !== null ? Math.min(selStart, selEnd) : null;
  const selMax = selStart !== null && selEnd !== null ? Math.max(selStart, selEnd) : null;
  const hasSelection = selMin !== null && selMax !== null;

  // Index comments by their endLine
  const commentsByEnd: Record<number, Comment[]> = {};
  for (const c of comments) {
    if (!commentsByEnd[c.endLine]) commentsByEnd[c.endLine] = [];
    commentsByEnd[c.endLine].push(c);
  }

  function isSelected(n: number): boolean {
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

  function getSelectedDiffLines(): string[] {
    if (selMin === null || selMax === null) return [];
    const result: string[] = [];
    for (const hunk of file.hunks) {
      for (const line of hunk.lines) {
        if (line.lineNumber >= selMin && line.lineNumber <= selMax) {
          result.push(line.content);
        }
      }
    }
    return result;
  }

  function handleSubmit() {
    if (!newBody.trim() || selMin === null || selMax === null) return;
    onAddComment({
      file: fileName,
      startLine: selMin,
      endLine: selMax,
      diffLines: getSelectedDiffLines(),
      body: newBody.trim(),
    });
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

  function addFileComment(c: Omit<FileComment, 'id'>) {
    setFileComments(prev => [...prev, { ...c, id: `fc-${Date.now()}-${Math.random().toString(36).slice(2)}` }]);
  }

  function editFileComment(id: string, body: string) {
    setFileComments(prev => prev.map(c => c.id === id ? { ...c, body } : c));
  }

  function deleteFileComment(id: string) {
    setFileComments(prev => prev.filter(c => c.id !== id));
  }

  const diffContent = (
    <>
      {file.hunks.length === 0 && (
        <div className="px-4 py-4 text-gray-400 text-sm italic">
          Binary file or no content changes.
        </div>
      )}

      {file.hunks.map((hunk, hi) => (
        <div key={hi}>
          {/* Hunk header */}
          <div className="bg-blue-50 border-y border-blue-100 px-4 py-1 font-mono text-xs text-blue-600 select-none">
            {hunk.header}
          </div>

          {/* Lines */}
          {hunk.lines.map(line => {
            const selected = isSelected(line.lineNumber);
            const isSelEnd = hasSelection && selMax === line.lineNumber;
            const lineComments = commentsByEnd[line.lineNumber] ?? [];

            return (
              <div key={line.lineNumber}>
                <div
                  className={`flex font-mono text-sm cursor-pointer ${lineBackground(line, selected)}`}
                  onClick={e => handleLineClick(line.lineNumber, e.shiftKey)}
                >
                  <span className="w-10 shrink-0 text-right pr-3 text-gray-400 text-xs leading-5 pt-0.5 select-none">
                    {line.lineNumber}
                  </span>
                  <span className={`flex-1 px-2 whitespace-pre leading-5 ${lineTextColor(line)}`}>
                    {line.content}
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
                      <button
                        onClick={handleSubmit}
                        className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm"
                      >
                        Save
                      </button>
                      <button
                        onClick={handleCancel}
                        className="px-3 py-1 text-gray-600 hover:text-gray-800 text-sm"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Comments ending at this line */}
                {lineComments.map(c => (
                  <CommentThread
                    key={c.id}
                    comment={c}
                    onEdit={body => onEditComment(c.id, body)}
                    onDelete={() => onDeleteComment(c.id)}
                  />
                ))}
              </div>
            );
          })}
        </div>
      ))}
    </>
  );

  return (
    <div className="border-b border-gray-200 flex flex-col flex-1 min-h-0">
      {/* File name bar */}
      <div className="sticky top-0 bg-gray-100 border-b border-gray-200 px-4 py-2 font-mono text-sm text-gray-700 font-medium z-10 flex items-center justify-between">
        <span className="truncate min-w-0">{fileName}</span>
        {isMd && file.newPath && (
          <button
            onClick={() => setShowPreview(p => !p)}
            className={`ml-3 shrink-0 px-2 py-1 rounded text-xs font-medium transition-colors ${
              showPreview
                ? 'bg-blue-100 text-blue-700'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-300'
            }`}
          >
            Preview
          </button>
        )}
      </div>

      {showPreview && fileContent !== null && oldFileContent !== null ? (
        <ResizableSplit
          left={<div className="overflow-y-auto">{diffContent}</div>}
          right={
            <MarkdownDiffPreview
              oldContent={oldFileContent}
              newContent={fileContent}
            />
          }
          initialRatio={0.5}
          onRatioChange={() => {}}
        />
      ) : (
        <div className="overflow-y-auto">{diffContent}</div>
      )}
    </div>
  );
}
