import { useState } from 'react';
import { DiffFile, DiffLine, Comment } from '../types';
import CommentThread from './CommentThread';

interface Props {
  file: DiffFile;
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

export default function DiffView({
  file,
  comments,
  onAddComment,
  onEditComment,
  onDeleteComment,
}: Props) {
  const [selStart, setSelStart] = useState<number | null>(null);
  const [selEnd, setSelEnd] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [newBody, setNewBody] = useState('');

  const fileName = file.newPath || file.oldPath;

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

  return (
    <div className="border-b border-gray-200">
      {/* File name bar */}
      <div className="sticky top-0 bg-gray-100 border-b border-gray-200 px-4 py-2 font-mono text-sm text-gray-700 font-medium z-10">
        {fileName}
      </div>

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
                  className={`flex font-mono text-sm cursor-pointer select-none ${lineBackground(line, selected)}`}
                  onClick={e => handleLineClick(line.lineNumber, e.shiftKey)}
                >
                  <span className="w-10 shrink-0 text-right pr-3 text-gray-400 text-xs leading-5 pt-0.5">
                    {line.lineNumber}
                  </span>
                  <span className={`flex-1 px-2 whitespace-pre leading-5 ${lineTextColor(line)}`}>
                    {line.content}
                  </span>
                </div>

                {/* Add comment button */}
                {isSelEnd && !showForm && (
                  <div className="flex justify-end px-4 py-1 bg-yellow-50 border-t border-yellow-100">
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
    </div>
  );
}
